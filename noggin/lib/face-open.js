// SPDX-License-Identifier: MIT
// Seeing someone opens Noggin (settings faceOpen and faceOpenWho, off by default, D248). Runs in
// background.js. Jibo has no gaze signal: his face detector only finds faces turned to him, so a
// face that stays in view stands in for someone looking at him. Family: a face Jibo recognises
// opens Noggin as soon as he knows who it is. Anyone: also a face he does not know, seen for
// ANYONE_MS within ANYONE_M. While Noggin could open, Jibo's own arrival greeting is held back: it
// outranks Noggin and would start first (D257).
// Only while Jibo is idle and awake, and once per visit: a face seen during a conversation opens
// Noggin again only after it was out of view for AWAY_MS, and never within the cooldown after it
// (D250, D258). Why a face in view does not open Noggin is logged once per visit (D259).
// Node 6: ES2015 only.
'use strict';
const Presence = require('./presence'), subscribe = require('./events').subscribe;
const greetingHold = require('./greeting-hold'), comeback = require('./comeback');
const BUSY = require('./ring').BUSY, OFF = require('./ring').OFF;
const REASON = 'face';

const TICK_MS = 500;            // how often Jibo looks while face opening is on
const MODE_MS = 5000;           // the settings are read this often, so a change applies within it
const FAMILY_SEEN_MS = 1000;    // a recognised face in view at least this long
const OPEN_NAME_WAIT_MS = 1000; // the open waits this long for that face's name, then goes without
const ANYONE_MS = 2000;         // an unknown face in view this long; the detector often loses a face after 2 to 3 s (D260)
const ANYONE_M = 1.5;           // and this close; a face without a distance counts as close
const AWAY_MS = 30000;          // out of view this long before a face seen during a conversation counts again
const TURN_QUIET_MS = 30000;    // nothing opens this long after "Hey Jibo" or a cloud turn starts (D250)
// After an accepted open the ring is watched this often, and given up after RING_MAX_MS.
const RING_MS = 400, RING_MAX_MS = 10000;
// Why a face in view opens nothing, for the system log (D259).
const WHY = {
    private: 'Jibo is in privacy mode', asleep: 'Jibo is asleep or just started', turn: 'just after "Hey Jibo" or a cloud turn',
    cooldown: 'the wait after a conversation', comeback: 'Noggin comes back after another skill', busy: 'another skill is open', spent: 'already seen since a conversation',
    unknown: 'a face Jibo does not recognise', far: 'too far away', soon: 'in view too briefly'
};
// Idle's circadian states in which Jibo is awake; any other, or none yet, opens nothing (D251).
const AWAKE = ['ALERT', 'RELAXED'];

// True when idle reports Jibo awake.
function awake(jibo) {
    try {
        const action = jibo.action, state = action && typeof action.getState === 'function' ? action.getState() : null;
        return !!state && AWAKE.indexOf(state.circadianState) >= 0;
    } catch (_) { return false; }
}

// What opened Noggin, when it was a face: {seenAt, id, person, distance, seenMs} or null. BEam
// hands the background script's data over as result.nlu.entities.
function fromResult(result) {
    const nlu = result && result.nlu, data = nlu && nlu.intent === 'background' ? nlu.entities : null;
    if (!data || data.reason !== REASON || typeof data.seenAt !== 'number') return null;
    const text = value => typeof value === 'string' && value ? value.slice(0, 64) : null;
    return {seenAt: data.seenAt, id: text(data.id), person: text(data.person),
        distance: typeof data.distance === 'number' ? data.distance : null, seenMs: typeof data.seenMs === 'number' ? data.seenMs : null};
}

// jibo: Jibo's SDK; api: BEam's background api ({open, isOpen, isIdle}).
// options: {read() -> {mode: 'off'|'family'|'anyone', cooldownMs} (read every MODE_MS), log, now(),
// clock: {setTimeout, clearTimeout}}. Returns {stop()}.
function watch(jibo, api, options) {
    const log = options.log, now = options.now || Date.now;
    // Wrapped: a stored timer function called as a method throws in Be's page.
    const clock = options.clock || {setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: id => clearTimeout(id)};
    const js = jibo.jetstream, events = js && js.events || {};
    const identityEvents = jibo.lps && jibo.lps.identity && jibo.lps.identity.events || {};
    let stopped = false, timer = null, ringTimer = null, presence = null;
    let mode = 'off', cooldownMs = 0, readAt = null;
    // Faces seen during a conversation, by entity and family id -> when last seen; strangersAt: the
    // same for any face Jibo does not know, since its entity may change while it stays in view.
    let spent = new Map(), strangersAt = null;
    let wasOpen = false, endedAt = null, quietUntil = -Infinity, openingUntil = -Infinity;
    let logged = new Set(), brief = null, lastFaceAt = null; // what this visit has logged
    const holdGreeting = greetingHold.create(jibo, log);
    const idle = () => typeof api.isIdle === 'function' && api.isIdle();
    const isPrivate = () => !!(jibo.privacyController && jibo.privacyController.enabled);
    const ring = color => {
        try { if (!isPrivate() && jibo.expression && jibo.expression.setLEDColor) jibo.expression.setLEDColor(color); } catch (_) {}
    };
    const schedule = ms => { if (!stopped) timer = clock.setTimeout(tick, ms); };
    const reset = () => {
        presence = null; spent = new Map(); strangersAt = null;
        logged = new Set(); brief = null; lastFaceAt = null;
    };
    const readSettings = t => {
        readAt = t;
        let read = null;
        try { read = options.read(); } catch (error) { log.warn('face open: settings unreadable: ' + error.message); }
        const next = read && (read.mode === 'family' || read.mode === 'anyone') ? read.mode : 'off';
        if (next !== mode) log.info('face opening: ' + next);
        mode = next;
        cooldownMs = read && typeof read.cooldownMs === 'number' ? read.cooldownMs : 0;
    };
    const keysOf = face => [face.entity, face.id ? 'id:' + face.id : null].filter(Boolean);
    const markSpent = (face, t) => {
        keysOf(face).forEach(key => spent.set(key, t));
        if (!face.id) strangersAt = t;
    };
    // Still in view while idle: its own marks stay fresh. The strangers' mark is never copied to a
    // face's entity, which may turn out to be a family member once recognised.
    const keepSpent = (face, t) => {
        keysOf(face).forEach(key => { if (spent.has(key)) spent.set(key, t); });
        if (!face.id && strangersAt !== null && t - strangersAt < AWAY_MS) strangersAt = t;
    };
    const isSpent = (face, t) => keysOf(face).some(key => spent.has(key)) || (!face.id && strangersAt !== null && t - strangersAt < AWAY_MS);
    // A face out of view for AWAY_MS counts again.
    const expire = t => {
        spent.forEach((at, key) => { if (t - at >= AWAY_MS) spent.delete(key); });
        if (strangersAt !== null && t - strangersAt >= AWAY_MS) strangersAt = null;
    };
    // Why this face opens nothing (a key of WHY), or null when it may.
    const faceBlock = (face, t) => {
        if (isSpent(face, t)) return 'spent';
        if (face.id) {
            const askedAt = presence.asking.get(face.id), naming = askedAt !== undefined && t - askedAt < OPEN_NAME_WAIT_MS;
            return naming || t - face.first < FAMILY_SEEN_MS ? 'soon' : null;
        }
        // Jibo may still be recognising a face that just came into view.
        if (mode !== 'anyone') return t - face.first < FAMILY_SEEN_MS ? 'soon' : 'unknown';
        if (typeof face.distance === 'number' && face.distance > ANYONE_M) return 'far';
        return t - face.first < ANYONE_MS ? 'soon' : null;
    };
    // Why no face may open Noggin now (a key of WHY), or null when one may.
    const block = t => {
        if (isPrivate()) return 'private';
        if (!awake(jibo)) return 'asleep';
        if (t < quietUntil) return 'turn';
        if (endedAt !== null && t - endedAt < cooldownMs) return 'cooldown';
        // The conversation goes on once the other skill is done: a new one would lose it (D261).
        if (comeback.pending(t)) return 'comeback';
        return null;
    };
    const metres = face => typeof face.distance === 'number' ? ', ' + face.distance + ' m' : '';
    const seconds = ms => (ms / 1000).toFixed(1) + ' s';
    const explain = (why, detail) => {
        if (logged.has(why)) return;
        logged.add(why);
        log.info('face open: not opening: ' + WHY[why] + (detail || ''));
    };
    // The face to open for, or null: a recognised one first, also while its name is on its way.
    const pick = (inView, t) => {
        brief = null;
        const faces = inView.slice().sort((a, b) => (b.id ? 1 : 0) - (a.id ? 1 : 0));
        for (let i = 0; i < faces.length; i++) {
            const why = faceBlock(faces[i], t);
            if (!why) return faces[i];
            // Too brief is only known once the face is gone (look()).
            if (why === 'soon') { brief = faces[i]; if (faces[i].id) return null; }
            else explain(why, metres(faces[i]));
        }
        return null;
    };
    const stopRing = () => { if (ringTimer !== null) { clock.clearTimeout(ringTimer); ringTimer = null; } };
    // Orange until Noggin's conversation owns the ring. Back on idle without Noggin (it closed before
    // its conversation started) or RING_MAX_MS without it: off again. Another skill owns its own ring.
    const holdRing = since => {
        stopRing();
        let seenOpen = false;
        const step = () => {
            ringTimer = null;
            if (stopped) return;
            if (api.isOpen()) seenOpen = true;
            else if (!idle()) return;
            else if (seenOpen) { ring(OFF); return; }
            if (now() - since >= RING_MAX_MS) { if (!seenOpen) ring(OFF); return; }
            ringTimer = clock.setTimeout(step, RING_MS);
        };
        ringTimer = clock.setTimeout(step, RING_MS);
    };
    const openFor = (face, inView, t) => {
        // Checked again right before the open.
        if (api.isOpen() || !idle() || block(t)) return;
        const name = face.id ? presence.nameFor(face.id) || null : null, seenMs = t - face.first;
        ring(BUSY);
        let opened = false;
        try {
            opened = api.open({reason: REASON, seenAt: t, id: face.id || null, person: name,
                distance: typeof face.distance === 'number' ? face.distance : null, seenMs: seenMs});
        } catch (error) { log.warn('face open: open threw: ' + (error && error.message)); }
        // Seen now either way: a refused open is not tried again until the face comes back.
        inView.forEach(f => markSpent(f, t));
        if (!opened) { ring(OFF); log.warn('face open: Noggin did not open'); return; }
        wasOpen = true;
        openingUntil = t + RING_MAX_MS;
        holdRing(t);
        // No name in the system log; the conversation log keeps it.
        log.info('face open: ' + (face.id ? 'family' : 'someone') + ', seen ' + seconds(seenMs) + metres(face));
    };
    // A throw inside never ends the watch: the next tick is always scheduled.
    function tick() {
        timer = null;
        if (stopped) return;
        try { look(); } catch (error) { holdGreeting(false); log.warn('face open: ' + (error && error.message)); }
        schedule(mode === 'off' ? MODE_MS : TICK_MS);
    }
    function look() {
        const t = now();
        if (readAt === null || t - readAt >= MODE_MS || t < readAt) readSettings(t);
        if (mode === 'off') { holdGreeting(false); reset(); return; }
        presence = presence || new Presence(jibo, now);
        // The same time for the faces as for this tick, so `face.last === t` picks those in view now.
        presence.look(t);
        const open = api.isOpen();
        if (wasOpen && !open) endedAt = t;
        wasOpen = open;
        expire(t);
        const inView = [];
        presence.faces.forEach(face => { if (face.last === t) inView.push(face); });
        if (inView.length) lastFaceAt = t;
        else if (brief) { explain('soon', ', ' + seconds(brief.last - brief.first) + metres(brief)); brief = null; }
        else if (lastFaceAt !== null && t - lastFaceAt >= AWAY_MS) { logged = new Set(); lastFaceAt = null; }
        const blocked = block(t);
        // Also just after an accepted open: until Noggin's screen is up, `open` is still false, which
        // above counts as a conversation that ended, so `blocked` is already 'cooldown'.
        holdGreeting(!blocked || t < openingUntil);
        // In a conversation whoever is in view has been seen this visit; afterwards a spent face
        // stays spent for as long as it is in view.
        if (open) { inView.forEach(face => markSpent(face, t)); return; }
        inView.forEach(face => keepSpent(face, t));
        if (!inView.length || t < openingUntil) return;
        const why = blocked || (idle() ? null : 'busy');
        if (why) { brief = null; explain(why); return; }
        const face = pick(inView, t);
        if (face) openFor(face, inView, t);
    }
    const quiet = () => { quietUntil = now() + TURN_QUIET_MS; };
    // A new family id: look now rather than at the next tick.
    const onId = () => {
        if (stopped || mode === 'off' || timer === null) return;
        clock.clearTimeout(timer);
        timer = null;
        tick();
    };
    const undo = [subscribe(events.hjHeard, quiet), subscribe(events.globalTurnStarted, quiet), subscribe(identityEvents.idAcquired, onId)].filter(Boolean);
    tick();
    return {stop: () => {
        stopped = true;
        if (timer !== null) { clock.clearTimeout(timer); timer = null; }
        stopRing();
        undo.forEach(fn => fn());
        holdGreeting(false);
        reset();
    }};
}

module.exports = {watch, fromResult, TICK_MS, FAMILY_SEEN_MS, ANYONE_MS, AWAY_MS, TURN_QUIET_MS};
