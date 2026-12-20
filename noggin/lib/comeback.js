// SPDX-License-Identifier: MIT
// After Noggin hands an action to another skill (@be/clock), come back to Noggin once that
// skill is done: Jibo is back on @be/idle and quiet. Meanwhile, record what Jibo says,
// so the conversation can carry on from it.
//
// Adapted from BEam's Agent Mode, @be/be skills/agent/comeback.js (BSD-3-Clause,
// Copyright (c) 2026, Zane V): the polling watcher, the speech recording and the relaunch.
// Added here: no relaunch while privacy is on, an own-skill name, and a reason on giving up.
// QUIET_MS is long enough for Jibo's speech to settle before Noggin comes back (D120).
// Node 6 / Chrome 53: ES2015 only.
'use strict';

const subscribe = require('./events').subscribe, shared = require('./events').shared, IDLE = require('./apps').IDLE;
const TIMEOUT_MS = 180000, QUIET_MS = 1500, POLL_MS = 250;
// Apps that say the answer to the question they were opened with and close, leaving no listen to wait
// out: after them the quiet is shorter (D271). Others may ignore the question and listen (Magic Eight Ball).
const ANSWERED_QUIET_MS = 500, ANSWERS_AND_CLOSES = ['@be/look-it-up'];
// The quiet to wait for after a handover ({target, args}).
function quietFor(state) {
    const asked = state && state.args && state.args.question;
    return asked && ANSWERS_AND_CLOSES.indexOf(state.target) >= 0 ? ANSWERED_QUIET_MS : QUIET_MS;
}
// Introductions takes a few minutes per person, more with retries or a second person: Noggin
// waits at least LONG_MS for it, whatever `comebackMinutes` says (D275).
const LONG_MS = 20 * 60000, LONG_SKILLS = ['@be/introductions'];
// How long to wait for the skill a handover ({target}) opened, given the setting's `configMs`.
function timeoutFor(state, configMs) {
    return state && LONG_SKILLS.indexOf(state.target) >= 0 ? Math.max(configMs || 0, LONG_MS) : configMs;
}
// What the other skill said goes back to the model; an app may talk for up to an hour (D40).
const SAID_MAX = 2000;
// Until when Noggin may still come back, on Be's `global` for the face watch in background.js
// (D261). A deadline, so a page torn down while waiting leaves nothing that lasts. ARRIVE_MS: the
// reopened Noggin is up well within it.
const PENDING = 'nogginComeback', ARRIVE_MS = 15000;
function pendingHub() { return shared(PENDING, () => ({until: 0}), value => typeof value.until === 'number') || {until: 0}; }
// True while a conversation waits for another skill to finish.
function pending(now) { return now < pendingHub().until; }

// ESML ("<speak><anim .../> it's 3:15 . </speak>") -> plain words.
function plain(esml) {
    const text = esml && typeof esml === 'object' ? esml.esml || esml.text || '' : esml;
    return String(text || '').replace(/<[^>]*>/g, ' ').replace(/\s+([.,!?;:])/g, '$1').replace(/\s+/g, ' ').trim();
}

// Calls back(said) once Jibo has left `own` for another skill, is back on @be/idle and has
// been quiet for QUIET_MS. Gives up (onGiveUp(reason)) on "Hey Jibo" once he is back on
// idle (a new request), after `timeoutMs`, if privacy is on, or on cancel(). With `leaveMs`,
// also when no other skill took over within that time ('never_left', D42).
function watch(jibo, be, back, options) {
    options = options || {};
    const own = options.own, clock = options.clock || {setInterval: (fn, ms) => setInterval(fn, ms), clearInterval: id => clearInterval(id), now: () => Date.now()};
    const timeoutMs = options.timeoutMs || TIMEOUT_MS, quietMs = options.quietMs || QUIET_MS, giveUp = options.onGiveUp || (() => {}), leaveMs = options.leaveMs || 0;
    const said = [], start = clock.now(), restore = [];
    let saidChars = 0;
    let left = false, quietSince = null, done = false, lastKey = null;
    pendingHub().until = start + timeoutMs;
    // Record both speech paths; skip a line the other path just recorded.
    function record(target, key) {
        if (!target || typeof target[key] !== 'function') return;
        const original = target[key];
        const wrapped = function (text) {
            // The same line often passes both paths (embodied speech hands it to tts), with
            // different case, punctuation or spacing ("7:30 AM" / "7: 30AM"): keep it once.
            const line = plain(text), key = line.toLowerCase().replace(/[^a-z0-9]+/g, '');
            if (line && key !== lastKey && saidChars < SAID_MAX) { said.push(line); saidChars += line.length + 1; }
            if (line) lastKey = key;
            return original.apply(this, arguments);
        };
        target[key] = wrapped;
        restore.push(() => { if (target[key] === wrapped) target[key] = original; });
    }
    record(jibo.tts, 'speak');
    record(jibo.embodied && jibo.embodied.speech, 'speak');
    // The action's own listening fires hjHeard while it runs; only a "Hey Jibo" after Jibo is back on idle is a new request.
    const hotword = jibo.jetstream && jibo.jetstream.events && jibo.jetstream.events.hjHeard;
    const unhotword = subscribe(hotword, () => { if (quietSince !== null) finish(false, 'hotword'); });
    const talking = () => !!(jibo.tts && jibo.tts.isTalking);
    const timer = clock.setInterval(() => {
        const current = be && be.currentSkill, skill = current && current.assetPack;
        if (skill && skill !== IDLE && skill !== own) left = true;
        if (clock.now() - start > timeoutMs) return finish(false, 'timeout');
        if (!left && leaveMs && clock.now() - start > leaveMs) return finish(false, 'never_left');
        if (!left || skill !== IDLE || talking()) { quietSince = null; return; }
        if (quietSince === null) quietSince = clock.now();
        else if (clock.now() - quietSince >= quietMs) {
            if (jibo.privacyController && jibo.privacyController.enabled) finish(false, 'privacy');
            else finish(true);
        }
    }, options.pollMs || POLL_MS);
    function finish(ok, reason) {
        if (done) return; done = true;
        clock.clearInterval(timer);
        pendingHub().until = ok ? clock.now() + ARRIVE_MS : 0;
        restore.forEach(undo => undo());
        if (unhotword) unhotword();
        if (ok) back(said.join(' ').slice(0, SAID_MAX));
        else giveUp(reason || 'cancelled', clock.now() - start);
    }
    return {cancel: () => finish(false, 'cancelled')};
}

// Open `skillID` again the way BEam's Agent Mode comes back: a skill relaunch, which Be turns
// into a redirect to that skill. skipSurprises: no "element of surprise" after it.
function relaunch(jibo, skillID) {
    const result = {asr: {text: '', confidence: 1}, nlu: {intent: 'talk_resume', entities: {}}, match: {skillID: skillID, onRobot: true, skipSurprises: true}};
    const events = jibo.globalEvents;
    if (events && typeof events.onSkillRelaunch === 'function') { events.onSkillRelaunch({result: result}); return true; }
    if (events && events.skillRelaunch && typeof events.skillRelaunch.emit === 'function') { events.skillRelaunch.emit(result); return true; }
    return false;
}

module.exports = {watch, relaunch, plain, pending, quietFor, timeoutFor, QUIET_MS, ANSWERED_QUIET_MS, LONG_MS};
