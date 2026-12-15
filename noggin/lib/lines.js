// SPDX-License-Identifier: MIT
// Noggin: everything Jibo says as fixed text, in each language he speaks. The model's own replies
// come in the conversation's language; these are the lines Noggin says itself: trouble, the
// budget heads-up, the dance announcements and the default greeting and comeback line.
// Plain words only: they are spoken like any other line, Dutch and French through their voice
// skill (lib/voice.js). Node 6 / Chrome 53: ES2015 only.
'use strict';

const LANGUAGES = ['en', 'nl', 'fr'];

const LINES = {
    en: {
        greeting: 'Hi!',
        comeback: 'Anything else?',
        'trouble.no_key': 'I need a brain before we can talk. Scan the code on my screen to give me one.',
        'trouble.key_refused': 'My key to OpenAI doesn\'t work anymore. Scan the code on my screen to fix it.',
        'trouble.settings': 'My settings need a look. Scan the code on my screen.',
        'trouble.no_credit': 'I\'ve run out of thinking money. Ask a grown-up to top up my OpenAI account.',
        'trouble.no_internet': 'I can\'t reach the internet right now. Is the Wi-Fi okay?',
        'trouble.openai_down': 'My brain is out of reach right now. Let\'s try again in a bit.',
        'trouble.rate_limited': 'I need a minute to catch my breath.',
        'trouble.permission': 'I\'m not allowed to do that. A grown-up can install me again in BEacon and agree to what I need.',
        'trouble.permission_network': 'I\'m not allowed to reach that address. A grown-up can change the address on my settings page.',
        'trouble.unknown': 'Sorry, I can\'t think straight right now. Let\'s talk again a bit later.',
        ready: 'Got it! Let\'s talk.',
        later: 'I\'ll be here when you\'re ready.',
        lostThread: 'Oops, I lost my train of thought. Could you say that again?',
        budget: 'Heads up: my thinking money for this month is nearly used up. Ask a grown-up to have a look.',
        micFailed: 'Sorry, I can\'t hear anything right now. Let\'s try again later.',
        // Only ever said in English: the other voice is what is missing or failing (D172, D220).
        'voiceMissing.nl': 'My Dutch voice isn\'t ready, so let\'s talk in English for now.',
        'voiceFailed.nl': 'Sorry, my Dutch voice isn\'t working right now. Let\'s go on in English.',
        'voiceMissing.fr': 'My French voice isn\'t ready, so let\'s talk in English for now.',
        'voiceFailed.fr': 'Sorry, my French voice isn\'t working right now. Let\'s go on in English.',
        'dance.funk': ['Time to get funky!', 'Here comes the funk!', 'Feel the groove!'],
        'dance.pop': ['Here is my pop dance!', 'Pop star mode!', 'This one is catchy!'],
        'dance.robot': ['Here is my robot dance!', 'Robot mode: on!', 'Beep boop, robot dance!'],
        'dance.techno': ['Turn it up!', 'Time to rave!', 'Here is my techno dance!'],
        'dance.twerk': ['Watch me twerk!', 'Shake it!', 'Here is my twerk!'],
        'dance.belly': ['Here is my belly dance!', 'Belly dance time!', 'Watch these moves!'],
        'dance.flamenco': ['Ole!', 'Here is my flamenco!', 'A little flamenco!'],
        'dance.country': ['Yee haw!', 'Grab your boots!', 'Here is my country dance!'],
        'dance.slow': ['Here is a slow one.', 'Something smooth.', 'Time for a slow dance.'],
        'dance.calm': ['Something calm.', 'Very zen.', 'A peaceful little dance.'],
        'dance.silly': ['Here is a silly one!', 'This one is goofy!', 'Try not to laugh!'],
        'dance.waltz': ['May I have this dance?', 'Here is my waltz!', 'A little waltz!'],
        'dance.other': ['Here we go!']
    },
    nl: {
        greeting: 'Hoi!',
        comeback: 'Nog iets?',
        'trouble.no_key': 'Ik heb een brein nodig voordat we kunnen praten. Scan de code op mijn scherm om me er een te geven.',
        'trouble.key_refused': 'Mijn sleutel voor OpenAI werkt niet meer. Scan de code op mijn scherm om dat op te lossen.',
        'trouble.settings': 'Mijn instellingen moeten even nagekeken worden. Scan de code op mijn scherm.',
        'trouble.no_credit': 'Mijn denkgeld is op. Vraag een volwassene om mijn account bij OpenAI op te waarderen.',
        'trouble.no_internet': 'Ik kan het internet nu niet bereiken. Doet de wifi het wel?',
        'trouble.openai_down': 'Mijn brein is nu even onbereikbaar. Laten we het straks nog eens proberen.',
        'trouble.rate_limited': 'Ik moet even op adem komen.',
        'trouble.permission': 'Dat mag ik niet doen. Een volwassene kan me opnieuw installeren in BEacon en akkoord gaan met wat ik nodig heb.',
        'trouble.permission_network': 'Ik mag dat adres niet bereiken. Een volwassene kan het adres aanpassen op mijn instellingenpagina.',
        'trouble.unknown': 'Sorry, ik kan nu niet helder denken. Laten we straks weer praten.',
        ready: 'Gelukt! Laten we praten.',
        later: 'Ik ben er als je zover bent.',
        lostThread: 'Oeps, ik ben de draad kwijt. Kun je dat nog eens zeggen?',
        budget: 'Let op: mijn denkgeld voor deze maand is bijna op. Vraag een volwassene om even te kijken.',
        micFailed: 'Sorry, ik hoor nu niets. Laten we het later nog eens proberen.',
        'dance.funk': ['Tijd voor funk!', 'Hier komt de funk!', 'Voel de groove!'],
        'dance.pop': ['Hier is mijn popdans!', 'Ik ben een popster!', 'Deze is lekker pakkend!'],
        'dance.robot': ['Hier is mijn robotdans!', 'Robotstand: aan!', 'Biep boep, robotdans!'],
        'dance.techno': ['Zet hem harder!', 'Tijd voor een feestje!', 'Hier is mijn technodans!'],
        'dance.twerk': ['Kijk mij eens twerken!', 'Schudden maar!', 'Hier is mijn twerk!'],
        'dance.belly': ['Hier is mijn buikdans!', 'Tijd voor een buikdans!', 'Let op deze pasjes!'],
        'dance.flamenco': ['Ole!', 'Hier is mijn flamenco!', 'Een beetje flamenco!'],
        'dance.country': ['Jieha!', 'Pak je laarzen!', 'Hier is mijn countrydans!'],
        'dance.slow': ['Een langzaam dansje.', 'Iets soepels.', 'Tijd voor een slowdans.'],
        'dance.calm': ['Iets rustigs.', 'Heel zen.', 'Een vredig dansje.'],
        'dance.silly': ['Hier is een gekke!', 'Deze is mal!', 'Probeer niet te lachen!'],
        'dance.waltz': ['Mag ik deze dans van je?', 'Hier is mijn wals!', 'Een kleine wals!'],
        'dance.other': ['Daar gaan we!']
    },
    // French (D220): "tu", as the Dutch lines say "je" to the family.
    fr: {
        greeting: 'Salut !',
        comeback: 'Autre chose ?',
        'trouble.no_key': 'J\'ai besoin d\'un cerveau avant qu\'on puisse parler. Scanne le code sur mon écran pour m\'en donner un.',
        'trouble.key_refused': 'Ma clé OpenAI ne marche plus. Scanne le code sur mon écran pour arranger ça.',
        'trouble.settings': 'Mes réglages ont besoin d\'un petit coup d\'œil. Scanne le code sur mon écran.',
        'trouble.no_credit': 'Je n\'ai plus d\'argent pour réfléchir. Demande à un adulte de recharger mon compte OpenAI.',
        'trouble.no_internet': 'Je n\'arrive pas à joindre Internet pour l\'instant. Est-ce que le wifi marche ?',
        'trouble.openai_down': 'Mon cerveau est injoignable pour l\'instant. On réessaie dans un petit moment.',
        'trouble.rate_limited': 'J\'ai besoin d\'une minute pour reprendre mon souffle.',
        'trouble.permission': 'Je n\'ai pas le droit de faire ça. Un adulte peut me réinstaller dans BEacon et accepter ce dont j\'ai besoin.',
        'trouble.permission_network': 'Je n\'ai pas le droit de joindre cette adresse. Un adulte peut la changer sur ma page de réglages.',
        'trouble.unknown': 'Désolé, je n\'arrive pas à réfléchir correctement pour l\'instant. On se reparle un peu plus tard.',
        ready: 'C\'est bon ! On peut parler.',
        later: 'Je serai là quand tu voudras.',
        lostThread: 'Oups, j\'ai perdu le fil. Tu peux répéter ?',
        budget: 'Attention : mon argent pour réfléchir est presque épuisé ce mois-ci. Demande à un adulte d\'y jeter un œil.',
        micFailed: 'Désolé, je n\'entends rien pour l\'instant. On réessaiera plus tard.',
        'dance.funk': ['C\'est l\'heure du funk !', 'Voici le funk !', 'Ressens le groove !'],
        'dance.pop': ['Voici ma danse pop !', 'Mode star de la pop !', 'Celle-ci est entraînante !'],
        'dance.robot': ['Voici ma danse du robot !', 'Mode robot : activé !', 'Bip bop, danse du robot !'],
        'dance.techno': ['Monte le son !', 'Place à la fête !', 'Voici ma danse techno !'],
        'dance.twerk': ['Regarde-moi twerker !', 'Ça bouge !', 'Voici mon twerk !'],
        'dance.belly': ['Voici ma danse du ventre !', 'C\'est l\'heure de la danse du ventre !', 'Regarde ces pas !'],
        'dance.flamenco': ['Olé !', 'Voici mon flamenco !', 'Un petit flamenco !'],
        'dance.country': ['Yihaa !', 'Enfile tes bottes !', 'Voici ma danse country !'],
        'dance.slow': ['Voici un slow.', 'Quelque chose de doux.', 'C\'est l\'heure d\'un slow.'],
        'dance.calm': ['Quelque chose de calme.', 'Très zen.', 'Une petite danse paisible.'],
        'dance.silly': ['En voici une rigolote !', 'Celle-ci est loufoque !', 'Essaie de ne pas rire !'],
        'dance.waltz': ['Tu m\'accordes cette danse ?', 'Voici ma valse !', 'Une petite valse !'],
        'dance.other': ['C\'est parti !']
    }
};

function known(language) { return LANGUAGES.indexOf(language) >= 0 ? language : 'en'; }
// A fixed line in `language` (English when that language lacks it). A list picks one with `random`.
function say(key, language, random) {
    const own = LINES[known(language)][key], value = own === undefined ? LINES.en[key] : own;
    if (!Array.isArray(value)) return value === undefined ? '' : value;
    return value[Math.min(value.length - 1, Math.floor((random || Math.random)() * value.length))];
}
// The default greeting or comeback line of every language, as the settings keep them: {en: ['Hi!'], ...}.
function firstLines(key) {
    const out = {};
    LANGUAGES.forEach(language => { out[language] = [LINES[language][key]]; });
    return out;
}
// One of the greeting or comeback lines (`key`) at random, not the one picked last time when there
// is another (D225); '' for an empty list (no line). The last pick is kept while the skill runs.
// name: whom Jibo recognises, for `{name}` in a line; without one, lines without `{name}` come first
// and a line that has it is said without it ("Hi, {name}!" -> "Hi!").
const lastPicked = {};
const NAME = /\{name\}/i;
function pickLine(key, list, random, name) {
    const all = (Array.isArray(list) ? list : []).filter(line => typeof line === 'string');
    const plain = all.filter(line => !NAME.test(line));
    const pool = name || !plain.length ? all : plain;
    const fresh = pool.filter(line => line !== lastPicked[key]);
    const from = fresh.length ? fresh : pool;
    if (!from.length) return '';
    const line = from[Math.min(from.length - 1, Math.floor((random || Math.random)() * from.length))];
    lastPicked[key] = line;
    return fillName(line, name);
}
// `{name}` filled in, or left out with the comma or space next to it; '' when no words are left.
function fillName(line, name) {
    if (!NAME.test(line)) return line;
    if (name) return line.replace(/\{name\}/gi, () => name);
    const out = line.replace(/^\s*\{name\}[\s,]*/i, '').replace(/[\s,]*\{name\}/gi, '').trim();
    if (!out.replace(/[\s.,!?;:\u00a1\u00bf'"\u2026-]+/g, '')) return '';
    return line.trim().search(NAME) === 0 ? out.charAt(0).toUpperCase() + out.slice(1) : out;
}
// True when a line of `list` has `{name}`.
function hasName(list) { return Array.isArray(list) && list.some(line => typeof line === 'string' && NAME.test(line)); }

module.exports = {LINES, LANGUAGES, say, firstLines, pickLine, fillName, hasName};
