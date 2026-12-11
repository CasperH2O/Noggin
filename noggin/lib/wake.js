// SPDX-License-Identifier: MIT
// Waking Jibo after Noggin put him to sleep. "Hey Jibo" then opens Noggin over a sleeping Jibo and
// his idle skill plays no wake-up for it, so Jibo would stay slumped with a thin eye (D233).
// Node 6: ES2015 only.
'use strict';
const shared = require('./events').shared, delay = require('./timing').delay;
const HUB = 'nogginAsleep';        // on Be's shared `global`: the skill and background.js both see it
const FRESH_MS = 10 * 60 * 1000;   // a later "Hey Jibo" is more likely to meet a Jibo woken by touch
const CLIP = 'Wake_Up_02';         // the short wake-up, from the sleeping pose to neutral (about 2.5 s)
const WAIT_MS = 4000;              // the longest the greeting waits for it

function hub() { return shared(HUB, () => ({at: null}), value => typeof value === 'object'); }
// Noggin has handed Jibo to idle to sleep, at `now` (ms).
function asleep(now) { const h = hub(); if (h) h.at = now; }
// The hand-over did not happen after all, or Jibo is awake again.
function clear() { const h = hub(); if (h) h.at = null; }
// True when Noggin left Jibo asleep shortly before `now`; the note is used up either way.
function take(now) {
    const h = hub(), at = h ? h.at : null;
    clear();
    return at !== null && now - at >= 0 && now - at < FRESH_MS;
}
// Plays the wake-up on `player` (an ExpressionPlayer) and resolves when it is over, at most WAIT_MS;
// without that clip, Jibo is centred instead. Never rejects.
function play(player) {
    const played = player.play(CLIP, {via: 'wake'});
    return Promise.race([played.done, delay(WAIT_MS).then(() => 'timeout')]).then(result => {
        if (result === 'missing' || result === 'failed' || result === 'REJECTED' || result === 'load_timeout') return player.centre({force: true});
        return result;
    }).catch(() => {});
}

module.exports = {asleep, clear, take, play, FRESH_MS};
