// SPDX-License-Identifier: MIT
// BEacon's HTTP API on the robot (BEam's BEacon documents it), reached with the `jibo-apis`
// permission: its list of custom skills for the settings page (lib/server.js) and its family list
// for adding a person (lib/loop.js). BEacon runs in the same Be process, on port 8123.
// Node 6: ES2015 only.
'use strict';
const requestJson = require('./http').requestJson;

const PORT = 8123;
const TIMEOUT_MS = 4000;
const MAX_BYTES = 4 * 1024 * 1024;

// One call to BEacon. options: {path, method (GET), body (sent as JSON), host (127.0.0.1), port
// (BEACON_PORT or 8123), timeoutMs (4 s), transport (Node's http), track(abort)}. Resolves the
// parsed answer; rejects with Error('not running'), Error('status N'), Error('not JSON') or the
// request's own error (a timeout says how long it waited).
function json(options) {
    const timeoutMs = options.timeoutMs || TIMEOUT_MS;
    const target = {protocol: 'http:', hostname: options.host || '127.0.0.1', port: options.port || Number(process.env.BEACON_PORT) || PORT, path: options.path};
    return requestJson({target: target, method: options.method, body: options.body, transport: options.transport || require('http'),
        timeoutMs: timeoutMs, timeoutMessage: 'no answer in ' + timeoutMs / 1000 + ' s', maxBytes: MAX_BYTES, track: options.track})
        .then(r => {
            if (r.status !== 200) throw Error('status ' + r.status);
            if (r.json === null) throw Error('not JSON');
            return r.json;
        }, error => { throw error.code === 'ECONNREFUSED' ? Error('not running') : error; });
}

module.exports = {json, PORT, TIMEOUT_MS};
