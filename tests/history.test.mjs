// SPDX-License-Identifier: MIT
// Noggin: the History tab's reading of a conversation log (web/history.js) and the emoji table
// (web/emoji-chars.js): only what Jibo really played shows, under the line it went with.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import path from 'node:path';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const source = path.resolve(import.meta.dirname, '..');
const history = require(path.join(source, 'noggin/web/history.js'));
const emoji = require(path.join(source, 'noggin/web/emoji-chars.js'));
const catalog = require(path.join(source, 'noggin/lib/catalog.json'));

const log = list => list.map(e => JSON.stringify(Object.assign({t: '2026-11-30T20:46:34.000Z'}, e))).join('\n') + '\n';
const jiboRow = (rows, text) => rows.find(r => r.who === 'Jibo' && r.text === text);

test('a played clip shows under its turn\'s Jibo line; rejected, dropped and never-started ones do not', () => {
    const rows = history.rows(log([
        {kind: 'you', turn: 2, text: 'Hello there'},
        {kind: 'speak', turn: 2, line: 0, expression: 'yes', play: 'yep_01', at: 8209, text: 'Hi!'},
        {kind: 'anim', via: 'line', turn: 2, line: 0, name: 'eye_happy_00', label: 'happy', result: 'REJECTED', start: null},
        {kind: 'anim', via: 'late', turn: 2, line: 0, name: 'goodbye_01', label: 'goodbye', result: 'replaced', start: null},
        {kind: 'late_dropped', turn: 2, line: 0, label: 'sad', name: 'sad_01', result: 'busy'},
        {kind: 'anim', via: 'reaction', turn: 2, line: null, name: 'Eye_Curious_01', label: 'curious', result: 'STOPPED', start: 8100},
        {kind: 'anim', via: 'line', turn: 2, line: 0, name: 'yep_01', label: 'yes', result: 'STOPPED', start: 9728},
        {kind: 'spoken', turn: 2, line: 0, at: 9085},
        {kind: 'jibo', turn: 2, text: 'Hi!'},
        // Written after the turn ended: still goes under that turn's line.
        {kind: 'anim', via: 'late', turn: 2, line: 0, name: 'Emoji_Waving', label: 'hello', result: 'STOPPED', start: 9900}
    ]));
    assert.deepEqual(rows.map(r => r.who), ['You', 'Jibo']);
    const chips = jiboRow(rows, 'Hi!').chips;
    assert.deepEqual(chips.map(c => c.label || c.word), ['curious', 'yes', 'waving'], 'in the order they started');
    assert.equal(chips[0].hint, 'reacting');
    assert.deepEqual([chips[2].kind, chips[2].char], ['emoji', '👋']);
    assert.ok(!rows.some(r => r.chips.some(c => /happy|goodbye|sad/.test(c.label || ''))));
});

test('a keyword emoji shows once its line was said; one that missed its word or was never said does not', () => {
    const rows = history.rows(log([
        {kind: 'speak', turn: 3, line: 0, expression: null, emoji: 'robot', emoji_at: 'robots', play: 'emoji-robot-hf-01', at: 100, text: 'Robots like books.'},
        {kind: 'spoken', turn: 3, line: 0, at: 900},
        {kind: 'speak', turn: 3, line: 1, emoji: 'pizza', emoji_at: 'missed', play: 'Emoji_Pizza', at: 950, text: 'And pizza.'},
        {kind: 'spoken', turn: 3, line: 1, at: 1500},
        {kind: 'speak', turn: 3, line: 2, emoji: 'cat', emoji_at: 'cat', play: 'Emoji_Cat', at: 1600, text: 'A cat'},
        {kind: 'speak_timeout', turn: 3, line: 2, ms: 9000},
        {kind: 'jibo', turn: 3, text: 'Robots like books. And pizza. A cat'}
    ]));
    const chips = jiboRow(rows, 'Robots like books. And pizza. A cat').chips;
    assert.deepEqual(chips.map(c => [c.kind, c.char, c.word]), [['emoji', '🤖', 'robot']]);
});

test('a tool call\'s follow-up reply has the same turn: each clip goes under the reply of the line it played with', () => {
    const rows = history.rows(log([
        {kind: 'you', turn: 5, text: 'Set a timer'},
        {kind: 'speak', turn: 5, line: 0, expression: 'happy', play: 'eye_happy_01', at: 100, text: 'Sure!'},
        {kind: 'spoken', turn: 5, line: 0, at: 600},
        {kind: 'jibo', turn: 5, text: 'Sure!'},
        // Its clip ends after the reply was written.
        {kind: 'anim', via: 'line', turn: 5, line: 0, name: 'eye_happy_01', label: 'happy', result: 'STOPPED', start: 120},
        {kind: 'tool_call', turn: 5, name: 'set_timer'},
        {kind: 'speak', turn: 5, line: 0, expression: 'yes', play: 'yep_01', at: 2000, text: 'Done.'},
        {kind: 'spoken', turn: 5, line: 0, at: 2500},
        {kind: 'anim', via: 'line', turn: 5, line: 0, name: 'yep_01', label: 'yes', result: 'STOPPED', start: 2010},
        {kind: 'jibo', turn: 5, text: 'Done.'}
    ]));
    assert.deepEqual(jiboRow(rows, 'Sure!').chips.map(c => c.label), ['happy']);
    assert.deepEqual(jiboRow(rows, 'Done.').chips.map(c => c.label), ['yes']);
});

test('a keyword emoji of a line that timed out, was refused or was cut by the end never shows, also not on a later line', () => {
    const rows = history.rows(log([
        {kind: 'speak', turn: 4, line: 0, emoji: 'pizza', emoji_at: 'pizza', play: 'Emoji_Pizza', at: 100, text: 'Pizza?'},
        {kind: 'speak_timeout', turn: 4, line: 0, ms: 9000},
        {kind: 'speak', turn: 4, line: 0, text: 'Okay.', at: 9500},
        {kind: 'spoken', turn: 4, line: 0, at: 9900},
        {kind: 'speak', turn: 4, line: 1, emoji: 'dog', emoji_at: 'hond', play: 'Emoji_Dog', at: 10000, text: 'Een hond.'},
        {kind: 'dutch_refused', turn: 4, line: 1, reason: 'refused'},
        {kind: 'spoken', turn: 4, line: 1, at: 10100},
        {kind: 'jibo', turn: 4, text: 'Pizza? Okay. Een hond.'},
        {kind: 'speak', turn: 6, line: 0, emoji: 'cat', emoji_at: 'cat', play: 'Emoji_Cat', at: 20000, text: 'A cat'},
        {kind: 'session_end', reason: 'swipe'},
        {kind: 'spoken', turn: 6, line: 0, at: 20300},
        {kind: 'jibo', turn: 6, text: 'A cat'}
    ]));
    assert.ok(rows.every(r => r.chips.length === 0), JSON.stringify(rows.filter(r => r.chips.length)));
});

test('a dance shows unless it ran out of time; clips without a Jibo line get a row of their own', () => {
    const rows = history.rows(log([
        {kind: 'speak', turn: null, line: null, expression: 'smile', play: 'eye_happy_00', at: 504, text: 'Hello!'},
        {kind: 'anim', via: 'line', turn: null, line: null, name: 'eye_happy_00', label: 'smile', result: 'STOPPED', start: 510},
        {kind: 'you', turn: 1, text: 'Dance for me'},
        {kind: 'jibo', turn: 1, text: ''},
        {kind: 'tool_call', turn: 1, name: 'dance'},
        {kind: 'speak', turn: 1, anim: 'Smooth_Jazz_music_dance_01', dance: 'slow', from: 'random'},
        {kind: 'tool_result', turn: 1, name: 'dance', ok: true},
        {kind: 'jibo', turn: 1, text: 'That was fun!'},
        {kind: 'you', turn: 2, text: 'Again'},
        {kind: 'speak', turn: 2, anim: 'Disco_dance_01', dance: 'disco', from: 'again'},
        {kind: 'speak_timeout', ms: 45000, turn: 2, dance: 'Disco_dance_01'},
        {kind: 'jibo', turn: 2, text: 'Oops.'}
    ]));
    assert.deepEqual(rows[0], {t: '2026-11-30T20:46:34.000Z', who: '', text: '', chips: [{kind: 'expression', label: 'smile', hint: null, title: 'eye_happy_00 · line'}]});
    assert.deepEqual(jiboRow(rows, 'That was fun!').chips.map(c => [c.label, c.hint]), [['dance', 'slow']]);
    assert.deepEqual(jiboRow(rows, 'Oops.').chips, []);
});

test('an older log without labels still reads: the clip\'s name, made readable', () => {
    assert.equal(history.clipWords('Eye_Curious_01'), 'curious');
    assert.equal(history.clipWords('yep_01'), 'yep');
    assert.equal(history.clipWords('excited_03'), 'excited');
    assert.equal(history.clipWords('ei_goodbye_01'), 'goodbye');
    const rows = history.rows(log([
        {kind: 'anim', via: 'line', turn: 4, line: 0, name: 'excited_03', result: 'STOPPED', start: 20},
        {kind: 'anim', via: 'emoji', turn: 4, line: 1, name: 'emoji-computer-chip-hf-01', result: 'STOPPED', start: 40},
        {kind: 'jibo', turn: 4, text: 'Yes!'},
        'not json'
    ]) + 'not json\n');
    assert.deepEqual(jiboRow(rows, 'Yes!').chips.map(c => [c.kind, c.label || c.word, c.char || null]),
        [['expression', 'excited', null], ['emoji', 'computer chip', null]]);
});

test('every eye emoji in the catalogue has an entry in the page\'s table (a character or null)', () => {
    const names = new Set();
    Object.keys(catalog.emoji).forEach(k => catalog.emoji[k].forEach(n => names.add(n)));
    Object.keys(catalog.moods).forEach(m => Object.keys(catalog.moods[m]).forEach(size => catalog.moods[m][size].forEach(a => { if (emoji.isEmoji(a.n)) names.add(a.n); })));
    const missing = [...names].filter(n => !Object.prototype.hasOwnProperty.call(emoji.CHARS, emoji.key(n)));
    assert.deepEqual(missing, []);
    assert.ok(names.size > 300);
    const unused = Object.keys(emoji.CHARS).filter(k => ![...names].some(n => emoji.key(n) === k));
    assert.deepEqual(unused, [], 'no entries for pictures the catalogue does not have');
    assert.deepEqual(emoji.forAnimation('emoji-airplane-hf-01'), {char: '✈️', word: 'airplane'});
    assert.deepEqual(emoji.forAnimation('Emoji_AppleRed'), {char: '🍎', word: 'apple red'});
    assert.deepEqual(emoji.forAnimation('Emoji_Unknown_01'), {char: null, word: 'unknown'});
});
