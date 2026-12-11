// SPDX-License-Identifier: MIT
// Noggin: Dutch and French lines through a voice skill (D169, D220). Dutch Voice and French Voice
// are separate store skills that each run a voice next to Jibo's English one and publish a global
// service with the same API; it is looked up at every call and never required. Such a line is
// Noggin's usual speech call, wrapped in the service's speak(), which sends Jibo's speech to that
// voice for that one call, so eyes and body follow the words. No jibo here.
// Node 6 / Chrome 53: ES2015 only.
'use strict';

// The voice skills by the language they speak (D220). `name` starts their error codes
// ("dutch_voice_busy"), `label` is for people.
const VOICES = {
    nl: {service: 'dutchVoiceService', name: 'dutch', label: 'Dutch'},
    fr: {service: 'frenchVoiceService', name: 'french', label: 'French'}
};
const API_VERSION = 1;
// A voice skill that holds a call without speaking or answering: Noggin gives up this much after
// the call's own limit, so its speech chain never waits forever.
const OWN_LIMIT_EXTRA_MS = 3000;
// Why the voice did not say a line, as opposed to the line being stopped or running late.
const REFUSED = /^(dutch|french)_voice_(missing|api_version|no_dutch|no_french|not_ready|busy|no_speech_client|timings_|speak_)|^http_/;
function refused(error) { return REFUSED.test(String(error && error.message || error || '')); }
// Whether a language is spoken through a voice skill (English is Jibo's own voice).
function voiced(language) { return Object.prototype.hasOwnProperty.call(VOICES, language); }

// The voice skill for one language. options: {language: the conversation's setting, 'nl' or 'fr'
// (anything else gets Dutch's, which then only answers for 'nl'); service() -> the published
// service or nothing (for tests)}.
function create(options) {
    options = options || {};
    const language = voiced(options.language) ? options.language : 'nl';
    const spec = VOICES[language];
    const lookup = options.service || (() => global[spec.service]);

    // {api} when the voice skill is there and fits, else {reason}.
    function find() {
        let api = null;
        try { api = lookup(); } catch (_) {}
        if (!api || typeof api !== 'object') return {reason: 'missing'};
        if (api.apiVersion !== API_VERSION || typeof api.speak !== 'function' || typeof api.ready !== 'function') return {reason: 'api_version'};
        if (!Array.isArray(api.languages) || api.languages.indexOf(language) < 0) return {reason: 'no_' + spec.name};
        return {api: api};
    }
    function readyNow(api) {
        try { return api.ready() === true; } catch (_) { return false; }
    }
    // For the settings page: {found, ready, version, state, reason}.
    function status() {
        const found = find();
        if (!found.api) return {found: false, ready: false, version: null, state: null, reason: found.reason};
        let state = null;
        try { state = found.api.status(); } catch (_) {}
        return {found: true, ready: readyNow(found.api), version: typeof found.api.version === 'string' ? found.api.version.slice(0, 20) : null,
            state: state && typeof state.state === 'string' ? state.state.slice(0, 20) : null,
            reason: state && typeof state.reason === 'string' ? state.reason.slice(0, 40) : null};
    }
    // The language a conversation starts in: this voice's language only when asked for and the
    // voice is ready now. {language, missing: why it is not possible, or null}.
    function choose(wanted) {
        if (wanted !== language) return {language: 'en', missing: null};
        const found = find();
        if (!found.api) return {language: 'en', missing: found.reason};
        return readyNow(found.api) ? {language: language, missing: null} : {language: 'en', missing: 'not_ready'};
    }
    // Runs speakFn (Jibo's own speech call) with the speech sent to this voice. Rejects without
    // calling it when the voice is missing or not ready ('dutch_voice_missing',
    // 'french_voice_not_ready', ...); the caller decides what to say instead.
    function speak(speakFn, limitMs) {
        const found = find();
        if (!found.api) return Promise.reject(Error(spec.name + '_voice_' + found.reason));
        const api = found.api;
        return new Promise((resolve, reject) => {
            let settled = false;
            const finish = (error, value) => {
                if (settled) return;
                settled = true; clearTimeout(timer);
                if (error) reject(error); else resolve(value);
            };
            const timer = setTimeout(() => {
                try { api.cancel(); } catch (_) {}
                finish(Error(spec.name + '_voice_no_answer'));
            }, limitMs + OWN_LIMIT_EXTRA_MS);
            Promise.resolve().then(() => api.speak(speakFn, {limitMs: limitMs})).then(value => finish(null, value), error => finish(error || Error(spec.name + '_voice_failed')));
        });
    }
    // Ends this voice's line at once (Noggin closes).
    function cancel() {
        const found = find();
        if (found.api && typeof found.api.cancel === 'function') { try { found.api.cancel(); } catch (_) {} }
    }
    return {language: language, name: spec.name, label: spec.label, status: status, choose: choose, speak: speak, cancel: cancel};
}

// The voiced languages whose skill is missing or not ready now, such as ['fr'] with only Dutch Voice
// installed (D232). lookup(code) gives that language's published service (for tests; default: the global).
function missing(lookup) {
    return Object.keys(VOICES).filter(code => {
        try { return !create({language: code, service: lookup ? () => lookup(code) : undefined}).status().ready; } catch (_) { return true; }
    });
}

// A reply's language label at the start of its text (D171, D220): "[nl]", "[fr]" or "[en]". Returns
// {language, length} once known (length: characters to skip), {language: null, length} when
// the reply has no label, or null while the start is still too short to tell; a finished
// reply (`done`) is never too short.
// A leaked "[commentary]" in front of the reply is skipped too, label or not (D188).
const LABEL = /^\s*\[(nl|fr|en)\]\s*/i;
const LABELS = ['[nl]', '[fr]', '[en]'];
const CHANNEL = /^\s*\[commentary\]\s*/i;
const CHANNEL_TAG = '[commentary]';
function readLabel(text, done) {
    text = String(text);
    const channel = CHANNEL.exec(text);
    const skip = channel ? channel[0].length : 0;
    const rest = text.slice(skip);
    const match = LABEL.exec(rest);
    if (match) return {language: match[1].toLowerCase(), length: skip + match[0].length};
    const none = {language: null, length: skip};
    if (done) return none;
    const start = rest.replace(/^\s+/, '').toLowerCase();
    if (!start) return null;
    // "[c", "[commentary" may still become the leaked tag; "[n", "[nl", "[f" a label.
    const mayBecomeTag = !channel && start.length < CHANNEL_TAG.length && CHANNEL_TAG.indexOf(start) === 0;
    const mayBecomeLabel = start.length < 4 && LABELS.some(label => label.indexOf(start) === 0);
    return mayBecomeTag || mayBecomeLabel ? null : none;
}

module.exports = {VOICES, create, voiced, missing, readLabel, refused};
