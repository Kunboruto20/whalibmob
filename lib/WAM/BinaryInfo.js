'use strict';

// What an outgoing WAM buffer is assembled from.

class BinaryInfo {
    constructor(options = {}) {
        this.protocolVersion = 5;
        this.sequence = 0;
        this.events = [];
        this.buffer = [];
        Object.assign(this, options);
    }
}

module.exports = { BinaryInfo };
