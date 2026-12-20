// Settings (lib/settings.js), the persona overrides and the conversation logs.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const source = path.resolve(import.meta.dirname, '..');
const settings = require(path.join(source, 'noggin/lib/settings.js'));
const actions = require(path.join(source, 'noggin/lib/actions.js'));
const ConversationLog = require(path.join(source, 'noggin/lib/conversation-log.js'));
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'noggin-settings-'));
const KEY = 'sk-test-0123456789abcdefghij';
// Every default except the keys, as a conversation without settings.json gets them.
const DEFAULTS = {};
settings.SCHEMA.forEach(field => { if (!settings.SECRETS.includes(field.key)) DEFAULTS[field.key] = field.default; });

test('transcription: gpt-transcribe is the default, and the usage tab counts it as transcription', () => {
    assert.equal(DEFAULTS.transcribeModel, 'gpt-transcribe');
    const usage = require(path.join(source, 'noggin/lib/usage.js'));
    assert.equal(usage.featureOf('gpt-transcribe', DEFAULTS), 'transcription');
});

test('transcription languages: English and Dutch by default, known codes only, in a fixed order', () => {
    assert.deepEqual(DEFAULTS.transcribeLanguages, ['en', 'nl']);
    const field = settings.SCHEMA.find(f => f.key === 'transcribeLanguages');
    assert.deepEqual(settings.check(field, ['nl', 'en']).value, ['en', 'nl']);
    assert.deepEqual(settings.check(field, []).value, [], 'none: the model guesses');
    assert.match(settings.check(field, ['nl', 'xx']).error, /Unknown: xx/);
});

test('schema: every field has a key, type, tab, group and label, and its default passes its own check', () => {
    const keys = new Set();
    for (const field of settings.SCHEMA) {
        assert.ok(field.key && field.type && field.tab && field.group && field.label, JSON.stringify(field));
        assert.ok(!keys.has(field.key), 'duplicate ' + field.key); keys.add(field.key);
        assert.ok(['brain', 'behaviour', 'skills', 'memory', 'history', 'usage'].includes(field.tab), field.key + ' tab');
        if (settings.SECRETS.includes(field.key)) continue;
        if (field.default === null) continue;
        assert.equal(settings.check(field, field.default).error, undefined, field.key + ' default');
    }
    assert.equal(DEFAULTS.apiKey, undefined, 'the key has no default');
    assert.equal(DEFAULTS.adminKey, undefined, 'the admin key has no default');
});

test('the admin key: sk-admin- only, never in the page view, only as a hint; secrets() has both keys', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noggin-settings-'));
    assert.match(settings.update(dir, {adminKey: 'sk-proj-0123456789abcdefghij'}).errors.adminKey, /sk-admin-/);
    assert.equal(settings.update(dir, {apiKey: 'sk-proj-0123456789abcdefghij', adminKey: 'sk-admin-0123456789abcdefghij'}).ok, true);
    const view = settings.publicView(dir), text = JSON.stringify(view);
    assert.ok(!text.includes('sk-admin-0123456789abcdefghij') && !text.includes('sk-proj-0123456789abcdefghij'));
    assert.equal(view.values.adminKey, undefined);
    assert.equal(view.adminKey.set, true);
    assert.match(view.adminKey.hint, /^sk-…ghij/);
    assert.deepEqual(settings.secrets(dir), {apiKey: 'sk-proj-0123456789abcdefghij', adminKey: 'sk-admin-0123456789abcdefghij'});
    assert.equal(settings.read(dir).adminKey, undefined, 'a conversation\'s settings never carry the admin key');
    assert.equal(settings.update(dir, {adminKey: null}).ok, true);
    assert.equal(settings.secrets(dir).adminKey, '');
    assert.equal(settings.publicView(dir).adminKey.set, false);
});

test('schema view: JSON-safe, patterns as strings, option lists resolved, joke and the local tools are choices', () => {
    const view = JSON.parse(JSON.stringify(settings.schemaView()));
    const model = view.find(f => f.key === 'realtimeModel');
    assert.equal(typeof model.pattern, 'string');
    const cloud = view.find(f => f.key === 'cloudSkills');
    assert.deepEqual(cloud.options.find(o => o.value === 'joke'), {value: 'joke'}, 'joke is a plain choice, not greyed out');
    const local = view.find(f => f.key === 'localSkills');
    assert.deepEqual(local.options.map(o => o.value), Object.keys(actions.LOCAL));
    assert.ok(local.options.every(o => o.label), 'each local tool has a name for the page');
    assert.deepEqual(local.default, Object.keys(actions.LOCAL));
    const greet = view.find(f => f.key === 'greetingExpression');
    assert.ok(greet.options.some(o => o.value === 'smile') && greet.options.some(o => o.value === 'none'));
    assert.ok(!greet.options.some(o => o.value === 'dance'));
});

test('read: no file or no key is no_key; defaults fill the rest; invalid stored values fall back', () => {
    const dir = temp();
    assert.throws(() => settings.read(dir), /no_key/);
    fs.writeFileSync(settings.file(dir), JSON.stringify({apiKey: KEY, silenceSeconds: 30, realtimeModel: 'bad model!', greeting: ''}));
    const c = settings.read(dir);
    assert.equal(c.apiKey, KEY); assert.equal(c.silenceSeconds, 30);
    assert.equal(c.realtimeModel, 'gpt-realtime-2.1', 'an invalid stored model falls back to the default');
    assert.deepEqual(c.greeting, {en: [], nl: ['Hoi!'], fr: ['Salut !']}, 'an earlier empty greeting: none in its language (D225)');
    assert.deepEqual(settings.publicView(dir).problems, {realtimeModel: 'Letters, digits and . _ : - only.'});
    fs.writeFileSync(settings.file(dir), '{broken');
    assert.throws(() => settings.read(dir), /settings\.json/);
    assert.ok(settings.publicView(dir).broken);
});

test('update: all or nothing; stores only what differs from the default; null resets; mode 0600', () => {
    const dir = path.join(temp(), 'nested', 'noggin');
    assert.deepEqual(settings.update(dir, {apiKey: KEY, silenceSeconds: 90, greeting: {en: ['Hello there!']}}), {ok: true, errors: {}});
    assert.equal(fs.statSync(settings.file(dir)).mode & 0o777, 0o600);
    assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
    const bad = settings.update(dir, {silenceSeconds: 2, realtimeModel: 'gpt-x', nope: 1});
    assert.equal(bad.ok, false);
    assert.deepEqual(Object.keys(bad.errors).sort(), ['nope', 'silenceSeconds']);
    assert.equal(settings.read(dir).realtimeModel, 'gpt-realtime-2.1', 'nothing saved on any error');
    settings.update(dir, {silenceSeconds: 60, greeting: null});
    const raw = JSON.parse(fs.readFileSync(settings.file(dir), 'utf8'));
    assert.deepEqual(raw, {apiKey: KEY}, 'defaults are not stored');
    assert.equal(fs.existsSync(settings.file(dir) + '.new'), false);
    // The reasoning effort: low is the default and is not stored; 'default' (send nothing) is.
    settings.update(dir, {realtimeReasoning: 'low'});
    assert.equal('realtimeReasoning' in JSON.parse(fs.readFileSync(settings.file(dir), 'utf8')), false);
    settings.update(dir, {realtimeReasoning: 'default'});
    assert.equal(settings.read(dir).realtimeReasoning, 'default');
    settings.update(dir, {realtimeReasoning: null});
    assert.equal(settings.read(dir).realtimeReasoning, 'low');
});

test('update: a stale temporary file from a power cut does not block saving', () => {
    const dir = temp();
    fs.writeFileSync(settings.file(dir) + '.new', 'half');
    assert.equal(settings.update(dir, {apiKey: KEY}).ok, true);
});

test('field checks: numbers, enums, sets, apps, urls, keys', () => {
    const f = key => settings.SCHEMA.find(x => x.key === key);
    assert.equal(settings.check(f('silenceSeconds'), '45').value, 45);
    assert.ok(settings.check(f('silenceSeconds'), 'x').error);
    assert.ok(settings.check(f('silenceSeconds'), '').error);
    assert.ok(settings.check(f('expressions'), 'true').error, 'booleans are real booleans');
    assert.ok(settings.check(f('danceAnnounce'), 'loud').error);
    assert.equal(settings.check(f('classifierReasoning'), 'none').value, 'none');
    assert.equal(settings.check(f('realtimeReasoning'), 'default').value, 'default', 'a real value: send nothing');
    assert.equal(settings.check(f('realtimeReasoning'), 'xhigh').value, 'xhigh');
    assert.ok(settings.check(f('realtimeReasoning'), 'loud').error);
    assert.equal(f('realtimeReasoning').default, 'low');
    assert.deepEqual(settings.check(f('cloudSkills'), ['news', 'weather']).value, ['weather', 'news'], 'kept in the cloud order');
    assert.deepEqual(settings.check(f('cloudSkills'), ['surprise', 'joke']).value, ['joke', 'surprise'], 'joke is a choice like the others');
    assert.deepEqual(settings.check(f('localSkills'), ['dance', 'get_time']).value, ['get_time', 'dance'], 'kept in the table order');
    assert.deepEqual(settings.check(f('localSkills'), []).value, [], 'none is allowed');
    assert.match(settings.check(f('localSkills'), ['fly']).error, /Unknown/);
    assert.match(settings.check(f('cloudSkills'), ['doom']).error, /Unknown/);
    // A package alone (older settings) or {pkg, about}; always {pkg, about} after the check.
    assert.deepEqual(settings.check(f('openApps'), {Stars: '@be/stargazer'}).value, {Stars: {pkg: '@be/stargazer', about: ''}});
    assert.deepEqual(settings.check(f('openApps'), {Stars: {pkg: '@be/stargazer', about: '  Space\npictures  '}}).value, {Stars: {pkg: '@be/stargazer', about: 'Space pictures'}});
    assert.match(settings.check(f('openApps'), {Stars: {pkg: '@be/stargazer', about: 'x'.repeat(121)}}).error, /at most 120 characters/);
    assert.match(settings.check(f('openApps'), {Stars: {pkg: '@be/stargazer', about: 7}}).error, /what it does is text/);
    assert.match(settings.check(f('openApps'), {Stars: {about: 'no package'}}).error, /package name/);
    assert.match(settings.check(f('openApps'), {Stars: ['@be/stargazer']}).error, /package name/);
    assert.match(settings.check(f('openApps'), {calls: 'telejibo'}).error, /package name/);
    assert.match(settings.check(f('openApps'), {'../x': '@be/x'}).error, /not a name/);
    const nine = {};
    for (let i = 1; i <= 9; i++) nine['App ' + String.fromCharCode(96 + i)] = '@be/app-' + i;
    assert.match(settings.check(f('openApps'), nine).error, /At most 8 apps/);
    delete nine['App i'];
    assert.equal(Object.keys(settings.check(f('openApps'), nine).value).length, 8);
    assert.equal(settings.schemaView().find(x => x.key === 'openApps').max, 8, 'the page knows the cap');
    assert.equal(settings.check(f('apiBase'), 'http://127.0.0.1:38111/v1/').value, 'http://127.0.0.1:38111/v1');
    assert.ok(settings.check(f('apiBase'), 'ftp://x').error);
    assert.match(settings.schemaView().find(x => x.key === 'apiBase').help, /public or localhost/);
    assert.ok(settings.check(f('apiKey'), 'has space').error);
    assert.ok(settings.check(f('greeting'), {en: ['x'.repeat(201)]}).error);
});

test('public view: never the key, only whether one is set and a hint', () => {
    const dir = temp();
    assert.deepEqual(settings.publicView(dir).key, {set: false, hint: ''});
    settings.update(dir, {apiKey: KEY});
    const view = settings.publicView(dir);
    assert.equal(view.key.set, true);
    assert.equal(view.key.hint, 'sk-…ghij (' + KEY.length + ' characters)');
    assert.ok(!JSON.stringify(view).includes(KEY));
    assert.equal(view.values.apiKey, undefined);
});

test('childSafety: a switch, on by default, with the popup entry in step', () => {
    const field = settings.SCHEMA.find(f => f.key === 'childSafety');
    assert.equal(field.type, 'bool'); assert.equal(field.default, true);
    const dir = temp();
    settings.update(dir, {apiKey: KEY});
    assert.equal(settings.read(dir).childSafety, true, 'nothing stored: on');
    assert.equal(settings.update(dir, {childSafety: false}).ok, true);
    assert.equal(settings.read(dir).childSafety, false);
    assert.equal(settings.update(dir, {childSafety: null}).ok, true);
    assert.equal(settings.read(dir).childSafety, true, 'back to the default');
    assert.equal(settings.update(dir, {childSafety: 'no'}).ok, false);
});

test('persona: an edited SOUL from before the Safety part gives its rules to SAFETY.md, once (D284)', () => {
    const dir = temp(), soulFile = path.join(dir, 'persona/SOUL.md'), safetyFile = path.join(dir, 'persona/SAFETY.md');
    const packaged = settings.persona(dir);
    const rules = packaged.safety.trim().replace('Keep every answer right for a young child.', 'Keep every answer right for a seven year old.');
    // A pirate soul that ended with edited rules.
    fs.mkdirSync(path.join(dir, 'persona'), {recursive: true});
    fs.writeFileSync(soulFile, 'You are a pirate robot.\n\n' + rules + '\n');
    const split = settings.persona(dir);
    assert.equal(split.soul, 'You are a pirate robot.\n'); assert.equal(split.edited.soul, true);
    assert.match(split.safety, /seven year old/); assert.equal(split.edited.safety, true);
    const stamp = fs.statSync(soulFile).mtimeMs;
    assert.deepEqual(settings.persona(dir), split, 'a second read changes nothing');
    assert.equal(fs.statSync(soulFile).mtimeMs, stamp);
    // An SOUL that is the old packaged text with the unchanged rules: no edit at all afterwards.
    fs.rmSync(safetyFile); fs.writeFileSync(soulFile, packaged.soul + '\n' + packaged.safety);
    const same = settings.persona(dir);
    assert.deepEqual(same.edited, {soul: false, safety: false, identity: false, facts: false});
    assert.ok(!fs.existsSync(soulFile) && !fs.existsSync(safetyFile));
    // Text the person put after the rules stays in the soul; a block that cannot fit SAFETY.md is left alone.
    fs.rmSync(safetyFile, {force: true}); fs.writeFileSync(soulFile, 'Pirate.\n\n' + rules + '\n\nAlways say arr.\n');
    const tail = settings.persona(dir);
    assert.equal(tail.soul, 'Pirate.\n\nAlways say arr.\n'); assert.match(tail.safety, /seven year old/);
    const huge = 'Family safe (always)\n' + '- rule\n'.repeat(700), before = 'Pirate.\n\n' + huge;
    fs.rmSync(safetyFile, {force: true}); fs.writeFileSync(soulFile, before);
    assert.equal(settings.persona(dir).soul, before); assert.ok(!fs.existsSync(safetyFile));
    // SAFETY.md already there: it wins, the rules in SOUL are only cut.
    fs.writeFileSync(safetyFile, 'Own rules.\n'); fs.writeFileSync(soulFile, 'Pirate.\n\n' + rules + '\n');
    const own = settings.persona(dir);
    assert.equal(own.safety, 'Own rules.\n'); assert.equal(own.soul, 'Pirate.\n');
});

test('persona: packaged by default; an edit overrides it; null or the packaged text removes the edit; limits', () => {
    const dir = temp();
    const packaged = settings.persona(dir);
    assert.deepEqual(packaged.edited, {soul: false, safety: false, identity: false, facts: false});
    assert.match(packaged.safety, /Family safe/); assert.doesNotMatch(packaged.soul, /Family safe/);
    assert.deepEqual(settings.updatePersona(dir, {soul: 'You are a pirate robot.'}), {ok: true, errors: {}});
    const edited = settings.persona(dir);
    assert.equal(edited.soul, 'You are a pirate robot.'); assert.equal(edited.edited.soul, true);
    assert.equal(fs.statSync(path.join(dir, 'persona/SOUL.md')).mode & 0o777, 0o600);
    settings.updatePersona(dir, {soul: packaged.soul});
    assert.equal(settings.persona(dir).edited.soul, false, 'the packaged text again is no edit');
    settings.updatePersona(dir, {identity: 'x'}); settings.updatePersona(dir, {identity: null});
    assert.equal(settings.persona(dir).edited.identity, false);
    const big = settings.updatePersona(dir, {facts: 'x'.repeat(settings.PERSONA.facts.max + 1), soul: 'ok'});
    assert.equal(big.ok, false); assert.ok(big.errors.facts);
    assert.equal(settings.persona(dir).edited.soul, false, 'all or nothing');
    assert.equal(settings.updatePersona(dir, {mood: 'x'}).ok, false);
    assert.equal(settings.updatePersona(dir, {soul: 5}).ok, false);
});

test('conversation logs: named per conversation, newest first, only log names can be read, size cap', () => {
    const dir = temp();
    const log = new ConversationLog(dir, true);
    log.write({kind: 'you', text: 'hi'});
    const list = ConversationLog.list(dir);
    assert.equal(list.length, 1); assert.match(list[0].name, /^conversation-\d{8}-\d{6}\.jsonl$/);
    assert.match(ConversationLog.read(dir, list[0].name), /"text":"hi"/);
    assert.equal(ConversationLog.read(dir, '../settings.json'), null);
    assert.equal(ConversationLog.read(dir, 'conversation-20260101-000000.jsonl'), null);
    log.parts = ConversationLog.MAX_PARTS;   // no room to go on: the old stop
    log.bytes = ConversationLog.MAX_BYTES - 10;
    log.write({kind: 'you', text: 'this line does not fit'});
    log.write({kind: 'you', text: 'nor this one'});
    const lines = ConversationLog.read(dir, list[0].name).trim().split('\n').map(l => JSON.parse(l));
    assert.equal(lines.at(-1).kind, 'log_full'); assert.equal(lines.length, 2);
    assert.equal(new ConversationLog(dir, false).file, null, 'logging off writes nothing');
});

test('conversation logs: a full log goes on in a new one, up to MAX_PARTS', () => {
    const dir = temp();
    const log = new ConversationLog(dir, true);
    log.write({kind: 'you', text: 'first'});
    const first = path.basename(log.file);
    log.bytes = ConversationLog.MAX_BYTES - 10;
    log.write({kind: 'jibo', text: 'the part that does not fit'});
    const second = path.basename(log.file);
    assert.notEqual(second, first); assert.ok(second > first, 'sorts after');
    const one = ConversationLog.read(dir, first).trim().split('\n').map(l => JSON.parse(l));
    assert.deepEqual(one.map(e => e.kind), ['you', 'log_next']); assert.equal(one[1].next, second);
    const two = ConversationLog.read(dir, second).trim().split('\n').map(l => JSON.parse(l));
    assert.deepEqual(two.map(e => e.kind), ['startup', 'jibo']);
    assert.equal(two[0].resumed, true); assert.equal(two[0].continued, true); assert.equal(two[0].previous, first);
    assert.equal(two[1].text, 'the part that does not fit', 'the line that did not fit is not lost');
    assert.equal(log.bytes, Buffer.byteLength(ConversationLog.read(dir, second), 'utf8'), 'its size count starts from its own file');
    for (let i = 0; i < ConversationLog.MAX_PARTS + 2; i++) { log.bytes = ConversationLog.MAX_BYTES - 10; log.write({kind: 'you', text: 'more ' + i}); }
    const names = ConversationLog.list(dir).map(l => l.name).sort();
    assert.equal(names.length, ConversationLog.MAX_PARTS);
    assert.equal(JSON.parse(ConversationLog.read(dir, names.at(-1)).trim().split('\n').at(-1)).kind, 'log_full', 'then the old stop');
    assert.equal(log.file, null);
});

test('conversation logs: when no name is free for the next log, the old log ends with log_full and nothing throws', () => {
    const dir = temp(), logs = path.join(dir, 'logs');
    const log = new ConversationLog(dir, true);
    log.write({kind: 'you', text: 'first'});
    const two = n => String(n).padStart(2, '0');
    // Every second the rotation would try is taken.
    for (let i = 0; i < 70; i++) {
        const d = new Date(Date.now() + i * 1000);
        const name = 'conversation-' + d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + '-' + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds()) + '.jsonl';
        if (!fs.existsSync(path.join(logs, name))) fs.writeFileSync(path.join(logs, name), '');
    }
    const first = path.basename(log.file);
    log.bytes = ConversationLog.MAX_BYTES - 10;
    assert.doesNotThrow(() => log.write({kind: 'you', text: 'this line does not fit'}));
    assert.equal(log.file, null);
    const lines = ConversationLog.read(dir, first).trim().split('\n').map(l => JSON.parse(l));
    assert.deepEqual(lines.map(e => e.kind), ['you', 'log_full']);
});

test('conversation logs: a recap transcript does not rotate', () => {
    const dir = temp();
    const log = new ConversationLog(dir, false, {recap: true});
    log.write({kind: 'you', text: 'hi'});
    log.bytes = ConversationLog.RECAP_MAX_BYTES - 10;
    log.write({kind: 'you', text: 'this line does not fit'});
    assert.equal(fs.readdirSync(path.join(dir, 'logs')).length, 1);
    assert.equal(log.file, null);
});

test('conversation logs: the least recently written go first, whatever their names say', () => {
    const dir = temp(), logs = path.join(dir, 'logs');
    fs.mkdirSync(logs);
    const make = (name, ageDays) => {
        const file = path.join(logs, name);
        fs.writeFileSync(file, 'x');
        const when = new Date(Date.now() - ageDays * 86400000);
        fs.utimesSync(file, when, when);
    };
    // A name from a bad clock sorts first, but it was written last.
    make('conversation-19700101-000100.jsonl', 1);
    for (let i = 0; i < ConversationLog.KEEP - 1; i++) make('conversation-20260101-' + String(i).padStart(6, '0') + '.jsonl', 10 + i);
    new ConversationLog(dir, true);
    assert.ok(fs.existsSync(path.join(logs, 'conversation-19700101-000100.jsonl')), 'recent write kept');
    assert.ok(fs.existsSync(path.join(logs, 'conversation-20260101-000000.jsonl')), 'the first name is newer by write time, so it stays');
    assert.ok(!fs.existsSync(path.join(logs, 'conversation-20260101-' + String(ConversationLog.KEEP - 2).padStart(6, '0') + '.jsonl')), 'the oldest write went');
    assert.equal(ConversationLog.list(dir).length, ConversationLog.KEEP - 1, 'one made room for the new log');
});

test('conversation logs: a second conversation in the same second gets its own file', () => {
    const dir = temp();
    const first = new ConversationLog(dir, true);
    first.write({kind: 'you', text: 'one'});
    const second = new ConversationLog(dir, true);
    second.write({kind: 'you', text: 'two'});
    assert.notEqual(first.file, second.file);
    assert.equal(second.bytes, Buffer.byteLength(ConversationLog.read(dir, path.basename(second.file)), 'utf8'), 'its size count starts from its own file');
    assert.doesNotMatch(ConversationLog.read(dir, path.basename(first.file)), /two/);
});

test('conversation logs: multi-byte text counts in bytes, and the oldest go when count or total size is reached', () => {
    const dir = temp();
    const log = new ConversationLog(dir, true);
    log.parts = ConversationLog.MAX_PARTS;
    log.bytes = ConversationLog.MAX_BYTES - 100;
    log.write({kind: 'you', text: '😀'.repeat(30)});   // 30 characters x2, 120 bytes in UTF-8
    const name = ConversationLog.list(dir)[0].name;
    assert.equal(JSON.parse(ConversationLog.read(dir, name).trim().split('\n').at(-1)).kind, 'log_full');
    const logs = path.join(dir, 'logs');
    const big = Math.ceil(ConversationLog.TOTAL_BYTES / 12);
    for (let i = 0; i < 12; i++) fs.writeFileSync(path.join(logs, 'conversation-20250101-0000' + String(i).padStart(2, '0') + '.jsonl'), Buffer.alloc(big));
    new ConversationLog(dir, true);
    const sizes = ConversationLog.list(dir).map(l => l.bytes).reduce((a, b) => a + b, 0);
    assert.ok(sizes + ConversationLog.MAX_BYTES <= ConversationLog.TOTAL_BYTES, 'room for one full log within the total');
    assert.ok(!fs.existsSync(path.join(logs, 'conversation-20250101-000000.jsonl')), 'the oldest went first');
    for (let i = 0; i < ConversationLog.KEEP + 5; i++) fs.writeFileSync(path.join(logs, 'conversation-20240101-' + String(i).padStart(6, '0') + '.jsonl'), 'x');
    new ConversationLog(dir, true);
    assert.ok(ConversationLog.list(dir).length <= ConversationLog.KEEP);
});

test('openApps over the cap: a save is refused; a stored longer list keeps its first 8, with a problem', () => {
    const dir = temp();
    const twelve = {};
    for (let i = 1; i <= 12; i++) twelve['App ' + String.fromCharCode(96 + i)] = '@be/app-' + i;
    assert.match(settings.update(dir, {apiKey: KEY, openApps: twelve}).errors.openApps, /At most 8/);
    fs.writeFileSync(settings.file(dir), JSON.stringify({apiKey: KEY, openApps: twelve}));
    const view = settings.publicView(dir);
    assert.deepEqual(Object.keys(view.values.openApps), ['App a', 'App b', 'App c', 'App d', 'App e', 'App f', 'App g', 'App h']);
    assert.match(view.problems.openApps, /first 8 of 12/);
    assert.equal(Object.keys(settings.read(dir).openApps).length, 8);
    // Another save leaves the list alone; trimming it clears the problem.
    assert.equal(settings.update(dir, {silenceSeconds: 30}).ok, true);
    assert.match(settings.publicView(dir).problems.openApps, /first 8/);
    assert.equal(settings.update(dir, {openApps: {Stars: '@be/stargazer'}}).ok, true);
    assert.equal(settings.publicView(dir).problems.openApps, undefined);
});

test('every config.<key> the code reads is a setting in the schema', () => {
    const code = ['noggin/index.js'].concat(fs.readdirSync(path.join(source, 'noggin/lib')).filter(n => n.endsWith('.js')).map(n => 'noggin/lib/' + n));
    const keys = new Set(settings.SCHEMA.map(f => f.key));
    // Animation configs, and a test-only override with a built-in default (D20); not settings.
    const other = new Set(['dofs', 'duration', 'replyWaitMs']);
    for (const file of code) {
        for (const [, name] of fs.readFileSync(path.join(source, file), 'utf8').matchAll(/\bconfig\.([a-zA-Z]+)/g)) {
            if (!other.has(name)) assert.ok(keys.has(name), file + ' reads config.' + name + ', which is not a setting');
        }
    }
});

test('come back within: 5 minutes by default, 1 to 60, on the Skills tab under Advanced', () => {
    const field = settings.SCHEMA.find(f => f.key === 'comebackMinutes');
    assert.deepEqual([field.default, field.min, field.max, field.unit, field.tab, !!field.advanced], [5, 1, 60, 'min', 'skills', true]);
    const dir = temp();
    assert.equal(settings.update(dir, {apiKey: KEY, comebackMinutes: 0}).ok, false);
    assert.equal(settings.update(dir, {apiKey: KEY, comebackMinutes: 10}).ok, true);
    assert.equal(settings.read(dir).comebackMinutes, 10);
});

test('keys: spaces and quotes around a pasted key are dropped; anything but letters, digits, _ and - is refused', () => {
    const field = settings.SCHEMA.find(f => f.key === 'apiKey'), admin = settings.SCHEMA.find(f => f.key === 'adminKey');
    assert.equal(settings.check(field, '  "' + KEY + '"\n').value, KEY);
    assert.equal(settings.check(field, '“' + KEY + '”').value, KEY);
    assert.equal(settings.check(field, "'" + KEY + "'").value, KEY);
    assert.match(settings.check(field, KEY + ',sk-other-0123456789').error, /does not look like an API key/);
    assert.match(settings.check(field, 'sk-test 0123456789').error, /does not look like an API key/);
    assert.match(settings.check(field, KEY + 'é').error, /does not look like an API key/);
    assert.equal(settings.check(admin, '"sk-admin-0123456789abcdefghij"').value, 'sk-admin-0123456789abcdefghij');
    const dir = temp();
    assert.equal(settings.update(dir, {apiKey: ' "' + KEY + '" '}).ok, true);
    assert.equal(settings.secrets(dir).apiKey, KEY);
});

test('load: settings.json read once, the values without the keys, the keys apart; removed settings are ignored', () => {
    const dir = temp();
    fs.writeFileSync(settings.file(dir), JSON.stringify({apiKey: KEY, budgetWarnPercent: 20, lab: 'timing', expressionPlay: 'esml', silenceSeconds: 'x'}));
    const loaded = settings.load(dir);
    assert.equal(loaded.config.budgetWarnPercent, 20);
    assert.equal(loaded.config.apiKey, undefined);
    assert.deepEqual(loaded.secrets, {apiKey: KEY, adminKey: ''});
    assert.equal(loaded.config.lab, undefined); assert.equal(loaded.config.expressionPlay, undefined);
    assert.deepEqual(Object.keys(loaded.problems), ['silenceSeconds']);
    assert.equal(loaded.broken, null);
    assert.equal(settings.read(dir).lab, undefined);
    // A save keeps only known settings, and a removed one cannot be set.
    assert.equal(settings.update(dir, {greeting: {en: ['Hello']}}).ok, true);
    assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(settings.file(dir), 'utf8'))).sort(), ['apiKey', 'budgetWarnPercent', 'greeting', 'silenceSeconds']);
    assert.equal(settings.update(dir, {lab: 'timing'}).errors.lab, 'Unknown setting.');
    fs.writeFileSync(settings.file(dir), '{broken');
    assert.match(settings.load(dir).broken, /JSON/);
    assert.equal(settings.load(dir).secrets.apiKey, '');
});

test('ring refresh: every 500 ms by default, 0 leaves only the colour after each line', () => {
    const field = settings.SCHEMA.find(f => f.key === 'ringRefreshMs');
    assert.equal(field.default, 500);
    assert.match(field.help, /besides after each line; 0: only after each line/);
    assert.equal(settings.PORT, 8131);
});

test('on the robot an API address on the home network is refused when saved (BEam 3.2.0 without local-network, D154)', () => {
    const robot = '/opt/jibo/Knowledge/noggin';
    const refused = ['http://192.168.1.20:8080/v1', 'http://10.0.0.5/v1', 'http://172.16.0.9/v1', 'http://proxy.local/v1', 'http://nas.lan:9000', 'http://proxy/v1', 'http://100.64.1.2/v1', 'http://169.254.1.1/v1', 'http://[fd12::1]/v1'];
    for (const address of refused) {
        const result = settings.update(robot, {apiBase: address}, {dryRun: true});
        assert.equal(result.ok, false, address);
        assert.match(result.errors.apiBase, /public address or localhost/, address);
    }
    for (const address of ['https://api.openai.com/v1', 'https://proxy.example.com/v1', 'http://localhost:38111/v1', 'http://127.0.0.1:38111/v1', 'http://172.32.0.1/v1'])
        assert.equal(settings.update(robot, {apiBase: address}, {dryRun: true}).ok, true, address);
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'noggin-settings-'));
    assert.equal(settings.update(elsewhere, {apiBase: 'http://192.168.1.20:8080/v1'}).ok, true, 'a development checkout has no such guard');
});

test('language: English by default; each language keeps its own greeting and comeback lines (D170, D225)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noggin-lang-'));
    let view = settings.load(dir).config;
    assert.equal(view.language, 'en');
    assert.deepEqual(view.greeting, {en: ['Hi!'], nl: ['Hoi!'], fr: ['Salut !']});
    assert.deepEqual(view.comebackLine, {en: ['Anything else?'], nl: ['Nog iets?'], fr: ['Autre chose ?']});
    // Dutch lines stay when the language changes; the default lines are not stored.
    assert.deepEqual(settings.update(dir, {language: 'nl', greeting: {en: ['Hi!'], nl: ['Hallo allemaal', 'Hoi hoi'], fr: ['Salut !']}}), {ok: true, errors: {}});
    assert.deepEqual(JSON.parse(fs.readFileSync(settings.file(dir), 'utf8')).greeting, {nl: ['Hallo allemaal', 'Hoi hoi']});
    settings.update(dir, {language: 'en'});
    assert.deepEqual(settings.load(dir).config.greeting.nl, ['Hallo allemaal', 'Hoi hoi']);
    // A change to one language keeps the others; empty rows are no lines; an empty list is no greeting.
    settings.update(dir, {greeting: {en: ['Hello', '  ', '']}});
    assert.deepEqual(settings.load(dir).config.greeting, {en: ['Hello'], nl: ['Hallo allemaal', 'Hoi hoi'], fr: ['Salut !']});
    settings.update(dir, {greeting: {fr: []}});
    assert.deepEqual(settings.load(dir).config.greeting.fr, []);
    // Back to the default per language, or for all with null.
    settings.update(dir, {greeting: {en: ['Hi!']}});
    assert.deepEqual(JSON.parse(fs.readFileSync(settings.file(dir), 'utf8')).greeting, {nl: ['Hallo allemaal', 'Hoi hoi'], fr: []});
    settings.update(dir, {greeting: null});
    assert.equal(JSON.parse(fs.readFileSync(settings.file(dir), 'utf8')).greeting, undefined);
    assert.equal(settings.update(dir, {language: 'de'}).ok, false, 'only English, Dutch or French');
});

test('greeting lines: at most 10 per language of 200 characters, known languages, text only (D225)', () => {
    const f = settings.SCHEMA.find(x => x.key === 'greeting');
    assert.deepEqual(settings.check(f, {nl: Array(10).fill('Hoi')}).value, {nl: Array(10).fill('Hoi')});
    assert.match(settings.check(f, {nl: Array(11).fill('Hoi')}).error, /At most 10 lines/);
    assert.match(settings.check(f, {de: ['Hallo']}).error, /Unknown language: de/);
    assert.ok(settings.check(f, {en: 'Hi'}).error);
    assert.ok(settings.check(f, {en: [3]}).error);
    assert.ok(settings.check(f, 'Hi').error, 'the page sends lines per language');
    assert.equal(settings.schemaView().find(x => x.key === 'comebackLine').max, 10, 'the page knows the cap');
});

test('greeting from an earlier version: its one line moves to the language saved with it, and stays there when the language changes (D225)', () => {
    const dir = temp();
    fs.writeFileSync(settings.file(dir), JSON.stringify({apiKey: KEY, language: 'nl', greeting: 'Hallo vriend', comebackLine: ''}));
    let config = settings.read(dir);
    assert.deepEqual(config.greeting, {en: ['Hi!'], nl: ['Hallo vriend'], fr: ['Salut !']});
    assert.deepEqual(config.comebackLine, {en: ['Anything else?'], nl: [], fr: ['Autre chose ?']}, 'none stays none');
    assert.deepEqual(settings.load(dir).problems, {});
    // A save of another setting that changes the language moves it first.
    assert.equal(settings.update(dir, {language: 'fr'}).ok, true);
    const raw = JSON.parse(fs.readFileSync(settings.file(dir), 'utf8'));
    assert.deepEqual(raw.greeting, {nl: ['Hallo vriend']}); assert.deepEqual(raw.comebackLine, {nl: []});
    config = settings.read(dir);
    assert.deepEqual(config.greeting.fr, ['Salut !']); assert.deepEqual(config.greeting.nl, ['Hallo vriend']);
    // A hand-edited entry that is no list of a known language is dropped at the next save, so the lines work again.
    fs.writeFileSync(settings.file(dir), JSON.stringify({apiKey: KEY, greeting: {de: ['Hallo'], en: 'Hi', 0: 'x', nl: ['Hoi daar']}}));
    assert.match(settings.load(dir).problems.greeting, /^Unknown language/);
    assert.equal(settings.update(dir, {greeting: {fr: ['Coucou !']}}).ok, true);
    assert.deepEqual(JSON.parse(fs.readFileSync(settings.file(dir), 'utf8')).greeting, {nl: ['Hoi daar'], fr: ['Coucou !']});
    assert.deepEqual(settings.load(dir).problems, {});
    // Without a saved language, it was English.
    fs.writeFileSync(settings.file(dir), JSON.stringify({apiKey: KEY, greeting: 'Hey you'}));
    assert.deepEqual(settings.read(dir).greeting.en, ['Hey you']);
});

test('localSkills: a list saved with a switch per timer tool is read as the timers switch, without a problem (D185)', () => {
    const dir = temp();
    fs.writeFileSync(settings.file(dir), JSON.stringify({apiKey: KEY, localSkills: ['get_time', 'set_timer', 'cancel_alarm', 'use_skill', 'look_away']}));
    assert.deepEqual(settings.read(dir).localSkills, ['get_time', 'timers', 'use_skill', 'games', 'look_away']);
    assert.deepEqual(settings.publicView(dir).problems, {});
    const saved = settings.update(dir, {localSkills: ['get_time', 'timers']});
    assert.ok(saved.ok);
    assert.deepEqual(JSON.parse(fs.readFileSync(settings.file(dir), 'utf8')).localSkills, ['get_time', 'timers'], 'the next save stores the new names');
});

// ---- BEacon's Settings popup: the manifest's "settings" edit this same settings.json ----
const manifest = JSON.parse(fs.readFileSync(path.join(source, 'manifest.json'), 'utf8'));

test('popup settings: each id is a schema key of a matching kind, with the schema default and BEacon\'s limits', () => {
    const list = manifest.settings;
    assert.ok(Array.isArray(list) && list.length >= 1 && list.length <= 20, 'BEacon allows 1 to 20');
    assert.equal(new Set(list.map(s => s.id)).size, list.length);
    for (const s of list) {
        const field = settings.SCHEMA.find(f => f.key === s.id);
        assert.ok(field, s.id + ' is not a Noggin setting; the page would drop it when it saves');
        assert.match(s.id, /^[a-z][a-z0-9_-]{0,39}$/i);
        assert.ok(s.label && s.label.length <= 60, s.id + ' label');
        assert.ok(!s.description || s.description.length <= 200, s.id + ' description is cut at 200 characters');
        if (field.type === 'bool') assert.equal(s.type, 'boolean', s.id);
        else if (field.type === 'secret') { assert.equal(s.type, 'text', s.id); assert.ok(s.maxLength >= 400 && s.maxLength <= 1000, 'a key of up to 400 characters fits'); }
        else assert.fail(s.id + ': BEacon has no control for a ' + field.type + ' setting');
        assert.deepEqual(s.default, field.default, s.id + ': the popup shows what Noggin uses when nothing is stored');
        assert.equal(field.defaults, undefined, s.id + ' must not follow the language: the popup stores its value');
    }
    assert.ok(!list.some(s => settings.SECRETS.includes(s.id) && s.id !== 'apiKey'), 'the admin key stays on the page');
});

test('a file BEacon\'s popup wrote: read as it is, other keys kept, a pasted key cleaned, group and other bits removed', () => {
    const dir = temp();
    // What BEacon saves: every popup field, defaults included, default file mode, keys it does not know untouched.
    fs.writeFileSync(settings.file(dir), JSON.stringify({apiKey: ' "' + KEY + '" ', heyJibo: true, presence: true, memory: false, memoryLearn: true, silenceSeconds: 45, language: 'nl'}, null, 2), {mode: 0o644});
    fs.chmodSync(settings.file(dir), 0o644);
    const config = settings.read(dir);
    assert.equal(config.apiKey, KEY);
    assert.equal(config.heyJibo, true); assert.equal(config.memory, false);
    assert.equal(config.silenceSeconds, 45); assert.equal(config.language, 'nl');
    assert.equal(fs.statSync(settings.file(dir)).mode & 0o077, 0, 'the key is not readable by others');
    assert.equal(settings.secrets(dir).apiKey, KEY);
    assert.deepEqual(settings.publicView(dir).problems, {});
    // A save from the page afterwards keeps what the popup set.
    assert.equal(settings.update(dir, {emoji: false}).ok, true);
    assert.equal(settings.read(dir).heyJibo, true);
    assert.equal(settings.read(dir).memory, false);
});

test('a popup save with an empty key means no key; with a broken one the page reports a problem and Noggin has no key', () => {
    const dir = temp();
    fs.writeFileSync(settings.file(dir), JSON.stringify({apiKey: '', heyJibo: true}));
    assert.throws(() => settings.read(dir), /no_key/);
    fs.writeFileSync(settings.file(dir), JSON.stringify({apiKey: 'sk test,bad'}));
    assert.throws(() => settings.read(dir), /no_key/);
    assert.match(settings.publicView(dir).problems.apiKey, /does not look like an API key/);
});
