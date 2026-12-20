// SPDX-License-Identifier: MIT
// Noggin: running the model's tool calls, mixed into Conversation (lib/controller.js). What each
// tool does is planned in lib/actions.js; here it runs: in Noggin (dance, volume, clock, memory,
// facts), as a handover to another skill, or as a question to Jibo's cloud.
// Node 6 / Chrome 53: ES2015 only.
'use strict';
const voice = require('./voice');
const catalog = require('./catalog'), ttsText = require('./tts-text'), actions = require('./actions'), clock = require('./clock'), apps = require('./apps');
const delay = require('./timing').delay, orientHj = require('./orient-hj');
const heyJibo = require('./hey-jibo'), wake = require('./wake'), realtime = require('./realtime-session');

const MAX_ROUNDS = 2;        // tool rounds in a row before the model must answer without one
const RECENT_DANCES = 3;     // no dance again within this many dances (unless asked for "again")
const DANCE_SPEAK_MS = 40000;  // the longest a dance with its music may take (D114)
// Turning to "Hey Jibo" stays off at most this long: a dance refused by its voice is played again without words (D255).
const DANCE_ORIENT_MAX_MS = 2 * DANCE_SPEAK_MS + 20000;
// What a speak resolved with, short enough for the log.
function brief(value) {
    if (value === undefined) return null;
    if (typeof value === 'string') return value.slice(0, 60);
    try { return JSON.stringify(value).slice(0, 120); } catch (_) { return typeof value; }
}

// The animations embodied speech is still playing, from its own list. `jibo.embodied.speech` is only
// a set of wrapper functions without it: the list is on the real object behind `_embodied` (not
// documented, so null where it is not there). Read fresh every time: speech replaces the array.
function playingKeys(jibo) {
    try {
        const real = jibo && jibo.embodied && jibo.embodied._embodied && jibo.embodied._embodied.speech;
        return real && Array.isArray(real.playingKeys) ? real.playingKeys : null;
    } catch (_) { return null; }
}
// The names of the first few, for the log (an entry is an animation database Playback). Never throws.
function listedNames(keys) {
    try { return keys.slice(0, 4).map(key => String(key && key.animation && key.animation.name || 'animation').slice(0, 40)); } catch (_) { return []; }
}
const KEYS_POLL_MS = 25;

const methods = {
    // Run the turn's tool calls (after its words were spoken). Results of in-Noggin tools go back to
    // the model, which answers in a follow-up reply; a handover tool ends Noggin for now.
    act(turn, calls) {
        const round = (turn.round || 0) + 1, outputs = [];
        this.state = 'acting'; this.gate = false; this.busyRing();
        let handover = null, chain = Promise.resolve();
        calls.forEach(call => {
            chain = chain.then(() => {
                if (!this.active) return;
                const started = this.now(), args = String(call.args || '').slice(0, 200);
                this.log.write({kind: 'tool_call', turn: turn.n, name: call.name, args: args});
                const done = result => {
                    this.log.write({kind: 'tool_result', turn: turn.n, name: call.name, ok: result.ok !== false, error: result.error || undefined, ms: this.now() - started});
                    outputs.push({call: call, result: result});
                };
                if (round > MAX_ROUNDS) return done({ok: false, error: 'too many actions in a row'});
                if (handover) return done({ok: false, error: 'one action at a time: try this again afterwards'});
                const what = actions.plan(call.name, call.args, this.config);
                if (what.kind === 'handover' || what.kind === 'cloud') { handover = {call: call, plan: what}; return; }
                if (what.kind === 'error') return done({ok: false, error: what.error});
                return this.runLocal(what.run, what.args, turn).then(result => {
                    if (result && result.handover) handover = {call: call, plan: result.handover};
                    else done(result);
                });
            });
        });
        return chain.then(() => {
            if (!this.active) return;
            if (handover) return this.handOver(turn, handover, outputs, round);
            this.answer(turn, outputs, round);
        }).catch(error => this.fail(error));
    },
    // The reply said Jibo does something only a tool can do, and called none (D234): the model hears it did not happen.
    noteMissed(turn, claim) {
        if (!this.rt) return;
        this.log.write({kind: 'missed_call', turn: turn.n, tool: claim.tool});
        this.rt.send(realtime.systemItem(realtime.missedNote(claim)));
    },
    // One entry per dance: how long its speak took (a dance cut short is a short `ms`), what it waited
    // for before it started (`held_by`: what speech still listed) and how the speak ended. Never throws:
    // the dance goes on whatever the log does. `ended`: {value} or {error}, {refused: true} when the
    // voice refused the announcement (the result then belongs to Jibo's English notice, not the dance),
    // and {orient}: 'off' when the dance kept Jibo from turning to "Hey Jibo", 'not_ours' when it could not (D255).
    logDanceEnd(where, startedAt, ended, waited) {
        try {
            const entry = {kind: 'dance_end', ms: this.now() - startedAt, waited_ms: waited.ms, waited_by: waited.by, keys_wait: waited.keys};
            if (waited.held.length) entry.held_by = waited.held;
            entry.orient_hj = ended.orient;
            if (ended.refused) entry.refused = true;
            if (ended.error !== undefined) entry.error = String(ended.error && ended.error.message || ended.error).slice(0, 80);
            else entry.result = brief(ended.value);
            this.log.write(Object.assign(entry, where));
        } catch (_) {}
    },
    // Resolves 'free' when speech lists no animation still playing, 'unknown' when it has no list,
    // 'timeout' after `ms` or once the conversation closed. Its own timers end within KEYS_POLL_MS.
    playingFree(ms) {
        const stopAt = this.now() + Math.max(0, ms);
        const check = () => {
            const keys = playingKeys(this.jibo);
            if (!keys) return 'unknown';
            if (!keys.length) return 'free';
            if (!this.active || this.now() >= stopAt) return 'timeout';
            return delay(KEYS_POLL_MS).then(check);
        };
        return Promise.resolve().then(check);
    },
    // Plays one dance once the line before it is over (D240, D242); see startDance.
    dance(heard, turn, language) {
        // A dance speak that starts while the line's animations still end (their return to neutral
        // included) is ended by them: wait for the line's animation promise and Noggin's clip (at most
        // FINISH_MS), then for speech's own list of playing animations, which also holds the long clip
        // speech picks itself after a question. Both waits together at most DANCE_WAIT_MS (D268).
        const totalCap = this.constructor.DANCE_WAIT_MS;
        const waitedFrom = this.now();
        let stillBy, held = [];
        return this.untilStill(this.constructor.FINISH_MS).then(by => {
            stillBy = by;
            const listed = playingKeys(this.jibo);   // what the list wait starts with
            held = listed && listed.length ? listedNames(listed) : [];
            return this.playingFree(totalCap - (this.now() - waitedFrom));
        }).then(keys => {
            if (!this.active) throw Error('conversation closed');
            const timedOut = stillBy === 'timeout' || keys === 'timeout';
            return this.startDance(heard, turn, language, {ms: this.now() - waitedFrom, by: timedOut ? 'timeout' : 'still', keys: keys, held: held});
        });
    },
    // A dance with its own music, chosen from the words this turn's person said (`heard`, never the
    // carried talk before them): the same one again, a dance of the style they named, or a random one;
    // none of the last three when there is another.
    // Jibo may name it first (danceAnnounce), in `language` (the reply's) when given. Resolves
    // {name, style, from, announced, language} once it is over.
    // `waited` ({ms, by, keys, held}) is only logged.
    startDance(heard, turn, language, waited) {
        const speech = this.jibo.embodied && this.jibo.embodied.speech, choice = catalog.danceChoice(heard, this.random);
        const last = this.recentDances[0];
        let name, style, from;
        if (choice.again && last && (!choice.style || catalog.danceStyles(last).indexOf(choice.style) >= 0)) { name = last; from = 'again'; style = choice.style; }
        else if (choice.style) { style = choice.style; name = catalog.pickDance(style, {recent: this.recentDances, random: this.random}); from = 'keyword'; }
        else { name = catalog.pickDance(null, {recent: this.recentDances, random: this.random}); from = 'random'; }
        style = style || catalog.danceStyles(name)[0] || null;
        this.recentDances = [name].concat(this.recentDances.filter(n => n !== name)).slice(0, RECENT_DANCES);
        const announced = catalog.danceAnnounce(this.config.danceAnnounce, from, this.danceCount - this.announcedAt, this.random);
        this.danceCount++; if (announced) this.announcedAt = this.danceCount;
        // The announcement follows the reply's language (English once the conversation switched);
        // in Dutch or French only while its voice can say it, otherwise the dance goes without words (D174, D175, D177).
        if (this.englishSwitched) language = 'en';
        else language = language || (this.turn && this.turn.language) || this.language;
        const voiced = voice.voiced(language);
        const canSay = !voiced || this.voice.choose(language).language === language;
        const line = announced && canSay ? catalog.danceLine(style, this.random, language) : null;
        this.log.write(Object.assign({kind: 'speak', turn: turn === undefined ? null : turn, anim: name, dance: style, from: from},
            line ? {text: line, language: language} : {}));
        // One speak for the words and the dance: a dance right after another speak is cut short (D115).
        const tag = "<anim name='" + name + "' endNeutral='true'/>";
        const words = (line ? ttsText.speechText(line, language) + ' ' : '') + tag;
        const where = {turn: turn === undefined ? null : turn, dance: name};
        const startedAt = this.now();
        this.dancing = true;
        // A "Hey Jibo" in the dance would turn Jibo toward the voice: the dance's motors stop and its music plays on.
        // Off for the length of the speak and back on when it ends, fails or times out, and on close (D255).
        const release = this.danceOrient = orientHj.hold(this.jibo, DANCE_ORIENT_MAX_MS), orient = release ? 'off' : 'not_ours';
        const turnBack = () => { if (release) release(); if (this.danceOrient === release) this.danceOrient = null; };
        let refused = false;
        // Refused by the voice skill: the dance without words, and Jibo says right away why (D175).
        const call = !(line && voiced) ? this.timedSpeak(speech, [words], DANCE_SPEAK_MS, where)
            : this.speakThroughVoice(speech, [words, {}, {hotWords: false}], DANCE_SPEAK_MS, where).catch(error => {
                if (!voice.refused(error) || !this.active) throw error;
                refused = true;
                return this.timedSpeak(speech, [tag], DANCE_SPEAK_MS, where).then(() => this.sayEnglishNow());
            });
        return call.then(value => {
            this.dancing = false; turnBack();
            this.logDanceEnd(where, startedAt, {value: value, refused: refused, orient: orient}, waited);
            // A refused announcement switched the conversation: the model hears English now.
            return {name: name, style: style, from: from, announced: announced, language: this.englishSwitched ? 'en' : language};
        }, error => {
            this.dancing = false; turnBack();
            this.logDanceEnd(where, startedAt, {error: error || 'failed', refused: refused, orient: orient}, waited);
            // Stopped half way: back to neutral (D116).
            if (this.active && !this.isPrivate()) this.player.centre({force: true});
            throw error;
        });
    },
    // dance, about_jibo, set_volume, check_clock, remember/forget/recall, and the first step of
    // cancel_timer/cancel_alarm and introduce.
    runLocal(run, args, turn) {
        const acts = this.acts;
        if (run === 'memory') {
            return Promise.resolve().then(() => acts.memory ? acts.memory(args || {}) : {ok: false, error: 'memory is switched off for Jibo'})
                .catch(() => ({ok: false, error: 'your memory could not be read or written just now'}));
        }
        if (run === 'facts') {
            const facts = acts.facts ? String(acts.facts() || '') : '';
            return Promise.resolve(facts ? {ok: true, facts: facts} : {ok: false, error: 'no facts available: say you are not sure about that one'});
        }
        if (run === 'dance') {
            const speech = this.jibo.embodied && this.jibo.embodied.speech;
            if (!speech || typeof speech.speak !== 'function') return Promise.resolve({ok: false, error: 'Jibo cannot move right now'});
            this.speaking = true; this.state = 'acting';
            // A petting clip still playing keeps the body until it ends (D144).
            return this.petDone().then(() => this.dance(turn ? turn.own || '' : this.heard, turn ? turn.n : null, turn && turn.language))
                .then(played => Object.assign({ok: true, done: 'Jibo danced', dance: catalog.danceName(played.style, played.language)},
                    played.announced ? {announced: 'Jibo named the dance before it: do not name it again'} : {}),
                () => ({ok: false, error: 'the dance did not play'}))
                .then(result => { this.speaking = false; return result; });
        }
        if (run === 'volume') return Promise.resolve(acts.setVolume ? acts.setVolume(args || {}) : {ok: false, error: 'Jibo cannot change his volume right now'});
        if (run === 'learn') {
            // The person from the Loop, so Introductions does not ask again (D274); someone not in it
            // is offered, then added through BEacon (D278, D279). No name, or a Loop that cannot be
            // read: Introductions asks, or shows the Loop to tap.
            const learn = args || {};
            return Promise.resolve().then(() => learn.name && acts.readLoop ? acts.readLoop() : null).catch(() => null).then(loop => {
                const step = actions.introduceStep(learn, loop, this.introduceOffer, turn ? turn.n : 0);
                this.introduceOffer = step.offer;
                if (step.handover) return {handover: step.handover};
                if (step.result) return step.result;
                return this.addPerson(step.add, step.part, loop);
            });
        }
        if (run === 'clock' || run === 'cancel') {
            // Read the clock's record. check_clock answers from it, and if it can't be read the
            // clock itself answers; a cancel goes to the clock only if there is something to cancel.
            return Promise.resolve().then(() => acts.readClock ? acts.readClock() : null).catch(() => null).then(record => {
                if (run === 'clock') return record ? {ok: true, timer: record.timer, alarm: record.alarm} : {handover: actions.clockQuery()};
                const domain = args && args.domain === 'alarm' ? 'alarm' : 'timer';
                if (record && record[domain] && record[domain].set === false) return {ok: true, cancelled: false,
                    note: domain === 'alarm' ? 'no alarm is set' : 'no timer is running'};
                return {handover: actions.clockCancel(domain)};
            });
        }
        return Promise.resolve({ok: false, error: 'unknown action'});
    },
    // Adds `name` to Jibo's family through BEacon, then hands over to Introductions for them (D278).
    addPerson(name, part, loop) {
        const acts = this.acts, started = this.now();
        if (!acts.addPerson) return Promise.resolve(actions.notAdded(name, 'not available'));
        return Promise.resolve().then(() => acts.addPerson(name, loop)).then(id => {
            this.log.write({kind: 'loop_add', ok: true, name: name, ms: this.now() - started});
            return {handover: actions.addedPerson(id, name, part)};
        }, error => {
            const reason = String(error && error.message || error).slice(0, 100);
            this.log.write({kind: 'loop_add', ok: false, name: name, added: error && error.added || undefined, error: reason, ms: this.now() - started});
            return error && error.added ? actions.addedNotOpened(name) : actions.notAdded(name, reason);
        });
    },
    // Tool results back to the model, then its follow-up reply (unless the rounds ran out).
    answer(turn, outputs, round) {
        if (!this.active || !this.rt) return;
        outputs.forEach(o => this.rt.send({type: 'conversation.item.create',
            item: {type: 'function_call_output', call_id: o.call.callId, output: JSON.stringify(o.result)}}));
        if (round > MAX_ROUNDS) { this.listen(); return; }
        this.followUp(turn, round);
    },
    // A reply without new words from the person: after tool results, or on coming back.
    followUp(previous, round) {
        const now = this.now();
        // Never undefined: a follow-up has no words of its own to wait for, so pump() must not hold it (D186).
        const turn = this.turn = {n: previous ? previous.n : ++this.turns, round: round, followUp: true, stoppedAt: now, text: '', sent: 0, lines: 0,
            transcript: previous && previous.transcript || '', own: previous ? previous.own : undefined, transcriptAt: now, expressions: [], lag: [], reactionDone: true, goodbye: previous ? previous.goodbye : false,
            // The person's words for the turn before, if still to come: their item, or true when not known.
            lateItem: previous && previous.transcript === undefined ? previous.itemId || true : null};
        this.state = 'thinking'; this.gate = false; this.busyRing();
        this.guardReply(turn);
        this.rt.send({type: 'response.create'});
    },
    // Hand the action to another skill. Noggin is closed by that switch; if it does not happen
    // within actionTimeoutMs, the model hears that it failed and the conversation goes on.
    // A `cloud` plan asks Jibo's cloud a fixed phrase instead of opening a skill: Be then
    // switches to @be/nimbus, which speaks the answer.
    handOver(turn, handover, outputs, round) {
        const plan = handover.plan, call = handover.call, acts = this.acts, cloud = plan.kind === 'cloud';
        // From here on a global turn is this handover's, never the opening "Hey Jibo"'s (D132).
        this.heyJibo = null; heyJibo.release();
        const state = this.handover = {tool: call.name, target: plan.target, reason: plan.comeback ? 'handover' : 'leaves'};
        this.state = 'handover'; this.gate = false; this.busyRing();
        this.log.write({kind: 'handover', turn: turn.n, tool: call.name, target: plan.target, comeback: plan.comeback, phrase: cloud ? plan.phrase : undefined});
        const failed = error => {
            if (!this.active || this.handover !== state) return;
            this.handover = null; clearTimeout(this.handoverTimer); wake.clear();
            try { if (acts.handoverFailed) acts.handoverFailed(); } catch (_) {}
            // The cloud path gave the hotword back: the conversation goes on, so take it again.
            if (cloud && !this.hotword) this.hotwordOff();
            this.log.write({kind: 'tool_result', turn: turn.n, name: call.name, ok: false, error: error});
            const result = {ok: false, error: error};
            // Added first (D278): the person is in the Loop now, only the introductions did not start.
            if (plan.args && plan.args.added) { result.added = true; result.note = plan.args.name + ' was added to Jibo\'s family; ask to meet them again to start the introductions'; }
            // The clock did not show the time: the model can still say it.
            if (call.name === 'get_time') {
                const at = clock.describeTime(acts.localTime ? acts.localTime() : new Date(this.now()));
                Object.assign(result, {time: at.time, date: at.date, note: 'say it yourself'});
            }
            this.answer(turn, outputs.concat([{call: call, result: result}]), round);
        };
        const wait = this.config.actionTimeoutMs;
        // The last expression ends first, so it cannot play over the next skill's own pose (D229).
        return this.untilStill(this.constructor.FINISH_MS).then(() => {
            if (!this.active || this.handover !== state) return;
            // From here the switch is on its way: close() leaves the pose to the next skill, and the comeback watch starts.
            state.sent = true;
            try { if (acts.handover) acts.handover({tool: call.name, target: plan.target, args: plan.args, comeback: plan.comeback, pairs: this.pairs.slice()}); }
            catch (_) {}
            if (cloud) {
                // Speech drops a mimicked turn while the hotword is off: give it back first, at most 1.5 s.
                // Not returned, so a cloud call that never answers cannot hold up the speech chain.
                const hotword = this.hotword; this.hotword = null;
                const released = hotword ? Promise.race([Promise.resolve().then(() => hotword.release()).catch(() => {}), delay(1500)]) : Promise.resolve();
                released.then(() => {
                    if (!this.active || this.handover !== state) return;
                    if (!acts.cloud) return failed('Jibo\'s cloud is not available');
                    this.handoverTimer = setTimeout(() => failed('Jibo\'s cloud did not answer'), wait);
                    Promise.resolve().then(() => acts.cloud(plan.phrase))
                        .catch(error => failed('Jibo\'s cloud could not be asked: ' + String(error && error.message || error).slice(0, 100)));
                });
                return;
            }
            // An app from the `openApps` setting that is not installed: say so at once (Be would only log it).
            if (plan.check && acts.installed && !acts.installed(plan.target)) return failed('that app is not installed on Jibo');
            this.handoverTimer = setTimeout(() => failed(plan.target === apps.CLOCK ? 'the clock did not open' : 'it did not open'), wait);
            // Remembered, so a "Hey Jibo" soon after wakes him properly (D233).
            if (call.name === 'go_to_sleep') wake.asleep(this.now());
            try { acts.redirect(plan.target, plan.options); }
            catch (error) { failed('could not open ' + plan.target + ': ' + String(error && error.message || error).slice(0, 100)); }
        });
    },
};
module.exports = methods;
