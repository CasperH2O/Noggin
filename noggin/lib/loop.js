// SPDX-License-Identifier: MIT
// Jibo's family list (the Loop) for the introduce tool: read from his knowledge base (D274), and a
// new person added through BEacon's People API (D278), the way BEacon's People page adds one.
// Noggin itself never writes the knowledge base. Node 6: ES2015 only.
'use strict';
const withTimeout = require('./timing').withTimeout, apps = require('./apps'), beacon = require('./beacon');

const READ_MS = 2000;
// BEacon saves the person, then fetches their calendar, commute and news topics from the cloud
// before it answers, so its answer can be slow (D281).
const ADD_MS = 10000;

// The Loop's people: the knowledge base's nodes, or null when they cannot be read within `timeoutMs`.
function read(jibo, timeoutMs) {
    const loop = jibo && jibo.kb && jibo.kb.loop;
    if (!loop || typeof loop.loadLoop !== 'function') return Promise.resolve(null);
    const nodes = Promise.resolve().then(() => jibo.kb.onInit ? jibo.kb.onInit() : null).then(() => loop.loadLoop())
        .then(list => Array.isArray(list) ? list : null);
    return withTimeout(nodes, timeoutMs || READ_MS, () => null).catch(() => null);
}

const idOf = node => node && (node.id || node._id);
// Adds `firstName` (already checked with apps.addableName) to the Loop through BEacon and resolves
// with the new person's id. `before`: the Loop read just before, so the new person is the one
// with that name whose id was not in it: in BEacon's answer, else in the Loop read again. BEacon may
// have saved the person even when its answer failed (a timeout, a status), so that read decides too.
// Rejects with a short reason; with `added: true` when BEacon took them but no new id is found.
// options: {timeoutMs (ADD_MS), transport, host, port} for BEacon.
function add(jibo, firstName, before, options) {
    options = options || {};
    const known = (Array.isArray(before) ? before : []).map(idOf);
    const isNew = id => typeof id === 'string' && !!id && known.indexOf(id) < 0;
    const sameName = name => apps.looseName(name) === apps.looseName(firstName);
    // The new person in the Loop as it is now, or null.
    const inLoopNow = () => read(jibo).then(loop => {
        const fresh = (loop || []).filter(node => isNew(idOf(node)) && node.data && sameName(node.data.firstName));
        return fresh.length === 1 ? idOf(fresh[0]) : null;
    });
    const request = Object.assign({timeoutMs: ADD_MS}, options, {method: 'POST', path: '/api/people', body: {firstName: firstName}});
    return beacon.json(request).then(answer => {
        const members = answer && Array.isArray(answer.members) ? answer.members : [];
        const fresh = members.filter(member => member && isNew(member.id) && sameName(member.firstName));
        if (fresh.length === 1) return fresh[0].id;
        return inLoopNow().then(id => {
            if (id) return id;
            const error = Error('added, but not found in the Loop afterwards');
            error.added = true;
            throw error;
        });
    }, error => {
        // Not running: nothing was sent. Otherwise BEacon may have saved them before it failed.
        if (error.message === 'not running') throw error;
        return inLoopNow().then(id => { if (id) return id; throw error; });
    });
}

module.exports = {read, add, ADD_MS};
