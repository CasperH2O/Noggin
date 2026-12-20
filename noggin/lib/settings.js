// SPDX-License-Identifier: MIT
// Noggin's settings: one schema for every setting (default, type, limits, and the label and
// help the settings page shows), stored in settings.json in Noggin's data folder, and the
// persona: the packaged SOUL, SAFETY, IDENTITY and FACTS, each replaced by an edited copy when there is one.
// Node 6: ES2015 only.
'use strict';
const fs = require('fs'), path = require('path'), url = require('url');
const catalog = require('./catalog'), models = require('./models'), realtime = require('./realtime-session');
const actions = require('./actions'), apps = require('./apps'), files = require('./files'), migrate = require('./migrate');
const lines = require('./lines');

const ROBOT_SKILLS = '/opt/jibo/Jibo/Skills';
// The skill's own Knowledge folder, where BEam 3.2.0 allows files without a permission (D151).
const ROBOT_DATA = '/opt/jibo/Knowledge/noggin';
// The folder earlier versions used; copied once (lib/migrate.js).
const OLD_ROBOT_DATA = '/opt/jibo/Knowledge/beacon/custom-skills/noggin';
const DEV_DATA = '/tmp/beam-beacon/custom-skills/noggin';
const FILE = 'settings.json';
const PACKAGED_PERSONA = path.join(__dirname, '../persona');
const MODEL = /^[A-Za-z0-9._:-]{1,64}$/;
// The settings page's port (D5).
const PORT = 8131;

function greetingExpressions() {
    return ['none'].concat(Object.keys(catalog.EXTRA), Object.keys(catalog.MOODS).filter(name => name !== 'dance'));
}
function cloudOptions() {
    return Object.keys(actions.CLOUD).map(name => ({value: name}));
}
function localOptions() {
    return Object.keys(actions.LOCAL).map(name => ({value: name, label: actions.LOCAL[name].label}));
}

const LINES_MAX = 10;
// An earlier version kept one greeting or comeback line for every language: it becomes the list of
// the language saved with it; '' (none) an empty list (D225).
function oneLine(value, raw) {
    if (typeof value !== 'string') return value;
    const language = raw && lines.LANGUAGES.indexOf(raw.language) >= 0 ? raw.language : 'en';
    const out = {};
    out[language] = value.trim() ? [value] : [];
    return out;
}

// group: the page section; tab: the page tab. advanced: folded away under Advanced.
// upgrade(value, raw): rewrites a stored value from an earlier version before it is checked.
// type 'lines': a list of lines per language, `max` lines of at most `lineMax` characters each (D225).
const SCHEMA = [
    {key: 'apiKey', type: 'secret', default: '', tab: 'brain', group: 'OpenAI', label: 'API key',
        help: 'Your OpenAI API key. It stays on Jibo and is hidden on this page; BEacon\'s Settings for Noggin shows it as plain text.'},
    {key: 'apiBase', type: 'url', default: 'https://api.openai.com/v1', tab: 'brain', group: 'OpenAI', label: 'API address',
        help: 'Change only for a compatible proxy. On Jibo (BEam 3.2.0) the address must be public or localhost: a device on the home network is refused.', advanced: true},
    // The model fields are dropdowns (lib/models.js, D179); a saved name outside the lists still works.
    {key: 'realtimeModel', type: 'model', role: 'conversation', pattern: MODEL, default: 'gpt-realtime-2.1', tab: 'brain', group: 'Models', label: 'Conversation model',
        help: 'Hears Jibo\'s microphone and writes what he says.'},
    // gpt-transcribe is the default transcription model (D108).
    {key: 'transcribeModel', type: 'model', role: 'transcription', pattern: MODEL, default: 'gpt-transcribe', tab: 'brain', group: 'Models', label: 'Transcription model',
        help: 'Turns your words into text for the log and Jibo\'s skills.'},
    // Follows the conversation language while unchanged: French brings French (D220).
    {key: 'transcribeLanguages', type: 'set', default: ['en', 'nl'], defaults: {fr: ['en', 'fr']}, tab: 'brain', group: 'Models', label: 'Languages spoken',
        help: 'Tells the transcription model which languages to expect, so it does not mishear one as another. None: it guesses. Unchanged, it is English and French when Jibo speaks French, else English and Dutch. A language whose voice skill is not installed or ready is left out. Only gpt-transcribe and gpt-live-transcribe use this.',
        options: realtime.LANGUAGES},
    {key: 'turnDetection', type: 'enum', default: 'semantic_vad', tab: 'brain', group: 'Models', label: 'When you are done talking',
        help: 'Semantic waits for the end of a thought; silence waits for a pause.',
        options: [{value: 'semantic_vad', label: 'Semantic (end of a thought)'}, {value: 'server_vad', label: 'Silence (a pause)'}]},
    // 'default' is a real value (send nothing); null would mean this schema's default, Low (D167).
    {key: 'realtimeReasoning', type: 'enum', default: realtime.DEFAULT_REASONING, tab: 'brain', group: 'Models', label: 'Conversation model reasoning',
        help: 'How long the conversation model thinks before it answers: less is quicker, more is more careful. High and Extra high can make Jibo slow to answer. Only gpt-realtime-2 models take it.', advanced: true,
        options: [{value: 'default', label: 'Model default'}, {value: 'minimal', label: 'Minimal'}, {value: 'low', label: 'Low'}, {value: 'medium', label: 'Medium'},
            {value: 'high', label: 'High'}, {value: 'xhigh', label: 'Extra high'}]},
    {key: 'classifierApi', type: 'enum', default: 'decisions', tab: 'brain', group: 'Models', label: 'Expression picker',
        help: 'How a fast model picks Jibo\'s face and body expression for each line.',
        options: [{value: 'decisions', label: 'Decisions API'}, {value: 'responses', label: 'Responses API'}]},
    {key: 'classifierModel', type: 'model', role: 'expression', pattern: MODEL, default: 'gpt-6-luna', tab: 'brain', group: 'Models', label: 'Expression model',
        help: 'A decision model: the Decisions API asks it to pick Jibo\'s expression for each line. With the Responses API above it is an ordinary model.'},
    // Memory notes, Describe with AI and the setup check (D179).
    {key: 'helperModel', type: 'model', role: 'helper', pattern: MODEL, default: 'gpt-6-luna', tab: 'brain', group: 'Models', label: 'Helper model',
        help: 'Writes the memory notes after a conversation and the lines for Describe with AI.'},
    {key: 'classifierReasoning', type: 'enum', default: null, tab: 'brain', group: 'Models', label: 'Expression model reasoning',
        help: 'Responses API with a reasoning model only.', advanced: true,
        options: [{value: null, label: 'Model default'}, {value: 'none', label: 'None'}, {value: 'minimal', label: 'Minimal'}, {value: 'low', label: 'Low'}]},
    {key: 'minConfidence', type: 'number', min: 0, max: 1, step: 0.05, default: 0.35, tab: 'brain', group: 'Models', label: 'Expression confidence',
        help: 'Decisions API only: below this, no expression.', advanced: true},

    // Opening on the hotword (lib/hey-jibo.js, D132).
    {key: 'heyJibo', type: 'bool', default: false, tab: 'behaviour', group: 'Conversation', label: 'Open on "Hey Jibo"',
        help: 'When Jibo is idle, "Hey Jibo" opens Noggin instead of Jibo\'s own listening, so everything you ask goes through Noggin. Words said right after "Hey Jibo" are not heard: wait until his ring turns blue. Needs the API key.'},
    // Opening on a face (lib/face-open.js, D248, D250); faceOpen is also in BEacon's popup (D230).
    {key: 'faceOpen', type: 'bool', default: false, tab: 'behaviour', group: 'Conversation', label: 'Open when Jibo sees you',
        help: 'When Jibo is idle and awake, someone looking at him opens Noggin, and he greets them. His own greetings and the other things he starts by himself through his cloud then stay away. After a conversation he does not start another one while he keeps seeing them: only when he has not seen their face for at least half a minute and the wait below is over.'},
    {key: 'faceOpenWho', type: 'enum', default: 'family', tab: 'behaviour', group: 'Conversation', label: 'Who opens it',
        help: 'Family: only people Jibo recognises by face (taught in the Jibo app); visitors and people passing by do not. Anyone: also a face he does not know.',
        options: [{value: 'family', label: 'Family only'}, {value: 'anyone', label: 'Anyone'}]},
    {key: 'faceCooldownMinutes', type: 'number', min: 1, max: 240, unit: 'min', default: 10, tab: 'behaviour', group: 'Conversation', label: 'Wait after a conversation',
        help: 'After a Noggin conversation ends, seeing someone does not open Noggin again for this long.'},
    // Dutch and French are spoken by their voice skills (lib/voice.js, D169, D220).
    {key: 'language', type: 'enum', default: 'en', tab: 'behaviour', group: 'Conversation', label: 'Language',
        help: 'The language Jibo speaks in a conversation. Dutch needs the Dutch Voice skill from the store, French the French Voice skill. In Dutch or French, Jibo answers a person who speaks English in English.',
        options: [{value: 'en', label: 'English'}, {value: 'nl', label: 'Dutch (Nederlands)'}, {value: 'fr', label: 'French (Français)'}]},
    {key: 'greeting', type: 'lines', max: LINES_MAX, lineMax: 200, default: lines.firstLines('greeting'), upgrade: oneLine, tab: 'behaviour', group: 'Conversation', label: 'Greeting',
        help: 'Said as soon as Noggin opens: one of these at random, not the same one twice in a row. Each language keeps its own. {name} is the name of the person whose face opened Noggin, or of the one family member Jibo sees when you open it another way. Otherwise a line without {name} is picked, or it is said without the name. None: no greeting.',
        none: 'No greeting in this language.'},
    {key: 'greetingExpression', type: 'enum', default: 'smile', tab: 'behaviour', group: 'Conversation', label: 'Greeting expression',
        help: 'Smile is quick and eye only.', options: greetingExpressions},
    {key: 'comebackLine', type: 'lines', max: LINES_MAX, lineMax: 200, default: lines.firstLines('comeback'), upgrade: oneLine, tab: 'behaviour', group: 'Conversation', label: 'Coming back',
        help: 'Said when Noggin comes back after another skill: one of these at random, not the same one twice in a row. Each language keeps its own. None: the model says something.',
        none: 'No line in this language: the model says something.'},
    // Notes to the model about whom Jibo recognises by face (lib/presence.js, D145).
    {key: 'presence', type: 'bool', default: true, tab: 'behaviour', group: 'Conversation', label: 'Tell Noggin who Jibo sees',
        help: 'When Jibo recognises someone of his family by face, their name goes to OpenAI as a note, so he can greet them by name. Off: no names leave Jibo.'},
    // The Safety persona part is sent only while this is on (D284); also in BEacon's popup.
    {key: 'childSafety', type: 'bool', default: true, tab: 'behaviour', group: 'Conversation', label: 'Child-safety rules',
        help: 'Jibo keeps his answers right for a young child: the Safety text on the Persona tab goes to OpenAI with every conversation. Turn off only when adults use him alone. Off: the rules are not sent, and the model\'s own safety remains.'},
    {key: 'silenceSeconds', type: 'number', min: 5, max: 3600, unit: 's', default: 60, tab: 'behaviour', group: 'Conversation', label: 'End after silence',
        help: 'The conversation ends after this many seconds of quiet.'},
    {key: 'expressions', type: 'bool', default: true, tab: 'behaviour', group: 'Expressions', label: 'Expressions',
        help: 'Jibo moves his face and body with what he says.'},
    {key: 'reaction', type: 'bool', default: true, tab: 'behaviour', group: 'Expressions', label: 'Quick reaction',
        help: 'A quick expression on hearing you, before Jibo answers.'},
    {key: 'expressionSize', type: 'bool', default: true, tab: 'behaviour', group: 'Expressions', label: 'Small and big expressions',
        help: 'The model also picks how big an expression is.'},
    {key: 'emoji', type: 'bool', default: true, tab: 'behaviour', group: 'Expressions', label: 'Eye emoji',
        help: 'An emoji on Jibo\'s eye at the word, when he names something that has one: pizza, rain, a dog. Off: no emoji for words at all, also not Jibo\'s own (and none of the small nods he makes at some words).'},
    {key: 'danceAnnounce', type: 'enum', default: 'sometimes', tab: 'behaviour', group: 'Expressions', label: 'Name the dance',
        help: 'Jibo names a dance he picked himself before he dances.',
        options: [{value: 'sometimes', label: 'Sometimes'}, {value: 'always', label: 'Always'}, {value: 'off', label: 'Never'}]},
    {key: 'thinkingEye', type: 'bool', default: false, tab: 'behaviour', group: 'Expressions', label: 'Thinking eye',
        help: 'Jibo\'s thinking loop on his eye while he waits for the reply.', advanced: true},
    {key: 'expressionWaitMs', type: 'number', min: 0, max: 5000, unit: 'ms', default: 300, tab: 'behaviour', group: 'Expressions', label: 'Expression wait',
        help: 'How long the first line may wait for the quick reaction, which then plays just before the words. The line never waits for its own expression: one that comes later shows while Jibo says it.', advanced: true},
    {key: 'expressionGapMs', type: 'number', min: 0, max: 60000, unit: 'ms', default: 4000, tab: 'behaviour', group: 'Expressions', label: 'Time between expressions', advanced: true},
    {key: 'emojiGapMs', type: 'number', min: 0, max: 120000, unit: 'ms', default: 6000, tab: 'behaviour', group: 'Expressions', label: 'Time between emoji', advanced: true},
    {key: 'expressionLeadMs', type: 'number', min: 0, max: 5000, unit: 'ms', default: 100, tab: 'behaviour', group: 'Expressions', label: 'Expression lead',
        help: 'How long the words wait for an animation that moves the body to be handed over. They never wait for an eye animation.', advanced: true},
    {key: 'expressionTailMs', type: 'number', min: 0, max: 10000, unit: 'ms', default: 0, tab: 'behaviour', group: 'Expressions', label: 'Expression tail',
        help: 'How long the microphone waits for expressions still playing.', advanced: true},
    {key: 'micSource', type: 'enum', default: 'auto', tab: 'behaviour', group: 'Microphone', label: 'Microphone', advanced: true,
        help: 'Auto: a separate recording process on the robot, the browser\'s microphone elsewhere.',
        options: [{value: 'auto', label: 'Auto'}, {value: 'arecord', label: 'Recording process'}, {value: 'webaudio', label: 'Browser microphone'}]},
    {key: 'micDevice', type: 'text', pattern: /^[A-Za-z0-9_:,.=-]{1,64}$/, default: 'default', tab: 'behaviour', group: 'Microphone', label: 'Recording device',
        help: 'An ALSA capture device: default, MediaIn, ASRIn.', advanced: true},
    {key: 'micSilentMs', type: 'number', min: 500, max: 60000, unit: 'ms', default: 3000, tab: 'behaviour', group: 'Microphone', label: 'Restart a silent microphone',
        help: 'Digital silence this long while listening restarts the microphone.', advanced: true},
    {key: 'echoTailMs', type: 'number', min: 0, max: 5000, unit: 'ms', default: 400, tab: 'behaviour', group: 'Microphone', label: 'Echo tail',
        help: 'The microphone stays closed this long after Jibo stops speaking.', advanced: true},
    {key: 'listenWhileThinking', type: 'bool', default: true, tab: 'behaviour', group: 'Microphone', label: 'Hear me while Jibo thinks',
        help: 'The microphone stays open until Jibo starts his answer, so if you go on after a pause he waits for you.', advanced: true},
    {key: 'transcriptWaitMs', type: 'number', min: 0, max: 10000, unit: 'ms', default: 1500, tab: 'behaviour', group: 'Microphone', label: 'Transcript wait',
        help: 'How long a reply may wait for the transcript of your words.', advanced: true},
    {key: 'ringRefreshMs', type: 'number', min: 0, max: 5000, unit: 'ms', default: 500, tab: 'behaviour', group: 'Microphone', label: 'Ring refresh',
        help: 'Re-send the ring colour this often, besides after each line; 0: only after each line.', advanced: true},

    {key: 'actions', type: 'bool', default: true, tab: 'skills', group: 'Jibo\'s skills', label: 'Use Jibo\'s skills',
        help: 'Timers, alarms, the clock, volume, music, radio, photos, games, dances, apps, sleep and looking away. When Noggin comes back after one, what Jibo said meanwhile goes to OpenAI so he can carry on. Off: conversation only.'},
    {key: 'localSkills', type: 'set', default: Object.keys(actions.LOCAL), tab: 'skills', group: 'Jibo\'s skills', label: 'Local features', upgrade: actions.upgradeLocal,
        help: 'What Jibo can do himself. Untick one and Jibo no longer offers it to the AI. The cloud features and his memory are set separately; the switch above turns every tool off.', options: localOptions},
    {key: 'cloudSkills', type: 'set', default: ['weather', 'news', 'calendar', 'commute', 'personal_report', 'surprise', 'picture'],
        tab: 'skills', group: 'Jibo\'s skills', label: 'Cloud features', help: 'Jibo\'s cloud answers these, then Noggin comes back. What Jibo said meanwhile (for example your calendar or commute) goes to OpenAI so he can carry on.', options: cloudOptions},
    {key: 'openApps', type: 'map', max: apps.MAX_APPS, noteMax: apps.NOTE_MAX, default: {}, tab: 'skills', group: 'Jibo\'s skills', label: 'Extra apps',
        help: 'Apps Jibo may open by name, next to his own. Say what each one does, so Noggin knows when to open it.'},
    {key: 'comebackMinutes', type: 'number', min: 1, max: 60, unit: 'min', default: 5, tab: 'skills', group: 'Jibo\'s skills', label: 'Come back within',
        help: 'After an app or skill, Noggin comes back once it is done, if that is within this time (for Jibo\'s introductions at least 20 minutes).', advanced: true},
    {key: 'actionTimeoutMs', type: 'number', min: 1000, max: 60000, unit: 'ms', default: 6000, tab: 'skills', group: 'Jibo\'s skills', label: 'Handover timeout',
        help: 'How long another skill may take to open.', advanced: true},

    {key: 'memory', type: 'bool', default: true, tab: 'memory', group: 'Memory', label: 'Memory',
        help: 'Jibo keeps facts about the household and short notes of recent conversations, and uses them when he talks: they go to OpenAI at the start of every conversation. Off: none of it goes.'},
    {key: 'memoryLearn', type: 'bool', default: true, tab: 'memory', group: 'Memory', label: 'Learn from conversations',
        help: 'After each conversation, the helper model writes a short note and picks out facts. This sends what was said to OpenAI once more. With conversation logs off, Jibo keeps only what was said until the note is written. Off: Jibo only remembers what you ask him to.'},

    {key: 'log', type: 'bool', default: true, tab: 'history', group: 'History', label: 'Keep conversation logs',
        help: 'What was said, expressions and timings; never audio or the key.'},

    // The budget heads-up (lib/budget.js, D74).
    {key: 'budgetWarnPercent', type: 'number', min: 0, max: 50, unit: '%', default: 10, tab: 'usage', group: 'Heads-up', label: 'Warn when this much is left',
        help: 'Once a day, after his greeting, Jibo says when only this share of the spend limit is left. 0: never. Needs the admin key and a spend limit.'},
    // Saved only after the read-only check (lib/usage.js, D61, D62).
    {key: 'adminKey', type: 'secret', prefix: 'sk-admin-', default: '', tab: 'usage', group: 'OpenAI', label: 'Admin key',
        help: 'A read-only admin key from the same OpenAI organization as Jibo\'s API key. It stays on Jibo and is never shown again.'}
];
// Keys never sent to the page; it sees keyHint() instead.
const SECRETS = ['apiKey', 'adminKey'];
const BY_KEY = {};
SCHEMA.forEach(field => { BY_KEY[field.key] = field; });
const FIELDS = SCHEMA.map(field => field.key);

const PERSONA = {soul: {file: 'SOUL.md', max: 8000}, safety: {file: 'SAFETY.md', max: 4000}, identity: {file: 'IDENTITY.md', max: 8000}, facts: {file: 'FACTS.md', max: 4000}};
// The heading the family-safe rules had at the end of SOUL.md, before they became a part of their own (D284).
const SAFETY_HEADING = /^Family safe \(always/m;

function options(field) { return typeof field.options === 'function' ? field.options() : field.options; }
// A field's default in `language` (D170).
function defaultFor(field, language) {
    return field.defaults && Object.prototype.hasOwnProperty.call(field.defaults, language) ? field.defaults[language] : field.default;
}

// An OpenAI key: letters, digits, _ and - only. A pasted key often comes with spaces or quotes.
const SECRET = /^[A-Za-z0-9_-]{4,400}$/;
function unquoted(value) { return value.trim().replace(/^["'\u2018\u2019\u201c\u201d`]+|["'\u2018\u2019\u201c\u201d`]+$/g, '').trim(); }

// One value checked against its field: {value} or {error}. `null` is never passed here.
function check(field, value) {
    const fail = message => ({error: message});
    switch (field.type) {
    case 'secret': {
        const key = typeof value === 'string' ? unquoted(value) : '';
        if (!SECRET.test(key)) return fail('That does not look like an API key.');
        if (field.prefix && key.indexOf(field.prefix) !== 0) return fail('An admin key starts with ' + field.prefix + '.');
        return {value: key};
    }
    case 'url':
        if (typeof value !== 'string' || value.length > 200 || !/^https?:\/\/[^\s/]+(\/\S*)?$/.test(value)) return fail('An http or https address.');
        return {value: value.replace(/\/+$/, '')};
    case 'text':
    case 'model':
        if (typeof value !== 'string') return fail('Text, please.');
        if (value === '') return fail('This cannot be empty.');
        if (field.pattern && !field.pattern.test(value)) return fail('Letters, digits and . _ : - only.');
        if (value.length > (field.max || 200)) return fail('At most ' + (field.max || 200) + ' characters.');
        return {value: value};
    case 'number': {
        const n = typeof value === 'number' ? value : Number(value);
        if (typeof value === 'string' && value.trim() === '') return fail('A number, please.');
        if (!isFinite(n)) return fail('A number, please.');
        if (n < field.min || n > field.max) return fail('Between ' + field.min + ' and ' + field.max + (field.unit ? ' ' + field.unit : '') + '.');
        return {value: n};
    }
    case 'bool':
        if (typeof value !== 'boolean') return fail('On or off.');
        return {value: value};
    case 'enum': {
        const allowed = options(field).map(o => (typeof o === 'string' ? o : o.value));
        if (allowed.indexOf(value) < 0) return fail('One of: ' + allowed.filter(v => v).join(', ') + '.');
        return {value: value};
    }
    case 'set': {
        if (!Array.isArray(value)) return fail('A list, please.');
        const known = options(field);
        const names = value.map(name => String(name));
        const unknown = names.filter(name => !known.some(o => o.value === name))[0];
        if (unknown) return fail('Unknown: ' + unknown + '.');
        return {value: known.filter(o => names.indexOf(o.value) >= 0).map(o => o.value)};
    }
    case 'lines': {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('Lines per language, please.');
        const out = {}, languages = Object.keys(value);
        for (let i = 0; i < languages.length; i++) {
            const language = languages[i], list = value[language];
            if (!Object.prototype.hasOwnProperty.call(field.default, language)) return fail('Unknown language: ' + language + '.');
            if (!Array.isArray(list) || list.some(line => typeof line !== 'string')) return fail('Lines of text, please.');
            // An empty row on the page is no line.
            const kept = list.map(line => line.trim()).filter(line => line);
            if (kept.length > field.max) return fail('At most ' + field.max + ' lines per language.');
            if (kept.some(line => line.length > field.lineMax)) return fail('At most ' + field.lineMax + ' characters per line.');
            out[language] = kept;
        }
        return {value: out};
    }
    case 'map': {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('Name and package pairs, please.');
        const names = Object.keys(value), out = {};
        if (names.length > field.max) return fail('At most ' + field.max + ' apps.');
        for (let i = 0; i < names.length; i++) {
            const name = names[i], given = value[name], entry = apps.appEntry(given);
            if (!apps.APP_NAME.test(name)) return fail('"' + name + '" is not a name: letters, digits and spaces.');
            let pkg = given;
            if (entry) pkg = entry.pkg;
            else if (given && typeof given === 'object') pkg = given.pkg;
            if (typeof pkg !== 'string' || !apps.APP_PACKAGE.test(pkg)) return fail('"' + pkg + '" is not a package name such as @be/stargazer.');
            const about = given && typeof given === 'object' ? given.about : undefined;
            if (about !== undefined && about !== null && typeof about !== 'string') return fail(name + ': what it does is text.');
            if (entry.about.length > field.noteMax) return fail(name + ': at most ' + field.noteMax + ' characters for what it does.');
            out[name] = entry;
        }
        return {value: out};
    }
    default:
        return fail('Unknown setting.');
    }
}

// BEam 3.2.0 lets a skill without `local-network` reach only public hosts and this robot (its hostNeeds).
// Noggin does not declare it, so a home-network address would be refused (D154).
function needsLocalNetwork(address) {
    let host;
    try { host = String(url.parse(address).hostname || '').toLowerCase().replace(/^\[|\]$/g, ''); } catch (_) { return false; }
    if (!host || host === 'localhost' || /^127\./.test(host) || host === '::1' || host === '0.0.0.0' || host === '::') return false;
    return /^(10|192\.168|169\.254)\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) ||
        /^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host) || /\.(local|lan|home|internal)$/.test(host) || !/[.:]/.test(host);
}

function dataDir() { return fs.existsSync(ROBOT_SKILLS) ? ROBOT_DATA : DEV_DATA; }
function file(dir) { return path.join(dir, FILE); }
// Copies an older version's data into the data folder, once; only on the robot.
// options (tests): {robot, from, to} instead of the robot's own folders.
function adoptOldData(log, options) {
    const o = options || {};
    const robot = o.robot !== undefined ? o.robot : dataDir() === ROBOT_DATA;
    return robot ? migrate.run({from: o.from || OLD_ROBOT_DATA, to: o.to || ROBOT_DATA, log: log}) : null;
}

// BEacon's Settings popup writes this same file with the default file mode; it holds the API key, so every
// read takes the group and other bits away again. A file BEacon owns cannot be changed: left as it is.
function ownerOnly(target) {
    try { if (fs.statSync(target).mode & 0o077) fs.chmodSync(target, 0o600); } catch (_) { /* missing or not ours */ }
}

// What settings.json holds, or {} when it is missing. A broken file throws.
function stored(dir) {
    let raw;
    ownerOnly(file(dir));
    try { raw = fs.readFileSync(file(dir), 'utf8'); }
    catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('settings.json is not an object');
    return value;
}

// A stored map longer than its cap: its first `max` entries (D32).
function overCap(field, value) {
    if (field.type !== 'map' || !value || typeof value !== 'object' || Array.isArray(value)) return null;
    const names = Object.keys(value);
    if (names.length <= field.max) return null;
    const kept = {};
    names.slice(0, field.max).forEach(name => { kept[name] = value[name]; });
    return kept;
}

// Every setting, with the default where settings.json has none or an invalid one.
// `problems` lists the stored values that were ignored.
function effective(raw) {
    const config = {}, problems = {};
    // `language` first: the defaults of other fields follow it, on any tab (D170, D220).
    const fields = [BY_KEY.language].concat(SCHEMA.filter(field => field.key !== 'language'));
    fields.forEach(field => {
        const value = field.upgrade ? field.upgrade(raw[field.key], raw) : raw[field.key];
        const unset = value === undefined || value === null || value === '';
        const fallback = defaultFor(field, config.language);
        if (unset) { config[field.key] = fallback; return; }
        const over = overCap(field, value);
        if (over) {
            const result = check(field, over);
            problems[field.key] = 'Only the first ' + field.max + ' of ' + Object.keys(value).length + ' apps are used. Remove some and save.';
            config[field.key] = result.error ? fallback : result.value;
            return;
        }
        const result = check(field, value);
        if (result.error) { problems[field.key] = result.error; config[field.key] = fallback; }
        // A language without its own lines has the default ones.
        else config[field.key] = field.type === 'lines' ? Object.assign({}, field.default, result.value) : result.value;
    });
    return {config: config, problems: problems};
}

// What to store for a `lines` field after a change: the stored lists with the change laid over them,
// or null when nothing differs from the defaults (D225).
function mergeLines(field, stored, change) {
    const own = {};
    // A stored entry that is not a list of a known language (a hand edit) is dropped.
    Object.keys(field.default).forEach(language => {
        if (stored && Array.isArray(stored[language])) own[language] = stored[language];
    });
    Object.assign(own, change);
    // Lines equal to a language's default are not stored, so they follow the default.
    Object.keys(own).forEach(language => {
        if (JSON.stringify(own[language]) === JSON.stringify(field.default[language])) delete own[language];
    });
    return Object.keys(own).length ? own : null;
}

// The settings a conversation uses. Throws Error('no_key') without a key.
function read(dir) {
    let raw;
    try { raw = stored(dir); }
    catch (error) { throw Error('settings.json: ' + error.message); }
    const config = effective(raw).config;
    if (!config.apiKey) throw Error('no_key');
    delete config.adminKey; // only for the Usage tab's own calls, through secrets() (D61)
    return config;
}

// Changes from the page: {key: value, or null for the default}. All or nothing: any error
// saves nothing. Returns {ok, errors}. options.dryRun: check only.
function update(dir, patch, options) {
    const errors = {};
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return {ok: false, errors: {_: 'Expected an object of settings.'}};
    let raw;
    try { raw = stored(dir); } catch (_) { raw = {}; }
    const next = {};
    // A greeting kept by an earlier version is moved to its language now, before `language` changes (D225).
    Object.keys(raw).forEach(k => { if (BY_KEY[k]) next[k] = BY_KEY[k].type === 'lines' ? oneLine(raw[k], raw) : raw[k]; });
    // A value equal to the default of the language being saved is not stored, so it keeps following it.
    const language = Object.prototype.hasOwnProperty.call(patch, 'language') ? patch.language || 'en' : next.language || 'en';
    Object.keys(patch).forEach(key => {
        const field = BY_KEY[key], value = patch[key];
        if (!field) { errors[key] = 'Unknown setting.'; return; }
        if (value === null) { delete next[key]; return; }
        const result = check(field, value);
        if (result.error) { errors[key] = result.error; return; }
        if (key === 'apiBase' && dir === ROBOT_DATA && needsLocalNetwork(result.value)) {
            errors[key] = 'On Jibo this must be a public address or localhost, not a device on the home network.';
            return;
        }
        if (field.type === 'lines') {
            const own = mergeLines(field, next[key], result.value);
            if (own) next[key] = own; else delete next[key];
        } else if (JSON.stringify(result.value) === JSON.stringify(defaultFor(field, language))) delete next[key];
        else next[key] = result.value;
    });
    if (Object.keys(errors).length) return {ok: false, errors: errors};
    if (!(options && options.dryRun)) files.atomic(file(dir), JSON.stringify(next, null, 2) + '\n');
    return {ok: true, errors: {}};
}

// The key as the page may see it: whether one is saved, and its first and last characters.
function keyHint(key) {
    if (!key) return {set: false, hint: ''};
    return {set: true, hint: key.slice(0, 3) + '…' + key.slice(-4) + ' (' + key.length + ' characters)'};
}

// settings.json read once: {config (every value except the keys), secrets ({apiKey, adminKey},
// '' when unset), problems, broken (why the file could not be read, or null)}.
function load(dir) {
    let raw, broken = null;
    try { raw = stored(dir); } catch (error) { raw = {}; broken = error.message; }
    const result = effective(raw), config = {};
    FIELDS.forEach(key => { if (SECRETS.indexOf(key) < 0) config[key] = result.config[key]; });
    return {config: config, secrets: {apiKey: result.config.apiKey || '', adminKey: result.config.adminKey || ''}, problems: result.problems, broken: broken};
}
// Settings for the page: every value except the keys, which only come back as keyHint().
function publicView(dir) {
    const loaded = load(dir);
    return {values: loaded.config, key: keyHint(loaded.secrets.apiKey), adminKey: keyHint(loaded.secrets.adminKey), problems: loaded.problems, broken: loaded.broken};
}
// The saved keys themselves, for the server's own calls: {apiKey, adminKey}, '' when unset.
function secrets(dir) { return load(dir).secrets; }

// The schema as JSON for the page (patterns as strings, option lists resolved).
function schemaView() {
    return SCHEMA.map(field => {
        const out = {};
        Object.keys(field).forEach(k => {
            if (k === 'pattern') out.pattern = field.pattern.source;
            else if (k === 'options') out.options = options(field).map(o => (typeof o === 'string' ? {value: o, label: o} : o));
            else if (k === 'role') { out.role = field.role; out.verified = models.verified(field.role); }
            else out[k] = field[k];
        });
        return out;
    });
}

// ---- persona ----

function packaged(name, packagedDir) {
    try { return fs.readFileSync(path.join(packagedDir || PACKAGED_PERSONA, PERSONA[name].file), 'utf8'); } catch (_) { return ''; }
}
// An edited SOUL.md from before the Safety part has the family-safe rules at its end: they move to SAFETY.md
// (an edit of the rules is kept) and SOUL.md loses them (D284). The rules run from their heading to the next
// blank line (the packaged block has none), so text the person added after them stays in SOUL. A block longer than
// SAFETY.md may be is left where it is. Idempotent.
function splitSafety(dir, packagedDir) {
    const soulFile = path.join(dir, 'persona', PERSONA.soul.file), safetyFile = path.join(dir, 'persona', PERSONA.safety.file);
    let text;
    try { text = fs.readFileSync(soulFile, 'utf8'); } catch (_) { return; }
    const at = text.search(SAFETY_HEADING);
    if (at < 0) return;
    const blank = text.slice(at).search(/\n[ \t]*\n/), end = blank < 0 ? text.length : at + blank;
    const rules = text.slice(at, end).trim(), tail = text.slice(end).trim();
    if (rules.length > PERSONA.safety.max) return;
    const rest = text.slice(0, at).replace(/\s+$/, '') + (tail ? '\n\n' + tail : '') + '\n';
    try {
        let hasOwn = true;
        try { fs.statSync(safetyFile); } catch (_) { hasOwn = false; }
        if (!hasOwn && rules !== packaged('safety', packagedDir).trim()) files.atomic(safetyFile, rules + '\n');
        if (rest === packaged('soul', packagedDir)) fs.unlinkSync(soulFile); else files.atomic(soulFile, rest);
    } catch (_) {}
}
// {soul, safety, identity, facts, edited: {soul, safety, identity, facts}}: an edited copy in the data folder
// replaces the packaged text.
function persona(dir, packagedDir) {
    if (dir) splitSafety(dir, packagedDir);
    const out = {edited: {}};
    Object.keys(PERSONA).forEach(name => {
        let text = null;
        if (dir) { try { text = fs.readFileSync(path.join(dir, 'persona', PERSONA[name].file), 'utf8'); } catch (_) {} }
        out.edited[name] = text !== null;
        out[name] = (text !== null ? text : packaged(name, packagedDir)).slice(0, PERSONA[name].max);
    });
    return out;
}
// Persona changes from the page: {soul|safety|identity|facts: text, or null for the packaged text}.
// options.dryRun: check only.
function updatePersona(dir, patch, options, packagedDir) {
    const errors = {};
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return {ok: false, errors: {_: 'Expected an object of persona texts.'}};
    Object.keys(patch).forEach(name => {
        const value = patch[name];
        if (!PERSONA[name]) errors[name] = 'Unknown persona part.';
        else if (value !== null && typeof value !== 'string') errors[name] = 'Text, please.';
        else if (value !== null && value.length > PERSONA[name].max) errors[name] = 'At most ' + PERSONA[name].max + ' characters; this is ' + value.length + '.';
    });
    if (Object.keys(errors).length) return {ok: false, errors: errors};
    if (options && options.dryRun) return {ok: true, errors: {}};
    Object.keys(patch).forEach(name => {
        const target = path.join(dir, 'persona', PERSONA[name].file), value = patch[name];
        if (value === null || value === packaged(name, packagedDir)) { try { fs.unlinkSync(target); } catch (_) {} }
        else files.atomic(target, value);
    });
    return {ok: true, errors: {}};
}

module.exports = {SCHEMA, PERSONA, SECRETS, PORT, dataDir, adoptOldData, file, read, load, update, publicView, secrets, schemaView, check,
    persona, updatePersona, packaged};
