// SPDX-License-Identifier: MIT
// Noggin: French through the French Voice skill, as Dutch goes through Dutch Voice (D220).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {catalog, ttsText, realtime, settings, sleep, listening, youSay, reply, callReply, fakeActions, until, untilListening, danceOutput, dutchVoice, frenchVoice, deltas, source, require} from './helpers/conversation.mjs';

const lines = require(path.join(source, 'noggin/lib/lines.js'));
function cleanUp() { delete global.frenchVoiceService; delete global.dutchVoiceService; }

test('French: a reply labelled [fr] is said through the French voice, label never said, Noggin\'s emoji at the French word; the log keeps the language', async () => {
    const v = frenchVoice();
    try {
        const h = await listening({config: {language: 'fr', greeting: 'Salut !', emoji: true}});
        assert.equal(h.said[0], 'Salut !');
        assert.equal(v.calls.length, 1, 'the greeting went through the French voice too');
        youSay(h, 'Salut Jibo, j\'ai un chien');
        reply(h, 'r1', '[fr] Super, un chien ! Comment il s\'appelle ?');
        await untilListening(h);
        assert.match(h.said[1], /^Super, un <es name='[A-Za-z0-9_-]+' nonBlocking='true'\/>chien !$/, 'the dog emoji, just before "chien"');
        assert.ok(catalog.EMOJI.dog.includes(/name='([^']+)'/.exec(h.said[1])[1]));
        assert.equal(h.said[2], 'Comment il s\'appelle ?');
        assert.equal(v.calls.length, 3);
        assert.ok(v.calls.every(c => c.limitMs > 0));
        assert.ok(h.rules.slice(1).every(r => r && r.hotWords === false), 'speech\'s English keyword rules stay off');
        assert.deepEqual(h.logs.filter(e => e.kind === 'speak' && e.turn === 1).map(e => e.language), ['fr', 'fr']);
        const jibo = h.logs.find(e => e.kind === 'jibo');
        assert.equal(jibo.text, 'Super, un chien ! Comment il s\'appelle ?');
        assert.equal(jibo.language, 'fr');
        h.talk.close('test'); await h.talk.done;
        assert.deepEqual(h.logs.find(e => e.kind === 'session_end').lines, {fr: 3, en: 0});
    } finally { cleanUp(); }
});

test('French: [en] goes to the English voice, no label to French, a split label still counts; a [nl] label is read as French and never reaches Dutch Voice', async () => {
    const v = frenchVoice(), nl = dutchVoice();
    try {
        const h = await listening({config: {language: 'fr', greeting: ''}});
        youSay(h, 'Hello Jibo');
        reply(h, 'r1', '[en] Hello there!');
        await untilListening(h);
        assert.equal(h.said.at(-1), 'Hello there!');
        assert.equal(v.calls.length, 0, 'English goes the usual way');
        youSay(h, 'Ça va ?');
        reply(h, 'r2', 'Très bien, merci.');
        await untilListening(h);
        assert.equal(h.said.at(-1), 'Très bien, merci.');
        assert.equal(v.calls.length, 1);
        youSay(h, 'Et toi ?');
        deltas(h, 'r3', ['[', 'f', 'r]', ' Super.']);
        await untilListening(h);
        assert.equal(h.said.at(-1), 'Super.');
        assert.equal(v.calls.length, 2);
        youSay(h, 'Zeg eens iets');
        reply(h, 'r4', '[nl] Bonjour.');
        await untilListening(h);
        assert.equal(h.said.at(-1), 'Bonjour.', 'the label is never said');
        assert.equal(v.calls.length, 3, 'through the French voice');
        assert.equal(nl.calls.length, 0, 'Dutch Voice is not this conversation\'s voice');
        assert.equal(h.logs.filter(e => e.kind === 'jibo').at(-1).language, 'fr');
        h.talk.close('test'); await h.talk.done;
        assert.deepEqual(h.logs.find(e => e.kind === 'session_end').lines, {fr: 3, en: 1});
    } finally { cleanUp(); }
});

test('French asked for but French Voice not ready or missing: English from the start, an English greeting, and Jibo says why once; Dutch Voice is no stand-in (D225)', async () => {
    frenchVoice({ready: false});
    try {
        const h = await listening({config: {language: 'fr', greeting: {en: ['Hi!'], nl: ['Hoi!'], fr: ['Salut !']}}});
        assert.equal(h.talk.language, 'en');
        assert.equal(h.said[0], 'Hi!');
        assert.equal(h.said[1], "My French voice isn't ready, so let's talk in English for now.");
        assert.equal(h.logs.find(e => e.kind === 'session').french_missing, 'not_ready');
        h.talk.close('test');
    } finally { cleanUp(); }
    const nl = dutchVoice();
    try {
        const h2 = await listening({config: {language: 'fr', greeting: {en: ['Hello you'], nl: [], fr: ['Autre salut']}}});
        assert.equal(h2.said[0], 'Hello you', 'the English list');
        assert.match(h2.said[1], /My French voice isn't ready/);
        const session = h2.logs.find(e => e.kind === 'session');
        assert.equal(session.french_missing, 'missing');
        assert.equal(session.dutch_missing, undefined);
        assert.equal(nl.calls.length, 0);
        h2.talk.close('test');
    } finally { cleanUp(); }
});

test('French voice refusing mid-conversation: the line is not said in English, Jibo says so once, the model is told, and English follows', async () => {
    const v = frenchVoice();
    try {
        const h = await listening({config: {language: 'fr', greeting: ''}});
        v.isReady = false;
        global.frenchVoiceService.speak = () => Promise.reject(Error('french_voice_busy'));
        youSay(h, 'Raconte-moi quelque chose');
        reply(h, 'r1', '[fr] Il était une fois un robot. Il s\'appelait Jibo.');
        await untilListening(h);
        assert.deepEqual(h.said, ["Sorry, my French voice isn't working right now. Let's go on in English."], 'no French words in the English voice');
        assert.equal(h.talk.language, 'en');
        const note = h.sent.find(e => e.type === 'conversation.item.create' && e.item.role === 'system' && /French voice is not working/.test(e.item.content[0].text));
        assert.ok(note, 'the model is told');
        assert.ok(h.logs.some(e => e.kind === 'voice_switch' && e.reason === 'french_voice_busy'));
        assert.equal(h.logs.filter(e => e.kind === 'french_refused').length, 2);
        youSay(h, 'Okay');
        reply(h, 'r2', 'Sure, in English then.');
        await untilListening(h);
        assert.equal(h.said.at(-1), 'Sure, in English then.');
        assert.equal(h.said.filter(t => /French voice isn't working/.test(t)).length, 1, 'said once');
        h.talk.close('test');
    } finally { cleanUp(); }
});

test('French voice refusing the greeting: its English twin, and the note once the session is set up', async () => {
    frenchVoice();
    global.frenchVoiceService.speak = () => Promise.reject(Error('french_voice_not_ready'));
    try {
        const h = await listening({config: {language: 'fr', greeting: 'Salut !'}});
        assert.deepEqual(h.said.slice(0, 2), ['Hi!', "Sorry, my French voice isn't working right now. Let's go on in English."]);
        const notes = h.sent.filter(e => e.type === 'conversation.item.create' && /French voice is not working/.test(JSON.stringify(e)));
        assert.equal(notes.length, 1, 'sent once, after session.updated');
        h.talk.close('test');
    } finally { cleanUp(); }
});

test('French: closing while a French line is said ends it in the French voice too', async () => {
    const v = frenchVoice();
    try {
        const h = await listening({config: {language: 'fr', greeting: ''}, speakMs: 400});
        youSay(h, 'Raconte');
        reply(h, 'r1', '[fr] Voici une longue phrase.');
        for (let i = 0; i < 100 && !h.talk.voiceLines; i++) await sleep(5);
        assert.equal(h.talk.voiceLines, 1);
        h.talk.close('test');
        assert.equal(v.cancels, 1);
        await sleep(5);
        assert.ok(h.jibo.stopped, 'and Jibo\'s speech');
    } finally { cleanUp(); }
});

test('French: fixed lines follow the conversation language; French goodbyes end it, "salut" alone does not', async () => {
    frenchVoice();
    try {
        const h = await listening({config: {language: 'fr', greeting: ''}, notice: {line: 'budget', emoji: null}});
        assert.equal(h.said[0], lines.LINES.fr.budget);
        for (const s of ['Au revoir !', 'À bientôt, Jibo.', 'Bon, à plus tard alors', 'Arrête-toi.', 'C\'est tout pour l\'instant', 'Laisse tomber.', 'Bon ben, au revoir', 'bon ben au revoir'])
            assert.ok(ttsText.isStop(s), s);
        for (const s of ['Salut !', 'Salut Jibo', 'Au revoir les enfants, dit la maîtresse'])
            assert.ok(!ttsText.isStop(s), s);
        h.talk.close('test');
    } finally { cleanUp(); }
});

test('trouble during a French line: the line still playing is ended and the reason is said; refused, in English', async () => {
    const v = frenchVoice();
    try {
        const h = await listening({config: {language: 'fr', greeting: ''}, diagnose: () => Promise.resolve({cause: 'no_internet'})});
        h.jibo.embodied.speech.speak = esml => { h.said.push(esml); return /longue/.test(esml) ? new Promise(() => {}) : sleep(20); };
        youSay(h, 'Raconte');
        reply(h, 'r1', '[fr] Une longue phrase.');
        for (let i = 0; i < 100 && !h.talk.voiceLines; i++) await sleep(5);
        global.frenchVoiceService.speak = () => Promise.reject(Error('french_voice_busy'));
        h.talk.fail(Object.assign(Error('OpenAI: down'), {openai: true}));
        await h.talk.done;
        assert.ok(v.cancels >= 1, 'the French line was ended');
        assert.match(h.said.at(-1), /I can't reach the internet right now/);
    } finally { cleanUp(); }
});

test('a dance in a French conversation: the announcement in the French voice, the tool result names it in French', async () => {
    const v = frenchVoice();
    try {
        const h = await listening({config: {language: 'fr', greeting: '', danceAnnounce: 'always'}, actions: fakeActions()});
        await youSay(h, 'fais le robot');
        callReply(h, 'd1', '', [['dance', {}, 'call_dance_1']]);
        await until(() => h.sent.filter(e => e.type === 'response.create').length >= 1);
        reply(h, 'f1', '[fr] C\'était amusant !');
        await untilListening(h);
        assert.match(h.said[0], /^Mode robot : activé ! <anim name='[A-Za-z0-9_]+' endNeutral='true'\/>$/);
        assert.equal(v.calls.length, 2, 'the announcement and the follow-up both went through the French voice');
        assert.equal(danceOutput(h).dance, 'la danse du robot');
        assert.equal(catalog.danceName('waltz', 'fr'), 'une valse'); assert.equal(catalog.danceName(null, 'fr'), 'une danse');
        h.talk.close('test');
    } finally { cleanUp(); }
});

test('a refused French dance announcement: the dance without words, and the English line right after', async () => {
    frenchVoice();
    try {
        const h = await listening({config: {language: 'fr', greeting: '', danceAnnounce: 'always'}, actions: {}});
        global.frenchVoiceService.speak = () => Promise.reject(Error('french_voice_not_ready'));
        const result = await h.talk.dance('danse', 1);
        assert.equal(result.announced, true);
        assert.equal(result.language, 'en');
        assert.match(h.said.at(-2), /^<anim name='[^']+' endNeutral='true'\/>$/, 'the dance alone');
        assert.match(h.said.at(-1), /French voice isn't working/);
        h.talk.close('test');
    } finally { cleanUp(); }
});

test('French instructions ask for [fr] or [en] on every reply and French words for numbers; the English note names the French voice', () => {
    const p = settings.persona(null);
    const fr = realtime.instructions(p.soul, p.identity, null, null, null, 'fr');
    assert.match(fr, /You understand English and French\. Answer in French\. Use English only when asked, or after two English turns in a row; go back when they speak French\. English that makes no sense or does not fit the talk is misheard French: ask in French what they meant\./);
    assert.match(fr, /Start every reply with \[fr\] when it is in French or \[en\] when it is in English/);
    assert.match(fr, /other than the language label described below/);
    assert.match(fr, /write numbers, times, dates and abbreviations as French words/);
    assert.doesNotMatch(fr, /\[nl\]/);
    const nl = realtime.instructions(p.soul, p.identity, null, null, null, 'nl');
    assert.match(nl, /You understand English and Dutch\. Answer in Dutch\. Use English only when asked, or after two English turns in a row; go back when they speak Dutch\. English that makes no sense or does not fit the talk is misheard Dutch: ask in Dutch what they meant\./, 'sticky for Dutch too (D231)');
    assert.match(realtime.englishNote('fr'), /^Your French voice is not working right now, and you have just said so in English\. .*start every reply with \[en\]/);
    assert.equal(ttsText.speechText('Groupe 3–5', 'fr'), 'Groupe 3 à 5');
    // French picked but its voice not ready: an English conversation that names French, not Dutch (D224).
    const config = {language: 'fr'}; settings.SCHEMA.forEach(s => { if (!(s.key in config)) config[s.key] = s.default; });
    assert.match(realtime.forConfig(config, p, null, 'en'), /You understand English and French; always answer in English\./);
    config.language = 'nl';
    assert.match(realtime.forConfig(config, p, null, 'en'), /You understand English and Dutch; always answer in English\./, 'Dutch as before');
});

test('settings: French is a language with its own greeting and comeback line; transcription languages follow it while unchanged', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noggin-fr-'));
    assert.deepEqual(settings.update(dir, {language: 'fr'}), {ok: true, errors: {}});
    let config = settings.load(dir).config;
    assert.deepEqual(config.greeting.fr, ['Salut !']); assert.deepEqual(config.comebackLine.fr, ['Autre chose ?']);
    assert.deepEqual(config.transcribeLanguages, ['en', 'fr']);
    assert.deepEqual(realtime.transcription(config).languages, ['en', 'fr'], 'the hint sent to the transcription model');
    // Saving French defaults stores nothing, so they keep following the language.
    settings.update(dir, {greeting: {fr: ['Salut !']}, transcribeLanguages: ['fr', 'en']});
    const stored = JSON.parse(fs.readFileSync(settings.file(dir), 'utf8'));
    assert.equal(stored.greeting, undefined); assert.equal(stored.transcribeLanguages, undefined);
    settings.update(dir, {language: 'nl'});
    config = settings.load(dir).config;
    assert.deepEqual(config.transcribeLanguages, ['en', 'nl'], 'Dutch as before');
    settings.update(dir, {language: 'en'});
    assert.deepEqual(settings.load(dir).config.transcribeLanguages, ['en', 'nl'], 'English as before');
    // An edited list is kept in every language.
    settings.update(dir, {transcribeLanguages: ['en'], language: 'fr'});
    assert.deepEqual(settings.load(dir).config.transcribeLanguages, ['en']);
});

test('French lines: one for every Dutch line, plain words only, and the English notes for a missing or failing French voice', () => {
    for (const key of Object.keys(lines.LINES.nl)) assert.ok(lines.LINES.fr[key], key);
    for (const key of Object.keys(lines.LINES.fr)) {
        const values = [].concat(lines.LINES.fr[key]);
        for (const value of values) assert.doesNotMatch(value, /[<>&{}*_#"]/, key);
    }
    assert.equal(lines.say('voiceMissing.fr', 'en'), "My French voice isn't ready, so let's talk in English for now.");
    assert.equal(lines.say('voiceFailed.nl', 'en'), "Sorry, my Dutch voice isn't working right now. Let's go on in English.", 'Dutch as before');
    assert.deepEqual(lines.firstLines('greeting'), {en: ['Hi!'], nl: ['Hoi!'], fr: ['Salut !']});
});

test('emojiFor in French: French words show the same pictures, with plurals, elisions and accents; words with another meaning show none', () => {
    const fr = (line, more) => catalog.emojiFor(line, Object.assign({language: 'fr', random: () => 0}, more || {}));
    assert.deepEqual(fr('Quel joli chien !'), {word: 'dog', name: catalog.EMOJI.dog[0], said: ['chien'], nth: 0});
    const cases = {'J\'adore les chats.': 'cat', 'Des gâteaux au chocolat !': 'cake', 'L\'avion décolle.': 'airplane', 'Un arc-en-ciel !': 'rainbow',
        'Un petit-déjeuner au lit ?': 'breakfast', 'Des œufs !': 'egg', 'Un cœur brisé.': 'broken heart', 'Le feu d\'artifice était beau.': 'fireworks',
        'Je vais à l\'école.': 'school', 'Je dors dans mon lit.': 'bed', 'Une souris grise.': 'mouse'};
    for (const line of Object.keys(cases)) assert.equal((fr(line) || {}).word, cases[line], line);
    assert.deepEqual(fr('Des œufs !').said, ['œufs'], 'said: the word as in the line, accents kept');
    assert.equal(ttsText.emojiEsml('Des œufs !', ['œufs'], 'Emoji_Egg', 0), "Des <es name='Emoji_Egg' nonBlocking='true'/>œufs !");
    for (const line of ['On mange des pommes de terre.', 'Il lit tout le temps.', 'Ça marche !', 'Nous avions froid.', 'Je souris.', 'C\'est l\'été !',
        'En mars, on part.', 'Je viens car il pleut.', 'Le feu rouge.', 'On est en mode vacances.', 'Mes baskets sont neuves.'])
        assert.equal(fr(line), null, line);
    assert.equal(fr('Un éclair au chocolat !').word, 'chocolate', 'the pastry is no lightning');
    assert.equal(fr('Un éclair dans le ciel !').word, 'lightning');
    assert.equal(fr('J\'adore les chiens.', {recent: ['dog']}), null, 'recent pictures count across languages');
    assert.equal(catalog.emojiFor('J\'adore les chiens.'), null, 'an English line does not read French words');
    const english = require(path.join(source, 'noggin/lib/catalog.json')).emoji, terms = require(path.join(source, 'noggin/lib/emoji-fr.js'));
    for (const word of Object.keys(terms.TERMS)) {
        assert.ok(english[terms.TERMS[word]], word + ' points at a known picture term');
        assert.match(word, /^[a-z]+( [a-z]+)?$/, word + ': lower case, no accents, at most two words');
    }
    for (const word of Object.keys(terms.CANCEL)) assert.ok(terms.TERMS[word], word + ' has cancel words and a picture');
    for (const word of terms.NOT) assert.match(word, /^[a-z]+$/, word);
});

test('French Voice missing at the start: a [fr] label means English, the conversation\'s language, never a refusal (D227)', async () => {
    const v = frenchVoice({ready: false});
    try {
        const h = await listening({config: {language: 'fr', greeting: ''}});
        youSay(h, 'Count in French');
        reply(h, 'r1', '[fr] Un, deux.');
        await untilListening(h);
        assert.equal(h.said.at(-1), 'Un, deux.');
        assert.equal(v.calls.length, 0);
        assert.ok(!h.logs.some(e => e.kind === 'french_refused'));
        assert.ok(!h.said.some(t => /isn't working/.test(t)));
        h.talk.close('test');
    } finally { cleanUp(); }
});
