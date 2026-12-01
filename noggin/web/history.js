// SPDX-License-Identifier: MIT
// Noggin's settings page, the History tab: the conversation logs (GET /api/logs), each shown as
// who said what, with the expressions and eye emoji Jibo really played under his lines. A clip
// counts when it started on Jibo; rejected, dropped or replaced-before-start ones never show (D216).
// Plain browser JavaScript, ES2015, no libraries; loaded after app.js and emoji-chars.js. The
// parse (rows) also loads under Node for the tests.
(function (root) {
    'use strict';
    const emoji = typeof module !== 'undefined' && module.exports ? require('./emoji-chars.js') : root.NogginEmoji;

    // How a clip came to play, said briefly next to its label. 'sound' (and the "ei_" names below)
    // read logs from builds with sound clips.
    const HINTS = {reaction: 'reacting', late: 'late', sound: 'sound'};
    // A readable name for a clip without a logged label: "Eye_Curious_01" -> "curious".
    function clipWords(name) {
        return String(name || '').replace(/[-_]\d+$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ')
            .trim().toLowerCase().replace(/^(?:eye|ei) /, '');
    }
    // One chip for a played animation: an eye emoji, or an expression with its label.
    function animChip(name, label, via) {
        const title = name + (via ? ' · ' + via : '');
        if (emoji.isEmoji(name)) {
            const found = emoji.forAnimation(name);
            return {kind: 'emoji', char: found.char, word: found.word, title: title + (label ? ' · ' + label : '')};
        }
        return {kind: 'expression', label: label || clipWords(name), hint: HINTS[via] || null, title: title};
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
    // What Jibo played, each {turn, index, order, chip}. `index` is where in the log the line it
    // went with was spoken (its `speak` entry): a turn with a tool call has two replies with the
    // same turn number, and a clip's own entry is written only when it ends. Played is:
    // - a clip that started (`anim` with a start time);
    // - a keyword emoji placed in the words of a line that was then said (speech starts it there);
    //   speech says one line at a time, so a new line, a time-out or the end drops a pending one;
    // - a dance that did not run out of time.
    function played(list) {
        const out = [], dances = [], speaks = {};
        let keyword = null, clock = 0, ended = false;
        list.forEach((e, index) => {
            const turn = e.turn === undefined ? null : e.turn, line = e.line === undefined ? null : e.line;
            if (typeof e.at === 'number') clock = e.at;
            if (e.kind === 'session_end') { ended = true; keyword = null; }
            if (e.kind === 'speak') {
                keyword = null;
                speaks[turn] = speaks[turn + '/' + line] = index;
            }
            if (e.kind === 'anim' && e.name && e.start !== null && e.start !== undefined) {
                // A reaction (no line) goes with the turn's latest line; a line's clip with that line.
                const at = line === null ? speaks[turn] : speaks[turn + '/' + line];
                out.push({turn: turn, index: turn === null || at === undefined ? index : at, order: e.start, chip: animChip(e.name, e.label, e.via)});
            } else if (e.kind === 'speak' && e.dance && e.anim) {
                const item = {turn: turn, index: index, order: clock, chip: {kind: 'expression', label: 'dance', hint: e.dance, title: e.anim}};
                dances.push({name: e.anim, item: item}); out.push(item);
            } else if (e.kind === 'speak' && e.emoji && e.emoji_at && e.emoji_at !== 'missed' && e.play) {
                keyword = {turn: turn, line: line, index: index, order: e.at, name: e.play, word: e.emoji};
            } else if (e.kind === 'spoken' && keyword && !ended && keyword.turn === turn && keyword.line === line) {
                const found = emoji.forAnimation(keyword.name);
                out.push({turn: turn, index: keyword.index, order: keyword.order,
                    chip: {kind: 'emoji', char: found.char, word: keyword.word || found.word, title: keyword.name + ' · with the word'}});
                keyword = null;
            } else if (e.kind === 'speak_timeout' || e.kind === 'dutch_refused') {
                keyword = null;
                const d = e.dance ? dances.filter(x => x.name === e.dance && !x.gone).pop() : null;
                if (d) { d.gone = true; out.splice(out.indexOf(d.item), 1); }
            }
        });
        return out;
    }
    // The rows of the timeline, in log order: {t, who ('You', 'Jibo' or ''), text, chips}. Each
    // played item goes under the Jibo reply of its turn written after its line (else the turn's
    // last reply); one without such a reply gets a row of its own where it was logged.
    function rows(text) {
        const list = entries(text), out = [], spoken = {};
        list.forEach((e, index) => { if (e.kind === 'jibo' && e.text && e.turn !== undefined && e.turn !== null) (spoken[e.turn] = spoken[e.turn] || []).push(index); });
        const under = {}, alone = {};
        played(list).forEach(item => {
            const replies = item.turn === null ? null : spoken[item.turn];
            let at = null;
            if (replies) {
                const next = replies.find(i => i >= item.index);
                at = next !== undefined ? next : replies[replies.length - 1];
            }
            const into = at === null ? alone : under, k = at === null ? item.index : at;
            (into[k] = into[k] || []).push(item);
        });
        const chips = items => items.sort((a, b) => a.order - b.order).map(item => item.chip);
        list.forEach((e, index) => {
            const row = (who, words) => { out.push({t: e.t || null, who: who, text: words, chips: chips(under[index] || [])}); };
            if (e.kind === 'you' && e.text) row('You', e.text);
            else if (e.kind === 'jibo' && e.text) row('Jibo', e.text);
            else if (e.kind === 'tool_call') row('', '→ ' + String(e.name).replace(/_/g, ' '));
            else if (e.kind === 'comeback') row('', e.ok ? '← back' + (e.said ? ': "' + e.said + '"' : '') : '← did not come back (' + e.reason + ')');
            else if (e.kind === 'session_end') row('', 'Ended: ' + String(e.reason).replace(/_/g, ' '));
            else if (e.kind === 'log_next') row('', 'Goes on in the next log');
            else if (e.kind === 'log_full') row('', 'Not saved beyond this point');
            else if (e.kind === 'startup' && e.continued) row('', 'Goes on from the previous log');
            else if (e.kind === 'error' || e.kind === 'failed') row('', 'Problem: ' + (e.error || e.message || ''));
            if (alone[index]) out.push({t: e.t || null, who: '', text: '', chips: chips(alone[index])});
        });
        return out;
    }

    if (typeof module !== 'undefined' && module.exports) { module.exports = {rows: rows, played: played, clipWords: clipWords}; return; }

    // ---- the tab ----
    const page = root.NogginPage;
    const el = page.el, request = page.request, settingsPanel = page.settingsPanel;
    // When a log started, from the robot's list (`started`, ms), or its name.
    function when(item) {
        if (!Number.isFinite(item.started)) return item.name;
        const date = new Date(item.started);
        const day = date.toLocaleDateString(undefined, {weekday: 'short', day: 'numeric', month: 'short'});
        return day + ' ' + date.toLocaleTimeString(undefined, {hour: '2-digit', minute: '2-digit'});
    }
    function chipNode(chip) {
        if (chip.kind === 'emoji') {
            return el('span', {class: 'log-chip is-emoji', title: chip.title}, [
                el('span', {class: 'log-emoji', 'aria-hidden': 'true', text: chip.char || '🖼️'}), el('span', {text: chip.word})]);
        }
        return el('span', {class: 'log-chip', title: chip.title}, [el('span', {text: chip.label}),
            chip.hint ? el('span', {class: 'log-chip-hint', text: chip.hint}) : null]);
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
