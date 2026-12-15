// Seeing someone opens Noggin (lib/face-open.js) from the background script, and the greeting
// names whom Jibo recognises ({name}, lib/lines.js and lib/controller.js). Jibo's perception
// service, family list, idle state, BEam's background api and a clock are fakes.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {source, settings, realtime, harness, untilListening, notesSent, until, sleep, require} from './helpers/conversation.mjs';
const faceOpen = require(path.join(source, 'noggin/lib/face-open.js'));
const Presence = require(path.join(source, 'noggin/lib/presence.js'));
const lines = require(path.join(source, 'noggin/lib/lines.js'));
const comeback = require(path.join(source, 'noggin/lib/comeback.js'));

function emitter() {
    const fns = [];
    return {on: f => fns.push(f), off: f => fns.splice(fns.indexOf(f), 1), fire: (...a) => fns.slice().forEach(f => f(...a)), get count() { return fns.length; }};
}
const FAMILY = {u1: {firstName: 'Emma', nickName: ''}, u2: {firstName: 'Robert', nickName: 'Bob'}};
// Jibo with `visible` as what his camera sees now (a function of nothing, so a test can change it).
function fakeJibo(over = {}) {
    const jibo = {reads: 0, asked: [], leds: [], state: 'ALERT', privacyController: {enabled: false},
        visible: [],
        // As Jibo's SDK: the visible persons have no position, the tracked faces (a Map) do.
        lps: {identity: {getVisiblePersons: () => { jibo.reads++; return jibo.visible.map(p => ({id: p.id, entityId: p.entityId})); },
            getVisibleFaces: () => new Map(jibo.visible.map(p => [p.entityId, {id: p.entityId, position: p.position}])),
            events: {idAcquired: emitter()}}},
        kb: {loop: {getUserNodeById: id => { jibo.asked.push(id); return over.slowNames ? new Promise(() => {}) : Promise.resolve(FAMILY[id] || null); }}},
        greeting: [],   // what Jibo's own greeting switch was set to, true = held back
        action: {getState: () => ({partOfDay: 'DAY', circadianState: jibo.state}),
            _runtime: {proactive: {disableProactiveTrigger: false, setDisableProactiveTrigger(off) { this.disableProactiveTrigger = off; jibo.greeting.push(off); }}}},
        jetstream: {events: {hjHeard: emitter(), globalTurnStarted: emitter()}},
        expression: {setLEDColor: c => jibo.leds.push(c.join(','))}};
    return jibo;
}
function fakeApi() {
    const api = {opened: [], showing: false, idle: true, refuse: false,
        open: data => { if (api.refuse || api.showing) return false; api.opened.push(data); api.showing = true; return true; },
        isOpen: () => api.showing, isIdle: () => api.idle && !api.showing};
    return api;
}
function fakeLog() { const lines = []; return {lines, info: m => lines.push(m), warn: m => lines.push('WARN ' + m), error: m => lines.push('ERROR ' + m)}; }
function fakeClock() {
    const c = {t: 100000, timers: [], now: () => c.t,
        setTimeout: (fn, ms) => { const id = {fn, at: c.t + ms}; c.timers.push(id); return id; },
        clearTimeout: id => { c.timers = c.timers.filter(x => x !== id); },
        advance(ms) { const end = c.t + ms; for (;;) { const next = c.timers.filter(x => x.at <= end).sort((a, b) => a.at - b.at)[0]; if (!next) break; c.timers = c.timers.filter(x => x !== next); c.t = next.at; next.fn(); } c.t = end; }};
    return c;
}
// Steps the clock in ticks, letting name lookups (promises) settle between them.
async function run(c, ms) {
    for (let done = 0; done < ms; done += faceOpen.TICK_MS) { c.advance(faceOpen.TICK_MS); await new Promise(r => setImmediate(r)); }
}
function setup(over = {}) {
    Presence.forgetNames();
    const jibo = fakeJibo(over), api = fakeApi(), log = fakeLog(), clock = fakeClock();
    const s = {mode: over.mode || 'family', cooldownMs: over.cooldownMs === undefined ? 10 * 60000 : over.cooldownMs, reads: 0};
    const w = faceOpen.watch(jibo, api, {read: () => { s.reads++; return {mode: s.mode, cooldownMs: s.cooldownMs}; }, log, now: clock.now, clock});
    return {jibo, api, log, clock, s, w};
}
const emma = {id: 'u1', entityId: 1, position: {x: 1, y: 0, z: 0}};
const stranger = (entityId, metres = 1) => ({id: 'UNKNOWN', entityId, position: {x: metres, y: 0, z: 0}});

// ---- settings ----

test('settings: face opening is off by default, a switch also in BEacon\'s popup; who is family by default; the wait 10 min', () => {
    const on = settings.SCHEMA.find(f => f.key === 'faceOpen'), who = settings.SCHEMA.find(f => f.key === 'faceOpenWho');
    const wait = settings.SCHEMA.find(f => f.key === 'faceCooldownMinutes');
    assert.equal(on.type, 'bool'); assert.equal(on.default, false); assert.equal(on.tab, 'behaviour'); assert.ok(!on.advanced);
    assert.equal(who.type, 'enum'); assert.equal(who.default, 'family');
    assert.deepEqual(who.options.map(o => o.value), ['family', 'anyone']);
    assert.equal(wait.default, 10); assert.equal(wait.min, 1); assert.equal(wait.max, 240);
    assert.ok(settings.check(who, 'everyone').error);
    const order = settings.SCHEMA.map(f => f.key);
    assert.equal(order.indexOf('faceOpen'), order.indexOf('heyJibo') + 1, 'next to "Hey Jibo"');
    const manifest = JSON.parse(fs.readFileSync(path.join(source, 'manifest.json'), 'utf8'));
    const popup = manifest.settings.find(s => s.id === 'faceOpen');
    assert.equal(popup.type, 'boolean'); assert.equal(popup.default, false);
    assert.match(settings.SCHEMA.find(f => f.key === 'greeting').help, /\{name\}/);
});

// ---- the watch ----

test('off: Jibo\'s camera is never read and nothing opens; the setting is read again every 5 s, so switching it on needs no restart', async () => {
    const {jibo, api, clock, s, w} = setup({mode: 'off'});
    jibo.visible = [emma];
    await run(clock, 20000);
    assert.equal(jibo.reads, 0); assert.equal(api.opened.length, 0);
    assert.ok(s.reads >= 4 && s.reads <= 6, 'read about every 5 s, not every tick: ' + s.reads);
    s.mode = 'family';
    await run(clock, 7000);
    assert.equal(api.opened.length, 1);
    w.stop();
});

test('family: a recognised face opens Noggin with its name, orange first; the system log has no name', async () => {
    const {jibo, api, log, clock, w} = setup();
    jibo.visible = [emma];
    await run(clock, 1500);
    assert.equal(api.opened.length, 1);
    const data = api.opened[0];
    assert.equal(data.reason, 'face'); assert.equal(data.id, 'u1'); assert.equal(data.person, 'Emma'); assert.equal(data.distance, 1);
    assert.ok(data.seenMs >= faceOpen.FAMILY_SEEN_MS);
    assert.equal(jibo.leds[0], '1,0.55,0');
    assert.ok(log.lines.some(l => /^face open: family, seen \d\.\d s, 1 m$/.test(l)), log.lines.join('\n'));
    assert.ok(!log.lines.some(l => /Emma/.test(l)));
    w.stop();
});

test('family: a face Jibo does not know never opens Noggin, however long it stays', async () => {
    const {jibo, api, clock, w} = setup();
    jibo.visible = [stranger(5)];
    await run(clock, 30000);
    assert.equal(api.opened.length, 0);
    w.stop();
});

test('family: the open waits up to 1 s for the name, then goes without it', async () => {
    const {jibo, api, clock, w} = setup({slowNames: true});
    jibo.visible = [emma];
    await run(clock, 1000);
    assert.equal(api.opened.length, 0, 'still waiting for the name');
    await run(clock, 1000);
    assert.equal(api.opened.length, 1);
    assert.equal(api.opened[0].person, null); assert.equal(api.opened[0].id, 'u1');
    w.stop();
});

test('a new family id is looked at at once, not at the next tick', async () => {
    const {jibo, api, clock, w} = setup();
    jibo.visible = [emma];
    await run(clock, 500);
    await new Promise(r => setImmediate(r));
    clock.t += 1100;   // past FAMILY_SEEN_MS without a tick
    const before = jibo.reads;
    jibo.lps.identity.events.idAcquired.fire({name: 'u1', identificationSource: 'FACE'});
    assert.equal(jibo.reads, before + 1);
    assert.equal(api.opened.length, 1);
    w.stop();
});

test('anyone: a face Jibo does not know opens after 2 s within 1.5 m; a farther one does not; one without a distance counts as close', async () => {
    let {jibo, api, clock, w} = setup({mode: 'anyone'});
    jibo.visible = [stranger(5, 1.2)];
    await run(clock, 1500);
    assert.equal(api.opened.length, 0, 'not before 2 s');
    await run(clock, 1000);
    assert.equal(api.opened.length, 1);
    assert.equal(api.opened[0].id, null); assert.equal(api.opened[0].person, null);
    w.stop();
    ({jibo, api, clock, w} = setup({mode: 'anyone'}));
    jibo.visible = [stranger(6, 2.5)];
    await run(clock, 10000);
    assert.equal(api.opened.length, 0, 'too far');
    w.stop();
    ({jibo, api, clock, w} = setup({mode: 'anyone'}));
    jibo.visible = [{id: 'UNKNOWN', entityId: 7}];
    await run(clock, 3500);
    assert.equal(api.opened.length, 1);
    w.stop();
});

test('gates: busy, Noggin open, privacy, asleep or napping, no idle state yet, or a throwing one: nothing opens', async () => {
    for (const block of [
        h => { h.api.idle = false; },
        h => { h.api.showing = true; },
        h => { h.jibo.privacyController.enabled = true; },
        h => { h.jibo.state = 'ASLEEP'; },
        h => { h.jibo.state = 'DAYTIME_NAP'; },
        h => { h.jibo.state = 'FALLING_ASLEEP'; },
        h => { h.jibo.state = 'WAKING_UP'; },
        h => { h.jibo.state = undefined; },
        h => { h.jibo.action.getState = () => { throw Error('not ready'); }; },
        h => { delete h.jibo.action; }
    ]) {
        const h = setup();
        block(h);
        h.jibo.visible = [emma];
        await run(h.clock, 5000);
        assert.equal(h.api.opened.length, 0, block.toString());
        h.w.stop();
    }
    const relaxed = setup();
    relaxed.jibo.state = 'RELAXED';
    relaxed.jibo.visible = [emma];
    await run(relaxed.clock, 1500);
    assert.equal(relaxed.api.opened.length, 1, 'relaxed is awake');
    relaxed.w.stop();
});

test('after "Hey Jibo" or a cloud turn starts, nothing opens for 30 s', async () => {
    for (const event of ['hjHeard', 'globalTurnStarted']) {
        const {jibo, api, clock, w} = setup();
        jibo.jetstream.events[event].fire();
        jibo.visible = [emma];
        await run(clock, faceOpen.TURN_QUIET_MS - 5000);
        assert.equal(api.opened.length, 0, event);
        await run(clock, 6000);
        assert.equal(api.opened.length, 1, event);
        w.stop();
    }
});

test('once per visit: whoever Jibo saw during a conversation opens nothing while they stay, and again only after 30 s out of view and the wait', async () => {
    const {jibo, api, clock, w} = setup({cooldownMs: 60000});
    jibo.visible = [emma];
    await run(clock, 1500);
    assert.equal(api.opened.length, 1);
    await run(clock, 20000);
    api.showing = false;   // the conversation ends; Emma is still there
    await run(clock, 120000);
    assert.equal(api.opened.length, 1, 'not again while she stays');
    jibo.visible = [];
    await run(clock, 20000);
    jibo.visible = [emma];
    await run(clock, 5000);
    assert.equal(api.opened.length, 1, 'away for less than 30 s');
    jibo.visible = [];
    await run(clock, 31000);
    jibo.visible = [emma];
    await run(clock, 1500);
    assert.equal(api.opened.length, 2, 'back after 30 s away, past the wait');
    w.stop();
});

test('the wait: after a conversation ends, a new face opens nothing until the cooldown is over', async () => {
    const {jibo, api, clock, w} = setup({cooldownMs: 60000});
    api.showing = true;
    await run(clock, 1000);
    api.showing = false;   // a menu-opened conversation ends with nobody in view
    jibo.visible = [emma];
    await run(clock, 50000);
    assert.equal(api.opened.length, 0);
    await run(clock, 12000);
    assert.equal(api.opened.length, 1);
    w.stop();
});

test('anyone: a stranger re-tracked under a new entity during a conversation still counts as seen', async () => {
    const {jibo, api, clock, w} = setup({mode: 'anyone', cooldownMs: 1000});
    api.showing = true;
    jibo.visible = [stranger(1)];
    await run(clock, 5000);
    api.showing = false;
    jibo.visible = [stranger(2)];
    await run(clock, 10000);
    assert.equal(api.opened.length, 0);
    jibo.visible = [];
    await run(clock, 31000);
    jibo.visible = [stranger(3)];
    await run(clock, 3500);
    assert.equal(api.opened.length, 1);
    w.stop();
});

test('a refused open puts the ring out and is not tried again while that face stays', async () => {
    const {jibo, api, log, clock, w} = setup();
    api.refuse = true;
    jibo.visible = [emma];
    await run(clock, 10000);
    assert.equal(jibo.leds.join(' '), '1,0.55,0 0,0,0');
    assert.equal(log.lines.filter(l => /did not open/.test(l)).length, 1);
    w.stop();
});

test('stop: no timer and no listener is left', async () => {
    const {jibo, clock, w} = setup();
    await run(clock, 1000);
    w.stop();
    assert.equal(clock.timers.length, 0);
    assert.equal(jibo.jetstream.events.hjHeard.count, 0);
    assert.equal(jibo.jetstream.events.globalTurnStarted.count, 0);
    assert.equal(jibo.lps.identity.events.idAcquired.count, 0);
});

test('fromResult: only a background open for a face, with its fields checked', () => {
    const r = entities => ({nlu: {intent: 'background', entities}});
    assert.deepEqual(faceOpen.fromResult(r({reason: 'face', seenAt: 5, id: 'u1', person: 'Emma', distance: 1.1, seenMs: 1200})),
        {seenAt: 5, id: 'u1', person: 'Emma', distance: 1.1, seenMs: 1200});
    assert.deepEqual(faceOpen.fromResult(r({reason: 'face', seenAt: 5, person: 7})), {seenAt: 5, id: null, person: null, distance: null, seenMs: null});
    assert.equal(faceOpen.fromResult(r({reason: 'hey_jibo', heardAt: 5})), null);
    assert.equal(faceOpen.fromResult({nlu: {intent: 'menu', entities: {reason: 'face', seenAt: 5}}}), null);
    assert.equal(faceOpen.fromResult(null), null);
});

// ---- {name} in the greeting ----

test('pickLine: {name} filled in; without a name a line without it first, else said without it', () => {
    assert.equal(lines.pickLine('n1', ['Hi {name}!'], () => 0, 'Emma'), 'Hi Emma!');
    assert.equal(lines.pickLine('n2', ['Hi {name}!', 'Hello!'], () => 0, null), 'Hello!');
    assert.equal(lines.pickLine('n3', ['Hi {name}!', 'Hello!'], () => 0.99, null), 'Hello!');
    assert.equal(lines.pickLine('n4', ['Hi, {name}!'], () => 0, null), 'Hi!');
    assert.equal(lines.fillName('{name}, good to see you!', null), 'Good to see you!');
    assert.equal(lines.fillName('Hoi {name}, alles goed?', null), 'Hoi, alles goed?');
    assert.equal(lines.fillName('Hey {NAME}', '$&'), 'Hey $&', 'a name is never read as a pattern');
    assert.equal(lines.fillName('{name}!', null), '', 'nothing but punctuation left: no line');
    assert.equal(lines.pickLine('n6', ['{name}!'], () => 0, null), '');
    assert.equal(lines.hasName(['Hi!', 'Hey {name}']), true); assert.equal(lines.hasName(['Hi!']), false); assert.equal(lines.hasName(undefined), false);
    // The last pick is the line as written, so a name does not defeat "not twice in a row" (D225).
    assert.equal(lines.pickLine('n5', ['Hi {name}!', 'Hello!'], () => 0, 'Emma'), 'Hi Emma!');
    assert.equal(lines.pickLine('n5', ['Hi {name}!', 'Hello!'], () => 0, 'Emma'), 'Hello!');
});

function visionOf(visible) {
    return {lps: {identity: {getVisiblePersons: () => visible}}, kb: {loop: {getUserNodeById: id => Promise.resolve(FAMILY[id] || null)}}};
}
const firstSaid = h => h.logs.find(e => e.kind === 'face_open');

test('greeting: opened by a face, Jibo names that person; the model gets one note before it hears them', async () => {
    Presence.forgetNames();
    const h = harness(Object.assign(visionOf([]), {config: {greeting: 'Hi {name}!'}, face: {seenAt: 1, id: 'u1', person: 'Emma', distance: 1, seenMs: 1200}}));
    h.talk.open(); await untilListening(h);
    assert.match(h.said[0], /Hi Emma!/);
    assert.equal(firstSaid(h).person, 'Emma');
    const notes = notesSent(h);
    assert.equal(notes[0], realtime.faceNote('Emma', true, 'Hi Emma!'));
    assert.match(notes[0], /because Emma came and looked at you and you said "Hi Emma!"\. They did not ask to talk/);
    h.talk.close();
});

test('greeting: opened another way, the one family member in view is named; several or none, no name', async () => {
    Presence.forgetNames();
    let h = harness(Object.assign(visionOf([{id: 'u2', entityId: 1}, {id: 'UNKNOWN', entityId: 2}]), {config: {greeting: 'Hi {name}!'}}));
    h.talk.open(); await untilListening(h);
    assert.match(h.said[0], /Hi Bob!/, 'the nickname');
    assert.equal(notesSent(h).filter(n => /came and looked/.test(n)).length, 0, 'no face note for another open');
    h.talk.close();
    h = harness(Object.assign(visionOf([{id: 'u1', entityId: 1}, {id: 'u2', entityId: 2}]), {config: {greeting: 'Hi {name}!'}}));
    h.talk.open(); await untilListening(h);
    assert.match(h.said[0], /Hi!/);
    assert.doesNotMatch(h.said[0], /Emma|Bob|\{name\}/);
    h.talk.close();
});

test('greeting: a name that does not come within 600 ms is left out; a face open without a name looks it up by id', async () => {
    const slow = {lps: {identity: {getVisiblePersons: () => [{id: 'u1', entityId: 1}]}}, kb: {loop: {getUserNodeById: () => new Promise(() => {})}}};
    Presence.forgetNames();
    let h = harness(Object.assign(slow, {config: {greeting: 'Hi {name}!'}}));
    const started = Date.now();
    h.talk.open(); await untilListening(h);
    assert.match(h.said[0], /Hi!/);
    assert.ok(Date.now() - started >= 550, 'waited for the name');
    h.talk.close();
    Presence.forgetNames();
    h = harness(Object.assign(visionOf([{id: 'u1', entityId: 1}, {id: 'u2', entityId: 2}]), {config: {greeting: 'Hi {name}!'}, face: {seenAt: 1, id: 'u2', person: null, distance: null, seenMs: 1000}}));
    h.talk.open(); await untilListening(h);
    assert.match(h.said[0], /Hi Bob!/, 'the face that opened it, though two are in view');
    assert.equal(firstSaid(h).person, 'Bob');
    h.talk.close();
});

test('greeting: with presence off the name is still said (it stays on Jibo), but the model gets no face note', async () => {
    Presence.forgetNames();
    const h = harness(Object.assign(visionOf([]), {config: {greeting: 'Hi {name}!', presence: false}, face: {seenAt: 1, id: 'u1', person: 'Emma', distance: 1, seenMs: 1200}}));
    h.talk.open(); await untilListening(h);
    assert.match(h.said[0], /Hi Emma!/);
    assert.equal(notesSent(h).length, 0);
    h.talk.close();
});

test('a comeback line never gets a name', async () => {
    Presence.forgetNames();
    const h = harness(Object.assign(visionOf([{id: 'u1', entityId: 1}]), {config: {comebackLine: 'Back, {name}.'}, resume: {pairs: [], tool: 'set_timer', said: ''}}));
    h.talk.open();
    await until(() => h.said.length > 0);
    assert.match(h.said[0], /Back\./);
    assert.doesNotMatch(h.said[0], /Emma/);
    h.talk.close();
    await sleep(10);
});

// ---- review fixes ----

test('the ring: an accepted open whose conversation never starts gives the ring back once Jibo is idle without Noggin', async () => {
    const {jibo, api, clock, w} = setup();
    // BEam accepts, Noggin shows briefly and closes before its conversation sets the ring.
    api.open = data => { api.opened.push(data); return true; };
    jibo.visible = [emma];
    await run(clock, 1500);
    assert.equal(api.opened.length, 1);
    assert.equal(jibo.leds.join(' '), '1,0.55,0');
    api.showing = true; clock.advance(400);
    api.showing = false; clock.advance(400);
    assert.equal(jibo.leds.join(' '), '1,0.55,0 0,0,0');
    w.stop();
    assert.equal(clock.timers.length, 0);
});

test('the ring: an accepted open that never shows is put out after 10 s; another skill taking over keeps its own ring', async () => {
    let h = setup();
    h.api.open = data => { h.api.opened.push(data); return true; };
    h.jibo.visible = [emma];
    await run(h.clock, 1500);
    h.jibo.visible = [];
    h.clock.advance(10500);
    assert.equal(h.jibo.leds.join(' '), '1,0.55,0 0,0,0');
    h.w.stop();
    h = setup();
    h.api.open = data => { h.api.opened.push(data); return true; };
    h.jibo.visible = [emma];
    await run(h.clock, 1500);
    h.api.idle = false;
    h.clock.advance(10500);
    assert.equal(h.jibo.leds.join(' '), '1,0.55,0', 'left to the other skill');
    h.w.stop();
});

test('a stranger seen while Jibo was busy does not stop a family member from opening Noggin', async () => {
    const {jibo, api, clock, w} = setup({cooldownMs: 1000});
    api.idle = false;
    jibo.visible = [stranger(1)];
    await run(clock, 3000);
    api.idle = true;
    // Emma walks in: first unrecognised (a new entity), then recognised, while the stranger stays.
    jibo.visible = [stranger(1), {id: 'UNKNOWN', entityId: 2}];
    await run(clock, 3000);
    jibo.visible = [stranger(1), {id: 'u1', entityId: 2}];
    await run(clock, 2000);
    assert.equal(api.opened.length, 1);
    assert.equal(api.opened[0].person, 'Emma');
    w.stop();
});

test('a clock that moves between reads within one tick still sees who is in view', async () => {
    Presence.forgetNames();
    const jibo = fakeJibo(), api = fakeApi(), clock = fakeClock();
    // Every read of the time is a millisecond later, as on the robot during a settings read.
    let drift = 0;
    const now = () => clock.t + (drift += 1);
    const w = faceOpen.watch(jibo, api, {read: () => ({mode: 'family', cooldownMs: 0}), log: fakeLog(), now, clock});
    jibo.visible = [emma];
    await run(clock, 2000);
    assert.equal(api.opened.length, 1);
    w.stop();
});

test('a throw inside a tick is logged and the watch goes on', async () => {
    const {jibo, api, log, clock, w} = setup();
    let fail = true;
    const isOpen = api.isOpen;
    api.isOpen = () => { if (fail) throw Error('busy'); return isOpen(); };
    jibo.visible = [emma];
    await run(clock, 1000);
    assert.ok(log.lines.some(l => /^WARN face open: busy/.test(l)));
    fail = false;
    await run(clock, 1500);
    assert.equal(api.opened.length, 1);
    w.stop();
});

test('names: the shared cache keeps at most 50, the oldest dropped, each for 10 min; a Presence asks again after that', async () => {
    Presence.forgetNames();
    for (let i = 0; i < 51; i++) Presence.cacheName('id' + i, 'N' + i, 1000 + i);
    assert.equal(Presence.cachedName('id0', 2000), undefined, 'the oldest is gone');
    assert.equal(Presence.cachedName('id50', 2000), 'N50');
    assert.equal(Presence.cachedName('id50', 1050 + 10 * 60000), undefined, 'stale after 10 min');
    assert.equal(Presence.cachedName('id50', 900), undefined, 'a clock that went back');
    Presence.forgetNames();
    let t = 0, asked = 0, name = 'Emma';
    const p = new Presence({kb: {loop: {getUserNodeById: () => { asked++; return Promise.resolve({firstName: name}); }}}}, () => t);
    assert.equal(await p.nameOf('u1'), 'Emma');
    name = 'Em';
    t = 5 * 60000; assert.equal(await p.nameOf('u1'), 'Emma', 'kept within 10 min');
    t = 11 * 60000; assert.equal(await p.nameOf('u1'), 'Em', 'asked again');
    assert.equal(asked, 2);
});

test('greeting: no {name} in the lines means no lookup, so "Hi!" is never held up', async () => {
    Presence.forgetNames();
    let reads = 0;
    const vision = {lps: {identity: {getVisiblePersons: () => { reads++; return [{id: 'u1', entityId: 1}]; }}}, kb: {loop: {getUserNodeById: () => new Promise(() => {})}}};
    const h = harness(Object.assign(vision, {config: {greeting: 'Hi!', presence: false}}));
    const started = Date.now();
    h.talk.open(); await untilListening(h);
    assert.equal(reads, 0);
    assert.ok(Date.now() - started < 500);
    h.talk.close();
});

test('greeting: a face Jibo does not know opened Noggin: no name, even with a family member in view', async () => {
    Presence.forgetNames();
    const h = harness(Object.assign(visionOf([{id: 'u1', entityId: 1}]), {config: {greeting: 'Hi {name}!'}, face: {seenAt: 1, id: null, person: null, distance: 1, seenMs: 3000}}));
    h.talk.open(); await untilListening(h);
    assert.match(h.said[0], /Hi!/);
    assert.match(notesSent(h)[0], /someone you don't recognise came and looked at you and you said "Hi!"/);
    h.talk.close();
});

// ---- Jibo's own greeting, and why nothing opens ----

test('Jibo\'s own greeting is held back while Noggin may open, and back on in the wait, when switched off and on stop', async () => {
    const {jibo, api, clock, s, w} = setup({cooldownMs: 60000});
    await run(clock, 500);
    assert.deepEqual(jibo.greeting, [true], 'before anyone is in view: his greeting starts the moment he recognises someone');
    jibo.visible = [emma];
    await run(clock, 1500);
    assert.equal(api.opened.length, 1);
    await run(clock, 20000);
    assert.deepEqual(jibo.greeting, [true], 'also during the conversation');
    api.showing = false;
    await run(clock, 1000);
    assert.deepEqual(jibo.greeting, [true, false], 'the wait: Jibo may greet');
    await run(clock, 61000);
    assert.deepEqual(jibo.greeting, [true, false, true]);
    s.mode = 'off';
    await run(clock, 6000);
    assert.deepEqual(jibo.greeting, [true, false, true, false]);
    s.mode = 'family';
    await run(clock, 6000);
    w.stop();
    assert.deepEqual(jibo.greeting, [true, false, true, false, true, false]);
});

test('Jibo\'s own greeting stays held back while an accepted Noggin is still on its way in', async () => {
    const {jibo, api, log, clock, w} = setup();
    api.open = data => { api.opened.push(data); return true; };
    jibo.visible = [emma];
    await run(clock, 4000);
    assert.equal(api.opened.length, 1);
    assert.deepEqual(jibo.greeting, [true]);
    assert.ok(!log.lines.some(l => /not opening/.test(l)), log.lines.join('\n'));
    await run(clock, 9000);
    assert.deepEqual(jibo.greeting, [true, false], 'Noggin never showed: given back');
    w.stop();
});

test('Jibo\'s own greeting is given back when he falls asleep, goes private or hears "Hey Jibo" or a cloud turn', async () => {
    for (const block of [
        h => { h.jibo.state = 'ASLEEP'; },
        h => { h.jibo.privacyController.enabled = true; },
        h => h.jibo.jetstream.events.hjHeard.fire(),
        h => h.jibo.jetstream.events.globalTurnStarted.fire()
    ]) {
        const h = setup();
        await run(h.clock, 1000);
        assert.deepEqual(h.jibo.greeting, [true]);
        block(h);
        await run(h.clock, 500);
        assert.deepEqual(h.jibo.greeting, [true, false], block.toString());
        h.w.stop();
    }
});

test('a family member recognised a moment after coming into view is never logged as not recognised', async () => {
    const {jibo, api, log, clock, w} = setup();
    jibo.visible = [stranger(1)];
    await run(clock, 500);
    jibo.visible = [emma];
    await run(clock, 1500);
    assert.equal(api.opened.length, 1);
    assert.ok(!log.lines.some(l => /not opening/.test(l)), log.lines.join('\n'));
    w.stop();
});

test('a conversation that waits for another skill to finish is not replaced by a face open', async () => {
    const {jibo, api, log, clock, w} = setup({cooldownMs: 60000});
    api.showing = true;
    await run(clock, 1000);
    // Noggin hands over to a game that outlasts the wait; whoever comes into view was not seen before.
    const be = {currentSkill: {assetPack: '@be/game'}}, back = [];
    const watching = comeback.watch({}, be, said => back.push(said), {own: '@be/noggin', timeoutMs: 5 * 60000,
        clock: {now: clock.now, setInterval: () => 1, clearInterval: () => {}}});
    api.showing = false; api.idle = false;
    await run(clock, 100000);
    api.idle = true;
    jibo.visible = [emma];
    await run(clock, 5000);
    assert.equal(api.opened.length, 0);
    assert.ok(log.lines.some(l => /not opening: Noggin comes back after another skill/.test(l)), log.lines.join('\n'));
    watching.cancel();   // it gives up: a face may open Noggin again
    await run(clock, 1000);
    assert.equal(api.opened.length, 1);
    w.stop();
});

test('Jibo\'s own greeting: asleep, private and off leave it alone; off already is not switched on; without the switch Noggin still opens', async () => {
    for (const block of [h => { h.jibo.state = 'ASLEEP'; }, h => { h.jibo.privacyController.enabled = true; }, h => { h.s.mode = 'off'; }]) {
        const h = setup({mode: 'off'});
        h.s.mode = 'family';
        block(h);
        await run(h.clock, 8000);
        assert.deepEqual(h.jibo.greeting, [], block.toString());
        h.w.stop();
    }
    let h = setup({mode: 'off'});
    h.s.mode = 'family';
    h.jibo.action._runtime.proactive.disableProactiveTrigger = true;
    await run(h.clock, 8000);
    h.w.stop();
    assert.deepEqual(h.jibo.greeting, []);
    h = setup({mode: 'off'});
    h.s.mode = 'family';
    delete h.jibo.action._runtime;
    h.jibo.visible = [emma];
    await run(h.clock, 8000);
    assert.equal(h.api.opened.length, 1);
    assert.equal(h.log.lines.filter(l => /cannot be held back/.test(l)).length, 1, 'said once');
    h.w.stop();
});

test('a throw in a tick gives Jibo\'s own greeting back', async () => {
    const {jibo, api, clock, w} = setup();
    await run(clock, 500);
    api.isOpen = () => { throw Error('gone'); };
    clock.advance(500);
    assert.deepEqual(jibo.greeting, [true, false]);
    w.stop();
});

test('someone Jibo saw during another skill opens Noggin once he is idle again', async () => {
    const {jibo, api, log, clock, w} = setup();
    api.idle = false;
    jibo.visible = [emma];
    await run(clock, 13000);
    assert.equal(api.opened.length, 0);
    assert.equal(log.lines.filter(l => /not opening: another skill is open/.test(l)).length, 1);
    api.idle = true;
    await run(clock, 1000);
    assert.equal(api.opened.length, 1);
    w.stop();
});

test('why a face opens nothing is logged once per visit, without names', async () => {
    const why = h => h.log.lines.filter(l => /not opening/.test(l)).map(l => l.replace('face open: not opening: ', ''));
    let h = setup();
    h.jibo.visible = [stranger(1, 1.2)];
    await run(h.clock, 20000);
    assert.deepEqual(why(h), ['a face Jibo does not recognise, 1.2 m']);
    h.jibo.visible = [];
    await run(h.clock, 31000);
    h.jibo.visible = [stranger(2, 1.2)];
    await run(h.clock, 2000);
    assert.equal(why(h).length, 2, 'a new visit');
    h.w.stop();
    h = setup({mode: 'anyone'});
    h.jibo.visible = [stranger(1, 3)];
    await run(h.clock, 5000);
    h.jibo.visible = [stranger(2, 1)];
    await run(h.clock, 1000);
    h.jibo.visible = [];
    await run(h.clock, 1000);
    assert.deepEqual(why(h), ['too far away, 3 m', 'in view too briefly, 0.5 s, 1 m']);
    h.w.stop();
    h = setup({cooldownMs: 60000});
    h.jibo.visible = [emma];
    await run(h.clock, 12000);
    h.api.showing = false;
    await run(h.clock, 90000);
    assert.deepEqual(why(h), ['the wait after a conversation', 'already seen since a conversation, 1 m']);
    assert.ok(!h.log.lines.some(l => /Emma/.test(l)));
    h.w.stop();
});
