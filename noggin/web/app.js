// SPDX-License-Identifier: MIT
// Noggin's settings page: builds every tab from the schema the robot sends (GET /api/settings),
// and keeps unsaved changes until Save (POST /api/settings). The Memory, Usage and History tabs
// are in memory.js, usage.js and history.js, loaded after this file.
// Plain browser JavaScript, ES2015, no libraries.
(function () {
    'use strict';

    const TABS = [
        {id: 'brain', label: 'Brain',
            icon: '<path d="M11.2 4.6C9.6 3.6 7.4 4 6.6 5.6 4.8 5.6 3.6 7.4 4.2 9 2.9 10.2 3 12.4 4.4 13.4 3.8 15.4 5 17.6 7 17.8 7.6 19.6 9.6 20.4 11.2 19.4Z"/><path d="M12.8 4.6C14.4 3.6 16.6 4 17.4 5.6 19.2 5.6 20.4 7.4 19.8 9 21.1 10.2 21 12.4 19.6 13.4 20.2 15.4 19 17.6 17 17.8 16.4 19.6 14.4 20.4 12.8 19.4Z"/><path d="M8 9.5c1 .6 2 0 2.6.8M6.5 13.5c1.4-.6 2.4.6 3.6 0M16 9.5c-1 .6-2 0-2.6.8M17.5 13.5c-1.4-.6-2.4.6-3.6 0"/>'},
        {id: 'persona', label: 'Persona', icon: '<circle cx="12" cy="8.5" r="4"/><path d="M4.5 20c.6-3.8 3.8-5.8 7.5-5.8s6.9 2 7.5 5.8"/>'},
        {id: 'behaviour', label: 'Behaviour', icon: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'},
        {id: 'skills', label: 'Skills',
            icon: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>'},
        {id: 'memory', label: 'Memory', icon: '<path d="M6.5 4h10A1.5 1.5 0 0 1 18 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-10Z"/><path d="M6.5 4v16M10 8.5h5M10 12h5M10 15.5h3"/>'},
        {id: 'usage', label: 'Usage', icon: '<path d="M4 20h16"/><path d="M5.5 15.5 9.5 11l3.5 3 5.5-7"/><circle cx="18.5" cy="7" r="1.2"/>'},
        {id: 'history', label: 'History',
            icon: '<path d="M5 5h14a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 16h-8l-4.5 3.5V16H5a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 5 5Z"/><path d="M8 9.5h8M8 12.5h5"/>'}
    ];
    const PERSONA_PARTS = [
        {name: 'soul', title: 'Soul', help: 'Who Jibo is and how he speaks.'},
        {name: 'safety', title: 'Safety', help: 'The family-safe rules, for when a child is listening. Sent only while "Child-safety rules" is on, in Behaviour.'},
        {name: 'identity', title: 'Identity', help: 'Facts about Jibo that go with every conversation.'},
        {name: 'facts', title: 'More facts', help: 'Looked up only when someone asks about Jibo.'}
    ];
    const INTRO = {
        brain: 'Noggin talks to OpenAI with your own API key. The key stays on Jibo; this page never shows it again.',
        persona: 'Who Jibo is in a conversation. Noggin adds what is true about this setup (his voice, his skills, the time) after these texts.',
        behaviour: 'How Jibo greets you, moves and listens.',
        skills: 'What Jibo may do for you during a conversation.',
        memory: 'What Jibo remembers about your household, and short notes of the last two weeks of conversations. Several people talk to Jibo and he cannot tell who is who, so everything here is shared by everyone in the house.',
        usage: 'How often Jibo talks, counted from his conversation logs, and what his OpenAI use costs, read with a read-only admin key. Jibo asks OpenAI when you open this tab or press Refresh, and keeps the answer for 15 minutes.',
        history: 'What was said in recent conversations, with the expressions and eye emoji Jibo played. Never audio, never the key.'
    };

    let state = null;          // the last answer of GET /api/settings
    let pending = {};          // setting key -> new value (null: back to the default)
    let personaPending = {};   // soul|safety|identity|facts -> new text
    let newKey = '';
    let newAdminKey = '';
    let errors = {values: {}, persona: {}};
    let active = 'brain';
    try { active = localStorage.getItem('noggin-tab') || 'brain'; } catch (_) {}
    // A tab named in the address wins (the QR code on Jibo's screen opens #brain, D75).
    const wanted = String(location.hash || '').slice(1);
    if (TABS.some(tab => tab.id === wanted)) active = wanted;
    if (!TABS.some(t => t.id === active)) active = 'brain';

    const $ = id => document.getElementById(id);
    function el(tag, attrs, children) {
        const node = document.createElement(tag);
        Object.keys(attrs || {}).forEach(name => {
            const value = attrs[name];
            if (value === null || value === undefined || value === false) return;
            if (name === 'text') node.textContent = value;
            else if (name === 'html') node.innerHTML = value;
            else if (name === 'style') Object.keys(value).forEach(k => { node.style[k] = value[k]; }); // CSSOM: the CSP refuses style attributes
            else if (name.indexOf('on') === 0) node.addEventListener(name.slice(2), value);
            else node.setAttribute(name, value === true ? '' : value);
        });
        (children || []).forEach(child => { if (child) node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child); });
        return node;
    }
    function icon(paths) {
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
    }
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

    // ---- appearance: follows the system, like BEacon's default ----
    const dark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    function appearance() { document.documentElement.setAttribute('data-appearance', dark && dark.matches ? 'dark' : 'bright'); }
    appearance();
    if (dark && dark.addEventListener) dark.addEventListener('change', appearance);

    // ---- talking to Jibo ----
    function request(method, url, body) {
        const options = {method: method, headers: {Accept: 'application/json'}, cache: 'no-store'};
        if (body !== undefined) { options.headers['Content-Type'] = 'application/json'; options.body = JSON.stringify(body); }
        return fetch(url, options).then(response => response.json().catch(() => ({})).then(json => ({status: response.status, json: json})));
    }
    function live(ok, text) {
        $('live-dot').className = 'live-dot' + (ok ? '' : ' is-down');
        $('live-text').textContent = text;
    }
    let toastTimer = null;
    function toast(text, isError, ms) {
        const node = $('toast');
        node.textContent = text;
        node.className = 'toast' + (isError ? ' is-error' : '');
        node.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { node.hidden = true; }, ms || (isError ? 6000 : 3500));
    }

    function load() {
        return request('GET', '/api/settings').then(result => {
            if (result.status !== 200) throw Error('status ' + result.status);
            state = result.json;
            live(true, 'Connected · ' + state.version);
            errors = {values: Object.assign({}, state.problems || {}), persona: {}};
            render();
            loadModels(false);
        }).catch(() => {
            live(false, 'Jibo is not reachable');
            $('main').replaceChildren(el('div', {class: 'banner', text: 'Jibo did not answer. Check that he is on and on this network, then reload.'}));
        });
    }

    // ---- unsaved changes ----
    function changes() { return Object.keys(pending).length + Object.keys(personaPending).length + (newKey ? 1 : 0) + (newAdminKey ? 1 : 0); }
    function current(key) { return Object.prototype.hasOwnProperty.call(pending, key) ? pending[key] : state.values[key]; }
    function setValue(field, value) {
        const saved = state.values[field.key];
        if (value === null ? same(saved, field.default) : same(value, saved)) delete pending[field.key];
        else pending[field.key] = value;
        if (field.key === 'language') { refreshVoiceNotes(); refreshLineLists(); }
        updateSaveBar();
    }
    function updateSaveBar() {
        const count = changes();
        $('save-bar').hidden = count === 0;
        $('save-text').replaceChildren(count + ' unsaved change' + (count === 1 ? '' : 's'), el('span', {class: 'save-later', text: ' · applies to the next conversation'}));
        document.querySelectorAll('[data-key]').forEach(node => {
            const key = node.getAttribute('data-key');
            node.classList.toggle('is-changed', Object.prototype.hasOwnProperty.call(pending, key) || (key === 'apiKey' && !!newKey) || (key === 'adminKey' && !!newAdminKey));
        });
    }
    window.addEventListener('beforeunload', event => {
        if (state && changes()) { event.preventDefault(); event.returnValue = ''; }
    });

    function save() {
        const body = {values: Object.assign({}, pending), persona: Object.assign({}, personaPending)};
        if (newKey) body.values.apiKey = newKey;
        if (newAdminKey) body.values.adminKey = newAdminKey;
        const keysChanged = !!(newKey || newAdminKey || Object.prototype.hasOwnProperty.call(pending, 'adminKey'));
        // Another key or address can see other models.
        const modelsChanged = !!(newKey || Object.prototype.hasOwnProperty.call(pending, 'apiBase'));
        $('save').disabled = true;
        return request('POST', '/api/settings', body).then(result => {
            if (result.status === 200) {
                state = result.json; pending = {}; personaPending = {}; newKey = ''; newAdminKey = '';
                errors = {values: Object.assign({}, state.problems || {}), persona: {}};
                if (keysChanged) page.usage.keysChanged();
                if (modelsChanged) { modelInfo = null; loadModels(false); }
                render();
                toast('Saved. Changes apply to the next conversation.');
                return;
            }
            errors = (result.json && result.json.errors) || {values: {}, persona: {}};
            const count = Object.keys(errors.values || {}).length + Object.keys(errors.persona || {}).length;
            render();
            toast(count ? 'Not saved: ' + count + ' setting' + (count === 1 ? ' needs' : 's need') + ' a fix.' : 'Not saved: ' + ((result.json && result.json.error) || 'Jibo refused it.'), true);
        }).catch(() => {
            live(false, 'Jibo is not reachable');
            toast('Not saved: Jibo did not answer.', true);
        }).then(() => { $('save').disabled = false; });
    }
    function discard() {
        pending = {}; personaPending = {}; newKey = ''; newAdminKey = '';
        errors = {values: Object.assign({}, state.problems || {}), persona: {}};
        render();
    }

    // ---- model dropdowns (D179) ----
    // modelInfo: the last GET /api/models, {ok, available: {id: shutdown date or null}, others: {role: [id]}}
    // or {ok: false}; null until asked. Without it the dropdowns still list the tested models.
    let modelInfo = null;
    const MODEL_WARN_DAYS = 90;
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    function loadModels(fresh) {
        return request('GET', '/api/models' + (fresh ? '?refresh=1' : '')).then(result => {
            modelInfo = result.status === 200 && result.json && result.json.ok ? result.json : {ok: false};
        }).catch(() => { modelInfo = {ok: false}; }).then(redrawModelRows);
    }
    // The dropdowns again with the new list; nothing else on the page is rebuilt, so what
    // someone is typing keeps its place.
    function redrawModelRows() {
        if (!state) return;
        modelFields().forEach(field => {
            const row = document.querySelector('[data-key="' + field.key + '"] .field-control');
            if (row) row.replaceChildren(modelControl(field, current(field.key)));
        });
        updateModelNotes();
    }
    function niceDate(iso) {
        const p = iso.split('-');
        return Number(p[2]) + ' ' + MONTHS[Number(p[1]) - 1] + ' ' + p[0];
    }
    function daysUntil(iso) {
        const p = iso.split('-').map(Number);
        return Math.ceil((Date.UTC(p[0], p[1] - 1, p[2]) - Date.now()) / 86400000);
    }
    // What OpenAI says about one model: {text, level} (level: ok, warn, bad or plain), or null when unknown.
    function modelStatus(id) {
        if (!modelInfo || !modelInfo.ok) return null;
        if (!Object.prototype.hasOwnProperty.call(modelInfo.available, id)) return {text: 'Your key cannot use this model', level: 'bad'};
        const shutdown = modelInfo.available[id];
        if (!shutdown) return {text: 'Available, no shutdown announced', level: 'ok'};
        const days = daysUntil(shutdown);
        if (days < 0) return {text: 'Shut down on ' + niceDate(shutdown), level: 'bad'};
        return {text: 'Shuts down on ' + niceDate(shutdown) + ' (in ' + days + ' day' + (days === 1 ? '' : 's') + ')', level: days <= MODEL_WARN_DAYS ? 'bad' : 'plain'};
    }
    function modelFields() { return state.schema.filter(f => f.type === 'model'); }
    function isVerified(field, id) { return field.verified.some(m => m.id === id); }
    const CHIP_CLASS = {ok: ' is-ok', bad: ' is-bad'};
    // What is wrong with the models chosen now, one line each.
    function modelProblems() {
        const lines = [];
        modelFields().forEach(field => {
            const id = current(field.key), status = modelStatus(id);
            if (status && status.level === 'bad') lines.push(field.label + ' ' + id + ': ' + status.text.charAt(0).toLowerCase() + status.text.slice(1) + '.');
        });
        return lines;
    }
    // Status chips next to each dropdown and the banner on top of the Brain tab, redrawn after
    // a change or an answer from OpenAI.
    function updateModelNotes() {
        if (!state) return;
        modelFields().forEach(field => {
            const id = current(field.key), status = modelStatus(id), where = document.getElementById('model-status-' + field.key);
            if (!where) return;
            const chips = [];
            if (status) chips.push(el('span', {class: 'chip' + (CHIP_CLASS[status.level] || ''), text: status.text}));
            if (!isVerified(field, id)) chips.push(el('span', {class: 'chip', text: 'Not tested with Noggin'}));
            where.replaceChildren.apply(where, chips);
        });
        const banner = document.getElementById('model-banner'), problems = modelProblems();
        if (!banner) return;
        banner.hidden = problems.length === 0;
        const lines = problems.map(p => el('div', {class: 'banner-line', text: p}));
        banner.replaceChildren.apply(banner, problems.length ? [el('div', {text: 'Check your models. Pick another below.'})].concat(lines) : []);
    }
    // A dropdown: the tested models first (one recommended), then the others OpenAI lists for this
    // key that look right for the job, and the saved name when it is in neither list.
    function modelControl(field, value) {
        const verified = field.verified, unverified = ((modelInfo && modelInfo.ok && modelInfo.others[field.role]) || []).filter(id => !isVerified(field, id));
        const label = m => m.id + (m.recommended ? ' (recommended)' : '') + (m.note ? ', ' + m.note : '');
        const groups = [el('optgroup', {label: 'Tested with Noggin'}, verified.map(m => el('option', {value: m.id, text: label(m), selected: m.id === value})))];
        // The saved name and the one chosen now stay in the list even when OpenAI does not list them.
        const rest = unverified.slice();
        [state.values[field.key], value].forEach(id => { if (id && !isVerified(field, id) && rest.indexOf(id) < 0) rest.unshift(id); });
        if (rest.length) groups.push(el('optgroup', {label: 'Not tested'}, rest.map(id => el('option', {value: id,
            text: id + (id === state.values[field.key] && unverified.indexOf(id) < 0 ? ' (saved)' : ''), selected: id === value}))));
        const select = el('select', {'aria-label': field.label, onchange: () => { setValue(field, select.value); updateModelNotes(); }}, groups);
        return el('div', {class: 'model-pick'}, [select, el('div', {class: 'model-status', id: 'model-status-' + field.key})]);
    }

    // ---- controls per field type ----
    function control(field) {
        const value = current(field.key);
        switch (field.type) {
        case 'model':
            return modelControl(field, value);
        case 'bool': {
            const input = el('input', {type: 'checkbox', checked: !!value, 'aria-label': field.label, onchange: () => setValue(field, input.checked)});
            return el('label', {class: 'switch'}, [input, el('span')]);
        }
        case 'enum': {
            const select = el('select', {'aria-label': field.label, onchange: () => {
                const option = field.options[select.selectedIndex];
                setValue(field, option.value);
            }}, field.options.map(o => el('option', {text: o.label || o.value, selected: same(o.value, value)})));
            return select;
        }
        case 'number': {
            const input = el('input', {type: 'number', inputmode: 'decimal', min: field.min, max: field.max, step: field.step || 'any', value: value, 'aria-label': field.label,
                oninput: () => setValue(field, input.value === '' ? '' : Number(input.value))});
            return el('div', {class: 'inline-control'}, [input, field.unit ? el('span', {class: 'unit', text: field.unit}) : null]);
        }
        case 'set': {
            return el('div', {class: 'choices'}, field.options.map(o => {
                const on = (value || []).indexOf(o.value) >= 0;
                const box = el('input', {type: 'checkbox', checked: on, onchange: () => {
                    const list = field.options.filter(x => (x.value === o.value) ? box.checked : (current(field.key) || []).indexOf(x.value) >= 0).map(x => x.value);
                    setValue(field, list);
                    label.classList.toggle('is-selected', box.checked);
                }});
                const label = el('label', {class: 'choice' + (on ? ' is-selected' : '')},
                    [box, o.label || o.value.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())]);
                return label;
            }));
        }
        case 'map':
            return mapControl(field);
        case 'lines':
            return linesControl(field);
        default: {
            const input = el('input', {type: field.type === 'url' ? 'url' : 'text', value: value === null ? '' : value, maxlength: field.max || 200,
                autocomplete: 'off', spellcheck: 'false', 'aria-label': field.label, oninput: () => setValue(field, input.value)});
            return el('div', {class: 'grow'}, [input]);
        }
        }
    }
    // Extra apps: name -> package rows, at most field.max (D32), and the installed custom skills
    // a scan found, each added with one click (D31, D36).
    const APP_NAME = /^[A-Za-z][A-Za-z0-9 ]{0,31}$/;
    let found = null;          // the last scan: {busy}, {items, builtIn} or {error}; kept until reload
    let redrawApps = null;     // the Extra apps editor on screen, redrawn when a scan ends
    function scan() {
        found = {busy: true, items: found && found.items, builtIn: found && found.builtIn};
        if (redrawApps) redrawApps();
        request('GET', '/api/skills/found').then(result => {
            const ok = result.status === 200 && result.json && result.json.ok;
            found = ok ? {items: result.json.found, builtIn: result.json.builtIn || []}
                : {error: (result.json && result.json.error) || 'BEacon did not answer.'};
        }).catch(() => { found = {error: 'Jibo did not answer.'}; })
          .then(() => { if (redrawApps) redrawApps(); });
    }
    function mapControl(field) {
        const rows = el('div', {class: 'map-rows'});
        const max = field.max || 8, noteMax = field.noteMax || 120;
        const value = current(field.key) || {};
        // [name, package, what it does]; a value may also be a package alone.
        let entries = Object.keys(value).map(name => typeof value[name] === 'string' ? [name, value[name], ''] : [name, value[name].pkg, value[name].about || '']);
        const full = () => entries.length >= max;
        function commit() {
            const out = {};
            entries.forEach(entry => { if (entry[0] || entry[1] || entry[2]) out[entry[0]] = {pkg: entry[1], about: entry[2]}; });
            setValue(field, out);
        }
        // "What it does": typed, from the README, or written by AI from the README on request (D39, D41).
        // onText(text, source) keeps it; source: 'readme', 'ai' or '' (typed).
        function aboutBlock(text, source, label, pkgOf, onText) {
            const sources = {readme: 'From the skill\'s README.', ai: 'Written by AI from the README. Check it before you save.'};
            const note = el('div', {class: 'field-help about-source', text: sources[source] || ''});
            // A few lines, so a whole 120-character line shows; Enter would only add a space.
            const input = el('textarea', {class: 'about', rows: 3, maxlength: noteMax, spellcheck: 'true', 'aria-label': label,
                placeholder: 'What it does, for example: plays YouTube videos on Jibo\'s screen', oninput: () => { note.textContent = ''; onText(input.value, ''); },
                onkeydown: event => { if (event.key === 'Enter') event.preventDefault(); }});
            input.value = text;
            const button = state.key.set ? el('button', {class: 'btn btn-flat', type: 'button', text: 'Describe with AI',
                title: 'Sends this skill\'s README to OpenAI with your key', onclick: () => {
                button.disabled = true; button.textContent = 'Describing…';
                request('POST', '/api/apps/describe', {pkg: pkgOf()}).then(r => {
                    if (r.status === 200 && r.json && r.json.ok) {
                        input.value = r.json.about; onText(r.json.about, 'ai');
                        note.className = 'field-help about-source'; note.textContent = sources.ai;
                    } else {
                        note.className = 'field-error about-source'; note.textContent = 'Not described: ' + ((r.json && r.json.error) || 'Jibo refused it') + '.';
                    }
                }).catch(() => { note.className = 'field-error about-source'; note.textContent = 'Not described: Jibo did not answer.'; })
                  .then(() => { button.disabled = false; button.textContent = 'Describe with AI'; });
            }}) : null;
            return el('div', {class: 'about-block'}, [input, el('div', {class: 'about-row'}, [note, button])]);
        }
        function foundRows() {
            const out = [el('div', {class: 'found-head'}, [
                el('div', {}, [el('div', {class: 'found-title', text: 'Found on this Jibo'}),
                    el('div', {class: 'field-help', text: 'Custom skills installed through BEacon. Add the ones Jibo may open.'})]),
                el('button', {class: 'btn', type: 'button', disabled: !!(found && found.busy),
                    text: found && found.busy ? 'Scanning…' : found ? 'Scan again' : 'Scan', onclick: scan})])];
            if (!found || found.busy && !found.items) return out;
            if (found.error) return out.concat([el('div', {class: 'field-error', text: found.error})]);
            const chosen = entries.map(entry => entry[1]);
            const items = found.items.filter(item => chosen.indexOf(item.pkg) < 0);
            if (!items.length) return out.concat([el('div', {class: 'field-help found-none',
                text: found.items.length ? 'Every skill found is in the list.' : 'No other custom skills are installed.'})]);
            items.forEach(item => {
                const note = el('div', {class: 'field-error', hidden: true});
                const name = el('input', {type: 'text', value: item.name, placeholder: 'Name', maxlength: 32, 'aria-label': 'Name for ' + item.pkg,
                    oninput: () => { item.name = name.value; }});
                const add = el('button', {class: 'btn btn-flat', type: 'button', text: 'Add', disabled: full(), onclick: () => {
                    const spoken = name.value.trim().replace(/\s+/g, ' ');
                    const taken = entries.map(entry => entry[0].toLowerCase()).concat(found.builtIn || []);
                    const problem = !APP_NAME.test(spoken) ? 'A name: letters, digits and spaces, starting with a letter.'
                        : taken.indexOf(spoken.toLowerCase()) >= 0 ? '"' + spoken + '" is already used. Choose another name.' : '';
                    if (problem) { note.textContent = problem; note.hidden = false; return; }
                    // The README's line comes along, to edit or describe with AI in the list (D39, D41).
                    entries.push([spoken, item.pkg, item.about || '', item.about ? 'readme' : '']); commit(); draw();
                }});
                out.push(el('div', {class: 'found-item'}, [
                    el('div', {class: 'map-row'}, [name, el('span', {class: 'found-pkg', text: item.pkg, title: item.label || null}), add]), note]));
            });
            return out;
        }
        function draw() {
            rows.replaceChildren();
            entries.forEach((entry, i) => {
                const name = el('input', {type: 'text', value: entry[0], placeholder: 'Name', 'aria-label': 'App name', oninput: () => { entry[0] = name.value; commit(); }});
                const pkg = el('input', {type: 'text', value: entry[1], placeholder: '@be/package', 'aria-label': 'Package', oninput: () => { entry[1] = pkg.value; commit(); }});
                const described = (text, source) => { entry[2] = text; entry[3] = source; commit(); };
                const about = aboutBlock(entry[2], entry[3], 'What ' + (entry[0] || 'this app') + ' does', () => entry[1], described);
                rows.appendChild(el('div', {class: 'app-entry'}, [el('div', {class: 'map-row'}, [name, pkg,
                    el('button', {class: 'btn btn-flat-danger', type: 'button', text: 'Remove', onclick: () => { entries.splice(i, 1); commit(); draw(); }})]), about]));
            });
            rows.appendChild(el('div', {}, [el('button', {class: 'btn btn-flat', type: 'button', text: 'Add app', disabled: full(),
                onclick: () => { entries.push(['', '', '']); draw(); }})]));
            if (full()) rows.appendChild(el('div', {class: 'field-help cap-note', text: 'Jibo can open at most ' + max + ' extra apps. Remove one to add another.'}));
            if (entries.length && state.key.set) rows.appendChild(el('div', {class: 'field-help', text: 'Describe with AI sends the app\'s README to OpenAI with your key.'}));
            rows.appendChild(el('div', {class: 'found'}, foundRows()));
        }
        redrawApps = () => { if (rows.isConnected) draw(); };
        draw();
        return rows;
    }

    // Greetings and comeback lines: the rows of the language picked above, which follow the Language
    // dropdown before it is saved; each language keeps its own (D225).
    const LANGUAGE_NAMES = {en: 'English', nl: 'Dutch', fr: 'French'};
    function linesControl(field) {
        const box = el('div', {class: 'map-rows'});
        const language = current('language') || 'en';
        const all = current(field.key) || {};
        const list = (all[language] || field.default[language] || []).slice();
        let reset = null;
        function commit() {
            const next = Object.assign({}, all);
            next[language] = list.slice();
            setValue(field, next);
            if (reset) reset.hidden = same(list, field.default[language]);
        }
        // A new empty row, ready to type in.
        function addLine() {
            list.push('');
            draw();
            const inputs = box.querySelectorAll('input');
            inputs[inputs.length - 1].focus();
        }
        function draw() {
            box.replaceChildren(el('div', {class: 'field-help', text: LANGUAGE_NAMES[language] + ' lines'}));
            list.forEach((line, i) => {
                const input = el('input', {type: 'text', value: line, maxlength: field.lineMax || 200, autocomplete: 'off', spellcheck: 'true',
                    'aria-label': field.label + ' ' + (i + 1), oninput: () => { list[i] = input.value; commit(); }});
                box.appendChild(el('div', {class: 'map-row'}, [input,
                    el('button', {class: 'btn btn-flat-danger', type: 'button', text: 'Remove', onclick: () => { list.splice(i, 1); commit(); draw(); }})]));
            });
            if (!list.length) box.appendChild(el('div', {class: 'field-help', text: field.none}));
            reset = el('button', {class: 'btn btn-flat', type: 'button', text: 'Reset to default', hidden: same(list, field.default[language]),
                onclick: () => { list.splice(0, list.length, ...field.default[language]); commit(); draw(); }});
            box.appendChild(el('div', {class: 'map-row'}, [
                el('button', {class: 'btn btn-flat', type: 'button', text: 'Add line', disabled: list.length >= field.max, onclick: addLine}),
                reset]));
            if (list.length >= field.max) box.appendChild(el('div', {class: 'field-help cap-note', text: 'At most ' + field.max + ' lines per language.'}));
        }
        draw();
        return box;
    }
    function refreshLineLists() {
        state.schema.filter(field => field.type === 'lines').forEach(field => {
            const row = document.querySelector('[data-key="' + field.key + '"] .field-control');
            if (row) row.replaceChildren(linesControl(field));
        });
    }

    function fieldRow(field) {
        const error = (errors.values || {})[field.key];
        const wide = field.type === 'map' || field.type === 'set';
        return el('div', {class: 'field' + (field.type === 'map' ? ' is-tall' : '') + (error ? ' is-invalid' : ''), 'data-key': field.key}, [
            el('div', {class: 'field-text'}, [
                el('div', {class: 'field-label', text: field.label}),
                field.help ? el('div', {class: 'field-help', text: field.help}) : null,
                field.key === 'language' ? el('div', {id: 'voice-notes'}, voiceNotes()) : null,
                error ? el('div', {class: 'field-error', text: error}) : null
            ]),
            el('div', {class: 'field-control' + (wide && field.type === 'map' ? ' is-wide' : '')}, [control(field)])
        ]);
    }
    // The API key: its saved hint, a field for a new one and a check against OpenAI.
    function keyRow(field) {
        const error = (errors.values || {}).apiKey;
        const result = el('span');
        const input = el('input', {type: 'password', value: newKey, placeholder: state.key.set ? 'Paste a new key to replace it' : 'Paste your OpenAI API key',
            autocomplete: 'off', 'aria-label': 'New API key', oninput: () => { newKey = input.value.trim(); updateSaveBar(); }});
        const test = el('button', {class: 'btn', type: 'button', text: 'Test key', onclick: () => {
            test.disabled = true;
            result.replaceChildren(el('span', {class: 'chip', text: 'Asking OpenAI…'}));
            request('POST', '/api/test-key', {key: newKey}).then(r => {
                const ok = r.json && r.json.ok;
                const text = ok ? 'Works · ' + (r.json.ms / 1000).toFixed(1) + ' s' : (r.json && r.json.error) || 'Did not work';
                result.replaceChildren(el('span', {class: 'chip ' + (ok ? 'is-ok' : 'is-bad'), text: text}));
                if (ok && !newKey) loadModels(true);
            }).catch(() => result.replaceChildren(el('span', {class: 'chip is-bad', text: 'Jibo did not answer'})))
              .then(() => { test.disabled = false; });
        }});
        return el('div', {class: 'field' + (error ? ' is-invalid' : ''), 'data-key': 'apiKey'}, [
            el('div', {class: 'field-text'}, [
                el('div', {class: 'field-label', text: field.label}),
                el('div', {class: 'field-help'}, state.key.set ? ['Saved: ', el('span', {class: 'key-state',
                    text: state.key.hint})] : ['No key saved yet. Noggin cannot talk without one.']),
                error ? el('div', {class: 'field-error', text: error}) : null,
                result
            ]),
            el('div', {class: 'field-control'}, [input, test])
        ]);
    }

    // ---- tabs ----
    function groupsOf(fields) {
        const groups = [];
        fields.forEach(field => {
            let group = groups.filter(g => g.name === field.group)[0];
            if (!group) { group = {name: field.group, fields: []}; groups.push(group); }
            group.fields.push(field);
        });
        return groups;
    }
    function settingsPanel(tab) {
        // The admin key has its own row (adminKeyRow).
        const fields = state.schema.filter(f => f.tab === tab && f.key !== 'adminKey');
        const out = [];
        groupsOf(fields.filter(f => !f.advanced)).forEach(group => {
            out.push(el('h2', {class: 'section-header', text: group.name}));
            out.push(el('div', {class: 'setting-block'}, group.fields.map(f => f.key === 'apiKey' ? keyRow(f) : fieldRow(f))));
        });
        const advanced = groupsOf(fields.filter(f => f.advanced));
        if (advanced.length) {
            const anyError = advanced.some(g => g.fields.some(f => (errors.values || {})[f.key]));
            out.push(el('details', {class: 'advanced', open: anyError}, [el('summary', {text: 'Advanced'})].concat(advanced.map(group =>
                el('div', {}, [el('h3', {class: 'section-header', text: group.name}), el('div', {class: 'setting-block'}, group.fields.map(fieldRow))])))));
        }
        return out;
    }

    function personaText(name) { return Object.prototype.hasOwnProperty.call(personaPending, name) ? personaPending[name] : state.persona[name]; }
    function personaPanel() {
        const meterBar = el('div');
        const meter = el('div', {class: 'meter'}, [meterBar]);
        const budgetText = el('span');
        function budget() {
            // The robot measured the saved texts; the difference is what the edits add or remove.
            let delta = ['soul', 'identity'].reduce((sum, name) => sum + personaText(name).length - state.persona[name].length, 0);
            // The Safety text counts only while the switch is on: what the page measured at its last save, against what is set now.
            // As the server counts it: the trimmed text and the blank line before it.
            const block = text => text.trim() ? text.trim().length + 2 : 0;
            delta += (current('childSafety') !== false ? block(personaText('safety')) : 0) - (state.values.childSafety !== false ? block(state.persona.safety) : 0);
            const chars = state.budget.chars + delta, limit = state.budget.recommended;
            budgetText.textContent = chars.toLocaleString() + ' / ' + limit.toLocaleString();
            meterBar.style.width = Math.min(100, chars / limit * 100) + '%';
            meter.classList.toggle('is-over', chars > limit);
        }
        const out = [
            el('h2', {class: 'section-header', text: 'Persona'}),
            el('p', {class: 'hint', text: INTRO.persona}),
            el('div', {class: 'setting-block'}, [
                el('div', {class: 'budget budget-top'}, [el('span', {text: 'Instructions sent at the start'}), budgetText]),
                meter,
                el('div', {class: 'field-help help-bottom', text: 'Longer instructions make each conversation start slower and cost more.'})
            ])
        ];
        PERSONA_PARTS.forEach(part => {
            const max = state.persona.max[part.name];
            const error = (errors.persona || {})[part.name];
            const count = el('span');
            const edited = el('span', {class: 'chip', text: 'Edited'});
            const reset = el('button', {class: 'btn btn-flat-danger', type: 'button', text: 'Reset to default'});
            const area = el('textarea', {spellcheck: 'false', 'aria-label': part.title, maxlength: max});
            area.value = personaText(part.name);
            function refresh() {
                const text = area.value, packaged = state.persona.packaged[part.name];
                count.textContent = text.length.toLocaleString() + ' / ' + max.toLocaleString() + ' characters';
                edited.style.visibility = text !== packaged ? 'visible' : 'hidden';
                reset.disabled = text === packaged;
                budget();
            }
            area.addEventListener('input', () => {
                if (area.value === state.persona[part.name]) delete personaPending[part.name];
                else personaPending[part.name] = area.value;
                refresh(); updateSaveBar();
            });
            reset.addEventListener('click', () => { area.value = state.persona.packaged[part.name]; area.dispatchEvent(new Event('input')); });
            out.push(el('div', {class: 'setting-block' + (error ? ' is-invalid' : '')}, [
                el('div', {class: 'persona-head'}, [el('h3', {text: part.title}), edited]),
                el('div', {class: 'field-help persona-help', text: part.help}),
                area,
                error ? el('div', {class: 'field-error', text: error}) : null,
                el('div', {class: 'persona-foot'}, [count, reset])
            ]));
            refresh();
        });
        budget();
        return out;
    }

    // Whether Dutch or French can be spoken: the robot looked for each voice skill when the page
    // loaded. A note for the language chosen, and for each voice skill that is installed (D220).
    const VOICE_SKILLS = [{language: 'nl', name: 'Dutch', skill: 'Dutch Voice'}, {language: 'fr', name: 'French', skill: 'French Voice'}];
    function voiceStatus(skill) { return (state.voices || {})[skill.language] || {}; }
    function voiceNotes() {
        const chosen = current('language');
        return VOICE_SKILLS.filter(skill => skill.language === chosen || voiceStatus(skill).found).map(voiceNote);
    }
    function voiceNote(skill) {
        const v = voiceStatus(skill);
        if (v.found && v.ready) return el('div', {class: 'field-help'}, [el('span', {class: 'chip is-ok', text: skill.skill + ' ' + (v.version || '') + ' ready'})]);
        if (v.found) return el('div', {class: 'field-help',
            text: skill.skill + ' is installed but not ready' + (v.state === 'starting' ? ' yet: it is starting.' : ' (' + (v.reason || v.state || 'unknown') + '). Until it is, Jibo speaks English.')});
        return el('div', {class: 'field-help', text: v.reason === 'missing'
            ? skill.skill + ' is not installed. Without it Jibo speaks English, and says why when ' + skill.name + ' is chosen.'
            : 'This ' + skill.skill + ' does not fit this Noggin: update both. Until then Jibo speaks English.'});
    }
    // The notes follow the language picked on the page before it is saved.
    function refreshVoiceNotes() {
        const box = $('voice-notes');
        if (box) box.replaceChildren.apply(box, voiceNotes());
    }
    // ---- page ----
    // What the other tabs' scripts use (memory.js, usage.js, history.js). Each adds its panel to `panels`;
    // usage.js also sets `usage` {keysChanged(), opened(), drawCharts()}.
    const page = window.NogginPage = {
        panels: {},
        // Does nothing until usage.js replaces it, so a missing Usage script costs only that tab.
        usage: {keysChanged() {}, opened() {}, drawCharts() {}},
        el: el, icon: icon, request: request, toast: toast, render: render, settingsPanel: settingsPanel, updateSaveBar: updateSaveBar,
        state: () => state, pending: () => pending, errors: () => errors,
        newAdminKey: () => newAdminKey, setNewAdminKey: value => { newAdminKey = value; }
    };
    function panelFor(tab) {
        if (tab === 'persona') return personaPanel();
        if (page.panels[tab]) return page.panels[tab]();
        return settingsPanel(tab);
    }
    function render() {
        const main = $('main');
        const scroll = window.scrollY;
        const panel = panelFor(active);
        const intro = active === 'persona' ? [] : [el('p', {class: 'hint', text: INTRO[active]})];
        const notices = state.broken ? [el('div', {class: 'banner', text: 'Jibo\'s settings file could not be read (' + state.broken + '). Saving writes a new one.'})] : [];
        if (active === 'brain') notices.push(el('div', {class: 'banner is-warning', id: 'model-banner', hidden: true}));
        main.replaceChildren(el('section', {class: 'panel is-active'}, notices.concat(intro, panel)));
        $('nav').replaceChildren.apply($('nav'), TABS.map(tab => el('button', {class: 'tab' + (tab.id === active ? ' is-active' : ''), type: 'button',
            'aria-current': tab.id === active ? 'page' : null, onclick: () => {
                active = tab.id;
                if (active === 'usage') page.usage.opened();
                try { localStorage.setItem('noggin-tab', active); } catch (_) {}
                render(); window.scrollTo(0, 0);
            }, html: icon(tab.icon) + '<span>' + tab.label + '</span>'})));
        updateSaveBar();
        updateModelNotes();
        page.usage.drawCharts();
        window.scrollTo(0, scroll);
    }

    $('save').addEventListener('click', save);
    $('discard').addEventListener('click', discard);
    // Once memory.js and usage.js have added their panels.
    document.addEventListener('DOMContentLoaded', load);
})();
