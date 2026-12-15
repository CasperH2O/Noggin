// SPDX-License-Identifier: MIT
// Jibo's own unprompted cloud launches, above all his greeting for someone who arrives, switched
// off while Noggin could open on a face (lib/face-open.js, D257). The switch is internal to Jibo's
// action system: without it Noggin still opens, but his greeting may win. Only the face watch uses it.
// Node 6: ES2015 only.
'use strict';

// Returns set(hold): true switches the greeting off, false back on. Safe to call on every tick;
// never throws. A greeting that was off already is not Noggin's to switch on.
function create(jibo, log) {
    let held = null;         // the action system's detector while Noggin has it switched off
    let missing = false;     // the warning is logged once
    const take = () => {
        const runtime = jibo.action && jibo.action._runtime, proactive = runtime && runtime.proactive;
        if (!proactive || typeof proactive.setDisableProactiveTrigger !== 'function') {
            if (!missing) log.warn('face open: Jibo\'s own greeting cannot be held back here');
            missing = true;
            return;
        }
        if (proactive.disableProactiveTrigger) return;
        proactive.setDisableProactiveTrigger(true);
        held = proactive;
        log.info('face open: Jibo\'s own greeting is held back');
    };
    const giveBack = () => {
        const own = held;
        held = null;
        own.setDisableProactiveTrigger(false);
        log.info('face open: Jibo\'s own greeting is back on');
    };
    return hold => {
        if (hold === !!held) return;
        try { if (hold) take(); else giveBack(); }
        catch (error) { log.warn('face open: Jibo\'s own greeting: ' + (error && error.message)); }
    };
}

module.exports = {create};
