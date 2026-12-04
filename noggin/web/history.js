// SPDX-License-Identifier: MIT
// Noggin's settings page, the History tab: the conversation logs (GET /api/logs), each shown as
// who said what, with the expressions and eye emoji Jibo really played under his lines. A clip
// counts when it started on Jibo; rejected, dropped or replaced-before-start ones never show (D216).
// Plain browser JavaScript, ES2015, no libraries; loaded after app.js and emoji-chars.js. The
// parse (rows) also loads under Node for the tests.
(function (root) {
    'use strict';
    const emoji = typeof module !== 'undefined' && module.exports ? require('./emoji-chars.js') : root.NogginEmoji;

    // When a clip played next to Jibo's words (D218): a reaction before them, a line's clip with
    // its line, a late first-line clip or a notice emoji shown once the eye was free during it.
    // Keyword emoji are During; dances and sounds take theirs from where they played; petting none.
    const TIMING = {reaction: 'Before', line: 'With', notice: 'With', trouble: 'With', late: 'During', emoji: 'During'};
    // Clips that go with one line's words; outside a turn they are matched to that line by name.
    const LINE_VIA = {line: true, notice: true, trouble: true, emoji: true};
    // Clips whose label is a mood: an emoji clip they played shows the emoji and the mood.
    const MOOD_VIA = {reaction: true, line: true, late: true};
    // A sound's place next to the words; a sound alone ('only') has none.
    const SOUND_TIMING = {before: 'Before', after: 'After'};
    // A readable name for a clip without a logged label: "Eye_Curious_01" -> "curious". "ei_"
    // names are sound clips, in logs from builds that have them.
    function clipWords(name) {
        return String(name || '').replace(/[-_]\d+$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ')
            .trim().toLowerCase().replace(/^(?:eye|ei) /, '');
    }
    // One chip for a played animation: {kind, char, text, timing, title}. kind: expression, emoji,
    // sound or petting; char: the emoji (emoji only, null when none fits). placement: a sound's.
    function animChip(e, placement) {
        const title = e.name + (e.via ? ' · ' + e.via : '');
        if (e.via === 'pet') return {kind: 'petting', char: null, text: 'petting', timing: null, title: title};
        if (e.via === 'sound') return {kind: 'sound', char: null, text: e.label || clipWords(e.name), timing: SOUND_TIMING[placement] || null, title: title};
        if (emoji.isEmoji(e.name)) {
            const found = emoji.forAnimation(e.name);
            const text = MOOD_VIA[e.via] && e.label ? e.label : found.word;
            return {kind: 'emoji', char: found.char, text: text, timing: TIMING[e.via] || null, title: title + ' · ' + found.word};
        }
        return {kind: 'expression', char: null, text: e.label || clipWords(e.name), timing: TIMING[e.via] || null, title: title};
    }

    // The parsed lines of a log's text, skipping any that are not JSON objects.
    function entries(text) {
        const out = [];
        String(text || '').split('\n').forEach(line => {
            if (!line.trim()) return;
            try { const e = JSON.parse(line); if (e && typeof e === 'object') out.push(e); } catch (_) {}
        });
        return out;
    }
    // What Jibo played, each {turn, index, order, chip} (D216, D218): a clip that started, a keyword
    // emoji in words that were then said (speech says one line at a time, so a new line, a time-out
    // or the end drops a pending one), a dance that did not run out of time. `index` is the `speak`
    // entry of the line it went with: a tool call's follow-up reply has the same turn number, and a
    // clip's own entry is written only when it ends. `said`: lines outside a turn that were said.
    function played(list) {
        const out = [], dances = [], speaks = {}, byClip = {}, said = {}, sounds = {};
        // pendingLine: a line outside a turn not said yet; lastOutside: the clip of the one before.
        let keyword = null, pendingLine = null, lastOutside = null, clock = 0, ended = false;
        list.forEach((e, index) => {
            const turn = e.turn === undefined ? null : e.turn, line = e.line === undefined ? null : e.line;
            if (typeof e.at === 'number') clock = e.at;
            if (e.kind === 'session_end') { ended = true; keyword = null; pendingLine = null; }
            if (e.kind === 'sound_request') sounds[turn] = e.placement;
            if (e.kind === 'speak') {
                keyword = null; pendingLine = null;
                speaks[turn] = speaks[turn + '/' + line] = index;
                if (turn === null && e.text && !e.dance) {
                    // An English fallback says the refused line before it, so it takes over its clip.
                    const clip = e.play || (e.fallback && lastOutside) || null;
                    if (clip) byClip[clip] = index;
                    lastOutside = clip; pendingLine = index;
                } else lastOutside = null;
            }
            if (e.kind === 'anim' && e.name && e.start !== null && e.start !== undefined) {
                // A clip's entry is written when it ends, maybe after the next line's: outside a turn
                // it finds its line by name; in a turn by turn and line (a reaction: the latest line).
                let at;
                if (turn === null) at = LINE_VIA[e.via] ? byClip[e.name] : undefined;
                else at = line === null ? speaks[turn] : speaks[turn + '/' + line];
                out.push({turn: turn, index: at === undefined ? index : at, order: e.start, chip: animChip(e, e.via === 'sound' ? sounds[turn] : null)});
            } else if (e.kind === 'speak' && e.dance && e.anim) {
                // Its timing comes from the reply it lands under (rows()).
                const item = {turn: turn, index: index, order: clock, chip: {kind: 'dance', char: null, text: e.dance + ' dance', timing: null, title: e.anim}};
                dances.push({name: e.anim, item: item}); out.push(item);
            } else if (e.kind === 'speak' && e.emoji && e.emoji_at && e.emoji_at !== 'missed' && e.play) {
                keyword = {turn: turn, line: line, index: index, order: e.at, name: e.play, word: e.emoji};
            } else if (e.kind === 'spoken') {
                if (turn === null && pendingLine !== null && !ended) said[pendingLine] = true;
                pendingLine = null;
                if (!keyword || ended || keyword.turn !== turn || keyword.line !== line) return;
                const found = emoji.forAnimation(keyword.name);
                out.push({turn: turn, index: keyword.index, order: keyword.order,
                    chip: {kind: 'emoji', char: found.char, text: keyword.word || found.word, timing: 'During', title: keyword.name + ' · at the word'}});
                keyword = null;
            } else if (e.kind === 'speak_timeout' || e.kind === 'dutch_refused' || e.kind === 'french_refused') {
                keyword = null; pendingLine = null;
                const d = e.dance ? dances.filter(x => x.name === e.dance && !x.gone).pop() : null;
                if (d) { d.gone = true; out.splice(out.indexOf(d.item), 1); }
            }
        });
        out.said = said;
        return out;
    }
    // The rows of the timeline, in log order: {t, who ('You', 'Jibo' or ''), text, chips}. Each
    // played item goes under the Jibo reply of its turn written after its line (else the turn's
    // last reply), or under the line outside a turn it went with; one without either gets a Jibo
    // row of its own where it was logged. A dance is Before the reply it lands under when that
    // reply came after it (a line's mood, or the dance tool's follow-up), else After.
    function rows(text) {
        const list = entries(text), out = [], spoken = {};
        list.forEach((e, index) => { if (e.kind === 'jibo' && e.text && e.turn !== undefined && e.turn !== null) (spoken[e.turn] = spoken[e.turn] || []).push(index); });
        const under = {}, ownRow = {}, items = played(list), said = items.said;
        items.forEach(item => {
            const replies = item.turn === null ? null : spoken[item.turn];
            let at = null;
            if (replies) {
                const next = replies.find(i => i >= item.index);
                at = next !== undefined ? next : replies[replies.length - 1];
            } else if (item.turn === null && said[item.index]) at = item.index;
            if (item.chip.kind === 'dance' && at !== null) item.chip.timing = at > item.index ? 'Before' : 'After';
            const into = at === null ? ownRow : under, k = at === null ? item.index : at;
            (into[k] = into[k] || []).push(item);
        });
        const chips = items => items.sort((a, b) => a.order - b.order).map(item => item.chip);
        list.forEach((e, index) => {
            const row = (who, words) => { out.push({t: e.t || null, who: who, text: words, chips: chips(under[index] || [])}); };
            if (e.kind === 'you' && e.text) row('You', e.text);
            else if (e.kind === 'jibo' && e.text) row('Jibo', e.text);
            else if (e.kind === 'speak' && said[index]) row('Jibo', e.text);
            else if (e.kind === 'tool_call') row('', '→ ' + String(e.name).replace(/_/g, ' '));
            else if (e.kind === 'comeback') row('', e.ok ? '← back' + (e.said ? ': "' + e.said + '"' : '') : '← did not come back (' + e.reason + ')');
            else if (e.kind === 'session_end') row('', 'Ended: ' + String(e.reason).replace(/_/g, ' '));
            else if (e.kind === 'log_next') row('', 'Goes on in the next log');
            else if (e.kind === 'log_full') row('', 'Not saved beyond this point');
            else if (e.kind === 'startup' && e.continued) row('', 'Goes on from the previous log');
            else if (e.kind === 'error' || e.kind === 'failed') row('', 'Problem: ' + (e.error || e.message || ''));
            if (ownRow[index]) out.push({t: e.t || null, who: 'Jibo', text: '', chips: chips(ownRow[index])});
        });
        return out;
    }

    if (typeof module !== 'undefined' && module.exports) { module.exports = {rows: rows, played: played, clipWords: clipWords}; return; }

    // ---- the tab ----
    const page = root.NogginPage;
    const el = page.el, icon = page.icon, request = page.request, settingsPanel = page.settingsPanel;
    // Line icons for what is not an emoji on Jibo's eye, so only real eye emoji look like emoji.
    const ICONS = {
        expression: '<circle cx="12" cy="12" r="8.5"/><path d="M9 10h.01M15 10h.01"/><path d="M8.8 14.2c1.6 1.8 4.8 1.8 6.4 0"/>',
        dance: '<path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
        sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
        petting: '<path d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11M11 10V5a1.5 1.5 0 0 1 3 0v6M14 10.5V6.5a1.5 1.5 0 0 1 3 0V14c0 3.6-2.4 6-5.8 6-2.4 0-3.9-1-5.2-3l-2.2-3.6a1.4 1.4 0 0 1 2.3-1.6L8 13.5"/>',
        picture: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m20 16-5-5-8 8"/>'
    };
    // When a log started, from the robot's list (`started`, ms), or its name.
    function when(item) {
        if (!Number.isFinite(item.started)) return item.name;
        const date = new Date(item.started);
        const day = date.toLocaleDateString(undefined, {weekday: 'short', day: 'numeric', month: 'short'});
        return day + ' ' + date.toLocaleTimeString(undefined, {hour: '2-digit', minute: '2-digit'});
    }
    // A chip: the emoji or a line icon, the label, and when it played next to the words.
    function chipNode(chip) {
        const mark = chip.kind === 'emoji' && chip.char ? el('span', {class: 'log-emoji', 'aria-hidden': 'true', text: chip.char})
            : el('span', {class: 'log-chip-icon', html: icon(ICONS[chip.kind] || ICONS.picture)});
        return el('span', {class: 'log-chip', title: chip.title}, [mark, el('span', {text: chip.text}),
            chip.timing ? el('span', {class: 'log-chip-timing', text: chip.timing}) : null]);
    }
    function timeline(text) {
        const lines = rows(text).map(r => {
            const at = r.t ? new Date(r.t).toLocaleTimeString(undefined, {hour: '2-digit', minute: '2-digit', second: '2-digit'}) : '';
            const cls = r.who === 'Jibo' ? 'is-jibo' : '';
            const chips = r.chips.length ? el('div', {class: 'log-chips', 'aria-label': 'What Jibo played'}, r.chips.map(chipNode)) : null;
            return el('div', {class: 'log-line'}, [el('span', {class: 'log-time', text: at}), el('span', {class: 'log-who ' + cls, text: r.who}),
                el('div', {class: 'log-said'}, [r.text ? el('span', {class: r.who ? '' : 'log-note', text: r.text}) : null, chips])]);
        });
        return lines.length ? lines : [el('div', {class: 'empty', text: 'Nothing was said.'})];
    }
    function historyPanel() {
        const list = el('div', {class: 'setting-block'}, [el('div', {class: 'empty', text: 'Loading…'})]);
        request('GET', '/api/logs').then(result => {
            const logs = (result.json && result.json.logs) || [];
            if (!logs.length) { list.replaceChildren(el('div', {class: 'empty', text: 'No conversations yet.'})); return; }
            list.replaceChildren();
            logs.forEach(item => {
                const view = el('div', {class: 'log-view', hidden: true});
                const button = el('button', {class: 'btn btn-flat', type: 'button', text: 'View', onclick: () => {
                    if (!view.hidden) { view.hidden = true; button.textContent = 'View'; return; }
                    button.textContent = 'Hide'; view.hidden = false;
                    view.replaceChildren(el('div', {class: 'empty', text: 'Loading…'}));
                    fetch('/api/logs/' + encodeURIComponent(item.name), {cache: 'no-store'}).then(r => r.text()).then(text => view.replaceChildren.apply(view, timeline(text)))
                        .catch(() => view.replaceChildren(el('div', {class: 'empty', text: 'Jibo did not answer.'})));
                }});
                list.appendChild(el('div', {}, [
                    el('div', {class: 'log-row'}, [
                        el('div', {}, [el('div', {class: 'log-title', text: when(item)}), el('div', {class: 'log-sub', text: Math.max(1, Math.round(item.bytes / 1024)) + ' KB'})]),
                        el('div', {class: 'log-actions'}, [button, el('a', {class: 'btn btn-flat',
                            href: '/api/logs/' + encodeURIComponent(item.name), download: item.name, text: 'Download'})])
                    ]),
                    view
                ]));
            });
        }).catch(() => list.replaceChildren(el('div', {class: 'empty', text: 'Jibo did not answer.'})));
        return settingsPanel('history').concat([el('h2', {class: 'section-header', text: 'Recent conversations'}), list]);
    }

    page.panels.history = historyPanel;
})(this);
