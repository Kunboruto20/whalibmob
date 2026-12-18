// Post-login classic Play Integrity for the <ib><gpia><jws> answer.
//
// Unlike the registration token (Standard Integrity: prepareIntegrityToken +
// setRequestHash, cloud project 293955441834), the token WhatsApp sends after
// login, in response to the server's <ib><gpia><request nonce='…'/>, comes from
// the CLASSIC Integrity API:
//
//   IntegrityManagerFactory.create(context)                     -> IntegrityManager
//   IntegrityTokenRequest.builder()
//       .setNonce(serverNonce)
//       .setCloudProjectNumber(62949436)
//       .build()                                                -> IntegrityTokenRequest
//   IntegrityManager.requestIntegrityToken(request)             -> Task<IntegrityTokenResponse>
//   IntegrityTokenResponse.token()                              -> String (a JWE)
//
// See WA_REVERSE_2026 12-post-login/gpia-jws.md. The Play Core classes are
// obfuscated inside the app, so everything below is resolved by reflection,
// mirroring the standard-integrity resolution in server.js.

// The cloud project the native preparation writes for the post-login token
// (jvidispatchIIIIDOOO args ["0","62949436","855397460"], gpia-jws.md).
export const CLASSIC_PROJECT_NUMBER = 62949436

// Find, among the loaded Play Core integrity classes, the CLASSIC request type:
// a class with a static zero-argument builder()-style method whose Builder
// exposes both setNonce(String) and setCloudProjectNumber(long) plus build().
// Returns null when the class is not this one.
function describeRequestType(Java, Modifier, requestClass) {
    let builderFactoryName = null
    for (const m of requestClass.class.getDeclaredMethods()) {
        if (!Modifier.isStatic(m.getModifiers())) continue
        if (m.getParameterTypes().length !== 0) continue
        builderFactoryName = m.getName()
        break
    }
    if (builderFactoryName === null) return null

    let builderClass
    try {
        const builderTypeName = requestClass.class
            .getDeclaredMethod(builderFactoryName, Java.array('java.lang.Class', []))
            .getReturnType().getName()
        builderClass = Java.use(builderTypeName)
    } catch (_) {
        return null
    }

    let setNonce = null, setCloud = null, build = null
    for (const m of builderClass.class.getDeclaredMethods()) {
        const p = m.getParameterTypes()
        if (p.length === 1 && p[0].getName() === 'java.lang.String') setNonce = m.getName()
        else if (p.length === 1 && p[0].getName() === 'long')        setCloud = m.getName()
        else if (p.length === 0 && m.getReturnType().getName() === requestClass.class.getName()) build = m.getName()
    }
    if (setNonce === null || setCloud === null || build === null) return null

    return { builderFactoryName, builderClassName: builderClass.class.getName(), setNonce, setCloud, build }
}

// Resolve the classic IntegrityManager and the request/builder method names.
// Cached after the first successful resolution.
let _resolved = null

function resolveClassic(Java, Modifier) {
    if (_resolved) return _resolved
    const context = Java.use('android.app.ActivityThread').currentApplication().getApplicationContext()
    const classes = Java.enumerateLoadedClassesSync()
        .filter(c => c.startsWith('com.google.android.play.core.integrity'))

    for (const className of classes) {
        let factoryClass
        try { factoryClass = Java.use(className) } catch (_) { continue }

        for (const method of factoryClass.class.getDeclaredMethods()) {
            if (!Modifier.isStatic(method.getModifiers())) continue
            const params = method.getParameterTypes()
            if (params.length !== 1 || params[0].getName() !== 'android.content.Context') continue

            let manager
            try {
                manager = factoryClass[method.getName()].overload('android.content.Context').call(factoryClass, context)
            } catch (_) { continue }

            const managerClass = Java.use(manager.$className)
            for (const mm of managerClass.class.getDeclaredMethods()) {
                const mp = mm.getParameterTypes()
                if (mp.length !== 1) continue
                let requestClass
                try { requestClass = Java.use(mp[0].getName()) } catch (_) { continue }

                const meta = describeRequestType(Java, Modifier, requestClass)
                if (!meta) continue

                _resolved = {
                    manager,
                    requestMethodName: mm.getName(),
                    requestClass,
                    meta
                }
                return _resolved
            }
        }
    }
    throw new Error('classic IntegrityManager (requestIntegrityToken) not found')
}

// Request a classic Play Integrity token for a server nonce. onSuccess receives
// the token string; onError receives a message. OnSuccessListenerType and
// OnFailureListenerType are the GMS Task listener interface stubs from server.js.
export function requestClassicIntegrityToken(deps, nonce, onSuccess, onError) {
    const { Java, Modifier, OnSuccessListenerType, OnFailureListenerType } = deps
    const projectId = (deps.projectId != null) ? deps.projectId : CLASSIC_PROJECT_NUMBER
    try {
        const { manager, requestMethodName, requestClass, meta } = resolveClassic(Java, Modifier)

        const builder = requestClass[meta.builderFactoryName].call(requestClass)
        builder[meta.setNonce].call(builder, nonce)
        builder[meta.setCloud].call(builder, projectId)
        const request = builder[meta.build].call(builder)

        const task = Java.cast(manager, Java.use(manager.$className))[requestMethodName].call(manager, request)

        const successListener = Java.registerClass({
            name: 'ClassicTokenSuccess' + Date.now(), implements: [OnSuccessListenerType], methods: {
                onSuccess: function (result) {
                    const r = Java.cast(result, Java.use(result.$className))
                    onSuccess(r.token())
                }
            }
        }).$new()
        const failureListener = Java.registerClass({
            name: 'ClassicTokenFailure' + Date.now(), implements: [OnFailureListenerType], methods: {
                onFailure: function (result) {
                    const r = Java.cast(result, Java.use(result.$className))
                    onError(r.getMessage())
                }
            }
        }).$new()

        task['addOnSuccessListener'].overload('com.google.android.gms.tasks.OnSuccessListener').call(task, successListener)
        task['addOnFailureListener'].overload('com.google.android.gms.tasks.OnFailureListener').call(task, failureListener)
    } catch (error) {
        onError(error.toString() + '\n' + error.stack)
    }
}
