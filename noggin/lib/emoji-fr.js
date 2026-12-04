// SPDX-License-Identifier: MIT
// Noggin: French words for the eye emoji (D220), as lib/emoji-nl.js has them for Dutch: each word
// or two-word term points at a term of the English emoji index (catalog.json `emoji`). Words are
// lower case without accents ("gâteau" -> "gateau", "cœur" -> "coeur"); a hyphen or an apostrophe
// splits words ("pop-corn", "l'avion"). catalog.emojiFor finds plurals (-s, -x). Left out:
// words with a common second meaning ("car" because, "été" been, "mars" March, "pêche" peach,
// "ferme" closes, "marche" works, "ballon" ball, "train" in "en train de", "espace" room, "jean" a
// name, "courses" races, "bug" a software fault, "mode" as in "mode avion", "basket" a sneaker; "éclair" is
// kept with cancel words for the pastry) and "thé", which reads as the English "the".
// Node 6 / Chrome 53: ES2015 only.
'use strict';

const TERMS = {
    // travel, vehicles
    avion: 'airplane', aeroport: 'airport', velo: 'bicycle', bateau: 'boat', bus: 'bus', 'bus scolaire': 'school bus',
    taxi: 'taxi', voiture: 'car', camion: 'truck', vehicule: 'vehicle', fusee: 'rocket', 'vaisseau spatial': 'rocketship',
    decollage: 'blast off', voyage: 'travel', voyager: 'travel', ovni: 'ufo',
    // animals
    extraterrestre: 'alien', alligator: 'alligator', fourmi: 'ant', oiseau: 'bird', 'rouge gorge': 'robin', buffle: 'buffalo',
    lapin: 'rabbit', chat: 'cat', chaton: 'kitten', betail: 'cattle', poussin: 'chick', poulet: 'chicken', poule: 'chicken',
    vache: 'cow', chien: 'dog', chiot: 'puppy', 'bouledogue francais': 'french bulldog', ane: 'donkey', elephant: 'elephant',
    poisson: 'fish', flamant: 'flamingo', singe: 'monkey', souris: 'mouse', pingouin: 'penguin', manchot: 'penguin',
    cochon: 'pig', porcelet: 'piggy', rat: 'rat', reptile: 'reptile', rongeur: 'rodent', requin: 'shark', mouton: 'sheep',
    cigogne: 'stork', tortue: 'turtle', dinde: 'turkey animal', baleine: 'whale', insecte: 'insect', vermine: 'vermin',
    // food and drink
    alcool: 'alcohol', pomme: 'apple', 'pomme verte': 'green apple', 'pomme rouge': 'red apple', bacon: 'bacon', lard: 'bacon',
    biere: 'beer', 'petit dejeuner': 'breakfast', hamburger: 'hamburger', cheeseburger: 'cheeseburger', gateau: 'cake',
    bonbon: 'candy', carotte: 'carrot', fromage: 'cheese', chocolat: 'chocolate', cafe: 'coffee', dessert: 'dessert',
    diner: 'dinner', souper: 'dinner', dejeuner: 'lunch', oeuf: 'egg', fruit: 'fruit', jambon: 'ham', 'hot dog': 'hot dog',
    'boisson chaude': 'hot drink', glace: 'ice cream', glacon: 'ice cube', macaroni: 'macaroni', viande: 'meat', lait: 'milk',
    taco: 'taco', pizza: 'pizza', 'pop corn': 'popcorn', popcorn: 'popcorn', bretzel: 'pretzel', citrouille: 'pumpkin',
    potiron: 'pumpkin', tarte: 'pie', sandwich: 'sandwich', 'croque monsieur': 'sandwich', soupe: 'soup', sushi: 'sushi',
    legume: 'vegetable', pasteque: 'watermelon', vin: 'wine', restaurant: 'restaurant',
    // home and things
    bain: 'bath', baignoire: 'bathtub', lit: 'bed', livre: 'book', bouteille: 'bottle', ampoule: 'light bulb', lampe: 'lightbulb',
    calculatrice: 'calculator', 'appareil photo': 'camera', camera: 'camera', horloge: 'clock', pendule: 'clock',
    vetements: 'clothes', habits: 'clothes', ordinateur: 'computer', 'ordinateur portable': 'laptop', processeur: 'cpu',
    circuit: 'circuit', electricite: 'electricity', electrique: 'electric', telephone: 'phone', portable: 'cell phone',
    lunettes: 'glasses', chapeau: 'hat', maison: 'house', cuisine: 'kitchen', couteau: 'knife', cadenas: 'lock',
    micro: 'microphone', microphone: 'microphone', argent: 'money', dollar: 'dollar', tirelire: 'piggy bank', paiement: 'payment',
    oreiller: 'pillow', robe: 'dress', pantalon: 'pants', pull: 'sweater', chaussette: 'socks', chaussettes: 'socks',
    moufles: 'mittens', parapluie: 'umbrella', aspirateur: 'vacuum', 'lave linge': 'washing machine', lessive: 'laundry',
    'grille pain': 'toaster', television: 'television', tele: 'television', toilettes: 'toilet', wc: 'restroom',
    'papier toilette': 'toilet paper', outil: 'tools', outils: 'tools', reparation: 'repairs', corvees: 'chores',
    ordures: 'rubbish', dechets: 'trash', poubelle: 'trash can', robot: 'robot', tickets: 'tickets', thermometre: 'thermometer',
    temperature: 'temperature', radar: 'radar', loupe: 'magnifying glass', diamant: 'diamond', couronne: 'crown',
    trophee: 'trophy', medaille: 'olympic medal', pansement: 'bandaid', lanterne: 'lantern',
    // nature and weather
    plage: 'beach', rivage: 'shore', mer: 'sea', ocean: 'ocean', desert: 'desert', terre: 'earth', jardin: 'garden',
    fleur: 'flower', 'fleur bleue': 'blue flower', 'fleur rouge': 'red flower', 'fleur blanche': 'white flower',
    'fleur rose': 'flower pink', marguerite: 'daisy', tulipe: 'tulip', plante: 'plant', arbre: 'tree', trefle: 'clover',
    montagne: 'mountain', montagnes: 'mountains', lune: 'moon', planete: 'planet', saturne: 'saturn', univers: 'outer space',
    soleil: 'sun', ensoleille: 'sunny', nuage: 'clouds', nuageux: 'cloudy', pluie: 'rain',
    // "arc-en-ciel": the first two of its three words.
    'arc en': 'rainbow', neige: 'snow', flocon: 'snowflake', tempete: 'storm', orage: 'thunderstorm', tonnerre: 'thunder',
    eclair: 'lightning', foudre: 'lightning bolt', feu: 'fire', incendie: 'fire', flamme: 'flame', glacial: 'freezing',
    geler: 'freezing', bouillant: 'boiling', mouille: 'wet', hiver: 'winter', 'nuit etoilee': 'clear night',
    // sports, play, music, art
    haltere: 'barbell', baseball: 'baseball', basketball: 'basketball', bowling: 'bowling',
    boxe: 'boxing', plongee: 'diving', sport: 'exercise', golf: 'golf', minigolf: 'mini golf', gym: 'gym',
    randonnee: 'hiking', hockey: 'hockey', patinage: 'iceskate', football: 'soccer', foot: 'soccer', snowboard: 'snowboard',
    natation: 'swimming', nager: 'swimming', tennis: 'tennis', halterophilie: 'weightlifting', ski: 'skis', skis: 'skis',
    puzzle: 'puzzle', 'jeu video': 'video game', 'jeux video': 'video game', guitare: 'guitar', musique: 'music',
    musicien: 'musician', maracas: 'maracas', disco: 'disco', film: 'movie', films: 'movies', photographie: 'photography',
    photo: 'picture', dessin: 'drawing', dessiner: 'drawing', croquis: 'sketch', gribouillage: 'doodle', peinture: 'paint',
    peindre: 'paint', palette: 'palette', chevalet: 'easel', magie: 'magic', fete: 'party', applaudissements: 'applause',
    applaudir: 'clapping',
    // school, work, body, people
    ecole: 'school', devoirs: 'homework', professeur: 'teacher', prof: 'teacher', maitresse: 'teacher', education: 'education',
    diplome: 'graduation', apprendre: 'learning', lecture: 'reading', lire: 'reading', bibliotheque: 'library',
    litterature: 'literature', science: 'science', sciences: 'science', einstein: 'einstein', cerveau: 'brain',
    muscle: 'muscle', muscles: 'muscle', moustache: 'mustache', bebe: 'baby', astronaute: 'astronaut', ange: 'angel',
    innocent: 'innocent', fantome: 'ghost', deguisement: 'dress up', magasin: 'shop', boutique: 'shop',
    shopping: 'shopping', 'centre commercial': 'mall', supermarche: 'supermarket', dormir: 'sleep',
    // luck, signs, feelings
    chance: 'luck', 'bonne chance': 'good luck', 'doigts croises': 'fingers crossed', 'pouce leve': 'thumbs up',
    'coeur brise': 'broken heart', 'coeur rouge': 'red heart', 'coeur bleu': 'blue heart', artifice: 'fireworks',
    // places, holidays
    amerique: 'america', 'drapeau americain': 'american flag', canada: 'canada', egypte: 'egypt', pyramide: 'pyramid',
    nasa: 'nasa', anniversaire: 'birthday', noel: 'christmas', sapin: 'christmas tree', 'pere noel': 'santa claus',
    gui: 'mistletoe', paques: 'easter', halloween: 'halloween', hanoucca: 'hanukkah', ramadan: 'ramadan',
    'nouvel an': 'new years', 'saint valentin': 'valentines day', cupidon: 'cupid'
};

// Words that, within two words of an emoji word, mean something else ("pomme" in "pomme de terre",
// "lit" in "il lit", "feu" in "feu rouge" or "feu d'artifice").
const CANCEL = {
    pomme: ['terre', 'computer', 'ordinateur', 'iphone', 'ipad', 'mac', 'macbook', 'watch', 'entreprise'],
    souris: ['je', 'ordinateur', 'clic', 'cliquer', 'clavier'],
    chat: ['ligne', 'internet', 'message', 'messages', 'discuter'],
    lit: ['il', 'elle', 'on', 'qui'], livre: ['sterling', 'sterlings'],
    feu: ['artifice', 'rouge', 'vert', 'orange', 'tricolore'], terre: ['par', 'pomme', 'pommes', 'tremblement'],
    argent: ['medaille'], glace: ['miroir', 'patin', 'patiner', 'patinoire', 'hockey', 'lac'],
    eclair: ['chocolat', 'cafe', 'vanille', 'patisserie'], micro: ['ondes'], foudre: ['coup'],
    film: ['plastique', 'alimentaire'], portable: ['ordinateur', 'ordinateurs']
};

// Words that look like a plural of a listed word but are not ("nous avions" is we had, not planes).
const NOT = ['avions'];

module.exports = {TERMS, CANCEL, NOT};
