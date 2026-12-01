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
    // In the order they started; a mood that played an emoji clip shows the emoji and the mood (D218).
    assert.deepEqual(chips.map(c => [c.kind, c.char, c.text, c.timing]),
        [['expression', null, 'curious', 'Before'], ['expression', null, 'yes', 'With'], ['emoji', '👋', 'hello', 'During']]);
    assert.ok(!rows.some(r => r.chips.some(c => /happy|goodbye|sad/.test(c.text))));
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
    assert.deepEqual(chips.map(c => [c.kind, c.char, c.text, c.timing]), [['emoji', '🤖', 'robot', 'During']]);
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
    assert.deepEqual(jiboRow(rows, 'Sure!').chips.map(c => c.text), ['happy']);
    assert.deepEqual(jiboRow(rows, 'Done.').chips.map(c => c.text), ['yes']);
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

test('a dance shows unless it ran out of time; Before the words said after it, After the words it followed', () => {
    const rows = history.rows(log([
        // The dance tool, as on the robot: an empty first reply, the call, the dance, the follow-up.
        {kind: 'you', turn: 1, text: 'Dance for me'},
        {kind: 'jibo', turn: 1, text: ''},
        {kind: 'tool_call', turn: 1, name: 'dance'},
        {kind: 'speak', turn: 1, anim: 'Techno_dance_01', dance: 'techno', from: 'keyword'},
        {kind: 'tool_result', turn: 1, name: 'dance', ok: true},
        {kind: 'speak', turn: 1, line: 0, text: 'That was a techno dance.', at: 30000},
        {kind: 'spoken', turn: 1, line: 0, at: 31000},
        {kind: 'jibo', turn: 1, text: 'That was a techno dance.'},
        // Jibo spoke first, then danced, and said nothing after it.
        {kind: 'you', turn: 2, text: 'Again'},
        {kind: 'speak', turn: 2, line: 0, text: 'Here goes!', at: 40000},
        {kind: 'spoken', turn: 2, line: 0, at: 40500},
        {kind: 'jibo', turn: 2, text: 'Here goes!'},
        {kind: 'tool_call', turn: 2, name: 'dance'},
        {kind: 'speak', turn: 2, anim: 'Slow_dance_01', dance: 'slow', from: 'again'},
        // Ran out of time: never shows.
        {kind: 'you', turn: 3, text: 'One more'},
        {kind: 'speak', turn: 3, anim: 'Disco_dance_01', dance: 'disco', from: 'again'},
        {kind: 'speak_timeout', ms: 45000, turn: 3, dance: 'Disco_dance_01'},
        {kind: 'jibo', turn: 3, text: 'Oops.'},
        // A line's mood: the dance, then the words.
        {kind: 'you', turn: 4, text: 'Party!'},
        {kind: 'speak', turn: 4, anim: 'Party_dance_01', dance: 'party', from: 'keyword'},
        {kind: 'speak', turn: 4, line: 0, text: 'Woo!', at: 90000},
        {kind: 'spoken', turn: 4, line: 0, at: 90500},
        {kind: 'jibo', turn: 4, text: 'Woo!'}
    ]));
    const pills = text => jiboRow(rows, text).chips.map(c => [c.kind, c.text, c.timing]);
    assert.deepEqual(pills('That was a techno dance.'), [['dance', 'techno dance', 'Before']]);
    assert.deepEqual(pills('Here goes!'), [['dance', 'slow dance', 'After']]);
    assert.deepEqual(pills('Oops.'), []);
    assert.deepEqual(pills('Woo!'), [['dance', 'party dance', 'Before']]);
});

test('a sound is Before or After the words by its placement; a sound alone has no timing', () => {
    const rows = history.rows(log([
        {kind: 'sound_request', turn: 1, intent: 'delight', placement: 'after'},
        {kind: 'speak', turn: 1, line: 0, text: 'Listen.', at: 100},
        {kind: 'spoken', turn: 1, line: 0, at: 600},
        {kind: 'anim', via: 'sound', turn: 1, line: null, name: 'ei_greeting_02', result: 'completed', start: 700},
        {kind: 'jibo', turn: 1, text: 'Listen.'},
        {kind: 'sound_request', turn: 2, intent: 'a farewell', placement: 'before'},
        {kind: 'anim', via: 'sound', turn: 2, line: null, name: 'ei_goodbye_01', result: 'completed', start: 900},
        {kind: 'speak', turn: 2, line: 0, text: 'Bye!', at: 1500},
        {kind: 'spoken', turn: 2, line: 0, at: 1900},
        {kind: 'jibo', turn: 2, text: 'Bye!'},
        {kind: 'sound_request', turn: 3, intent: 'delight', placement: 'only'},
        {kind: 'anim', via: 'sound', turn: 3, line: null, name: 'ei_greeting_02', result: 'completed', start: 3000},
        {kind: 'jibo', turn: 3, text: 'Ta-da'}
    ]));
    const pills = text => jiboRow(rows, text).chips.map(c => [c.kind, c.text, c.timing]);
    assert.deepEqual(pills('Listen.'), [['sound', 'greeting', 'After']]);
    assert.deepEqual(pills('Bye!'), [['sound', 'goodbye', 'Before']]);
    assert.deepEqual(pills('Ta-da'), [['sound', 'greeting', null]]);
});

test('lines outside a turn that were said are Jibo rows with their clips; petting gets a Jibo row of its own', () => {
    const rows = history.rows(log([
        {kind: 'speak', turn: null, line: null, expression: 'hello', play: 'greetings_01', at: 504, language: 'nl', text: 'Hallo!'},
        {kind: 'dutch_refused', turn: null, line: null, reason: 'refused'},
        {kind: 'speak', turn: null, line: null, language: 'en', fallback: 'fixed line', text: 'Hello!'},
        {kind: 'spoken', turn: null, line: null, at: 1200},
        {kind: 'anim', via: 'line', turn: null, line: null, name: 'greetings_01', label: 'hello', result: 'STOPPED', start: 510},
        {kind: 'you', turn: 1, text: 'Hi'},
        {kind: 'anim', via: 'pet', turn: null, line: null, name: 'rub_head_l_01', label: 'petting', result: 'STOPPED', start: 3000},
        {kind: 'speak', turn: null, line: null, emoji: 'notice', play: 'Emoji_Money', at: 5000, text: 'Your OpenAI credit is low.'},
        {kind: 'anim', via: 'notice', turn: null, line: null, name: 'Emoji_Money', label: 'notice', result: 'STOPPED', start: 5010},
        {kind: 'spoken', turn: null, line: null, at: 6000}
    ]));
    assert.deepEqual(rows.map(r => [r.who, r.text, r.chips.map(c => [c.kind, c.char, c.text, c.timing])]), [
        ['Jibo', 'Hello!', [['expression', null, 'hello', 'With']]],
        ['You', 'Hi', []],
        ['Jibo', '', [['petting', null, 'petting', null]]],
        ['Jibo', 'Your OpenAI credit is low.', [['emoji', '💰', 'money', 'With']]]
    ], 'the refused Dutch line is not shown, its English fallback is');
});

test('a clip outside a turn stays with its own line even when its entry comes after the next line; trouble lines too', () => {
    const rows = history.rows(log([
        {kind: 'speak', turn: null, line: null, expression: 'love', play: 'affection_04', at: 500, text: 'Hi!'},
        {kind: 'spoken', turn: null, line: null, at: 1800},
        // The notice is said while the greeting's clip still plays, and its emoji waits for the eye.
        {kind: 'speak', turn: null, line: null, emoji: 'notice', after: true, play: 'Emoji_Money', at: 1900, text: 'Your credit is low.'},
        {kind: 'anim', via: 'line', turn: null, line: null, name: 'affection_04', label: 'love', result: 'STOPPED', start: 600},
        {kind: 'spoken', turn: null, line: null, at: 4000},
        {kind: 'anim', via: 'emoji', turn: null, line: null, name: 'Emoji_Money', label: 'notice', result: 'STOPPED', start: 5600},
        {kind: 'speak', turn: null, line: null, emoji: 'no_credit', via: 'trouble', play: 'Emoji_Battery', at: 8000, text: 'I am out of credit.'},
        {kind: 'anim', via: 'trouble', turn: null, line: null, name: 'Emoji_Battery', label: 'no_credit', result: 'STOPPED', start: 8010},
        {kind: 'spoken', turn: null, line: null, at: 9000}
    ]));
    assert.deepEqual(rows.map(r => [r.who, r.text, r.chips.map(c => [c.kind, c.char, c.text, c.timing])]), [
        ['Jibo', 'Hi!', [['expression', null, 'love', 'With']]],
        ['Jibo', 'Your credit is low.', [['emoji', '💰', 'money', 'During']]],
        ['Jibo', 'I am out of credit.', [['emoji', '🔋', 'battery', 'With']]]
    ]);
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
    assert.deepEqual(jiboRow(rows, 'Yes!').chips.map(c => [c.kind, c.text, c.char || null]),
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
