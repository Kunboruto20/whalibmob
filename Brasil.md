<div align="center">

# whalibmob

**Uma biblioteca Node.js para WhatsApp capaz de registrar um número de telefone próprio.**

Todas as outras bibliotecas JavaScript se vinculam a uma conta que já existe no celular de alguém.
O whalibmob também faz isso — mas ele também consegue pegar um número de telefone puro, solicitar o
código por SMS ou chamada de voz, e trazer a conta à existência. Os dois transportes, uma única API.

</div>

> [!IMPORTANT]
> **Isto não é o WhatsApp, e este não é o registro oficial do WhatsApp.**
>
> - O whalibmob **não é afiliado, endossado, patrocinado nem apoiado pelo WhatsApp ou pela Meta** de nenhuma forma. "WhatsApp" e nomes relacionados são marcas registradas de seus respectivos proprietários.
> - É um projeto independente, criado manualmente por meio de **engenharia reversa**, para demonstrar como funciona o registro do WhatsApp.
> - **Seus números podem ser bloqueados pelo WhatsApp a qualquer momento**, especialmente se você usar números virtuais. Use por sua própria conta e risco.
>
> Para o registro oficial, use o aplicativo do WhatsApp e leia a Central de Ajuda do próprio WhatsApp: **[faq.whatsapp.com — ajuda oficial do WhatsApp](https://faq.whatsapp.com/684051319521343/?helpref=faq_content&cms_platform=android)**.

<div align="center">

[![npm](https://img.shields.io/npm/v/whalibmob?style=for-the-badge&color=25D366&label=npm)](https://www.npmjs.com/package/whalibmob)
[![CI](https://img.shields.io/github/actions/workflow/status/Kunboruto20/whalibmob/ci.yml?branch=main&style=for-the-badge&label=CI)](https://github.com/Kunboruto20/whalibmob/actions/workflows/ci.yml)
[![node](https://img.shields.io/node/v/whalibmob?style=for-the-badge&color=339933&label=node)](https://nodejs.org)
[![license](https://img.shields.io/npm/l/whalibmob?style=for-the-badge&color=555555)](LICENSE)
[![tipos](https://img.shields.io/badge/tipos-incluídos-3178C6?style=for-the-badge)](index.d.ts)

[![NOVO: botões interativos](https://img.shields.io/badge/%F0%9F%86%95_NOVO-Interativos:_botões,_listas,_carrosséis-FF6F00?style=for-the-badge&logo=whatsapp&logoColor=white)](https://github.com/Kunboruto20/whalibmob/blob/main/docs/interactive-buttons.md)

[![Read in English](https://img.shields.io/badge/%F0%9F%87%AC%F0%9F%87%A7_Read_in-English-555555?style=for-the-badge)](https://github.com/Kunboruto20/whalibmob/blob/main/README.md)

**Esta é a documentação em português do Brasil.** A versão original em inglês está em **[README.md](https://github.com/Kunboruto20/whalibmob/blob/main/README.md)**.

### Comece por aqui

[![Registrar um número](https://img.shields.io/badge/Registrar_um_número-SMS,_voz_ou_e--mail-25D366?style=for-the-badge)](#registrar-um-novo-número)
[![Vincular uma conta](https://img.shields.io/badge/Vincular_uma_conta-QR,_código_de_pareamento_ou_passkey-128C7E?style=for-the-badge)](#vinculando-a-uma-conta-existente-código-de-pareamento-ou-qr)
[![Usar a CLI](https://img.shields.io/badge/Usar_a_CLI-sem_precisar_de_código-075E54?style=for-the-badge)](#cli--primeiros-passos)

[![API da Biblioteca](https://img.shields.io/badge/API_da_Biblioteca-Node.js-34B7F1?style=for-the-badge)](#api-da-biblioteca)
[![Enviar mensagens](https://img.shields.io/badge/Enviar_mensagens-texto_mídia_enquetes-34B7F1?style=for-the-badge)](#enviando-mensagens)
[![Tratar eventos](https://img.shields.io/badge/Tratar_eventos-recebidas_%26_recibos-34B7F1?style=for-the-badge)](#tratando-eventos)
[![Botões interativos](https://img.shields.io/badge/Mensagens_interativas-botões_listas_carrosséis-FF6F00?style=for-the-badge)](https://github.com/Kunboruto20/whalibmob/blob/main/docs/interactive-buttons.md)

[![Atestação de dispositivo](https://img.shields.io/badge/Atestação_de_dispositivo-Play_Integrity_%2B_App_Attest-8E44AD?style=for-the-badge)](#atestação-de-dispositivo--play-integrity-e-app-attest)

[![Por que o registro pode ser bloqueado](https://img.shields.io/badge/Por_que_o_registro_pode_ser_bloqueado-antiabuso_%26_detecção_de_cliente_não--oficial-C0392B?style=for-the-badge)](#por-que-o-registro-pode-ser-bloqueado--o-cenário-de-antiabuso)

</div>

> [!TIP]
> **O código por SMS não chega? Teste o `wa_old` — mas ele não é garantido.**
>
> Em alguns números, o código por **SMS** ou **voz** nunca chega, geralmente porque as verificações antiabuso do WhatsApp recusam um cliente não oficial. Tente primeiro `--method sms` ou `--method voice`; se nada chegar, você pode testar `--method wa_old`, que pede ao WhatsApp para entregar o código pela conta de WhatsApp já ativa nesse número. Ele só funciona se o número **já estiver registrado no aplicativo oficial do WhatsApp** e você puder ler o código ali.
>
> ```bash
> wa registration --request-code <número> --method wa_old
> wa registration --register   <número> --code <código>
> ```
>
> **Não existe taxa de sucesso de 100%, nem mesmo com o `wa_old`.** Se o WhatsApp tiver bloqueado o número, o registro pode falhar com qualquer método. Veja [Por que o registro pode ser bloqueado](#por-que-o-registro-pode-ser-bloqueado--o-cenário-de-antiabuso).

##

<div align="center">

### 💬 Precisa de ajuda? Fale comigo no Telegram

[![canal whalibmob](https://img.shields.io/badge/canal_whalibmob-Novidades_%26_atualizações-229ED9?style=for-the-badge&logo=telegram&logoColor=white)](https://t.me/whalibmob)

[![Fale comigo no Telegram](https://img.shields.io/badge/Fale_comigo-%40brtyu545-229ED9?style=for-the-badge&logo=telegram&logoColor=white)](https://t.me/brtyu545)

[![canal de suporte whalibmob](https://img.shields.io/badge/suporte_whalibmob-Suporte_a_clientes-25D366?style=for-the-badge&logo=telegram&logoColor=white)](https://t.me/+V6aZiZ01u3YxM2U0)

**💼 Precisa de suporte para o whalibmob ou para qualquer serviço relacionado ao WhatsApp? Entre aqui no canal de suporte do whalibmob 👉 [https://t.me/+V6aZiZ01u3YxM2U0](https://t.me/+V6aZiZ01u3YxM2U0) — ofereço suporte dedicado aos clientes.**

**Estou à sua espera — me chame no Telegram em [@brtyu545](https://t.me/brtyu545) se você quiser ajuda com o whalibmob, ou se precisar de algo relacionado a funcionalidades como WhatsApp ou Instagram. Estou à sua disposição.**

</div>





> [!CAUTION]
> Use um número de telefone dedicado com esta biblioteca. Conectar-se com um número que já está ativo em um aparelho real fará com que o WhatsApp desconecte aquele aparelho.

> [!NOTE]
> **Em desenvolvimento ativo.** O WhatsApp mudou o protocolo mobile recentemente, e o whalibmob está sendo mantido em dia com ele a cada versão. Contribuições são bem-vindas — pull requests são aceitos.

- **Ele registra números.** Dê a ele um número de telefone que nunca esteve no WhatsApp, solicite o código por SMS, chamada de voz, flash call ou por uma conta antiga do WhatsApp, confirme, e a conta passa a existir — como um **dispositivo Android ou iOS**, na API Mobile. Sem celular, sem escanear nada, sem uma conta existente para pegar emprestada. Veja [Registrar um Novo Número](#registrar-um-novo-número).
- **Ele também fala WhatsApp Web**, por WebSocket. Quando um número não consegue receber um SMS, ou já está ativo em um celular, o whalibmob se vincula àquela conta por **QR code**, por um **código de pareamento de 8 caracteres** ou, quando a conta tem uma, pela sua **passkey**, e roda como um dos dispositivos vinculados dela — com todo o histórico de mensagens e a agenda de contatos da conta. Veja [Vinculando a uma Conta Existente](#vinculando-a-uma-conta-existente-código-de-pareamento-ou-qr).
- **A API é idêntica nos dois modos.** Tudo abaixo — envio, mídia, grupos, eventos — funciona da mesma forma, não importa como a sessão foi criada.
- Sem navegador, sem Selenium, sem runtime externo. Ele fala com o WhatsApp diretamente por um **socket TCP** com o handshake do **Protocolo Noise**.
- A criptografia do Protocolo Signal está **totalmente embutida** em JavaScript puro — sem binários nativos, sem node-gyp, roda em qualquer lugar onde o Node.js roda.
- **Ele consegue provar que é um celular de verdade.** Os scripts Frida em [`frida/`](https://github.com/Kunboruto20/whalibmob/tree/main/frida) geram, no próprio aparelho, a atestação de hardware que o servidor de registro do WhatsApp espera — Play Integrity e Keystore no Android, App Attest no iOS — e o whalibmob insere o resultado nas requisições de registro. Veja [Atestação de Dispositivo](#atestação-de-dispositivo--play-integrity-e-app-attest).

## Atestação de Dispositivo — Play Integrity e App Attest

Esta é a parte em que a maioria dos projetos para, então vale dizer logo o que
está aqui e o que ela faz.

Quando o app oficial do WhatsApp registra um número, ele não envia só o número e
o código. Ele também prova ao servidor que está rodando num aparelho legítimo,
gerando um token de atestação apoiado em hardware — **Play Integrity mais uma
cadeia de certificados do Keystore** no Android, **DeviceCheck App Attest** no
iOS. Esses tokens não podem ser forjados fora do aparelho: são assinados por uma
chave que vive no hardware seguro do celular.

O whalibmob traz os scripts que os obtêm. Eles rodam sob
[Frida](https://frida.re) num **Android com root** ou num **iPhone com
jailbreak**, sobem um pequeno servidor HTTP no aparelho, e o whalibmob o chama
durante o registro:

| Plataforma | Endpoint | O que fornece |
|------------|--------------|-------------------------------------------|
| Android | `/info` | hashes do APK, assinatura e chave secreta — a impressão digital do aparelho |
| Android | `/integrity` | o token do Play Integrity que vai em `gpia` e `_gg` |
| Android | `/cert` | a assinatura `&H=` do corpo e a cadeia de certificados do `Authorization` |
| iOS | `/integrity` | a asserção do App Attest e o cabeçalho `Authorization` dela |

```sh
# no seu computador — monte o bundle
cd frida/android                                  # ou: cd frida/ios
npm install && npm run build                      # → server_with_dependencies.js

# anexe ao WhatsApp no aparelho, com o servidor Frida rodando nele
frida -U "WhatsApp" -l server_with_dependencies.js

# na máquina que roda o whalibmob — ele escuta na 1119 (WhatsApp) / 1120 (Business)
export WA_FRIDA_HOST=192.168.1.50
wa registration --request-code 5511987654321
```

O código, e a configuração de cada plataforma:

- **[`frida/android/server.js`](https://github.com/Kunboruto20/whalibmob/blob/main/frida/android/server.js)** — atestação Play Integrity + Keystore · [configuração](https://github.com/Kunboruto20/whalibmob/blob/main/frida/android/README.md)
- **[`frida/android/registration/registration.js`](https://github.com/Kunboruto20/whalibmob/blob/main/frida/android/registration/registration.js)** — faz hook em `mbedtls_gcm_crypt_and_tag` no `libwhatsapp.so` para imprimir os parâmetros do `/code` e do `/register` em texto puro, antes de serem selados no envelope `ENC` · [como usar](https://github.com/Kunboruto20/whalibmob/blob/main/frida/android/registration/README.md)
- **[`frida/ios/server.js`](https://github.com/Kunboruto20/whalibmob/blob/main/frida/ios/server.js)** — DeviceCheck App Attest · [configuração](https://github.com/Kunboruto20/whalibmob/blob/main/frida/ios/README.md)
- **[`frida/ios/registration/registration.js`](https://github.com/Kunboruto20/whalibmob/blob/main/frida/ios/registration/registration.js)** — imprime a chave pública de registro
- **[`frida/ios/exchange/index.js`](https://github.com/Kunboruto20/whalibmob/blob/main/frida/ios/exchange/index.js)** — hook em `mbedtls_gcm_update` para ler o payload
- **[`lib/Attestation.js`](https://github.com/Kunboruto20/whalibmob/blob/main/lib/Attestation.js)** — o cliente que conversa com o aparelho

> [!NOTE]
> **Nada disso é obrigatório.** Deixe `WA_FRIDA_HOST` sem definir e um registro
> Android diz que não havia token de integridade disponível, como o cliente nativo
> faz quando a geração dele falha; um registro iOS não leva atestação. O registro funciona sem nenhum celular com root por perto. Anexar um
> aparelho aumenta a pontuação de confiança, que é o que ajuda quando um número
> fica batendo em `no_routes` ou numa tela de bloqueio.

> [!IMPORTANT]
> **Os scripts Frida em si são material de referência, não um recurso mantido.**
> Eles estão publicados para que qualquer pessoa com um aparelho com root ou
> jailbreak consiga reproduzir o que o app nativo faz, e para que o método fique
> registrado. Eles também exigem o app oficial instalado **pela Play Store / App
> Store** — um APK de fora não atesta, porque o token é vinculado à build
> assinada pela loja. O `lib/Attestation.js`, o lado cliente dentro do
> whalibmob, é mantido como parte da biblioteca.

Passo a passo completo, com os pré-requisitos do aparelho: [Atestação de Dispositivo com Frida](#atestação-de-dispositivo-com-frida-opcional).

## Instalação

```sh
npm install whalibmob
```

Instale a CLI globalmente:

```sh
npm install -g whalibmob
```

## Início Rápido

Um único script que registra o número na primeira execução e depois conecta e envia uma mensagem. Salve-o como `quick-start.js`, ajuste `PHONE` e `TO` e rode `node quick-start.js`.

```js
const {
  WhalibmobClient, createNewStore, loadStore, saveStore,
  requestSmsCode, verifyCode, storeFileFor
} = require('whalibmob')
const os = require('os')
const path = require('path')
const readline = require('readline/promises')

const PHONE    = '5511987654321'               // seu número: código do país + número, sem '+'
const TO       = '5511912345678'               // para quem enviar
const BASE_DIR = path.join(os.homedir(), '.waSession')

async function register(phone) {
  const store = createNewStore(phone, { name: 'Meu Bot' })
  await requestSmsCode(store, 'sms')           // ou 'voice'; lança um erro quando recusado

  const rl   = readline.createInterface({ input: process.stdin, output: process.stdout })
  const code = (await rl.question('código de 6 dígitos: ')).replace(/\D/g, '')
  rl.close()

  const result = await verifyCode(store, code) // atualiza `store` no lugar
  if (!['ok', 'sent', 'verified'].includes(result.status)) {
    throw new Error('o registro falhou: ' + JSON.stringify(result))
  }
  store.registered  = true
  store.codePending = false
  // Salvo só depois de registrado, então um arquivo de sessão sempre quer dizer uma conta ativa.
  saveStore(store, storeFileFor(BASE_DIR, store.phoneNumber))
  if (store.phoneNumber !== phone) {
    // O WhatsApp pode arquivar a conta sob uma forma um pouco diferente do número.
    console.log(`O WhatsApp conhece esta conta como +${store.phoneNumber}: ajuste PHONE para '${store.phoneNumber}'`)
  }
  return store.phoneNumber
}

async function main() {
  let phone = PHONE
  // Registrar de novo substituiria a conta, então uma sessão salva é usada como está.
  if (!loadStore(storeFileFor(BASE_DIR, phone))) phone = await register(phone)

  const client = new WhalibmobClient({ sessionDir: BASE_DIR })
  client.on('connected',    () => console.log('conectado como +' + phone))
  client.on('reconnecting', ({ attempt }) => console.log('reconectando, tentativa', attempt))
  client.on('auth_failure', ({ reason }) => { console.error('a sessão terminou:', reason); process.exit(1) })
  client.on('message', msg => {
    const d = msg.decoded
    if (d && d.type === 'text') console.log('mensagem de', msg.from + ':', d.text)
  })

  await client.init(phone)                     // resolve assim que o login é aceito
  await client.sendText(TO, 'Olá do whalibmob!')
}

main().catch(err => { console.error(err.message || err); process.exit(1) })
```

O cliente se reconecta sozinho depois de uma queda de conexão: não crie um novo no evento `disconnected`. Prefere não escrever código? A [CLI](#cli--primeiros-passos) faz o mesmo em poucos comandos: pedir o código, registrar, conectar e então `/send`. Uma conta recém-criada é observada de perto pelas verificações antiabuso do WhatsApp, então envie as primeiras mensagens para pessoas que têm o seu número salvo; veja [Por que o Registro Pode Ser Bloqueado](#por-que-o-registro-pode-ser-bloqueado--o-cenário-de-antiabuso).

## Índice

- [Início Rápido](#início-rápido)
- [Atestação de Dispositivo — Play Integrity e App Attest](#atestação-de-dispositivo--play-integrity-e-app-attest)
- [CLI — Primeiros Passos](#cli--primeiros-passos)
  - [Instalar a CLI](#instalar-a-cli)
  - [Configuração Inicial: Registrar um Número](#configuração-inicial-registrar-um-número)
  - [Conectar](#cli-conectar)
  - [Código de Pareamento](#cli-código-de-pareamento)
  - [Modo de Escuta](#modo-de-escuta)
- [CLI — Comandos do Shell Interativo](#cli--comandos-do-shell-interativo)
  - [Comandos de Mensagens](#comandos-de-mensagens)
    - [Enviar Texto](#enviar-texto)
    - [Enviar Imagem](#enviar-imagem)
    - [Enviar Vídeo](#enviar-vídeo)
    - [Enviar Áudio](#enviar-áudio)
    - [Enviar Mensagem de Voz](#enviar-mensagem-de-voz)
    - [Enviar Documento](#enviar-documento)
    - [Enviar Figurinha](#enviar-figurinha)
    - [Enviar Enquete](#enviar-enquete-cli)
    - [Reagir a uma Mensagem](#reagir-a-uma-mensagem)
    - [Editar uma Mensagem](#editar-uma-mensagem)
    - [Apagar uma Mensagem](#apagar-uma-mensagem)
    - [Publicar um Status / Story](#publicar-um-status--story)
    - [Encaminhar uma Mensagem](#encaminhar-uma-mensagem)
    - [Responder a uma Mensagem](#responder-a-uma-mensagem-cli)
    - [Enviar Localização](#enviar-localização-cli)
    - [Enviar Contato / vCard](#enviar-contato--vcard-cli)
  - [Comandos de Presença](#comandos-de-presença)
    - [Definir Online / Offline](#definir-online--offline)
    - [Indicadores de Digitando e Gravando](#indicadores-de-digitando-e-gravando)
    - [Assinar a Presença de um Contato](#assinar-a-presença-de-um-contato)
  - [Comandos de Perfil](#comandos-de-perfil)
    - [Alterar Nome de Exibição](#cli-alterar-nome-de-exibição)
    - [Alterar Texto do Recado](#cli-alterar-texto-do-recado)
    - [Alterar Foto de Perfil](#cli-alterar-foto-de-perfil)
    - [Alterar Configurações de Privacidade](#cli-alterar-configurações-de-privacidade)
    - [E-mail da Conta (endereço de recuperação)](#cli-e-mail-da-conta-endereço-de-recuperação)
  - [Comandos de Contatos](#comandos-de-contatos)
    - [Verificar Quem Tem WhatsApp](#verificar-quem-tem-whatsapp)
    - [Obter a URL da Foto de Perfil](#obter-a-url-da-foto-de-perfil)
    - [Obter o Recado de um Contato](#obter-o-recado-de-um-contato)
  - [Comandos de Gerenciamento de Conversas](#comandos-de-gerenciamento-de-conversas)
    - [Marcar como Lida / Não Lida](#marcar-como-lida--não-lida)
    - [Silenciar / Reativar Som](#silenciar--reativar-som)
    - [Fixar / Desafixar](#fixar--desafixar)
    - [Arquivar / Desarquivar](#arquivar--desarquivar)
    - [Favoritar / Desfavoritar uma Mensagem (CLI)](#favoritar--desfavoritar-uma-mensagem-cli)
    - [Sincronizar o App State (CLI)](#sincronizar-o-app-state)
    - [Contagem Regressiva de Restrição da Conta](#contagem-regressiva-de-restrição-da-conta)
    - [Mensagens Temporárias](#cli-mensagens-temporárias)
    - [Temporizador Padrão de Mensagens Temporárias](#temporizador-padrão-de-mensagens-temporárias)
    - [Bloquear / Desbloquear](#bloquear--desbloquear)
    - [Ver a Lista de Bloqueados](#ver-a-lista-de-bloqueados)
  - [Comandos de Grupos](#comandos-de-grupos)
    - [Criar um Grupo](#cli-criar-um-grupo)
    - [Sair de um Grupo](#cli-sair-de-um-grupo)
    - [Adicionar / Remover Participantes](#adicionar--remover-participantes)
    - [Promover / Rebaixar Administradores](#promover--rebaixar-administradores)
    - [Alterar o Nome do Grupo](#alterar-o-nome-do-grupo)
    - [Alterar a Descrição do Grupo](#alterar-a-descrição-do-grupo)
    - [Alterar a Foto do Grupo](#alterar-a-foto-do-grupo)
    - [Obter o Link de Convite](#obter-o-link-de-convite)
    - [Revogar o Link de Convite](#revogar-o-link-de-convite)
    - [Entrar em um Grupo pelo Código de Convite](#entrar-em-um-grupo-pelo-código-de-convite)
    - [Consultar Informações do Convite de Grupo](#consultar-informações-do-convite-de-grupo)
    - [Listar Todos os Grupos](#listar-todos-os-grupos)
    - [Consultar Metadados do Grupo](#consultar-metadados-do-grupo)
    - [Listar Participantes do Grupo](#listar-participantes-do-grupo)
    - [Solicitações de Entrada Pendentes](#solicitações-de-entrada-pendentes)
    - [Aprovar / Recusar Solicitações de Entrada](#aprovar--recusar-solicitações-de-entrada)
    - [Convites Pessoais (CLI)](#convites-pessoais)
    - [Configurações do Grupo](#configurações-do-grupo)
  - [Comandos de Comunidades](#comandos-de-comunidades-cli)
  - [Comandos de Newsletter / Canal](#comandos-de-newsletter--canal)
  - [Comando de Perfil Comercial](#comando-de-perfil-comercial-cli)
  - [Comandos de Registro (no shell)](#comandos-de-registro-no-shell)
  - [Comandos de Conexão (no shell)](#comandos-de-conexão-no-shell)
  - [Comandos de Companion (Aprovando o WhatsApp Web)](#comandos-de-companion-aprovando-o-whatsapp-web)
  - [Tabela Completa de Referência de Comandos](#tabela-completa-de-referência-de-comandos)
- [API da Biblioteca](#api-da-biblioteca)
  - [Conectando a Conta](#conectando-a-conta)
    - [Registrar um Novo Número](#registrar-um-novo-número)
    - [Registrando como Android](#registrando-como-android)
    - [Registrando uma conta WhatsApp Business](#registrando-uma-conta-whatsapp-business)
      - [Por que um APK está envolvido nisso](#por-que-um-apk-está-envolvido-nisso)
      - [Baixando o APK separadamente](#baixando-o-apk-separadamente)
      - [Lendo de um APK que você já tem](#lendo-de-um-apk-que-você-já-tem)
    - [Atestação de Dispositivo com Frida (opcional)](#atestação-de-dispositivo-com-frida-opcional)
    - [Conectar](#conectar)
      - [Opções do Cliente](#opções-do-cliente)
  - [Vinculando a uma Conta Existente (Código de Pareamento ou QR)](#vinculando-a-uma-conta-existente-código-de-pareamento-ou-qr)
    - [Solicitando um Código de Pareamento](#solicitando-um-código-de-pareamento)
    - [Vinculando por QR Code](#vinculando-por-qr-code)
    - [Vinculando com uma Passkey](#vinculando-com-uma-passkey)
    - [Depois do Vínculo — Igual em Todos os Caminhos](#depois-do-vínculo--igual-em-todos-os-caminhos)
    - [Reconectando uma Sessão Vinculada](#reconectando-uma-sessão-vinculada)
    - [Escolhendo seu Próprio Código](#escolhendo-seu-próprio-código)
    - [Opções](#opções)
    - [Eventos Específicos do Vínculo](#eventos-específicos-do-vínculo)
    - [Obtendo o Histórico e a Agenda de Contatos](#obtendo-o-histórico-e-a-agenda-de-contatos)
    - [Arquivos de Sessão](#arquivos-de-sessão)
    - [Mídia no Modo Companion](#mídia-no-modo-companion)
    - [Identidade do Dispositivo](#identidade-do-dispositivo)
    - [Como o Código Protege o Vínculo](#como-o-código-protege-o-vínculo)
  - [Modo Companion — API Node.js](#modo-companion--api-nodejs)
    - [Exemplo Completo Funcional](#exemplo-completo-funcional)
    - [Métodos](#métodos)
    - [Eventos](#eventos)
    - [Lendo o que o Celular Enviou](#lendo-o-que-o-celular-enviou)
    - [Enviando](#enviando)
    - [Lidando com Reconexões](#lidando-com-reconexões)
    - [Sabendo em Qual Modo Você Está](#sabendo-em-qual-modo-você-está)
    - [Duas Sessões em um Único Número](#duas-sessões-em-um-único-número)
  - [Aprovando um Dispositivo Companion (Papel Primário)](#aprovando-um-dispositivo-companion-papel-primário)
    - [Aprovar por código de pareamento](#aprovar-por-código-de-pareamento)
    - [Aprovar por QR](#aprovar-por-qr)
    - [O fluxo awaiting_confirmation → reconcile](#o-fluxo-awaiting_confirmation--reconcile)
    - [Vinculando o WhatsApp Web pela CLI](#vinculando-o-whatsapp-web-pela-cli)
    - [O que o Histórico Cobre](#o-que-o-histórico-cobre)
    - [Vinculando de Novo](#vinculando-de-novo)
    - [Quando Algo Para no Meio](#quando-algo-para-no-meio)
    - [API da Biblioteca para o Histórico de Conversas](#api-da-biblioteca-para-o-histórico-de-conversas)
  - [O Número sob o Qual o WhatsApp Arquiva sua Conta](#o-número-sob-o-qual-o-whatsapp-arquiva-sua-conta)
  - [Quando o Registro É Recusado por Falta de Consentimento](#quando-o-registro-é-recusado-por-falta-de-consentimento)
  - [O Push Token](#o-push-token)
    - [No Android: Firebase](#no-android-firebase)
    - [No iOS: APNs](#no-ios-apns)
    - [Recebendo o Código por Push (sem digitá-lo)](#recebendo-o-código-por-push-sem-digitá-lo)
  - [Roteando o Tráfego por um Proxy](#roteando-o-tráfego-por-um-proxy)
    - [O que Passa por Ele](#o-que-passa-por-ele)
  - [Salvando e Restaurando Sessões](#salvando-e-restaurando-sessões)
    - [Arquivos que o Primário Guarda para Companions Vinculados](#arquivos-que-o-primário-guarda-para-companions-vinculados)
    - [Mantendo a Versão Anunciada Atualizada](#mantendo-a-versão-anunciada-atualizada)
    - [Pré-chaves de Uso Único](#pré-chaves-de-uso-único)
    - [De Onde Vem a Pasta](#de-onde-vem-a-pasta)
    - [Descobrindo os Caminhos por Conta Própria](#descobrindo-os-caminhos-por-conta-própria)
    - [Onde uma Sessão Fica Guardada](#onde-uma-sessão-fica-guardada)
    - [Um Banco em Vez de 846 Arquivos](#um-banco-em-vez-de-846-arquivos)
    - [Movendo uma Sessão Entre Backends](#movendo-uma-sessão-entre-backends)
  - [Utilitários do Signal Store](#utilitários-do-signal-store)
    - [makeCacheableSignalKeyStore](#makecacheablesignalkeystore)
    - [addTransactionCapability](#addtransactioncapability)
    - [assertMeId](#assertmeid)
    - [initAuthCreds](#initauthcreds)
    - [Padrão Recomendado de Empilhamento](#padrão-recomendado-de-empilhamento)
  - [Tratando Eventos](#tratando-eventos)
    - [Exemplo para Começar](#exemplo-para-começar)
    - [Todos os Eventos](#todos-os-eventos)
    - [Saúde da Conexão, Sincronização e Eventos da Conta](#saúde-da-conexão-sincronização-e-eventos-da-conta)
  - [Tratando Erros](#tratando-erros)
  - [Sincronização de Histórico](#sincronização-de-histórico)
    - [Como Funciona](#como-a-sincronização-de-histórico-funciona)
    - [Ouvindo os Eventos de Sincronização de Histórico](#ouvindo-os-eventos-de-sincronização-de-histórico)
    - [Arquivos Persistentes Gravados em Disco](#arquivos-persistentes-gravados-em-disco)
    - [Lendo o History Store](#lendo-o-history-store)
    - [LID ↔ Número de Telefone num Cliente Ativo](#lid--número-de-telefone-num-cliente-ativo)
    - [Pedindo Mensagens Mais Antigas](#pedindo-mensagens-mais-antigas)
    - [tcToken — Defesa contra o Erro 463](#tctoken--defesa-contra-o-erro-463)
    - [Quando o 463 Significa que a Conta Está Restrita](#quando-o-463-significa-que-a-conta-está-restrita)
    - [O que É Automático e o que Você Precisa Fazer](#o-que-é-automático-e-o-que-você-precisa-fazer)
  - [Recebendo Mídia](#recebendo-mídia)
    - [Quando o Arquivo Sumiu do CDN](#quando-o-arquivo-sumiu-do-cdn)
  - [Enviando Mensagens](#enviando-mensagens)
    - [Mensagem de Texto](#mensagem-de-texto)
    - [Citar Mensagem](#citar-mensagem)
    - [Mencionar Usuário](#mencionar-usuário)
    - [Mensagem de Reação](#mensagem-de-reação)
    - [Editar Mensagem](#editar-mensagem)
    - [Apagar Mensagem](#apagar-mensagem)
    - [Encaminhar Mensagem](#encaminhar-mensagem)
    - [Enquete](#enquete)
    - [Votar em uma Enquete](#votar-em-uma-enquete)
    - [Fixar uma Mensagem](#fixar-uma-mensagem)
    - [Reações, Comentários, Respostas a Eventos e Edições Criptografadas](#reações-comentários-respostas-a-eventos-e-edições-criptografadas)
    - [Enviar uma Mensagem que Você Codificou](#enviar-uma-mensagem-que-você-codificou)
    - [Nós Extras na Stanza (`additionalNodes`)](#nós-extras-na-stanza-additionalnodes)
    - [Resposta com Citação](#resposta-com-citação)
    - [Mensagem de Localização](#mensagem-de-localização)
    - [Mensagem de Contato (vCard)](#mensagem-de-contato-vcard)
    - [Link de Chamada](#link-de-chamada)
    - [Mensagens Interativas: Botões, Listas, Carrosséis](#mensagens-interativas-botões-listas-carrosséis)
    - [Mensagens de Mídia](#mensagens-de-mídia)
      - [Mensagem de Imagem](#mensagem-de-imagem)
      - [Mensagem de Vídeo](#mensagem-de-vídeo)
      - [Mensagem de Áudio](#mensagem-de-áudio)
      - [Mensagem de Voz (PTT)](#mensagem-de-voz-ptt)
      - [Mensagem de Documento](#mensagem-de-documento)
      - [Mensagem de Figurinha](#mensagem-de-figurinha)
    - [Status / Stories](#status--stories)
    - [Privacidade do Status](#privacidade-do-status)
  - [Estados de Envio na Conversa](#estados-de-envio-na-conversa)
    - [Marcando Mensagens como Lidas](#marcando-mensagens-como-lidas)
    - [Recibos de Leitura para Várias Mensagens](#recibos-de-leitura-para-várias-mensagens)
    - [Marcar Mensagem de Voz como Reproduzida](#marcar-mensagem-de-voz-como-reproduzida)
    - [Atualizar Presença](#atualizar-presença)
  - [Modificando Conversas](#modificando-conversas)
    - [Arquivar / Desarquivar uma Conversa](#arquivar--desarquivar-uma-conversa)
    - [Silenciar / Reativar Som de uma Conversa](#silenciar--reativar-som-de-uma-conversa)
    - [Marcar uma Conversa como Lida / Não Lida](#marcar-uma-conversa-como-lida--não-lida)
    - [Fixar / Desafixar uma Conversa](#fixar--desafixar-uma-conversa)
    - [Favoritar / Desfavoritar uma Mensagem](#favoritar--desfavoritar-uma-mensagem)
    - [Etiquetas](#etiquetas)
    - [Apagar uma Mensagem para Mim](#apagar-uma-mensagem-para-mim)
    - [Lendo Alterações Feitas em Outro Lugar](#lendo-alterações-feitas-em-outro-lugar)
    - [Mensagens Temporárias](#mensagens-temporárias)
  - [Consultas de Usuário](#consultas-de-usuário)
    - [Verificar se um Número Tem WhatsApp](#verificar-se-um-número-tem-whatsapp)
    - [Buscar o Recado do Perfil](#buscar-o-recado-do-perfil)
    - [Buscar a Foto de Perfil](#buscar-a-foto-de-perfil)
    - [Assinar a Presença](#assinar-a-presença)
  - [Alterar o Perfil](#alterar-o-perfil)
    - [Alterar o Nome de Exibição](#alterar-o-nome-de-exibição)
    - [Alterar o Texto do Recado](#alterar-o-texto-do-recado)
    - [Alterar a Foto de Perfil](#alterar-a-foto-de-perfil)
    - [E-mail da Conta (endereço de recuperação)](#e-mail-da-conta-endereço-de-recuperação)
  - [Privacidade](#privacidade)
    - [Bloquear / Desbloquear Usuário](#bloquear--desbloquear-usuário)
    - [Obter a Lista de Bloqueados](#obter-a-lista-de-bloqueados)
    - [Ler as Configurações de Privacidade](#ler-as-configurações-de-privacidade)
    - [Atualizar as Configurações de Privacidade](#atualizar-as-configurações-de-privacidade)
    - [Atualizar o Modo Temporário Padrão](#atualizar-o-modo-temporário-padrão)
  - [Estado da Conta](#estado-da-conta)
    - [AB Props](#ab-props)
    - [Sincronização de Contatos](#sincronização-de-contatos)
    - [Avisos dos Termos de Serviço](#avisos-dos-termos-de-serviço)
  - [Comunidades](#comunidades)
    - [Criar uma Comunidade](#criar-uma-comunidade)
    - [Desativar / Excluir uma Comunidade](#desativar--excluir-uma-comunidade)
    - [Vincular Grupos a uma Comunidade](#vincular-grupos-a-uma-comunidade)
    - [Desvincular um Grupo de uma Comunidade](#desvincular-um-grupo-de-uma-comunidade)
    - [Subgrupos e Participantes da Comunidade](#subgrupos-e-participantes-da-comunidade)
  - [Newsletters (Canais)](#newsletters-canais)
    - [Criar uma Newsletter](#criar-uma-newsletter)
    - [Entrar / Sair de uma Newsletter](#entrar--sair-de-uma-newsletter)
    - [Consultar os Metadados da Newsletter](#consultar-os-metadados-da-newsletter)
    - [Atualizar a Descrição da Newsletter](#atualizar-a-descrição-da-newsletter)
    - [Publicar uma Atualização de Texto na sua Newsletter](#publicar-uma-atualização-de-texto-na-sua-newsletter)
    - [Ler as Publicações de um Canal](#ler-as-publicações-de-um-canal)
    - [Atualizações ao Vivo, Visualizações e Reações](#atualizações-ao-vivo-visualizações-e-reações)
    - [Silenciar, Listar e Consultar Canais](#silenciar-listar-e-consultar-canais)
    - [Publicar uma Mensagem que Você Codificou](#publicar-uma-mensagem-que-você-codificou)
  - [Perfil Comercial](#perfil-comercial)
  - [Grupos](#grupos)
    - [Criar um Grupo](#criar-um-grupo)
    - [Adicionar / Remover ou Rebaixar / Promover](#adicionar--remover-ou-rebaixar--promover)
    - [Alterar o Assunto](#alterar-o-assunto)
    - [Alterar a Descrição](#alterar-a-descrição)
    - [Alterar as Configurações](#alterar-as-configurações)
    - [Sair de um Grupo](#sair-de-um-grupo)
    - [Obter o Código de Convite](#obter-o-código-de-convite)
    - [Revogar o Código de Convite](#revogar-o-código-de-convite)
    - [Entrar Usando o Código de Convite](#entrar-usando-o-código-de-convite)
    - [Consultar Informações do Convite pelo Link](#consultar-informações-do-convite-pelo-link)
    - [Buscar Todos os Grupos](#buscar-todos-os-grupos)
    - [Consultar Metadados](#consultar-metadados)
    - [Obter a Lista de Solicitações de Entrada](#obter-a-lista-de-solicitações-de-entrada)
    - [Aprovar / Recusar Solicitação de Entrada](#aprovar--recusar-solicitação-de-entrada)
    - [Convites Pessoais](#convites-pessoais-1)
    - [Alternar Mensagens Temporárias no Grupo](#alternar-mensagens-temporárias-no-grupo)
- [IDs do WhatsApp](#ids-do-whatsapp)
- [Transporte](#transporte)
- [Criptografia de Mídia](#criptografia-de-mídia)
  - [Envio (Fluxo de Upload)](#envio-fluxo-de-upload)
  - [Recebimento (Fluxo de Download + Descriptografia)](#recebimento-fluxo-de-download--descriptografia)
- [Emulação de Dispositivo](#emulação-de-dispositivo)
  - [Início Rápido](#início-rápido-de-dispositivo)
  - [Perfis iOS](#perfis-ios)
  - [Perfis Android](#perfis-android)
  - [Definindo o Dispositivo pelo Node.js](#definindo-o-dispositivo-pelo-nodejs)
  - [Campos Personalizados de Dispositivo](#campos-personalizados-de-dispositivo)
  - [Sobrescritas de Versão e Token](#sobrescritas-de-versão-e-token)
  - [Quando o servidor responde 405 na conexão](#quando-o-servidor-responde-405-na-conexão)
  - [Descobrindo a que o 405 se opõe](#descobrindo-a-que-o-405-se-opõe)
- [Licença](#licença)

---

## CLI — Primeiros Passos

### Instalar a CLI

Instale o whalibmob globalmente para ter o comando `wa` disponível em qualquer lugar do seu sistema:

```sh
npm install -g whalibmob
```

Verifique a instalação:

```sh
wa version
```

### Configuração Inicial: Registrar um Número

O registro é um processo feito uma única vez. Você precisa de um número de telefone que consiga receber um SMS ou uma chamada de voz. **Use um número dedicado** — não use um número que já esteja ativo em um aparelho WhatsApp real.

**Passo 1 — solicite um código de verificação**

```sh
# via SMS (default)
wa registration --request-code 919634847671

# via voice call
wa registration --request-code 919634847671 --method voice

# via an old WhatsApp account
wa registration --request-code 919634847671 --method wa_old

# via flash call — WhatsApp rings the number and hangs up (Android only)
WA_OS=android wa registration --request-code 919634847671 --method flash

# via e-mail — o WhatsApp envia um código de 6 dígitos para o e-mail vinculado ao número
wa registration --request-code 919634847671 --method email_otp
```

A **flash call** não envia código nenhum para lugar algum. O WhatsApp liga para o número a partir de
um número descartável e derruba a chamada antes que ela possa ser atendida, e o código de
verificação *é* aquele número — os seus últimos 6 dígitos. Não atenda a chamada; ela se encerra
sozinha, e atendê-la não verifica nada.

**É preciso confirmar na hora.** O servidor dá pouco tempo a uma flash call (`flash_timeout`, 36
segundos nas respostas vistas), contado do pedido e não da chamada. Por isso o `wa` fica no prompt
depois de pedir, e há dois caminhos:

- **À mão:** digite o número inteiro que ligou, mais nada, e aperte enter.
- **Sozinho, no Termux do celular que toca:** o `wa` acompanha o registro de chamadas e confirma
  quando o número anunciado aparece nele. Isso pede o app Termux:API, o pacote `termux-api` e a
  permissão do registro de chamadas. Prepare antes de pedir o código:

```sh
pkg install termux-api
termux-call-log -l 1      # aceite a permissão que ele pede e rode mais uma vez
```

De outro terminal, o mesmo número vai em `--code`:

```sh
# o celular mostra uma chamada perdida de +34 657 555 123
wa registration --register 919634847671 --code 34657555123
```

Um código que chega tarde recebe `mismatch`, como um errado; o erro diz quantos segundos
tinham passado.

Três coisas para saber antes de escolher esse método:

- **Somente Android.** O iOS não tem API para ler o número de uma chamada recebida, então
  o WhatsApp nunca oferece flash call lá. Pedir flash call como iOS é recusado antes que qualquer
  requisição saia, então o número não gasta nenhuma tentativa para descobrir isso. Só que, a essa
  altura, o arquivo de sessão de um número novo já foi criado como iOS: apague-o antes de
  pedir de novo com `WA_OS=android`, ou o número continua como iOS.
- **O servidor decide.** A flash call não é oferecida para todo número ou país. Quando
  ele responde `no_routes`, a solicitação cai automaticamente para SMS e a sessão
  registra isso, para que o código SMS seja confirmado como um código SMS em vez de ser
  cortado como um identificador de chamadas.
- **O identificador de chamadas precisa estar visível.** Uma operadora que oculta o número de origem
  não deixa nada para ser lido.

Quando o servidor informa outro comprimento de código, ele é usado no lugar de seis. Defina
`WA_FLASH_CODE_LEN` para sobrescrever os dois.

**E-mail OTP** envia um código de verificação de 6 dígitos para o endereço de e-mail que a
conta WhatsApp daquele número tem associado. Esse método só funciona se o número já tiver um
e-mail vinculado à conta WhatsApp — se não houver e-mail cadastrado, o servidor retorna um
erro e você deve usar `sms` ou `voice` como fallback.

```sh
# solicitar via e-mail
wa registration --request-code 919634847671 --method email_otp

# confirmar com o código de 6 dígitos enviado pelo WhatsApp por e-mail
wa registration --register 919634847671 --code 123456
```

Duas coisas para saber antes de escolher esse método:

- **E-mail precisa estar vinculado.** Se o número nunca tiver tido um e-mail associado em
  Configurações do WhatsApp → Conta → Endereço de e-mail, o servidor rejeita a solicitação.
  Use `sms` ou `voice` nesse caso.
- **Só faz fallback para SMS em `no_routes`.** Quando o servidor responde `no_routes`, o
  whalibmob tenta `sms` automaticamente uma vez. Qualquer outra recusa é impressa como
  erro, e você pede de novo com `sms` ou `voice`.

**Defina o nome de exibição da conta durante o registro** com `--name`. Esse é o
nome que as pessoas que *não* salvaram seu número veem ao lado dele — nas
listas de participantes de grupos, nas notificações e junto às suas mensagens. Use aspas se ele
contiver espaços:

```sh
wa registration --request-code 919634847671 --name "Ricardo Trade"
```

O nome é guardado junto com a sessão e anunciado em toda conexão a partir de
então. O registro em si não carrega nome nenhum — o servidor o descobre quando a sessão
se conecta — então um número registrado sem `--name` não tem nome até que um seja definido.
Ele pode ser informado em qualquer um dos dois passos do registro, e alterado depois com `/name`.

**Escolhendo o celular.** Um número novo se registra como um **iPhone 18 Pro Max**,
a menos que você diga outra coisa. Defina `WA_OS` e `WA_DEVICE` antes de iniciar o `wa`:

```sh
export WA_OS=ios
export WA_DEVICE=iphone_18_pro
wa
```

`WA_DEVICE` aceita qualquer chave das tabelas [iOS](#perfis-ios) e
[Android](#perfis-android). `unset WA_OS WA_DEVICE` volta ao padrão.

**Registrar como Android** é o mesmo comando, com a plataforma indicada. Nada
mais a preparar — veja [o que acontece por trás desse único comando](#registrando-como-android).

Linux, macOS, Termux:

```sh
WA_OS=android WA_DEVICE=samsung-s25-ultra wa registration --request-code 919634847671 --debug
```

Windows, Prompt de Comando — `set` em uma linha própria, porque `VAR=value` na frente de
um comando é sintaxe Unix e o Windows a recusa:

```bat
set WA_OS=android
set WA_DEVICE=samsung-s25-ultra
wa registration --request-code 919634847671 --debug
```

Windows, PowerShell:

```powershell
$env:WA_OS = "android"
$env:WA_DEVICE = "samsung-s25-ultra"
wa registration --request-code 919634847671 --debug
```

Um arquivo `.env` no diretório de onde você executa funciona igual em qualquer sistema e evita
repetir tudo isso — veja [Início Rápido de Dispositivo](#início-rápido-de-dispositivo). O `--debug` imprime
cada requisição e resposta, o que vale a pena ter na primeira vez: a linha `DEVICE_IDENTITY`
nomeia a plataforma que realmente foi enviada, para você ver se as variáveis
chegaram.

As variáveis só importam para o comando que *cria* a sessão. Aquilo com que uma
sessão foi registrada fica gravado dentro dela, então o passo de confirmação e todas as
conexões posteriores seguem a sessão, e não o que o shell estiver carregando na hora.

A CLI envia a solicitação do código, imprime o resultado e então **continua aberta** no shell interativo. Você verá:

```
requesting sms code for +919634847671...
  status  sent
  important: enter the code within 10 minutes
  run: wa registration --register 919634847671 --code <code>

staying in shell — use /reg confirm 919634847671 <code> to complete
wa>
```

**Passo 2 — confirme o código que você recebeu**

Você pode rodar o comando direto:

```sh
wa registration --register 919634847671 --code 123456
```

Ou digitá-lo no shell que continuou aberto:

```sh
wa> /reg confirm 919634847671 123456
```

Em caso de sucesso o comando direto imprime:

```
verifying code for +919634847671...
registered  session saved to /home/user/.waSession/919634847671/919634847671.json
run: wa connect 919634847671

staying in shell — type /connect 919634847671 to start chatting
wa>
```

e o `/reg confirm` imprime:

```
verifying...
registered  session saved to /home/user/.waSession/919634847671/919634847671.json
  name        not set — run /name <text> after connecting
now run: /connect 919634847671
```

**Verifique se um número já tem WhatsApp**

```sh
wa registration --check 919634847671
```

Saída:

```
checking +919634847671...
  status  registered
  note    Number is registered on WhatsApp.

staying in shell — type /help for commands
wa>
```

Status possíveis: `registered` · `registered_blocked` · `not_registered` · `cooldown` · `unknown`

A verificação não é silenciosa: quando a primeira consulta não resolve, ela solicita um
código de verdade, primeiro por um WhatsApp existente e depois por SMS, então um código
pode chegar ao número.

### CLI Conectar

Depois de registrar, conecte-se com:

```sh
wa connect 919634847671
```

O shell abre com um prompt persistente:

```
connecting to +919634847671...
connected as +919634847671
wa +919634847671>
```

> [!TIP]
> **O shell nunca sai sozinho.** Ele fica aberto até você digitar `/quit` ou pressionar Ctrl+C. Isso vale para todo comando que o abre: registro, conexão, pareamento. O `wa connect` de um número sem sessão imprime como criar uma e sai.

Use uma pasta de autenticação diferente com `--session`:

```sh
wa connect 919634847671 --session /data/my-sessions
```

A CLI pergunta uma única vez, na primeira execução, como chamar essa pasta, e guarda a resposta em
`~/.whalibmob.json`. Cada número ganha a sua própria pasta lá dentro — veja
[Salvando e Restaurando Sessões](#salvando-e-restaurando-sessões).

As opções podem vir antes do comando ou depois dele, e `--nome=valor` é o mesmo
que `--nome valor`: `wa --session /data/my-sessions connect 919634847671`.

**Um número registrado guarda um registro das suas mensagens.** A CLI grava o
que o número envia e recebe na pasta da sessão, a partir do registro (para um
número registrado antes, a partir da primeira conexão com o registro ligado),
para que um companion vinculado depois (o WhatsApp Web, veja
[Comandos de Companion](#comandos-de-companion-aprovando-o-whatsapp-web)) possa
receber isso como histórico de conversas. Passe `--no-message-store` para não
guardar nada:

```sh
wa connect 919634847671 --no-message-store
```

Sem registro não há nada para entregar, e o `/link-code` avisa isso. A
biblioteca faz o contrário e não guarda nada a menos que seja pedido
([`messageStore`](#api-da-biblioteca-para-o-histórico-de-conversas)).

Se os arquivos do registro estiverem danificados, o armazenamento se recusa a
abrir (`PRIMARY_MESSAGE_STORE_LOG_CORRUPT` ou
`PRIMARY_MESSAGE_STORE_SNAPSHOT_CORRUPT`) e as mensagens continuam sem ele. O
`--reset-message-store` o começa de novo: os arquivos danificados são mantidos,
renomeados para `<arquivo>.corrupt-<hora>`, e o registro começa de agora,
contado como ligado nesse momento. Ele não pode ser combinado com
`--no-message-store`.

```sh
wa connect 919634847671 --reset-message-store
```

O registro de um número fica aberto em um programa de cada vez. Um segundo `wa`
na mesma pasta de sessão, aqui ou em outro processo, tem o registro recusado
(`PRIMARY_MESSAGE_STORE_BUSY`) e roda sem ele; o erro nomeia quem o segura
(pid, host, desde quando). Feche o outro, ou espere ele terminar, e então
`/reconnect`.

Um `wa` que caiu onde o seu fim não pode ser provado daqui (rodava em outra
máquina ou em outro contêiner, o seu pid passou para outro programa, ou ele
morreu antes de escrever o seu nome na trava) deixa o registro recusado para
sempre. O `--unlock-message-store` é a saída: antes de o registro abrir, ele
mostra quem segura a trava e pergunta `[y/N]`; Enter é não, e só `y` a quebra.
Responda `y` apenas quando nenhum outro `wa` estiver usando o número. Um `wa`
que na verdade ainda estava rodando para de guardar mensagens na sua próxima
gravação (`PRIMARY_MESSAGE_STORE_LOST`), e o que ele guardou continua lá.

```sh
wa connect 919634847671 --unlock-message-store
connecting to +919634847671...
the message store of +919634847671 is locked by pid 4242 on old-box, since 2026-11-02 15:31
  Break it only if no other wa is using this number: one that stopped, or ran on a machine or in a container that no longer runs it.
  A wa that is in fact still running stops keeping messages at its next write; what it already kept stays in the store.
break the lock held by pid 4242 on old-box?  [y/N] y
broke the message store lock held by pid 4242 on old-box
```

Ele age uma vez, no primeiro número para o qual a execução abre um registro:
`wa connect`, o `/connect` do shell quando o `wa` foi iniciado com ele, ou um
registro (`/reg confirm`, `wa registration --register` num terminal). O
`wa listen` não pode perguntar: com a opção e uma trava segurada, ele nomeia
quem a segura e sai. Registrar um número de novo põe o registro anterior de
lado sob a mesma trava, então um registro que outro `wa` segura não é movido: o
aviso nomeia quem o segura.

> [!IMPORTANT]
> **Se isso for recusado com `405`, não registre o número de novo.** A conta
> está bem; o servidor recusou a versão que a conexão anunciou. Verifique se existe uma
> `WA_VERSION` no seu shell ou em um arquivo `.env` no diretório de onde você rodou o
> comando — ela sobrescreve a versão com que a sessão foi registrada, e uma versão
> velha deixada ali recusa toda conexão feita a partir daquele diretório. Veja
> [Quando o servidor responde 405 na conexão](#quando-o-servidor-responde-405-na-conexão).

### CLI Código de Pareamento

Se o número já estiver em uso em um celular, ou se o SMS de verificação nunca chegar, vincule-se à conta existente.

O `wa connect` descobre para qual dos dois modos um número está configurado lendo os arquivos de sessão dele. O `/connect` no shell faz o mesmo e informa qual escolheu, `companion (pairing code)` ou `primary device (sms)`:

```
wa> /connect 919634847671
connecting as companion (pairing code)...
```

Um número pode ter os dois — registrado por SMS como dispositivo próprio, e vinculado como companion a outra conta. Quando ele tem os dois, vence o que foi usado mais recentemente. Um registro pela metade não conta como sessão de jeito nenhum. Quando não há nada com que conectar, ele avisa e nomeia os dois comandos que criariam uma sessão, em vez de escolher um lado.

Force um dos dois:

```sh
wa connect 919634847671 --sms
wa connect 919634847671 --pair
```

Ou vá direto para a vinculação:

```sh
wa pair 919634847671
```

```
linking +919634847671 to an existing WhatsApp account...

  ────────────────────────────────────────────────────────
  pairing code   K7M2-QX4B
  ────────────────────────────────────────────────────────
  on the phone that owns +919634847671:
    WhatsApp → Settings → Linked Devices → Link a device
    → Link with phone number instead → enter the code above

  the code is valid for a few minutes; waiting...

  linked as 919634847671:7@s.whatsapp.net  (112713111982325:7@lid)
  device slot 7  ·  primary is android
  finishing handshake...
connected as +919634847671  (web / companion)
  history  INITIAL_BOOTSTRAP  chats=214  contacts=486
wa +919634847671>
```

Uma vez vinculado, o `wa connect` simples reconecta sem pedir um código novo. Para escolher o seu próprio código, passe-o como segundo argumento — exatamente 8 caracteres:

```sh
wa pair 919634847671 MYCODE12
```

O prompt de debug funciona igual nos dois modos. Responda `y` na inicialização, ou passe `--debug`, para ver cada stanza da troca de pareamento:

```sh
wa pair 919634847671 --debug
```

#### As duas perguntas da inicialização

Um comando que conecta pergunta duas coisas antes: `do you want debug full?`
(imprimir cada stanza) e se você quer fazer uma doação. Nenhuma das duas é
feita quando a entrada não é um terminal (um script, um pipe, um serviço), nem
pelos comandos que nunca conectam (`version`, `help`, `apk-material`,
`refresh-version`, `migrate-sessions`). Para respondê-las de antemão:

| Configuração | Efeito |
|---|---|
| `--debug` ou `WA_DEBUG=1` | Imprime cada stanza, sem perguntar |
| `--no-debug`, `--quiet`, `-q` ou `WA_DEBUG=0` | Não imprime nenhuma, sem perguntar |
| `--trace-bytes` | Enquanto as stanzas são impressas, mostra também os bytes brutos de cada uma |
| `WA_NO_DONATE=1` | Pula a pergunta da doação |

De dentro do shell:

```sh
wa> /pair 919634847671
wa> /connect 919634847671 pair
wa> /connect 919634847671 sms
```

### Modo de Escuta

Conecta e imprime todos os eventos recebidos no terminal. O processo continua vivo indefinidamente até você pressionar Ctrl+C:

```sh
wa listen 919634847671
```

Saída conforme as mensagens chegam:

```
connected  listening on +919634847671  (Ctrl+C to stop)
  ────────────────────────────────────────────────────────
  time                    2025-03-13 10:00:05
  from                    919634847671@s.whatsapp.net
  id                      3EB0ABCDEF123456
  text                    Hello there!
```

O `wa listen` só funciona para um número registrado como dispositivo próprio; para um
que está apenas vinculado como companion, use `wa connect`.

### Outros Comandos

| Comando | O que faz |
|---|---|
| `wa` | Abre o shell sem conectar |
| `wa apk-material --download` | Baixa o APK do WhatsApp do Google Play e salva o material de token do Android |
| `wa apk-material <base.apk> [split.apk ...]` | O mesmo a partir de um APK que você tem; `--out <file>` escolhe onde gravar |
| `wa refresh-version <phone>` | Atualiza a versão que uma sessão anuncia (`--all` para todas as sessões, `--version <x>` para indicar uma) |
| `wa migrate-sessions [phone]` | Move as sessões do layout plano antigo para uma pasta cada |
| `wa version` / `wa help` | Imprime a versão / o uso |

`--business` registra ou conecta como WhatsApp Business, o mesmo que
`WA_BUSINESS=1`. `wa reg` é a forma curta de `wa registration`.

---

## CLI — Comandos do Shell Interativo

Depois de rodar `wa connect <phone>`, os recursos mais usados da biblioteca ficam disponíveis como `/comandos`. Digite `/help` a qualquer momento para ver todos os comandos.

> [!NOTE]
> Os JIDs podem ser escritos como números de telefone simples (ex.: `919634847671`) — o shell acrescenta `@s.whatsapp.net` automaticamente. Para grupos, use o JID completo com `@g.us`.

### Comandos de Mensagens

#### Enviar Texto

```sh
wa> /send 919634847671 Hello, how are you?
sending...
sent  3EB0ABCDEF123456  (184ms)

# to a group
wa> /send 120363000000000000@g.us Hello everyone!
```

#### Enviar Imagem

```sh
wa> /image 919634847671 ./photo.jpg
wa> /image 919634847671 ./photo.jpg Look at this!
```

O segundo argumento é o caminho do arquivo. O terceiro argumento, opcional, é a legenda.

#### Enviar Vídeo

```sh
wa> /video 919634847671 ./clip.mp4
wa> /video 919634847671 ./clip.mp4 Watch this
```

#### Enviar Áudio

Envia o arquivo como um anexo de áudio comum:

```sh
wa> /audio 919634847671 ./song.mp3
```

#### Enviar Mensagem de Voz

Envia o arquivo como está, como mensagem de voz (push-to-talk), então ele já deve ser OGG/Opus:

```sh
wa> /ptt 919634847671 ./voice.ogg
```

#### Enviar Documento

```sh
wa> /doc 919634847671 ./report.pdf
wa> /doc 919634847671 ./report.pdf "Q1 Report.pdf"
```

O terceiro argumento, opcional, sobrescreve o nome de arquivo exibido.

#### Enviar Figurinha

O arquivo precisa estar no formato WebP:

```sh
wa> /sticker 919634847671 ./sticker.webp
```

#### Pacote de Figurinhas, Vídeo Redondo, Visualização Única

```sh
# todo .webp de uma pasta; cover.png ou cover.webp nela é o ícone do pacote
wa> /stickerpack 919634847671 ./cats My cats | Me

wa> /ptv 919634847671 ./note.mp4

# uma foto, um vídeo, uma mensagem de voz ou um texto que abre uma vez
wa> /once 919634847671 ./photo.jpg only for you
wa> /once 919634847671 the code is 1234
```

#### Evento

```sh
wa> /event 120363000000000000@g.us Dinner | 2027-05-01 18:00 | end=2027-05-01 21:00 | place=Our place | call=video | remind=15

# responder a um: o id dele e quem o enviou ("me" para um seu)
wa> /rsvp 120363000000000000@g.us 3EB0ABCDEF123456 919634847671 going 1
```

#### Listas de Transmissão

```sh
wa> /broadcast create Family | 919634847671 40712345678
1790000000@broadcast  Family  2 people
wa> /broadcast send 1790000000 Happy New Year!
wa> /broadcast add 1790000000 40700000000
wa> /broadcast quota
```

#### Nome de Usuário e Denúncias

```sh
wa> /username check ana.maria
wa> /username set ana.maria 1234
wa> /username find ion 4321

wa> /report 919634847671 block
wa> /report admins 120363000000000000@g.us 3EB0ABCDEF123456
```

#### Enviar Enquete (CLI)

Separe a pergunta das opções usando `|`. São necessárias pelo menos duas opções. Opcionalmente acrescente `selectable=N` para limitar quantas opções cada votante pode escolher (0 = qualquer quantidade):

```sh
# single-choice poll (selectable=1)
wa> /poll 919634847671 Best language? | JavaScript | Python | Rust | selectable=1

# unlimited-choice poll (default)
wa> /poll 120363000000000000@g.us Pick your favourites | Red | Green | Blue
```

#### Reagir a uma Mensagem

```sh
wa> /react 919634847671 3EB0ABCDEF123456 👍

# take your reaction back
wa> /react 919634847671 3EB0ABCDEF123456 remove

# a message you sent yourself
wa> /react 919634847671 3EB0ABCDEF123456 👍 me

# in a group, name who sent the message
wa> /react 120363000000000000@g.us 3EB0ABCDEF123456 👍 919634847671
```

O ID da mensagem aparece na exibição da mensagem recebida como `id`.

#### Editar uma Mensagem

> [!NOTE]
> A edição só é possível dentro de 15 minutos após o envio original.

```sh
wa> /edit 919634847671 3EB0ABCDEF123456 Corrected text here
```

#### Apagar uma Mensagem

```sh
# forget it here only: nothing is sent, so your phone keeps it
wa> /delete 919634847671 3EB0ABCDEF123456

# delete for everyone (revoke), for a message you sent
wa> /delete 919634847671 3EB0ABCDEF123456 all

# as a group admin, somebody else's message: name who sent it
wa> /delete 120363000000000000@g.us 3EB0ABCDEF123456 all 919634847671
```

#### Publicar um Status / Story

Publica um Status de texto visível para os seus contatos:

```sh
wa> /status Good morning everyone!
status posted  3EB0ABCDEF123456

# or a file: image, video or audio
wa> /status image ./photo.jpg Look at this!
```

#### Encaminhar uma Mensagem

Envia uma mensagem com a marcação de encaminhada:

```sh
wa> /forward 919634847671 This message was forwarded
```

#### Responder a uma Mensagem (CLI)

Cita e responde a uma mensagem específica. Você precisa do ID da mensagem (mostrado como `id` no log de recebimento) e do JID de quem enviou.

```sh
# DM — senderJid is the same as the chat JID
wa> /reply 919634847671 3EB0XXXXXXXX 919634847671 Got it, thanks!

# Group — senderJid is the member who sent the original message
wa> /reply 120363000000000000@g.us 3EB0XXXXXXXX 919634847671 Agreed!
```

O ID da mensagem é impresso quando uma mensagem chega:
```
  id                    3EB0C5BA7XXXXXXXX
```

#### Enviar Localização (CLI)

Envia um pino de localização GPS. Latitude e longitude são obrigatórias; nome e endereço (separados por `|`) são opcionais:

```sh
# lat/lon only
wa> /location 919634847671 48.8566 2.3522

# with name
wa> /location 919634847671 48.8566 2.3522 Eiffel Tower

# with name and address (separate with |)
wa> /location 919634847671 48.8566 2.3522 Eiffel Tower | Champ de Mars, Paris

# to a group
wa> /location 120363000000000000@g.us 51.5074 -0.1278 London
```

#### Enviar Contato / vCard (CLI)

Envia um cartão de contato. A string do vCard precisa seguir o formato vCard v3. Coloque-a entre aspas no shell:

```sh
wa> /vcard 919634847671 "Alice Smith" "BEGIN:VCARD\nVERSION:3.0\nFN:Alice Smith\nTEL;TYPE=CELL:+919634847671\nEND:VCARD"
```

Cada `\n` vira uma quebra de linha, de que um vCard precisa. Variáveis do shell como
`$VCARD` não são expandidas no prompt `wa>`. Pelo Node.js é o
[`client.sendContact()`](#mensagem-de-contato-vcard).

#### Enviar Mensagens Interativas (CLI)

Botões, listas, carrosséis, os botões antigos e as mensagens de template, e respostas a
fluxos. As partes são separadas por `|`: a primeira é o texto, uma parte que começa com
`--` é uma opção, e qualquer outra é um botão (ou uma linha da lista). Digite um comando
sozinho para ver as opções dele e um exemplo. O guia completo, em inglês, está em
[docs/interactive-buttons.md](docs/interactive-buttons.md).

```sh
# link, call and copy buttons (Label=https://… / Label=call:<num> / Label=copy:<code>)
wa> /button 919634847671 Check our offer! | --footer whalibmob | Open=https://example.com | Call=call:15551234567 | Copy=copy:PROMO2026

# up to 10 quick replies (Label, or Label=<id>), with an image on top
wa> /button 919634847671 How was your order? | --image ./banner.jpg | Good=good | OK=ok | Bad=bad

# a "send location" button, under a location header
wa> /button 919634847671 We are here | --location 44.4268 26.1025 Bucharest | Share yours=location:

# a list menu: # Section, then id=Title ~ description
wa> /list 919634847671 What would you like? | --button See the menu | # Pizza | margherita=Margherita ~ Tomato, mozzarella | diavola=Diavola | # Drinks ~ New | cola=Cola

# a carousel: --card <image or video>, then that card's --title, --body and buttons
wa> /carousel 919634847671 Our picks | --card ./shoes.jpg | --title Runner | --body €79 | Buy=https://example.com/runner | --card ./boots.jpg | --title Hiker | Buy=https://example.com/hiker

# the older buttons message (up to 3, Label=id)
wa> /legacybuttons 919634847671 Confirm your booking? | --title Booking | Confirm=yes | Cancel=no

# a template: link, call and quick-reply buttons (up to 3)
wa> /template 919634847671 Your order has shipped | --title Order #1042 | Track=https://example.com/track/1042 | Support=call:15551234567 | Thanks!

# answer a native flow: name | params JSON | text
wa> /flowreply 919634847671 galaxy_message | {"id": "slot_18"} | Booked for 18:00
```

Quando alguém toca em um botão ou escolhe uma linha, o shell imprime a resposta com
`type` (button reply / list reply / flow reply), `choice` (o rótulo e o seu id) e
`answers` (a mensagem que foi respondida).

---

### Comandos de Presença

#### Definir Online / Offline

```sh
wa> /online
wa> /offline
```

#### Indicadores de Digitando e Gravando

```sh
# show "typing…" in a chat
wa> /typing 919634847671

# show "recording audio…" in a chat
wa> /recording 919634847671

# stop the indicator
wa> /stop 919634847671
```

#### Assinar a Presença de um Contato

Assina os eventos de online/offline de um contato. O shell imprime as atualizações de presença conforme elas chegam:

```sh
wa> /subscribe 919634847671
subscribed to 919634847671@s.whatsapp.net

# when they come online:
  presence  919634847671@s.whatsapp.net  online
```

---

### Comandos de Perfil

#### CLI Alterar Nome de Exibição

```sh
wa> /name My Bot Name
name announced and saved for reconnect; linked-device App State write unconfirmed
the other phone may refresh its ~name when it receives your next message
```

#### CLI Alterar Texto do Recado

```sh
wa> /about Available 24/7 for support
about updated
```

`about updated` agora significa que o recado foi lido de volta do servidor e confere
com o que você digitou. Quando o servidor aceita a stanza mas ainda relata outra
coisa, ele avisa — e se o recado está armazenado mas oculto, ele diz qual
configuração de privacidade está escondendo o recado.

#### CLI Alterar Foto de Perfil

Lê a imagem do disco, corta em formato quadrado, redimensiona para 640×640 e envia
como sua foto de perfil. JPEG, PNG, GIF e BMP não precisam de nada instalado; WebP e
HEIC precisam de `ffmpeg` ou `jimp`.

```sh
wa> /photo ./avatar.jpg
profile picture updated  id=1753912045

wa> /photo remove
profile picture removed
```

#### CLI Alterar Configurações de Privacidade

```sh
wa> /privacy last_seen contacts
wa> /privacy profile_picture contacts
wa> /privacy status contacts
wa> /privacy online match_last_seen
wa> /privacy read_receipts none
wa> /privacy groups_add contacts
privacy updated  groups_add = contacts

# with nothing after it: show the current settings
wa> /privacy
```

Cada tipo aceita apenas os seus próprios valores; qualquer outro é recusado antes de ser enviado:

| Tipo | Valores |
|---|---|
| `last_seen` · `profile_picture` · `status` · `groups_add` | `all` · `contacts` · `contact_blacklist` · `none` |
| `read_receipts` | `all` · `none` |
| `online` | `all` · `match_last_seen` |
| `call_add` | `all` · `known` |
| `messages` | `all` · `contacts` |
| `defense` | `on_standard` · `off` |
| `stickers` | `contacts` · `contact_allowlist` · `none` |

#### CLI E-mail da Conta (endereço de recuperação)

A conta pode ter um endereço de e-mail, usado para recuperar o acesso caso o
número seja perdido ou o PIN de verificação em duas etapas seja esquecido.

> [!NOTE]
> O `/email` **não** pede o código de registro. Registre o número primeiro
> (`--method sms`, `voice`, `wa_old`, `flash` ou `email_otp`), conecte, e só
> então vincule um e-mail. Funciona em uma conta **primária**; um vínculo de companion (QR/pareamento) não pode usar.

Vincule o endereço, peça um código, leia-o na caixa de entrada, envie-o, confirme:

```sh
wa> /email set nome@example.com
  email bound: nome@example.com
  next:  /email request    then  /email verify <code>

wa> /email request
  code sent — check the inbox, then:  /email verify <code>

wa> /email verify 123456
  code accepted for nome@example.com
  finishing:  /email confirm

wa> /email confirm
  email confirmed

wa> /email status
  email      nome@example.com
  verified   yes
  confirmed  yes
```

`/email request` aceita um idioma e país opcionais (ex.: `/email request pt BR`)
que apenas escolhem o idioma em que o e-mail é escrito — o código é o mesmo.

#### CLI Verificação em Duas Etapas (PIN 2FA)

Um PIN de seis dígitos que o WhatsApp pede sempre que o número é registrado de novo em
outro aparelho. Só em contas primárias, depois de registrar e conectar.

```sh
wa> /2fa status
wa> /2fa set 123456
```

Com um e-mail de recuperação, um código é enviado para o endereço:

```sh
wa> /2fa set 123456 nome@example.com
  two-step PIN set (enabled)
  recovery email bound: nome@example.com
  code sent — check the inbox, then:  /2fa verify <code>
```

Envie o código recebido e confira; `/2fa remove` desliga o PIN:

```sh
wa> /2fa verify 298409
wa> /2fa status
wa> /2fa remove
```

Se o código expirou, peça outro com `/email request`. A API para Node.js e os códigos de
erro estão, em inglês, em [Two-Step Verification](docs/two-step-verification.md).

---

### Comandos de Contatos

#### Verificar Quem Tem WhatsApp

Verifica vários números de telefone (apenas dígitos, sem `+`) e lista quais estão registrados no WhatsApp:

```sh
wa> /whatsapp 919634847671 12345678901
checking...
  has WhatsApp (1)
    919634847671@s.whatsapp.net
```

Números sem WhatsApp ficam fora da lista; quando nenhum tem, ele imprime
`none of those numbers have WhatsApp`.

#### Obter a URL da Foto de Perfil

Retorna a URL do CDN para a foto de perfil de um contato ou grupo:

```sh
wa> /picture 919634847671
  https://mmg.whatsapp.net/v/...
  id  1753912045

# with a file name, download it too
wa> /picture 919634847671 ./avatar.jpg

wa> /picture 120363000000000000@g.us
  https://mmg.whatsapp.net/v/...
```

#### Obter o Recado de um Contato

Busca a bio / texto de recado de um contato:

```sh
wa> /contact about 919634847671
  Available 24/7
```

---

### Comandos de Gerenciamento de Conversas

Em uma sessão **vinculada** (código de pareamento), esses comandos escrevem no app state, então uma
alteração feita aqui chega ao seu celular e a todos os outros dispositivos vinculados.

Em uma sessão por **SMS**, este dispositivo é o principal e não existe chave de app state
a menos que você tenha vinculado um companion a ele. `/mute`, `/unmute` e `/read` ainda
enviam a requisição que um dispositivo principal faz para si mesmo; `/pin`, `/archive` e `/star`
atualizam somente esta sessão. O comando informa o que aconteceu:

```sh
wa> /pin 919634847671
pinned  (this session only — no app state key)
```

#### Marcar como Lida / Não Lida

```sh
wa> /read   919634847671
wa> /unread 919634847671

# with message ids: send read receipts for those messages instead
wa> /read 919634847671 3EB0ABCDEF123456
marked read  1 message(s) in 919634847671@s.whatsapp.net
```

As mensagens recebidas são marcadas como lidas conforme chegam, que é o que o
remetente vê como os tiques azuis. Para parar com isso neste shell, e para ligar
de novo:

```sh
wa> /autoread off
auto read receipts  off
wa> /autoread on
```

A opção da biblioteca por trás disso é `new WhalibmobClient({ autoRead: false })`.

#### Silenciar / Reativar Som

```sh
# mute for 60 minutes
wa> /mute 919634847671 60

# mute indefinitely
wa> /mute 919634847671

# unmute
wa> /unmute 919634847671
```

#### Fixar / Desafixar

```sh
wa> /pin   919634847671
wa> /unpin 919634847671
```

#### Arquivar / Desarquivar

```sh
wa> /archive   919634847671
wa> /unarchive 919634847671
```

#### Favoritar / Desfavoritar uma Mensagem (CLI)

Acrescente `me` quando a mensagem for uma que você enviou — isso faz parte de como o favorito é
arquivado, então omitir isso na sua própria mensagem favorita a coisa errada.

```sh
wa> /star   919634847671 3EB0ABCDEF123456 me
wa> /unstar 919634847671 3EB0ABCDEF123456
```

<a id="cli-app-state"></a>

#### Sincronizar o App State

Traz os itens fixados, arquivados, silenciados, favoritos e nomes de contato alterados no seu celular ou
em outro dispositivo vinculado. Isso acontece sozinho sempre que o servidor avisa que
algo mudou; o comando serve para puxar sob demanda.

```sh
wa> /appstate
syncing app state...
  ──────────────────────────────────────────────────
  critical_block        v3   0 change(s)
  critical_unblock_low  v18  2 change(s)
  regular_high          v7   0 change(s)
  regular_low           v41  3 change(s)
  regular               v2   0 change(s)
  total                 5 change(s) applied
  ──────────────────────────────────────────────────

# just one part of it
wa> /appstate regular_low

# throw away what we hold and re-read everything
wa> /appstate --snapshot
```

As alterações que chegam sozinhas são impressas conforme aparecem:

```sh
  pinned  919634847671@s.whatsapp.net
  muted  120363000000000000@g.us  until 2026-08-01T09:00:00.000Z
  contact  12345678901@s.whatsapp.net  → Ion
```

Se o seu celular ainda não tiver compartilhado uma chave de sincronização com esta sessão, o comando avisa
— deixe o WhatsApp aberto no celular por um instante e tente de novo.

<a id="cli-restriction"></a>

#### Contagem Regressiva de Restrição da Conta

Quando o WhatsApp restringe uma conta, novas conversas são recusadas com o erro 463 até
a restrição expirar — normalmente cerca de cinco horas na primeira vez. O `/restriction` pergunta ao
servidor quanto tempo falta e depois faz a contagem regressiva, a cada segundo, no mesmo lugar:

```sh
wa> /restriction
checking account restriction...
  ──────────────────────────────────────────────────
  status                RESTRICTED
  reason                too many people you messaged blocked or reported you
  type                  BIZ_QUALITY
  ends at               2026-07-28 19:41:12 UTC
  remaining             04:59:22
  ──────────────────────────────────────────────────
  New chats with people you have never messaged are refused with
  error 463 until this expires. Existing conversations keep working,
  and sending more only makes the restriction longer.

  press any key to stop watching
  restricted — 04:59:20 remaining
```

A última linha se reescreve a cada segundo — `04:59:20`, `04:59:19`, … — e
para sozinha no momento em que a restrição é levantada. Qualquer tecla encerra o acompanhamento; a
restrição não é afetada de nenhuma forma. `/limit` é o mesmo comando.

Para ver os números sem a contagem regressiva:

```sh
wa> /restriction --once
```

Para conferir a exibição sem precisar esperar ser restringido, o `--demo` faz a contagem regressiva de
uma restrição inventada. Nada é enviado, nada é pedido ao servidor e
nada fica para trás quando termina. Precisa de uma sessão conectada:

```sh
wa> /restriction --demo
  ──────────────────────────────────────────────────
  status                RESTRICTED  (demo — not real)
  reason                too many people you messaged blocked or reported you
  remaining             05:00:00
  ──────────────────────────────────────────────────
  press any key to stop watching
  restricted — 04:59:57 remaining
```

`--demo 90` usa noventa segundos em vez das cinco horas padrão, o que é
curto o bastante para você ver a contagem chegar a zero e parar sozinha.


Uma conta que está tudo bem avisa e retorna imediatamente:

```sh
wa> /restriction
checking account restriction...
  ──────────────────────────────────────────────────
  status                not restricted — you can start new chats
  ──────────────────────────────────────────────────
```

Você não precisa rodar o comando para descobrir. Quando o servidor avisa que uma
restrição começou ou foi levantada, o shell imprime isso:

```sh
  ACCOUNT RESTRICTED — too many people you messaged blocked or reported you, 04:59:58 remaining
  run /restriction to watch the countdown
```

#### CLI Mensagens Temporárias

| Duração | Segundos |
|---|---|
| Desligado | 0 |
| 24 horas | 86400 |
| 7 dias | 604800 |
| 90 dias | 7776000 |

```sh
# set 1-day timer on a DM
wa> /ephemeral 919634847671 86400

# set 1-week timer on a group
wa> /ephemeral 120363000000000000@g.us 604800

# turn off
wa> /ephemeral 919634847671 0
```

#### Temporizador Padrão de Mensagens Temporárias

Define o temporizador efêmero padrão global aplicado a todas as **novas** conversas:

```sh
wa> /ephemeral-default 86400
default ephemeral timer set to 86400s for all new chats

# turn off
wa> /ephemeral-default 0
default ephemeral timer set to 0s for all new chats
```

Aceita os mesmos valores de `/ephemeral`: 0, 86400, 604800, 7776000.

#### Bloquear / Desbloquear

```sh
wa> /block   919634847671
blocked  919634847671@s.whatsapp.net  (2 blocked in total)

wa> /unblock 919634847671
unblocked  919634847671@s.whatsapp.net  (1 blocked in total)
```

#### Ver a Lista de Bloqueados

```sh
wa> /blocklist
  blocked (2)
    919634847671@s.whatsapp.net
    12345678901@s.whatsapp.net
```

---

### Comandos de Grupos

#### CLI Criar um Grupo

```sh
wa> /group create MyGroup 919634847671 12345678901
creating group...
created  120363000000000000@g.us
  subject  MyGroup
  members  919634847671@s.whatsapp.net, 12345678901@s.whatsapp.net
```

#### CLI Sair de um Grupo

```sh
wa> /group leave 120363000000000000@g.us
left  120363000000000000@g.us
```

#### Adicionar / Remover Participantes

```sh
# add participants
wa> /group add 120363000000000000@g.us 919634847671 12345678901
  added  919634847671@s.whatsapp.net
  failed  12345678901@s.whatsapp.net  — their privacy settings do not allow it (403)  · can be invited instead

# remove participants
wa> /group remove 120363000000000000@g.us 919634847671
  removed  919634847671@s.whatsapp.net
```

Vários participantes podem ser listados, separados por espaços. O servidor decide cada um
separadamente: os que deram certo dividem uma linha, e cada um que falhou tem a sua
própria linha com o motivo.

#### Promover / Rebaixar Administradores

```sh
# promote to admin
wa> /group promote 120363000000000000@g.us 919634847671

# demote from admin
wa> /group demote 120363000000000000@g.us 919634847671
```

#### Alterar o Nome do Grupo

```sh
wa> /group subject 120363000000000000@g.us New Group Name
subject updated
```

#### Alterar a Descrição do Grupo

```sh
wa> /group desc 120363000000000000@g.us This is the group for project updates
description updated
```

#### Alterar a Foto do Grupo

Lê a imagem do disco e a define como foto de perfil do grupo. Você precisa ser administrador.

```sh
wa> /group photo 120363000000000000@g.us ./group-logo.jpg
group picture updated  id=1705315800
```

#### Obter o Link de Convite

```sh
wa> /group invite 120363000000000000@g.us
  https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv
```

#### Revogar o Link de Convite

Invalida o link de convite atual e gera um novo:

```sh
wa> /group revoke 120363000000000000@g.us
invite link revoked
  new link  https://chat.whatsapp.com/ZyXwVuTsRqPoNmLkJiHgFe
```

#### Entrar em um Grupo pelo Código de Convite

Passe o código ou o link `https://chat.whatsapp.com/` completo. Quando o grupo exige aprovação de um administrador, ele imprime `join request sent` em vez de `joined`:

```sh
wa> /group join AbCdEfGhIjKlMnOpQrStUv
joined  120363000000000000@g.us
```

#### Consultar Informações do Convite de Grupo

Pré-visualize os metadados de um grupo a partir de um link de convite **antes** de entrar. Aceita o código puro ou a URL completa:

```sh
wa> /group invite-info AbCdEfGhIjKlMnOpQrStUv
querying group info from invite link...
  ────────────────────────────────────────────────────────
  jid                   120363000000000000@g.us
  subject               My Group
  creator               919634847671@s.whatsapp.net
  created               2024-01-15T10:30:00.000Z
  description           Group description here
  participants          (3)
    919634847671@s.whatsapp.net  [admin]
    12345678901@s.whatsapp.net
    98765432109@s.whatsapp.net
  ────────────────────────────────────────────────────────
```

Você também pode passar o link completo:

```sh
wa> /group invite-info "https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv"
```

#### Consultar Metadados do Grupo

```sh
wa> /group meta 120363000000000000@g.us
  jid                   120363000000000000@g.us
  subject               My Group
  creator               919634847671@s.whatsapp.net
  created               2024-01-15T10:30:00.000Z
  description           Group description here
  ephemeral             off
  only admins send      no
  only admins edit      yes
  join approval         required
  who can add           admins only
  size                  3
  participants          (3)
    112713111982325@lid  (919634847671@s.whatsapp.net)  [admin]
    229063524376784@lid  (12345678901@s.whatsapp.net)
    98765432109@s.whatsapp.net
```

Um participante endereçado por LID aparece com o número de telefone por trás dele quando
o servidor envia um. Quatro linhas a mais aparecem apenas quando se aplicam:

```sh
  community             yes
  part of               120363000000000001@g.us
  suspended             yes — this group has been taken down
  incognito             yes — phone numbers are hidden
```

Um grupo suspenso responde a todo envio com uma recusa e mais nada, então vale
conferir isso aqui antes de sair caçando a causa em outro lugar.

#### Listar Todos os Grupos

Busca todos os grupos dos quais você é membro e imprime os detalhes de cada um:

```sh
wa> /groups
fetching all groups...
  total: 1 group(s)

  ────────────────────────────────────────────────────────
  jid                   120363000000000000@g.us
  subject               My Project Group
  creator               919634847671@s.whatsapp.net
  created               2024-01-15T10:30:00.000Z
  description           —
  ephemeral             off
  admins only send      no
  admins only edit      yes
  participants          (2)
    919634847671@s.whatsapp.net  [admin]
    12345678901@s.whatsapp.net
  ────────────────────────────────────────────────────────
```

#### Listar Participantes do Grupo

Lista todos os participantes de um grupo com seus papéis:

```sh
wa> /group participants 120363000000000000@g.us
  My Group  (3 participants)
    112713111982325@lid  (919634847671@s.whatsapp.net)  [admin]
    229063524376784@lid  (12345678901@s.whatsapp.net)
    98765432109@s.whatsapp.net
```

#### Solicitações de Entrada Pendentes

Lista os usuários que pediram para entrar em um grupo (só fica visível quando `approve_participants` está ativado):

```sh
wa> /group pending 120363000000000000@g.us
  pending (2)
    919634847671@s.whatsapp.net   2026-07-20T09:12:00.000Z
    12345678901@s.whatsapp.net    2026-07-21T14:03:20.000Z
```

#### Aprovar / Recusar Solicitações de Entrada

```sh
# approve one or more pending members
wa> /group approve 120363000000000000@g.us 919634847671
  approved  919634847671@s.whatsapp.net

# reject one or more pending members
wa> /group reject 120363000000000000@g.us 919634847671
  rejected  919634847671@s.whatsapp.net
```

Vários JIDs podem ser listados, separados por espaços. Quem o servidor não deixar
passar é listado separadamente com o motivo.

<a id="cli-personal-invitations"></a>

#### Convites Pessoais

Para alguém cujas configurações de privacidade não permitem que seja adicionado diretamente a um grupo,
o `add-invite` adiciona quem for possível e envia aos demais um convite pessoal:

```sh
wa> /group add-invite 120363000000000000@g.us 919634847671 12345678901
  added  919634847671@s.whatsapp.net
  failed  12345678901@s.whatsapp.net  — their privacy settings do not allow it (403)  · can be invited instead  · invitation sent
```

Um convite que chega para você mostra o comando que o aceita:

```sh
  ────────────────────────────────────────────────────────
  time                  2026-07-20 09:12:00
  from                  919634847671@s.whatsapp.net
  id                    3EB0A1B2C3D4
  type                  group invitation  My Group
  accept with           /group accept-invite 120363000000000000@g.us 919634847671@s.whatsapp.net AbCdEfGh 1790000000
```

```sh
# look at the group without joining it
wa> /group preview-invite 120363000000000000@g.us 919634847671 AbCdEfGh 1790000000

# join
wa> /group accept-invite 120363000000000000@g.us 919634847671 AbCdEfGh 1790000000
joined 120363000000000000@g.us

# send one by hand
wa> /group send-invite 120363000000000000@g.us 12345678901 AbCdEfGh 1790000000

# take one back before it is used
wa> /group revoke-invite 120363000000000000@g.us 12345678901
```

#### Configurações do Grupo

Controla quem pode enviar mensagens, editar as informações do grupo, adicionar participantes, ou exige aprovação para entrar:

```sh
# only admins can send messages
wa> /group settings 120363000000000000@g.us send_messages admins

# everyone can send messages
wa> /group settings 120363000000000000@g.us send_messages all

# only admins can edit group info
wa> /group settings 120363000000000000@g.us edit_group_info admins

# only admins can add participants
wa> /group settings 120363000000000000@g.us add_participants admins

# require admin approval for join requests
wa> /group settings 120363000000000000@g.us approve_participants admins
```

---

### Comandos de Comunidades (CLI)

As comunidades reúnem vários grupos vinculados sob um mesmo guarda-chuva. Apenas o criador da comunidade pode vincular / desvincular grupos ou desativar a comunidade.

```sh
# create a community (description is optional)
wa> /community create "Dev Squad" "Our developer community"

# link an existing group into the community
wa> /community link  120363000000000001@g.us 120363000000000002@g.us

# unlink a group from the community
wa> /community unlink 120363000000000001@g.us 120363000000000002@g.us

# permanently deactivate (delete) a community
wa> /community deactivate 120363000000000001@g.us
```

---

### Comandos de Newsletter / Canal

As newsletters são canais de transmissão um-para-muitos. Só o dono pode publicar; qualquer pessoa pode se inscrever.

```sh
# create a new channel
wa> /newsletter create "Tech News" Daily tips about technology

# subscribe to a channel
wa> /newsletter join 120363000000000004@newsletter

# unsubscribe from a channel
wa> /newsletter leave 120363000000000004@newsletter

# query channel metadata (name, description, subscriber count)
wa> /newsletter info 120363000000000004@newsletter
  ────────────────────────────────────────────────────────
  jid           120363000000000004@newsletter
  name          Tech News
  description   Daily tips about technology
  subscribers   1234
  ────────────────────────────────────────────────────────

# update the channel description (you must be the owner)
wa> /newsletter desc 120363000000000004@newsletter New description here

# post a text update to your channel (you must be the owner)
wa> /newsletter post 120363000000000004@newsletter Breaking: WhatsApp adds polls!
```

---

### Comando de Perfil Comercial (CLI)

Consulta o perfil comercial público de qualquer conta WhatsApp Business:

```sh
wa> /biz 919634847671
  ────────────────────────────────────────────────────────
  jid           919634847671@s.whatsapp.net
  category      Software & IT Services
  email         contact@example.com
  website       https://example.com
  address       123 Main St
  description   We build software
  ────────────────────────────────────────────────────────
```

Retorna uma mensagem se o número não for uma conta WhatsApp Business.

---

### Comandos de Registro (no shell)

Estes comandos funcionam de dentro do shell — úteis quando você precisa registrar um segundo número sem fechar a sessão atual:

```sh
# check if a phone number has WhatsApp
wa> /reg check 919634847671

# request a verification code
wa> /reg code 919634847671
wa> /reg code 919634847671 voice
wa> /reg code 919634847671 wa_old
wa> /reg code 919634847671 email_otp
wa> /reg code 919634847671 flash      # Android only

# request a code and wait up to 3 minutes for it to arrive over push
wa> /reg push 919634847671

# register with a display name — what people who have not saved
# your number see. Quote it if it has spaces.
wa> /reg code 919634847671 --name "Ricardo Trade"

# confirm the code received
wa> /reg confirm 919634847671 123456
verifying...
registered  session saved to /home/user/.waSession/919634847671/919634847671.json
  name        Ricardo Trade  (announced on every connect)
now run: /connect 919634847671
```

Em um perfil de iPhone, o `/reg push` primeiro verifica o número, porque é nessa
requisição que um iPhone entrega o seu token de push.

**Escolhendo o celular.** Um número novo se registra como um **iPhone 18 Pro Max**,
a menos que você diga outra coisa. Defina `WA_OS` e `WA_DEVICE` antes de iniciar o `wa`:

```sh
export WA_OS=ios
export WA_DEVICE=iphone_18_pro
wa
```

`WA_DEVICE` aceita qualquer chave das tabelas [iOS](#perfis-ios) e
[Android](#perfis-android). `unset WA_OS WA_DEVICE` volta ao padrão.

**Registrar como Android a partir do shell** funciona da mesma forma, mas o `WA_OS` precisa
estar definido quando o shell *inicia* — o prompt `wa>` já está dentro de um processo em
execução, e nada digitado nele consegue mudar o ambiente com o qual aquele processo
foi iniciado:

```sh
WA_OS=android WA_DEVICE=samsung-s25-ultra wa
```
```sh
wa> /reg code 919634847671
requesting sms code for +919634847671...
no Android token material yet — fetching com.whatsapp from Google Play
  ...
  status  sent
wa> /reg confirm 919634847671 123456
```

Um arquivo `.env` com `WA_OS=android` no diretório de onde você inicia faz a mesma coisa
e evita a digitação. De qualquer forma, isso só importa para o comando que *cria*
a sessão: aquilo com que a sessão foi registrada fica gravado nela, e todo passo posterior
— a confirmação, uma reconexão a partir de outro shell amanhã — segue
a sessão, e não o ambiente.

---

### Comandos de Conexão (no shell)

```sh
# connect to a number (while already in the shell)
# picks sms or pairing from the session files on disk
wa> /connect 919634847671

# force one or the other
wa> /connect 919634847671 sms
wa> /connect 919634847671 pair

# link to an existing account by 8-character pairing code
wa> /pair 919634847671

# or link by scanning a QR drawn in the terminal (/qr works too)
wa> /qrcode 919634847671

# with a code you chose yourself (exactly 8 characters)
wa> /pair 919634847671 MYCODE12

# disconnect
wa> /disconnect

# unlink this device from the account, as Linked devices on the phone does
wa> /logout

# force a reconnection
wa> /reconnect

# when /connect reports that WhatsApp files the account under another form of
# the number (Brazilian mobiles with and without the ninth digit, for example),
# move the session's files to that number, then connect with it
wa> /fixnumber
renaming session +5511987654321 → +551187654321...
  moved 6 file(s)
now connect with the number WhatsApp uses:
  /connect 551187654321

# show current session info
wa> /session
  ────────────────────────────────────────────────────────
  phone                 919634847671
  mode                  mobile / primary
  jid                   919634847671@s.whatsapp.net
  name                  My Bot
  session               /home/user/.waSession
  ────────────────────────────────────────────────────────

# show all available commands
wa> /help

# disconnect and exit the shell
wa> /quit
```

---

### Comandos de Companion (Aprovando o WhatsApp Web)

Um número registrado pelo whalibmob é o dispositivo primário da conta. Estes comandos permitem que ele aprove o **WhatsApp Web** como companion e lhe entregue o histórico de conversas que o programa guardou para o número. Eles exigem o número conectado como primário (`wa connect <telefone>`, com `--sms` se o número também tiver uma sessão de companion); uma sessão de companion recebe `PRIMARY_LINK_PRIMARY_REQUIRED`.

O fluxo inteiro, cada comando digitado como mostrado:

```sh
wa connect 447949738354 --session ~/whalibmob_auth
```

1. No WhatsApp Web escolha **Conectar com número de telefone** e digite `447949738354`. O Web mostra um código de 8 caracteres, válido por cerca de três minutos. O shell imprime `link request   companion c0ffee01   code window 2:50   id a1a1a1a1`.
2. `wa> /link-code ABCD-EFGH` — o hífen, as maiúsculas e um espaço entre as metades não importam.
3. Com mais de um navegador pedindo, nada é aprovado e o shell lista todos. Repita com o número ou o id do seu: `/link-code ABCD-EFGH 2`.
4. Se o histórico é sabidamente parcial, o shell imprime a cobertura e pergunta `[y/N]`; Enter é não.
5. O sucesso diz `history handed to the companion: 12 chats, 340 messages, 20.0 KB (sent inline), first link`, depois onde a captura começou e, para um histórico parcial, o que foi descartado e perdido. Um histórico acima de 64 KiB comprimido sobe antes como um blob, anunciado como `uploading history (2.0 MB)... this can take a few minutes`; espere. Confira:

```
wa +447949738354> /linked-devices
linked devices  +447949738354
  #0   this phone (primary)
  #12  companion   key index 3   linked 2026-11-02 15:31 by code   binding unconfirmed   history delivered (12 chats, 340 msgs)
```

Cada passo, com a saída completa, está em [Vinculando o WhatsApp Web pela CLI](#vinculando-o-whatsapp-web-pela-cli).

| Comando | O que faz |
|---|---|
| `/link-invitations` | Lista os pedidos de pareamento aguardando, uma linha por navegador, o mais novo primeiro. |
| `/link-code CÓDIGO [n\|id]` | Aprova o código de 8 caracteres do Web e depois envia as conversas. `n\|id` escolhe o pedido quando mais de um navegador está pedindo: o seu número na lista, ou 6 ou mais caracteres do seu id. Ordem: verificação de prontidão, escolha do pedido, o `[y/N]` quando o histórico é parcial, a aprovação, o histórico. Uma recusa em qualquer ponto antes da aprovação não aprova nada. |
| `/link-qr PAYLOAD` | O mesmo para um QR: `PAYLOAD` é o texto que o QR codifica, ou o seu link `https://wa.me/settings/linked_devices#...`. |
| `/link-status` | Em que ponto estão o vínculo e a entrega: a fase, o vínculo com o navegador, o bootstrap, os companions e o próximo passo. |
| `/linked-devices` | Os companions deste número: slot, key index, quando e como (por código ou por QR) foi vinculado, se o vínculo está confirmado, e as conversas e mensagens do histórico que recebeu. |
| `/link-bootstrap [--resume] [--resend-uncertain]` | Envia as conversas para um companion aprovado, ou continua uma entrega que parou. `--resume` continua depois do último passo aceito (inofensivo quando não há nenhum). `--resend-uncertain` também envia mais uma vez um passo cuja resposta nunca veio; sozinho, conta como um resume. Não existe reenvio às cegas. |
| `/link-confirm ARQUIVO\|JSON` | Confirma uma aprovação com o JSON de prova pública do companion: um arquivo, ou o próprio JSON na linha. |
| `/link-retire` | Limpa uma aprovação cujo companion nunca apareceu ou foi desconectado. Funciona quando a aprovação tem 5 minutos e o companion já sumiu da lista de dispositivos. |
| `/link-remove ID\|all` | Desvincula um companion (`ID` como `/linked-devices` mostra, sem o `#`) ou todos, a partir deste telefone. |
| `/link-unlock` | Mostra quem segura a trava do diário de vínculo e pergunta `[y/N]` antes de quebrá-la; Enter é não. Para uma trava deixada por um programa que não existe mais, cujo fim não pode ser provado daqui (outra máquina ou contêiner, um formato de trava antigo). |

**O que o histórico cobre.** Só o que o armazenamento guardou desde que começou: desde o registro, para um número registrado aqui, ou desde a primeira vez que o armazenamento foi ligado, para qualquer outro. Ele guarda 100 mensagens por conversa e 20 000 no total, saindo as mais antigas primeiro. As perdas são informadas, e o shell pergunta `[y/N]` a menos que o armazenamento tenha guardado tudo desde o registro sem descartar nada.

**O que nunca é transferido.** O conteúdo de mensagens apagadas para todos, expiradas e de visualização única, e as reações e votos de enquete (são ignorados, então não aparecem no novo dispositivo). Uma mensagem de um tipo que a biblioteca não decodifica é guardada como recebida e entregue sem mudanças.

**Limites.** Um segundo companion enquanto um ainda está vinculado não é suportado; o shell recusa logo de início. O vínculo fica `unconfirmed` a menos que o JSON de prova pública do companion seja reconciliado com `/link-confirm`; não se sabe de nenhum WhatsApp Web padrão que ofereça essa prova. Os motivos estão em [O que o Histórico Cobre](#o-que-o-histórico-cobre).

**Vincular de novo.** `/link-remove ID` e depois `/link-code` de novo. Ou: desconecte no Web (Menu → Desconectar); espere até que `/linked-devices` não o liste mais; rode `/link-retire` (5 minutos depois da aprovação, se sobrou uma retenção); rode `/link-code` de novo. O Web recebe o histórico de novo, com a mesma chave de app state. Veja [Vinculando de Novo](#vinculando-de-novo).

**Quando para no meio.** O `/link-status` diz o que fazer. `/link-bootstrap --resume` continua; `/link-bootstrap --resume --resend-uncertain` reenvia só um passo cuja resposta nunca veio; um passo que o WhatsApp recusou nunca é reenviado. O `/link-unlock` quebra a trava do diário de vínculo só quando você o roda: uma trava deixada por um processo morto na mesma máquina é recuperada sem ele, e qualquer outro dono é informado como ocupado, com quem a segura. Veja [Quando Algo Para no Meio](#quando-algo-para-no-meio).

---

### Tabela Completa de Referência de Comandos

| Comando | Descrição |
|---|---|
| **Mensagens** | |
| `/send <jid> <text>` | Envia uma mensagem de texto |
| `/image <jid> <file> [caption]` | Envia uma imagem |
| `/video <jid> <file> [caption]` | Envia um vídeo |
| `/audio <jid> <file>` | Envia um arquivo de áudio |
| `/ptt <jid> <file>` | Envia uma mensagem de voz (push-to-talk) |
| `/doc <jid> <file> [name]` | Envia um documento |
| `/sticker <jid> <file>` | Envia uma figurinha (.webp) |
| `/stickerpack <jid> <folder> <name> \| <publisher>` | Envia os arquivos .webp de uma pasta como pacote de figurinhas |
| `/ptv <jid> <file>` | Envia um vídeo redondo |
| `/once <jid> <file\|text> [caption]` | Envia uma foto, um vídeo, uma mensagem de voz ou um texto que abre uma vez |
| `/event <jid> <name> \| <start> [\| end=… \| about=… \| place=… \| call=video\|audio \| remind=<minutes> \| guests]` | Envia um evento |
| `/rsvp <jid> <msgId> <sender\|me> going\|maybe\|no [guests]` | Responde a um evento |
| `/broadcast create <name> \| <numbers…>` | Faz uma lista de transmissão |
| `/broadcast list\|quota` | As listas e quem está nelas; quantas mensagens a listas restam neste mês |
| `/broadcast send\|add\|remove\|rename\|delete <list> …` | Envia a uma lista, ou a muda |
| `/poll <jid> <question> \| <opt1> \| <opt2> [selectable=N]` | Envia uma enquete |
| `/react <jid> <msgId> <emoji>\|remove [me\|sender]` | Reage a uma mensagem, ou retira a reação. `me` para uma mensagem sua; `sender` para dizer de quem ela é em um grupo |
| `/edit <jid> <msgId> <text>` | Edita uma mensagem enviada |
| `/delete <jid> <msgId> [all [sender]]` | Apaga uma mensagem (use `all` para todos; `sender` para apagar a de outra pessoa como administrador do grupo) |
| `/status <text>` | Publica um Status / Story |
| `/status image\|video\|audio <file> [caption]` | Publica um Status / Story de mídia |
| `/forward <jid> <text>` | Envia com a marcação de encaminhada |
| `/reply <jid> <msgId> <senderJid> <text>` | Responde citando uma mensagem específica |
| `/location <jid> <lat> <lon> [name] [\| address]` | Envia um pino de localização GPS |
| `/vcard <jid> <displayName> <vcard>` | Envia um cartão de contato (vCard v3) |
| `/button <jid> <text> \| <Label>=<target> \| …` | Cartão com botões: link, ligar, copiar, localização, até 10 respostas rápidas (`/card` também) |
| `/list <jid> <text> \| --button <label> \| # <Section> \| <id>=<Title> ~ <desc> \| …` | Menu em lista |
| `/carousel <jid> <text> \| --card <file> \| --title <t> \| <Label>=<target> \| …` | Cartões lado a lado |
| `/legacybuttons <jid> <text> \| <Label>[=<id>] \| …` | Mensagem de botões antiga (até 3) |
| `/template <jid> <text> \| <Label>=<url> \| <Label>=call:<num> \| <Label>[=<id>]` | Botões de template (até 3) |
| `/flowreply <jid> <flow name> \| <params JSON> \| <text>` | Responde a um fluxo nativo |
| **Presença** | |
| `/online` | Define você como online |
| `/offline` | Define você como offline |
| `/typing <jid>` | Mostra o indicador de digitando em uma conversa |
| `/recording <jid>` | Mostra o indicador de gravando áudio |
| `/stop <jid>` | Para o indicador de digitando / gravando |
| `/subscribe <jid>` | Assina a presença de um contato |
| **Perfil** | |
| `/name <text>` | Altera o seu nome de exibição |
| `/about <text>` | Altera a sua bio / texto de recado |
| `/photo <file>\|remove` | Altera ou remove a sua foto de perfil |
| `/privacy [<type> <value>]` | Mostra as configurações de privacidade, ou altera uma |
| `/email status` | Mostra o e-mail de recuperação e se está verificado |
| `/email set <address>` | Vincula ou troca o e-mail de recuperação |
| `/email request [lg] [lc]` | Envia um código para esse e-mail |
| `/email verify <code>` | Envia o código recebido |
| `/email confirm` | Confirma o e-mail depois de verificar |
| `/2fa status` | Mostra se há um PIN de duas etapas |
| `/2fa set <pin> [email]` | Define o PIN; com um e-mail, vincula-o e envia um código |
| `/2fa verify <code>` | Envia o código do e-mail e confirma o e-mail |
| `/2fa remove` | Desliga o PIN |
| **Contatos** | |
| `/whatsapp <phone...>` | Verifica quais números têm WhatsApp |
| `/picture <jid> [file]` | Obtém a URL do CDN da foto de perfil; com um arquivo, baixa a foto |
| `/contact about <jid>` | Obtém a bio / recado de um contato |
| **Gerenciamento de Conversas** | |
| `/read <jid>` | Marca a conversa como lida |
| `/read <jid> <msgId...>` | Envia confirmações de leitura dessas mensagens |
| `/unread <jid>` | Marca a conversa como não lida |
| `/autoread on\|off` | Envia confirmações de leitura das mensagens recebidas automaticamente (ligado por padrão) |
| `/mute <jid> [minutes]` | Silencia uma conversa (indefinidamente se nenhum minuto for informado) |
| `/unmute <jid>` | Reativa o som de uma conversa |
| `/pin <jid>` | Fixa uma conversa |
| `/unpin <jid>` | Desafixa uma conversa |
| `/archive <jid>` | Arquiva uma conversa |
| `/unarchive <jid>` | Desarquiva uma conversa |
| `/star <jid> <msgId> [me\|sender]` | Favorita uma mensagem (`me` se foi você quem enviou, o remetente para a de outra pessoa em um grupo) |
| `/unstar <jid> <msgId> [me\|sender]` | Desfavorita uma mensagem |
| `/appstate [collection...]` | Puxa fixados/arquivados/silenciados/favoritos do seu celular |
| `/appstate --snapshot` | Relê todo o app state do zero |
| `/restriction` | Status de restrição da conta com contagem regressiva ao vivo |
| `/restriction --once` | Status de restrição sem a contagem regressiva |
| `/restriction --demo [seconds]` | Contagem regressiva falsa, para conferir a exibição |
| `/limit` | Apelido para `/restriction` |
| `/ephemeral <jid> <seconds>` | Define o temporizador de mensagens temporárias de uma conversa |
| `/ephemeral-default <seconds>` | Define o temporizador efêmero padrão global para novas conversas |
| `/block <jid>` | Bloqueia um contato |
| `/unblock <jid>` | Desbloqueia um contato |
| `/blocklist` | Mostra todos os contatos bloqueados |
| `/report <jid> [block\|leave]` | Denuncia uma pessoa, um grupo ou um canal ao WhatsApp |
| `/report admins <groupJid> <msgId>` | Denuncia uma mensagem aos admins do grupo |
| `/username show\|check\|set\|key\|delete\|find …` | O nome pelo qual este número pode ser encontrado |
| **Grupos** | |
| `/group create <name> <jid...>` | Cria um grupo |
| `/group leave <jid>` | Sai de um grupo |
| `/group add <jid> <member...>` | Adiciona participantes |
| `/group remove <jid> <member...>` | Remove participantes |
| `/group promote <jid> <member...>` | Promove a administrador |
| `/group demote <jid> <member...>` | Rebaixa de administrador |
| `/group subject <jid> <name>` | Renomeia o grupo |
| `/group desc <jid> <text>` | Altera a descrição do grupo |
| `/group photo <jid> <file>` | Altera a foto do grupo |
| `/group invite <jid>` | Obtém o link de convite |
| `/group revoke <jid>` | Revoga o link de convite |
| `/group join <code\|link>` | Entra em um grupo pelo código ou link de convite |
| `/group invite-info <code\|url>` | Pré-visualiza os metadados do grupo a partir de um link de convite (sem entrar) |
| `/groups` | Lista todos os grupos dos quais você é membro |
| `/group meta <jid>` | Consulta os metadados do grupo |
| `/group participants <jid>` | Lista os participantes do grupo com seus papéis |
| `/group pending <jid>` | Lista as solicitações de entrada pendentes |
| `/group approve <jid> <member...>` | Aprova solicitações de entrada pendentes |
| `/group reject <jid> <member...>` | Recusa solicitações de entrada pendentes |
| `/group add-invite <jid> <member...>` | Adiciona participantes, e convida quem não puder ser adicionado |
| `/group send-invite <jid> <member> <code> <expiration>` | Envia um convite pessoal |
| `/group preview-invite <jid> <inviter> <code> [expiration]` | Pré-visualiza um grupo a partir de um convite pessoal |
| `/group accept-invite <jid> <inviter> <code> [expiration]` | Aceita um convite pessoal |
| `/group revoke-invite <jid> <member>` | Retira um convite pessoal |
| `/group settings <jid> <setting> <policy>` | Altera uma configuração do grupo |
| **Comunidade** | |
| `/community create <subject> [description]` | Cria uma comunidade |
| `/community deactivate <communityJid>` | Exclui permanentemente uma comunidade |
| `/community link <communityJid> <groupJid>` | Vincula um grupo a uma comunidade |
| `/community unlink <communityJid> <groupJid>` | Desvincula um grupo de uma comunidade |
| **Newsletter / Canal** | |
| `/newsletter create <name> [description]` | Cria um canal de newsletter |
| `/newsletter join <jid>` | Inscreve-se em um canal |
| `/newsletter leave <jid>` | Cancela a inscrição em um canal |
| `/newsletter info <jid>` | Consulta os metadados do canal |
| `/newsletter desc <jid> <text>` | Atualiza a descrição do canal |
| `/newsletter post <jid> <text>` | Publica uma atualização de texto no seu canal |
| **Business** | |
| `/biz <phone\|jid>` | Consulta o perfil comercial de uma conta WhatsApp Business |
| **Registro** | |
| `/reg check <phone>` | Verifica se o número tem WhatsApp |
| `/reg code <phone> [sms\|voice\|wa_old\|flash\|email_otp] [--name "Name"]` | Solicita o código de verificação, opcionalmente nomeando a conta |
| `/reg push <phone> [sms\|voice] [--name "Name"]` | Solicita um código, espera por ele via push e o confirma |
| `/reg confirm <phone> <code> [--name "Name"]` | Conclui o registro |
| **Companions (só no primário)** | |
| `/link-invitations` | Lista os pedidos de pareamento aguardando do WhatsApp Web |
| `/link-code CÓDIGO [n\|id]` | Aprova o código de 8 caracteres do Web e depois envia as conversas |
| `/link-qr PAYLOAD` | Aprova o QR do Web (o seu texto ou o link `wa.me`) e depois envia as conversas |
| `/link-status` | Em que ponto estão o vínculo e a entrega das conversas |
| `/linked-devices` | Os companions deste número |
| `/link-bootstrap [--resume] [--resend-uncertain]` | Envia as conversas, ou continua uma entrega que parou |
| `/link-confirm ARQUIVO\|JSON` | Confirma uma aprovação com a prova pública do companion |
| `/link-retire` | Limpa uma aprovação cujo companion nunca apareceu |
| `/link-remove ID\|all` | Desvincula um companion, ou todos |
| `/link-unlock` | Quebra uma trava do diário de vínculo deixada por um programa que não existe mais |
| **Conexão** | |
| `/connect <phone> [sms\|pair]` | Conecta ao WhatsApp — escolhe o método pelos arquivos de sessão quando não informado |
| `/pair <phone> [code]` | Vincula a uma conta existente por código de pareamento de 8 caracteres |
| `/qrcode <phone>` | Vincula a uma conta existente escaneando um QR desenhado no terminal (`/qr` é o mesmo) |
| `/fixnumber` | Rearquiva a sessão sob o número que o WhatsApp usa, depois que o `/connect` informou uma divergência |
| `/disconnect` | Desconecta a sessão atual |
| `/logout` | Desvincula este aparelho da conta, depois de um `y`. Só para uma sessão vinculada; um número registrado aqui não tem de onde se desvincular |
| `/reconnect` | Força uma reconexão |
| `/session` | Mostra as informações da sessão |
| `/help` | Mostra todos os comandos |
| `/quit` / `/exit` | Desconecta e sai |

---

## API da Biblioteca

Tudo o que a CLI faz está disponível como biblioteca Node.js. As seções abaixo
cobrem a conexão de uma conta, o envio e o recebimento de todos os tipos de mensagem, grupos,
comunidades, canais, presença, privacidade, sincronização de histórico e emulação de dispositivo.

> [!NOTE]
> A maioria dos trechos deste guia são fragmentos que usam `await` no nível
> superior. Coloque-os dentro de uma `async function`, ou rode-os a partir de um
> módulo ES (um arquivo `.mjs` usando `import`), onde o `await` no nível superior
> é permitido. Um arquivo CommonJS que mistura `require()` com `await` no nível
> superior é rejeitado pelo Node antes de rodar. Os programas completos — o
> [Quick Start](https://github.com/Kunboruto20/whalibmob/blob/main/README.md#quick-start),
> os dois passos de registro abaixo e o [exemplo de eventos](#exemplo-para-começar) —
> rodam como estão.

### O que o pacote exporta

Duas camadas. A primeira é a camada plana que o resto deste documento usa — os
nomes dos quais os caminhos comuns são feitos:

```js
const { WhalibmobClient, createNewStore, requestSmsCode } = require('whalibmob')
```

A segunda é todo o resto. A biblioteca tem mais de cem módulos, e a camada plana
escolhe uma pequena parte do que eles exportam.
O restante é alcançável como **namespaces**, cada um um módulo de `lib/` sob um
nome próprio:

```js
const wa = require('whalibmob')

wa.MediaService.getMediaKeyName('ptt')        // → 'WhatsApp Audio Keys'
wa.MessageProto.decodeMessageContainer(buf)   // bytes crus → mensagem decodificada
wa.Messages.MediaRetry.mediaRetryKey(key)     // a chave do recibo de retry
wa.Signal.libsignal.encrypt                   // a libsignal embutida
wa.AppState.SyncdProto                        // registros de mutação do app state
wa.Image.Jpeg                                 // o leitor de cabeçalho JPEG
```

Um namespace leva o nome do módulo de onde vem, e um diretório em `lib/` vira um
único namespace em vez de vários — então `Signal` é todo o `lib/signal/`,
`AppState` todo o `lib/appstate/`, `Messages` todo o `lib/messages/`. Dois nomes
não puderam ser usados: **`Devices`** é o `lib/DeviceManager.js`, porque o
`DeviceManager` plano é a classe e não o módulo, e **`Proto`** é o
`lib/proto.js` enquanto os protobufs de mensagem em `lib/proto/` são o
**`MessageProto`**.

Requires profundos também funcionam, e sempre funcionaram — o pacote não declara
um mapa `exports`, então nada fica trancado:

```js
const MediaService = require('whalibmob/lib/MediaService')
// o mesmo objeto, por um nome mais longo
require('whalibmob').MediaService === MediaService   // true
```

Acrescentar os namespaces não renomeou nem removeu nada: todo nome que a
biblioteca exportava antes continua exportado, segurando o que segurava.

> [!NOTE]
> Os namespaces são tipados até onde o resto deste documento vai — mídia, os
> protobufs de mensagem, o media retry. Além disso são `any`, que é o que os
> internos sempre foram no `index.d.ts`. São alcançáveis, não descritos.

### Módulos ES

O pacote é CommonJS, e todos os seus nomes podem ser importados de um módulo ES
— um bot escrito com `"type": "module"` não precisa de nenhuma ginástica de
interoperabilidade:

```js
import { WhalibmobClient, createNewStore, requestSmsCode } from 'whalibmob'
import { MediaService, MessageProto } from 'whalibmob'

// o import default é o objeto de exportação inteiro, se preferir
import wa from 'whalibmob'

// requires profundos também funcionam — o ESM quer a extensão, o CommonJS não
import { downloadMedia } from 'whalibmob/lib/MediaService.js'
```

> [!NOTE]
> O `import { … }` falhava para todos os nomes menos cinco. O Node lê os nomes
> de um módulo CommonJS estaticamente, e o leitor desiste na primeira
> propriedade de `module.exports` cujo valor não é um identificador simples —
> uma arrow function inline na quinta entrada custava os outros 116. O
> `require()` e o import default não eram afetados, e por isso ninguém
> percebeu. Agora tudo recebe um nome antes de ser exportado, e um teste falha
> se isso deixar de ser verdade.

## Conectando a Conta

### Registrar um Novo Número

O registro é um processo feito uma única vez. Você precisa de um número de telefone que consiga receber um SMS ou uma chamada de voz.

**Passo 1 — solicite um código de verificação**

```js
const {
  createNewStore, saveStore, requestSmsCode, storeFileFor
} = require('whalibmob')
const os   = require('os')
const path = require('path')

const phone    = '919634847671'           // country code + number, no '+'
const sessDir  = path.join(os.homedir(), '.waSession')
const sessFile = storeFileFor(sessDir, phone)   // ~/.waSession/<phone>/<phone>.json

async function main() {
  // `name` is the display name the account registers with — what people who have
  // not saved the number see. Omit it and the account has no name until one is
  // set later with client.changeName().
  const store = createNewStore(phone, { name: 'Ricardo Trade' })
  saveStore(store, sessFile)

  await requestSmsCode(store, 'sms')   // 'sms' | 'voice' | 'wa_old' | 'email_otp' | 'flash' (Android only)
  saveStore(store, sessFile)
}

main().catch(err => { console.error(err.message || err); process.exit(1) })
```

Quando o servidor responde `no_routes`, o `requestSmsCode` tenta sozinho um outro
método: `wa_old` depois de `sms`, `sms` depois de qualquer outro. `store.codeMethod`
guarda o que funcionou. Qualquer outra recusa é lançada como erro.

**O celular com que ele se registra** é um iPhone 18 Pro Max. Para outro, use a
opção `device`:

```js
const store = createNewStore(phone, { device: 'samsung_s26_ultra' })
```

A sessão mantém esse celular dali em diante, e uma chave que não existe lança um erro.
Todas as chaves, um celular por número e o uso de variáveis de ambiente:
[Definindo o Dispositivo pelo Node.js](#definindo-o-dispositivo-pelo-nodejs).

O nome é gravado na sessão, e não enviado ao endpoint de registro — o
servidor o descobre na primeira conexão, e em todas as seguintes. Ele também pode
ser passado como opção em qualquer um dos dois passos, que é a maneira de nomear uma sessão
que já existe:

```js
await requestSmsCode(store, 'sms', { name: 'Ricardo Trade' })
await verifyCode(store, '123456',  { name: 'Ricardo Trade' })
```

Os nomes têm espaços aparados, espaços múltiplos reduzidos a um só e são limitados a 25 caracteres.

**Passo 2 — verifique o código**

```js
const { loadStore, saveStore, verifyCode, storeFileFor } = require('whalibmob')
const os   = require('os')
const path = require('path')

const phone   = '919634847671'
const sessDir = path.join(os.homedir(), '.waSession')

async function main() {
  const store  = loadStore(storeFileFor(sessDir, phone))
  if (!store) throw new Error('no session for +' + phone + ' — run step 1 first')
  const result = await verifyCode(store, '123456')   // updates `store` in place

  if (['ok', 'sent', 'verified'].includes(result.status)) {
    store.registered  = true
    store.codePending = false
    // Save under the number WhatsApp filed the account as — it can differ from
    // the one typed (result.canonicalPhoneNumber says so when it does).
    saveStore(store, storeFileFor(sessDir, store.phoneNumber))
    console.log('registered as +' + store.phoneNumber)
  } else {
    console.error('not registered:', result)
  }
}

main().catch(err => { console.error(err.message || err); process.exit(1) })
```

`verifyCode` devolve a resposta do servidor, não um novo store: a sessão que
você passou é a que agora está registrada, e é ela que deve ser salva.

**Opcional — deixe o código chegar sozinho.** Os dois passos acima são o fluxo inteiro, e nada neles muda se você não fizer mais nada. Mas como um registro envia um push token (veja [O Push Token](#o-push-token)), o WhatsApp *pode* também entregar o código de seis dígitos como um push silencioso. Abra um listener para ele antes de solicitar o código, e o código pode voltar sem que nada seja digitado — em um perfil Android pelo Firebase, em um iOS pelo APNs:

```js
const { receivePushCode, checkIfRegistered } = require('whalibmob')

// open the listener FIRST, so the push has somewhere to land
let codePromise
await new Promise(ready => {
  codePromise = receivePushCode(store, store.device, { timeoutMs: 180000, onReady: ready })
  codePromise.then(ready)   // the listener gave up: carry on without it
})

// an iPhone hands its push token over on the number check
if (store.device.os === 'ios') await checkIfRegistered(store)

await requestSmsCode(store, 'sms')        // any method; the push is a copy of the code
const code = await codePromise            // the six digits, or null if no push came

if (code) {
  const result = await verifyCode(store, code)
  if (result.status === 'ok') {
    store.registered = true
    saveStore(store, storeFileFor(sessDir, store.phoneNumber))
  }
} else {
  // no push this time — read the code the ordinary way and call verifyCode(store, code)
}
```

Isso é puramente aditivo: o `receivePushCode` resolve `null` em caso de timeout ou qualquer falha, então o caminho comum `requestSmsCode` / `verifyCode` sempre continua por trás dele. Se o WhatsApp envia ou não o push silencioso é decisão do servidor — veja [Recebendo o código por push](#recebendo-o-código-por-push-sem-digitá-lo) para saber o que rege isso. Pela CLI, a mesma coisa é um único comando: `/reg push <phone>`.

**Quando o código não é o fim da história.** O servidor pode responder a um código enviado com um CAPTCHA, ou com uma exigência do PIN de verificação em duas etapas da conta. Nenhum dos dois é algo que a biblioteca consiga resolver sozinha, então ambos voltam para você por meio de handlers opcionais:

```js
const result = await verifyCode(store, '123456', {
  // image and audio are Buffers, or null when that variant was not sent.
  // Return the answer, or null to give up.
  async solveCaptcha({ image, audio }) {
    if (image) fs.writeFileSync('captcha.png', image)
    if (audio) fs.writeFileSync('captcha.mp3', audio)
    return await askTheUser()
  },

  // The six-digit PIN set on the phone under
  // Settings → Account → Two-step verification.
  async twoFactorPin({ reset }) {
    return await askTheUser()
  },

  // YYYY-MM-DD, when WhatsApp asks for the owner's age.
  async dateOfBirth() {
    return await askTheUser()
  },

  // WhatsApp wanted a code by another way, and it was asked for.
  async nextCode({ method }) {
    return await askTheUser()
  }
})
```

Os dois são opcionais e os dois continuam funcionando quando omitidos — você recebe um erro nomeando o que foi pedido, em vez de uma falha silenciosa, com os blobs do CAPTCHA anexados em `err.captcha`. Uma resposta errada de CAPTCHA é respondida com outro CAPTCHA, então o `solveCaptcha` pode ser chamado várias vezes. A CLI pergunta por todos, gravando a imagem em um arquivo temporário primeiro.

O que mais o servidor pode querer, e o que acontece então:

| A resposta | O que o whalibmob faz |
|---|---|
| O número está em uso em outro celular (`device_confirm_or_second_code`) | O WhatsApp mostra um aviso naquele celular. O whalibmob espera pelo sim dado lá, 10 minutos por padrão (`confirmTimeoutMs`). `accountDefence: 'code'` pede um segundo código em vez disso. |
| Outro caminho para o código (`next_method`, `sms_required`, `second_code`) | Pede por esse caminho. O `requestSmsCode` muda sozinho; depois de um código enviado, `nextCode` é chamado, e sem ele você recebe um erro com `err.codeRequested` e `err.method`: confirme o novo código quando ele chegar. |
| Uma data de nascimento (`consent`, pending `dob`) | É enviada sozinha, sem o código. Informe a verdadeira: o WhatsApp pode encerrar uma conta por causa da idade. |
| Outro consentimento | `consent({ pending, consentId, consentVersion })` devolve os campos da resposta. |

O `requestSmsCode` pode voltar com `verified: true`: o número foi registrado pelo PIN ou pelo celular antigo, e nenhum código vem depois.

**Um PIN esquecido.** A resposta que pede o PIN também diz quando ele pode ser tirado da conta. Isso fica guardado na sessão, e quando a espera acaba:

```js
const { resetTwoFactorPin } = require('whalibmob')

const result = await resetTwoFactorPin(store)     // or: WhalibmobClient.resetPin(phone, { sessionDir })
if (result.login) { store.registered = true; saveStore(store, storeFileFor(sessDir, store.phoneNumber)) }
```

Na CLI é `wa registration --reset-pin <phone>`, ou `reset` digitado na pergunta do PIN. Cedo demais, ela diz quanto falta. Mensagens que ainda esperam pela conta podem se perder, então nada faz isso sozinho.

> [!NOTE]
> O registro reporta as telas pelas quais passa ao `/client_log` do WhatsApp, do jeito que os clientes de celular fazem — um cliente que registra em silêncio total faz algo que nenhuma instalação real faz. É "dispare e esqueça" e toda falha é engolida, então isso nunca pode derrubar um registro. Defina `WA_FUNNEL_LOG=0` para não enviar nada disso.

> [!NOTE]
> Esses eventos carregam horários, e o registro espera entre eles como uma pessoa esperaria: alguns segundos para digitar o número, um momento na tela de confirmação, mais tempo antes de pedir de novo depois de uma recusa. Sem as esperas o funil inteiro sai dentro de um milissegundo, o que nenhum aparelho faz. Isso acrescenta alguns segundos a um registro. Defina `WA_REG_PACING=0` para removê-las.

### Registrando como Android

**Não há nada a fazer antes.** Informe a plataforma e registre:

```sh
WA_OS=android WA_DEVICE=samsung-s25-ultra wa registration --request-code 919634847671 --debug
```

No Windows as variáveis são definidas antes, uma por linha: veja
[Início Rápido](#início-rápido-de-dispositivo).

O primeiro registro Android não encontra material de token, busca o APK do WhatsApp
na Google Play, lê dele o que precisa, confere se foi realmente o WhatsApp
que o assinou, e segue para a solicitação do código — um comando só, sem APK para procurar:

```
requesting sms code for +919634847671...
no Android token material yet — fetching com.whatsapp from Google Play
  version 2.26.30.3 (code 263000302)
  downloading base.apk and 2 splits (of 24 the server offered): config.xxxhdpi, config.arm64_v8a
    config.xxxhdpi
    config.arm64_v8a
  token material written to /home/you/.waSession/android-apk-material.json
  status  sent
  important: enter the code within 10 minutes
  run: wa registration --register 919634847671 --code <code>
```

Isso acontece uma vez. Todo registro posterior lê o arquivo — do diretório de
sessão que você está usando, onde quer que ele esteja. `WA_NO_APK_DOWNLOAD=1`
desliga o download, caso você prefira que ele nunca baixe cem megabytes sem ser
pedido, e o `wa apk-material` abaixo faz o mesmo trabalho manualmente.

> [!NOTE]
> O download passa pelo dispensador de tokens do Aurora OSS, um serviço
> gratuito de terceiros que cria uma conta Play anônima. Ele recusa com
> **HTTP 403** quando está limitando a taxa e **5xx** quando está tendo um mau
> minuto, então a requisição é repetida algumas vezes com uma espera crescente
> antes de desistir. `WA_PLAY_RETRY_DELAY_MS` define essa espera (padrão
> `2000`, dobrando a cada tentativa). Se ainda assim recusar, não há nada de
> errado com a sua configuração — passe um caminho de APK para
> `wa apk-material`, que é a mesma coisa sem o intermediário.

O resto desta seção é o que acontece por trás daquele único comando, e como
conduzir cada parte você mesmo.

### Registrando uma conta WhatsApp Business

Defina `WA_BUSINESS`, ou passe `--business`, e todo o registro muda para
a build Business:

```sh
WA_OS=android WA_BUSINESS=1 wa registration --request-code 919634847671
wa registration --register 919634847671 --code 123456
wa connect 919634847671
```

Tudo que nomeia o app decorre dessa única variável:

| | consumidor | Business |
|---|---|---|
| plataforma anunciada | `ANDROID` / `IOS` | `ANDROID_BUSINESS` / `IOS_BUSINESS` |
| User-Agent | `Android/…` · `iOS/…` | `SMBA/…` · `SMB iOS/…` |
| material de token Android | `com.whatsapp` | `com.whatsapp.w4b` |
| constante de token iOS | consumidor | Business |
| consulta de versão | listagem consumidor | listagem Business |
| campo `vname` | não enviado | um certificado de nome verificado autoassinado |
| porta de atestação do Frida | 1119 | 1120 |

O material de token Android fica em um arquivo próprio
(`android-apk-material-business.json`), então as duas builds nunca sobrescrevem uma
à outra e o `wa apk-material --download --business` pode conviver ao lado do
material do consumidor.

O `vname` é um `VerifiedNameCertificate` que o próprio cliente assina, carregando um
nome vazio, o emissor `smb:wa` e um serial aleatório. O nome está vazio porque
nada foi verificado ainda — o WhatsApp emite o certificado real depois de revisar o
negócio. O que o servidor confere é que a assinatura sobre esses dados foi
feita com a chave de identidade que a mesma requisição registra.

> [!IMPORTANT]
> **Decida antes de o código sair.** Uma conta é criada como Business ou como
> consumidor, e o token, o User-Agent e o certificado precisam continuar todos
> dizendo qual dos dois. Uma sessão que já está no meio do registro mantém
> aquilo com que começou e avisa, em vez de trocar no meio do caminho; apague o
> arquivo de sessão para recomeçar como a outra opção.

#### Por que um APK está envolvido nisso

O token de registro é calculado de forma diferente em cada plataforma, e só o iOS
o deriva de uma constante. O cliente Android o assina com material tirado do
próprio APK:

```
key   = PBKDF2-HMAC-SHA1(password = "com.whatsapp" + about_logo.png,
                         salt = fixed, iterations = 128, length = 64)
token = urlencode(base64(HMAC-SHA1(key, signing certificates
                                      + MD5(classes.dex)
                                      + national number)))
```

Nada disso pode ser derivado, então tem que ser lido de um APK real uma vez. Enviar
o token no formato iOS como Android é respondido com `{"reason":"bad_token"}`, e nenhum
valor em `WA_STATIC_TOKEN` muda isso — a constante não é o que está errado, a
fórmula é. `WA_STATIC_TOKEN` se aplica somente ao iOS.

#### Baixando o APK separadamente

Isso roda sozinho em um registro que não encontra material. Para fazer separadamente
— para atualizar depois de um lançamento do WhatsApp, ou só para ver o que ele pega:

```sh
wa apk-material --download
```

O caminho é um token anônimo da Play Store obtido no dispenser da Aurora OSS, depois
os próprios endpoints `/fdfe` de catálogo e entrega do Google, e então as URLs assinadas do CDN.
**Nenhuma conta Google sua está envolvida.** Além do
`base.apk`, só os splits de densidade e um de arquitetura são baixados: a chave do
token vem do `about_logo.png`, que fica em um split de densidade, e a
`libwhatsapp.so` no de arquitetura. Nada aqui lê os splits de idioma.

Duas ressalvas. O dispenser é um serviço gratuito de terceiros: quando ele está fora do ar ou
limitando requisições, isso falha e um APK tirado de um celular continua funcionando. E baixar da
Play desse jeito vai contra os termos de serviço da Play, o que é uma decisão sua.

A Play entrega os splits que combinam com o perfil de dispositivo que ela recebe na requisição, não o conjunto
completo que um bundle tem, então a densidade obtida aqui pode diferir da de um
bundle completo — e uma densidade diferente é uma chave diferente. A linha `about_logo`
na saída informa qual foi usada.

#### Lendo de um APK que você já tem

Extraia um de qualquer celular ou emulador com o WhatsApp instalado:

```sh
adb shell pm path com.whatsapp
# package:/data/app/~~xyz==/com.whatsapp-abc==/base.apk
# package:/data/app/~~xyz==/com.whatsapp-abc==/split_config.arm64_v8a.apk
# package:/data/app/~~xyz==/com.whatsapp-abc==/split_config.xxhdpi.apk
adb pull /data/app/~~xyz==/com.whatsapp-abc==/base.apk
adb pull /data/app/~~xyz==/com.whatsapp-abc==/split_config.xxhdpi.apk
adb pull /data/app/~~xyz==/com.whatsapp-abc==/split_config.arm64_v8a.apk
```

Os lançamentos recentes vêm como App Bundle, então o `about_logo.png` muitas vezes fica em um
split de densidade em vez de no `base.apk`, e a `libwhatsapp.so` — o arquivo cujo hash vai no
`_lh` do `integrity_payload` do login — fica no split de arquitetura. Extraia também o
`split_config.*dpi.apk` de densidade e o `split_config.arm64_v8a.apk` de arquitetura, e
passe-os junto. Sem o split de arquitetura, o `_lh` cai para um valor fixo; o `--download`
o baixa para você.

**Leia o material dele:**

```sh
wa apk-material base.apk split_config.xxhdpi.apk split_config.arm64_v8a.apk
```

```
reading base.apk...
  package               com.whatsapp
  version               2.26.25.80  (code 260908001)
  about_logo            split_config.xxhdpi.apk:res/drawable-xxhdpi-v4/about_logo.png
  certificates          1
  signed by             C=US, ST=California, L=Santa Clara, O=WhatsApp Inc., …
  sha256                AD:AD:64:31:29:8F:64:2B:…
  classes.dex md5       5c71f02aaad331e16e436bfa83ea3c5b
  written to            /home/you/.waSession/android-apk-material.json
```

**Fique de olho na linha `signed by`.** O token é um HMAC sobre os certificados de
assinatura, então ele só é o token que o servidor espera quando esses certificados
são os do próprio WhatsApp. Espelhos reassinam os APKs que hospedam, comumente com a chave
de teste do AOSP cuja metade privada vem no código-fonte do Android — um APK reassinado gera
um token que é bem formado e não pertence a ninguém. Qualquer coisa diferente de WhatsApp
nesse campo é sinalizada aqui como aviso, e o registro se recusa a
começar com ele, em vez de gastar solicitações de código do seu número em algo
que não pode dar certo. `WA_ALLOW_FOREIGN_APK=1` envia mesmo assim.

Só as partes derivadas são guardadas — o APK nunca mais é necessário. O registro
passa a pegar o arquivo sozinho daí em diante. `--out <file>` grava em outro lugar,
e `WA_ANDROID_APK_MATERIAL` aponta para ele se você o guardar em outro lugar.

**A versão também vem do APK.** Ela é lida do `AndroidManifest.xml` binário
e anunciada durante o registro, em vez da versão que a Play
Store lista no momento. O token é assinado sobre o `classes.dex` *desta* build, então
registrar com qualquer outra versão descreve uma build à qual o token não pertence.
Uma conexão não leva token, e passa para uma versão mais nova quando a Play tem uma
(`refreshVersion`).
`WA_VERSION` ainda sobrescreve tudo se você precisar; em um manifest sem
`versionName`, passe `--version <x.y.z.w>`.

**Atualize o material a cada novo lançamento do WhatsApp.** O `classes.dex` muda a cada lançamento e
o MD5 dele é assinado dentro do token, então material de uma build mais antiga deixa de bater com
a versão que está sendo anunciada. `wa apk-material --download` relê a build
atual; apagar o arquivo e registrar de novo faz a mesma coisa sozinho.

Programaticamente:

```js
const { extractMaterial, computeToken, materialToJson } = require('whalibmob/lib/AndroidApk')

const material = extractMaterial(
  fs.readFileSync('base.apk'),
  [{ name: 'split_config.xxhdpi.apk', data: fs.readFileSync('split_config.xxhdpi.apk') }]
)
fs.writeFileSync('android-apk-material.json', JSON.stringify(materialToJson(material)))
```

### Atestação de Dispositivo com Frida (opcional)

Os servidores de registro do WhatsApp pontuam cada requisição `/code` e `/register` pelo
quanto ela parece vir de um celular genuíno. Um dispositivo real se prova com um token de
atestação de hardware — **Play Integrity** mais uma requisição assinada pelo **Keystore** no
Android, **App Attest** no iOS. O whalibmob só consegue enviar tokens reais
se conseguir falar com um dispositivo de verdade.

Este repositório traz uma **pasta `frida/`** contendo os scripts que rodam no dispositivo e
produzem esses tokens. Ela é totalmente **opcional**: sem nenhum dispositivo conectado,
um registro Android diz que não havia token de integridade disponível, um registro iOS não
leva atestação, e o registro continua funcionando. Conectar um dispositivo eleva a
pontuação de confiança, o que ajuda quando você fica esbarrando em `no_routes` ou em telas de bloqueio.

> Requer um **celular Android com root** ou um **iPhone com jailbreak** com o app oficial do
> WhatsApp instalado a partir da Play Store / App Store. APKs instalados por sideload não
> funcionam — a atestação está vinculada à build assinada pela loja.

#### O que tem na pasta

```
frida/
  android/     Play Integrity + Keystore attestation server  (/integrity, /cert, /jws, /info)
  ios/         App Attest attestation server                 (/integrity)
```

Cada pasta de plataforma tem o seu próprio `README.md` com todos os pré-requisitos de dispositivo.

#### 1. Compile o script

Instale o [Frida](https://frida.re) no seu computador, depois compile o bundle para a sua
plataforma:

```bash
cd frida/android      # or: cd frida/ios
npm install
npm run build         # produces server_with_dependencies.js
```

#### 2. Rode-o no dispositivo

Certifique-se de que o servidor do Frida está rodando no celular, depois anexe-se ao WhatsApp:

```bash
# Android — open WhatsApp and reach the "register a number" screen FIRST,
# otherwise the integrity components are not loaded yet
frida -U "WhatsApp" -l server_with_dependencies.js

# iOS
frida -U -l server_with_dependencies.js -f "net.whatsapp.WhatsApp"
```

O script inicia um pequeno servidor HTTP **no celular**, escutando na porta `1119`
(ou `1120` se você se anexou ao WhatsApp Business). Espere por:

```
[*] Server ready on port 1119
```

#### 3. Torne a porta acessível

O whalibmob fala com aquele servidor por HTTP simples, então a porta precisa estar acessível
a partir da máquina que roda o seu bot. Por USB, encaminhe-a com o adb:

```bash
adb forward tcp:1119 tcp:1119     # Android
iproxy 1119 1119                  # iOS (libimobiledevice)
```

Como alternativa, se o celular estiver no mesmo Wi-Fi, use o IP da rede local dele diretamente.

#### 4. Aponte o whalibmob para ele

Defina o host — e a porta, se ela não for a padrão `1119`:

```bash
export WA_FRIDA_HOST=127.0.0.1
export WA_FRIDA_PORT=1119        # optional; default 1119, or 1120 for WhatsApp Business
```

Ou no `.env`:

```
WA_FRIDA_HOST=127.0.0.1
WA_FRIDA_PORT=1119
```

Essa é a integração inteira. Na próxima chamada de `requestSmsCode()` / `verifyCode()`,
o whalibmob consulta o dispositivo automaticamente e anexa a atestação à
requisição:

| Plataforma | Campos que ela preenche                                            |
|----------|--------------------------------------------------------------------|
| Android  | `gpia` (Play Integrity) no corpo, mais uma assinatura do Keystore e a cadeia de certificados na requisição |
| iOS      | Uma assertion e uma attestation do App Attest na requisição          |

Mantenha a sessão do Frida aberta enquanto você registra. Quando você remove `WA_FRIDA_HOST`,
o whalibmob volta silenciosamente ao caminho de atestação vazia — sem mudanças de código, e
nada mais no seu bot é afetado.

> **Resolução de problemas.** Se os campos voltarem vazios, verifique nesta ordem: se a
> sessão do Frida continua anexada, se a porta está encaminhada e — no Android — se
> você abriu a tela de registro do WhatsApp pelo menos uma vez antes de anexar, já que
> os componentes de integridade são carregados sob demanda. O whalibmob nunca falha um registro
> por causa de atestação indisponível; ele simplesmente cai para valores vazios.

### Conectar

```js
const { WhalibmobClient } = require('whalibmob')
const os   = require('os')
const path = require('path')

const client = new WhalibmobClient({
  sessionDir: path.join(os.homedir(), '.waSession')
})

client.on('connected', () => {
  console.log('connected')
})

await client.init('919634847671')
```

#### Opções do Cliente

Toda opção é opcional; `sessionDir` é a única que a maioria dos remetentes chega a definir.

| Opção | Padrão | O que faz |
|---|---|---|
| `sessionDir` | `~/.waSession` | A pasta de autenticação. Cada número ganha a sua própria subpasta dentro dela — veja [Salvando e Restaurando Sessões](#salvando-e-restaurando-sessões). |
| `autoFixNumber` | `true` | Re-arquiva a sessão automaticamente quando o servidor reporta a conta sob um número diferente. Defina `false` para ser avisado em vez de corrigido — veja [O Número sob o Qual o WhatsApp Arquiva sua Conta](#o-número-sob-o-qual-o-whatsapp-arquiva-sua-conta). |
| `autoRead` | `true` | Envia recibos de leitura para as mensagens recebidas. `false` as deixa não lidas. |
| `refreshVersion` | `true` | Consulta a loja da plataforma pela build atual a cada conexão e reconexão, e a grava no arquivo de sessão. Tanto iOS quanto Android. Defina `false` para continuar anunciando aquilo com que a sessão foi registrada — veja [Mantendo a Versão Anunciada Atualizada](#mantendo-a-versão-anunciada-atualizada). |
| `autoRejectCalls` | `true` | Recusa toda chamada recebida. `false` deixa isso com você, com `rejectCall()`. |
| `syncAbPropsOnConnect` | `true` | Sincroniza as AB props da conta a cada conexão. |
| `messageStore` | desligado | Sessões primárias: guarda as mensagens enviadas e recebidas, para entregá-las como histórico a um companion que esta conta vincular. `true`, ou `{ perChat, maxMessages }` (100 e 20 000). Veja [Aprovando um Dispositivo Companion](#aprovando-um-dispositivo-companion-papel-primário). |
| `pino` | desligado | Log de depuração. `true` liga no nível `debug`; um objeto é repassado ao `pino` como está. |
| `sentCacheSize` | `2000` | Quantas mensagens enviadas mantêm o seu texto puro para que um recibo de retry que as nomeie possa ser respondido. |
| `maxRetryResends` | `5` | Quantas vezes uma mensagem pode ser reenviada em resposta a recibos de retry antes de o cliente desistir. |
| `tcTokenPresendTimeoutMs` | `5000` | Quanto tempo o `ensureTcTokenBeforeSend()` espera o servidor responder a uma emissão. Os envios nunca esperam por isso — veja [tcToken — Defesa contra o Erro 463](#tctoken--defesa-contra-o-erro-463). |

```js
const client = new WhalibmobClient({
  sessionDir:      path.join(os.homedir(), '.waSession'),
  sentCacheSize:   10000,
  maxRetryResends: 8
})
```

**Quando aumentar as duas últimas.** O aparelho de um destinatário que não consegue descriptografar uma mensagem pede a mensagem de novo, e o whalibmob responde reconstruindo a sessão Signal e reenviando. Responder exige o texto original, e é por isso que as mensagens enviadas são guardadas: um recibo que nomeia uma mensagem que não está mais no cache não pode ser respondido de jeito nenhum, e aquela mensagem — já confirmada pelo servidor — silenciosamente nunca chega.

Os padrões atendem um remetente comum. Aumente o `sentCacheSize` se você dispara mensagens mais rápido do que as respostas voltam, o que é fácil de acontecer quando vários destinatários estão sendo processados ao mesmo tempo: as suas próprias respostas envelhecem e saem do cache enquanto o destinatário ainda está pedindo por elas. O sintoma é esta linha no log de depuração:

```
[DBG] RETRY_RECV msgId=... — no cached plaintext, skipping resend
```

Se você a vir, o cache está menor que a sua janela de mensagens em trânsito. Uma entrada guarda a mensagem codificada, não a mídia para a qual ela aponta, então as entradas são pequenas e aumentar o limite custa pouca memória.

## Vinculando a uma Conta Existente (Código de Pareamento ou QR)

Registrar um número por SMS faz do whalibmob o **dispositivo próprio** daquele número. Às vezes não é isso que você quer — o número já está em uso em um celular, ou o SMS de verificação nunca chega. Para esses casos, o whalibmob pode em vez disso conectar por **WebSocket** e se vincular a uma conta que já existe, exatamente como os clientes WhatsApp Web e desktop fazem.

Existem três formas de vincular, e todas chegam ao mesmo lugar:

- **Código de pareamento** — o whalibmob te dá um código de 8 caracteres, o dono digita no celular dele.
- **QR code** — o whalibmob desenha um QR, o dono escaneia com a câmera do celular.
- **Passkey** — a passkey da conta assina um desafio, e o dono confirma um código curto. Só é oferecida pelo WhatsApp para contas que têm passkey; veja [Vinculando com uma Passkey](#vinculando-com-uma-passkey).

Todas vinculam o número como um dispositivo companion, e todas deixam a biblioteca inteira funcionando igual depois — mesmo cliente, mesmos métodos, mesmos eventos. A única diferença é o que o dono faz: digitar um código, escanear um quadrado, ou aprovar com uma passkey.

> [!IMPORTANT]
> Os dois modos são independentes. O registro por SMS continua inalterado e ainda é o padrão; nada nele é afetado pela vinculação. Um único número pode até ter uma sessão registrada e uma sessão vinculada — elas ficam em arquivos separados e nunca compartilham estado.

### Solicitando um Código de Pareamento

Conecte primeiro, depois peça o código: a requisição trafega pelo canal criptografado, então o canal precisa existir antes que possa haver um código.

```js
const { WhalibmobClient } = require('whalibmob')
const path = require('path')

const client = new WhalibmobClient({
  sessionDir: path.join(require('os').homedir(), '.waSession')
})

client.on('paired', (p) => {
  console.log('linked as', p.jid)          // 919634847671:7@s.whatsapp.net
  console.log('lid      ', p.lid)          // 112713111982325:7@lid
  console.log('slot     ', p.deviceIndex)  // 7
})

client.on('connected', () => {
  console.log('ready')
})

// open the WebSocket connection as a companion
await client.connectWeb('919634847671', { syncFullHistory: true })

// ask for the code — resolves once the server has accepted the request;
// the link completes later, when the owner types it in
const code = await client.requestPairingCode('919634847671')
console.log('enter this on the phone:', code)   // e.g. "K7M2QX4B"
```

No celular dono do número:

**WhatsApp → Configurações → Aparelhos conectados → Conectar um aparelho → Conectar com número de telefone**, então digite o código.

O `requestPairingCode()` espera a resposta do servidor antes de entregar o código, então um código que você recebe é um código que o servidor está guardando. Se o servidor recusar o pedido, a chamada lança um erro em vez de devolver um código que nunca funcionaria:

| `err.code` | Significado |
|---|---|
| `PAIRING_CODE_REFUSED` | O servidor respondeu com um erro. `err.serverCode` é o código dele: `400` significa que o pedido não foi aceito (em geral o número, ou um nome de `browser` que ele não reconhece), `429` que códigos demais foram pedidos e é preciso esperar. |
| `PAIRING_CODE_NO_RESPONSE` | Nenhuma resposta em 75 segundos, ou a conexão fechou antes. |
| `PAIRING_CODE_NO_REF` | A resposta não trouxe a referência à qual um código fica preso. |

### Vinculando por QR Code

O caminho do QR é a alternativa de escanear-para-conectar. Você **não** solicita um código de pareamento — apenas conecta e escuta o evento `qr`. Como nenhum código é pedido, o servidor oferece um QR por conta própria, e o whalibmob o transforma em uma string pronta para renderizar:

```js
const { WhalibmobClient } = require('whalibmob')
const qrcode = require('qrcode-terminal')          // npm install qrcode-terminal
const path = require('path')

const client = new WhalibmobClient({
  sessionDir: path.join(require('os').homedir(), '.waSession')
})

// a fresh QR string arrives here, and again each time the previous one expires
client.on('qr', ({ qr, remaining }) => {
  qrcode.generate(qr, { small: true })             // draw it in the terminal
  console.log('scan it — refreshes on its own,', remaining, 'left before it expires')
})

client.on('qr_timeout', () => console.log('QR set expired — reconnect for a fresh one'))

client.on('paired',    (p)  => console.log('scanned — linked as', p.jid))
client.on('connected', ()   => console.log('ready'))

// connect as a companion — and DO NOT request a pairing code
await client.connectWeb('919634847671', { syncFullHistory: true })
```

No celular dono do número:

**WhatsApp → Configurações → Aparelhos conectados → Conectar um aparelho**, então aponte a câmera para o QR.

A string `qr` é o que uma câmera do WhatsApp lê: `ref,noise,identity,advSecret,platformId` — um ref de uso único mais as chaves públicas deste cliente, unidos por vírgula, os mesmos campos que o próprio WhatsApp Web renderiza. O servidor pode pedir que o segredo dentro dela seja trocado enquanto um QR está na tela; quando isso acontece, o `qr` dispara de novo para o mesmo ref, com a string nova e o tempo que resta, então desenhe sempre a mais recente. Ela gira sozinha (cerca de um minuto para a primeira, depois menos) até a conta ser escaneada ou os refs acabarem. O `qrcode-terminal` é opcional — sem ele você recebe a string bruta no `qr` e pode renderizá-la como quiser (um PNG, uma página web, uma imagem em uma conversa). Para emitir o QR como um link `wa.me/settings/linked_devices#…` em vez dos campos puros, passe `{ qrWrapUrl: true }` para o `connectWeb`.

Tudo depois do escaneamento é idêntico ao caminho do código de pareamento: `paired`, um reinício do stream, e depois `connected`.

### Vinculando com uma Passkey

Uma conta que tem passkey pode ser vinculada com ela. Não é algo que você pede: o WhatsApp oferece, a um companion ainda não vinculado, enviando um desafio WebAuthn. O whalibmob mostra isso como `passkey_request`, e a partir daí você fornece a única coisa que ele não consegue fazer sozinho — pedir a um autenticador que assine.

```js
client.on('passkey_request', async ({ publicKey }) => {
  // publicKey is a WebAuthn request in its JSON form: challenge, rpId,
  // allowCredentials..., binary members as base64url. Hand it to whatever
  // holds the account's passkey. In a browser that is:
  //
  //   const options    = PublicKeyCredential.parseRequestOptionsFromJSON(publicKey)
  //   const credential = await navigator.credentials.get({ publicKey: options })
  //   const assertion  = credential.toJSON()
  const assertion = await askMyAuthenticator(publicKey)
  await client.sendPasskeyResponse(assertion)
})

client.on('passkey_confirmation', async ({ code, skipHandoffUx, autoConfirmed }) => {
  if (autoConfirmed) return                 // nothing to compare, already sent
  console.log('check that the phone shows', code)   // e.g. "K7M2-QX4B"
  if (await ownerSaysItMatches()) await client.sendPasskeyConfirmation()
})

client.on('passkey_error', ({ err, continuation }) => console.error('passkey:', err.message))
client.on('paired', (p) => console.log('linked as', p.jid))

await client.connectWeb('919634847671')
```

O `sendPasskeyResponse()` recebe uma asserção WebAuthn: `{ id, rawId, type, response: { clientDataJSON, authenticatorData, signature, userHandle } }`. Os membros binários podem ser bytes (`Buffer`, `Uint8Array`, `ArrayBuffer`) ou texto em base64url ou base64, então o objeto que `credential.toJSON()` devolve em um navegador pode ser passado como está.

O código em `passkey_confirmation` é a salvaguarda. Cada lado se compromete com um valor aleatório antes de ver o do outro, e o código é derivado dos dois; os mesmos oito caracteres nas duas telas significam que os dois dispositivos falaram um com o outro, e não com algo no meio. Quando o celular tinha o QR deste cliente à sua frente instantes antes, essa comparação é desnecessária: `skipHandoffUx` vem `true`, o whalibmob envia a confirmação por conta própria e `autoConfirmed` diz isso. Passe `{ passkeyAutoConfirm: false }` ao `connectWeb` para sempre confirmar você mesmo.

Uma oferta de passkey não tira o QR de cena. O segredo dentro dele é trocado quando a oferta chega, então o `qr` dispara de novo com uma string nova logo antes do `passkey_request`, e escanear essa ainda vincula. Uma oferta que você não responde pode simplesmente ser ignorada.

A passkey pertence à conta e fica com quem a guarda: o whalibmob nunca a vê, só a resposta assinada que você entrega. Não há autenticador na biblioteca, nem na CLI.

Um passo que falha dispara `passkey_error` (para o que o servidor envia) ou lança um erro na chamada que você fez, com um `err.code`: `PASSKEY_REFUSED` (o servidor disse não; `err.serverCode` e `err.serverText` dizem por quê), `PASSKEY_NO_RESPONSE`, `PASSKEY_NO_REF`, `PASSKEY_NOT_PENDING`, `PASSKEY_NOT_READY` (confirmação pedida antes do `passkey_confirmation`), `PASSKEY_BAD_CONTINUATION`, `PASSKEY_ALREADY_LINKED`, `PASSKEY_NOT_CONNECTED`, `PASSKEY_WRONG_MODE`.

### Depois do Vínculo — Igual em Todos os Caminhos

Alguns segundos depois de o código ser aceito (o QR ser escaneado, ou o vínculo por passkey ser confirmado) você verá `paired`, o servidor reinicia o stream, e o `connected` dispara na nova conexão. A partir daí, todo o resto deste documento se aplica sem mudanças:

```js
await client.sendText('919876543210', 'sent from a linked device')
```

### Reconectando uma Sessão Vinculada

O vínculo é persistido. Em toda execução posterior, o `connectWeb()` sozinho basta — **não** peça um código novo:

```js
const client = new WhalibmobClient({ sessionDir })

client.on('connected', () => console.log('reconnected'))

await client.connectWeb('919634847671')
```

O `requestPairingCode()` lança um erro se a sessão já estiver vinculada, então é seguro se proteger com base nisso.

### Escolhendo seu Próprio Código

Se você preferir mostrar ao usuário um código escolhido por você, passe-o como segundo argumento. Ele precisa ter exatamente 8 caracteres (é convertido para maiúsculas); use só os dígitos de 1 a 9 e letras que não sejam I, O e U, as mesmas de que um código gerado é feito:

```js
const code = await client.requestPairingCode('919634847671', 'MYC4DE12')
```

### Opções

```js
await client.connectWeb(phone, {
  syncFullHistory: true,                       // ask the phone for full history (default true)
  browser: ['Ubuntu', 'Chrome', '120.0.0.0'],  // what the owner sees in Linked Devices
  prePair: ({ jid, platform }) => jid.startsWith('919634847671')   // last word on a link
})
```

`browser` é `[os, client, version]`. O segundo elemento decide o ícone de dispositivo mostrado no celular — `Chrome`, `Firefox`, `Safari`, `Edge`, `Opera`, `Desktop` são todos reconhecidos.

### Eventos Específicos do Vínculo

| Evento | Dispara quando |
|---|---|
| `pairing_code` | um código foi solicitado — `{ code, phoneNumber }` |
| `qr` | um QR está pronto para renderizar — `{ qr, ref, ttlMs, remaining }`; dispara de novo a cada rotação |
| `qr_timeout` | os refs do QR acabaram — reconecte para um conjunto novo |
| `paired` | o dono aceitou o código ou escaneou o QR — `{ jid, lid, deviceIndex, platform }` |
| `pair_error` | o celular autorizou um vínculo e ele foi recusado aqui — `{ jid, lid, platform, err }`; o `error` dispara também |
| `passkey_request` | a conta pode ser vinculada com uma passkey — `{ publicKey }` |
| `passkey_confirmation` | o código a comparar com o celular — `{ code, skipHandoffUx, autoConfirmed }` |
| `passkey_error` | um passo da passkey falhou — `{ err, continuation }` |
| `restart_required` | o servidor está reiniciando o stream depois do pareamento (normal; a reconexão é automática) |
| `pair_device` | as strings brutas de referência do QR, antes de virarem `qr` — `{ refs }` |
| `history_sync` | um pedaço do histórico chegou do celular |

### Obtendo o Histórico e a Agenda de Contatos

Esta é a parte que um número registrado nunca consegue fazer. Um dispositivo registrado por SMS **é** o principal da conta, e um principal não tem de quem receber histórico — ele começa com uma lista de contatos vazia e uma lista de conversas vazia, e só fica sabendo das pessoas que lhe mandam mensagem.

Um dispositivo vinculado é diferente: o celular da conta envia as conversas, os contatos e os nomes de exibição assim que o vínculo é estabelecido. O whalibmob descriptografa e armazena tudo isso automaticamente, e emite conforme vai chegando:

```js
client.on('history_sync', (r) => {
  console.log(r.syncTypeName)          // INITIAL_BOOTSTRAP, RECENT, FULL, PUSH_NAME
  console.log('chats   ', r.chats.length)
  console.log('contacts', r.contacts.length)

  for (const c of r.contacts.slice(0, 5)) {
    console.log(c.id, c.name)
  }
})

await client.connectWeb(phone, { syncFullHistory: true })
```

O histórico chega em pedaços ao longo do primeiro minuto após a vinculação, do maior para o menor. Tudo é mesclado em `<phone>.web.history.json` na pasta do número (`<sessionDir>/<phone>/`), então sobrevive a reinícios e você pode ler diretamente.

> [!NOTE]
> `syncFullHistory: false` pede apenas as mensagens recentes, o que vincula visivelmente mais rápido em contas com anos de histórico.

### Arquivos de Sessão

| Arquivo | Contém |
|---|---|
| `<phone>.web.json` | estado do vínculo — chaves, `advSecretKey`, o slot de dispositivo que você recebeu |
| `<phone>.web.signal.json` | sessões Signal, pre-key assinada, identidades, mapa de LID, contadores de pre-key |
| `<phone>.web.pre-key-<id>.json` | uma pre-key de uso único — 812 delas |
| `<phone>.web.sk.json` | SenderKeys de grupo |
| `<phone>.web.tctoken.json` | tokens de privacidade |
| `<phone>.web.appState.json` | versão e hash do app-state por coleção |
| `<phone>.web.appStateKeys.json` | chaves de sincronização do app-state compartilhadas pelo celular |
| `<phone>.web.history.json` | conversas, contatos, nomes de exibição e mapeamentos LID↔PN sincronizados |
| `<phone>.web.messages.json` | mapa simples de id de mensagem → metadados e conteúdo da mensagem (miniaturas e outras sequências de bytes acima de 1 KiB ficam de fora) |

Todos ficam na pasta do próprio número, `<sessionDir>/<phone>/`; uma sessão do layout plano antigo continua solta em `<sessionDir>`. O prefixo `.web.` mantém uma sessão vinculada separada de uma registrada por SMS para o mesmo número. Versões antigas guardavam as chaves do app-state em `<phone>.appStateKeys.json`; elas são movidas na próxima conexão.

### Mídia no Modo Companion

Uploads e downloads vão para os endpoints de CDN que o cliente web usa, não os do mobile. Isso é resolvido para você — `sendImage`, `sendVideo`, `sendSticker` e os demais recebem os mesmos argumentos nos dois modos — mas vale saber por que a distinção existe.

O cliente web não tem um endpoint por tipo de mídia. Uma figurinha é enviada ao endpoint de imagem e um GIF ao de vídeo; o que os torna figurinha ou GIF está na própria mensagem, não na URL. Enviar uma figurinha para `/mms/sticker` como companion resulta em 404. O CDN também espera um `Origin` de navegador tanto no upload quanto no download, e um user agent do WhatsApp mobile com um token de autenticação emitido pela web é uma incompatibilidade que ele pode recusar.

| Mídia | Endpoint do principal | Endpoint do companion |
|---|---|---|
| imagem | `/mms/image` | `/mms/image` |
| vídeo | `/mms/video` | `/mms/video` |
| áudio | `/mms/audio` | `/mms/audio` |
| documento | `/mms/document` | `/mms/document` |
| figurinha | `/mms/sticker` | `/mms/image` |
| gif | `/mms/gif` | `/mms/video` |
| mensagem de voz | `/mms/ptt` | `/mms/audio` |

O mesmo vale para os blobs de sincronização de histórico e as fotos de perfil.

### Identidade do Dispositivo

Toda mensagem enviada por um companion que abre uma nova sessão Signal carrega um nó `device-identity`: o registro assinado que o dispositivo principal da conta emitiu durante o pareamento, incluindo a chave de assinatura da conta. É assim que o cliente do destinatário sabe que uma mensagem vinda do dispositivo 7 de uma conta pertence genuinamente àquela conta, e não a alguém que apenas conhece o número.

O whalibmob anexa isso automaticamente sempre que há um `pkmsg` na stanza, tanto em mensagens diretas quanto em grupos. Um dispositivo registrado por SMS não tem esse registro — ninguém emitiu um para ele — e corretamente não envia nada.

### Como o Código Protege o Vínculo

O código de pareamento é uma senha, não um identificador. Ele nunca é enviado ao servidor às claras. Os dois lados o passam por PBKDF2-SHA256 (131.072 iterações) para derivar uma chave que envolve as chaves públicas efêmeras que eles trocam, e então combinam dois resultados Diffie-Hellman em `adv_secret` — a chave sob a qual toda prova posterior de pertencimento à conta é autenticada.

O whalibmob verifica duas coisas antes de aceitar um vínculo, e o recusa de imediato se uma delas falhar: o HMAC sobre a identidade de dispositivo assinada, e a assinatura da conta sobre a própria chave de identidade. Um código errado não pode produzir um vínculo funcional, e uma resposta adulterada também não. Uma recusa também é enviada ao servidor, com o motivo (`hmac-mismatch`, `signature-mismatch` ou `internal-error`), para que o celular pare de esperar em vez de estourar o tempo.

A notificação que completa um código precisa citar a referência que o servidor emitiu para aquele código. Uma que cita outra é ignorada: ela pertence a um pedido anterior, e agir sobre ela trocaria o segredo ao qual o código pendente está preso.

Depois que um vínculo é aceito, a chave que o assinou — a chave de identidade do próprio celular — é registrada como a identidade do dispositivo 0 da conta. A primeira sessão criptografada que o celular abre com este dispositivo é então conferida contra a chave que autorizou o vínculo.

## Modo Companion — API Node.js

Tudo abaixo é a superfície completa para rodar o whalibmob como um dispositivo vinculado. Se você já usou a API do principal por SMS, nada aqui vai te surpreender: o cliente é a mesma classe, os métodos recebem os mesmos argumentos, e os eventos carregam os mesmos formatos. Só a forma de entrar é diferente.

### Exemplo Completo Funcional

Um bot que se vincula sozinho na primeira execução, reconecta silenciosamente em toda execução seguinte, e responde a mensagens.

```js
const { WhalibmobClient, sessionDirFor, webStoreFileFor } = require('whalibmob')
const path = require('path')
const fs   = require('fs')

const PHONE    = '919634847671'                              // no '+', no spaces
const SESS_DIR = path.join(require('os').homedir(), '.waSession')

// A session is already linked when this file exists and carries a device JID.
function isLinked() {
  const f = webStoreFileFor(SESS_DIR, PHONE)   // <SESS_DIR>/<PHONE>/<PHONE>.web.json
  if (!fs.existsSync(f)) return false
  try {
    const j = JSON.parse(fs.readFileSync(f, 'utf8'))
    return !!(j.registered && j.me && j.me.id)
  } catch { return false }
}

async function start() {
  const client = new WhalibmobClient({ sessionDir: SESS_DIR })

  client.on('pairing_code', ({ code }) => {
    console.log('\n  pairing code:', code.slice(0, 4) + '-' + code.slice(4))
    console.log('  phone → Settings → Linked Devices → Link a device')
    console.log('        → Link with phone number instead\n')
  })

  client.on('paired', ({ jid, lid, deviceIndex, platform }) => {
    console.log('linked as', jid, '· slot', deviceIndex, '· primary is', platform)
  })

  // The server restarts the stream right after pairing. This is normal and the
  // reconnect is automatic — there is nothing to do but log it.
  client.on('restart_required', () => console.log('restarting stream...'))

  client.on('connected', () => console.log('connected'))

  client.on('history_sync', (r) => {
    console.log(`history ${r.syncTypeName}: ${r.chats.length} chats, ${r.contacts.length} contacts`)
  })

  client.on('message', async (msg) => {
    const d = msg.decoded
    if (!d) return
    console.log(msg.from, d.type, d.text || '')

    if (d.type === 'text' && d.text === 'ping') {
      await client.sendText(msg.from, 'pong')
    }
  })

  client.on('error', (e) => console.error('error:', e.message))

  await client.connectWeb(PHONE, { syncFullHistory: true })

  if (!isLinked()) {
    await client.requestPairingCode(PHONE)
  }
}

start()
```

Rode uma vez, digite o código no celular, e ele estará vinculado. Rode de novo e ele conecta na hora.

### Métodos

| Método | Descrição |
|---|---|
| `client.connectWeb(phone, opts?)` | Abre a conexão companion. Resolve assim que o canal criptografado está de pé quando não vinculado, ou após o `<success>` quando já vinculado. |
| `client.requestPairingCode(phone?, customCode?)` | Pede um código de 8 caracteres. Resolve quando o servidor aceita o pedido; o vínculo se completa depois. Lança um erro se o servidor recusar, ou se a sessão já estiver vinculada. |
| `client.sendPasskeyResponse(assertion)` | Responde a um `passkey_request` com a asserção que um autenticador produziu. Resolve quando o servidor a recebe. |
| `client.sendPasskeyConfirmation()` | Conclui um vínculo por passkey depois que o dono confirmou o código. Desnecessário quando o `passkey_confirmation` diz `autoConfirmed`. |
| `client.disconnect()` | Fecha a conexão. O vínculo sobrevive — reconecte com `connectWeb()`. |
| `client.logout()` | Desvincula este aparelho da conta, do jeito que a tela de Aparelhos Conectados faz, e então desconecta. O vínculo **não** sobrevive, e quando o servidor aceita a remoção as chaves e sessões dele são apagadas: o próximo `connectWeb()` pareia como um aparelho novo. O histórico e as mensagens ficam. Na CLI é o `/logout`. Resolve dizendo se o servidor aceitou a remoção. Uma sessão primária lança `405`. |

Opções do `connectWeb(phone, opts)`:

| Opção | Padrão | Descrição |
|---|---|---|
| `syncFullHistory` | `true` | Pede ao celular o arquivo completo. `false` solicita apenas as mensagens recentes e vincula visivelmente mais rápido. |
| `browser` | `['Ubuntu', 'Chrome', '120.0.0.0']` | `[os, client, version]`. O segundo elemento escolhe o ícone mostrado em Aparelhos conectados: `Chrome`, `Firefox`, `Safari`, `Edge`, `Opera`, `Desktop`. |
| `version` | buscada ao vivo | Revisão do cliente web a anunciar, ex.: `[2, 3000, 1035194821]`. Defina para fixar uma. |
| `fetchVersion` | `true` | Defina `false` para pular a consulta ao vivo e usar a revisão salva na sessão (o fallback fixado, numa sessão nova). |
| `qrWrapUrl` | `false` | Emite o QR como um link `wa.me/settings/linked_devices#…` em vez dos campos puros. |
| `prePair` | nenhum | `({ jid, lid, platform, businessName }) => boolean`. Chamado depois que o celular autorizou este dispositivo e a prova foi verificada, logo antes de o vínculo ser confirmado; `false` o recusa, o servidor é avisado e nada é salvo. Use quando importa qual número acaba vinculado, já que o dono de *qualquer* conta pode escanear um QR que você mostra. |
| `passkeyAutoConfirm` | `true` | Envia a confirmação da passkey sem perguntar quando o celular não precisa da comparação do código. |
| `lidDbMigrated` | `true` | Anuncia no login que as conversas são guardadas por LID, como fazem os clientes atuais do WhatsApp. Defina `false` se o seu próprio armazenamento ainda usa o número de telefone como chave. |

#### A Versão Anunciada

O endpoint web confere a revisão do cliente durante o handshake e recusa uma revisão desconhecida com `<failure reason="405">` — antes de qualquer stanza ser trocada, e sem nada na falha que diga que a versão era o problema. O endpoint mobile é bem mais tolerante; este não é.

Por isso o whalibmob lê a revisão ao vivo do próprio service worker do WhatsApp Web no `connectWeb()` (a resposta é reaproveitada por uma hora dentro do processo), e cai para um valor fixado se essa consulta falhar. Você não deveria precisar pensar nisso, mas pode:

```js
const { fetchWaWebVersion } = require('whalibmob')

const { version, isLatest } = await fetchWaWebVersion()
console.log(version, isLatest)   // [2, 3000, 1035194821] true

// pin it yourself
await client.connectWeb(phone, { version: [2, 3000, 1035194821] })

// or skip the lookup entirely
await client.connectWeb(phone, { fetchVersion: false })
```

Se você algum dia vir `405`, é isso que significa. Não é uma sessão revogada e não há nada para reparear. O cliente não tenta de novo sozinho: chame `connectWeb()` outra vez para pegar a revisão atual, depois de `await fetchWaWebVersion({ force: true })` se o processo já a consultou na última hora.

`requestPairingCode(phone, customCode)`:

- `phone` — opcional; usa por padrão o número informado ao `connectWeb`.
- `customCode` — opcional; precisa ter **exatamente 8 caracteres** ou lança um erro. Use para exibir um código gerado por você.

### Eventos

Todo evento da API do principal por SMS dispara aqui também — `message`, `receipt`, `presence`, `group_update`, `call`, `blocklist`, `privacy_settings`, e os demais. Estes são os que interessam no modo companion; os do vínculo só acontecem nele, enquanto `history_sync_error`, `media_retry` e `client_rejected` não dependem do modo:

| Evento | Payload | Dispara quando |
|---|---|---|
| `pairing_code` | `{ code, phoneNumber }` | um código foi solicitado |
| `paired` | `{ jid, lid, deviceIndex, platform }` | o dono aceitou o código |
| `pair_error` | `{ jid, lid, platform, err }` | o celular autorizou um vínculo e ele foi recusado aqui: uma prova que não conferiu, ou o `prePair` devolvendo `false`. O `error` dispara também |
| `passkey_request` | `{ publicKey }` | a conta pode ser vinculada com uma passkey; `publicKey` é o pedido WebAuthn, em JSON |
| `passkey_confirmation` | `{ code, skipHandoffUx, autoConfirmed }` | a troca da passkey produziu o código a comparar com o celular |
| `passkey_error` | `{ err, continuation }` | um passo da passkey falhou. `continuation` é `false` para o pedido em si, `true` para o passo depois da sua resposta |
| `restart_required` | `{ reason }` | o servidor está reiniciando o stream após o pareamento — a reconexão é automática |
| `web_ready_for_pairing` | nenhum | o canal criptografado está de pé e a sessão ainda não está vinculada |
| `qr` | `{ qr, ref, ttlMs, remaining }` | um QR está pronto para renderizar; dispara de novo a cada rotação |
| `qr_timeout` | nenhum | os refs do QR acabaram; reconecte para um conjunto novo |
| `pair_device` | `{ refs }` | o caminho do QR produziu strings de referência |
| `history_sync` | `{ syncTypeName, chats, contacts, pushNames, conversations, merged }` | um pedaço do histórico chegou; `conversations` traz todas as mensagens com o seu conteúdo |
| `history_sync_error` | `{ err, notification, msgId }` | um pedaço não pôde ser buscado ou descriptografado |
| `media_retry` | `{ messageId, chatJid, fromMe, participant, ciphertext, iv, error, timestamp }` | o celular do remetente respondeu a um `requestMediaRetry()`. Leia com `decryptMediaRetry()` e a chave de mídia original; um `error` em vez de um payload significa que o celular também não tem mais o arquivo |
| `client_rejected` | `{ reason, location, message }` | o servidor recusou o cliente em si, não a sessão — `405` significa que a versão anunciada não é aceita. Dispara tanto se a recusa chega durante o handshake quanto depois que o stream está aberto, e o cliente para de tentar de qualquer forma. Diferente do `auth_failure`, e não há nada para reparear. |
| `version_update` | `{ from, to, source }` | Só em sessões primárias, nunca num companion: a versão anunciada foi atualizada a partir da loja da plataforma antes de um handshake. Dispara em reconexões assim como na primeira conexão |
| `apk_material_stale` | `{ materialVersion, liveVersion, hint }` | somente em sessões primárias Android: a listagem da Play Store avançou além do APK de onde veio o material de token em cache. Dispara a cada conexão até o material ser renovado. Nada está quebrado — quem lê esse material é o registro — mas o próximo número registrado a partir desta instalação sairia sob uma build mais antiga |

### Lendo o que o Celular Enviou

```js
client.on('history_sync', (r) => {
  // r.syncTypeName — INITIAL_BOOTSTRAP | RECENT | FULL | PUSH_NAME | ...
  for (const chat of r.chats) {
    // { id, name, unreadCount, lastMsgTimestamp, messageCount }
    console.log(chat.id, chat.name, chat.unreadCount, chat.messageCount)
  }
  for (const contact of r.contacts) {
    // { id, name, username, pnJid, lidJid }
    console.log(contact.id, contact.name, contact.pnJid, contact.lidJid)
  }
  for (const p of r.pushNames || []) {
    console.log(p.id, p.pushname)
  }
})
```

Os pedaços chegam ao longo do primeiro minuto após a vinculação, do maior para o menor. Tudo é mesclado em `<phone>.web.history.json`, então você também pode ler direto do disco uma vez e dispensar o evento:

```js
const hist = JSON.parse(
  fs.readFileSync(path.join(sessionDirFor(SESS_DIR, PHONE), PHONE + '.web.history.json'), 'utf8')
)
console.log(Object.keys(hist.chats || {}).length, 'chats on disk')
```

### Enviando

Idêntico ao modo principal — mesmos métodos, mesmos argumentos, mesmos formatos de retorno:

```js
await client.sendText(jid, 'hello')
await client.sendImage(jid, './photo.jpg', { caption: 'a caption' })
await client.sendVideo(jid, './clip.mp4', { caption: 'watch this' })
await client.sendAudio(jid, './voice.ogg', { ptt: true })
await client.sendDocument(jid, './report.pdf', { fileName: 'report.pdf' })
await client.sendSticker(jid, './sticker.webp')
await client.sendLocation(jid, 44.4268, 26.1025, { name: 'Bucharest' })
await client.sendContact(jid, 'Ana', vcard)
await client.sendPoll(jid, 'Lunch?', ['Pizza', 'Sushi'], 1)
await client.sendReaction(jid, msgId, '👍')
await client.sendStatus({ image: './photo.jpg', caption: 'hi' })
```

As assinaturas completas de cada um estão em [Enviando Mensagens](#enviando-mensagens) e [Mensagens de Mídia](#mensagens-de-mídia); nada nelas muda no modo companion.

Grupos, bloqueio, configurações de privacidade e alterações de perfil também funcionam da mesma forma.

> [!NOTE]
> Os uploads de mídia vão para os endpoints que o cliente web usa, que não são os mesmos do mobile para figurinhas, GIFs e mensagens de voz. O whalibmob troca automaticamente — veja [Mídia no Modo Companion](#mídia-no-modo-companion).

### Lidando com Reconexões

A biblioteca reconecta sozinha com backoff. O que você deve tratar é a diferença entre uma queda passageira e um vínculo revogado:

```js
client.on('disconnected',  ()      => console.log('dropped'))
client.on('reconnecting',  ({ delay }) => console.log('retry in', delay / 1000, 's'))
client.on('reconnected',   ()      => console.log('back'))

// The owner removed this device under Linked Devices. The library has already
// dropped the dead session, so the next connectWeb() pairs again.
client.on('auth_failure', ({ reason, loggedOut, willReconnect }) => {
  if (willReconnect) return   // a passing refusal (a 503): the client comes back by itself
  // Not logged out: the link is still good, but the client has stopped (a ban).
  console.error(loggedOut ? 'link revoked:' : 'login refused, try later:', reason)
  process.exit(1)
})
```

### Sabendo em Qual Modo Você Está

```js
console.log(client._mode)              // 'web' or 'mobile'
console.log(client.store.me.id)        // 919634847671:7@s.whatsapp.net
console.log(client.store.me.lid)       // 112713111982325:7@lid
console.log(client.store.deviceIndex)  // 7 — which linked-device slot
console.log(client.store.platform)     // 'android' — what the primary runs
```

O `deviceIndex` é o que faz de um companion um companion. Um principal é o dispositivo 0 e o JID dele é o número puro; um companion ocupa um slot numerado, e o próprio celular da conta se torna um par para o qual ele criptografa como para qualquer outro dispositivo.

### Duas Sessões em um Único Número

Um número pode estar registrado por SMS e, separadamente, vinculado como companion. Eles nunca compartilham estado — arquivos separados, sessões Signal separadas, histórico separado. Qual dos dois você obtém é decidido pelo método que você chama:

```js
await client.init(PHONE)        // mobile / primary, over TCP
await client.connectWeb(PHONE)  // web / companion, over WebSocket
```

Use duas instâncias de `WhalibmobClient` se quiser os dois ao mesmo tempo.

## Aprovando um Dispositivo Companion (Papel Primário)

*Vinculação de companions no papel primário contribuída por BayLinux.*

As seções acima cobrem este cliente no papel de **companion**, o dispositivo que entra numa conta existente. Esta seção é o outro papel: uma conta que você já tem como **primário** (uma sessão móvel aberta com `init`) aprovando um companion *separado*, que apresenta um código de pareamento de 8 caracteres ou um QR de dispositivos vinculados. É o equivalente programático de abrir **Dispositivos conectados** no celular e autorizar um novo dispositivo. Tudo roda no socket do primário atual, sem nunca pedir SMS nem chamar `connectWeb` neste cliente.

A propriedade que define tudo é a cautela: **o cliente nunca informa um dispositivo como `linked` só com a resposta do IQ de pareamento.** Uma confirmação do servidor, incluindo um aviso `retry-ts` ou uma resposta que chega depois de um timeout, não é tratada como sucesso. A aprovação primeiro chega a `awaiting_confirmation`, e o dispositivo só passa a `linked` quando uma prova independente do companion é fornecida *e* uma lista de dispositivos recém-buscada no servidor confirma o novo dispositivo e o seu key index. No caminho, a aprovação valida o vínculo das chaves (opcionalmente contra um `expectedNoiseKey` / `expectedIdentityKey` que você passa), recusa um código ou QR repetido (cada um é lembrado como um hash SHA-256), só interpreta um QR quando ele é bem formado (os campos puros, ou um link `wa.me/settings/linked_devices`), e zera o segredo de uso único assim que ele é usado.

### Aprovar por código de pareamento

```js
const invitations = client.getPrimaryLinkInvitations(); // bounded, cached pending alerts
const result = await client.approveCompanionCode(code, {
  invitationId: invitations[0].id,          // explicit when more than one is pending
  getCompanionProof: async () => proof       // independent SDK proof; see below
});
// result.status === 'linked'  → result.deviceId / result.keyIndex are set
```

Quando há exatamente um convite não expirado no socket, você pode pular a consulta e deixar o cliente esperar por ele:

```js
const result = await client.linkCompanionWithCode(code, { waitMs: 45000, timeoutMs: 90000 });
```

### Aprovar por QR

```js
const result = await client.linkCompanionWithQr(qrPayloadOrWaMeUrl, {
  getCompanionProof: async () => proof
});
```

As duas chamadas de QR (`linkCompanionWithQr` e a sua irmã explícita `approveCompanionQr`) fazem as mesmas verificações de prova e confirmação que o caminho por código de pareamento.

### O fluxo `awaiting_confirmation` → reconcile

Se você não passa `getCompanionProof`, a chamada retorna assim que a aprovação foi enviada de forma durável:

```js
const result = await client.linkCompanionWithCode(code); // { status: 'awaiting_confirmation', operationId }
// ...obtain the companion's public binding proof out of band...
const confirmed = await client.reconcilePrimaryLink(proof); // verifies signatures + a fresh server list
// confirmed.status === 'linked'
```

O `reconcilePrimaryLink` verifica de novo a reserva já enviada, as duas assinaturas do SDK e uma lista nova do servidor antes de confirmar; ele nunca repete o pedido de pareamento. O progresso pode ser acompanhado pelos eventos `primary_link_invitation`, `primary_link_progress`, `primary_linked` e `primary_link_error`, e `getPrimaryLinkStatus()` devolve o estado durável não secreto a qualquer momento. O `primary_link_progress` traz uma `phase`: `awaiting_confirmation` quando a aprovação saiu, e `history_uploading`, com os `bytes` do blob, logo antes de começar o upload de um histórico grande demais para ir embutido (o que pode levar minutos).

### Vinculando o WhatsApp Web pela CLI

A CLI faz tudo isso por você e depois entrega ao novo companion o histórico de conversas que este programa guardou para o número. Funciona num número registrado pelo whalibmob, conectado como **primário**. Um número conectado como companion não pode aprovar um (`PRIMARY_LINK_PRIMARY_REQUIRED`); se um número tem os dois tipos de sessão e o `wa connect` escolhe o errado, acrescente `--sms`. Mantenha o shell aberto até as conversas carregarem no Web.

```sh
wa connect 447949738354 --session ~/whalibmob_auth
```

**1. Peça um código no WhatsApp Web.** No Web escolha **Conectar com número de telefone** e digite o mesmo número. O Web mostra um código de 8 caracteres. O shell anuncia o pedido quando ele chega, numa linha própria, e desenha o prompt de novo embaixo; o código vale por cerca de três minutos a partir daí (o `code window` faz a contagem regressiva):

```
  link request   companion c0ffee01   code window 2:50   id a1a1a1a1
wa +447949738354>
```

**2. Digite o código no shell.** Todos estes são o mesmo código. O hífen, as maiúsculas e um espaço entre as duas metades não importam; um código nunca contém as letras I, O ou U, nem o dígito 0:

```
wa +447949738354> /link-code ABCD-EFGH
wa +447949738354> /link-code ABCD EFGH
wa +447949738354> /link-code abcdefgh
```

**3. Escolha um navegador, se for perguntado.** O Web envia cada pedido mais de uma vez, e cada aba aberta do Web acrescenta os seus. O shell junta os pedidos de um navegador numa linha só. Com um único navegador ele segue direto. Com mais de um, não aprova nada e lista todos, o mais novo primeiro (o `/link-invitations` mostra a mesma lista a qualquer momento):

```
more than one browser is asking to link, so nothing was approved. Choose the one this code belongs to.
pairing requests waiting, newest first:
  1  browser deadbe02   1 request   newest id b2b2b2b2b2b2   expires in 2m 53s
  2  browser c0ffee01   1 request   newest id a1a1a1a1a1a1   expires in 2m 48s
  Requests with the same browser label come from one browser (Web sends each more than once).
  The label is a short fingerprint, not proof of who is behind it.
  Choose one by its id (it does not move; 6 or more characters):  /link-code CODE <id>
  or by its number (numbers shift as requests expire):  /link-code CODE <number>
  or close the other Web tabs and wait 3 minutes.
```

Rode o comando de novo com o número ou o id do pedido que pertence à sua página do Web: `/link-code ABCD-EFGH 2`, ou `/link-code ABCD-EFGH a1a1a1`. O rótulo do navegador são os primeiros 8 caracteres hexadecimais de um hash da chave do navegador (`companion` num `PrimaryLinkInvitation`). Ele distingue os pedidos; não autoriza nada.

Para ver a escolha você mesmo, abra o Web em dois navegadores diferentes, ou em dois perfis de navegador, e peça um código em cada um. Duas abas do mesmo perfil não são dois navegadores: elas compartilham a chave do navegador, então os seus pedidos trazem o mesmo rótulo e são juntados numa linha.

**4. Confirme a cobertura, se for perguntado.** Antes de aprovar qualquer coisa, o shell verifica se o vínculo pode ser concluído, e que histórico enviaria. Se esse histórico é sabidamente parcial (veja [O que o Histórico Cobre](#o-que-o-histórico-cobre)), ele imprime o que está e o que não está nele e pergunta uma vez, nomeando o navegador. Enter, ou qualquer coisa que não seja `y` ou `yes`, é não, e nada é aprovado:

```
wa +447949738354> /link-code ABCD-EFGH 2
ready to link (first link)
history to send: 12 chats, 340 messages
  capture period             since 2026-09-14 10:00 - the store was switched on then, so anything earlier was never captured
  retained range             2026-09-14 10:05 to 2026-11-02 15:20; 25 older messages were dropped to stay within the store's limits
  known or possible losses   2 received messages could not be decrypted
This is only what this program captured, not everything the account has ever sent or received.
approve the link with browser c0ffee01 (request a1a1a1a1) and send it this history?  [y/N] y
```

Quando o armazenamento guardou tudo desde o registro e não descartou nada, não há pergunta; ele imprime uma linha, `ready to link (first link): 12 chats, 340 messages to send`, e segue.

**5. Como é o sucesso.**

```
approving with the request a1a1a1a1a1a1...
  link       approval sent, not confirmed with a companion proof
approval sent. The binding to the browser stays unconfirmed unless you confirm it with /link-confirm FILE|JSON (needs the companion's public proof JSON).
sending the stored history to the companion...
history handed to the companion: 12 chats, 340 messages, 20.0 KB (sent inline), first link
capture period: since the store was switched on, after registration, so anything earlier was never captured
25 older messages had been dropped from the store before this
known or possible losses: 1 recorded by the store (messages it saw and could not keep, or a time it was not capturing), so this history is partial
The history is handed over; whether Web has finished showing it cannot be seen from here. If Web stays on "Loading chats", run /link-status.
```

As linhas depois da primeira repetem, para registro, o que a verificação antes da aprovação encontrou no histórico que foi: onde a captura começou, quantas mensagens antigas tinham sido descartadas, e quantas perdas o armazenamento registrou (uma sequência de mensagens que ele não pôde guardar conta como uma). Um histórico guardado inteiro desde o registro diz `capture period: since registration: the store has been on since this number was registered` e nada mais.

Um histórico acima de 64 KiB comprimido é enviado por upload em vez de ir embutido, e a linha então diz `(uploaded as a blob)`. Um pequeno bloco RECENT a 100% sempre vem depois do histórico, enviado como blob seja qual for o tamanho do histórico: o Web só considera a sincronização completa quando um chega, e até lá mostra "Sincronizando mensagens mais antigas" na conversa e, depois de dois minutos, "Sincronização pausada". Antes de o upload começar o shell diz quanto vai subir, `uploading history (2.0 MB)... this can take a few minutes`, e nada mais até terminar. O upload tem um tempo próprio, fora dos 90 segundos que o resto da entrega recebe: um minuto, e mais um segundo para cada 16 KiB de histórico (ou seja, um upload mais lento que cerca de 128 kbit/s), no máximo 20 minutos. O Web deve então mostrar as conversas. O shell não vê a tela do Web, então "entregue" é tudo o que ele pode afirmar. Depois:

```
wa +447949738354> /linked-devices
linked devices  +447949738354
  #0   this phone (primary)
  #12  companion   key index 3   linked 2026-11-02 15:31 by code   binding unconfirmed   history delivered (12 chats, 340 msgs)
```

`#12` é o slot de dispositivo do companion, `key index` o seu lugar na lista de dispositivos da conta, `linked` a hora em que a aprovação passou (no seu horário local) e `by code` ou `by qr` como. `binding unconfirmed` é normal para um vínculo do Web, veja [Limites do Histórico](#limites-do-histórico). `history delivered` dá as conversas e mensagens do histórico que foi entregue. Tudo isso fica no diário de vínculo, então lê-se igual depois de reiniciar. Os números do exemplo são inventados.

O `/link-status` diz em que ponto o vínculo está e o que fazer em seguida:

```
wa +447949738354> /link-status
link       approval sent, not confirmed with a companion proof, started 2026-11-02 15:31
binding    unconfirmed (no companion proof has been reconciled)
bootstrap  sent
companions #12 key index 3
next       if you have the companion's public proof JSON, run /link-confirm FILE|JSON; if the companion never appeared, /link-retire works once the approval is 5 minutes old
```

O `/link-qr PAYLOAD` aceita o texto que um QR do Web codifica (ou o seu link `https://wa.me/settings/linked_devices#...`) no lugar de um código, e os passos depois dele são os mesmos. Todos os comandos estão na [referência da CLI](#comandos-de-companion-aprovando-o-whatsapp-web); um vínculo que falha imprime o que aconteceu, o passo a dar e um código de erro estável para informar.

### O que o Histórico Cobre

O histórico é o **armazenamento de mensagens do primário**: um registro, guardado em disco ao lado da sessão, das mensagens que este programa enviou e recebeu para o número. Não é uma cópia de tudo o que a conta já teve.

- **Desde quando.** Só o que o armazenamento guardou desde que começou. Para um número registrado aqui pela CLI, o armazenamento começa no registro, e o shell diz `since registration`. Para qualquer outro número ele começa na primeira vez que o número é conectado com o armazenamento ligado, e o shell diz `the store was switched on then, so anything earlier was never captured`. A CLI mantém o armazenamento, a menos que você passe `--no-message-store`; a biblioteca não (veja [a API da biblioteca](#api-da-biblioteca-para-o-histórico-de-conversas)). Registrar um número de novo começa um armazenamento novo; o anterior é posto de lado, guardado e nunca entregue (veja [Sessões](#arquivos-que-o-primário-guarda-para-companions-vinculados)).
- **Quanto.** A retenção padrão é de **100 mensagens por conversa e 20 000 no total**. Passado um limite, saem as mais antigas primeiro: dentro de uma conversa, a sua mensagem mais antiga; para as 20 000 no total, da conversa que está quieta há mais tempo. O shell informa quantas foram descartadas.
- **O que ele sabe que perdeu** é informado, não escondido: uma mensagem recebida que não pôde ser decifrada, uma que foi vista e nunca salva (o programa parou no meio), um intervalo durante o qual o armazenamento não estava aberto (uma execução com `--no-message-store`, ou um cliente sem `messageStore` ligado), e um intervalo durante o qual ele não conseguia gravar no disco (`messages were not saved from ... to ... (the store could not write to disk)`).
- **Um armazenamento danificado** não é aberto (`PRIMARY_MESSAGE_STORE_LOG_CORRUPT`, `PRIMARY_MESSAGE_STORE_SNAPSHOT_CORRUPT`), e não há histórico para entregar até ele começar de novo: rode o wa com `--reset-message-store` (a opção da biblioteca `messageStore: { setAsideCorrupt: true }`). Os arquivos danificados são mantidos, renomeados para `<arquivo>.corrupt-<hora>`, e o histórico começa de novo a partir desse momento, como um armazenamento ligado nessa hora.
- **Um armazenamento que outro programa segura** não é aberto (`PRIMARY_MESSAGE_STORE_BUSY`, que nomeia quem o segura: pid, host e desde quando); as mensagens continuam sem ele, e nada é guardado nesse meio-tempo. Feche o outro wa. Quando nenhum está rodando mas a trava continua (ele caiu onde o seu fim não pode ser provado daqui: outra máquina ou contêiner, um pid passado depois para outro processo), inicie o wa com `--unlock-message-store`: ele mostra quem segura a trava e pergunta `[y/N]` antes de quebrá-la. Um programa que na verdade ainda a segurava para de guardar mensagens na sua próxima gravação (`PRIMARY_MESSAGE_STORE_LOST`).
- **Quando ele pergunta.** O `getPrimaryLinkReadiness()` liga `needsConfirmation`, e o shell pergunta `[y/N]`, a menos que o armazenamento tenha guardado tudo desde o registro, sem perda conhecida e sem nada descartado. Um armazenamento ligado depois, uma origem que ele não sabe dizer, qualquer perda ou qualquer mensagem descartada: tudo isso faz perguntar. Na prática, uma conversa com mais de 100 mensagens faz todo vínculo perguntar.
- **Contatos inteiros.** Um contato que o armazenamento viu tanto pelo número de telefone quanto pelo LID vai como uma conversa só, como o celular mostra. As edições são aplicadas à mensagem que editam, uma mensagem apagada para todos é enterrada como descrito abaixo, e uma que você apaga só para você com este programa é descartada.
- **Mídia.** Os arquivos não são guardados. Uma mensagem de mídia vai como a mensagem, com as chaves que traz; se o Web ainda consegue baixar o arquivo depende de os servidores do WhatsApp ainda o terem.

O armazenamento guarda o conteúdo das mensagens em disco, sem criptografia, em arquivos que só você pode ler (modo `0600`) na pasta da sessão. Trate essa pasta como você já trata as chaves dela.

#### Nunca transferido

- **Conteúdo apagado para todos, expirado e de visualização única.** Ele sai do armazenamento no momento em que isso é conhecido e nunca é entregue a um companion. Uma mensagem apagada para todos vai como um marcador de mensagem apagada (o seu id e a sua hora, nada do que dizia). Uma mensagem temporária expirada e uma mensagem de visualização única ficam totalmente de fora. Os bytes de visualização única nunca são gravados nos arquivos do armazenamento. Uma mensagem apagada ou expirada depois de guardada teve os seus bytes gravados uma vez, no log só de acréscimo do armazenamento (`<telefone>.primary-messages.log`) e talvez no seu snapshot; o armazenamento se compacta na volta seguinte do event loop depois de saber da remoção ou da expiração, e depois disso eles somem dos arquivos. Ele fica sabendo de uma expiração quando abre, quando é lido, e verificando uma vez por hora enquanto está aberto. Se essa compactação falhar (disco cheio), os bytes ficam até a próxima que der certo: quando o armazenamento é fechado, ou quando o log cresceu mais ou menos o tamanho do snapshot (pelo menos cerca de 1 MiB ou 5 000 linhas).
- **Reações e votos de enquete.** São ignorados: não são guardados, então não aparecem no novo dispositivo.
- **Posts de status e canais.** Não são guardados.

#### Limites do Histórico

- **Uma mensagem de um tipo que a biblioteca não decodifica** é guardada exatamente como foi recebida e entregue sem mudanças. O Web a lê por conta própria; o que o Web mostra então é obra do Web.
- **Um segundo companion enquanto um ainda está vinculado não é suportado.** O histórico só pode ser entregue ao primeiro e único companion. `/link-code` e `/link-qr` verificam isso primeiro e recusam (`PRIMARY_BOOTSTRAP_EXISTING_COMPANIONS_UNSUPPORTED`) antes de aprovar qualquer coisa; desconecte o primeiro no Web (Menu → Desconectar), espere até que `/linked-devices` não o liste mais, e vincule de novo.
- **O vínculo fica "unconfirmed" a menos que o JSON de prova pública de um companion seja reconciliado** com `/link-confirm ARQUIVO|JSON`. A prova é o vínculo assinado pelo próprio companion entre o seu dispositivo e a sua conta; o JSON traz só as partes públicas, e o `/link-confirm` verifica as duas assinaturas e uma lista de dispositivos nova antes de informar `confirmed`. Não se sabe de nenhum WhatsApp Web padrão que ofereça essa prova, então com um navegador comum espere que o vínculo fique sem confirmação. Isso não é um vínculo que falhou: o `/linked-devices` mostra o companion que a lista de dispositivos do WhatsApp informa. Quer dizer que este programa não ligou, de forma independente, esse dispositivo ao navegador que você aprovou.
- **O que o Web faz com ele não pode ser visto daqui.** "Entregue" é o que o shell afirma, não "o Web terminou de carregar".
- **Um novo vínculo sobre um app state que andou é recusado.** Veja [Vinculando de Novo](#vinculando-de-novo).
- **A opção `delta` é experimental.** Ela põe o que chegou ao armazenamento depois do corte do histórico no bloco RECENT que segue todo histórico. O Web lê um bloco RECENT como mensagens mais antigas de conversas que já tem, então as mais novas nele não aparecem ali; elas chegam ao Web ao vivo, como qualquer mensagem depois que o companion está vinculado. A CLI nunca a usa.

### O que o Telefone Responde Depois

Um Web vinculado continua pedindo coisas ao seu telefone. Enquanto o shell (ou o seu cliente) está conectado, ele responde:

| O Web pede | Ele recebe |
|---|---|
| **Uma chave de configurações** que nunca recebeu | A chave, quando foi este telefone que a criou. |
| **Uma mensagem que não conseguiu abrir** | A mensagem de novo, do armazenamento. Uma apagada, expirada ou de visualização única não é enviada. |
| **Mensagens mais antigas de uma conversa** | As anteriores à mais antiga que ele tem, até 500 por vez, e se ainda restam outras. |
| **Uma cópia de configurações** cuja cópia no servidor não confere | A cópia do próprio telefone, quando toda ela pode ser lida de volta; senão, nada. |

As mensagens vêm do armazenamento de mensagens, então sem ele (`--no-message-store`, ou um cliente sem `messageStore`) nada é respondido sobre elas. Só é atendido um companion **que este próprio telefone vinculou**: o número do dispositivo e a chave de identidade têm de ser os aprovados aqui. Não há nada para chamar.

### Desvinculando pelo Telefone

`/link-remove ID` desvincula um companion e `/link-remove all` todos; `ID` é o número que `/linked-devices` mostra. Está feito quando a lista de dispositivos do próprio WhatsApp não cita mais o companion. Uma aprovação ainda aberta para ele também é limpa, então um novo vínculo não precisa de `/link-retire` nem de espera.

```
wa +447949738354> /link-remove 12
unlinked  #12
```

Na biblioteca: `await client.removeLinkedDevice({ deviceId: 12 })` ou `({ all: true })`, que resolve para `{ removed: [12] }`.

### Vinculando de Novo

O Web pode ser vinculado de novo depois de desconectado, e recebe o histórico de novo. O shell chama isso de re-link, e ele reutiliza a chave de app state que compartilhou da primeira vez.

O caminho curto é `/link-remove ID` aqui e depois `/link-code` com um código novo. Quando ele é desconectado no Web:

1. Desconecte no Web (Menu → Desconectar).
2. Espere até que `/linked-devices` não liste mais o companion (`no companion linked`).
3. Rode `/link-retire`. Uma aprovação que nunca foi confirmada deixa uma retenção para trás, que recusa qualquer nova aprovação (`PRIMARY_LINK_RECONCILIATION_REQUIRED`); o `/link-retire` a limpa. Ele funciona 5 minutos depois da aprovação, e só quando o companion já sumiu da lista de dispositivos; antes disso ele diz `The unfinished approval is less than 5 minutes old`, e enquanto o companion ainda aparece na lista ele recusa. Ele nunca remove um dispositivo. Uma aprovação confirmada não deixa retenção, e este passo não é necessário.
4. Rode `/link-code` de novo, com um código novo do Web. Cada código funciona uma vez.

```
wa +447949738354> /linked-devices
linked devices  +447949738354
  #0   this phone (primary)
  no companion linked
wa +447949738354> /link-retire
retired the unfinished approval (operation 0f0e0d0c); nothing was linked
link       retired; nothing was linked, started 2026-11-02 15:31
binding    unconfirmed (no companion proof has been reconciled)
bootstrap  sent
companions none
```

O shell então diz `re-link` onde dizia `first link`. O histórico é o que o armazenamento tem agora, então inclui o que foi guardado desde o primeiro vínculo.

Um re-link é recusado quando a cópia do WhatsApp do app state que este programa escreveu (`critical_block`) andou além da sua, por exemplo porque o Web vinculado escreveu nele: este programa não busca nem aplica mudanças posteriores do servidor. A verificação de prontidão para antes de aprovar qualquer coisa, com `PRIMARY_BOOTSTRAP_FOREIGN_STATE` (`WhatsApp's app-state could not be verified`, ou `was written by another key`). Desconecte no Web e tente o re-link de novo; se continuar recusado, deixe a pasta da sessão como está e informe o problema.

### Quando Algo Para no Meio

Uma aprovação e a entrega do histórico são dois passos. Se o segundo para, a aprovação continua valendo e o Web fica em "Carregando conversas" até o histórico ser enviado. O `/link-status` diz até onde chegou e o que fazer. Não aprove de novo por causa de uma entrega que parou.

```
/link-bootstrap                          send the history for an approved companion, once
/link-bootstrap --resume                 continue the last attempt after its last accepted step
/link-bootstrap --resume --resend-uncertain
                                         also send once more a step whose reply never came
```

Não existe reenvio às cegas. Um `/link-bootstrap` simples depois de uma tentativa é recusado como já tentado (`PRIMARY_BOOTSTRAP_ALREADY_ATTEMPTED`); o `--resume` continua a tentativa registrada, e é inofensivo quando nenhuma foi registrada. Um passo que foi enviado e não teve resposta em 15 segundos para a tentativa com `PRIMARY_BOOTSTRAP_ACK_UNCERTAIN`, o primeiro código que você vê; um `--resume` simples depois disso para com `PRIMARY_BOOTSTRAP_KEY_SHARE_UNCERTAIN` ou `PRIMARY_BOOTSTRAP_HISTORY_UNCERTAIN`, e só o `--resend-uncertain` envia esse passo de novo, com o mesmo id de mensagem. Uma entrega parada pelo próprio limite de tempo (`PRIMARY_LINK_TIMEOUT`, 90 segundos sem contar o upload do histórico), um cancelamento, uma conexão que caiu, um disco que recusou o diário ou um upload do histórico que falhou ou estourou o tempo (`PRIMARY_BOOTSTRAP_UPLOAD_FAILED`, `PRIMARY_BOOTSTRAP_UPLOAD_TIMEOUT`) mantém todos os passos que concluiu: o shell e o `/link-status` apontam para `--resume`, com `--resend-uncertain` quando a parada veio enquanto um passo estava sem resposta. Um passo que o outro lado **recusou** nunca é enviado de novo; o shell então diz para começar do zero (desconectar no Web, `/linked-devices`, `/link-retire`, `/link-code` com um código novo). Uma conexão que cai no meio da entrega deixa o vínculo incerto, e o `--resume` o continua. O `--resend-uncertain` sozinho conta como um resume, e o shell diz isso.

#### Testando uma entrega interrompida

Para testar um resume à mão, o bootstrap pode ser feito parar numa fase da sua escolha. Defina `WA_DEBUG_BOOTSTRAP_STOP_AFTER` com a fase, e o programa se mata no momento em que essa fase é escrita no diário de vínculo: o mesmo que `kill -9`, sem limpeza, então o que fica no disco é o que uma queda real deixa.

```sh
WA_DEBUG_BOOTSTRAP_STOP_AFTER=history_uploaded wa connect 447949738354
# /link-code ...   the program dies right after the history blob is uploaded and recorded
wa connect 447949738354
# /link-bootstrap --resume   uploads the same pinned bytes again, and sends them
```

As fases, em ordem: `prepared`, `key_share_sending`, `key_share_accepted`, `critical_patch_sending`, `critical_patch_accepted`, `history_prepared`, `history_uploaded` (só para um blob), `history_sending`, `history_accepted`, depois `delta_prepared`, `delta_uploaded`, `delta_sending` e `delta_accepted` (o bloco RECENT que segue todo histórico), e `sent`. Um re-link não tem as fases `critical_patch_*`. Só um destes nomes liga isso; qualquer outro valor, ou a variável sem valor, não faz nada. Uma parada em `key_share_sending`, `history_sending` ou `delta_sending` vem antes de essa mensagem sair, e o resume então para com `..._UNCERTAIN` e pede `--resend-uncertain`; uma parada em `critical_patch_sending` é resolvida no resume lendo de volta a cópia do servidor. O programa reiniciado assume a trava do diário sozinho, como depois de qualquer queda na mesma máquina. É uma ajuda para testes: nunca a deixe definida.

O diário de vínculo (`<telefone>.primary-linking.json`) é protegido por um arquivo de trava ao lado dele, para que dois programas não possam escrevê-lo ao mesmo tempo. Um primário conectado pega a trava na sua primeira atividade de vínculo (qualquer comando de vínculo, inclusive o `/link-status`, ou um pedido de pareamento chegando do Web) e a mantém até desconectar ou a conexão fechar; enquanto isso, outro programa na mesma sessão recebe `PRIMARY_LINK_STORE_BUSY`. Quando um programa morre segurando a trava:

- **Um dono morto na mesma máquina é recuperado automaticamente.** A trava nomeia o processo, a máquina, o boot e o namespace de processos do seu dono; quando tudo isso bate com esta máquina e o processo não existe mais, o próximo programa assume a trava sem perguntar.
- **Qualquer outra coisa é informada como ocupada, com o dono, e deixada como está.** Um dono em outra máquina ou em outro contêiner, uma trava de uma versão mais antiga e um processo que está apenas pausado não podem ser provados mortos daqui:

  ```
  error: Another process (pid 4242 on old-box, since 2026-11-02 15:31) holds the link journal for this number.
    next: Close that program; if it is gone for good (another machine or container, or an old lock), run /link-unlock to break the lock.
    (PRIMARY_LINK_STORE_BUSY)
  ```

- **O `/link-unlock` mostra o dono e só quebra a trava quando você diz sim.** Confira se o dono realmente não existe mais: um dono que na verdade ainda está rodando descobre que a sua trava sumiu na próxima gravação e para ali (`PRIMARY_LINK_STORE_LOST`), com o diário intacto. Enter, ou qualquer coisa que não seja `y` ou `yes`, deixa a trava como está. O que é quebrado é o dono que lhe foi mostrado: se outro programa pegou a trava até você responder, nada é quebrado e esse outro é informado no lugar. Ele recusa enquanto este mesmo programa segura o diário (`PRIMARY_LINK_BUSY`), e uma recuperação ainda em andamento nesta máquina recebe o aviso de esperar um minuto e desbloquear de novo.

  ```
  wa +447949738354> /link-unlock
  the link journal is locked by pid 4242 on old-box, since 2026-11-02 15:31
    Break it only if that program is gone: stopped, or on a machine or in a container that no longer runs it.
    A program that is in fact still running stops at its next write to the journal, which is left intact.
  break the lock held by pid 4242 on old-box?  [y/N] y
  broke the link journal lock held by pid 4242 on old-box
    next: retry the command that reported the journal busy
  ```

### API da Biblioteca para o Histórico de Conversas

A CLI é uma camada fina sobre estas chamadas. O armazenamento fica **desligado por padrão na biblioteca**; a CLI o liga.

```js
const { WhalibmobClient } = require('whalibmob')

// true keeps the defaults (100 messages a chat, 20 000 in all); an object bounds them
const client = new WhalibmobClient({
  sessionDir,
  messageStore: { perChat: 200, maxMessages: 50000 }
})
client.on('primary_message_store_error', ({ code, op }) => console.warn('store:', code, op))
await client.init('447949738354')   // primary sessions only; a companion never opens one

const kept = client.getPrimaryMessageStore()
// null when the store is off, before the first login, after disconnect(), or if it could not be read;
// otherwise { seq, capture: { since, origin, lc }, chats, records, losses, retained: { evicted }, pushNames, counts }
// `records` holds the message bytes, so treat it like the files it is read from.

const verdict = await client.getPrimaryLinkReadiness()
// { ready, mode: 'first' | 'relink' | null, blockers: [{ code, detail }], history, needsConfirmation }
// It approves nothing and sends no message or patch: only two read-only IQs, the device list and a
// critical_block read. On first use it may create the link journal and its lock, as any link call does.
if (!verdict.ready) throw new Error(verdict.blockers.map(b => b.code).join(', '))
if (verdict.needsConfirmation) { /* show verdict.history and ask before going on */ }

const [invitation] = client.getPrimaryLinkInvitations()   // { id, expiresAt, companion }
await client.approveCompanionCode(code, { invitationId: invitation.id })
const sent = await client.bootstrapPrimaryCompanion({ history: 'store' })
// { status: 'sent', mode, operationId, delta, history: { chats, records, bytes, inline, losses, evicted, captureOrigin } }
```

| Chamada | O que faz |
|---|---|
| `messageStore` (opção do cliente) | Desligado a menos que seja `true` ou `{ perChat, maxMessages, setAsideCorrupt }`. Sem ele, `bootstrapPrimaryCompanion({ history: 'store' })` lança `PRIMARY_MESSAGE_STORE_DISABLED` e a verificação de prontidão informa um bloqueio. `setAsideCorrupt: true` é o que o `--reset-message-store` passa: os arquivos danificados do armazenamento são renomeados para `<arquivo>.corrupt-<hora>` e um armazenamento novo começa. |
| `getPrimaryMessageStore()` | O snapshot do armazenamento, ou `null`. Nunca lança erro; uma falha é dita no `primary_message_store_error`. Um armazenamento cuja trava foi quebrada de outro lugar diz `PRIMARY_MESSAGE_STORE_LOST` ali uma vez e é solto; o próximo login o abre de novo, ou diz quem o segura (`PRIMARY_MESSAGE_STORE_BUSY`, com `err.holder`). |
| `PrimaryMessageStore.readHolder({ dir, phone })` | Quem segura a trava do armazenamento de um número, lido sem quebrá-la: `{ v, pid, host, bootId, procStart, token, gen, at, pidNs, legacy }`, ou `null` quando ninguém segura. Vem de `Primary.MessageStore`; `dir` é a pasta da sessão do número. Lança `PRIMARY_MESSAGE_STORE_BUSY` enquanto este processo tem o armazenamento aberto. |
| `PrimaryMessageStore.breakLock({ dir, phone, holder })` | Quebra a trava do armazenamento, como o `--unlock-message-store` faz depois do seu sim, para um dono que não pode ser provado morto. Com `holder` (como `readHolder()` o devolveu), só esse dono: uma trava que nesse meio-tempo nomeia outro é deixada como está, com `PRIMARY_MESSAGE_STORE_BUSY` e `err.holder`. Um único quebrador vence; a trava fica então livre para a próxima abertura. Um dono que ainda está rodando para na sua próxima gravação (`PRIMARY_MESSAGE_STORE_LOST`). Devolve `{ holder }` (`null` quando ninguém segurava); nunca quebra uma trava que este processo segura (`PRIMARY_MESSAGE_STORE_BUSY`). |
| `getPrimaryLinkReadiness({ timeoutMs, signal })` | Se um vínculo pode ser concluído, descoberto antes de qualquer aprovação. Cada bloqueio tem um `code` estável e um `detail`. |
| `bootstrapPrimaryCompanion({ history, upload, resume, resendUncertain, delta, timeoutMs, uploadTimeoutMs })` | O compartilhamento da chave, o patch de app state e o histórico. `history: 'store'` lê o armazenamento deste cliente; uma função que devolve um snapshot envia um histórico seu. O `upload` só é usado acima de 64 KiB comprimido e, por padrão, é o upload de mídia `md-msg-hist`. `resume` e `resendUncertain` são como acima. `delta` é experimental e não foi verificado num Web real. `timeoutMs` (de 1 000 a 90 000, padrão 90 000) é o tempo para tudo menos o upload (`PRIMARY_LINK_TIMEOUT`); o upload corre num relógio próprio, `uploadTimeoutMs` (de 1 000 a 3 600 000), por padrão um minuto mais um segundo para cada 16 KiB, no máximo 20 minutos (`PRIMARY_BOOTSTRAP_UPLOAD_TIMEOUT`). Um erro de um bootstrap que já tinha começado traz `resumable`: se `resume: true` pode continuar de onde parou; `getPrimaryLinkStatus().bootstrap.resumable` diz o mesmo. |
| `getPrimaryLinkLockHolder()` | Quem segura a trava do diário de vínculo, lido sem quebrá-la: `{ holder }`, ou `null` quando ninguém segura. Lança `PRIMARY_LINK_BUSY` enquanto este processo segura o diário. |
| `unlockPrimaryLink({ holder })` | Quebra a trava do diário de vínculo, como o `/link-unlock` faz depois do seu sim. Com `holder` (como `getPrimaryLinkLockHolder()` o devolveu), só esse dono: uma trava que nesse meio-tempo nomeia outro é deixada como está, com `PRIMARY_LINK_STORE_BUSY` e `err.holder`. Devolve `{ holder }` (`null` quando ninguém segurava) e lança `PRIMARY_LINK_BUSY` enquanto este processo segura o diário. |
| `getPrimaryLinkInvitations()` | Cada pedido pendente traz `companion`, a impressão digital curta do navegador (`null` quando o pedido não tem). Um rótulo, nunca uma autorização. |
| `listLinkedDevices()` | Os companions deste número, a partir de uma lista de dispositivos nova pedida ao servidor: `[{ deviceId, keyIndex }]`. O próprio celular (dispositivo 0) fica de fora. |
| `getPrimaryLinkStatus()` | Só leitura: a lista de dispositivos nova mais o progresso não secreto do vínculo: `phase`, `confirmed`, `method` (`'code'` ou `'qr'`), `linkedAt`, `deviceId`, `bootstrapPhase`, `delivered` (o que o histórico entregue continha) e, depois que um bootstrap começou, `bootstrap.resumable`. |
| `retireAbsentPrimaryLink({ timeoutMs, signal })` | O que o `/link-retire` roda. Abandona uma aprovação que nunca virou um dispositivo, pelo menos 5 minutos depois de enviada, e só quando duas listas novas do servidor batem com a lista de antes dela. Nunca remove um dispositivo nem reutiliza o key index que ela tinha reservado. Devolve `{ status: 'abandoned', operationId }`. |
| `removeLinkedDevice({ deviceId } \| { all: true })` | O que o `/link-remove` roda. Desvincula um companion ou todos e resolve para `{ removed }` quando a lista de dispositivos não os cita mais. Recusa o próprio telefone, um id ausente (`PRIMARY_LINK_DEVICE_REQUIRED`) e um que não está vinculado (`PRIMARY_LINK_DEVICE_UNKNOWN`). |

Um armazenamento iniciado pelo `init()` conta como ligado nesse momento (`origin: 'enabled'`). Para que o armazenamento conte como guardado "desde o registro", como a CLI faz, abra-o uma vez na hora do registro, logo depois de `verifyCode()` ter registrado o número e antes do seu primeiro `init()`:

```js
const { sessionDirFor, Primary, verifyCode } = require('whalibmob')
const { PrimaryMessageStore } = Primary.MessageStore

// store: the registration store you passed to requestSmsCode(); sessionDir: the folder
// you will give new WhalibmobClient({ sessionDir }); code: the one the SMS brought
await verifyCode(store, code)
const phone = store.phoneNumber
PrimaryMessageStore.open({ dir: sessionDirFor(sessionDir, phone), phone, origin: 'registration', lc: store.connectionLc || 0 }).close()
```

O pacote também exporta as peças: `Primary.MessageStore` (`PrimaryMessageStore`, `STATUS`), `Primary.HistoryExport` (`buildHistorySync`, `buildNotification`, `recordsAfter`, `exportedCounts`) e `Primary.Readiness` (`evaluateReadiness`, `gatherFacts`), e `Cli.LinkCommands`, a lógica por trás dos comandos de vínculo da CLI sem nenhum terminal, para uma interface sua:

```js
const { Cli } = require('whalibmob')
const result = await Cli.LinkCommands.runLinkCode({
  client, code: 'ABCD-EFGH',
  selector: undefined,                                   // a group number or an id prefix, when more than one browser is asking
  confirm: async (readiness, ask) => askTheUser(ask.question),  // called only when the history is partial; no function is a no
  print: line => console.log(line)
})
// result.status: 'sent' | 'choose' (several browsers, nothing approved) | 'aborted'
```

## O Número sob o Qual o WhatsApp Arquiva sua Conta

O WhatsApp nem sempre guarda uma conta sob o número que você digita. Os celulares brasileiros são o exemplo clássico: eles ganharam um nono dígito, e o WhatsApp mantém as contas mais antigas na forma de oito dígitos. `5596976042705` e `559676042705` são a mesma conta, mas só o segundo é o que o servidor reconhece.

Isso importa porque o número que está na sua sessão é enviado como nome de usuário em toda conexão. Erre a forma e o servidor não terá nenhum registro correspondente, então o login é recusado com `401` — um código que diz "desconectado" e não dá nenhuma pista de que o número era o problema.

O whalibmob resolve isso sozinho, nos dois sentidos:

**Quando você registra**, a forma canônica é lida da resposta do servidor e a sessão é salva sob ela. Números registrados pelo whalibmob não podem terminar nesse estado.

**Quando você conecta** uma sessão antiga que está nesse estado, o primeiro login é recusado, o whalibmob pergunta ao servidor qual forma ele usa, re-arquiva a sessão e conecta. Você vê uma linha:

```
connecting to +5596976042705...
  this account is registered as +559676042705 (not +5596976042705) — session updated
connected as +559676042705
```

A renomeação preserva o registro e as chaves Signal — ela move os arquivos da sessão, não registra nada de novo.

```js
client.on('number_corrected', ({ from, to }) => {
  console.log('session re-filed:', from, '→', to)
})
```

Para ser avisado em vez de corrigido:

```js
const client = new WhalibmobClient({ sessionDir, autoFixNumber: false })
```

Assim o `401` é lançado como está, e o `checkSessionAlive()` te diz como o servidor chama a conta:

```js
const probe = await client.checkSessionAlive()
// { alive: true, status: 'ok', current: '5596976042705',
//   canonical: '559676042705', mismatch: true }

if (probe.mismatch) {
  await client.adoptCanonicalNumber(probe.canonical)
}
```

> [!NOTE]
> A verificação não custa nada quando tudo funciona — ela só roda depois que um login já foi recusado.

## Quando o Registro É Recusado por Falta de Consentimento

Alguns números voltam do `/register` assim:

```json
{ "login": "557176034186", "pending": "app_store_age", "reason": "consent", "status": "fail" }
```

O código não foi recusado e a conta foi encontrada — o WhatsApp está pedindo um sinal de idade que só uma instalação real vinda da loja de apps carrega, e não vai concluir sem ele. Os números brasileiros são onde isso aparece na prática.

A primeira coisa a tentar é o perfil de dispositivo Android. A solicitação de código dele carrega `education_screen_displayed` e `clicked_education_link`, que a do iOS não carrega. Uma sessão mantém o celular com que começou, então tire antes a pasta do número do lugar, depois peça um novo código e confirme-o:

```sh
mv ~/.waSession/5571976034186 ~/5571976034186.old
WA_OS=android wa registration --request-code 5571976034186
wa registration --register 5571976034186 --code 123456
```

Se isso também for recusado, o número precisa passar pelo app real uma vez, em um celular, antes de poder ser registrado aqui.

> [!NOTE]
> O campo `login` naquela resposta vale ser lido. Os celulares brasileiros ganharam um nono dígito que o WhatsApp nunca adotou, então `+5571976034186` é arquivado como `+557176034186`. O whalibmob adota a forma do servidor automaticamente em um registro bem-sucedido e salva a sessão sob ela — a diferença de dígito não é, em si, a falha.

## Por que o Registro Pode Ser Bloqueado — O Cenário de Antiabuso

Se o registro funciona em alguns números e falha em outros com o mesmo código, a falha quase nunca é um bug no whalibmob. São duas defesas **separadas** que o WhatsApp mantém, construídas em épocas diferentes, por razões diferentes. Distinguir uma da outra é praticamente todo o trabalho de diagnosticar um bloqueio, então esta seção explica o que cada uma é, de onde veio e o que de fato faz diferença.

### Dois muros diferentes

**Muro 1 — "você é o app oficial?" (detecção de cliente não-oficial).**
Este é o muro construído contra os **clientes WhatsApp modificados** — GB WhatsApp, FM WhatsApp, YoWhatsApp, WhatsApp Plus e o resto dessa família, mods que reempacotam o APK oficial para adicionar temas, contas duplas e opções de privacidade. O WhatsApp brigou com eles por anos e, por volta de 2024, baniu dezenas de milhões das contas que os usavam em uma única onda. A detecção que saiu dessa briga verifica três coisas em cada conexão: a **assinatura do APK** (é assinado pela WhatsApp Inc. ou pelo autor de um mod?), a **atestação de integridade** (o Play Integrity / App Attest garante que é o app genuíno em um dispositivo real?) e o **comportamento**.

O whalibmob não é um mod — mas, do ponto de vista do servidor, uma requisição do whalibmob com **atestação vazia** dá a mesma resposta a essas perguntas que um mod dá: *"não consigo provar que sou o app oficial."* O WhatsApp não lê o nome do seu projeto; ele lê sinais, e nesse sinal o whalibmob e um mod se parecem. É por isso que as mesmas telas que um mod dispara podem aparecer aqui:

- **`"reason":"blocked"` com um `custom_block_screen`** — *"Por motivos de segurança, não podemos conectar você agora."* A requisição é recusada antes mesmo de o código ser roteado.
- **"Não conseguimos confirmar que você está usando o app oficial do WhatsApp,"** muitas vezes com um link para baixá-lo.
- Em uma sessão **vinculada/companion**, **"Use o WhatsApp Web oficial para continuar"** — a mesma ideia, uma camada acima, voltada para dispositivos vinculados de classe web.

Essas telas tendem a aparecer em números que já foram **sinalizados antes** (banidos anteriormente, ou vistos antes em um cliente não-oficial). Um número limpo geralmente recebe o benefício da dúvida e passa com atestação vazia; um número sinalizado já gastou esse benefício e é obrigado a *provar* que é o app oficial — o que a atestação vazia não consegue.

**Muro 2 — "você está fazendo spam?" (antiabuso / reputação de IP).**
Este muro é **mais antigo que os mods** e não tem relação com eles. O WhatsApp pontua o **endereço IP** de onde a requisição vem, e se ele pertence a um datacenter, a uma faixa de VPN conhecida ou a um endereço já em uma lista de spam, é recusado por mais genuíno que o cliente pareça. É isto que faz **muitos números falharem de uma vez a partir do mesmo servidor**: o fator comum não são os números, é o IP. É também o que uma resposta `no_routes` (com todos os `*_wait` em `3600`) costuma significar — uma recusa de roteamento/limite; espere uma hora e vá mais devagar.

A distinção importa porque as correções são diferentes, e porque **o Muro 2 existiria mesmo que os mods nunca tivessem existido**. Mesmo num mundo sem GB WhatsApp, o WhatsApp ainda impediria a criação em massa de contas — esse é um problema de spam que ele combate desde antes de qualquer mod existir. Não há configuração que transforme um servidor headless em "números ilimitados": esse é exatamente o resultado que o sistema de antiabuso foi feito para impedir.

### Lendo a resposta

| O que o servidor devolve | Qual muro | O que significa |
|---|---|---|
| `"reason":"no_routes"`, todos os `*_wait: 3600` | Antiabuso | Não dá para rotear o código agora; normalmente o IP ou o ritmo. Espere o cooldown, use um IP mais limpo. |
| `"reason":"blocked"` + `custom_block_screen` | Cliente não-oficial / reputação | Recusado por "segurança"; o IP e/ou o número são desconfiados. |
| "não está usando o app oficial" / link de download | Cliente não-oficial | O número está sinalizado e sendo obrigado a provar que é o app genuíno. |
| `"reason":"consent"`, `"pending":"app_store_age"` | Consentimento (separado) | Veja [Quando o Registro É Recusado por Falta de Consentimento](#quando-o-registro-é-recusado-por-falta-de-consentimento). |

### O que ajuda de verdade — e o que não ajuda

Honesto, em ordem de efeito:

- **Um IP limpo é o que mais ajuda.** Um IP residencial ou móvel, que não esteja em uma blocklist, resolve o Muro 2 melhor do que qualquer outra coisa. IPs de datacenter/VPS são a causa isolada mais comum de uma resposta `blocked` em muitos números. Roteie por um bom proxy residencial/móvel (veja [Roteando o Tráfego por um Proxy](#roteando-o-tráfego-por-um-proxy)) e não empurre dezenas de números pelo mesmo endereço.
- **Números limpos e não usados.** Um número que nunca foi sinalizado passa com atestação vazia. Um número que já mostra a tela de "app não-oficial" foi marcado, e normalmente não vale a pena insistir — um número novo e limpo é o melhor uso do tempo.
- **O perfil Android** (`WA_OS=android`) carrega mais dos campos que o servidor quer do que o de iOS, e é a primeira coisa a tentar quando um número é recusado.
- **Atestação real** responde ao Muro 1 diretamente. Os scripts Frida em [`frida/`](https://github.com/Kunboruto20/whalibmob/tree/main/frida) geram um token genuíno de Play Integrity / App Attest **a partir de um aparelho real com o app da Play Store** e o incorporam — esta é a forma honesta de responder "prove que você é o app oficial", porque *é* um dispositivo real provando isso. Exige um Android com root ou um iPhone com jailbreak (veja [Atestação de Dispositivo com Frida](#atestação-de-dispositivo-com-frida-opcional)), então nem sempre é prático; números limpos não precisam dele, e nenhum truque só de software o substitui.

### A conclusão honesta

Isto é um alvo em movimento, não um problema resolvido. O WhatsApp muda essas verificações continuamente — os mods passaram de sobreviver *meses* para sobreviver *horas* sob a mesma pressão — e o whalibmob é mantido em sintonia versão a versão, mas nada aqui é permanente e não existe atalho mágico. O registro no protocolo móvel é uma capacidade real que funciona, de forma mais confiável em **números limpos a partir de IPs limpos**; quanto mais você se afasta disso, mais forte o sistema de antiabuso empurra de volta, por design.

## O Push Token

Todo WhatsApp em um celular real tem um push token. Ele é o endereço que a rede de push usa para acordar o app, e nenhuma instalação existe sem um — então um registro que não envia `push_token` descreve um WhatsApp que não pode ser notificado, ou seja, um dispositivo que não existe.

**Qual token você recebe decorre do perfil.** Qual rede de push uma instalação usa decorre da plataforma dela: o Android tem um token do *Firebase* e mantém um stream aberto com o Google, o iOS tem um token do *APNs* e mantém um aberto com a Apple. Eles não são intercambiáveis, e o servidor de registro vê tanto o token quanto o User-Agent nomeando a plataforma que o enviou — um iPhone apresentando um token do Firebase descreve um dispositivo que ninguém fabrica. Os dois lados estão implementados, e o certo é escolhido a partir do celular com que a sessão se registra, sem você precisar pedir. Um perfil que não é nenhum dos dois não envia `push_token` algum, o que é o correto para um cliente sem linha de push.

O token faz dois trabalhos distintos, e é fácil confundi-los:

1. **Ele faz o registro parecer real — sempre.** No Android toda requisição de registro carrega o token, qualquer que seja o método de entrega que você peça. No iOS só a verificação `/exist` o carrega, e o `requestSmsCode()` não faz uma: pelo Node.js, chame `await checkIfRegistered(store)` antes dele. O servidor vê uma instalação que pode ser alcançada, não um cliente headless. Esta é a razão pela qual o token importa, e vale para `sms`, `voice`, `wa_old` — todos eles.
2. **Ele pode carregar o próprio código — às vezes.** Como você entregou ao WhatsApp uma linha direta, o WhatsApp *pode* também enviar o código de seis dígitos silenciosamente por ela, de modo que o app preencha o código sozinho. É por isso que o código se autocompleta em um celular real antes de você ter lido o SMS. Isso acontece *junto* com o método que você escolheu, não no lugar dele.

O método de entrega e o push não são alternativas. Você continua escolhendo como um humano recebe o código (`sms`, `voice`, `wa_old`); o push, quando vem, é uma segunda cópia silenciosa desse mesmo código enviada direto para o app.

```
request a code ─┬─ method you chose  →  reaches a human   (SMS, a call, the existing WhatsApp)
                └─ push_token line   →  reaches the app    (silent, auto-filled — if WhatsApp sends it)
```

### No Android: Firebase

O registro busca um token real e o envia, em três chamadas HTTPS simples ao Google:

| Passo | Endpoint | Produz |
|---|---|---|
| 1 | `android.clients.google.com/checkin` | um android id e um token de segurança — a identidade do dispositivo junto ao Google |
| 2 | `firebaseinstallations.googleapis.com` | uma instalação Firebase para o projeto do WhatsApp |
| 3 | `android.clients.google.com/c2dm/register3` | o próprio token FCM |

Sem root, sem Frida, sem celular. Isso não tem relação com a atestação do Play Integrity — as duas coisas viajam na mesma requisição, mas vêm de lugares diferentes, e uma funciona sem a outra.

Isso roda uma vez por número. A identidade do Firebase fica em cache na sessão, porque o Google emite um android id uma vez e espera recebê-lo de volta; buscar um novo a cada passo do registro criaria um dispositivo fantasma novo a cada vez.

Desligue com `WA_FCM_PUSH=0`.

### No iOS: APNs

O fluxo da Apple não é o do Google, mas chega ao mesmo lugar:

| Passo | Endpoint | Produz |
|---|---|---|
| 1 | `albert.apple.com` | um certificado de dispositivo que a Apple assina para um par de chaves gerado aqui — a ativação que todo dispositivo Apple roda no primeiro boot |
| 2 | `init-p01st.push.apple.com/bag` | quais hosts do courier discar |
| 3 | `<n>-courier.push.apple.com:443` | o token do dispositivo e, em seguida, `GET_TOKEN` para `net.whatsapp.WhatsApp` — o token por tópico que *é* o `push_token` |

O passo 1 roda uma vez por número e o resultado fica em cache na sessão: o certificado que a Apple emite vale um ano, e a identidade por trás dele é o que faz o mesmo push token voltar na próxima execução. Um token que o WhatsApp já registrou deixa de ser entregável se essa identidade for jogada fora, que é a mesma razão pela qual o android id do Firebase é guardado.

A conexão com o courier é um stream TLS que oferece ALPN `apns-security-v3` — o dispositivo se prova com uma assinatura sobre um nonce novo no primeiro frame, em vez de um certificado de cliente TLS. A Apple aceita a oferta sem ecoá-la de volta, então a ausência do eco é normal e não é tratada como falha. Uma rede que termina o TLS no meio do caminho não consegue carregar o stream; o que a denuncia é o certificado, já que um intermediário precisa apresentar um assinado pela própria CA, e não pela da Apple. A falha nomeia esse emissor, em vez de parecer uma conexão caída.

Desligue com `WA_APNS_PUSH=0`.

**A falha é silenciosa por design, nas duas plataformas.** Uma rede bloqueada, uma recusa do Google ou da Apple, uma resposta malformada — tudo termina com o campo omitido e o registro seguindo exatamente como seguia antes de os push tokens existirem aqui. Um push token ajuda; ele nunca é um pré-requisito.

### Recebendo o Código por Push (sem digitá-lo)

Esta é a ponta receptora do trabalho 2 acima. Quando o WhatsApp envia o código como um push silencioso, algo precisa estar escutando na linha de push para capturá-lo — a mesma conexão de longa duração que todo celular mantém aberta com a sua rede de push. O `receivePushCode(store, device)` abre a que corresponde ao perfil:

| Perfil | Conexão | Onde está o código |
|---|---|---|
| `WA_OS=android` | `mtalk.google.com:5228`, o protocolo MCS, autenticado com a identidade do Firebase | uma entrada de `appData` com a chave `registration_code` |
| `WA_OS=ios` | `<n>-courier.push.apple.com:443`, o courier do APNs, autenticado com o certificado de ativação | o campo `regcode` do payload JSON da notificação |

De um jeito ou de outro, a chamada resolve com o código no momento em que um push que o carrega chega. Um perfil que não é nenhum dos dois resolve `null` imediatamente, em vez de manter um listener aberto em uma linha que nenhum push alcança, e o `/reg push` avisa e para em vez de esperar o timeout. Verifique com `supportsPush(store.device)` se quiser ramificar seu código com base nisso.

A ordem importa. Abra o listener **primeiro**, para que a linha esteja ativa antes de o código ser solicitado; depois solicite o código por qualquer método; depois aguarde por ele.

```js
const { receivePushCode, checkIfRegistered, requestSmsCode, verifyCode } = require('whalibmob')

// 1. open the listener first, so the push has somewhere to land
let codePromise
await new Promise(ready => {
  codePromise = receivePushCode(store, store.device, { timeoutMs: 180000, onReady: ready })
  codePromise.then(ready)   // the listener gave up: carry on without it
})

// 2. on an iPhone profile, the number check is what hands the push token over
if (store.device.os === 'ios') await checkIfRegistered(store)

// 3. request the code — any method. The push, if it comes, is a copy of it.
await requestSmsCode(store, 'sms')          // or 'voice', 'wa_old', …

// 4. if the push arrives, the code is here with nothing typed
const code = await codePromise
if (code) await verifyCode(store, code)   // then set store.registered = true and saveStore()
else      { /* no push — read the code from SMS / the existing WhatsApp, then verifyCode */ }
```

Pela CLI a sequência inteira é um comando:

```
/reg push <phone> [sms|voice]
```

Ele abre o listener, espera até estar autenticado, solicita o código e confirma automaticamente se o push chegar — caindo para `/reg confirm <phone> <code>` quando não chega.

Qualquer uma das duas conexões carrega um heartbeat e confirma o que já leu, então uma reconexão não relê um código já entregue, do jeito que o cliente nativo faz. Ela resolve `null` em timeout, login recusado ou qualquer falha — momento em que você simplesmente lê o código do jeito comum e o verifica. Como o token, ela também passa pelo proxy SOCKS configurado.

> [!IMPORTANT]
> Receber o push não é a mesma coisa que fazer o WhatsApp enviá-lo. Se o WhatsApp envia ou não o código por push em uma dada requisição é decisão do servidor, e em um cliente que envia atestação vazia ele frequentemente manda o código apenas pelo método que você pediu (SMS, `wa_old`, uma chamada) e nenhum push silencioso. Este listener captura o push corretamente **quando um é enviado**; ele não pode forçar esse canal, e nunca substitui o método escolhido — ele roda ao lado dele. Com uma atestação válida do Play Integrity na requisição (`WA_FRIDA_HOST`), é mais provável que o servidor inclua o push silencioso.

## Roteando o Tráfego por um Proxy

Duas razões para querer isso. O registro é a parte do protocolo com maior chance de ser recusada a partir de um IP de datacenter, então uma saída residencial ajuda com bloqueios de segurança e status de número indetermináveis. E em uma rede que não alcança o WhatsApp de jeito nenhum, nada funciona sem proxy.

Instale a dependência opcional e defina uma variável de ambiente:

```sh
npm install socks
```

```sh
# Tor
export TOR_PROXY=socks5://127.0.0.1:9050

# a residential proxy that needs credentials
export SOCKS_PROXY=socks5://user:pass@proxy.example.com:1080
```

Um `host:port` puro é presumido como SOCKS5, então `TOR_PROXY=127.0.0.1:9050` também funciona. `socks5`, `socks5h`, `socks4` e `socks4a` são todos aceitos, e o `TOR_PROXY` vence se as duas variáveis estiverem definidas.

Se a senha contiver `@` ou `:`, faça o percent-encoding — `p@ss:word` vira `p%40ss%3Aword`. O whalibmob decodifica antes de entregar ao proxy.

```js
// or from code, before you call any registration function
process.env.SOCKS_PROXY = 'socks5://user:pass@proxy.example.com:1080'

await requestSmsCode(store, 'sms')
```

### O que Passa por Ele

Tudo o que a biblioteca envia para fora:

| Conexão | Destino |
|---|---|
| Socket de mensagens, mobile | TCP puro para o WhatsApp |
| Socket de mensagens, web | `wss://web.whatsapp.com/ws/chat` |
| Registro | `v.whatsapp.net` |
| Versão anunciada, iOS | consulta na App Store |
| Versão anunciada, Android | listagem da Play Store |
| Versão anunciada, web | `web.whatsapp.com/sw.js` |
| Material do APK para registro | download da Play Store |
| Upload e download de mídia | hosts de mídia do WhatsApp |
| Push token e listener de push | Google (Android) ou Apple (iOS) |

Os módulos `http`/`https` do Node ignoram completamente as variáveis de ambiente de proxy — um proxy tem que ser entregue como agent, em cada ponto de chamada. Só o POST do registro fazia isso, o que produzia uma falha confusa: `curl -x socks5://…` chegava ao WhatsApp enquanto a biblioteca dava timeout na mesma máquina, caindo para uma versão fixada com apenas uma linha de debug para mostrar:

```
[DBG] WEB_VERSION 2.3000.1035194821 (pinned fallback: sw.js fetch timed out)
```

Agora todos eles passam pelo proxy.

Se o `socks` não estiver instalado, ou um proxy estiver inacessível, você recebe uma mensagem dizendo isso em vez de uma falha silenciosa. Com uma URL de proxy que não pode ser interpretada, o registro e o socket de mensagens mobile falham com um erro, enquanto as outras conexões (as consultas de versão, a mídia, o socket web) saem direto, sem o proxy. No caso raro de o pacote estar em um lugar onde o `require()` não o encontra, o `WA_SOCKS_LIB` recebe um caminho absoluto até ele.

## Salvando e Restaurando Sessões

As sessões são persistidas em disco dentro do `sessionDir` que você fornece — a
pasta de autenticação. Passe qualquer caminho que quiser; nada é fixo no código.

```js
const client = new WhalibmobClient({
  sessionDir: path.join(require('os').homedir(), 'whalibmob_auth')
})

// no need to register again — just connect
await client.init('919634847671')
```

**Cada número ganha uma pasta própria lá dentro**, contendo todo arquivo que
aquele número possui:

```
whalibmob_auth/
├── android-apk-material.json            ← shared by every Android registration
├── android-apk-material-business.json
├── 919634847671/
│   ├── 919634847671.json                ← the store: keys, device, version
│   ├── 919634847671.signal.json         ← Signal sessions, signed pre-key, identities
│   ├── 919634847671.pre-key-1.json      ← one-time pre-keys, one file each
│   ├── 919634847671.pre-key-2.json
│   ├── …                                  812 of them
│   ├── 919634847671.pre-key-812.json
│   ├── 919634847671.sk.json             ← sender keys
│   ├── 919634847671.tctoken.json
│   ├── 919634847671.msgsecret.json      ← message secrets, for poll votes, edits and the like
│   ├── 919634847671.device-cache.json
│   ├── 919634847671.lid-mapping.json
│   ├── 919634847671.lid-reverse-mapping.json
│   ├── 919634847671.appState.json
│   ├── 919634847671.appStateKeys.json
│   ├── 919634847671.abProps.json         ← as configurações do servidor para a conta (só num telefone)
│   ├── 919634847671.history.json
│   ├── 919634847671.messages.json
│   ├── 919634847671.primary-messages.log        ← what the primary kept, to hand a companion
│   ├── 919634847671.primary-messages.json
│   ├── 919634847671.primary-messages.write-failed ← only while a disk failure is not yet recorded
│   ├── 919634847671.primary-history-outbox.json ← only while a handover is under way
│   └── 919634847671.primary-linking.json        ← the link journal
└── 5568936182750/
    └── …
```

Um vínculo companion para o mesmo número fica ao lado como `<phone>.web.json` e
companhia, na mesma pasta.

Uma conta passa a ser um diretório: copie-o para mover um número para outra máquina,
apague-o para se livrar de um, arquive-o para guardar. Nada precisa ser garimpado
de uma pilha por prefixo.

Os cinco arquivos `primary-*` só existem num número que age como dispositivo primário
e guarda mensagens ou vincula um companion; veja
[Arquivos que o Primário Guarda para Companions Vinculados](#arquivos-que-o-primário-guarda-para-companions-vinculados).

> [!NOTE]
> **As sessões escritas por versões anteriores continuam funcionando onde estão.** O
> layout é decidido por número: um número cujos arquivos estão soltos no diretório
> base é deixado exatamente como está, e só números novos ganham uma pasta. Nada
> é movido a menos que você peça — o `wa migrate-sessions` faz isso, para um número ou para
> todos eles, e rodá-lo de novo é seguro.

### Arquivos que o Primário Guarda para Companions Vinculados

Um número registrado aqui é o dispositivo primário da conta. Quando ele guarda um registro das suas mensagens e aprova um companion como o WhatsApp Web ([como](#vinculando-o-whatsapp-web-pela-cli)), aparecem mais arquivos ao lado dos outros: os dois do armazenamento de mensagens e o diário de vínculo, de forma permanente; o marcador de falha de gravação do armazenamento, enquanto o disco o recusa; a caixa de saída do histórico, enquanto uma entrega está em andamento; e um arquivo de trava ao lado do armazenamento e outro ao lado do diário, enquanto um programa os tem abertos. Todos são criados legíveis só por você (modo `0600`).

| Arquivo | Chave no backend | O que guarda |
|---|---|---|
| `<telefone>.primary-messages.log` | `primary-messages-log` | O diário do armazenamento de mensagens, um evento JSON por linha, acrescentado conforme as mensagens são enviadas e recebidas. Os bytes das mensagens estão nele, em base64, sem criptografia. |
| `<telefone>.primary-messages.json` | `primary-messages` | O mesmo armazenamento, compactado: as conversas, as mensagens guardadas (as 100 mais novas por conversa e 20 000 no total, por padrão), o que ele sabe que perdeu, e onde a captura começou (`origin`: `registration` ou `enabled`). O diário é incorporado a ele (uma compactação) quando cresceu mais ou menos o quanto este snapshot guarda, e nunca menos que cerca de 1 MiB ou 5 000 linhas, para que um armazenamento grande não seja reescrito a cada megabyte; também quando o armazenamento é fechado ao desconectar, e na volta seguinte do event loop depois que uma mensagem é apagada para todos ou expira, para que os seus bytes saiam dos arquivos na hora. A expiração é verificada quando o armazenamento abre, quando é lido, e uma vez por hora enquanto está aberto. |
| `<telefone>.primary-messages.write-failed` | `primary-messages-write-failed` | Vazio. Existe só enquanto o disco está recusando as gravações do armazenamento e esse intervalo ainda não foi anotado; a sua data de modificação é quando as recusas começaram. A próxima gravação que dá certo (ou, depois de uma queda, a próxima abertura) registra o intervalo como uma perda, `messages were not saved from ... to ...`, e apaga o arquivo. Ele pertence ao armazenamento e se move com ele. Uma cópia entre backends mantém o arquivo, mas não a sua data. |
| `<telefone>.primary-history-outbox.json` | `primary-history-outbox` | O histórico esperando para sair para um companion, fixado antes de ser enviado para que um resume envie exatamente esses bytes. Texto puro e, para um blob, a chave que o abre. Só enquanto uma entrega está em andamento: é apagado quando a entrega termina, ou quando nunca mais poderá ser enviada. |
| `<telefone>.primary-linking.json` | `primary-linking` | O diário de vínculo: aprovações começadas e não terminadas, os pedidos de pareamento aguardando, o estado do vínculo com os key indexes dos companions, e até onde o bootstrap chegou. Ligado ao número e à sua chave de identidade por um digest, e recusado para qualquer outro número. |
| `<telefone>.primary-messages.lock` | nenhuma | Quem tem o armazenamento de mensagens aberto agora (pid, host, boot, hora de início), para que um segundo programa na mesma sessão o tenha recusado (`PRIMARY_MESSAGE_STORE_BUSY`, que nomeia o dono). Pertence a um processo em execução, não ao número, e nunca se move: existe desde o login que abre o armazenamento até ele ser fechado, e uma deixada por um processo que morreu nesta máquina é assumida pelo próximo. Uma cujo dono não pode ser provado morto (outra máquina ou contêiner, um pid passado depois para outro processo, uma trava cujo autor morreu antes de preenchê-la) fica até você quebrá-la: inicie o wa com `--unlock-message-store`, que mostra o dono e pergunta antes. Um programa que na verdade ainda a segurava para de guardar mensagens na sua próxima gravação (`PRIMARY_MESSAGE_STORE_LOST`). |
| `<telefone>.primary-linking.json.lock` | nenhuma | Quem segura o diário agora (pid, host, boot, hora de início). Um primário conectado a pega na sua primeira atividade de vínculo (qualquer comando de vínculo, inclusive o `/link-status`, ou um pedido de pareamento chegando do Web) e a mantém até desconectar ou a conexão fechar. Pertence a um processo em execução, não ao número, e é o arquivo que o `/link-unlock` quebra. |

As chaves de backend servem para o `copySession` e os backends abaixo. O próprio cliente continua gravando arquivos. Uma sessão de companion (`.web.`) nunca grava estes arquivos, mas uma cópia `<telefone>.web.primary-*` também é listada, para que uma mudança não deixe nenhuma para trás.

O que os arquivos fazem quando uma sessão é movida ou rearquivada:

- **`wa migrate-sessions` (e `migrateSession()`)** move o armazenamento (inclusive o seu marcador de falha de gravação, com a data), a caixa de saída e o diário junto com todo o resto. Os dois arquivos `.lock` nunca se movem, nem ali nem em lugar nenhum: cada um pertence a um processo.
- **Rearquivar sob o número que o WhatsApp usa** ([veja](#o-número-sob-o-qual-o-whatsapp-arquiva-sua-conta); `adoptCanonicalNumber()`) renomeia o armazenamento de mensagens, o seu marcador de falha de gravação e a caixa de saída com o número, para que o histórico acompanhe a conta. O **diário de vínculo não é renomeado**: ele está ligado ao número para o qual foi escrito, e uma cópia renomeada seria recusada. Ele fica com o nome antigo, com a sua trava, e o novo número começa um diário próprio, então uma aprovação deixada pela metade sob o nome antigo não é vista sob o novo. A trava do armazenamento também não é renomeada.
- **Registrar o número de novo na CLI** começa um armazenamento de mensagens novo. O anterior é posto de lado, como `<telefone>.primary-messages.log.before-<hora>` e `<telefone>.primary-messages.json.before-<hora>` (e o seu marcador de falha de gravação, se deixou um); ele é guardado e nunca entregue a um companion. Com `--no-message-store` o armazenamento anterior também é posto de lado, e nenhum novo começa. A mudança acontece sob a trava do armazenamento: se outro wa tem o armazenamento aberto nessa hora, nada é movido, e o aviso nomeia quem o segura.
- **`--no-message-store`** não grava nenhum arquivo do armazenamento. Uma execução posterior com o armazenamento ligado registra que houve um intervalo em que ele não estava aberto, como uma perda.
- **`--reset-message-store`** começa de novo um armazenamento cujos arquivos estão danificados. Os arquivos danificados ficam na pasta, renomeados para `<telefone>.primary-messages.log.corrupt-<hora>` e `<telefone>.primary-messages.json.corrupt-<hora>` (e o marcador, se houver); eles são guardados, nunca lidos e nunca entregues a um companion, e o armazenamento novo conta como ligado nesse momento.
- **`--unlock-message-store`** quebra uma trava do armazenamento cujo dono não pode ser provado morto. Antes de abrir o armazenamento do número que está sendo conectado ou registrado, ele mostra quem segura a trava (pid, host, desde quando) e pergunta `[y/N]`; Enter é não. O `wa listen` não pode perguntar, então nomeia o dono e recusa. Quebre-a só quando nenhum outro wa estiver usando o número.

Estes arquivos guardam o conteúdo das mensagens em texto claro. Faça backup, mova e apague-os do mesmo jeito que você faz com as chaves ao lado deles.

### Mantendo a Versão Anunciada Atualizada

Toda conexão anuncia a build do WhatsApp que ela alega ser. O servidor confere
isso, e quando ele deixa de reconhecer o número, recusa o handshake com
`405` — uma falha que não diz nada sobre a versão e não tem nada a ver com
a conta.

Uma sessão registra a versão com a qual foi registrada. Deixada por conta própria, ela anuncia esse
mesmo número para sempre, então um número registrado na primavera ainda está alegando ser uma build
de primavera no outono, e um dia a conexão simplesmente para de funcionar.

**As sessões se atualizam sozinhas, nas duas plataformas.** Antes de cada handshake o
cliente pergunta à loja da plataforma qual é a build atual e a grava em
`<phone>.json`. O iOS lê a listagem da App Store, o Android a da Play Store.
Nada para rodar, nada para lembrar:

```js
client.on('version_update', ({ from, to, source }) => {
  console.log('announcing', to, 'instead of', from, '—', source)
})

await client.init('919634847671')
```

**As reconexões também estão cobertas.** A verificação roda a partir do passo de conexão do socket
em vez de a partir do `init()`, então o próprio laço de reconexão da biblioteca também passa por ela.
Um bot que fica de pé por semanas não sai anunciando eternamente o que a
listagem dizia na manhã em que ele começou. O handshake lê a versão da
loja no momento em que roda, então uma versão gravada aqui é a que sai.

Quatro regras impedem que isso seja o que quebra uma sessão funcional:

- **Ela nunca anda para trás.** As duas consultas respondem com um fallback fixado em vez de
  falhar quando não conseguem alcançar a rede, e esse fallback pode facilmente
  ser mais antigo do que o que a sessão tem. Levar uma sessão para uma versão mais antiga é
  o único resultado que torna um `405` *mais* provável.
- **`WA_VERSION` ainda vence.** Uma versão fixada na saída de um `405` é uma
  decisão, e nunca é substituída silenciosamente.
- **Uma consulta que falha nunca quebra a conexão.** Ela responde com o fallback
  fixado, que só é gravado quando é mais novo do que o que a sessão tem; caso
  contrário a sessão mantém a versão que tem.
- **A rede não é consultada duas vezes pela mesma resposta.** Cada consulta é
  memoizada por seis horas, então uma conexão que oscila a cada poucos segundos chega
  à loja uma vez em vez de uma vez por tentativa — e uma sessão de pé por um mês
  ainda pega um lançamento no dia em que ele sai.

Defina `{ refreshVersion: false }` no cliente para desligar isso.

> [!NOTE]
> **O registro continua lendo o APK.** Um número sendo registrado anuncia o
> `versionName` do APK de onde veio o seu material de token, porque o token de
> registro Android é assinado sobre aquela build. Só a versão *anunciada* em
> uma sessão já registrada segue a listagem da Play Store — nenhum token
> viaja no handshake, então não há nada ali para ficar fora de sincronia.
> Quando uma conexão encontra a loja à frente do material em
> cache, o cliente emite `apk_material_stale`, que é a deixa para rodar `wa apk-material --download`
> antes de registrar o próximo número.

A ferramenta manual continua funcionando nas duas plataformas:

```bash
wa refresh-version 919634847671                    # current build for the platform
wa refresh-version 919634847671 --version 2.25.1.2 # or one you name
```

As sessões companion nunca tiveram esse problema: o `connectWeb()` já lê a
revisão web ao vivo a cada vez que é chamado (a resposta fica em cache por uma
hora); as reconexões automáticas reutilizam a que ele leu.

### Pré-chaves de Uso Único

Uma pre-key é uma chave Diffie-Hellman de uso único que a conta deixa com o servidor para que
alguém que queira mandar mensagem consiga abrir uma sessão Signal sem que a conta esteja
online. Cada uma é entregue uma vez e depois some. Se acabarem, ninguém consegue iniciar
uma conversa com o número de jeito nenhum — as mensagens não ficam atrasadas, elas
nunca são enviadas, e nada em lugar nenhum reporta isso.

O whalibmob mantém um pool de **812**, geradas na primeira vez que uma sessão se conecta e
gravadas uma chave por arquivo, na pasta de autenticação que você informou:

```
~/.waSession/919634847671/
├── 919634847671.pre-key-1.json
├── 919634847671.pre-key-2.json
└── … 919634847671.pre-key-812.json
```

Um vínculo companion para o mesmo número mantém o próprio pool ao lado, como
`919634847671.web.pre-key-<id>.json`. Os dois nunca são compartilhados: são
dispositivos separados com chaves de identidade separadas, e uma chave oferecida sob a
identidade errada não pode ser respondida.

O arquivo tem o mesmo formato que o cliente de referência grava — a chave pública bruta
de 32 bytes e a chave privada, ambas em BufferJSON:

```json
{"private":{"type":"Buffer","data":"…"},"public":{"type":"Buffer","data":"…"}}
```

**Mantendo o servidor abastecido.** Três coisas disparam isso, e todas perguntam ao
servidor o que ele realmente tem, em vez de adivinhar pelo pool local —
os dois se afastam, porque o servidor gasta uma chave a cada bundle que
entrega e nada disso chega até este lado.

| Quando | O que faz |
|---|---|
| no login | pergunta a contagem ao servidor; **0** ali significa que as 812 completas sobem, qualquer valor baixo significa uma reposição de 5 |
| quando o servidor avisa que está acabando | mesma verificação, mesmo lote |
| a cada 30 minutos | mesma verificação — para a sessão que fica de pé tempo suficiente para ser drenada sem aviso |

Um lote são os próximos ids que ainda não foram enviados ao servidor, nunca o pool inteiro
de novo, e só conta como enviado depois que o servidor confirmou — um upload
recusado é tentado quatro vezes ao todo, com backoff, e depois deixado para a próxima verificação, com
as mesmas chaves ainda na fila. Os ids nunca são reutilizados, mesmo depois de a chave sob um
deles ter sido gasta.

Depois do upload no login, a conta também pede o **digest do key bundle** do servidor
e compara a chave de identidade e a pre-key assinada que estão sendo servidas
com as que esta sessão tem. Uma divergência ali é a falha que antes
exigia registrar o número de novo para resolver.

Uma sessão de telefone também entrega ao servidor uma nova **pré-chave assinada**
a cada 27 dias, e guarda as antigas, porque mensagens feitas com elas
ainda podem estar a caminho. `await client.rotateSignedPreKey()` faz isso à mão,
também num dispositivo vinculado. A chave com que as configurações são seladas é
renovada do mesmo jeito: quando tem um mês, ou quando um dispositivo vinculado
que a recebeu não está mais lá, a próxima mudança de configuração é selada com
uma nova, que todo dispositivo vinculado recebe antes.

Nada disso precisa ser chamado: `init()` e `connectWeb()` fazem tudo, de forma idêntica.

> [!NOTE]
> **As sessões escritas antes da 5.14.19 mantêm todas as chaves que tinham.** As pre-keys
> ficavam dentro de `<phone>.signal.json`; na primeira inicialização elas são movidas para
> arquivos próprios e a cópia agregada é descartada. As chaves em si não
> mudam, então os bundles que o servidor já entregou continuam respondíveis.

### De Onde Vem a Pasta

| ordem | origem |
|---|---|
| 1 | `sessionDir` passado ao `WhalibmobClient` (biblioteca), ou `--session <dir>` (CLI) |
| 2 | `WA_SESSION_DIR` no ambiente |
| 3 | só na CLI: a resposta lembrada em `~/.whalibmob.json`, que ela pergunta uma vez na primeira execução. A biblioteca não lê esse arquivo, então passe a mesma pasta como `sessionDir` |
| 4 | `~/.waSession` |

A CLI só pergunta quando nenhuma das opções acima decidiu e a pasta padrão
está vazia, então uma instalação existente nunca é solicitada a renomear nada, e uma
execução não interativa — um script, um cron — nunca trava na pergunta.

```
  where should sessions be kept? each number gets its own folder inside.
  a bare name goes under your home directory; enter for /home/you/.waSession
  authentication folder:  whalibmob_auth
  sessions will be kept in /home/you/whalibmob_auth
```

Um nome simples é criado dentro do seu diretório home; um caminho absoluto ou um que
começa com `~` é usado como foi dado.

### Descobrindo os Caminhos por Conta Própria

`lib/SessionPaths` é o mesmo resolvedor que a biblioteca e a CLI usam, então quem
quiser ler ou mover os arquivos de uma sessão não precisa adivinhar o
layout:

```js
// exported from the package itself, or from lib/SessionPaths directly
const {
  defaultBaseDir, sessionDirFor, storeFileFor, webStoreFileFor,
  listSessions, migrateSession, SessionPaths
} = require('whalibmob')

const { isLegacyLayout, SESSION_SUFFIXES } = SessionPaths

const path = require('path')
const base = path.join(require('os').homedir(), 'whalibmob_auth')

sessionDirFor(base, '919634847671')                  // …/whalibmob_auth/919634847671
sessionDirFor(base, '919634847671', { create: true }) // and makes it
storeFileFor(base, '919634847671')                   // …/919634847671/919634847671.json
webStoreFileFor(base, '919634847671')                // …/919634847671/919634847671.web.json

listSessions(base)
// [ { phone, dir, storeFile, webStoreFile, legacy, hasMobile, hasWeb }, … ]
//   covers both layouts, so it is what to iterate over

migrateSession(base, '919634847671')
// { phone, from, to, moved: [...], skipped: [...] }   moves one number into its folder
```

`SESSION_SUFFIXES` é todo arquivo nomeado por número que a biblioteca grava. As pré-chaves
de uso único não estão nela: `SessionPaths.preKeyFilesFor(dir, phone)` lista essas. Use as
duas ao copiar ou apagar se você estiver movendo uma conta manualmente.

### Onde uma Sessão Fica Guardada

Tudo acima descreve arquivos, porque arquivos são o que o whalibmob grava e o
que ele vai continuar gravando a menos que você diga o contrário. **Nada nesta
seção é algo que você precise fazer.** Deixe como está e as sessões continuam
exatamente onde sempre estiveram, nos arquivos JSON nomeados acima.

O que é novo é que o lugar agora é uma escolha. Um **backend** são quatro
operações síncronas sobre um espaço plano de chaves:

```js
read(key)          // o texto guardado, ou null quando a chave nunca foi gravada
write(key, value)  // põe lá, substituindo o que estava
remove(key)        // tira; uma chave que não está lá não é erro
list(prefix)       // toda chave presente que começa com prefix
```

As chaves são nomes lógicos e não nomes de arquivo — `auth`, `signal`,
`sender-key`, `tc-token`, `message-secrets`, `device-cache`, `lid-mapping`,
`lid-reverse-mapping`, `history`, `messages`, `app-state`, `app-state-keys`, `ab-props`,
as do primário `primary-messages-log`, `primary-messages`,
`primary-messages-write-failed`, `primary-history-outbox` e `primary-linking`,
e `` `pre-key/${id}` `` para cada
uma das 812 pré-chaves de uso único. Os arquivos de trava não têm chave:
pertencem a um processo em execução, não à sessão.

Três implementações vêm no pacote:

| Backend | Onde o estado vai | Precisa de |
|---|---|---|
| `FileBackend` | arquivos JSON — o que a biblioteca sempre gravou | nada; é o padrão |
| `SqliteBackend` | um único arquivo de banco | Node 22.5+, ou `better-sqlite3` |
| `MemoryBackend` | lugar nenhum; some quando o processo termina | nada |

```js
const { FileBackend } = require('whalibmob')

const backend = new FileBackend({
  dir:   '/home/voce/.waSession/919634847671',
  phone: '919634847671'
})

backend.write('auth', JSON.stringify(creds))
backend.read('auth')          // o texto, ou null
backend.list()                // ['auth', 'pre-key/1', 'signal', …]
backend.list('pre-key/')      // só as pré-chaves
backend.remove('pre-key/42')
backend.fileFor('signal')     // …/919634847671.signal.json
```

`FileBackend` grava os mesmos nomes nos mesmos lugares que toda versão
anterior, então uma sessão gravada pelo whalibmob 5.30 abre por ele sem ser
tocada, e uma gravada por ele abre no 5.30. A única mudança é que as gravações
agora vão para um arquivo temporário e são renomeadas no lugar, de modo que um
processo que morre no meio da gravação deixa o estado anterior intacto em vez
de meio arquivo.

> [!IMPORTANT]
> **Um número tem duas metades, e elas são sessões separadas.** A registrada
> pela Mobile API e a companion vinculada pela Web API nunca compartilham
> estado — em particular têm espaços de id de pré-chave separados, e misturá-los
> entrega duas chaves diferentes sob um mesmo id e quebra a descriptografia.
> Um backend cobre **uma** metade, escolhida por `web`:
>
> ```js
> const mobile = new FileBackend({ dir, phone, web: false })  // padrão
> const web    = new FileBackend({ dir, phone, web: true })
> ```
>
> Ambos aceitam as mesmas chaves e mantêm valores inteiramente separados.

> [!NOTE]
> **O cliente ainda não aceita um backend.** `new WhalibmobClient({ … })` recebe
> `sessionDir` e grava arquivos, como sempre fez; os módulos que guardam o
> estado da sessão ainda fazem sua própria E/S de arquivo. Os backends são
> utilizáveis por conta própria — para ler, inspecionar, copiar ou mover uma
> sessão — e ligá-los ao cliente é o próximo passo. Nada aqui muda como uma
> sessão é criada ou conectada hoje.

### Um Banco em Vez de 846 Arquivos

O estado de um número são 34 arquivos nomeados (17 para cada metade do número,
entre eles o armazenamento de mensagens, o seu marcador de falha de gravação, a
caixa de saída do histórico e o diário de vínculo do primário) mais um arquivo
para cada uma das suas 812
pré-chaves de uso único, e os dois arquivos de trava enquanto um programa os
segura. Num notebook ninguém percebe. Num celular sob Termux, num contêiner com
orçamento pequeno de inodes, ou com cinquenta números numa pasta, são mais de
40 000 arquivos cujo diretório precisa ser lido toda vez que o pool de
pré-chaves é contado.

`SqliteBackend` é o mesmo estado como um punhado de linhas:

```js
const { SqliteBackend } = require('whalibmob')

const db = new SqliteBackend({
  path:  '/home/voce/.waSession/sessions.sqlite',
  phone: '919634847671'
})

db.write('auth', JSON.stringify(creds))
db.read('auth')
db.list('pre-key/')
db.driver          // 'node:sqlite' ou 'better-sqlite3'
db.close()         // solta o arquivo
```

**O que ele precisa.** O Node traz um SQLite próprio a partir da **22.5.0**
como `node:sqlite`, e é ele que é usado quando está disponível — nada para
instalar, nada para o node-gyp falhar, e o Termux continua sendo um lugar onde
o whalibmob roda. Em Node mais antigo ele recorre ao `better-sqlite3`, se
estiver instalado:

```sh
npm install better-sqlite3      # apenas em Node anterior ao 22.5
```

Nenhum dos dois é dependência deste pacote. Num runtime sem nenhum deles, o
construtor lança um erro dizendo qual dos dois buscar — e o `FileBackend`
continua não precisando de nada.

Um arquivo guarda quantos números e metades você quiser, enquanto cada backend
enxerga apenas a sua fatia:

```js
const mobile = new SqliteBackend({ path: file, phone: '919634847671' })
const web    = new SqliteBackend({ path: file, phone: '919634847671', web: true })
const outro  = new SqliteBackend({ path: file, phone: '5511987654321' })

SqliteBackend.sessionsIn(file)
// [ { phone: '5511987654321', half: 'mobile', web: false },
//   { phone: '919634847671',  half: 'mobile', web: false },
//   { phone: '919634847671',  half: 'web',    web: true  } ]
```

O handle do arquivo é compartilhado entre os backends abertos sobre ele e
fechado quando o último deles chama `close()`, então fechar um não puxa o
arquivo debaixo dos outros. Chamar `close()` duas vezes é inofensivo.

O banco roda em modo WAL, então um cliente descarregando seu Signal store e
outro lendo o pool de pré-chaves não se bloqueiam. Os valores são guardados
como blobs e não como texto: um blob de credencial carregando um byte NUL é
truncado por um binding de texto, e a sessão então carrega com chaves erradas
daquele byte em diante — a pior forma de um bug se apresentar.

### Movendo uma Sessão Entre Backends

Nada é removido e a origem nunca é modificada, então se o resultado não for o
que você queria os arquivos antigos continuam lá para voltar:

```js
const { FileBackend, SqliteBackend, copySession, compareSessions } = require('whalibmob')

const files = new FileBackend({ dir: '/home/voce/.waSession/919634847671',
                                phone: '919634847671' })
const db    = new SqliteBackend({ path: '/home/voce/.waSession/sessions.sqlite',
                                  phone: '919634847671' })

const movido = copySession(files, db)
// { copied: ['auth', 'pre-key/1', …], skipped: [], bytes: 1284 }

const check = compareSessions(files, db)
// { ok: true, missing: [], differing: [], extra: [] }

db.close()
```

`compareSessions` lê os dois lados de volta em vez de confiar que a cópia
disse que deu certo — rode antes de apagar qualquer coisa. Uma chave que o
destino já tem é deixada em paz, então uma cópia interrompida pode ser rodada
de novo com segurança; passe `{ overwrite: true }` quando você realmente quiser
substituir o que está lá.

Faça as duas metades de um número separadamente — `web: false` e `web: true`
são duas sessões, e uma cópia de uma não é uma cópia da outra.

## Utilitários do Signal Store

O `auth-utils` é uma coleção de helpers opcionais para usuários avançados que gerenciam suas próprias instâncias de `SignalStore` diretamente (ex.: backends de armazenamento personalizados, servidores multi-conta).

```js
const {
  makeCacheableSignalKeyStore,
  addTransactionCapability,
  assertMeId,
  initAuthCreds
} = require('whalibmob')
```

### `makeCacheableSignalKeyStore`

Envolve um `SignalStore` com um cache em memória (TTL de 5 minutos). As leituras de sessões, pre-keys, pre-keys assinadas e chaves de identidade são servidas do cache nos acessos seguintes; as chamadas `store*` escrevem nos dois, e as chamadas `remove*` / `delete*` descartam a entrada.

Uma consulta que não encontra nada **não** é cacheada. A ausência é o estado com maior chance de mudar por baixo dos panos — uma sessão prestes a ser construída, uma pre-key prestes a ser enviada — então um "não encontrado" lembrado é justamente o que causaria problema.

`useClones` é definido como `false`, então as entradas são retornadas por referência e nunca clonadas profundamente: o que o `loadSession()` devolve é a própria linha de sessão em cache, um objeto simples.

Todo método que o store subjacente tem é repassado, incluindo `transaction()` e `isInTransaction()` quando presentes, então o wrapper é um substituto direto e é seguro empilhá-lo com o `addTransactionCapability`.

```js
const { SignalStore, makeCacheableSignalKeyStore } = require('whalibmob')

const store  = new SignalStore()
const cached = makeCacheableSignalKeyStore(store)

// reads hit cache after first access
const session = await cached.loadSession('919634847671.0')
```

Chame `await cached.flushCache()` para descartar tudo — depois de uma rotação de chaves, ou quando outro processo pode ter escrito no mesmo arquivo de sessão.

**Quando usar:** sempre que o seu `SignalStore` for apoiado por um armazenamento remoto ou em disco (banco de dados, Redis, sistema de arquivos) e você quiser reduzir consultas repetidas para sessões que não mudaram entre os envios.

### `addTransactionCapability`

Envolve um `SignalStore` com semântica de escrita em lote (transação). Durante uma transação, todas as escritas são armazenadas em memória e descarregadas no store subjacente de uma vez quando o callback retorna — não há `commit()` para chamar. As leituras conferem o buffer primeiro, então uma transação enxerga as próprias escritas. Se o callback lançar erro, nada é escrito e o erro chega até quem chamou.

Usa `AsyncLocalStorage` para propagar o contexto da transação por cadeias de chamadas assíncronas, e um `Mutex` com contagem de referências por chave de transação.

```js
const { SignalStore, addTransactionCapability, makeCacheableSignalKeyStore } = require('whalibmob')

// recommended: cache first, then transactions on top
const base     = new SignalStore()
const cached   = makeCacheableSignalKeyStore(base)
const txnStore = addTransactionCapability(cached)

// inside a send flow
await txnStore.transaction(async () => {
  // all writes are buffered until this callback returns
  await txnStore.storeSession('919634847671.0', sessionRecord)
  await txnStore.storePreKey(1, preKeyPair)
}, 'send')
```

O segundo argumento é um escopo: duas transações com chaves diferentes rodam simultaneamente, duas com a mesma chave rodam uma após a outra. O padrão é `'default'`. Qualquer chave é segura — os locks de transação são mantidos separados dos locks que as leituras tomam, então nenhuma escolha de chave pode fazer uma transação esperar por si mesma.

Chamadas aninhadas de `transaction()` reutilizam o contexto que as envolve em vez de abrir um segundo, então uma transação interna não faz commit por conta própria.

A ordem de empilhamento importa: coloque o `makeCacheableSignalKeyStore` abaixo do `addTransactionCapability`, para que uma transação revertida nunca chegue ao cache. A outra ordem também funciona — uma transação que falha limpa o cache em vez de deixá-lo segurando escritas que o store nunca aceitou — mas ela joga fora entradas boas para fazer isso.

**Quando usar:** para servidores de alto volume que enviam para muitos destinatários simultaneamente e precisam agrupar as escritas de chaves Signal em um único flush atômico por mensagem.

### `assertMeId`

Retorna o JID da conta, ou lança um `Error` descrevendo o que está faltando.

Funciona com os dois tipos de store — o store de SMS de `initAuthCreds` / `createNewStore`, e o store companion de `createNewWebStore`. Só o texto do erro difere, já que a saída de "ainda não registrado" é a verificação por SMS em um caso e o pareamento no outro.

Uma vez registrado, o JID que o servidor atribuiu é o preferido (`store.me.id`) — em um companion ele carrega o sufixo de dispositivo, e reconstruí-lo a partir do número de telefone descarta isso silenciosamente. Antes do registro ele lança erro, inclusive durante a janela de pareamento: solicitar um código de pareamento grava um `me` provisório sem sufixo, e isso não é tratado como estar vinculado.

```js
const { assertMeId, loadStore } = require('whalibmob')

const store = loadStore(sessFile)

try {
  const jid = assertMeId(store)
  // '919634847671@s.whatsapp.net' para um número registrado aqui;
  // um companion vinculado (loadWebStore) dá '919634847671:12@s.whatsapp.net'
  console.log('account JID:', jid)
} catch (err) {
  console.error('store is not registered:', err.message)
}
```

**Quando usar:** como proteção antes de chamar `client.init()`, para dar uma mensagem de erro clara quando um arquivo de sessão ausente ou não registrado é carregado. Um arquivo corrompido faz o próprio `loadStore()` lançar erro.

### `initAuthCreds`

Cria um store de credenciais novo para o número de telefone informado — os pares de chaves, o registration ID e os identificadores de dispositivo que um número precisa antes de sequer poder pedir um código SMS. É o que o `/reg code` chama.

Ele retorna tudo o que o `createNewStore` retorna, mais alguns campos mantidos para código de aplicação que os espera: `nextPreKeyId`, `firstUnuploadedPreKeyId`, `accountSyncCounter`, `accountSettings`, `processedHistoryMessages` e `advSecretKey`. Esses extras existem somente no objeto — o `saveStore` não os grava, então eles não estão lá depois de um recarregamento. Nada na biblioteca os lê; trate-os como conveniência, não como estado.

> [!NOTE]
> Os dois contadores de pre-key com os quais a biblioteca realmente funciona são os do
> `SignalStore` — `nextPreKeyId()` e `firstUnuploadedPreKeyId()`, persistidos em
> `<phone>.signal.json`. Eles ficam lá em vez de no store porque a metade mobile de um
> número e a metade companion têm um `SignalStore` cada e nunca podem
> compartilhar um espaço de ids de pre-key. Os campos acima são os mesmos nomes em um
> objeto diferente e não controlam nada.

```js
const { initAuthCreds, saveStore } = require('whalibmob')
const path = require('path')
const fs   = require('fs')

const phone    = '919634847671'
const sessDir  = path.join(require('os').homedir(), '.waSession')
const sessFile = path.join(sessDir, phone + '.json')

fs.mkdirSync(sessDir, { recursive: true })

const store = initAuthCreds(phone)
saveStore(store, sessFile)
```

Esta é a função que a CLI usa para toda nova sessão por SMS. Prefira-a ao `createNewStore` por compatibilidade futura. O segundo argumento aceita `name`, `device`, `registered`, `simMcc`, `simMnc` e `simOperator`.

> [!NOTE]
> `initAuthCreds` e `createNewStore` produzem stores equivalentes para toda operação atual da biblioteca, e arquivos idênticos em disco. Use `createNewWebStore` quando o dispositivo for vinculado como companion em vez de registrado por SMS — esse adiciona os campos de pareamento, e o serializador dele os persiste.

O arquivo que ele grava tem exatamente estas 31 chaves:

```json
{
  "phoneNumber": "40712345678",
  "noiseKeyPair":    { "private": "…", "public": "…" },
  "identityKeyPair": { "private": "…", "public": "…" },
  "signedPreKey":    { "id": 3649616, "private": "…", "public": "…", "signature": "…" },
  "registrationId": 2183,
  "fdid": "2f701f8b-d693-4728-…",
  "deviceId": "CBIyyJRAokOdYoTYEjTbng==",
  "identityId": "SE8Q785oful7dGdBgNpwjg==",
  "advertisingId": "5c97eea9-783f-4fcc-…",
  "backupToken": "…",
  "registered": true,
  "simMcc": null,
  "simMnc": null,
  "simOperator": null,
  "codePending": false,
  "codeMethod": "sms",
  "codeAttempts": 1,
  "existAttempts": 1,
  "phonePermission": false,
  "accessSessionId": "…",
  "gaToken": "…",
  "giToken": null,
  "connectionLc": 4,
  "fcm": null,
  "apns": { "…": "…" },
  "name": "Boss",
  "pendingPushName": null,
  "serverPushName": null,
  "version": "2.26.49.75",
  "device": { "os": "ios", "platform": 1, "model": "iPhone 18 Pro Max", "…": "…" },
  "advIdentity": "…"
}
```

`registered` e `codePending` são ambos `false` quando o store é criado, e a biblioteca não os muda por você: depois do `requestSmsCode()` defina `codePending` como `true`, e quando o `verifyCode()` responder com status `ok`, `sent` ou `verified` defina `registered` como `true` e `codePending` de volta para `false`, e então chame `saveStore()`. A CLI faz tudo isso sozinha. O `advIdentity` fica `null` até o servidor enviar a identidade de dispositivo assinada no `<success>`.

### Padrão Recomendado de Empilhamento

Para um servidor multi-conta em produção:

```js
const {
  SignalStore,
  makeCacheableSignalKeyStore,
  addTransactionCapability,
  initAuthCreds,
  storeFileFor,
  saveStore,
  loadStore
} = require('whalibmob')
const path = require('path')

const phone      = '919634847671'
const sessFile   = storeFileFor(path.join(require('os').homedir(), '.waSession'), phone)
const signalFile = sessFile.replace(/\.json$/, '.signal.json')

// 1. load or create the credential store
let store = loadStore(sessFile)
if (!store) {
  store = initAuthCreds(phone)
  saveStore(store, sessFile)
}

// 2. build the layered Signal key store
const signalStore = new SignalStore()
signalStore.init({
  pubKey:  store.identityKeyPair.public,
  privKey: store.identityKeyPair.private
}, store.registrationId)
signalStore.attachFile(signalFile)   // nunca sessFile: o Signal store o sobrescreveria
const cachedStore = makeCacheableSignalKeyStore(signalStore)
const txnStore    = addTransactionCapability(cachedStore)

// 3. pass to the client (advanced usage — most users should use WhalibmobClient directly)
```

Para o uso comum, o `WhalibmobClient` cuida de tudo isso internamente. Estes helpers são para cenários avançados em que você precisa de controle direto sobre o armazenamento das chaves Signal.

## Tratando Eventos

O whalibmob usa a sintaxe do EventEmitter para eventos.

### Exemplo para Começar

```js
const { WhalibmobClient } = require('whalibmob')
const os   = require('os')
const path = require('path')

async function main() {
  const client = new WhalibmobClient({
    sessionDir: path.join(os.homedir(), '.waSession')
  })

  client.on('connected', () => console.log('connected'))

  // The client reconnects on its own after a dropped connection. Only log here:
  // building a second client in this handler would put two connections on the
  // same account, and one more after every drop.
  client.on('disconnected', () => console.log('disconnected'))
  client.on('reconnecting', ({ attempt, delay }) =>
    console.log('reconnecting in', delay, 'ms, attempt', attempt))
  client.on('reconnected', () => console.log('reconnected'))

  client.on('message', msg => {
    const d = msg.decoded
    if (d && d.type === 'text') console.log('message from', msg.from, d.text)
  })

  // loggedOut: the session itself is gone. willReconnect: the refusal will pass
  // (a 503) and the client comes back on its own.
  client.on('auth_failure', ({ reason, loggedOut, willReconnect }) => {
    if (!loggedOut) return console.error('login refused:', reason, willReconnect ? '(retrying)' : '')
    console.error('session refused:', reason)
    process.exit(1)   // re-register the number, or link it again
  })

  // Keep this one: with no 'error' listener Node throws, and a dropped
  // connection would end the process.
  client.on('error', err => console.error('error:', err.message))

  await client.init('919634847671')            // resolves once logged in
  await client.sendText('919876543210', 'Hello!')
}

main().catch(err => { console.error(err.message || err); process.exit(1) })
```

### Todos os Eventos

| Evento | Payload | Descrição |
|---|---|---|
| `connected` | — | Sessão autenticada e pronta |
| `disconnected` | — | Conexão fechada |
| `reconnecting` | `{ attempt, delay }` | Conexão perdida, vai tentar de novo |
| `reconnected` | — | Conexão restaurada |
| `auth_failure` | `{ reason, loggedOut, willReconnect, location, message }` | O servidor recusou o login. `message` diz o que o código significa; `violationType`, `violationReason`, `appealToken` e `url` aparecem quando o servidor os enviou. `loggedOut: true` significa que a sessão acabou. `willReconnect` diz se o cliente volta sozinho: um companion volta depois de um erro do servidor (500, 503) ou de um token de login vencido (413, 414), e para em qualquer outra recusa, inclusive um banimento temporário |
| `message` | objeto de mensagem | Mensagem recebida |
| `receipt` | `{ type, id, ids, from, participant, ts }` | Recibo de entrega / leitura / reprodução. Um recibo pode cobrir várias mensagens: `ids` traz todas, `id` é a primeira. `participant` é quem o enviou em um grupo, senão `null`. `type` é `''` para uma entrega; nos demais, `read`, `played`, `retry`, … como o servidor enviou |
| `message_unavailable` | `{ id, from, participant, chat, ts, type, viewOnce, fromMe, isGroup, pushName, node }` | Modo companion: o servidor retém uma mensagem dos aparelhos vinculados. Com `viewOnce: true` só o celular pode abri-la; as demais são pedidas ao celular e chegam como `message` com `resentByPhone: true` se ele responder |
| `presence` | `{ from, available, lastSeen }` | Contato ficou online ou saiu. `lastSeen` vem em segundos, `null` quando ele oculta |
| `chat_presence` | `{ chat, participant, isGroup, state, media }` | Alguém está digitando (`state: 'composing'`), gravando (`media: 'audio'`) ou parou (`'paused'`) |
| `group_update` | `{ type, groupJid, actor, timestamp, … }` | Algo mudou em um grupo. `add`, `remove`, `promote` e `demote` trazem `participants`; `subject` traz `subject`; `description` traz `description`; `announce`, `restrict` e `membership_approval_mode` trazem `enabled`; `ephemeral` traz `expiration` em segundos, 0 para desligado; `member_add_mode` traz `mode`; `invite` traz o novo `code` e o `link`; `link` e `unlink` trazem `linkType` e `linkedGroup` (os grupos de uma comunidade); `suspended` traz `enabled`; `create` — você está em um grupo novo — traz `metadata` |
| `notification` | `{ type, attrs, node }` | Toda notificação que o servidor envia, crua; `node` é a stanza |
| `call` | `{ from, id, status, tag, creator, creatorAlt, groupJid, platform, version, reason, ts, node }` | Uma stanza de chamada. `id` é o que `rejectCall()` precisa, `creator` é quem fez a chamada (difere de `from` em um grupo) e `status` é o estágio: `offer`, `offer_notice`, `ringing`, `accept`, `preaccept`, `transport`, `terminate`, `reject` ou `unknown` |
| `chat_read` | `{ jid, read, remote?, synced? }` | Conversa marcada como lida (`read: true`) ou não lida (`read: false`) |
| `chat_muted` | `{ jid, muted, until?, remote?, synced? }` | Conversa silenciada ou com som reativado; `until` é em ms de epoch (−1 = indefinido). Ao reativar o som é `0`, ou ausente quando foi este cliente que o fez |
| `chat_pinned` | `{ jid, pinned, remote?, synced? }` | Conversa fixada ou desafixada |
| `blocklist` | `{ action, dhash, prevDhash, changes }` | Lista de bloqueados alterada em outro dispositivo; `changes` é `[{ jid, action }]` |
| `privacy_settings` | `{ changes, settings }` | Configurações de privacidade alteradas em outro dispositivo |
| `chat_archived` | `{ jid, archived, remote?, synced? }` | Conversa arquivada ou desarquivada |
| `message_starred` | `{ msgId, chatJid, starred, fromMe?, remote?, synced? }` | Mensagem favoritada ou desfavoritada |
| `chat_removed` | `{ jid, kind, remote }` | Uma conversa foi limpa (`kind: 'clear'`) ou excluída (`kind: 'delete'`) em outro dispositivo |
| `contact_update` | `{ jid, name, firstName, lid, username, removed, remote }` | Um contato foi renomeado ou removido em outro lugar |
| `push_name_update` | `{ name, remote }` | O seu próprio nome de exibição mudou em outro dispositivo |
| `app_state_sync` | `{ collections, applied }` | Uma sincronização de app-state terminou; veja [Lendo Alterações Feitas em Outro Lugar](#lendo-alterações-feitas-em-outro-lugar) |
| `app_state_mutation` | `{ collection, index, action, removed, version }` | Uma alteração de app-state que esta biblioteca não modela |
| `app_state_key_missing` | `{ collection, keyId }` | O app state não pode ser lido até o seu celular compartilhar esta chave |
| `app_state_keys` | `{ keys }` | O seu celular compartilhou as chaves de sincronização do app-state; uma sincronização começa automaticamente |
| `account_restriction` | `{ active, remaining, remainingMs, endsAtDate, enforcementType, reason, source }` | A conta foi restringida ou a restrição foi levantada — veja [Quando o 463 Significa que a Conta Está Restrita](#quando-o-463-significa-que-a-conta-está-restrita) |
| `username_update` | `{ jid, username, own }` | O nome de usuário de alguém, ou o desta conta (`own`), foi definido, mudado ou removido (`null`) |
| `mex_notification` | `{ opName, data }` | Um push do servidor por `w:mex` que esta biblioteca não modela |
| `linking_restriction` | `{ active, endsAt, code, text, observedAt }` | Vincular um companion foi recusado com 463, ou voltou a ser permitido — veja [Vinculando um companion com a conta restrita](#vinculando-um-companion-com-a-conta-restrita) |
| `stream_error` | `{ reason, code, conflictType, childTag, node }` | O servidor enviou um erro de stream; o cliente reconecta quando a conexão fecha |
| `connection_replaced` | `{ message }` | Outro cliente conectou com esta sessão e a tomou. O cliente para e não reconecta |
| `decrypt_error` | `{ id, from, participant, err, hide, node }` | Falha ao descriptografar uma mensagem recebida; ela é pedida de novo a quem enviou. `hide: true` é uma que não faz falta, como uma reação |
| `session_damaged` | `{ file, setAside }` | Modo companion: o arquivo da sessão não pôde ser lido. Ele foi renomeado, junto com as chaves dele, e o aparelho precisa ser vinculado de novo |
| `skdm_error` | `{ group, sender, err }` | Uma sender key de grupo não pôde ser lida, então mensagens desse remetente podem não ser descriptografadas |
| `identity_change` | `{ jid, user, ts }` | A chave de identidade de um contato mudou; todas as sessões e identidades guardadas dele foram descartadas e a próxima mensagem cria uma sessão nova. |
| `session_refresh` | `{ node }` | O servidor enviou outro `<success>` em uma conexão que já estava aberta |
| `media_conn_error` | Error | O servidor recusou a conexão de mídia, então os envios não têm para onde ir |
| `node_error` | `{ tag, node?, err }` | O tratamento de uma stanza recebida lançou um erro; a conexão continua |
| `node`, `iq`, `ib` | o nó, `{ id, type, xmlns, node }`, `{ node }` | Stanzas cruas: uma tag que a biblioteca não trata, um IQ que ninguém esperava, e todo `<ib>` |
| `close` | — | `disconnect()` foi executado, por você ou pela biblioteca. Uma conexão que cai dispara `disconnected` |
| `error` | Error | Um erro de transporte, login ou pareamento. Sempre o escute: sem listener, o Node lança o erro e o processo termina |

Os eventos de vínculo (`qr`, `paired`, `history_sync`, …) estão em
[Modo Companion](#modo-companion--api-nodejs), e `tos_notices` está em
[Avisos dos Termos de Serviço](#avisos-dos-termos-de-serviço).

`remote: true` em um evento de conversa significa que a mudança foi feita no seu celular ou em outro
dispositivo vinculado, e não por esta sessão. As suas próprias chamadas carregam `synced` em vez disso,
dizendo se a mudança chegou ao app state — veja
[Modificando Conversas](#modificando-conversas).

O objeto de mensagem contém:

```js
{
  id:          string,   // unique message ID
  from:        string,   // sender JID, or the group's JID in a group — may be a LID (e.g. '112345678901234@lid')
  participant: string,   // who sent it: the member in a group, the same as from in a DM
  ts:          number,   // Unix timestamp (seconds)
  node:        object,   // raw XML node — node.attrs.sender_pn holds the real phone JID
  decoded:     object,   // structured payload — shape depends on message type (see below); ausente numa mensagem sem parte criptografada, que traz `text` no lugar
  isGroup:     boolean,  // true em mensagem de grupo, ausente nas demais
  fromMe:      boolean,  // você enviou isto de outro dos seus próprios aparelhos
  chat:        string,   // a conversa, sem número de dispositivo — responda aqui
  pushName:    string,   // o nome que o remetente usa, ou null
}
```

> [!NOTE]
> Quando você envia uma mensagem pelo celular, o WhatsApp devolve uma cópia dela
> para todos os outros aparelhos da conta, embrulhada em um `DeviceSentMessage`.
> Nessa cópia o `from` é **o seu próprio JID** — ele nomeia quem enviou, não a
> conversa. Use `chat`, que é a conversa em qualquer direção que a mensagem
> tenha ido, e `fromMe` para distinguir os dois casos. Os campos do próprio
> envelope ficam em `decoded.deviceSentMeta` (`destinationJid`, `phash`) caso
> você precise deles em cru. Essas mensagens não recebem confirmação de leitura:
> nada foi lido só por receber de volta a sua própria mensagem.

> [!NOTE]
> O WhatsApp Multi-Device usa **JIDs LID** internamente. O campo `from` pode ser um LID como
> `112345678901234@lid` em vez do número de telefone real. O JID do número de telefone está em
> `msg.node.attrs.sender_pn` quando o servidor o enviou, e senão nos pares que o cliente aprendeu:
> ```js
> const spn = msg.node.attrs.sender_pn         // { user: '919634847671', server: 's.whatsapp.net' }, or undefined
> const phoneJid = spn ? spn.user + '@s.whatsapp.net' : (client.getPNForLID(msg.participant) || msg.participant)
> ```

O formato do objeto `decoded` por tipo de mensagem:

```js
// Text
{ type: 'text', text: string }

// Image
{ type: 'image', caption: string, url: string, mimetype: string, mediaKey: Buffer, directPath: string }

// Video
{ type: 'video', caption: string, url: string, mimetype: string, mediaKey: Buffer, directPath: string }   // ptv: true on a round video note

// Audio (music file)
{ type: 'audio', url: string, mimetype: string, mediaKey: Buffer, directPath: string }

// Voice note (push-to-talk)
{ type: 'voice', url: string, mimetype: string, mediaKey: Buffer, directPath: string }

// Document
{ type: 'document', fileName: string, caption: string, url: string, mimetype: string, mediaKey: Buffer, directPath: string }

// Sticker
{ type: 'sticker', url: string, mimetype: string, mediaKey: Buffer, directPath: string }

// Reaction
{ type: 'reaction', emoji: string, key: { remoteJid, fromMe, id, participant }, senderTimestampMs: number }

// Location
{ type: 'location', latitude: number, longitude: number, name: string, address: string, url: string }

// Contact (vCard)
{ type: 'contact', displayName: string, vcard: string }

// Several contacts in one message
{ type: 'contacts', displayName: string, contacts: [{ displayName, vcard }] }

// Live location
{ type: 'liveLocation', latitude: number, longitude: number, accuracyInMeters: number, caption: string, sequenceNumber: number }

// Event
{ type: 'event', name: string, description: string, location: { latitude, longitude, name, address } | null,
  joinLink: string, startTime: number, endTime: number, isCanceled: boolean, extraGuestsAllowed: boolean,
  isScheduleCall: boolean, reminder: number | null /* segundos antes */ }

// Album: how many photos and videos follow, each as a message of its own
{ type: 'album', expectedImageCount: number, expectedVideoCount: number }

// Personal invitation into a group — see Personal Invitations
{ type: 'groupInvite', groupJid: string, inviteCode: string, inviteExpiration: number,
  groupName: string, jpegThumbnail: Buffer|null, caption: string, isCommunity: boolean }

// Protocol: subtype 'revoke', 'message_edit', 'ephemeral', ... ; key names the message acted on
{ type: 'protocol', subtype: string, protocolType: number, key: { remoteJid, fromMe, id, participant },
  ephemeralExpiration: number, editedMessage: object }   // the last two only on a timer change / an edit

// Poll, and a vote on one
{ type: 'poll', question: string, options: string[], selectableOptionsCount: number, encKey: Buffer|null }
{ type: 'pollVote', pollKey: { remoteJid, fromMe, id }, encPayload: Buffer, encIv: Buffer, senderTimestampMs: number }

// Somebody's choice on buttons, a list or a flow
{ type: 'interactiveResponse', kind: 'buttons'|'template'|'list'|'native_flow', id: string, text: string }

// Pin / keep in chat
{ type: 'pinInChat', pinned: boolean, targetKey: object }
{ type: 'keepInChat', kept: boolean, targetKey: object }

// Sealed under another message's secret: 'encReaction', 'encComment', 'encEventResponse', 'secretEncrypted'
{ type: 'encReaction', targetKey: object, encPayload: Buffer, encIv: Buffer }

// Business messages
{ type: 'buttons', title: string, text: string, footer: string, media: object, buttons: [{ id, text }] }
{ type: 'list', title: string, text: string, buttonText: string, footer: string, sections: [{ title, rows: [{ id, title, description }] }] }
{ type: 'template', title: string, text: string, footer: string, media: object, buttons: [{ type, index, text, id, url, phoneNumber }] }
{ type: 'interactive', title: string, text: string, footer: string, media: object, buttons: [{ name, params, paramsJson }], cards: object[] }
{ type: 'product', productId: string, title: string, priceAmount1000: number, currency: string, businessOwnerJid: string, media: object }
{ type: 'order', orderId: string, itemCount: number, title: string, totalAmount1000: number, currency: string }

// Also: 'stickerPack', 'pollResult', 'comment', 'callLog', 'newsletterInvite', 'eventInvite',
// 'scheduledCall', 'scheduledCallEdit', 'requestPhoneNumber'

// Anything else: what it is called, and the whole Message as it came
{ type: 'unknown', name: string, raw: Buffer }
```

### Depois do login

Uma sessão Android entrega o mesmo token ao servidor assim que entra, com uma chave com a qual o conteúdo de um push é selado, como o aplicativo faz. Acontece sozinho no próximo login sempre que o token é novo ou a chave tem trinta dias. `await client.sendPushToken()` faz isso à mão, e `{ token }` entrega outro. Uma sessão de iPhone não envia nada aqui: não se sabe o que o aplicativo envia nesse ponto.

---

### Saúde da Conexão, Sincronização e Eventos da Conta

| Evento | Payload | Descrição |
|---|---|---|
| `keepalive_timeout` | `{ errorCount, lastSuccess }` | Um ping de keepalive ficou 10 segundos sem resposta. `errorCount` é quantos seguidos, `lastSuccess` quando veio a última resposta (ms). A conexão de um companion é derrubada e refeita depois de três minutos sem resposta; numa sessão por SMS isso fica com você, com `disconnect({ reconnect: true })` |
| `keepalive_restored` | `{ missed }` | O primeiro ping respondido depois de um ou mais perdidos |
| `offline_sync_preview` | `{ total, appDataChanges, messages, notifications, receipts }` | O que o servidor vai reenviar do período em que você esteve fora |
| `offline_sync_completed` | `{ count }` | O reenvio terminou; o que chega daqui em diante é ao vivo |
| `temporary_ban` | `{ code, expireSecs, expiresAt }` | A conta está temporariamente banida. A sessão sobrevive; o servidor a recusa até o banimento acabar, e um companion não tenta de novo sozinho. `message`, `url` e `appealToken` aparecem quando o servidor os enviou |
| `qr_scanned_without_multidevice` | `{}` | O QR foi escaneado por um celular com multi-dispositivo desligado. O mesmo QR funciona depois de ligado |
| `picture_update` | `{ jid, author, removed, pictureId, ts }` | Um contato ou grupo trocou ou removeu a foto. A sua, trocada em outro aparelho, vem com `pictureId: null` |
| `about_update` | `{ jid, about, ts }` | Um contato mudou o texto do "recado" |
| `newsletter_live_update` | `{ jid, ts, messages }` | Mudanças de contagem em um canal assinado com `subscribeNewsletterLiveUpdates` |
| `label_edit` | `{ labelId, name, color, deleted }` | Uma etiqueta foi criada, alterada ou apagada |
| `label_association` | `{ labelId, jid, msgId, labeled }` | Uma etiqueta foi colocada em, ou tirada de, uma conversa (`msgId` null) ou uma mensagem |
| `message_deleted_for_me` | `{ jid, msgId, fromMe, deleteMedia }` | Uma mensagem foi apagada só nos dispositivos desta conta |
| `status_muted` | `{ jid, muted }` | As atualizações de status de um contato foram silenciadas ou reativadas |
| `unarchive_chats_setting` | `{ unarchiveChats }` | Se conversas arquivadas voltam quando chega uma mensagem |

Os eventos de app state trazem `remote: true` quando a mudança foi feita em outro dispositivo e `synced: true` quando foi este cliente que a fez.

Um exemplo de keepalive — derrubar uma conexão que ficou muda:

```js
client.on('keepalive_timeout', ({ errorCount }) => {
  if (errorCount >= 3) client.disconnect({ reconnect: true })
})
```

## Tratando Erros

Todo erro que a própria biblioteca lança é um [Boom](https://hapi.dev/module/boom/), fora algumas checagens de argumento que lançam um `TypeError` comum (`changeName(42)`, um `additionalNodes` malformado) e os erros do Signal abaixo. Um Boom continua sendo um `Error`: `err.message`, `err.stack` e `instanceof Error` funcionam como sempre, e o `err.code` em texto que alguns erros carregam (`PAIRING_CODE_REFUSED`, `IQ_TIMEOUT`, …) não muda. O que ele acrescenta é um status no estilo HTTP, para você decidir pelo tipo da falha em vez de comparar o texto da mensagem:

```js
const { Boom } = require('whalibmob')   // ou require('@hapi/boom')

try {
  await client.createGroup('Equipe', members)
} catch (err) {
  if (!(err instanceof Boom)) throw err          // não é nosso: erro do Node ou de uma dependência

  switch (err.output.statusCode) {
    case 428: await reconnect(); break           // não conectado
    case 408: await retryLater(); break          // o servidor não respondeu a tempo
    case 403: console.log('não permitido'); break  // a recusa do próprio servidor, repassada
    default:  console.error(err.message)
  }
}
```

| Status | Significado |
|---|---|
| `400` | Você passou algo inutilizável, ou os dados não puderam ser lidos |
| `401` | Não autenticado — sessão encerrada, código ou PIN errado |
| `403` | O servidor recusa este cliente ou esta conta |
| `404` | Algo que precisava existir não existe — uma sessão, uma chave, um arquivo |
| `405` | A chamada não se aplica a este tipo de sessão (ex.: uma chamada só do primário em um companion) |
| `408` | Sem resposta a tempo |
| `409` | Já existe, ou já foi feito |
| `413` | Algo é maior do que o permitido |
| `428` | Não conectado, ou nenhuma sessão carregada ainda |
| `429` | Tentativas demais — espere |
| `500` | Inesperado: um bug, ou uma falha que não cabe em nada acima |
| `501` | Uma peça opcional (um pacote, um driver) não está disponível |
| `502` | Um servidor respondeu, mas não com o que foi pedido |

Quando o servidor do WhatsApp ou um endpoint HTTP informa o próprio status de erro, esse status é repassado como veio: uma ação de grupo recusada com `403` é um Boom com `statusCode` 403, um convite expirado é um `410`, uma foto que o servidor não aceitou é um `406`.

Três coisas para saber:

- **`err.isBoom` é o teste barato.** Erros que vêm do Node (`ECONNRESET`, `ENOENT`) ou de uma dependência chegam como são, então confira `err.isBoom` (ou `err instanceof Boom`) antes de ler `err.output`.
- **O mesmo vale para o evento `error`** e para todo evento que entrega um erro (`decrypt_error`, `pair_error`, `history_sync_error`, …).
- **A camada do protocolo Signal mantém as próprias classes.** `SignalError` e a subclasse `UntrustedIdentityError` (ambas em `Signal.libsignal`) trazem um texto estável em `err.code`: `NO_SESSION`, `UNTRUSTED_IDENTITY`, `INVALID_MESSAGE`, … Os comuns (sem sessão, pre-key ausente, mensagem duplicada) chegam como um Boom com o mesmo `err.code` e o original em `err.cause`.

### Pedidos, Confirmações e Conexões Perdidas

Um dispositivo vinculado espera até 75 segundos pelo servidor, tanto por um pedido quanto por uma mensagem enviada. Quando a conexão cai nesse meio-tempo, o mesmo pedido ou mensagem sai mais uma vez na conexão seguinte, se ela voltar a tempo (5 segundos para um pedido, 15 para uma mensagem). Uma sessão por SMS espera 15 segundos por um pedido e não envia nada duas vezes.

Um envio de um dispositivo vinculado que fica sem confirmação é rejeitado, então capture o erro: sem isso, uma promise rejeitada encerra o processo do Node.

```js
try {
  await client.sendText(jid, 'Olá!')
} catch (err) {
  // 408: sem confirmação a tempo, 428: a conexão não voltou
  console.log('não confirmado:', err.message)
}
```

Depois de qualquer um dos dois a mensagem ainda pode ter sido entregue, então enviá-la de novo pode fazê-la chegar duas vezes. Uma sessão por SMS resolve com `status: 'sent'` depois de 20 segundos sem confirmação.

Os ids das mensagens que um dispositivo vinculado envia começam com `3EB0`, a marca de um cliente web. Não leia mais nada num id.

---

## Sincronização de Histórico

### Como a Sincronização de Histórico Funciona

Quando o whalibmob está vinculado como companion (`connectWeb()`), o celular envia automaticamente a ele o histórico de conversas da conta.
Um número registrado por SMS é ele próprio o celular: ninguém lhe envia histórico, e `history_sync` não dispara ali.
A biblioteca cuida de todo o pipeline **sem nenhuma linha de código sua** — você só precisa escutar
os eventos se quiser usar os dados.

O fluxo interno completo:

1. O servidor do WhatsApp envia um `ProtocolMessage` criptografado (tipo 5) contendo uma `HistorySyncNotification`.
2. A biblioteca o descriptografa via Protocolo Signal.
3. O `HistorySyncHandler` baixa o blob criptografado do CDN do WhatsApp (`mmg.whatsapp.net`), ou lê o payload embutido se o servidor o incorporou diretamente. Um download que falha por causa da rede é tentado até cinco vezes em cada host de mídia, pelo proxy se houver um configurado. Os blocos são lidos um de cada vez, na ordem em que chegaram.
4. O blob é descriptografado com **AES-256-CBC** usando uma chave HKDF derivada de `"WhatsApp History Keys"`.
5. O resultado é descomprimido com **zlib** e decodificado de **protobuf** (WAProto v2.3000.x — números de campo verificados contra a definição proto oficial).
6. Conversas, contatos, nomes de exibição, mapeamentos LID↔PN, **tcTokens** e todas as mensagens **com o conteúdo** são mesclados no store em disco, junto com os status, o registro de chamadas e os antigos membros dos grupos.
7. Os tcTokens do histórico são semeados no `TcTokenStore` para que a primeira DM de saída depois da reconexão já carregue um nó `<tctoken>` válido (evita o erro 463 na partida a frio). Entre dois tokens, vale o mais novo.
8. O segredo que cada mensagem carrega (`messageSecret`) é guardado, para que votos, reações criptografadas e edições em mensagens anteriores ao vínculo ainda possam ser abertos. O salt NCT, o nonce meta do companion e o horário da migração LID do banco de conversas ficam na sessão.
9. Um recibo `hist_sync` é enviado à sua própria conta, e o evento `history_sync` dispara com o que foi recebido.
10. O pedaço, lido e guardado, é apagado do servidor de mídia.

Uma sincronização de histórico, ou um compartilhamento de chaves de app state, só é aceita quando vem da sua própria conta.

O histórico chega em **vários pedaços**. Cada pedaço dispara um evento `history_sync`. O primeiro pedaço (tipo de sincronização `INITIAL_BOOTSTRAP`) costuma ser o maior e carrega as conversas mais recentes.

### Ouvindo os Eventos de Sincronização de Histórico

```js
const { WhalibmobClient } = require('whalibmob')
const os   = require('os')
const path = require('path')

const client = new WhalibmobClient({
  sessionDir: path.join(os.homedir(), '.waSession')
})
client.on('error', err => console.error('error:', err.message))

// history_sync fires once per history chunk — may fire multiple times on first connect
client.on('history_sync', result => {
  console.log('History sync chunk received:')
  console.log('  type    :', result.syncTypeName)   // e.g. 'INITIAL_BOOTSTRAP', 'RECENT', 'FULL'
  console.log('  progress:', result.progress)        // 0-100 server-reported
  console.log('  chunk   :', result.chunkOrder)
  console.log('  chats   :', result.chats.length)
  console.log('  contacts:', result.contacts.length)
  console.log('  pushNames:', (result.pushNames || []).length)
})

// history_sync_error fires if a chunk fails to download or decrypt
client.on('history_sync_error', ({ err, notification, msgId }) => {
  console.error('History sync failed:', err.message)
  console.error('  syncType:', notification.syncType)
})

// a session that is already linked — history only goes to companions
client.connectWeb('919634847671').catch(err => console.error(err.message))
```

O formato do objeto `result` emitido pelo `history_sync`:

```js
{
  syncType:      number,   // HistorySyncType enum value
  syncTypeName:  string,   // 'INITIAL_BOOTSTRAP' | 'RECENT' | 'FULL' | 'PUSH_NAME' | 'NON_BLOCKING_DATA' | 'ON_DEMAND'
  progress:      number,   // 0-100, server-reported progress
  chunkOrder:    number,   // chunk sequence number
  chats: [                 // one entry per conversation in this chunk
    {
      id:               string,   // chat JID e.g. '919634847671@s.whatsapp.net' or '120363...@g.us'
      name:             string,   // display name (may be undefined for unknown contacts)
      unreadCount:      number,
      lastMsgTimestamp: number,   // Unix seconds
      messageCount:     number    // number of messages in this chunk for this chat
    }
  ],
  contacts: [              // one entry per contact discovered in this chunk
    {
      id:       string,
      name:     string,
      username: string,    // WhatsApp username if set
      pnJid:    string,    // phone-number JID e.g. '919634847671@s.whatsapp.net'
      lidJid:   string     // LID JID e.g. '112345678901234@lid'
    }
  ],
  pushNames:     Array,    // push-name entries { id, pushname }
  lidPnMappings: Array,    // LID<->PN mapping entries { lidJid, pnJid }
  // Every conversation as decoded. Each message has `key`, `messageTimestamp`,
  // `participant`, `pushName`, `status`, and `message` — its content, decoded the
  // same way as `decoded` on a live `message` event ({ type: 'text', text }, ...).
  // A conversation also carries archived, pinned, muteEndTime (-1: no end),
  // markedAsUnread, participants [{ jid, rank }] and more. A message can also carry
  // `reactions` [{ key, text, senderTimestampMs }], and a poll its `pollVotes`
  // [{ key, selected, selectedHashes, votedAt }]; `key` says whose each one is.
  conversations: Array,
  nctSalt:            Buffer|null,
  companionMetaNonce: string|null,
  // The statuses the phone still had, in the shape of the messages above.
  statuses:         Array,
  calls:            Array,   // { callId, result: 'missed'|'connected'|..., callType, startTime, duration, isIncoming, isVideo, isCallLink, creatorJid, groupJid, participants }
  pastParticipants: Array,   // { groupJid, participants: [{ jid, reason: 'left'|'removed', leftAt }] }
  inlineContacts:   Array,   // { pnJid, lidJid, fullName, firstName, username }
  globalSettings:     object|null,  // { disappearingModeDuration, autoUnarchiveChats, chatDbLidMigrationTimestamp, ... }
  merged:        object|null  // raw merged history store (see Reading the History Store below)
}
```

Valores do tipo de sincronização:

| `syncTypeName` | Quando dispara |
|---|---|
| `INITIAL_BOOTSTRAP` | Primeira conexão — conversas mais recentes |
| `RECENT` | Reconexão após um curto período offline |
| `FULL` | Sincronização histórica completa (mensagens mais antigas) |
| `PUSH_NAME` | Somente atualizações de nomes de contato |
| `NON_BLOCKING_DATA` | Dados de segundo plano, baixa prioridade |
| `ON_DEMAND` | Solicitado explicitamente pelo cliente |
| `INITIAL_STATUS_V3` | Atualizações de status |
| `NO_HISTORY`, `MESSAGE_ACCESS_STATUS` | Um aviso, não um pedaço: todas as listas vêm vazias e `merged` é `null` |

### Quando um Blob de Histórico Não Pode Ser Buscado

Um bloco grande de histórico não vem embutido: o celular o envia para o servidor e manda um aviso com o local e a chave para abri-lo. Se esse arquivo já não existir quando você for buscá-lo, avise o celular, e ele envia o bloco de novo:

```js
client.on('history_sync_error', ({ err, notification, msgId }) => {
  if (!notification.mediaKey) return
  client.sendHistorySyncServerErrorReceipt(msgId, notification.mediaKey).catch(console.error)
})
```

O recibo vai para a sua própria conta como mensagem entre pares, do mesmo jeito que um pedido de reenvio de mídia.

### Arquivos Persistentes Gravados em Disco

A biblioteca grava automaticamente estes arquivos no `sessionDir`, por conta. Você não precisa criá-los nem gerenciá-los. Uma sessão companion os grava com `.web` depois do número (`<phone>.web.history.json`).

| Arquivo | Conteúdo |
|---|---|
| `<phone>.history.json` | Conversas, contatos, nomes de exibição, mapeamentos LID↔PN, tcTokens; depois que o celular os enviar, `calls` por id da chamada, `pastParticipants` por grupo e `inlineContacts` por LID |
| `<phone>.messages.json` | Mapa simples de `msgId → mensagem` (o mesmo id numa segunda conversa fica como `msgId\|conversa`; os status têm o `chatId` `status@broadcast`): quem, quando, status e `message`, o conteúdo (Buffers em base64). Miniaturas e outros textos de bytes acima de 1 KiB ficam de fora — o evento `history_sync` ainda os traz — enquanto a `mediaKey`, os digests e o `directPath` de uma foto são mantidos, para que ela possa ser baixada |
| `<phone>.msgsecret.json` | Os segredos das mensagens recebidas, enviadas e sincronizadas, por conversa, remetente e id |
| `<phone>.appStateKeys.json` | Chaves de sincronização do app-state, compartilhadas pelo seu dispositivo principal |
| `<phone>.abProps.json` | As configurações do servidor para a conta (AB props); só numa sessão de telefone |
| `<phone>.appState.json` | Versão, hash e mapa de índices do app-state por coleção |
| `<phone>.tctoken.json` | Store de tokens de contato confiável (tcToken por JID de contato) |

### Lendo o History Store

Depois que a sincronização de histórico termina, o cliente devolve os dois arquivos já interpretados. Num companion são os arquivos `.web.`; as duas chamadas devolvem `null` até a primeira sincronização de histórico ter gravado um deles:

```js
// ── Read chats ────────────────────────────────────────────────────────────────
const hist = client.getHistoryStore()     // <phone>.history.json, parsed
const msgs = client.getMessagesStore()    // <phone>.messages.json, parsed
if (!hist || !msgs) throw new Error('no history synced yet')

// List all chats sorted by last message time
const chats = Object.values(hist.chats)
  .sort((a, b) => (b.lastMsgTimestamp || 0) - (a.lastMsgTimestamp || 0))

for (const chat of chats.slice(0, 10)) {
  console.log(chat.id, '|', chat.name || '(unknown)', '|', chat.unreadCount, 'unread')
}

// ── LID ↔ PN lookup ───────────────────────────────────────────────────────────
// Look up LID JID from phone number JID
const myLid = hist.pnLidMap['919634847671@s.whatsapp.net']
console.log('LID:', myLid)   // e.g. '112345678901234@lid'

// Reverse: phone number JID from LID
const myPn = hist.lidPnMap[myLid]
console.log('PN:', myPn)

// ── Read message metadata ─────────────────────────────────────────────────────
const msgList = Object.values(msgs).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
console.log('Total messages indexed:', msgList.length)
console.log('Latest:', msgList[0])
```

Sem um cliente, leia os próprios arquivos. Eles ficam na pasta própria do número, que o `sessionDirFor()` resolve (ele também encontra uma sessão guardada no layout antigo, solta na pasta base):

```js
const fs   = require('fs')
const os   = require('os')
const path = require('path')
const { sessionDirFor } = require('whalibmob')

const phone = '919634847671'
const dir   = sessionDirFor(path.join(os.homedir(), '.waSession'), phone)
// '.web.history.json' is a companion's file, the kind of session that receives history
const hist  = JSON.parse(fs.readFileSync(path.join(dir, phone + '.web.history.json'), 'utf8'))
```

### LID ↔ Número de Telefone num Cliente Ativo

As mensagens chegam cada vez mais de um LID (`…@lid`) em vez de um número de telefone. O cliente guarda os pares que aprendeu (da sincronização de histórico, dos remetentes das mensagens e de sessões anteriores) e responde da memória, sem pedir nada ao servidor:

```js
client.getLIDForPN('919634847671@s.whatsapp.net')   // '112345678901234@lid', or null
client.getPNForLID('112345678901234@lid')           // '919634847671@s.whatsapp.net', or null
```

As duas aceitam um número puro ou um JID completo, com sufixo de dispositivo, e devolvem `null` para um par que o cliente ainda não viu.

### Pedindo Mensagens Mais Antigas

Num companion, o `fetchMessageHistory()` pede ao celular mensagens mais antigas do que uma que você já tem. A resposta chega depois, como um `history_sync` comum:

```js
// key and timestamp of the oldest message you hold in that chat
const oldest = { remoteJid: '919634847671@s.whatsapp.net', id: '3EB0A1B2C3D4E5F6', fromMe: false }
await client.fetchMessageHistory(50, oldest, 1730000000000)   // count, key, timestamp in ms
```

O celular decide quanto envia, e não envia nada para uma conversa que já não tem.

Esquema de `hist.chats` por entrada de conversa:

```js
{
  id:                     string,   // JID
  name:                   string,
  displayName:            string,
  unreadCount:            number,
  lastMsgTimestamp:       number,   // Unix seconds
  messageCount:           number,   // total messages indexed from history
  ephemeralExpiry:        number,   // disappearing messages timer in seconds, if set
  archived:               boolean,
  pinned:                 number,   // pin sort order (0 = not pinned)
  tcToken:                string,   // base64 — trusted-contact token (used internally by the library)
  tcTokenTimestamp:       number,   // Unix seconds — when the token was issued by the server
  tcTokenSenderTimestamp: number,   // Unix seconds — sender-side issuance timestamp for 7-day bucket dedup
  // also, when the phone sent them: muteEndTime, markedAsUnread, readOnly, conversationTimestamp,
  // participants, description, createdAt, createdBy. A field that was empty or false is left out.
}
```

Esquema de `msgs` por entrada de mensagem:

```js
{
  id:        string,   // WhatsApp message ID
  chatId:    string,   // JID of the conversation
  fromMe:    boolean,
  fromJid:   string,   // sender JID
  timestamp: number,   // Unix seconds
  pushName:  string,   // display name of sender at send time
  status:    number,   // 0=error 1=pending 2=server 3=delivered 4=read 5=played
  message:   object,   // the content, shaped like `decoded`; Buffers as base64
  starred:   boolean,  // only when starred
  messageStubType:       number,   // group notices ("X joined"), when it is one
  messageStubParameters: string[]
}
```

### tcToken — Defesa contra o Erro 463

> [!IMPORTANT]
> Esta seção é informativa. Todo o ciclo de vida do tcToken é **totalmente automático**.
> Você não precisa escrever nenhum código para isso.

O WhatsApp conta toda DM de saída enviada **sem** um nó `<tctoken>` como um evento anônimo de "abordagem" (reach-out). Quando eventos suficientes desse tipo se acumulam, o servidor aplica um **Reach-out Time-lock** baseado em tempo e retorna o erro `463` (`NackCallerReachoutTimelocked`), bloqueando todas as mensagens e chamadas de saída por um período.

O whalibmob implementa o ciclo de vida completo para evitar isso:

| Passo | O que a biblioteca faz automaticamente |
|---|---|
| **Semente do histórico** | A cada pedaço de sincronização de histórico, os bytes de `tcToken` são extraídos de cada conversa no protobuf e carregados no `TcTokenStore` em memória. O primeiro envio depois da reconexão já tem um token válido pronto — sem risco de 463 na partida a frio. |
| **Dois tokens** | O token que uma DM **carrega** é o que o contato emitiu para **nós** (chega em uma notificação `privacy_token`). O token que a biblioteca **emite** vai para o contato, para que ele possa nos escrever; emitir nunca nos dá um token para anexar. |
| **Anexar no envio** | Toda mensagem direta (inclusive mensagens de protocolo, como apagar ou editar) carrega um `<tctoken>` para a stanza inteira — todos os dispositivos do destinatário — quando há um token vivo do contato registrado (janela deslizante de 28 dias), pela chave LID do contato. Sem ele, carrega um `<cstoken>`. Nada é buscado nem esperado antes do envio. |
| **Anexar no reenvio** | Um dispositivo que não conseguiu ler uma mensagem a pede de novo. Em uma sessão SMS o reenvio leva um `<tctoken>` ou um `<cstoken>`, pela mesma regra da primeira cópia: sem nenhum dos dois o servidor pode recusá-lo com `463`, e a mensagem continua sem ser lida naquele dispositivo. O reenvio de um dispositivo conectado não leva nenhum. |
| **Emitindo o nosso** | Depois que uma DM sai, a biblioteca envia `<iq type='set' xmlns='privacy'>` emitindo o nosso token para o contato, no LID dele — na primeira vez, e depois uma vez por janela de 7 dias, com deduplicação em voo e sem esperar resposta. Só o horário da emissão é guardado; a resposta não traz token. |
| **Notificação recebida** | Quando um contato emite um token para nós, o WhatsApp envia um `<notification type='privacy_token'>`. A biblioteca o guarda sob o LID do contato (`sender_lid`, ou o LID de `from`), sem nunca substituir um mais novo. Em uma sessão SMS, um token que não diz a própria hora tem a idade da notificação. |
| **Reemissão por mudança de identidade** | Quando o servidor avisa que a chave de identidade de um contato mudou (uma notificação `encrypt` com `<identity>`), a biblioteca descarta todas as sessões e identidades guardadas daquele contato, reemite o nosso token com o horário da última emissão e dispara `identity_change`. |
| **Recuperação do erro 463** | Se um envio falha com o erro 463, a biblioteca emite o nosso token, espera a resposta do servidor e, se houver um token daquele contato registrado, envia a mesma stanza mais uma vez com um id novo e com esse token. Sem nenhum registrado, ou se for recusado de novo, o envio rejeita com status `463`. |
| **Expiração** | Os tokens usam uma janela deslizante de 4 buckets (4 × 7 dias = TTL de 28 dias). Um token expirado não é mais anexado; a limpeza diária remove a entrada quando a nossa própria emissão para aquele contato também expirou. |

O armazenamento do token usa o **JID LID** do contato (ex.: `112345678901234@lid`) como chave — nunca o JID do número de telefone — seguindo a convenção interna do WhatsApp.

**cstoken — o recurso alternativo.** Quando não há `<tctoken>` para um destinatário, o cliente genuíno anexa um `<cstoken>`. Ao contrário do tctoken, ele não é concedido por contato; é calculado localmente:

```
cstoken = HMAC-SHA256(nctSalt, LID-do-destinatário)
```

O `nctSalt` é um segredo de 32 bytes da conta inteira e pertence ao telefone. É preciso conhecer o LID do destinatário; sem ele, nenhum `<cstoken>` é enviado.

| Sessão | De onde vem o salt |
|---|---|
| **SMS (o telefone)** | Criado pela biblioteca no primeiro login e guardado no arquivo da sessão, então o cstoken sai desde a primeira mensagem. Nunca muda, e uma sessão criada por uma versão antiga ganha o seu no próximo login. Os dispositivos conectados o recebem com o histórico de uma nova conexão e uma vez pelo app state. Esse histórico também leva os tctokens guardados para as suas conversas. |
| **QR / código de pareamento (um dispositivo conectado)** | Recebido do telefone, pelo app state ou em uma sincronização de histórico. Nunca é criado aqui: até ele chegar, nenhum cstoken é enviado. `nct_salt` (`{ bytes }`) dispara quando ele chega pelo app state. |

Em uma sessão SMS o servidor decide pelas AB props da conta: `24941` em `0` desliga os cstokens, `24915` em `0` desliga a entrega do salt pelo app state, e `26897` é de quanto em quanto tempo, em segundos, ele é entregue de novo. Se uma mensagem é recusada com o erro 479 só enquanto leva um cstoken, ela é enviada mais uma vez sem ele, e nenhum cstoken sai até o programa reiniciar.

Como o resto desta seção, é totalmente automático — não há nada para chamar.

<a id="account-restriction"></a>

### Quando o 463 Significa que a Conta Está Restrita

Um `463` tem duas causas que parecem idênticas na rede, e distingui-las importa porque só uma delas vale a pena tentar de novo.

- **Nenhum token de privacidade para aquele contato específico.** A biblioteca emite o nosso e reenvia uma vez se tiver um token dele; senão, o envio rejeita.
- **A conta está restrita.** O WhatsApp decidiu que você está iniciando conversas demais com pessoas que nunca respondem, e recusa *todas* as novas conversas até a restrição expirar. As conversas existentes continuam funcionando, e é por isso que a conta parece saudável no resto. Nenhuma nova tentativa ajuda — e enviar mais conta como mais abordagens, o que aumenta a duração.

A expiração nunca é enviada a um cliente que não perguntou. O `fetchReachoutTimelock()` é a única forma de descobri-la:

```js
const r = await client.fetchReachoutTimelock()

if (r.active) {
  console.log('restricted:', r.reason)
  console.log('ends at:   ', r.endsAtDate.toISOString())
  console.log('remaining: ', r.remaining)      // '04:59:20'
} else {
  console.log('not restricted')
}
```

```js
{
  active:          true,
  remaining:       '04:59:20',   // HH:MM:SS, hours not wrapped at 24
  remainingMs:     17960000,
  endsAt:          1800018000000,
  endsAtDate:      Date,
  enforcementType: 'BIZ_QUALITY',
  reason:          'too many people you messaged blocked or reported you',
  expiryUnknown:   false,        // true when the server withheld the end time; endsAt is then a guess, one minute ahead, and
                                 // active stays true until the server says otherwise
  checkedAt:       1800000040000
}
```

O `getReachoutTimelock()` retorna o mesmo formato a partir do que foi aprendido por último, sem perguntar de novo — a contagem regressiva é recalculada a cada chamada, então é o que uma exibição de uma vez por segundo lê.

**Você raramente precisa chamar qualquer um dos dois.** Um envio recusado com 463 dispara uma verificação por conta própria (limitada a uma por minuto), e o servidor envia uma atualização tanto quando uma restrição começa quanto quando ela é levantada:

```js
client.on('account_restriction', (r) => {
  if (r.active) console.log('restricted for', r.remaining, '—', r.reason)
  else          console.log('restriction lifted')
})
```

`r.source` é `'notification'` quando o servidor anunciou e `'query'` quando fomos nós que perguntamos.

Uma consulta que responde "não ativa" não substitui uma restrição que o servidor enviou com um fim que ainda não passou: logo após um registro novo as duas já discordaram em 40 ms, com a notificação primeiro. Uma notificação que a levanta, ou o próprio fim, ainda a encerra.

### Vinculando um companion com a conta restrita

A mesma restrição também recusa vincular um companion: o IQ pair-device volta como `<error code="463" text="account_reachout_restricted"/>`, às vezes enquanto o `fetchReachoutTimelock()` diz que não está ativa. A aprovação continua rejeitando com `PRIMARY_LINK_IQ_REJECTED`, agora com o erro do servidor em `err.serverError` (`{ code: 463, text: 'account_reachout_restricted' }`), e o cliente se lembra disso:

```js
client.on('linking_restriction', (r) => {
  if (r.active) console.log('linking refused (463)', r.endsAt ? 'until ' + new Date(r.endsAt).toISOString() : 'end unknown')
  else          console.log('linking allowed again')
})

const r = client.getLinkingRestriction()
// { active: true, endsAt: null, code: 463, text: 'account_reachout_restricted', observedAt: 1800000040000 }
```

A recusa não traz horário de fim, então `endsAt` só é preenchido quando o servidor envia a restrição de abordagem com um. O estado vive na memória e termina com um pair-device aceito ou com uma notificação que levanta a restrição.

> [!NOTE]
> Uma primeira restrição costuma durar cerca de cinco horas. As repetições ficam mais longas. Nada
> do lado do cliente a encurta; a única coisa que ajuda é não enviar mais
> primeiras mensagens sem resposta enquanto ela estiver ativa.

> [!NOTE]
> **Este transporte responde em uma de duas codificações**, e a resposta diz qual:
> JSON, ou Argo — a codificação binária compacta da Meta para GraphQL. As duas são lidas.
> O WhatsApp envia Argo com a flag autodescritiva ligada, então ele carrega os próprios
> nomes de campo e decodifica sem o schema GraphQL contra o qual a consulta foi
> escrita.
>
> Não adicione um atributo `format` à consulta na esperança de controlar isso — isso
> foi tentado contra um servidor ao vivo, que respondeu descartando a stanza
> inteira e não respondendo nada.
>
> Alguns servidores respondem de forma seca — um simples `false` ou `true` em vez do objeto
> com a expiração dentro. `false` é entendido como "sem restrição", porque é uma
> resposta definitiva e não uma ausente. `true` marca `active` com
> `expiryUnknown: true`, já que diz que há uma restrição mas não quando ela
> termina; a contagem regressiva vem então do anúncio.
>
> Uma resposta que não é nenhum dos dois — `null`, ou qualquer coisa que não diga nada —
> lança erro com o valor decodificado em `err.mexDecoded`, em vez de ser reportada
> como "sem restrição". Um "tudo certo" inventado a partir de uma resposta que nunca deu um
> faria você enviar mais mensagens e prolongar exatamente a restrição sobre a qual você estava
> perguntando.
>
> O evento `account_restriction` não depende de nada disso. O servidor
> *anuncia* uma restrição começando e sendo levantada, e esses anúncios carregam
> a contagem regressiva. Mantenha um listener ligado e você fica sabendo de qualquer jeito.

### O que É Automático e o que Você Precisa Fazer

**Tudo na coluna "Automático" não exige nenhuma linha de código sua.**

| Recurso | Automático | Observações |
|---|---|---|
| Baixar o blob de histórico do CDN | ✅ | |
| Descriptografar o blob de histórico (AES-256-CBC + HKDF) | ✅ | |
| Descomprimir zlib | ✅ | |
| Decodificar protobuf (WAProto v2.3000.x) | ✅ | Números de campo verificados contra o proto oficial |
| Persistir conversas / contatos / nomes de exibição | ✅ | Gravado em `<phone>.history.json` |
| Persistir metadados de mensagens | ✅ | Gravado em `<phone>.messages.json` |
| Persistir chaves de sincronização do app-state | ✅ | Gravado em `<phone>.appStateKeys.json` |
| Sincronizar o app state quando o servidor avisa que mudou | ✅ | Fixados, arquivados, silenciados, favoritos, nomes de contato |
| Verificar os MACs do app-state e o hash LT | ✅ | Uma coleção que sai de sincronia é relida de um snapshot |
| Persistir as versões do app-state entre reinícios | ✅ | Gravado em `<phone>.appState.json` |
| Semear tcTokens na memória ao conectar | ✅ | Evita o erro 463 no primeiro envio após a reconexão |
| Anexar o tcToken a toda DM de saída | ✅ | |
| Emitir tcTokens novos após cada envio | ✅ | Uma vez por janela de 7 dias por contato |
| Tratar notificações `privacy_token` recebidas | ✅ | |
| Reemitir o tcToken após mudança de identidade do par | ✅ | |
| Recuperar-se do erro 463 com nova tentativa automática | ✅ | |
| Verificar restrição de conta após um 463 | ✅ | Limitado a uma vez por minuto |
| Acompanhar início / fim de restrição enviado pelo servidor | ✅ | Emitido como `account_restriction` |
| Preencher os mapas LID↔PN em memória | ✅ | |
| Escutar o evento `history_sync` | 🔵 Opcional | Só se o seu app precisa reagir aos dados de histórico |
| Ler `<phone>.history.json` | 🔵 Opcional | Só se o seu app precisa dos dados de conversa/contato em repouso |
| Ler `<phone>.messages.json` | 🔵 Opcional | Só se o seu app indexa mensagens |

**Integração mínima funcional — sincronização de histórico, tcTokens e defesa contra o erro 463 todos ativos com zero código extra:**

```js
const { WhalibmobClient } = require('whalibmob')
const os   = require('os')
const path = require('path')

const client = new WhalibmobClient({
  sessionDir: path.join(os.homedir(), '.waSession')
})
client.on('error', err => console.error('error:', err.message))

// History sync, tcToken seeding, error-463 defense, and all disk persistence
// happen automatically. Add the listeners below only if your app needs the data.

client.on('history_sync', result => {
  // Optional — fires once per chunk (multiple times on first connect)
  console.log('[', result.syncTypeName, ']',
    result.chats.length, 'chats,',
    result.contacts.length, 'contacts')
})

client.on('history_sync_error', ({ err }) => {
  // Optional — log failures (library continues working even if a chunk fails)
  console.error('History chunk failed:', err.message)
})

// init() for a registered number; connectWeb() for a linked one, which is
// the only kind that receives history
client.connectWeb('919634847671').catch(err => console.error(err.message))
```


## Recebendo Mídia

Quando uma mensagem de mídia chega, o `msg.decoded` carrega a localização no CDN e a
`mediaKey` sob a qual o arquivo está criptografado. O `client.downloadMedia()` o busca e
devolve os bytes em texto claro:

```js
const fs = require('fs')

const EXT = { image: '.jpg', video: '.mp4', audio: '.ogg', voice: '.ogg',
              sticker: '.webp', document: '' }

client.on('message', async (msg) => {
  const d = msg.decoded
  if (!d || !d.mediaKey) return

  try {
    const bytes = await client.downloadMedia(d)
    const name  = d.fileName || (msg.id + (EXT[d.type] || ''))
    fs.writeFileSync(name, bytes)
    console.log('saved', d.type, 'to', name)
  } catch (e) {
    console.error('media download failed:', e.message)
  }
})
```

Funciona igual nos dois modos, e esse é justamente o ponto: o CDN aplica uma
verificação de navegador tanto na **descida** quanto na subida, então um companion também precisa
se identificar como tal aqui. Fazer isso na mão significa saber disso, e
saber de qual nome de chave HKDF cada tipo de mídia deriva — uma mensagem de voz deriva
das chaves de áudio, um GIF das de vídeo e uma figurinha das de imagem, e não das próprias. Erre qualquer um dos dois
e o download é recusado ou a descriptografia produz lixo.

O objeto de mensagem inteiro é aceito tanto quanto a metade `decoded` dele, então
`client.downloadMedia(msg)` faz a mesma coisa.

**Verificando o arquivo**

Três coisas são conferidas, e todas as três por padrão — a mensagem diz o que o
arquivo deve ser, então não há motivo para acreditar na palavra do CDN:

| conferência | o que cobre |
|---|---|
| `fileEncSha256` | o blob como chegou, antes de gastar qualquer trabalho descriptografando |
| o MAC | o texto cifrado, sob uma chave derivada da `mediaKey` — este é o que autentica |
| `fileSha256` | o arquivo descriptografado |

```js
const bytes = await client.downloadMedia(d)                    // as três
const raw   = await client.downloadMedia(d, { verify: false }) // só o MAC
```

`verify: false` pula os dois digests para quem quer os bytes sejam eles quais
forem. O MAC é conferido de todo jeito e nunca é opcional.

**Miniaturas de pré-visualização de link**

Uma mensagem de texto que citou um link carrega a pré-visualização que o cliente
do remetente montou. A imagem pequena embutida já vem na mensagem como
`jpegThumbnail` e não precisa de download. A de tamanho real é um arquivo de
mídia por si só — `directPath` próprio, `mediaKey` própria, criptografada sob um
nome de chave próprio — então `downloadMedia` não a alcança:

```js
if (d.thumbnail) {
  const preview = await client.downloadThumbnail(d)
  // d.title, d.description e d.matchedText são o resto da pré-visualização
}
```

**O que acontece por baixo**

1. O blob criptografado é buscado em `url`, ou em `directPath` quando a
   mensagem não carrega uma URL absoluta.
2. O HKDF-SHA256 expande a `mediaKey` em um IV, uma chave de cifra e uma chave de MAC, usando
   a string de info daquele tipo de mídia.
3. O HMAC-SHA256 de 10 bytes no final é verificado, e então o AES-256-CBC descriptografa o
   resto.

O `downloadMedia` lança erro com o motivo em vez de retornar vazio: uma mensagem
sem mídia, sem localização no CDN, com um tipo não suportado, ou um arquivo que não
corresponde à mensagem — todos dizem isso.

### Visualização Única e Mensagens Temporárias

Algumas mensagens chegam dentro de um envelope. Uma foto enviada como
**visualização única** é um `ImageMessage` comum embrulhado em um
`ViewOnceMessage`; a mesma foto em uma conversa com **mensagens temporárias**
ligadas é um embrulhado em um `EphemeralMessage`. Nada muda na foto — o envelope
apenas registra como ela foi enviada.

O decodificador abre esses envelopes, então nada de especial é preciso do seu
lado. O `msg.decoded` é a foto, e o `downloadMedia()` funciona nela exatamente
como em qualquer outra:

```js
client.on('message', async (msg) => {
  const d = msg.decoded
  if (!d || !d.mediaKey) return

  if (d.viewOnce)  console.log('enviada como visualização única')
  if (d.ephemeral) console.log('de uma conversa temporária')

  const bytes = await client.downloadMedia(d)   // a mesma chamada, embrulhada ou não
})
```

Três marcadores dizem como a mensagem foi enviada, e ficam ausentes caso contrário:

| marcador | significado |
|---|---|
| `d.viewOnce` | enviada como visualização única — `ViewOnceMessage`, `ViewOnceMessageV2`, a extensão V2 que um áudio de voz usa, ou uma marca na própria mensagem |
| `d.ephemeral` | de uma conversa com mensagens temporárias ligadas |
| `d.edited` | o novo texto de uma mensagem editada — o conteúdo é a mensagem `protocol` que o carrega |

Eles se acumulam. Uma foto de visualização única em uma conversa temporária carrega os dois:

```js
if (d.viewOnce && d.ephemeral) { /* … */ }
```

Documentos enviados com legenda (`DocumentWithCaptionMessage`) são desembrulhados
da mesma forma e decodificam como um `document` comum, sem marcador próprio.

> [!NOTE]
> Abrir o envelope é o que torna essa mídia alcançável. Antes disso, uma foto de
> visualização única decodificava como `{ type: 'unknown' }` — sem `mediaKey`,
> sem `directPath` — e não havia nada para o `downloadMedia()` buscar.

Nada disso muda quando a mensagem veio pela sincronização de histórico, ou quando
é uma das suas devolvida a este dispositivo a partir de outro: esses envelopes se
aninham, e são desembrulhados até a mensagem lá dentro.

### Quando o Arquivo Sumiu do CDN

A mídia não é transportada dentro da mensagem — a mensagem carrega uma URL, um hash e
a chave, e os bytes ficam no CDN do WhatsApp por tempo limitado. Um download que
responde **404** ou **410** não tem mais nada para buscar. Isso é mais comum em
mensagens que chegam pela sincronização de histórico bem depois de terem sido enviadas.

O celular do remetente ainda tem o original, e pode ser solicitado a enviá-lo de novo:

```js
const waiting = new Map()   // message id -> decoded message

client.on('media_retry', async (notification) => {
  const d = waiting.get(notification.messageId)
  if (!d) return
  waiting.delete(notification.messageId)

  const result = client.decryptMediaRetry(notification, d.mediaKey)
  if (result.ok) {
    // fresh location — download it the usual way, without the old url
    const bytes = await client.downloadMedia({ ...d, url: null, directPath: result.directPath })
  } else {
    // the phone no longer has it either; nothing further to try
  }
})

client.on('message', async (msg) => {
  const d = msg.decoded
  if (!d || !d.mediaKey) return
  try {
    await client.downloadMedia(d)
  } catch (err) {
    if (!/404|410/.test(err.message)) return
    waiting.set(msg.id, d)
    await client.requestMediaRetry({
      id:          msg.id,
      chatJid:     msg.chat,
      fromMe:      msg.fromMe,
      // groups only — the member who sent it
      participant: msg.isGroup ? msg.participant : undefined
    }, d.mediaKey)
  }
})
```

O `requestMediaRetry` resolve assim que a requisição está na rede; a resposta
chega depois no evento `media_retry`, e é por isso que as duas metades são
escritas separadamente. Guarde a `mediaKey` — a resposta é criptografada sob uma chave
derivada dela, e sem ela a nova localização não pode ser lida.

Essa derivação também é o que torna a requisição segura de enviar: ela prova que quem
pediu foi um destinatário da mensagem, e não alguém que apenas conhece um
id de mensagem, então nenhum celular pode ser levado a reenviar um arquivo sob demanda.

## Enviando Mensagens

### Mensagem de Texto

```js
await client.sendText('919634847671', 'Hello!')
```

### Citar Mensagem

Para a resposta com citação mais simples, use [`sendReply`](#resposta-com-citação). Se você precisa de controle de baixo nível (ex.: citar uma mensagem que não é de texto), passe um objeto `contextInfo` diretamente para o `sendText`:

```js
// low-level: pass contextInfo manually inside sendText options
await client.sendText(
  '919634847671@s.whatsapp.net',
  'This is a reply',
  {
    contextInfo: {
      quotedMessageId: 'ABCDEF123456',          // ID of the quoted message
      participant:     '919634847671@s.whatsapp.net',  // sender of the quoted message
      remoteJid:       '919634847671@s.whatsapp.net',  // chat JID
    }
  }
)
```

### Mencionar Usuário

```js
await client.sendText(
  '120363000000000000@g.us',
  '@919634847671 hello!',
  { mentions: ['919634847671@s.whatsapp.net'] }
)
```

### Mensagem de Reação

```js
// react to a message
await client.sendReaction('919634847671', 'MSGID123', '👍')

// remove a reaction — pass empty string
await client.sendReaction('919634847671', 'MSGID123', '')

// react to a message you sent yourself
await client.sendReaction('919634847671', 'MSGID123', '👍', { fromMe: true })

// in a group, name who sent the message
await client.sendReaction('120363000000000000@g.us', 'MSGID123', '👍', { participant: msg.participant })
```

### Editar Mensagem

> [!NOTE]
> A edição só é possível dentro de 15 minutos após o envio original.

```js
await client.editMessage(
  'MSGID123',                           // original message ID
  '919634847671@s.whatsapp.net',
  'Corrected text here'
)
```

Uma edição é uma mensagem própria que nomeia a original, então o `id` retornado é o da edição. Para editar de novo, ou apagar a mensagem, passe o id original. `opts.mentions` funciona como em `sendText`.

A edição feita por outra pessoa chega como `{ type: 'protocol', subtype: 'message_edit' }`, com a original em `decoded.key.id` e o texto novo em `decoded.editedMessage.text`.

### Apagar Mensagem

```js
// this session's own record only: nothing is sent, and your phone keeps the
// message; use deleteMessageForMe() to delete it on your devices
await client.deleteMessage('MSGID123', '919634847671', true, false)

// delete for everyone (revoke)
await client.deleteMessage('MSGID123', '919634847671', true, true)

// as a group admin, somebody else's message: name who sent it
await client.deleteMessage('MSGID123', '120363000000000000@g.us', false, true, { participant: msg.participant })
```

### Encaminhar Mensagem

Encaminhe texto ou uma mensagem de mídia completa (imagem, vídeo, áudio, documento, figurinha) sem
reenviar o arquivo.  Passe um objeto de mensagem decodificado vindo do evento `message` para encaminhar qualquer tipo de mídia.
Qualquer outro tipo (localização, contato, enquete…) não é encaminhado: o texto
`[forwarded <type> message]` é enviado no lugar.

```js
// Forward text
await client.forwardMessage('919634847671', 'text to forward')

// Forward any received media message (full media, no re-upload)
client.on('message', async (msg) => {
  if (msg.decoded && msg.decoded.mediaKey) {
    await client.forwardMessage('919634847671', msg)
  }
})
```

### Enquete

Envia uma enquete do WhatsApp.  `selectableCount` é quantas opções um votante pode escolher (0 = qualquer quantidade).

```js
const { id, encKey } = await client.sendPoll(
  '919634847671@s.whatsapp.net',
  'Best language?',
  ['JavaScript', 'Python', 'Rust'],
  1            // voters may pick 1 option (0 = unlimited)
)
// encKey (Buffer de 32 bytes) é o que lê os votos — guarde-o
// (também retornado como `messageSecret`, o nome que o protocolo usa)
```

**Lendo os votos**

Um voto chega como uma mensagem própria e a cédula dentro dele é criptografada,
então nada sobre quem escolheu o quê fica visível na stanza. `decryptPollVote()`
a abre com o `encKey` da enquete:

```js
const options = ['JavaScript', 'Python', 'Rust']

client.on('message', (msg) => {
  if (msg.decoded?.type !== 'pollVote') return
  if (msg.decoded.pollKey.id !== id) return      // um voto em outra enquete

  const { selected, votedAt } = client.decryptPollVote(msg, { encKey, options })
  console.log(msg.participant, 'votou em', selected)   // [ 'Rust' ]
})
```

Passe `options` e as escolhas voltam como texto. Sem elas você recebe
`selectedHashes` — o SHA-256 de cada opção escolhida, que é como a cédula as
nomeia na rede — e faz a correspondência você mesmo.

A chave é derivada do id da enquete, de quem a enviou e de quem votou, então um
voto na enquete de outra pessoa precisa do `encKey` dela, que só chega se ela
enviou a enquete para você: leia-o em `msg.decoded.encKey` na própria mensagem
da enquete.

O `encKey` pode ser omitido. O cliente guarda o segredo de toda enquete que envia,
recebe ou obtém em uma sincronização de histórico, e o encontra pela chave da enquete
no voto, então `client.decryptPollVote(msg, { options })` basta. `decryptSecretMessage()`,
`decryptReaction()` e os demais fazem o mesmo, e `client.getMessageSecret(chat,
sender, id)` devolve um segredo guardado.

### Votar em uma Enquete

```js
// poll: a poll message you received (or one you sent with sendPoll)
client.on('message', async (msg) => {
  if (msg.decoded?.type !== 'poll') return
  await client.sendPollVote(msg.chat, {
    id:     msg.id,
    sender: msg.participant || msg.from,   // who sent the poll
    encKey: msg.decoded.encKey             // the poll's message secret
  }, ['Rust'])                             // option texts; [] clears your vote
})

// a poll you sent yourself
const poll = await client.sendPoll(jid, 'Language?', ['Rust', 'Go'], 1)
await client.sendPollVote(jid, { id: poll.id, fromMe: true, encKey: poll.encKey }, ['Go'])
```

O voto é criptografado sob o segredo da enquete, por isso o `encKey` é obrigatório: não há como votar em uma enquete cuja mensagem você nunca recebeu. Em um grupo o voto cita o autor da enquete, e é por isso que `sender` é necessário para a enquete de outra pessoa.

### Evento

```js
const { id, messageSecret } = await client.sendEvent('120363000000000000@g.us', {
  name:        'Dinner',
  startTime:   new Date('2027-05-01T18:00'),   // or seconds since 1970
  endTime:     new Date('2027-05-01T21:00'),
  description: 'Bring something sweet',
  location:    { name: 'Our place', latitude: 44.43, longitude: 26.10 },
  call:        'video',                        // makes a call link; or joinLink: 'https://…'
  reminder:    900,                            // seconds before it starts
  extraGuestsAllowed: true
})

// answer somebody else's event: 'going', 'not_going' or 'maybe'
client.on('message', async (msg) => {
  if (msg.decoded?.type !== 'event') return
  await client.sendEventResponse(msg.chat, { id: msg.id, sender: msg.participant || msg.from }, 'going', { extraGuests: 1 })
})

// change an event of yours: give every detail again; canceled: true calls it off
await client.editEvent('120363000000000000@g.us', { id }, {
  name: 'Dinner', startTime: new Date('2027-05-01T19:00'), canceled: false
})
```

As respostas são seladas sob o segredo do evento. O cliente guarda o segredo de
todo evento que envia ou recebe, então `client.decryptEventResponse(msg)` as abre
sem ele; `messageSecret` está ali para quem guarda o seu próprio.

### Listas de Transmissão

Para um número registrado aqui. Uma mensagem vai para a lista, e cada pessoa nela
a recebe na própria conversa com este número.

```js
const list = await client.createBroadcastList(['919634847671', '40712345678'], { name: 'Family' })
console.log(list.jid, list.recipients, list.left)   // left: those who are not on WhatsApp

// any send method takes the list's jid
await client.sendText(list.jid, 'Happy New Year!')
await client.sendImage(list.jid, './photo.jpg', { caption: 'Look at this' })

await client.getBroadcastLists()                                       // { fromServer: true } asks the server too
await client.updateBroadcastList(list.jid, { add: ['40700000000'], remove: ['919634847671'], name: 'Friends' })
await client.deleteBroadcastList(list.jid)

const { messagesLeft, totalLimit, resetAt } = await client.getBroadcastQuota()
```

Uma lista tem até 256 pessoas. O WhatsApp só entrega a quem tem este número salvo,
e conta as mensagens: quando o servidor tem a cota do mês em zero, enviar a uma
lista lança um erro com status 429. Uma mensagem da lista de outra pessoa vem de
`<id>@broadcast`; responda a `msg.participant`, não a `msg.chat`.

### Fixar uma Mensagem

```js
// pin for everyone, for 7 days (the default); 86400 and 2592000 are the other choices
await client.pinMessage(jid, { id: 'MSGID123', fromMe: true }, { durationSecs: 604800 })

// in a group, somebody else's message needs its sender
await client.pinMessage(groupJid, { id: 'MSGID456', fromMe: false, participant: '919634847671@s.whatsapp.net' })

await client.unpinMessage(jid, { id: 'MSGID123', fromMe: true })
```

Uma fixação recebida é decodificada como `{ type: 'pinInChat', pinned, targetKey }`, e um "manter na conversa" em uma mensagem temporária como `{ type: 'keepInChat', kept, targetKey }`.

### Reações, Comentários, Respostas a Eventos e Edições Criptografadas

Algumas mensagens agem sobre outra mensagem e são criptografadas sob o segredo *daquela* mensagem, em vez de irem às claras: uma reação ou um comentário em um grupo de avisos de comunidade, uma resposta a um evento, uma edição criptografada. Elas são decodificadas como `encReaction`, `encComment`, `encEventResponse` e `secretEncrypted`, cada uma com um `targetKey` que nomeia a mensagem à qual pertence.

Para ler uma delas você precisa do segredo da mensagem alvo. O cliente guarda o segredo de toda mensagem que recebe, então `{ messageSecret }` pode ser omitido e ele é procurado. Para guardá-los você mesmo, ele vem no alvo quando este chega, como `decoded.messageSecret`; guarde-o pelo id da mensagem:

```js
const secrets = new Map()   // message id -> 32-byte secret

client.on('message', (msg) => {
  const d = msg.decoded
  if (!d) return
  if (d.messageSecret) secrets.set(msg.id, d.messageSecret)

  const secret = d.targetKey && secrets.get(d.targetKey.id)
  if (!secret) return

  if (d.type === 'encReaction') {
    const r = client.decryptReaction(msg, { messageSecret: secret })
    console.log(msg.participant, 'reacted', r.text)             // '' means the reaction was removed
  } else if (d.type === 'encComment') {
    const c = client.decryptComment(msg, { messageSecret: secret })
    console.log('comment:', c.decoded?.text)
  } else if (d.type === 'encEventResponse') {
    const e = client.decryptEventResponse(msg, { messageSecret: secret })
    console.log(e.response)                                     // 'going' | 'not_going' | 'maybe'
  } else if (d.type === 'secretEncrypted') {
    const e = client.decryptSecretMessage(msg, { messageSecret: secret })
    console.log(e.secretType, e.decoded?.text)                  // 'Message Edit', the new text
  }
})
```

Todo resultado traz também `plaintext`, o protobuf que estava dentro, para o que o decodificador embutido não nomeia. A chave depende de quem enviou o alvo e de quem enviou o complemento; os dois são lidos da mensagem, e `opts.targetSender` / `opts.sender` os substituem quando você sabe melhor. Um segredo errado ou um remetente errado lança um erro em vez de devolver lixo.

### Enviar uma Mensagem que Você Codificou

Para um tipo de mensagem para o qual esta biblioteca não tem método, codifique você mesmo o protobuf `Message` e entregue os bytes. Ela é criptografada e entregue exatamente como os envios embutidos.

```js
// messageBytes: an encoded WhatsApp `Message`, from your own protobuf tooling
await client.sendRawMessage(jid, messageBytes)                                   // a text-like message
await client.sendRawMessage(jid, messageBytes, { type: 'media', mediaType: 'image' })
await client.sendRawMessage(jid, messageBytes, { type: 'poll', pollType: 'creation' })
```

As opções descrevem o que a stanza diz às claras, que o servidor lê sem descriptografar nada: `type` (`text`, `media`, `poll`, `event`, `reaction`), `mediaType` para mídia (`image`, `video`, `audio`, `ptt`, `document`, `sticker`, `gif`, `vcard`…), `pollType`, `eventType`, `edit` (`'1'` edição, `'2'` fixação, `'7'` revogação, `'8'` revogação por admin) e `hide` (não mostrar nada se não puder ser descriptografada). Uma mensagem que diz uma coisa na stanza e outra por dentro pode ser descartada pelo destinatário, então faça as duas coincidirem.

### Nós Extras na Stanza (`additionalNodes`)

Os métodos de envio aceitam `additionalNodes` nas opções (`forwardMessage()`, `pinMessage()` e os métodos de canal não aceitam): filhos extras colocados na stanza `<message>` depois do conteúdo criptografado. Eles viajam às claras, ao lado do texto cifrado, então o servidor e o aplicativo do destinatário os leem sem descriptografar nada. Use-os para um nó de que o WhatsApp precisa e que esta biblioteca não adiciona sozinha.

```js
// O pacote exporta o módulo BinaryNode; a classe está dentro dele.
const { BinaryNode } = require('whalibmob').BinaryNode

// Um BinaryNode…
await client.sendText(jid, 'salut', {
  additionalNodes: [new BinaryNode('meta', { appdata: 'default' }, null)]
})

// …ou um objeto simples { tag, attrs, content }, aninhado o quanto for preciso
await client.sendRawMessage(jid, messageBytes, {
  additionalNodes: [{
    tag: 'biz', attrs: {},
    content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' },
      content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }]
  }]
})
```

- Funciona em conversas diretas, grupos e status, e em cada nova tentativa da mesma mensagem.
- Os valores dos atributos são strings; números e booleanos viram strings, e atributos `null`/`undefined` são deixados de fora.
- `content` é uma string, bytes, um nó ou uma lista de nós.
- Um nó malformado (sem tag, um objeto como valor de atributo, …) lança um `TypeError` antes de qualquer coisa ser enviada.
- `sendInteractive` já adiciona o nó `<biz>` de que seus botões precisam; os seus nós vão depois dele.

Um nó que o servidor não espera pode fazer a mensagem ser rejeitada, ou entregue mas não mostrada, sem erro do seu lado. Adicione somente nós que você sabe que o aplicativo oficial envia.

### Resposta com Citação

Envia uma mensagem de texto que cita (responde a) uma mensagem anterior específica. O destinatário vê a mensagem original destacada acima da sua resposta.

```js
// DM: senderJid is the same as the chat JID
await client.sendReply(
  '919634847671@s.whatsapp.net',  // chat JID
  '3EB0XXXXXXXX',                 // ID of the quoted message
  '919634847671@s.whatsapp.net',  // sender of the quoted message (same as chat for DMs)
  'Got it, thanks!',              // your reply text
  { quoted: msg }                 // the message event: what the quote shows
)

// Group: senderJid is the group member who sent the quoted message
await client.sendReply(
  '120363000000000000@g.us',      // group JID
  '3EB0XXXXXXXX',                 // ID of the quoted message
  '919634847671@s.whatsapp.net',  // who sent the original message
  'Agreed!'
)
```

Você pode obter o `id` de uma mensagem recebida em `msg.id` dentro do evento `message`.
`quoted` aceita o evento, o `decoded` dele, um texto ou uma `Message` codificada. Uma
mensagem sua recente é encontrada pelo id; para as demais, sem o `quoted` a citação
vai sem conteúdo. Uma visualização única é sempre citada sem o conteúdo dela.

### Mensagem de Localização

Envia um pino de localização GPS. `name` e `address` são rótulos opcionais mostrados abaixo da prévia do mapa.

```js
// minimal — lat/lon only
await client.sendLocation('919634847671', 48.8566, 2.3522)

// with name and address
await client.sendLocation('919634847671', 48.8566, 2.3522, {
  name:    'Eiffel Tower',
  address: 'Champ de Mars, 5 Av. Anatole France, Paris'
})

// to a group
await client.sendLocation('120363000000000000@g.us', 51.5074, -0.1278, {
  name: 'London'
})

// with a map image for the bubble — WhatsApp draws a blank card without one
await client.sendLocation('919634847671', 48.8566, 2.3522, {
  name: 'Eiffel Tower',
  thumbnail: jpegBuffer
})
```

### Mensagem de Contato (vCard)

Envia um cartão de contato usando o formato padrão vCard v3. O destinatário pode salvar o contato direto do WhatsApp.

```js
const vcard = [
  'BEGIN:VCARD',
  'VERSION:3.0',
  'FN:Alice Smith',
  'TEL;TYPE=CELL:+919634847671',
  'EMAIL:alice@example.com',
  'END:VCARD'
].join('\n')

await client.sendContact('919634847671', 'Alice Smith', vcard)
```

### Link de Chamada

Pede ao WhatsApp um link que permite alguém entrar em uma chamada tocando nele, em vez de
ser chamado. Retorna o token, o link compartilhável e o tipo de mídia.

```js
const { link } = await client.createCallLink('video')
// https://call.whatsapp.com/video/XXXXXXXX

// audio is the default
const audio = await client.createCallLink()

// schedule it — startTime is seconds since the epoch
await client.createCallLink('video', { startTime: 1800000000 })

// create it and send it in one step
await client.sendCallLink('919634847671', 'video', {
  text: 'Join me here:'
})
```

### Mensagens Interativas: Botões, Listas, Carrosséis

Funcionam igual em um número registrado por SMS e em uma sessão vinculada. A
página completa, com os comandos da CLI, está em inglês em
[docs/interactive-buttons.md](docs/interactive-buttons.md).

| O que | API Node | CLI `wa` |
|-------|----------|----------|
| Cartão com botões (até 10 respostas rápidas, ou até 3 de outros tipos) | `sendInteractive` | `/button` |
| Menu de lista | `sendList` | `/list` |
| Cartões lado a lado (1 a 10, cada um com imagem ou vídeo) | `sendCarousel` | `/carousel` |
| Mensagem de botões antiga (até 3) | `sendButtons` | `/legacybuttons` |
| Modelo com botões de resposta, link e chamada (até 3) | `sendTemplate` | `/template` |
| Responder a um fluxo | `sendInteractiveResponse` | `/flowreply` |
| Ler o que foi tocado | `getInteractiveResponse` | mostrado pelo shell |

```js
await client.sendInteractive('919634847671', {
  body:   'Confira!',
  footer: 'whalibmob',
  header: { title: 'Oferta', image: './banner.jpg' },   // opcional; caminho ou Buffer
  buttons: [
    { type: 'cta_url',  text: 'Abrir site', url: 'https://example.com' },
    { type: 'cta_call', text: 'Ligar',      phoneNumber: '15551234567' },
    { type: 'cta_copy', text: 'Copiar',     code: 'PROMO2026' }
  ]
})

await client.sendList('919634847671', {
  body:       'O que você deseja?',
  buttonText: 'Ver o menu',
  sections: [
    { title: 'Pizza', rows: [{ id: 'margherita', title: 'Margherita', description: 'Tomate, muçarela' }] }
  ]
})

client.on('message', (msg) => {
  const choice = client.getInteractiveResponse(msg)   // null quando não é uma resposta
  if (choice) console.log(choice.kind, choice.id, choice.text)
})
```

## Mensagens de Mídia

Fotos e vídeos são enviados com uma prévia embutida para que apareçam na conversa
diretamente, em vez de como um espaço reservado no qual o destinatário precisa tocar. As dimensões
são lidas do cabeçalho do arquivo sem dependência nenhuma. A prévia em si
usa o `jimp` (instalado automaticamente como dependência opcional) ou o `sharp` se
você o tiver; faltando os dois, uma foto que carrega uma miniatura EXIF ganha uma
de graça, e qualquer outra coisa é redimensionada no próprio processo — JPEG, PNG, GIF e BMP funcionam
sem nada instalado. As prévias de vídeo precisam do `ffmpeg` no PATH — no Termux,
`pkg install ffmpeg`. Sem nada disso a mídia ainda é enviada, só que sem
a prévia.

### Mensagem de Imagem

```js
// from file path
await client.sendImage('919634847671', './photo.jpg', { caption: 'Look at this' })

// from Buffer
await client.sendImage('919634847671', buffer, {
  caption: 'Photo',
  mimetype: 'image/jpeg'
})
```

### Mensagem de Vídeo

```js
await client.sendVideo('919634847671', './clip.mp4', { caption: 'Watch this' })

// play it like a GIF
await client.sendVideo('919634847671', './clip.mp4', { gifPlayback: true })
```

### Vídeo Redondo

```js
await client.sendVideo(jid, './note.mp4', { ptv: true })
```

O arquivo vai como está: faça-o quadrado e com no máximo um minuto. Ele não tem
legenda e não pode ser de visualização única.

### Mensagem de Áudio

```js
// the mimetype comes from the file's extension; audio/mp4 when it says nothing
await client.sendAudio('919634847671', './song.mp3')
await client.sendAudio('919634847671', buffer, { mimetype: 'audio/mpeg' })
```

### Mensagem de Voz (PTT)

```js
// ptt: true sends the audio as a push-to-talk voice note (Ogg/Opus); no waveform is included
await client.sendAudio('919634847671', './voice.ogg', { ptt: true })
```

### Mensagem de Documento

```js
await client.sendDocument('919634847671', './report.pdf', {
  fileName: 'Q1 Report.pdf',
  mimetype: 'application/pdf'   // left out: taken from the file's extension
})
```

### Mensagem de Figurinha

```js
await client.sendSticker('919634847671', './sticker.webp')
```

### Pacote de Figurinhas

```js
await client.sendStickerPack(jid, {
  name:      'Cats',
  publisher: 'Me',
  cover:     './cover.png',        // PNG or WebP; the first sticker when left out
  stickers: [
    { data: './one.webp', emojis: ['😺'], label: 'a cat waving' },
    './two.webp'
  ]
})
```

Um pacote tem de 1 a 60 arquivos WebP de no máximo 1 MB cada, com até 3 emojis. A
imagem mostrada na conversa é feita da capa: um PNG sempre funciona, um WebP
precisa de `ffmpeg` ou `sharp`. Sem ela o pacote vai sem imagem.

### Visualização Única

```js
await client.sendImage(jid, './photo.jpg', { viewOnce: true })
await client.sendVideo(jid, './clip.mp4',  { viewOnce: true })
await client.sendAudio(jid, './voice.ogg', { viewOnce: true, ptt: true })   // voice notes only
await client.sendText(jid, 'read me once', { viewOnce: true })
```

Nenhuma prévia vai na mensagem, porque ela mostraria o que só pode ser aberto uma
vez. O servidor também é avisado e não entrega o conteúdo a dispositivos
vinculados: o destinatário abre no telefone. Texto só aparece assim em aplicativos
mais novos.

## Status / Stories

Um Status é publicado em `status@broadcast` e percorre o caminho de SenderKey que uma
mensagem de grupo percorre — um corpo criptografado mais uma distribuição de chave para cada destinatário.
Quem são esses destinatários vem das suas configurações de privacidade de status, resolvidas
contra os contatos no history store sincronizado.

```js
// text
await client.sendStatus('Good morning!')

// photo, video, voice — same arguments as the matching send* methods
await client.sendStatus({ image: './photo.jpg', caption: 'Look at this' })
await client.sendStatus({ video: './clip.mp4' })
await client.sendStatus({ audio: './voice.ogg', ptt: true })

// styled text status
await client.sendStatus('Colorful', { backgroundArgb: 0xFF25D366, font: 3 })

// post to an explicit list instead of the privacy-derived one
await client.sendStatus('Hi', { recipients: ['919634847671'] })
```

### Privacidade do Status

```js
const [def, ...rest] = await client.queryStatusPrivacy()
// def = { type: 'contacts' | 'blacklist' | 'whitelist', isDefault, list }
```

`contacts` envia para todo mundo na sua agenda, `blacklist` para todos
menos os de `list`, `whitelist` somente para os de `list`. O seu próprio JID é sempre incluído para que
a publicação chegue aos seus outros dispositivos.

Os destinatários são tirados dos contatos nomeados que a sincronização de histórico trouxe; quando não
há nenhum, entram no lugar as pessoas com quem você tem conversas. Se nenhum dos dois for conhecido,
o `sendStatus` avisa em vez de publicar uma mensagem cuja chave ninguém tem —
passe `recipients` nesse caso.

## Estados de Envio na Conversa

### Marcando Mensagens como Lidas

```js
// clear the chat's unread badge (sends no blue ticks)
await client.markChatRead('919634847671')
```

### Recibos de Leitura para Várias Mensagens

Por padrão o cliente já envia um recibo de leitura para cada mensagem assim que
ela chega. Crie-o com `new WhalibmobClient({ autoRead: false })` para decidir
você mesmo.

O `readMessages()` envia os tiques azuis de várias mensagens de uma vez, em
qualquer número de conversas. As mensagens da mesma conversa (e, em um grupo, do
mesmo remetente) vão juntas em um só recibo. As suas próprias mensagens
(`fromMe: true`) são ignoradas.

```js
const { receipts, messages } = client.readMessages([
  { chatJid: '919634847671', id: '3EB0AAAA0001' },
  { chatJid: '919634847671', id: '3EB0AAAA0002' },
  { chatJid: '120363000000000000@g.us', id: '3EB0BBBB0001', participant: '447700900123' }
])
// receipts: 2 (um por conversa e remetente), messages: 3
```

Cada chave leva `chatJid` (ou `remoteJid`), `id` e, em um grupo, o
`participant` que a enviou. Passe `{ type: 'played' }` como segundo argumento para
marcar mensagens de voz como reproduzidas. Para uma só conversa,
`markRead(jid, ids)` continua funcionando.

### Marcar Mensagem de Voz como Reproduzida

Envia um recibo `played` para uma mensagem de voz recebida (áudio push-to-talk). Isso avisa ao remetente que você ouviu a mensagem.

```js
// msgId: ID of the audio message, from: full JID of the sender (msg.from)
client.markMessagePlayed('3EB0ABCDEF123456', '919634847671@s.whatsapp.net')

// in a group: the group, then who sent it
client.markMessagePlayed(msg.id, msg.from, msg.participant)
```

### Atualizar Presença

```js
// set yourself as online / offline globally
// (returns false and sends nothing while no display name is set)
client.setOnline(true)
client.setOnline(false)

// show typing or recording in a specific chat
client.setChatPresence('919634847671', 'composing')   // typing
client.setChatPresence('919634847671', 'recording')   // recording audio
client.setChatPresence('919634847671', 'paused')      // stopped
```

## Modificando Conversas

Fixar, arquivar, silenciar, marcar como lida e favoritar são **app state**. Esse é
o próprio store de configurações sincronizadas do WhatsApp — o mesmo em que o seu celular escreve —
então uma alteração feita aqui aparece no celular e em todos os outros dispositivos vinculados,
e sobrevive a uma reinstalação.

Cada um desses é `async`, envia um patch e espera o servidor aceitá-lo.
A visão local só muda depois que a alteração é de fato armazenada, e eles lançam erro se
o servidor recusar.

Eles retornam um booleano: **se a alteração chegou ao app state**, e portanto se
os outros dispositivos vão vê-la.

```js
const synced = await client.pinChat('919634847671')
if (!synced) console.log('pinned here, but your phone will not know')
```

> [!IMPORTANT]
> **O app state precisa de uma chave, e de onde vem essa chave depende de como você
> conectou.**
>
> Uma **sessão vinculada** (QR, código de pareamento ou passkey) é um companion. O seu celular compartilha uma chave
> de app state com ela automaticamente, pouco depois da vinculação — então tudo nesta
> página funciona, nos dois sentidos.
>
> Uma **sessão por SMS** *é* o dispositivo principal. Ninguém compartilha chave com ela,
> porque ela é o dispositivo que criaria uma. A menos que você tenha vinculado um
> companion a ela, não há app state para ler ou escrever.
>
> Verifique com `client.canSyncAppState()`.
>
> Quando não há chave, essas chamadas **não lançam erro**. `muteChat`, `unmuteChat`
> e `markChatRead` caem para a requisição que um dispositivo principal envia para si mesmo,
> que é o que esta biblioteca fazia antes de o app state existir. `pinChat`,
> `archiveChat` e `starMessage` não têm requisição equivalente, então atualizam somente esta
> sessão. De qualquer forma, o valor de retorno é `false`, que é como você descobre.

### Arquivar / Desarquivar uma Conversa

```js
await client.archiveChat('919634847671')     // unpins it too, as the phone does
await client.unarchiveChat('919634847671')
```

### Silenciar / Reativar Som de uma Conversa

```js
await client.muteChat('919634847671', 8 * 60 * 60 * 1000)  // 8 hours
await client.muteChat('919634847671', 0)                   // until unmuted
await client.unmuteChat('919634847671')
```

### Marcar uma Conversa como Lida / Não Lida

Este é o próprio selo de não lida da conversa. Para enviar recibos de leitura (tiques azuis) de
mensagens específicas, use o `markRead()`.

```js
await client.markChatRead('919634847671')
await client.markChatUnread('919634847671')
```

### Fixar / Desafixar uma Conversa

```js
await client.pinChat('919634847671')
await client.unpinChat('919634847671')
```

### Favoritar / Desfavoritar uma Mensagem

O terceiro argumento diz se a mensagem sendo favoritada é uma que você enviou. Ele é
parte de como o favorito é arquivado, então errar isso favorita outra mensagem.

```js
await client.starMessage('MSGID123', '919634847671', true)   // yours
await client.unstarMessage('MSGID123', '919634847671', false) // theirs
await client.starMessage('MSGID123', '120363000000000000@g.us', false, msg.participant) // in a group, whose it is
```

### Etiquetas

Etiquetas são as marcas coloridas sob as quais uma conta WhatsApp Business organiza conversas. Uma etiqueta é identificada por um id que você escolhe; crie ou altere, e depois coloque em uma conversa ou em uma mensagem.

```js
await client.editLabel('5', { name: 'VIP', color: 3 })          // create, rename or recolour
await client.labelChat('919634847671', '5')                     // tag a chat
await client.labelMessage('919634847671', '5', 'MSGID123')      // tag one message
await client.labelChat('919634847671', '5', false)              // remove the tag
await client.editLabel('5', { deleted: true })                  // delete the label
```

### Apagar uma Mensagem para Mim

Remove uma mensagem apenas dos dispositivos desta conta; a cópia de mais ninguém muda. Não é o `deleteMessage(..., true)`, que a revoga para todos.

```js
await client.deleteMessageForMe('919634847671', 'MSGID123', true, {
  timestamp: 1700000000,   // the message's time, unix seconds
  deleteMedia: true
})
```

As duas são mudanças de app state, então precisam de uma sessão que consiga sincronizar app state (`client.canSyncAppState()`), e lançam um erro quando não consegue. Mudanças feitas no celular chegam como `label_edit`, `label_association`, `message_deleted_for_me`, `status_muted` e `unarchive_chats_setting` — veja [Saúde da Conexão, Sincronização e Eventos da Conta](#saúde-da-conexão-sincronização-e-eventos-da-conta).

<a id="app-state-sync"></a>

### Lendo Alterações Feitas em Outro Lugar

O tráfego corre nos dois sentidos. Quando você fixa uma conversa no celular, silencia um grupo em
outro dispositivo vinculado, ou renomeia um contato, essa alteração fica esperando no app state
para esta sessão pegar.

O `syncAppState()` a busca. Ele é chamado por você sempre que o servidor avisa que
algo mudou — então, com um listener ligado, você geralmente nunca precisa
chamá-lo manualmente. Em uma sessão por SMS sem companions vinculados não há nada a
buscar, e ele reporta `waitingForKeys` em vez disso.

```js
client.on('chat_pinned',     (u) => u.remote && console.log('pinned elsewhere:', u.jid))
client.on('chat_archived',   (u) => u.remote && console.log('archived elsewhere:', u.jid))
client.on('chat_muted',      (u) => u.remote && console.log('muted elsewhere:', u.jid, u.until))
client.on('chat_read',       (u) => u.remote && console.log('read elsewhere:', u.jid))
client.on('message_starred', (u) => u.remote && console.log('starred elsewhere:', u.msgId))
client.on('contact_update',  (u) => console.log('contact renamed:', u.jid, u.name))
client.on('push_name_update',(u) => console.log('your display name is now', u.name))
```

`remote: true` marca uma alteração como obra de outra pessoa. As suas próprias chamadas emitem os
mesmos eventos sem isso — elas carregam `synced` em vez disso — então um listener consegue distinguir
os dois e evitar ecoar uma alteração de volta para onde ela veio.

Para puxar sob demanda:

```js
// everything
const r = await client.syncAppState()
console.log(r.applied, 'change(s)')

// or just one part of it
await client.syncAppState(['regular_low'])

// re-read everything from scratch, discarding what we hold
await client.syncAppState(null, { snapshot: true })
```

O resultado reporta cada coleção separadamente:

```js
{
  applied: 3,
  collections: {
    regular_low: { version: 41, applied: 3, skipped: 0, snapshot: false, macOk: true }
  }
}
```

As cinco coleções são `critical_block`, `critical_unblock_low`,
`regular_high`, `regular_low` e `regular`. Em qual delas uma configuração fica é
escolha do WhatsApp, não sua — os métodos acima já arquivam cada alteração onde
ela pertence.

**Quando ele se conserta sozinho.** Cada coleção carrega um hash corrente que precisa
continuar batendo com o do servidor. Se parar de bater — um patch se perdeu, ou um
não pôde ser descriptografado — o histórico incremental deixa de ser confiável, então
aquela coleção é descartada e relida por inteiro. Isso acontece sozinho, uma vez
por sincronização, e aparece como `snapshot: true` no resultado.

Se nem a coleção inteira puder ser verificada (`macOk: false` ao lado de
`snapshot: true`), um dispositivo vinculado pede ao celular a cópia dele, uma vez por dia
para cada coleção. A cópia chega como um `app_state_sync` com
`recovery: true`. Para pedir uma você mesmo:

```js
await client.requestAppStateRecovery('regular_low')   // null when already asked today
```

**Eventos para tudo o que não é modelado aqui.** O WhatsApp acompanha mais coisas no app state do que
esta biblioteca transforma em métodos. Em vez de descartá-las, elas são emitidas
cruas, para que ao menos fique visível que algo aconteceu:

```js
client.on('app_state_mutation', ({ collection, index, action, removed }) => {
  console.log('unhandled app state change', index)
})
```

### Mensagens Temporárias

| Duração | Segundos |
|---|---|
| Desligado | 0 |
| 24 horas | 86 400 |
| 7 dias | 604 800 |
| 90 dias | 7 776 000 |

```js
// set disappearing timer for a specific chat (DM or group)
await client.changeEphemeralTimer('919634847671', 86400)
await client.changeEphemeralTimer('120363000000000000@g.us', 604800)

// remove disappearing messages
await client.changeEphemeralTimer('919634847671', 0)
```

## Consultas de Usuário

### Verificar se um Número Tem WhatsApp

```js
const { checkNumberStatus } = require('whalibmob')

const result = await checkNumberStatus('919634847671')
// result.status: 'registered' | 'registered_blocked' | 'not_registered' | 'cooldown' | 'unknown'
console.log(result.status)
```

Ela pergunta ao `/exist` primeiro. Quando isso não resolve, pede um código de
verdade (`wa_old`, depois `sms`), então o número pode receber uma mensagem de
verificação, e `not_registered` significa que um SMS acabou de ser enviado.

Verifique vários números de uma vez enquanto estiver conectado:

```js
const results = await client.hasWhatsapp(['919634847671', '12345678901'])
// returns array of JIDs that have WhatsApp
```

Se uma sessão salva ainda é aquela com que o número está registrado, perguntado
ao servidor de registro (`/exist`) sem conectar:

```js
const { loadStore, storeFileFor, checkIfRegistered } = require('whalibmob')

const sessionDir = './auth'   // your session folder
const store  = loadStore(storeFileFor(sessionDir, '919634847671'))
const answer = await checkIfRegistered(store)
// the server's answer as it came: status 'ok' when this session's keys are the registered ones
console.log(answer.status, answer.reason)
```

### Buscar o Recado do Perfil

```js
const about = await client.queryAbout('919634847671')
console.log(about)

// your own, asked the same way
console.log(await client.queryOwnAbout())
```

### Buscar a Foto de Perfil

```js
const url = await client.queryPicture('919634847671')
// also works for groups
const groupUrl = await client.queryPicture('120363000000000000@g.us')
```

Para os próprios bytes, ou para mais do que a URL:

```js
const fs = require('fs')

// the JPEG, or null when there is no picture or privacy hides it
const jpeg = await client.downloadProfilePicture('919634847671')
if (jpeg) fs.writeFileSync('avatar.jpg', jpeg)

// { id, url, type, directPath, hash } — or null
const info = await client.queryPictureInfo('919634847671', {
  preview:    true,       // the small thumbnail instead of the full image
  existingId: '1730000000' // the id you already hold: null when it has not changed
})
```

As duas aceitam as mesmas opções. `isCommunity: true` pede a foto de uma
comunidade. Uma consulta recusada (`404` quando não há foto, `401` / `403` quando
a privacidade a esconde) volta como `null`; qualquer outra recusa lança um erro.

### Assinar a Presença

```js
// triggers 'presence' events when the contact comes online or goes offline
client.subscribeToPresence('919634847671')

client.on('presence', ({ from, available }) => {
  console.log(from, available ? 'online' : 'offline')
})
```

## Alterar o Perfil

### Alterar o Nome de Exibição

```js
client.changeName('My Bot')
```

### Alterar o Texto do Recado

```js
await client.changeAbout('Available 24/7')

// what the server actually has now — the set IQ is answered before the new
// text has to be visible anywhere, so this is the part worth reading
const stored = await client.queryOwnAbout()
```

O `changeAbout` lança erro quando o servidor recusa a alteração ou nunca responde; ele
costumava devolver a resposta sem ler, então uma recusa parecia exatamente um sucesso.
Um recado é limitado a 139 caracteres — um mais longo é descartado em vez de
recusado, e isso também agora é um erro lançado em vez de silêncio.

Um recado que o servidor armazena e ninguém consegue ver é uma configuração de privacidade, e não uma
escrita falha. A categoria que rege quem pode lê-lo é `status`:

```js
await client.changePrivacySetting('status', 'all')
```

### Alterar a Foto de Perfil

Os dois métodos aceitam um **Buffer** (use `fs.readFileSync` para carregar um arquivo).

```js
const fs = require('fs')

// change your own profile picture — any image, any shape, any size
// returns the new picture id, or 'remove' when it was taken down
const picId = await client.changeProfilePicture(fs.readFileSync('./avatar.jpg'))

// pass null to remove it
await client.changeProfilePicture(null)

// change a group's picture (you must be admin)
// returns the new picture id, or 'remove' when the picture was taken down
const groupPicId = await client.changeGroupPicture('120363000000000000@g.us',
  fs.readFileSync('./group.jpg'))

// pass null to remove the current picture
await client.changeGroupPicture('120363000000000000@g.us', null)
```

O `changeGroupPicture` lança erro quando o servidor recusa — `406` para uma imagem que ele não
aceita, `403` quando você não é administrador daquele grupo.

> [!NOTE]
> Os dois são endereçados de formas diferentes, e isso importa. Uma foto de grupo nomeia o
> grupo no `target` do IQ; a sua própria foto não nomeia ninguém — o servidor tira
> isso da sessão. O seu próprio JID no `target` não é um erro que o servidor
> reporta, é uma stanza que ele descarta sem responder.

**As duas chamadas recodificam a imagem antes de enviá-la.** O WhatsApp quer um JPEG
quadrado de 640×640, e uma foto que não seja isso é *descartada sem resposta*
em vez de recusada — então um arquivo não preparado falha como um timeout que parece uma
falha de rede. A imagem é cortada em quadrado, redimensionada e gravada como um JPEG novo,
o que também remove o EXIF e qualquer codificação progressiva que o arquivo carregava.

**Nenhuma biblioteca de imagem é necessária.** JPEG, PNG, GIF e BMP são decodificados, cortados
e recodificados no próprio processo, então um simples `npm install` em um celular ou um contêiner
construído sem compilador converte uma foto tão bem quanto um desktop completo.
O que estiver instalado é preferido, e os fallbacks rodam nesta ordem:

| | Trata | Precisa de |
|---|---|---|
| `sharp` ou `jimp` | tudo, melhor qualidade | qualquer um dos dois instalado |
| embutido | JPEG, PNG, GIF, BMP | nada |
| `ffmpeg` | WebP, HEIC, JPEG progressivo | `ffmpeg` no PATH |
| remoção de metadados | um JPEG já quadrado | nada |

O conversor embutido também lê a tag de orientação do EXIF, então uma foto tirada em
retrato é endireitada em vez de chegar deitada, e ele achata a
transparência sobre branco, já que um JPEG não tem canal alfa.

Só um formato exótico sem nada instalado — um WebP, um HEIC ou um JPEG
progressivo que não seja quadrado, em uma máquina sem `ffmpeg` — ainda falha, e o erro diz isso em vez de reportar um
`406` seco.

```js
// skip the re-encode if you have prepared the image yourself
await client.changeProfilePicture(buf, { raw: true })

// or choose the size
await client.changeProfilePicture(buf, { size: 640, quality: 50 })
```

### E-mail da Conta (endereço de recuperação)

A conta pode ter um endereço de e-mail, usado para recuperar o acesso caso o
número seja perdido ou o PIN de duas etapas seja esquecido.

> [!NOTE]
> Isto **não** é um canal para o código de registro — não há envio por e-mail na
> etapa `/code`. Registre o número primeiro (SMS, voz, `wa_old` ou flash) e
> conecte; o e-mail é vinculado na conta ativa e verificado com um código que o
> servidor envia para a caixa de entrada. Apenas sessões **primárias** — um
> vínculo de companion é recusado.

```js
// 1. vincular o endereço (ainda não verificado)
await client.setEmail('nome@example.com')

// 2. pedir ao servidor para enviar um código de seis dígitos por e-mail
//    lg/lc apenas escolhem o idioma do e-mail
await client.requestEmailCode({ lg: 'pt', lc: 'BR' })

// 3. enviar o código que o usuário leu na caixa de entrada
const r = await client.verifyEmailCode('123456')
// r → { verified: true, autoVerifyFailed: false, email: null, waitTimeSeconds: 0 }

// 4. confirmar a posse
if (!r.verified) throw new Error('O código do e-mail não foi aceito')
await client.confirmEmail()

// ler o vínculo atual a qualquer momento
const status = await client.getEmailStatus()
// status → { email: 'nome@example.com', verified: true, confirmed: true }
```

O `confirmEmail()` usa o contexto `settings` por padrão. Os IQs de e-mail têm um
prazo de 32 segundos. `EMAIL_IQ_TIMEOUT`, `EMAIL_IQ_DISCONNECTED` e
`EMAIL_IQ_UNCERTAIN` significam que o resultado é desconhecido: leia o status
antes de repetir uma alteração ou pedir outro código.

Cada chamada lança o motivo do servidor quando é recusada — `535` o código
expirou, `536` o código está errado, `537` tentativas demais, `534` bloqueado,
`403` não permitido para esta conta.

### Verificação em Duas Etapas (PIN 2FA)

Ponha um PIN de seis dígitos na conta, para que um código de registro encaminhado
a outra pessoa já não baste para tomar o número. Apenas sessões primárias, como o
e-mail acima.

```js
await client.setTwoStepPin('123456')            // define ou troca o PIN

// PIN mais um e-mail de recuperação: o endereço é vinculado e um código é enviado a ele
await client.setTwoStepPin('123456', { email: 'nome@example.com' })
// → { enabled: true, email: 'nome@example.com', emailCodeSent: true }
await client.verifyTwoStepEmail('298409')       // o código da caixa de entrada
// → { verified: true, confirmed: true, email: 'nome@example.com' }

await client.getTwoStepStatus()   // → { enabled: true, email: null }
await client.removeTwoStepPin()   // desliga o PIN (o e-mail fica)
```

Na CLI, depois de conectar:

```
wa> /2fa status
wa> /2fa set 123456
wa> /2fa set 123456 nome@example.com
wa> /2fa verify 298409
wa> /2fa remove
```

O PIN são exatamente seis dígitos, digitados sem espaços. Se o e-mail falhar
depois de o PIN ser aceito, o PIN fica definido e o erro traz `err.pinSet = true`.
O guia completo, em inglês: [Two-Step Verification](docs/two-step-verification.md).

## Nome de Usuário

Um nome pelo qual este número pode ser encontrado, sem dar o número. O WhatsApp o
abre às contas aos poucos; onde ainda não abriu, o nome só fica guardado
(`state: 'reserved'`).

```js
await client.checkUsername('ana.maria', { suggestions: true })   // { available, suggestions, reasons }
await client.setUsername('ana.maria')
await client.setUsername('ana.maria', { key: '1234' })           // four digits, or six capitals and digits
await client.getUsername()                                       // { username, state, key }
await client.setUsernameKey(null)                                // no key any more
await client.deleteUsername()

const found = await client.findUsername('ion', { key: '4321' })
if (found?.jid) await client.sendText(found.jid, 'Hello')        // found.keyRequired: the key is missing or wrong
await client.getUsernames(['919634847671'])                      // { '919634847671@s.whatsapp.net': 'name' or null }

client.on('username_update', ({ jid, username, own }) => console.log(jid, username))
```

## Privacidade

### Bloquear / Desbloquear Usuário

```js
// both return the updated block list, and throw if the server refuses
const blocked = await client.blockContact('919634847671')
await client.unblockContact('919634847671')

// the block list is addressed by LID; a phone number is resolved to one first,
// looking it up if it is not already known

// blocking done from the phone arrives as an event
client.on('blocklist', ({ changes }) => console.log(changes))
```

### Denunciar

```js
// msg: a message event of that chat; several can be given
await client.report('919634847671', { messages: [msg], block: true })
await client.report('120363000000000000@g.us', { leave: true })
await client.report('120363000000000004@newsletter')

// inside a group, to its admins
await client.reportToAdmins('120363000000000000@g.us', msg.id)
await client.getReportedMessages('120363000000000000@g.us')      // as an admin
```

Uma denúncia leva o que as mensagens diziam e a prova de que foram enviadas, que o
WhatsApp então pode ler; as outras mensagens da conversa continuam privadas. Sem
`messages`, um telefone que guarda as suas mensagens envia as cinco últimas da
conversa, como o aplicativo faz. Ninguém na conversa é avisado.

### Obter a Lista de Bloqueados

```js
// never throws: an empty list also means the server refused or did not answer
const list = await client.queryBlockList()
console.log(list)   // [ '919634847671@s.whatsapp.net', ... ]
```

### Atualizar as Configurações de Privacidade

```js
// type:  'last_seen' | 'profile_picture' | 'status' | 'online' | 'read_receipts'
//        'groups_add' | 'call_add' | 'messages' | 'defense' | 'stickers'
// value: 'all' | 'contacts' | 'contact_blacklist' | 'contact_allowlist' | 'none'
//        'match_last_seen' | 'known' | 'on_standard' | 'off'

// returns the settings as they now stand; throws if the server refuses
await client.changePrivacySetting('last_seen',        'contacts')
await client.changePrivacySetting('profile_picture',  'contacts')
await client.changePrivacySetting('status',           'contacts')
await client.changePrivacySetting('online',           'match_last_seen')
await client.changePrivacySetting('read_receipts',    'none')
await client.changePrivacySetting('groups_add',       'contacts')
await client.changePrivacySetting('call_add',         'known')
```

**Cada configuração aceita os seus próprios valores**, e eles não são intercambiáveis:

| configuração | aceita |
|---|---|
| `last_seen`, `profile_picture`, `status`, `groups_add` | `all` · `contacts` · `contact_blacklist` · `none` |
| `read_receipts` | `all` · `none` |
| `online` | `all` · `match_last_seen` |
| `call_add` | `all` · `known` |
| `messages` | `all` · `contacts` |
| `defense` | `on_standard` · `off` |
| `stickers` | `contacts` · `contact_allowlist` · `none` |

Palavras mais amigáveis são traduzidas: `on`, `off`, `everyone`, `nobody`,
`my_contacts`, `contacts_except`, `contact_whitelist`. `on` vira `all` — ou
`on_standard` para `defense`, que escreve o estado ligado de outro jeito.

```js
await client.changePrivacySetting('read_receipts', 'on')    // sent as 'all'
await client.changePrivacySetting('read_receipts', 'off')   // sent as 'none'
```

Um valor que a configuração não aceita lança erro antes de qualquer coisa ser enviada. Isso importa
mais do que parece: o servidor não recusa um valor desconhecido, ele descarta a
stanza e nunca responde, então o erro apareceria como um timeout
que parece um problema de rede.

### Ler as Configurações de Privacidade

```js
const s = await client.queryPrivacySettings()
// { lastSeen, profile, status, online, readReceipts,
//   groupAdd, callAdd, messages, defense, stickers }
// anything the server did not report is null

await client.queryPrivacySettings({ force: true })   // skip the cache

// a change made on the phone arrives as an event
client.on('privacy_settings', ({ changes, settings }) => console.log(changes))
```

Desligar o `read_receipts` muda quais recibos de leitura saem: eles viram
`read-self`, que sincroniza o estado de leitura entre os seus próprios dispositivos sem avisar
o remetente. As configurações são buscadas uma vez depois da conexão, então isso já vale a partir da
primeira mensagem.

### Atualizar o Modo Temporário Padrão

```js
// sets the default ephemeral timer for all new chats
await client.changeNewChatsEphemeralTimer(86400)   // 1 day
await client.changeNewChatsEphemeralTimer(0)       // off
```

## Estado da Conta

Três coisas que o aplicativo fala em toda conta e que o whalibmob não falava: as
flags de recurso do próprio servidor, a agenda de contatos e os avisos legais
que uma conta precisa aceitar. Cada uma é uma família de IQ; juntas, fazem parte
do que faz uma sessão parecer um aplicativo em vez de um script.

### AB Props

Todo cliente do WhatsApp pergunta ao servidor quais experimentos e valores de
configuração se aplicam a *esta* conta, e então condiciona seu comportamento à
resposta — quantos bytes um hash de identidade é truncado, se a migração para
LID já começou aqui, qual peso de amostragem cada evento de telemetria carrega.
Um cliente que nunca pergunta roda com padrões adivinhados justamente onde o
servidor tem uma opinião.

Isso é sincronizado automaticamente a cada conexão. Você não precisa chamar nada.

```js
const client = new WhalibmobClient({ sessionDir: './auth' })
await client.connect('919634847671')

// A sincronização começa ao conectar, mas 'connected' não espera por ela. Isto espera:
await client.queryAbProps()

// Para ler um valor:
client.abProp(4405)              // '16'   — no fio é sempre uma string
client.abPropInt(4405, 8)        // 16     — convertido, ou 8 se ausente/inválido
client.abPropBool(5010, false)   // true   — entende "1"/"0" e "true"/"false"
```

Ler uma prop antes da primeira sincronização devolve o valor padrão em vez de
lançar erro, então condicionar algo a uma flag nunca precisa de proteção:

```js
// Seguro mesmo em um cliente que ainda não conectou.
const hashLen = client.abPropInt(4405, 8)
```

Para sincronizar manualmente, ou para ver o conjunto inteiro:

```js
const props = await client.queryAbProps({ force: true })

console.log(props.hash)      // 'A1B2…' — vai junto na próxima sincronização, pedindo um delta
console.log(props.refresh)   // 86400 — segundos que o servidor sugere esperar
console.log(props.delta)     // false — esta resposta trouxe a tabela inteira
console.log(props.props)     // { '4405': '16', '5010': 'true', … }
console.log(props.sampling)  // { '1200': 100, … }  pesos de telemetria
```

O hash é o que transforma a próxima requisição em um delta. Um delta é
**mesclado** ao que já está guardado em vez de substituí-lo — caso contrário,
toda prop que o servidor não viu motivo para repetir seria descartada.

Uma sessão de telefone guarda o conjunto em `<phone>.abProps.json`, então um
valor já é conhecido antes da primeira sincronização da próxima execução. No
login ela só pede de novo quando o servidor diz ter um conjunto mais novo, ou
quando o do disco passou do prazo que o servidor deu. Num dispositivo vinculado
o conjunto vive apenas durante a sessão: um processo novo pede tudo de novo.

Desligue a sincronização automática se não quiser o IQ extra em uma sessão curta:

```js
new WhalibmobClient({ sessionDir: './auth', syncAbPropsOnConnect: false })
```

Sendo franco quanto ao alcance: nada dentro da biblioteca consome esses valores
ainda. O que você ganha hoje é a capacidade de ver o que o servidor pensa sobre
uma conta — útil quando um número se comporta diferente de outro e você
estaria apenas adivinhando — além de mais uma requisição que um cliente real faz.

### Sincronização de Contatos

O envio da agenda que um celular faz na primeira execução, e as sincronizações
delta depois disso. Responde à pergunta que vale a pena fazer antes de uma
primeira mensagem: **este número está no WhatsApp?**

```js
const out = await client.syncContacts([
  '5511912345678',
  '+55 11 91234-5679',
  '5511999999999'
])

out.registered    // ['5511912345678', '+55 11 91234-5679']  — estão no WhatsApp
out.unregistered  // ['5511999999999']                       — não estão
out.jids          // { '5511912345678': '5511912345678@s.whatsapp.net', … }
```

Os números voltam na mesma grafia em que foram passados, seja lá como tenham
sido escritos — espaços, hífens e o `+` inicial são normalizados antes do envio
e restaurados na resposta.

**Um número sobre o qual o servidor não respondeu não aparece em nenhuma das
duas listas.** Isso é proposital. Reportar um tempo esgotado como "não está no
WhatsApp" é a única resposta errada possível aqui, porque quem chama age sobre
ela — pulando o número, ou pior, apagando-o. Silêncio não é veredito:

```js
const perguntados = phones.length
const conhecidos  = out.registered.length + out.unregistered.length
if (conhecidos < perguntados) {
  console.log(`${perguntados - conhecidos} números ficaram sem resposta — tente de novo depois`)
}
```

Agendas grandes são divididas em lotes automaticamente, e um lote sem resposta
não custa aos outros as respostas deles:

```js
await client.syncContacts(listaGrande, { chunkSize: 200 })   // o padrão é 500
```

O modo diz o que a sincronização afirma sobre a sua agenda. `full` é a agenda
inteira — o que o aplicativo envia na primeira execução — e carrega o contexto
`registration` por padrão. `delta` é o que mudou desde então. `query` é uma
consulta simples que não afirma nada:

```js
await client.syncContacts(phones)                      // modo 'full',  contexto 'registration'
await client.syncContacts(phones, { mode: 'delta' })   // modo 'delta', contexto 'interactive'
await client.syncContacts(phones, { mode: 'query' })   // uma consulta, sem afirmar nada
```

Isto **não** é chamado automaticamente ao conectar. Enviar uma agenda de
contatos é decisão sua, não um efeito colateral de conectar.

Um trusted-contact token não pode ser buscado antes de uma primeira mensagem: o
token que uma mensagem leva é o que o contato emitiu para nós, e ele só chega
quando o contato o emite (veja [tcToken](#tctoken--defesa-contra-o-erro-463)).
Emitir o nosso — o que o `ensureTcTokenBeforeSend()` e todo envio fazem — permite
que o contato fale conosco; isso nunca nos dá um token para anexar.

### Avisos dos Termos de Serviço

O WhatsApp condiciona algumas funcionalidades a que a conta tenha aceitado um
determinado aviso legal — uma atualização dos Termos, uma mudança na política de
privacidade, um comunicado regional. O aplicativo busca o estado de aceitação,
mostra o que está pendente e devolve o que o usuário aceitou.

```js
const out = await client.queryTosNotices(['20230324', '20240101'])

out.refresh   // 86400 — segundos que o servidor sugere esperar antes de perguntar de novo
out.notices   // [ { id: '20230324', accepted: true },
              //   { id: '20240101', accepted: false } ]

// Tudo que ainda está pendente:
const pendentes = out.notices.filter(n => !n.accepted).map(n => n.id)
if (pendentes.length) await client.acceptTosNotices(pendentes)
```

A biblioteca cuida de um aviso sozinha: na primeira conexão de cada cliente, ela
pergunta pelos termos gerais (`20210210`) e os aceita se estiverem pendentes,
como o aplicativo faz.

Consultar de novo sem perguntar ao servidor:

```js
client.isTosAccepted('20230324')   // true
client.isTosAccepted('20240101')   // false
client.isTosAccepted('id-qualquer') // null — esta sessão não perguntou
```

O `null` importa: significa *desconhecido*, não *não aceito*. Um código que
decide se deve aceitar algo precisa conseguir distinguir os dois casos.

Limpar uma aceitação, para o servidor voltar a pedi-la:

```js
await client.clearTosNotice('20230324')
```

Uma aceitação feita em outro aparelho chega sozinha, dentro da mesma notificação
`account_sync` que carrega mudanças de dispositivos e de privacidade:

```js
client.on('tos_notices', ({ notices }) => {
  for (const n of notices) {
    console.log(n.id, n.accepted ? 'aceito' : 'pendente')
  }
})
```

Uma observação sobre o protocolo, porque ele se lê ao contrário do que parece: o
atributo `state` está presente e vale `"false"` para um aviso que **não** foi
aceito, e está **ausente** para um que foi. O whalibmob lê dessa forma. Se você
analisar essas stanzas por conta própria, tratar um atributo ausente como
"desconhecido" reportaria todo aviso aceito como pendente.

Alcance, com honestidade: nenhuma funcionalidade específica foi comprovadamente
bloqueada por um aviso não aceito em uma conta headless. O que isto lhe dá é algo
para verificar em vez de adivinhar — se um número recém-registrado se recusa a
fazer algo, agora você pode perguntar se há um aviso pendente nele.

## Grupos

### Criar um Grupo

Retorna o mesmo objeto de metadados que o `getGroupMetadata` (jid, subject, participants, etc.).

```js
const group = await client.createGroup('My Group', [
  '919634847671@s.whatsapp.net',
  '12345678901@s.whatsapp.net'
])
console.log('created', group.jid)       // '120363000000000000@g.us'
console.log('subject', group.subject)   // 'My Group'
console.log('members', group.participants.map(p => p.jid))
```

Lança um erro quando o servidor recusa. Um terceiro argumento já configura o grupo na criação:

```js
await client.createGroup('My Group', ['919634847671'], {
  announce:             true,          // only admins can send messages
  locked:               true,          // only admins can edit the group info
  ephemeralSeconds:     86400,         // disappearing messages
  joinApprovalRequired: true,          // new members wait for an admin's approval
  memberAddMode:        'admin_add',   // 'admin_add' | 'all_member_add'
  linkedParentJid:      '120363000000000001@g.us'   // create it inside this community
})
```

### Adicionar / Remover ou Rebaixar / Promover

Cada um destes retorna um resultado por participante — os que deram certo
e os que não deram. O servidor decide cada participante separadamente, então uma
chamada que funcionou pela metade te diz qual metade e por quê.

```js
const groupJid = '120363000000000000@g.us'

const results = await client.addGroupParticipants(groupJid, [
  '919634847671@s.whatsapp.net',
  '12345678901@s.whatsapp.net'
])

for (const r of results) {
  if (r.ok) console.log('added', r.jid)
  else      console.log('failed', r.jid, r.status, r.needsInvite ? '(invite instead)' : '')
}

await client.removeGroupParticipants(groupJid,  ['919634847671'])
await client.promoteGroupParticipants(groupJid, ['919634847671'])
await client.demoteGroupParticipants(groupJid,  ['919634847671'])
```

Cada resultado é assim:

```js
{
  jid:         '919634847671@s.whatsapp.net',
  status:      '403',        // '200' when the action went through
  error:       403,          // null on success
  ok:          false,        // getter: error == null
  admin:       null,         // 'admin' | 'superadmin' | null
  phoneNumber: '919634847671@s.whatsapp.net',
  lid:         '112713111982325@lid',   // when the server told us one
  displayName: null,
  // Only on a refused add: the code a personal invitation is built from.
  addRequest:  { code: 'AbCdEfGh', expiration: 1790000000 },
  needsInvite: true          // getter: true when addRequest holds a code
}
```

Os códigos de erro comuns são `403` (as configurações de privacidade da pessoa não permitem),
`404` (não está no WhatsApp), `408` (não é membro), `409` (já é membro) e
`401` (você não tem permissão para isso).

> [!TIP]
> Um objeto de resultado é convertido em string como o seu JID, então `results.join(', ')` e
> `String(results[0])` funcionam exatamente como funcionavam quando esses métodos retornavam uma
> lista simples de strings de JID.

### Alterar o Assunto

```js
await client.changeGroupSubject('120363000000000000@g.us', 'New Group Name')
```

### Alterar a Descrição

```js
await client.changeGroupDescription('120363000000000000@g.us', 'This is the group description')
```

### Alterar as Configurações

```js
// setting: 'edit_group_info' | 'send_messages' | 'add_participants' | 'approve_participants'
//          | 'report_to_admins' ('all': os membros podem mostrar uma mensagem aos admins)
// policy:  'admins' | 'all'

await client.changeGroupSetting('120363000000000000@g.us', 'send_messages',   'admins')
await client.changeGroupSetting('120363000000000000@g.us', 'edit_group_info', 'admins')
await client.changeGroupSetting('120363000000000000@g.us', 'add_participants', 'all')
```

As mesmas configurações, uma chamada cada:

```js
const g = '120363000000000000@g.us'

await client.setGroupAnnounce(g, true)               // only admins can send messages
await client.setGroupLocked(g, true)                 // only admins can edit the subject, description and icon
await client.setGroupJoinApprovalMode(g, true)       // new members wait for an admin's approval
await client.setGroupMemberAddMode(g, 'admin_add')   // 'admin_add' | 'all_member_add'
```

Cada uma lança um erro quando o servidor recusa (por exemplo, quando você não é administrador).

`changeGroupSubject()`, `changeGroupDescription()`, `leaveGroup()` e
`changeEphemeralTimer()` em um grupo também lançam, com o código do servidor em
`err.output.statusCode`, ou `408` quando não veio resposta.

### Sair de um Grupo

```js
await client.leaveGroup('120363000000000000@g.us')
```

### Obter o Código de Convite

```js
const link = await client.queryGroupInviteLink('120363000000000000@g.us')
// e.g. 'https://chat.whatsapp.com/AbCdEfGhIjK', or null when the server refuses
console.log(link)
```

### Revogar o Código de Convite

```js
// the old link stops working; the new one comes back
const newLink = await client.revokeGroupInvite('120363000000000000@g.us')
// revokeGroupInviteLink() is the same call
```

### Entrar Usando o Código de Convite

Passe o código ou o link inteiro `https://chat.whatsapp.com/…`:

```js
const jid = await client.acceptGroupInvite('AbCdEfGhIjK')
console.log('joined', jid)   // null when the link was refused
```

Um grupo pode fazer as entradas esperarem a aprovação de um administrador. O
`joinGroupWithLink()` diz qual dos dois aconteceu, e lança um erro com o motivo
quando o link é recusado (revogado ou inválido):

```js
const { jid, pendingApproval } = await client.joinGroupWithLink('https://chat.whatsapp.com/AbCdEfGhIjK')
console.log(pendingApproval ? 'waiting for approval in' : 'joined', jid)
```

### Consultar Informações do Convite pelo Link

Busca os metadados de um grupo a partir de um código de convite ou URL completa **sem** entrar no grupo. Útil para exibir uma prévia ao usuário antes de ele confirmar.

```js
// bare code
const info = await client.queryGroupInviteInfo('AbCdEfGhIjKlMnOpQrStUv')

// or pass the full URL — the code is extracted automatically
const sameInfo = await client.queryGroupInviteInfo('https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv')

// null when the link is refused or nothing answers; otherwise the same object as getGroupMetadata, shortened here
console.log(info)
// {
//   jid:          '120363000000000000@g.us',
//   subject:      'My Group',
//   creator:      '919634847671@s.whatsapp.net',
//   creation:     1705315800,   // Unix timestamp
//   description:  'Group description here',
//   participants: [
//     { jid: '919634847671@s.whatsapp.net', role: 'admin' },
//     { jid: '12345678901@s.whatsapp.net',  role: 'member' }
//   ]
// }
```

### Buscar Todos os Grupos

Retorna um array de objetos de metadados para cada grupo do qual você é membro. Cada objeto tem o mesmo formato do `getGroupMetadata`.

```js
const groups = await client.fetchAllGroups()
for (const g of groups) {
  console.log(g.jid, g.subject, g.participants.length + ' members')
}
```

### Consultar Metadados

```js
const meta = await client.getGroupMetadata('120363000000000000@g.us')
console.log(meta.subject, meta.participants.length + ' members')
```

```js
{
  jid:             '120363000000000000@g.us',
  subject:         'My Group',
  size:            57,            // the server's own count
  creation:        1705315800,
  creator:         '919634847671@s.whatsapp.net',
  subjectTime:     1705315900,
  subjectBy:       '919634847671@s.whatsapp.net',
  description:     'Group description here',
  descriptionId:   'DESC1',       // echoed back as `prev` on the next edit
  descriptionBy:   '919634847671@s.whatsapp.net',
  descriptionByPn: '919634847671@s.whatsapp.net',
  descriptionTime: 1705315950,
  ephemeral:       86400,         // 0 when disappearing messages are off
  onlyAdminsSend:  false,
  onlyAdminsEdit:  false,
  joinApprovalMode: true,         // new members need an admin's approval
  memberAddMode:   'admin_add',   // 'admin_add' | 'all_member_add' | null
  isCommunity:         false,
  isCommunityAnnounce: false,
  defaultMembershipApprovalMode: null,   // communities only
  linkedParent:    null,          // the community this group belongs to
  isIncognito:     false,         // members' phone numbers hidden from each other
  isSuspended:     false,         // the group has been taken down
  notify:          'My Group',
  creatorPn:       '919634847671@s.whatsapp.net',
  creatorUsername: null,
  creatorCountry:  'IN',
  subjectByPn:     '919634847671@s.whatsapp.net',
  subjectByUsername: null,
  participantVersion: 'PV1',      // bumped when the member list changes
  announceVersion:    'AV1',      // bumped when the announce flag changes
  addressingMode:  'lid',         // 'lid' | 'pn'
  participants: [
    {
      jid:          '112713111982325@lid',
      role:         'admin',      // 'admin' | 'superadmin' | 'member'
      isAdmin:      true,
      isSuperAdmin: false,
      phoneNumber:  '919634847671@s.whatsapp.net',
      lid:          '112713111982325@lid',
      displayName:  null,
      username:     null
    }
  ]
}
```

Os dois endereços são preenchidos em cada participante, seja qual for a forma como o servidor
os nomeou, então você nunca precisa resolver um LID na mão para saber quem é alguém.

Os metadados ficam em cache por alguns minutos. Para passar por cima do cache:

```js
await client.getGroupMetadata(groupJid, { force: true })   // ask the server now
client.invalidateGroupMetadata(groupJid)                   // the next read asks the server
const members = await client.refreshGroupMembers(groupJid) // asks the server now; just the participants array
```

### Obter a Lista de Solicitações de Entrada

```js
const pending = await client.queryGroupPendingParticipants('120363000000000000@g.us')

for (const r of pending) {
  console.log(r.jid, 'asked at', new Date(r.requestedAt * 1000).toISOString())
}
```

Cada entrada é `{ jid, requestedAt }` — `requestedAt` é em segundos unix, ou `0` quando
o servidor não informou. Como nos resultados de participantes, uma entrada é convertida em string como o seu
JID.

### Aprovar / Recusar Solicitação de Entrada

O segundo parâmetro é um booleano: `true` para aprovar, `false` para recusar. O
valor de retorno é a mesma lista de resultados por participante que as chamadas de adicionar/remover
te dão.

```js
// approve join requests
const done = await client.approveGroupParticipants('120363000000000000@g.us', true, [
  '919634847671@s.whatsapp.net'
])
console.log(done.filter(r => !r.ok))   // whoever could not be let in, and why

// reject join requests
await client.approveGroupParticipants('120363000000000000@g.us', false, [
  '919634847671@s.whatsapp.net'
])
```

### Convites Pessoais

Um link de convite é público — qualquer pessoa que o tenha pode entrar. Um convite pessoal é
o outro tipo: emitido para uma pessoa específica, e é a única forma de entrar em um grupo para
alguém cujas configurações de privacidade impedem que seja adicionado diretamente.

Todo o fluxo começa com uma adição recusada. Quando o servidor recusa um participante
por esse motivo, ele devolve um código, que viaja até a pessoa como uma mensagem
na qual ela pode tocar.

```js
const groupJid = '120363000000000000@g.us'

// add whoever can be added, and invite whoever cannot — in one call
const results = await client.addGroupParticipantsOrInvite(groupJid, [
  '919634847671@s.whatsapp.net',
  '12345678901@s.whatsapp.net'
])

for (const r of results) {
  if (r.ok)              console.log('added', r.jid)
  else if (r.invited)    console.log('invited', r.jid)
  else                   console.log('failed', r.jid, r.status, r.inviteError || '')
}
```

Ou conduza você mesmo, se quiser decidir quem recebe um convite:

```js
const results = await client.addGroupParticipants(groupJid, [
  '919634847671@s.whatsapp.net'
])

for (const r of results.filter(x => x.needsInvite)) {
  await client.sendGroupInvite(r.jid, groupJid,
    r.addRequest.code, r.addRequest.expiration,
    { caption: 'Come join us' })
}
```

O `sendGroupInvite(to, groupJid, code, expiration, opts)` aceita
`{ groupName, caption, jpegThumbnail, isCommunity, id, contextInfo }`. O nome do grupo
é preenchido a partir dos metadados do próprio grupo quando você não fornece um.

No lado de quem recebe, um convite chega como um evento `message` comum cujo
`decoded.type` é `'groupInvite'`:
```js
client.on('message', async (msg) => {
  const d = msg.decoded
  if (!d || d.type !== 'groupInvite') return

  // look before you leap — this does not join anything
  const info = await client.queryGroupInviteMessageInfo(
    d.groupJid, msg.participant || msg.from, d.inviteCode, d.inviteExpiration)
  console.log(info.subject, info.size + ' members')

  // and accept it
  const jid = await client.acceptGroupInviteMessage(
    d.groupJid, msg.participant || msg.from, d.inviteCode, d.inviteExpiration)
  console.log('joined', jid)
})
```

Um convite decodificado carrega `{ groupJid, inviteCode, inviteExpiration,
groupName, jpegThumbnail, caption, isCommunity }`.

Para retirar um convite que você enviou antes que ele seja usado:

```js
await client.revokeGroupInviteForParticipant(groupJid, '919634847671')
```

Um convite expirado ou já usado lança erro em vez de resolver para nada,
então os dois casos são fáceis de distinguir.

### Sua Etiqueta de Membro

A etiqueta curta mostrada ao lado do seu nome em um grupo (até 30 caracteres).
Todos no grupo a veem. Uma etiqueta vazia a apaga.

```js
await client.setGroupMemberLabel('120363000000000000@g.us', 'Organizer')
await client.setGroupMemberLabel('120363000000000000@g.us', '')   // clear
```

### Alternar Mensagens Temporárias no Grupo

```js
await client.changeEphemeralTimer('120363000000000000@g.us', 86400)  // 1 day
await client.changeEphemeralTimer('120363000000000000@g.us', 0)      // off
```

## Comunidades

As Comunidades do WhatsApp são um superconjunto de grupos — um contêiner pai que pode conter vários
subgrupos vinculados mais um grupo de conversa geral automático.

### Criar uma Comunidade

```js
const community = await client.createCommunity('My Community', 'A place for discussion')
// community.jid  — e.g. 120363000000000001@g.us (community is null when the server refuses)
```

### Desativar / Excluir uma Comunidade

```js
await client.deactivateCommunity('120363000000000001@g.us')
```

### Vincular Grupos a uma Comunidade

```js
const linked = await client.linkGroupsToCommunity(
  '120363000000000001@g.us',          // community JID
  ['120363000000000002@g.us',         // group JIDs to link
   '120363000000000003@g.us']
)
// the groups that were linked; throws when the server refuses the request
```

### Desvincular um Grupo de uma Comunidade

```js
await client.unlinkGroupFromCommunity(
  '120363000000000001@g.us',   // community JID
  '120363000000000002@g.us'    // group JID
)
```

### Subgrupos e Participantes da Comunidade

```js
const groups = await client.getSubGroups('120363000000000001@g.us')
// [{ jid, subject, subjectTime, size, isDefaultSubGroup }]

// everyone in any group of the community — admins of the community only
const people = await client.getLinkedGroupsParticipants('120363000000000001@g.us')
// [{ jid, phoneNumber, lid }]
```

## Newsletters (Canais)

As newsletters são canais de transmissão um-para-muitos.  Só o dono pode publicar; qualquer pessoa pode se inscrever.

### Criar uma Newsletter

```js
const nl = await client.createNewsletter('Tech News', 'Daily updates on tech')
// nl.jid — e.g. 120363000000000004@newsletter (throws with the server's reason when it refuses)
```

### Entrar / Sair de uma Newsletter

```js
await client.joinNewsletter('120363000000000004@newsletter')
await client.leaveNewsletter('120363000000000004@newsletter')
```

### Consultar os Metadados da Newsletter

```js
const meta = await client.queryNewsletterMetadata('120363000000000004@newsletter')
// { jid, name, description, subscriberCount, creationTime, inviteCode, verified, role, muted },
// or null when the server gives no data
```

### Atualizar a Descrição da Newsletter

```js
await client.changeNewsletterDescription('120363000000000004@newsletter', 'New description here')
```

### Publicar uma Atualização de Texto na sua Newsletter

```js
await client.sendNewsletterText('120363000000000004@newsletter', 'Breaking: WhatsApp adds polls!')
```

### Ler as Publicações de um Canal

As publicações de um canal não são criptografadas de ponta a ponta, então podem ser lidas em qualquer canal, seguido ou não.

```js
const jid   = '120363000000000004@newsletter'
const posts = await client.getNewsletterMessages(jid, { count: 20 })
for (const p of posts) {
  console.log(p.serverId, p.decoded?.text, p.viewsCount, p.reactionCounts)   // { '❤️': 3 } or null
}

// page back from the oldest one you have
const older = await client.getNewsletterMessages(jid, { count: 20, before: posts[0].serverId })

// what changed since: view and reaction counts, edits
const updates = await client.getNewsletterMessageUpdates(jid, { since: 1700000000, count: 50 })
```

Cada publicação é `{ serverId, id, type, ts, viewsCount, forwardsCount, reactionCounts, decoded, raw }`. O `serverId` é o número da publicação no canal e é o que as chamadas abaixo recebem; `raw` é o `Message` codificado.

As publicações dos canais que você segue também chegam ao vivo, no evento `message` comum, com `newsletter: true` e `serverId` preenchido.

### Atualizações ao Vivo, Visualizações e Reações

```js
// ask for count changes to be pushed; lasts durationSecs, then ask again
const { durationSecs } = await client.subscribeNewsletterLiveUpdates(jid)
client.on('newsletter_live_update', ({ jid, messages }) => {
  for (const m of messages) console.log(m.serverId, m.viewsCount, m.reactionCounts)
})

await client.markNewsletterViewed(jid, [posts[0].serverId, posts[1].serverId])
await client.sendNewsletterReaction(jid, posts[0].serverId, '🔥')
await client.sendNewsletterReaction(jid, posts[0].serverId, '')    // take it back
```

### Silenciar, Listar e Consultar Canais

```js
await client.muteNewsletter(jid)
await client.unmuteNewsletter(jid)

const mine = await client.getSubscribedNewsletters()               // as the server describes them
const info = await client.getNewsletterInfoWithInvite('https://whatsapp.com/channel/0029VaABC')
```

### Publicar uma Mensagem que Você Codificou

O `sendNewsletterText` cobre texto. Para qualquer outra coisa, codifique o `Message` você mesmo:

```js
await client.sendNewsletterMessage(jid, messageBytes, { type: 'media', mediaType: 'image', mediaId })
```

## Perfil Comercial

Consulta o perfil comercial público de qualquer conta WhatsApp Business:

```js
const bp = await client.queryBusinessProfile('919634847671')
if (bp) {
  console.log(bp.category)     // e.g. "Software & IT Services"
  console.log(bp.email)        // business email (if set)
  console.log(bp.website)      // business website (if set); bp.websites has them all
  console.log(bp.address)      // physical address (if set)
  console.log(bp.description)  // business description (if set)
  console.log(bp.businessHours) // { timezone, config: [{ dayOfWeek, mode, openTime, closeTime }] }, or null
}
// Returns null if the number is not a WhatsApp Business account
```

---

## Links, Bots, Pacotes de Figurinhas e Web Push

```js
// where a wa.me/message/… business link points, and the text it prefills
const biz = await client.resolveBusinessMessageLink('https://wa.me/message/ABCDEF')
// { jid, pushName, message, isSigned, verifiedName, verifiedLevel }

// your own contact link; pass true to revoke it and get a new one
const { link } = await client.getContactQrLink()          // https://wa.me/qr/…
const who = await client.resolveContactQrLink(link)       // { jid, pushName, type }

// the Meta AI bots the server lists
const bots = await client.getBotList()                    // [{ jid, personaId }]

// a sticker pack's listing from WhatsApp's store
const pack = await client.fetchStickerPack('PACK_ID')

// Web Push: let the server wake this client through a browser push service
await client.registerWebPush({ endpoint, auth, p256dh })  // from a PushSubscription
const settings = await client.getPushConfig()
```

## IDs do WhatsApp

- Contatos individuais: `[countrycode][number]@s.whatsapp.net`
  - Exemplo: `919634847671@s.whatsapp.net`
- Grupos: `[groupid]@g.us`
  - Exemplo: `120363000000000000@g.us`
- LIDs (o id privado do WhatsApp para uma pessoa): `[id]@lid`
  - Exemplo: `112713111982325@lid`
- Canais: `[id]@newsletter`
  - Exemplo: `120363000000000004@newsletter`
- Transmissão de status: `status@broadcast`
- Listas de transmissão: `[timestamp]@broadcast`

> [!NOTE]
> Os números de telefone precisam incluir o código do país sem o prefixo `+`.

## Transporte

O whalibmob usa **Noise_XX_25519_AESGCM_SHA256** sobre TCP para `g.whatsapp.net:443` (um companion vinculado faz o mesmo handshake sobre um WebSocket, `wss://web.whatsapp.com/ws/chat`):

Quando esse endereço não abre, uma sessão de telefone tenta o próximo: a porta 5222, depois `g-fallback.whatsapp.net` em 443 e 5222, depois um de `e1` a `e16.whatsapp.net`. O próximo começa assim que um falha, ou depois de 4 segundos ao lado de um que só está lento; o primeiro a abrir é usado, e tentado primeiro da próxima vez; um que abre mas fecha antes de o login terminar é tentado por último. Atrás de um proxy SOCKS é igual. A tentativa inteira ainda termina em 20 segundos.

Uma sessão de telefone guarda duas coisas que o servidor lhe deu para a próxima conexão, no arquivo de sessão do número. `routingInfo` é a rota, mostrada antes de tudo para que a conexão chegue onde a conta está. `serverStatic` é a chave do próprio servidor: com ela o login vai na primeira mensagem (Noise IK) e o handshake fica uma viagem mais curto. Se o servidor tem uma chave nova, ele avisa e o handshake segue completo; se o curto não leva a nada, as duas são esquecidas e o mesmo `connect()` recomeça completo. `WA_SHORT_HANDSHAKE=0` usa sempre o completo.

1. O cliente envia o `ClientHello` com uma chave pública X25519 efêmera.
2. O servidor responde com o `ServerHello` (efêmera + estática criptografada + payload).
3. Três passos DH (EE, ES, SE) derivam as chaves finais da sessão.
4. O cliente envia o `ClientFinish` (estática criptografada + payload criptografado).
5. A biblioteca espera por uma stanza `<success>` antes de emitir `connected`, ou por um `<failure>`, que emite `auth_failure` quando a sessão acabou, `client_rejected` em um 405 e `temporary_ban` em um 402.

A reconexão automática usa backoff exponencial:

| Tentativa | Espera |
|---|---|
| 1 | 1 s |
| 2 | 2 s |
| 3 | 4 s |
| 4 | 8 s |
| 5 | 15 s |
| 6+ | 30 s |

## Criptografia de Mídia

### Envio (Fluxo de Upload)

1. Uma **chave de mídia** aleatória de 32 bytes é gerada.
2. O HKDF-SHA256 a expande em IV (16 bytes), chave de cifra (32 bytes) e chave de MAC (32 bytes).
3. O arquivo é criptografado com **AES-256-CBC**.
4. Um MAC **HMAC-SHA256** de 10 bytes é anexado ao texto cifrado.
5. O blob criptografado é enviado ao CDN do WhatsApp.
6. A chave de mídia e a URL do CDN são embutidas no envelope de mensagem criptografado com Signal enviado ao destinatário.

### Recebimento (Fluxo de Download + Descriptografia)

Quando você recebe uma mensagem de mídia, o `msg.decoded` contém:
- `url` — o link HTTPS do CDN para baixar o blob criptografado
- `mediaKey` — a chave de 32 bytes (como um `Buffer`) necessária para descriptografá-lo
- `directPath` — caminho no CDN (fallback quando a URL completa não está disponível)

O processo de descriptografia espelha o de upload:

| Passo | Operação |
|---|---|
| 1 | Baixar o blob criptografado da URL do CDN |
| 2 | HKDF-SHA256(`mediaKey`, `""`, `"WhatsApp <Type> Keys"`, 112) → material de chave expandido |
| 3 | Dividir: `[0:16]` = IV · `[16:48]` = chave de cifra AES · `[48:80]` = chave HMAC |
| 4 | Verificar: `HMAC-SHA256(macKey, IV ∥ ciphertext)[:10]` precisa ser igual aos últimos 10 bytes do blob |
| 5 | Descriptografar: `AES-256-CBC(cipherKey, IV, ciphertext)` — remova os últimos 10 bytes primeiro |

Strings de info do HKDF:

| Tipo de mídia | String de info |
|---|---|
| `image` / `sticker` | `WhatsApp Image Keys` |
| `video` | `WhatsApp Video Keys` |
| `audio` / `voice` | `WhatsApp Audio Keys` |
| `document` | `WhatsApp Document Keys` |

Veja a seção [Recebendo Mídia](#recebendo-mídia) para um exemplo de código completo e funcional.

## Emulação de Dispositivo

O whalibmob consegue emular qualquer dispositivo iOS ou Android ao se comunicar com os servidores do WhatsApp.
O perfil de dispositivo controla o cabeçalho User-Agent, o campo `platform` do Protocolo Noise, e o token estático usado no cálculo do token de registro.

Escolha-o com variáveis de ambiente, pelo shell ou por um arquivo `.env`, ou [no seu próprio script](#definindo-o-dispositivo-pelo-nodejs) com a opção `device` de `createNewStore()`.
Copie o `.env.example` para `.env` na raiz do seu projeto e defina as variáveis de que precisa.

Sem definir nada, um número novo se registra como um **iPhone 18 Pro Max** com iOS 27.3.
Sessões criadas antes mantêm o celular com que foram criadas.

Com `WA_OS=android` e sem `WA_DEVICE`, ele se registra como o **Samsung Galaxy A16 5G**,
e `WA_DEVICE=auto` deixa o whalibmob escolher um Android para a execução. Todas as chaves
estão nas tabelas [iOS](#perfis-ios) e [Android](#perfis-android) abaixo. Maiúsculas,
hífens e sublinhados não importam: `iphone_18_pro_max` e `iphone18promax` são a mesma chave.

### Início Rápido de Dispositivo

Para um iPhone, defina `WA_OS=ios` e uma chave da tabela do iOS:

```sh
export WA_OS=ios
export WA_DEVICE=iphone_18_pro_max
wa                      # ou: node your-app.js
```

Emule um Android Pixel 8 Pro. **A sintaxe para definir uma variável muda de acordo com o
shell**, e errar isso é o motivo mais comum de um perfil de dispositivo parecer
ter sido ignorado:

**Linux, macOS, Termux** — defina-as para o comando específico:

```sh
WA_OS=android WA_DEVICE=pixel_8_pro node your-app.js
WA_OS=android WA_DEVICE=pixel_8_pro wa registration --request-code 919634847671
```

**Windows, Prompt de Comando** — `set` primeiro, um por linha. `VAR=value` na frente de
um comando é sintaxe Unix e o Windows responde com
`'WA_OS' is not recognized as an internal or external command`:

```bat
set WA_OS=android
set WA_DEVICE=pixel_8_pro
wa registration --request-code 919634847671
```

Mantenha-os em linhas separadas. Encadear com `&&` coloca o espaço antes do `&&`
dentro do valor.

**Windows, PowerShell**:

```powershell
$env:WA_OS = "android"
$env:WA_DEVICE = "pixel_8_pro"
wa registration --request-code 919634847671
```

**Em qualquer lugar, e a opção que vale a pena preferir** — um arquivo `.env` no diretório de onde você
executa, que se comporta de forma idêntica em toda plataforma:

```dotenv
WA_OS=android
WA_DEVICE=pixel_8_pro
```

```sh
wa registration --request-code 919634847671
```

A CLI lê o `.env` do **diretório atual**, e não de onde o whalibmob está
instalado, então faça `cd` para o diretório que o contém antes de executar. Seja qual for o jeito
que você escolher, a linha `DEVICE_IDENTITY` da saída de `--debug` te diz se funcionou:
`ua="WhatsApp/… Android/17 Device/Google-Pixel_8_Pro"`. Um `iOS/…` ali
significa que as variáveis nunca chegaram, ou que o número já tem uma sessão.

Ou coloque as variáveis em um arquivo `.env`. Ao usar a **CLI** (comando `wa`) o arquivo é carregado automaticamente. Ao usar a **biblioteca diretamente**, carregue-o antes do `require('whalibmob')`:

```js
require('dotenv').config()          // must be first
const { WhalibmobClient } = require('whalibmob')
```

```dotenv
WA_OS=android
WA_DEVICE=pixel_8_pro
```

Emule um Samsung que não está nas tabelas. O `WA_DEVICE=custom` é necessário: sem ele, o
celular padrão é usado e, dos outros campos, só `WA_DEVICE_RAM` e
`WA_DEVICE_FIRST_API_LEVEL` são lidos.

```dotenv
WA_OS=android
WA_DEVICE=custom
WA_DEVICE_MODEL="Samsung Galaxy S25+"
WA_DEVICE_MANUFACTURER=samsung
WA_DEVICE_OS_VERSION=15
WA_DEVICE_BUILD=AP3A.240905.015.A2
WA_DEVICE_MODEL_ID=SM-S936B
WA_DEVICE_RAM=11.55
```

**Esse bloco é o conteúdo de um arquivo `.env`, não algo para colar no terminal.**
Digitadas no prompt do shell, essas linhas nunca chegam ao `wa`: sem `export` as
variáveis ficam só no shell, e um nome com espaços precisa estar entre aspas, senão o
shell toma a segunda palavra por um comando (`No command Galaxy found`). No terminal,
use o bloco do seu shell.

Linux, macOS, Termux:

```sh
export WA_OS=android
export WA_DEVICE=custom
export WA_DEVICE_MODEL="Samsung Galaxy S25+"
export WA_DEVICE_MANUFACTURER=samsung
export WA_DEVICE_OS_VERSION=15
export WA_DEVICE_BUILD=AP3A.240905.015.A2
export WA_DEVICE_MODEL_ID=SM-S936B
export WA_DEVICE_RAM=11.55
wa registration --request-code 919634847671 --debug
```

Windows, Prompt de Comando — sem aspas aqui, elas virariam parte do nome:

```bat
set WA_OS=android
set WA_DEVICE=custom
set WA_DEVICE_MODEL=Samsung Galaxy S25+
set WA_DEVICE_MANUFACTURER=samsung
set WA_DEVICE_OS_VERSION=15
set WA_DEVICE_BUILD=AP3A.240905.015.A2
set WA_DEVICE_MODEL_ID=SM-S936B
set WA_DEVICE_RAM=11.55
wa registration --request-code 919634847671 --debug
```

Windows, PowerShell:

```powershell
$env:WA_OS = "android"
$env:WA_DEVICE = "custom"
$env:WA_DEVICE_MODEL = "Samsung Galaxy S25+"
$env:WA_DEVICE_MANUFACTURER = "samsung"
$env:WA_DEVICE_OS_VERSION = "15"
$env:WA_DEVICE_BUILD = "AP3A.240905.015.A2"
$env:WA_DEVICE_MODEL_ID = "SM-S936B"
$env:WA_DEVICE_RAM = "11.55"
wa registration --request-code 919634847671 --debug
```

As variáveis valem até esse terminal ser fechado. No Linux, no macOS e no Termux,
`env | grep WA_` mostra o que está definido, e `unset` com os nomes as apaga. Uma
variável já definida no terminal prevalece sobre a mesma no `.env`.

### Definindo o Dispositivo pelo Node.js

Um script que importa o whalibmob indica o celular ao criar a sessão, com a opção
`device`:

```js
const { createNewStore, requestSmsCode } = require('whalibmob')

async function main() {
  const store = createNewStore('5511987654321', { device: 'iphone_18_pro' })
  console.log(store.device.model)            // iPhone 18 Pro
  await requestSmsCode(store, 'sms')
}

main().catch(err => { console.error(err.message || err); process.exit(1) })
```

`device` aceita qualquer chave das tabelas [iOS](#perfis-ios) e [Android](#perfis-android)
desta seção; a chave já diz qual é a plataforma, então `WA_OS` não é necessário. `'auto'`
escolhe um Android do conjunto. Vários números no mesmo script podem ter cada um o seu
celular:

```js
import { createNewStore } from 'whalibmob'

const a = createNewStore('5511987654321', { device: 'iphone_17_pro' })
const b = createNewStore('5511987654322', { device: 'samsung_s26_ultra' })
```

Uma chave que não existe **lança um erro**, que lista as que existem. A opção prevalece
sobre `WA_OS`, `WA_DEVICE` e as outras variáveis `WA_DEVICE_*`. Sem ela, são essas
variáveis que decidem, e sem nada definido é o iPhone 18 Pro Max. `initAuthCreds()`
aceita a mesma opção.

**Um celular que não está nas tabelas** é descrito por completo. Um campo que falta
também lança um erro, em vez de ser emprestado de outro celular:

```js
const { createNewStore } = require('whalibmob')

const store = createNewStore('5511987654321', {
  device: {
    os:            'android',
    model:         'Samsung Galaxy S25+',
    manufacturer:  'samsung',
    modelId:       'SM-S936B',
    osVersion:     '15',
    osBuildNumber: 'AP3A.240905.015.A2',
    ram:           '11.55',            // GiB utilizáveis, como o Android informa
    firstApiLevel: 35                  // opcional: derivado de osVersion
  }
})
```

Um iPhone precisa de `os`, `model`, `modelId`, `osVersion` e `osBuildNumber`. Acrescente
`business: true` para registrar como WhatsApp Business; sem isso, `WA_BUSINESS` decide.

**Com variáveis de ambiente**, a partir do próprio script, defina-as antes de
`createNewStore()`, que é quem as lê:

```js
process.env.WA_OS     = 'android'
process.env.WA_DEVICE = 'pixel_11_pro'

const { createNewStore } = require('whalibmob')
const store = createNewStore('5511987654321')   // Pixel 11 Pro
```

ou pelo shell, sem mudar o código:

```sh
export WA_OS=ios
export WA_DEVICE=iphone_18_pro_max
node your-app.js
```

Ao contrário da opção, um `WA_DEVICE` escrito errado não dá erro: ele cai no celular
padrão. Confira `store.device.model`, ou a linha `DEVICE_IDENTITY` na saída de `--debug`, na
primeira vez.

**O celular é fixado quando a sessão é criada.** Nem a opção nem as variáveis alteram um
número que já tem sessão: `loadStore()` traz de volta o celular com que ela foi criada, na
confirmação e em toda conexão seguinte. Para registrar o número como outro celular,
recomece com uma sessão nova.

### Perfis iOS

Valores disponíveis para `WA_DEVICE` quando `WA_OS=ios` (padrão):

| Chave do perfil | Dispositivo | Versão do iOS |
|---|---|---|
| `iphone_duo` | iPhone Duo | 27.3 |
| `iphone_18_pro_max` | iPhone 18 Pro Max | 27.3 |
| `iphone_18_pro` | iPhone 18 Pro | 27.3 |
| `iphone_17_pro_max` | iPhone 17 Pro Max | 27.3 |
| `iphone_17_pro` | iPhone 17 Pro | 27.3 |
| `iphone_17` | iPhone 17 | 27.3 |
| `iphone_17e` | iPhone 17e | 27.3 |
| `iphone_air` | iPhone Air | 27.3 |
| `iphone_16_pro_max` | iPhone 16 Pro Max | 27.3 |
| `iphone_16_pro` | iPhone 16 Pro | 27.3 |
| `iphone_15_pro` | iPhone 15 Pro | 27.3 |
| `iphone_15` | iPhone 15 | 27.3 |
| `iphone_14_pro` | iPhone 14 Pro | 27.3 |
| `iphone_14` | iPhone 14 | 27.3 |
| `iphone_13` | iPhone 13 | 27.3 |
| `iphone_12` | iPhone 12 | 27.3 |

Formato do User-Agent do iOS: `WhatsApp/<version> iOS/<osVersion> Device/<model>`, com os espaços do modelo como sublinhados (`iPhone_18_Pro_Max`)

### Perfis Android

Valores disponíveis para `WA_DEVICE` quando `WA_OS=android`:

| Chave do perfil | Dispositivo | Versão do Android |
|---|---|---|
| `samsung_s26_ultra` | Samsung Galaxy S26 Ultra | 17 |
| `samsung_s26` | Samsung Galaxy S26 | 17 |
| `samsung_a57` | Samsung Galaxy A57 5G | 17 |
| `samsung_a56` | Samsung Galaxy A56 5G | 17 |
| `samsung_a36` | Samsung Galaxy A36 5G | 17 |
| `samsung_a17_5g` | Samsung Galaxy A17 5G | 17 |
| `pixel_11_pro` | Pixel 11 Pro | 17 |
| `pixel_10_pro` | Pixel 10 Pro | 17 |
| `pixel_9_pro` | Pixel 9 Pro | 17 |
| `pixel_8_pro` | Pixel 8 Pro | 17 |
| `pixel_8` | Pixel 8 | 17 |
| `pixel_7` | Pixel 7 | 17 |
| `pixel_7a` | Pixel 7a | 17 |
| `samsung_s25_ultra` | Samsung Galaxy S25 Ultra | 17 |
| `samsung_s25` | Samsung Galaxy S25 | 17 |
| `samsung_s24` | Samsung Galaxy S24 | 17 |
| `samsung_s23_ultra` | Samsung Galaxy S23 Ultra | 17 |
| `samsung_s23` | Samsung Galaxy S23 | 17 |
| `samsung_a55` | Samsung Galaxy A55 | 17 |
| `samsung_a35_5g` | Samsung Galaxy A35 5G | 17 |
| `samsung_a16_5g` | Samsung Galaxy A16 5G | 17 |
| `samsung_a15_5g` | Samsung Galaxy A15 5G | 16 |
| `samsung_a14` | Samsung Galaxy A14 | 15 |
| `samsung_a05s` | Samsung Galaxy A05s | 15 |
| `redmi_note_13` | Redmi Note 13 5G | 15 |
| `oneplus_12` | OnePlus 12 | 17 |
| `oneplus_11` | OnePlus 11 | 16 |
| `xiaomi_14` | Xiaomi 14 | 16 |
| `xiaomi_13` | Xiaomi 13 | 16 |
| `oppo_find_x7` | OPPO Find X7 | 16 |
| `realme_gt5` | realme GT 5 Pro | 16 |

Formato do User-Agent do Android: `WhatsApp/<version> Android/<osVersion> Device/<manufacturer>-<modelId>`, com os espaços como sublinhados (`Google-Pixel_8_Pro`). O WhatsApp Business diz `SMBA/` em vez de `Android/`, e `SMB iOS/` em vez de `iOS/`

A versão do WhatsApp para Android vem do APK de onde o material do token foi lido. Sem esse material, ela é buscada na Google Play Store e mantida em cache na memória, e se a busca falhar o `ANDROID_VERSION_FALLBACK` é usado.

### Campos Personalizados de Dispositivo

Estas variáveis descrevem um celular que não tem perfil. Elas valem quando o `WA_DEVICE`
tem algo que não é uma chave acima, como `WA_DEVICE=custom`; um campo deixado de fora vem
do celular padrão daquele `WA_OS`. Com um perfil Android nomeado, só `WA_DEVICE_RAM` e
`WA_DEVICE_FIRST_API_LEVEL` são lidos:

| Variável | Descrição |
|---|---|
| `WA_DEVICE_MODEL` | Nome do dispositivo (ex.: `Samsung Galaxy S25+`) |
| `WA_DEVICE_MANUFACTURER` | Nome do fabricante, escrito como no `Build.MANUFACTURER` do aparelho (ex.: `samsung`) |
| `WA_DEVICE_OS_VERSION` | String da versão do SO (ex.: `15`) |
| `WA_DEVICE_BUILD` | Número da build (ex.: `AP3A.240905.015.A2`) |
| `WA_DEVICE_MODEL_ID` | Identificador do modelo (ex.: `SM-S936B`, ou `iPhone19,7` no iOS) |
| `WA_DEVICE_RAM` | RAM utilizável em GiB, como o Android reporta (ex.: `7.53`). Cada perfil nomeado carrega a sua; defina isto só para uma variante de memória diferente do mesmo modelo. |
| `WA_DEVICE_FIRST_API_LEVEL` | Só Android: o SDK com que o celular saiu de fábrica (ex.: `35`). Derivado da versão do SO quando não definido. |
| `WA_DEVICE_BOARD` | Só Android: o nome da placa, como o celular o informa em `Build.BOARD`, anunciado no user agent. Sem valor por padrão, e então deixado de fora, como o app faz quando a placa está vazia. Defina-o só com a placa real do modelo que você anuncia. |
| `WA_DEVICE_CODENAME` | Só Android: o nome interno em `Build.DEVICE` (ex.: `a56x`), ou `codename` no perfil. Uma sessão nova faz login com ele. Sem ele, o login anuncia o nome do modelo. |

### Declarando o seu SIM

O registro envia `sim_mcc` / `sim_mnc` para dizer a que rede o SIM pertence. A
tabela embutida só consegue nomear **uma operadora por país** — a Romênia é
sempre Orange, o Brasil sempre Claro — e não dá para fazer melhor, porque a
portabilidade numérica quebrou a ligação prefixo→operadora anos atrás. Adivinhar
pelo número erraria mais vezes do que a tabela erra.

Então diga qual SIM está no aparelho:

```js
const store = createNewStore('5511999999999', { simMcc: '724', simMnc: '06' })
```

| Variável | Descrição |
|---|---|
| `WA_SIM_MCC` | Código de país móvel do SIM (ex.: `724`) |
| `WA_SIM_MNC` | Código de rede móvel. **A largura importa** — `10` e `010` são redes diferentes para o servidor, então escreva exatamente como a sua operadora escreve. (No Android, `/code` e `/register` levam três dígitos, como no app.) |
| `WA_SIM_OPERATOR` | O nome da operadora que o aparelho mostra (ex.: `Vivo`), ou `simOperator` em `createNewStore`. O Android o envia no `/register`. Sem ele, o nome vem de uma tabela, ou fica vazio se a rede não estiver nela. |
| `WA_LG` | O idioma do aparelho, duas letras (ex.: `pt`). O padrão é o idioma do país do número. |
| `WA_LC` | O país configurado no aparelho, duas letras (ex.: `BR`). O padrão é o país do número. |
| `WA_DEVICE_COUNTRY` | O país que a telemetria do registro informa (a que `WA_FUNNEL_LOG=0` desliga). O padrão é `WA_LC`, senão o país do número. |

Qualquer metade do código de rede pode ser dada sozinha; a outra mantém o valor
da tabela, e nenhuma delas muda o idioma ou o país configurado. Deixe todas sem
definir e a tabela decide.

### Sobrescritas de Versão e Token

| Variável | Descrição |
|---|---|
| `WA_VERSION` | Fixa a versão do WhatsApp (ex.: `2.24.13.80`). Pula a busca ao vivo na loja, e é anunciada na conexão **no lugar da versão armazenada na sessão**. A CLI também a lê de um arquivo `.env` no diretório de trabalho, então uma deixada ali é anunciada por toda conexão feita a partir daquele diretório — que é como uma sessão funcional começa a ser recusada com [405](#quando-o-servidor-responde-405-na-conexão). Fixe-a deliberadamente e remova-a quando terminar. |
| `WA_STATIC_TOKEN` | Sobrescreve o token estático usado no cálculo do token de registro. Somente iOS — o Android não tem token estático. Sobrescreve tanto a constante do consumidor quanto a do Business. |
| `WA_GP_HASH` | Só Android: o valor `_gp` (base64) que o registro envia, o hash das permissões declaradas pelo app. Usado só quando nenhum material de APK o fornece (veja [Atestação de Dispositivo](#atestação-de-dispositivo--play-integrity-e-app-attest)); caso contrário é enviado um valor observado num cliente atual. Defina-o quando uma nova versão do WhatsApp muda a lista de permissões. |
| `WA_BUSINESS` | Registra e conecta como WhatsApp Business (`1`/`true`/`yes`/`on`). Decide a plataforma anunciada, o User-Agent, de qual APK vem o material do token, e o certificado `vname`. Veja [Registrando uma conta WhatsApp Business](#registrando-uma-conta-whatsapp-business). |

### Quando o servidor responde 405 na conexão

```
WhatsApp auth failure 405 — client outdated. The server refused the version
this connect announced, which was 2.24.10.75. That value came from WA_VERSION
in the environment — the CLI also reads it out of a .env file in the directory
it runs from — while the session itself holds 2.26.29.73. Unset WA_VERSION to
announce the session's own version again. Nothing about the session is wrong and
there is nothing to re-register.
```

**A sessão está bem e o número continua registrado.** O 405 é o servidor
recusando o *cliente*, não a conta: a versão que está sendo anunciada não é uma
que ele aceita. Registrar o número de novo é a única atitude que não pode ajudar — a
mesma versão sairia e seria recusada de forma idêntica, ao custo de um número de telefone
real e de uma solicitação de código.

A conexão anuncia exatamente uma versão, e só existem dois lugares de onde ela pode
vir:

| ordem | de onde vem a versão anunciada |
|---|---|
| 1 | `WA_VERSION`, do shell **ou de um arquivo `.env` no diretório em que o comando roda** |
| 2 | a versão armazenada no arquivo de sessão — atualizada a partir da loja da plataforma antes de cada handshake, a menos que `{ refreshVersion: false }` |

Quase todo 405 é a primeira linha vencendo sem que ninguém tenha pretendido isso.

#### Confira o `WA_VERSION` antes de qualquer coisa

A CLI carrega o `.env` do diretório de trabalho antes de fazer qualquer outra coisa, então
um `WA_VERSION` deixado nesse arquivo é anunciado por *toda* conexão iniciada a partir
daquele diretório — no lugar da versão com que a sessão foi registrada, que o
servidor teria aceitado. Nada na sessão muda, então a falha
parece uma conta morta sem ser uma.

```sh
grep -i wa_version .env ~/.env
env | grep WA_VERSION
```

Remova ou comente a linha, e conecte de novo. Desde a 5.12.17 você não precisa
sair procurando: a CLI avisa antes de conectar,

```
warning: WA_VERSION=2.24.10.75 is pinned (shell or .env in /home/you) —
connecting announces it instead of the version stored in the session. Unset it
to use the session's own.
```

e um 405 nomeia a versão que saiu e de qual dos dois lugares ela veio,
porque é isso que decide o remédio — remover a sobrescrita, ou fixar uma mais nova.

Fixe o `WA_VERSION` de forma deliberada e temporária, para forçar uma build específica:

```sh
WA_VERSION=2.26.30.3 wa connect 919634847671
```

Deixá-lo no `.env` significa que toda sessão naquela máquina o anuncia até o
dia em que ele fica desatualizado, venham essas sessões de onde vierem.

#### Mantendo a versão da própria sessão atualizada

Sem nenhuma sobrescrita, uma sessão nova anuncia a versão com a qual foi registrada, e
cada plataforma descobre isso de um jeito:

| | como a versão é encontrada | o que acontece quando isso falha |
|---|---|---|
| iOS | consultada na App Store | cai para uma versão compilada dentro da biblioteca, que fica desatualizada |
| Android | lida do APK de onde veio o material do token de registro | `wa apk-material --download` busca o atual |

**Depois disso o cliente a mantém atualizada sozinho.** Antes de cada handshake ele
pergunta à loja da plataforma qual é a build atual e grava uma mais nova na
sessão ([como](#mantendo-a-versão-anunciada-atualizada)). Com
`{ refreshVersion: false }` ele não faz isso: um número registrado hoje anuncia a
versão de hoje também no ano que vem, e um dia o servidor para de aceitá-la — um 405
sem nada de errado com a conta. Atualizar o material do APK não alcança as sessões
que já estão em disco.

O `wa refresh-version` faz o mesmo manualmente, sem conectar:

```sh
wa apk-material --download        # Android: pick up the current APK first
wa refresh-version 5568936182750  # then write its version into the session
```

```
+5568936182750  android       2.24.10.75  →  2.26.30.5

  1 session(s) updated
  read from the APK the token material came from.
  reconnect for it to be announced.
```

Ele mexe no `version` e em mais nada — as chaves, o perfil de dispositivo e o
registro ficam exatamente como estavam — e nunca leva uma sessão
para trás. A loja da qual ele lê pode estar atrás do que uma sessão já tem,
já que a Play entrega a build correspondente ao perfil de dispositivo com que foi consultada, e não
a mais nova da listagem, e anunciar uma versão mais antiga é o único
resultado que torna um 405 mais provável:

```
+40756218532  android       2.26.30.3  (kept — newer than the 2.26.29.73 available)
```

O `--all` faz isso em toda sessão do
diretório de sessões, que é o que cabe em um cron mensal para um bot que
deve ficar de pé:

```sh
wa apk-material --download && wa refresh-version --all
```

`--version 2.26.30.5` grava uma versão que você indica em vez de consultar uma. E se
o `WA_VERSION` estiver definido, o comando avisa — a sobrescrita mascararia o que ele
gravar.

Pelo Node, a mesma coisa:

```js
const { refreshSessionVersion, currentVersionFor, storeFileFor } = require('whalibmob')

const path = require('path')
const base = path.join(require('os').homedir(), '.waSession')
await refreshSessionVersion(storeFileFor(base, '5568936182750'))
await currentVersionFor({ os: 'android' })   // { version, source }
```

#### Se toda sessão Android for recusada, seja qual for a versão

Então é a biblioteca, e não a versão — atualize-a. Até a 5.12.15 os perfis de
dispositivo Android anunciavam a plataforma `3`, que é BlackBerry, um cliente que o WhatsApp
parou de construir em 2017. O servidor valida a versão anunciada do app
*contra a plataforma com a qual ela foi anunciada*, então uma build Android atual chegava
parecendo uma build BlackBerry impossível, e nada na falha nomeava a
plataforma. O iOS anunciava `1` e nunca foi afetado.

As sessões escritas antes da correção se consertam sozinhas na próxima vez que são carregadas
— a plataforma é derivada do `os` do perfil em vez de ser confiada ao arquivo —
então nada precisa ser registrado de novo.

Outro campo no mesmo payload estava errado, e não apenas incomum:
o `connectType` enviava `3` em toda reconexão, e o enum não tem `3` — os valores
válidos são `0` (celular, rádio desconhecido), `1` (wifi) e `100`–`112` para os
rádios celulares nomeados. Agora ele envia `1`.

Nada mais no payload mudou. Outros clientes não anunciam operadora
(`mcc`/`mnc` como `000`) e usam `en`/`US` independentemente do número; esta biblioteca
anuncia a operadora e o locale aos quais o número realmente pertence, e uma sessão ao vivo
foi testada contra o servidor das duas formas — nenhuma é recusada. `000/000`
é o que um aparelho sem SIM reporta, então um número com uma operadora por trás
dizendo isso é a coisa mais comum de se ser.

### Descobrindo a que o 405 se opõe

Quando a versão está certa e a conexão continua sendo recusada, pare de adivinhar:
o `tools/diagnose-405.js` roda o login uma vez por variação de payload e imprime
o que o servidor respondeu em cada uma.

```sh
node tools/diagnose-405.js 5568936182750 --session ~/.waSession/5568936182750

# installed globally:
node $(npm root -g)/whalibmob/tools/diagnose-405.js 5568936182750 --session ~/.waSession/5568936182750
```

```
what this library sends           ok — LOGIN ACCEPTED
  without the carrier (000/000)   ok — LOGIN ACCEPTED
  without the locale (en/US)      ok — LOGIN ACCEPTED
```

Seguem mais cinco linhas: sem `osBuildNumber`, o id do modelo como dispositivo, o
`phoneId` na outra caixa de letras, as três mudanças `without` juntas, e anunciado
como a outra plataforma. `--session` é a pasta das sessões ou a do próprio número
dentro dela; sem ele, é a que a CLI usa.

`405` significa que aquela linha foi recusada, `401` significa que o cliente foi aceito e só
as credenciais falharam, `ok` significa que o login passou. A primeira linha é o que
uma conexão real coloca na rede, e cada linha depois dela, menos a
`none of the above`, muda exatamente um campo, então uma linha que se comporta de forma diferente da primeira nomeia o campo a que o
servidor se opôs. Toda linha usa a sessão que já está em disco: nada é
registrado, nenhum código é solicitado, e a sessão nunca é gravada.
O `--dry-run` imprime os tamanhos do payload sem abrir um socket.

**Se a primeira linha é aceita enquanto o `wa connect` é recusado, o payload não é
o problema.** A diferença está então no que a CLI lê e esta ferramenta não —
o `WA_VERSION`, quando ele vem do `.env`. Volte para o início desta seção.

## Apoie este projeto

Se o whalibmob te poupa tempo, você pode apoiar o seu desenvolvimento.

**USDT — TRC-20 (somente rede Tron)**

```
TNxxWvAc5m5YS89uz5uSrbXC9EKPuS27aP
```

> [!WARNING]
> Este endereço é **TRC-20 na rede Tron**. Envie **somente USDT na TRC-20** para
> ele. USDT enviado em qualquer outra rede — ERC-20 (Ethereum), BEP-20 (BSC),
> Polygon ou qualquer outra — será **perdido e não pode ser recuperado**. Sempre
> confira a rede na sua carteira antes de enviar, e copie o endereço por inteiro.

O botão **Sponsor** no topo do repositório leva de volta para cá.

## Licença

MIT

. 
