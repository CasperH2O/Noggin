// SPDX-License-Identifier: MIT
// Noggin: who Jibo sees, for notes to the model (D145). Face identification only: identifying a
// voice needs "Hey Jibo", which Noggin turns off. look() reads the faces Jibo's perception service
// sees now; the face events flap frame by frame, so a face counts once it was seen for SEEN_MS
// and is gone after GONE_MS unseen (UNKNOWN_GONE_MS for a face nobody is known by).
// The background script's face opening (lib/face-open.js) uses the same tracking.
// Node 6 / Chrome 53: ES2015 only.
'use strict';
const shared = require('./events').shared;

const SEEN_MS = 2000, GONE_MS = 20000, UNKNOWN_GONE_MS = 5000;
// A name lookup that never answers holds the face back at most this long; it then counts as unknown.
const ASK_MS = 3000;
// Ids the perception service gives a face it has not matched to a family member.
const NOT_A_PERSON = ['UNKNOWN', 'NOT_TRAINED', 'NOT_ENROLLED', 'ANYBODY', 'IDENTIFIED'];
// Names looked up, shared by the skill and background.js so a greeting can name someone at once:
// id -> {name, at}. Kept NAME_MS, so a renamed or failed entry is asked again; at most NAMES_MAX.
const NAMES = 'nogginNames', NAME_MS = 10 * 60 * 1000, NAMES_MAX = 50;

function nameCache() { return shared(NAMES, () => ({ids: {}}), value => typeof value === 'object' && !!value.ids) || {ids: {}}; }
function familyId(id) { return typeof id === 'string' && !!id && NOT_A_PERSON.indexOf(id) < 0; }
// Metres from Jibo, from a tracked face's position; null without one.
function distanceOf(entity) {
    const p = entity && entity.position;
    if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') return null;
    const d = Math.sqrt(p.x * p.x + p.y * p.y + (typeof p.z === 'number' ? p.z * p.z : 0));
    return isFinite(d) ? Math.round(d * 100) / 100 : null;
}

// A family member's spoken name: the nickname, else the first name; null when there is none.
function nameOf(node) {
    if (!node) return null;
    const name = [node.nickName, node.firstName].filter(n => typeof n === 'string' && n.trim())[0];
    return name ? name.trim().slice(0, 40) : null;
}

class Presence {
    // jibo; now() in ms.
    constructor(jibo, now) {
        this.jibo = jibo; this.now = now || (() => Date.now());
        this.faces = new Map();   // entity (or id) -> {key, entity, id, first, last, distance}
        this.names = new Map();   // family member id -> name, null when it has none
        this.asking = new Map();  // ids whose name is still being looked up -> when asked
        this.askedAt = new Map(); // family member id -> when its name was last asked, so it is asked again after NAME_MS
    }
    // The visible persons now, [] when the perception service is missing or fails.
    visible() {
        const identity = this.jibo.lps && this.jibo.lps.identity;
        let visible = [];
        try { visible = identity && typeof identity.getVisiblePersons === 'function' ? identity.getVisiblePersons() || [] : []; } catch (_) { visible = []; }
        return Array.isArray(visible) ? visible : [];
    }
    // The tracked faces by entity id, which carry the position the visible persons lack; null without them.
    tracked() {
        const identity = this.jibo.lps && this.jibo.lps.identity;
        try {
            const faces = identity && typeof identity.getVisibleFaces === 'function' ? identity.getVisibleFaces() : null;
            return faces && typeof faces.get === 'function' ? faces : null;
        } catch (_) { return null; }
    }
    // at: the time to note the faces at (ms); now() by default.
    look(at) {
        const now = typeof at === 'number' ? at : this.now(), tracked = this.tracked();
        this.visible().forEach(person => {
            if (!person) return;
            const known = familyId(person.id);
            // By entity, so a face that is recognised after a while stays one face.
            let key = null;
            if (person.entityId !== undefined && person.entityId !== null) key = 'entity:' + person.entityId;
            else if (known) key = 'id:' + person.id;
            if (!key) return;
            const face = this.faces.get(key) || {key: key, entity: key.indexOf('entity:') === 0 ? key : null, id: null, first: now};
            face.last = now;
            const distance = distanceOf(tracked && tracked.get(person.entityId));
            if (distance !== null) face.distance = distance;
            if (known) { face.id = person.id; this.lookUp(person.id); }
            this.faces.set(key, face);
        });
        this.faces.forEach((face, key) => {
            if (now - face.last > (face.id ? GONE_MS : UNKNOWN_GONE_MS)) this.faces.delete(key);
        });
    }
    // The name from Jibo's family list, once per id; a failed lookup leaves the person unknown.
    lookUp(id) {
        const now = this.now(), asked = this.askedAt.get(id);
        if (this.asking.has(id) || (this.names.has(id) && asked !== undefined && now - asked >= 0 && now - asked < NAME_MS)) return;
        this.askedAt.set(id, now);
        const cached = Presence.cachedName(id, now);
        if (cached !== undefined) { this.names.set(id, cached); return; }
        // An earlier name stays while it is asked again.
        if (!this.names.has(id)) this.names.set(id, null);
        const loop = this.jibo.kb && this.jibo.kb.loop;
        if (!loop || typeof loop.getUserNodeById !== 'function') return;
        this.asking.set(id, this.now());
        this.lookups = this.lookups || new Map();
        this.lookups.set(id, Promise.resolve().then(() => loop.getUserNodeById(id)).then(node => {
            const name = nameOf(node);
            this.names.set(id, name);
            Presence.cacheName(id, name, this.now());
        }, () => {}).then(() => { this.asking.delete(id); this.lookups.delete(id); }));
    }
    // The family name for `id` once known: a string, null (none or failed), undefined (still asking).
    nameFor(id) { return this.asking.has(id) ? undefined : this.names.has(id) ? this.names.get(id) : undefined; }
    // Resolves with the family name for `id`, or null; never rejects.
    nameOf(id) {
        this.lookUp(id);
        const pending = this.lookups && this.lookups.get(id);
        return Promise.resolve(pending).then(() => this.names.get(id) || null);
    }
    // The family ids among the persons visible now, unique.
    familyNow() {
        const ids = [];
        this.visible().forEach(person => { if (person && familyId(person.id) && ids.indexOf(person.id) < 0) ids.push(person.id); });
        return ids;
    }
    // Who is here now: {names: [sorted, unique], unknown: faces without a name}.
    here() {
        const names = new Set(), now = this.now();
        let unknown = 0;
        this.faces.forEach(face => {
            // Not yet: seen too briefly, or the name is still on its way.
            if (face.last - face.first < SEEN_MS || (face.id && now - (this.asking.has(face.id) ? this.asking.get(face.id) : -Infinity) < ASK_MS)) return;
            const name = face.id ? this.names.get(face.id) : null;
            if (name) names.add(name); else unknown++;
        });
        return {names: Array.from(names).sort(), unknown: unknown};
    }
}
// A name from the shared cache: string or null when fresh, undefined when not there.
Presence.cachedName = (id, now) => {
    const entry = nameCache().ids[id];
    return entry && now - entry.at >= 0 && now - entry.at < NAME_MS ? entry.name : undefined;
};
Presence.cacheName = (id, name, now) => {
    const ids = nameCache().ids;
    ids[id] = {name: name, at: now};
    const all = Object.keys(ids);
    if (all.length > NAMES_MAX) all.sort((a, b) => ids[a].at - ids[b].at).slice(0, all.length - NAMES_MAX).forEach(old => { delete ids[old]; });
};
// Empties the shared cache (tests).
Presence.forgetNames = () => { nameCache().ids = {}; };
Presence.nameOf = nameOf;
module.exports = Presence;
