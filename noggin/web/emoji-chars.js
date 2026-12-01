// SPDX-License-Identifier: MIT
// Noggin's settings page: a common emoji for each of Jibo's eye emoji, so the History tab can
// show what was on his eye. Keyed by the picture's name without prefix, number or separators
// ("emoji-computer-chip-hf-01" and "Emoji_ComputerChip" -> "computerchip"). null: no fair match,
// the page shows a picture frame and the word. Only emoji from Unicode 12 or older, so older systems show them too.
// Plain browser JavaScript, ES2015; also loads under Node for the tests.
(function (root) {
    'use strict';
    const CHARS = {
        airplane: '✈️', alligator: '🐊', america: '🇺🇸', ant: '🐜', apple: '🍎', applegreen: '🍏', applered: '🍎',
        arrowheart: '💘', art: '🎨', baby: '👶', balloons: '🎈', bandaid: '🩹', bandaids: '🩹', barbell: '🏋️',
        baseball: '⚾', basketball: '🏀', bath: '🛁', bathtub: '🛁', battery: '🔋', beach: '🏖️', beer: '🍺',
        bicycle: '🚲', bike: '🚲', birdblue: '🐦', birdred: '🐦', birdrobin: '🐦', blueglasses: '👓', boat: '⛵',
        book: '📖', bowling: '🎳', boxing: '🥊', brain: '🧠', breakfast: '🍳', brokenheart: '💔',
        buffalochickenfood: '🍗', bunny: '🐰', burger: '🍔', cake: '🎂', calculator: '🧮', camera: '📷',
        canada: '🇨🇦', candycane: '🍬', canvas: '🎨', car: '🚗', carrot: '🥕', cat: '🐱', cellphone: '📱',
        chalkboard: null, checkmark: '✅', cheese: '🧀', chicken: '🐔', chickenfood: '🍗', chocolateheartbox: '🍫',
        chocolateheartboxopen: '🍫', christmastree: '🎄', clap: '👏', clearnight: '🌙', clock: '🕒', clouds: '☁️',
        cloudy: '☁️', clover: '🍀', coffee: '☕', computer: '💻', computerchip: null, cow: '🐮', crown: '👑',
        diamond: '💎', dinner: '🍽️', discoball: '🕺', discospin: '🕺', dog: '🐶', dogfrench: '🐶', donkey: null,
        dreidel01: null, dreidel02: null, dreidel03: null, dreidel04: null, dress: '👗', earth: '🌍', easel: '🎨',
        easter: '🐣', easteregg: '🥚', elephant: '🐘', exclamationblue: '❗', exclamationmarkred: '❗',
        exclamationmarkyellow: '❗', exclamationred: '❗', exclamationyellow: '❗', fingerscrossed: '🤞', fire: '🔥',
        fireworks: '🎆', firstaid: null, fish: '🐟', fishing: '🎣', flagpride: '🏳️‍🌈', flamingo: '🦩',
        flowerblue: null, flowerdaisy: '🌼', flowerpink: '🌸', flowerred: '🌹', flowerwhite: '💮', football: '🏈',
        frenchbulldog: '🐶', gas: '⛽', ghost: '👻', golf: '⛳', graduation: '🎓', gravyboat: null, groceries: '🛒',
        grocery: '🛒', guitar: '🎸', halloween: '🎃', halo: '😇', hanukkah: '🕎', hat: '👒', heart: '❤️',
        heartarrow: '💘', heartblue: '💙', heartred: '❤️', heartred2: '❤️', hockey: '🏒', holidaysweater: null,
        hotdog: '🌭', hotdrink: '☕', house: '🏠', ice: '🧊', icecream: '🍦', icecube: '🧊', iceskate: '⛸️',
        jackolantern: '🎃', kwanzaa: null, laptop: '💻', laundry: '🧺', lifesaver: null, lightbulb: '💡',
        lightning: '⚡', lightningbolt: '⚡', lock: '🔒', luck: '🍀', lunch: '🥪', macaroni: null, magic: '✨',
        magnifyingglass: '🔍', meal: '🍽️', maracasleft: null, maracasright: null, mars: null, medal: '🏅', microchip: null,
        microphone: '🎤', mistletoe: null, mittens: '🧤', money: '💰', monkey: '🐵', moon: '🌙', mountain: '⛰️',
        mountains: '🏔️', mouse: '🐭', mousestand: null, movieclapper: '🎬', music: '🎵', mustache: null,
        newyears: '🎉', nyeballdown: null, nyeballup: null, ocean: '🌊', oldmac: '🖥️', ornament: null, outlet: '🔌',
        palette: '🎨', pants: '👖', party: '🎉', partypink: '🎉', penguin: '🐧', phone: '📞', piepumpkin: '🥧',
        pig: '🐷', piggybank: '🐷', pillow: null, pizza: '🍕', planet: '🪐', plate: '🍽️', popcorn: '🍿',
        pretzel: '🥨', pumpkin: '🎃', purse: '👛', puzzle: '🧩', puzzlepiece: '🧩', pyramid: null, question: '❓',
        rabbit: '🐰', radar: '📡', rain: '🌧️', rainbow: '🌈', raincloud: '🌧️', ramadan: '🌙', robot: '🤖',
        rocket: '🚀', running: '🏃', sandwich: '🥪', santa: '🎅', school: '🏫', schoolbus: '🚌', shark: '🦈',
        sheep: '🐑', shopping: '🛍️', skis: '🎿', snorkel: '🤿', snowboard: '🏂', snowflake: '❄️', snowman: '☃️',
        soccer: '⚽', socks: '🧦', soup: '🍲', star: '⭐', stocking01: '🧦', stocking02: '🧦', stork: null,
        stormcloud: '⛈️', sun: '☀️', sun2: '☀️', sunglasses: '😎', sushi: '🍣', taco: '🌮', taxi: '🚕',
        tennis: '🎾', thermometercold: '🌡️', thermometerhot: '🌡️', thumbsdown: '👎', thumbsup: '👍',
        thunder: '⛈️', tickets: '🎟️', toaster: null, toilet: '🚽', toiletpaper: '🧻', tools: '🛠️', tophat: '🎩',
        trash: '🗑️', trashcan: '🗑️', tree: '🌳', trophy: '🏆', truck: '🚚', turkeyanimal: '🦃', turkeydinner: '🍗',
        turtle: '🐢', tv: '📺', ufo: '🛸', umbrella: '☂️', vacuum: null, valentines: '💝', videogame: '🎮',
        washingmachine: null, watermelon: '🍉', waving: '👋', whale: '🐳', whiteglasses: '👓', wine: '🍷'
    };
    const PREFIX = /^emoji[-_]/i, NUMBER = /(?:-hf)?[-_]\d+$/i;
    // Whether an animation is one of Jibo's eye emoji.
    function isEmoji(name) { return PREFIX.test(String(name || '')); }
    // The picture's words: "Emoji_AppleRed" -> "apple red", "emoji-computer-chip-hf-01" -> "computer chip".
    function words(name) {
        return String(name || '').replace(PREFIX, '').replace(NUMBER, '').replace(/([a-z])([A-Z0-9])/g, '$1 $2')
            .replace(/[-_]+/g, ' ').trim().toLowerCase();
    }
    function key(name) { return words(name).replace(/[^a-z0-9]/g, ''); }
    // {char, word} for an eye emoji animation; char is null when there is no fair match or the name is unknown.
    function forAnimation(name) {
        const k = key(name);
        return {char: Object.prototype.hasOwnProperty.call(CHARS, k) ? CHARS[k] : null, word: words(name)};
    }
    const api = {CHARS: CHARS, isEmoji: isEmoji, words: words, key: key, forAnimation: forAnimation};
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.NogginEmoji = api;
})(this);
