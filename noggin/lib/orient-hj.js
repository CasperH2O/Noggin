// SPDX-License-Identifier: MIT
// Jibo turns his body toward a "Hey Jibo" (the action system's goal "Hey Jibo": a look command that
// outranks a dance's motors), also while Noggin holds the hotword off: that mode only silences
// jetstream's hjHeard event. The switch `jibo.action.configure({orientToHJ})` is global and has
// no counter, so a hold counts the parties that need it off (a dance, a cloud handover) and puts it
// back only when the last one lets go. Switched off by someone else: left alone, never switched on.
// The holds live on Be's `global`, which outlives a skill page. Every hold carries a deadline: a page
// torn down without letting go (its timers die with it) leaves a hold nobody will release, and the next
// hold drops it instead of counting it for ever.
// Node 6: ES2015 only.
'use strict';
const shared = require('./events').shared;

const HUB = 'nogginOrientHj';
const MAX_HOLD_MS = 120000;   // the longest any hold lasts, whatever limit its party gives

// list: the live holds' records {until}.
function hub() { return shared(HUB, () => ({list: []}), value => typeof value === 'object' && Array.isArray(value.list)); }

// Turning to "Hey Jibo" off for one party. Returns release() (idempotent, never throws), or null
// when this party did not switch it (no action system, switched off by another skill, or refused).
// maxMs: released after that long even if the party never lets go (at most MAX_HOLD_MS).
function hold(jibo, maxMs) {
    const action = jibo && jibo.action, state = hub();
    if (!state || !action || typeof action.configure !== 'function') return null;
    const limit = maxMs > 0 ? Math.min(maxMs, MAX_HOLD_MS) : MAX_HOLD_MS, now = Date.now();
    const live = state.list.filter(record => record.until > now), dropped = live.length < state.list.length;
    state.list = live;
    if (live.length === 0) {
        // A switch that is off after holds nobody released is still ours.
        if (!dropped && action.hjGoalProvider && action.hjGoalProvider.listening === false) return null;
        try { action.configure({orientToHJ: false}); } catch (_) { return null; }
    }
    const record = {until: now + limit};
    state.list.push(record);
    let done = false, timer = null;
    const release = () => {
        if (done) return;
        done = true;
        if (timer !== null) { clearTimeout(timer); timer = null; }
        const at = state.list.indexOf(record);
        if (at < 0) return;   // dropped as stale by a later hold: that one owns the switch now
        state.list.splice(at, 1);
        if (state.list.length > 0) return;
        try { action.configure({orientToHJ: true}); } catch (_) {}
    };
    // Wrapped: a stored timer function called as a method throws in Be's page.
    timer = setTimeout(() => { timer = null; release(); }, limit);
    return release;
}

module.exports = {hold};
