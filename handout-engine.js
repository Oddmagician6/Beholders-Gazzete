/* ============================================
   HANDOUT MAKER (F48): player handouts, page-free.
   Wanted posters, letters and sealed notes, bounty boards (up to 6 notices), shop
   price lists, guild request slips (F77, every printed word a field), broadsheets (F78, a town's own paper), cipher notes (F79, with an optional key sheet), decrees (F80, a town ruler's order, sealed), treasure maps (F81, a torn scrap with a drawn map, a clue, and a note on the back), tickets (F82: an invitation, a passage ticket, or a pass, 1–8 cards to a sheet), and tavern menus (F83, a chalkboard or parchment bill of fare). A handout is { t, ...fields }; HANDOUT_FIELDS says which fields each one
   has, handoutClean() trims anything (a save, a backup) to that shape, handoutSheetHtml()
   draws it in the parchment style of handouts.css (escaped, so typed text is safe), and
   handoutText() is the plain text for Copy.
   Filling from a roll: handoutFromSource(t, src) turns a rolled NPC, quest, or shop
   (replayed from its link by handoutSource()) into a handout. The extra words it adds
   (crime, reward, letter lines, other notices) roll from deriveSeed(source seed, t), so a
   link always fills the same handout. Coin amounts are gp numbers shown with formatCoins().
   Needs rng.js, coins.js, npc-data.js; quests need monsters-data.js, encounter-engine.js,
   quest-engine.js; shops need market-data.js, names-data.js, shop-engine.js; one-shots need
   oneshot-engine.js and the engines it lists (the Handout Maker loads them when a link names one).
   Towns need pantheon-engine.js, faction-engine.js, tavern-engine.js, town-engine.js, and classifieds.js for a
   broadsheet's small ads, with rumors.json in hoRumorList (loaded the same way). Sites need history-engine.js and site-engine.js;
   taverns need tavern-engine.js.
   The tables here are the Gazette's own.
   ============================================ */

const HANDOUT_TYPES = {
    wanted: { icon: '🪧', label: 'Wanted Poster' },
    letter: { icon: '✉️', label: 'Letter' },
    board: { icon: '📌', label: 'Bounty Board' },
    prices: { icon: '🏷️', label: 'Price List' },
    guild: { icon: '🧭', label: 'Guild Request' },
    paper: { icon: '📰', label: 'Broadsheet' },
    cipher: { icon: '🔐', label: 'Cipher Note' },
    decree: { icon: '📯', label: 'Decree' },
    map: { icon: '🗺️', label: 'Treasure Map' },
    ticket: { icon: '🎟️', label: 'Ticket or Pass' },
    menu: { icon: '🍺', label: 'Tavern Menu' }
};

// The woodcuts in img/woodcut/ a broadsheet's lead story and ads can carry, as [value, label] picker options.
const HANDOUT_WOODCUTS = [['', 'No picture'], ['rumor', 'Two gossips whispering'], ['monster-sighting', 'A farmer and a monster'],
    ['npc-of-the-day', 'A local face'], ['side-quest', 'A notice post'], ['magic-item', 'A glowing chest'], ['weather-vane', 'A dragon weather vane'],
    ['ad-wanted', 'A magnifying glass'], ['ad-for-sale', 'A loaded cart'], ['ad-lost', 'A lost leash'], ['ad-for-hire', 'A hand with a purse'],
    ['ad-display', 'A hanging shop sign'], ['paperboy', 'A goblin paperboy']];
const HANDOUT_AD_ARTS = [...HANDOUT_WOODCUTS.slice(7), ...HANDOUT_WOODCUTS.slice(1, 7), HANDOUT_WOODCUTS[0]];

// Wanted-poster sketches in img/wanted/, one per race and gender, as [value, label] picker options.
// A poster filled from an NPC picks theirs.
const HANDOUT_LIKENESSES = [['', 'None (an empty box)'], ...[
    ...['human', 'elf', 'dwarf', 'halfling', 'gnome', 'orc', 'tiefling', 'dragonborn', 'aasimar', 'half-elf', 'half-orc']
        .flatMap(r => ['male', 'female', 'nonbinary'].map(g => [r, g]))
].map(([r, g]) => [`${r}-${g}`, `${r.charAt(0).toUpperCase() + r.slice(1)}, ${g}`])];

const HANDOUT_SEALS = { red: '#8b1d1d', black: '#26211c', green: '#2f5a35', blue: '#24406b', gold: '#a37c1c' };
const HANDOUT_SEAL_OPTIONS = [['red', 'Red wax'], ['black', 'Black wax'], ['green', 'Green wax'], ['blue', 'Blue wax'], ['gold', 'Gold wax'], ['', 'No seal']];

// k: field, label, max: length, area: a textarea, gp: a coin amount, check: a tick box,
// options: [value, label] pairs for a picker (the first is the default); named: the fields
// whose text names a picker's options on the form (the guild's grades).
// keep: the sheet's own wording (a guild's name, labels, grades), which a roll or a link leaves as you set it;
// more: it sits in the form's folded "Labels and wording" part.
const HANDOUT_FIELDS = {
    wanted: [
        { k: 'terms', label: 'Wanted', options: [['Dead or Alive', 'Dead or Alive'], ['Alive', 'Alive'], ['Alive, Preferably', 'Alive, preferably'], ['For Questioning', 'For questioning'], ['', '(nothing)']] },
        { k: 'name', label: 'Name', max: 60 },
        { k: 'alias', label: 'Also known as', max: 60 },
        { k: 'crime', label: 'For the crime of', max: 240, area: true },
        { k: 'look', label: 'Description', max: 400, area: true },
        { k: 'portrait', label: 'Leave a box for a portrait', check: true },
        { k: 'likeness', label: 'Sketch in the box', options: HANDOUT_LIKENESSES },
        { k: 'reward', label: 'Reward (gp)', gp: true },
        { k: 'paid', label: 'Reward note', max: 100 },
        { k: 'issuer', label: 'Issued by', max: 140 }
    ],
    letter: [
        { k: 'style', label: 'Style', options: [['letter', 'Letter (a full sheet)'], ['note', 'Sealed note (small)']] },
        { k: 'to', label: 'To', max: 100 },
        { k: 're', label: 'Re', max: 120 },
        { k: 'body', label: 'Letter', max: 2400, area: true, rows: 8 },
        { k: 'close', label: 'Sign-off', max: 60 },
        { k: 'from', label: 'Signed', max: 60 },
        { k: 'title', label: 'Under the name', max: 80 },
        { k: 'seal', label: 'Wax seal', options: HANDOUT_SEAL_OPTIONS }
    ],
    board: [
        { k: 'title', label: 'Board heading', max: 60 }
    ],
    prices: [
        { k: 'name', label: 'Shop name', max: 80 },
        { k: 'sub', label: 'Under the name', max: 120 },
        { k: 'note', label: 'Notice', max: 240, area: true },
        { k: 'foot', label: 'Small print', max: 160 }
    ],
    guild: [
        { k: 'name', label: 'Guild', max: 60, keep: true },
        { k: 'sub', label: 'Under the name', max: 90, keep: true },
        { k: 'no', label: 'Request number', max: 12 },
        { k: 'by', label: 'Filed by', max: 100 },
        { k: 'place', label: 'Place', max: 100 },
        { k: 'ask', label: 'The request', max: 900, area: true, rows: 6 },
        { k: 'stamp', label: 'Stamp (empty: no stamp)', max: 40, keep: true },
        { k: 'fee', label: 'Fee enclosed', max: 80 },
        { k: 'grade', label: 'Graded', options: [['', 'Not graded yet'], ['1', 'Grade 1'], ['2', 'Grade 2'], ['3', 'Grade 3'], ['4', 'Grade 4']],
            named: ['grade1', 'grade2', 'grade3', 'grade4'] },
        { k: 'c1', label: 'Clerk line 1', max: 40 },
        { k: 'c2', label: 'Clerk line 2', max: 40 },
        { k: 'c3', label: 'Clerk line 3', max: 40 },
        { k: 'c4', label: 'Clerk line 4', max: 40 },
        { k: 'noLabel', label: 'Number label', max: 30, keep: true, more: true },
        { k: 'byLabel', label: 'Filed-by label', max: 30, keep: true, more: true },
        { k: 'placeLabel', label: 'Place label', max: 30, keep: true, more: true },
        { k: 'askLabel', label: 'Request label', max: 90, keep: true, more: true },
        { k: 'feeLabel', label: 'Fee label', max: 30, keep: true, more: true },
        { k: 'gradeLabel', label: 'Grade label', max: 30, keep: true, more: true },
        { k: 'grade1', label: 'Grade 1', max: 20, keep: true, more: true },
        { k: 'grade2', label: 'Grade 2', max: 20, keep: true, more: true },
        { k: 'grade3', label: 'Grade 3', max: 20, keep: true, more: true },
        { k: 'grade4', label: 'Grade 4', max: 20, keep: true, more: true },
        { k: 'clerkLabel', label: 'Clerk block heading', max: 40, keep: true, more: true },
        { k: 'c1Label', label: 'Clerk line 1 label', max: 30, keep: true, more: true },
        { k: 'c2Label', label: 'Clerk line 2 label', max: 30, keep: true, more: true },
        { k: 'c3Label', label: 'Clerk line 3 label', max: 30, keep: true, more: true },
        { k: 'c4Label', label: 'Clerk line 4 label', max: 30, keep: true, more: true },
        { k: 'foot', label: 'Small print', max: 200, area: true, rows: 2, keep: true, more: true }
    ],
    // late: on the form after the stories (the ads).
    paper: [
        { k: 'name', label: 'Paper name', max: 70 },
        { k: 'motto', label: 'Motto', max: 120 },
        { k: 'dateline', label: 'Dateline', max: 100 },
        { k: 'price', label: 'Price', max: 40 },
        { k: 'cols', label: 'Columns', options: [['3', 'Three columns'], ['2', 'Two columns']], keep: true },
        { k: 'ears', label: 'Pictures beside the name', check: true, keep: true },
        { k: 'leadHead', label: 'Lead story headline', max: 110 },
        { k: 'leadText', label: 'Lead story', max: 1800, area: true, rows: 8 },
        { k: 'leadArt', label: 'Lead story picture', options: HANDOUT_WOODCUTS },
        { k: 'ad1Head', label: 'Ad 1 heading', max: 70, late: true },
        { k: 'ad1Text', label: 'Ad 1 text', max: 320, area: true, late: true },
        { k: 'ad1By', label: 'Ad 1 contact', max: 90, late: true },
        { k: 'ad1Art', label: 'Ad 1 picture', options: HANDOUT_AD_ARTS, late: true },
        { k: 'ad2Head', label: 'Ad 2 heading', max: 70, late: true },
        { k: 'ad2Text', label: 'Ad 2 text', max: 320, area: true, late: true },
        { k: 'ad2By', label: 'Ad 2 contact', max: 90, late: true },
        { k: 'ad2Art', label: 'Ad 2 picture', options: HANDOUT_AD_ARTS, late: true },
        { k: 'adsLabel', label: 'Ads heading', max: 50, keep: true, more: true }
    ],
    // F79: the plain message, coded on the sheet; head, hint, and sign print as typed.
    cipher: [
        { k: 'head', label: 'Top line (not coded)', max: 80 },
        { k: 'msg', label: 'The message, in plain words', max: 600, area: true, rows: 5 },
        { k: 'code', label: 'Cipher', options: [['caesar', 'Letter shift (Caesar)'], ['keyword', 'Keyword alphabet'], ['runes', 'Runes'], ['pigpen', 'Pigpen grid'], ['mirror', 'Mirror writing']] },
        { k: 'shift', label: 'Letter shift: each letter moves on by', options: Array.from({ length: 25 }, (_, i) => [String(i + 1), String(i + 1)]) },
        { k: 'keyword', label: 'Keyword (for the keyword alphabet)', max: 26 },
        { k: 'groups', label: 'Write the code in blocks of five', check: true },
        { k: 'hint', label: 'Hint (not coded)', max: 160 },
        { k: 'sign', label: 'Signed (not coded)', max: 60 },
        { k: 'key', label: '🗝️ Print the key (a second sheet, for you)', check: true, keep: true },
        { k: 'keyLabel', label: 'Key sheet heading', max: 60, keep: true, more: true },
        { k: 'plainLabel', label: 'Above the plain message', max: 60, keep: true, more: true }
    ],
    // F80: a ruler's public order, under the letter's wax seal (its initial from the signature) and a ribbon.
    decree: [
        { k: 'head', label: 'Heading', max: 50 },
        { k: 'issuer', label: 'Issued by', max: 80 },
        { k: 'title', label: 'Their title', max: 140 },
        { k: 'subject', label: 'Concerning', max: 90 },
        { k: 'text', label: 'The decree', max: 1500, area: true, rows: 7 },
        { k: 'penalty', label: 'Penalty', max: 240, area: true, rows: 2 },
        { k: 'date', label: 'Given (when and where)', max: 160 },
        { k: 'sign', label: 'Signed', max: 60 },
        { k: 'seal', label: 'Wax seal', options: HANDOUT_SEAL_OPTIONS },
        { k: 'ribbon', label: 'A ribbon under the seal', check: true },
        { k: 'foot', label: 'Small print', max: 200 },
        { k: 'byLabel', label: 'Above the name', max: 40, keep: true, more: true }
    ],
    // F81: a torn scrap with a drawing (its shape numbered, so a link redraws it), three landmarks, an X, a clue,
    // and a note on its back (a second panel).
    map: [
        { k: 'head', label: 'Top line', max: 60 },
        { k: 'drawing', label: 'Drawing', options: [['dungeon', 'A dungeon corner'], ['coast', 'A stretch of coast'], ['', 'No drawing']] },
        { k: 'shape', label: 'Which drawing', options: Array.from({ length: 40 }, (_, i) => [String(i + 1), `Drawing ${i + 1}`]) },
        { k: 'mark1', label: 'Landmark 1 (the way in)', max: 28 },
        { k: 'mark2', label: 'Landmark 2 (on the way)', max: 28 },
        { k: 'mark3', label: 'Landmark 3 (by the X)', max: 28 },
        { k: 'x', label: 'X marks the spot', check: true },
        { k: 'compass', label: 'A compass star', check: true, keep: true },
        { k: 'clue', label: 'The clue', max: 300, area: true, rows: 3 },
        { k: 'back', label: 'A note on the back (a second panel)', check: true },
        { k: 'backText', label: 'The note on the back', max: 700, area: true, rows: 5 },
        { k: 'backSign', label: 'Signed', max: 60 },
        { k: 'backLabel', label: 'Above the note on the back', max: 40, keep: true, more: true }
    ],
    // F82: a small card, printed 1–8 to a sheet. The kind sets its look (and a blank one's labels); its lines
    // are a list of label and fill-in pairs, so every word on it is yours. late: on the form after the lines.
    ticket: [
        { k: 'style', label: 'Kind of card', options: [['invite', 'An invitation'], ['passage', 'A passage ticket'], ['pass', 'A pass or writ']] },
        { k: 'copies', label: 'Copies on the sheet', options: Array.from({ length: 8 }, (_, i) => [String(i + 1), String(i + 1)]), keep: true },
        { k: 'head', label: 'Top line', max: 60 },
        { k: 'title', label: 'Big line', max: 70 },
        { k: 'text', label: 'Wording', max: 280, area: true, rows: 3 },
        { k: 'no', label: 'Number', max: 12, late: true },
        { k: 'stub', label: 'A tear-off stub with the number', check: true, late: true },
        { k: 'sign', label: 'Signed', max: 60, late: true },
        { k: 'seal', label: 'Wax seal', options: HANDOUT_SEAL_OPTIONS, late: true },
        { k: 'foot', label: 'Small print', max: 140, late: true },
        { k: 'noLabel', label: 'Number label', max: 20, keep: true, more: true }
    ],
    // F83: a tavern's bill of fare. Its lines are a list (each in the food, drink, or rooms part); the parts'
    // headings, the house rules' heading, and the host's label are the sheet's own wording.
    menu: [
        { k: 'look', label: 'Look', options: [['chalk', 'A chalkboard'], ['parchment', 'Parchment']], keep: true },
        { k: 'name', label: 'Tavern name', max: 80 },
        { k: 'sign', label: 'Under the name', max: 120 },
        { k: 'note', label: 'Chalked at the top', max: 240, area: true, rows: 2 },
        { k: 'rules', label: 'House rules (one a line)', max: 400, area: true, rows: 3, late: true },
        { k: 'keeper', label: 'Your host', max: 80, late: true },
        { k: 'foot', label: 'Small print', max: 140, late: true },
        { k: 'foodLabel', label: 'Food heading', max: 30, keep: true, more: true },
        { k: 'drinkLabel', label: 'Drink heading', max: 30, keep: true, more: true },
        { k: 'roomLabel', label: 'Rooms heading', max: 30, keep: true, more: true },
        { k: 'rulesLabel', label: 'House rules heading', max: 30, keep: true, more: true },
        { k: 'keeperLabel', label: 'Host label', max: 30, keep: true, more: true }
    ]
};

// A tavern menu's own wording (F83): the headings of its parts and the host's label.
const HANDOUT_MENU_WORDS = { foodLabel: 'Food', drinkLabel: 'Drink', roomLabel: 'Rooms, by the night', rulesLabel: 'House rules', keeperLabel: 'Your host' };
const HANDOUT_MENU_PARTS = [['food', 'Food'], ['drink', 'Drink'], ['room', 'Rooms']];

// The guild slip's wording as the user's sample has it (The Lodestar Company of Sevenquays, from the
// user's own one-shot world; newsroom/lore.json). Every word is a field, so a DM can rename any of it.
const HANDOUT_GUILD_WORDS = {
    name: 'The Lodestar Company', sub: 'Sevenquays · Request for Service', stamp: 'Fee held on completion',
    noLabel: 'Request No.', byLabel: 'Filed by', placeLabel: 'Place', askLabel: 'Nature of the request, in the client\'s own words',
    feeLabel: 'Fee enclosed', gradeLabel: 'Graded', grade1: 'Copper', grade2: 'Silver', grade3: 'Gold', grade4: 'Sealed',
    clerkLabel: 'For the clerk', c1Label: 'Taken by', c2Label: 'Posted', c3Label: 'Report filed', c4Label: 'Re-graded',
    foot: 'Post to the board of its grade. The Company considers every request properly filed.'
};

// The repeating parts: a board's notices and a price list's items.
const HANDOUT_LISTS = {
    board: { key: 'notices', min: 1, max: 6, add: '➕ Add a Notice', one: 'Notice', fields: [
        { k: 'head', label: 'Heading', max: 70 },
        { k: 'text', label: 'Notice', max: 320, area: true },
        { k: 'reward', label: 'Reward (gp)', gp: true },
        { k: 'contact', label: 'Contact', max: 90 }
    ] },
    prices: { key: 'items', min: 1, max: 30, add: '➕ Add an Item', one: 'Item', fields: [
        { k: 'name', label: 'Item', max: 70 },
        { k: 'price', label: 'Price (gp)', gp: true },
        { k: 'note', label: 'Note', max: 40 }
    ] },
    paper: { key: 'stories', min: 1, max: 4, add: '➕ Add a Story', one: 'Story', fields: [
        { k: 'head', label: 'Headline', max: 80 },
        { k: 'text', label: 'Story', max: 600, area: true }
    ] },
    ticket: { key: 'lines', min: 1, max: 6, add: '➕ Add a Line', one: 'Line', fields: [
        { k: 'label', label: 'Label', max: 24 },
        { k: 'text', label: 'Filled in (empty: a line to write on)', max: 90 }
    ] },
    menu: { key: 'items', min: 1, max: 30, add: '➕ Add a Line', one: 'Line', fields: [
        { k: 'name', label: 'Dish, drink, or room', max: 90 },
        { k: 'price', label: 'Price (gp)', gp: true },
        { k: 'part', label: 'Goes under', options: HANDOUT_MENU_PARTS },
        { k: 'note', label: 'Note', max: 40 }
    ] }
};

const HANDOUT_GP_MAX = 10000000;
const HANDOUT_SRC_MAX = 2000;

function hoEsc(text) {
    return String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const hoCap = s => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);

// ── Shape ─────────────────────────────────────────────────
function hoField(f, v) {
    if (f.check) return v === true;
    if (f.gp) {
        // A number or the text of one only (an object with no toString would throw); rounded to the copper half up.
        const n = typeof v === 'number' || typeof v === 'string' ? gpToCp(v) / 100 : 0;
        return Number.isFinite(n) && n > 0 ? Math.min(HANDOUT_GP_MAX, n) : 0;
    }
    if (f.options) return f.options.some(([o]) => o === v) ? v : f.options[0][0];
    return typeof v === 'string' ? v.replace(/\r\n?/g, '\n').slice(0, f.max) : '';
}

function hoRow(fields, o) {
    o = o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    return Object.fromEntries(fields.map(f => [f.k, hoField(f, o[f.k])]));
}

// Any value -> a handout of type t with every field present and in range.
// src (the link it was filled from, a query string) is kept when it looks like one.
function handoutClean(t, o) {
    o = o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    const h = { t, ...hoRow(HANDOUT_FIELDS[t], o) };
    const list = HANDOUT_LISTS[t];
    if (list) {
        const rows = Array.isArray(o[list.key]) ? o[list.key].slice(0, list.max).map(r => hoRow(list.fields, r)) : [];
        while (rows.length < list.min) rows.push(hoRow(list.fields, {}));
        h[list.key] = rows;
    }
    // An NPC with all its parts locked and a long given name and role makes a link of about 850 characters.
    if (typeof o.src === 'string' && o.src.length <= HANDOUT_SRC_MAX && /^[\w.=&%+*-]*$/.test(o.src)) h.src = o.src;
    return h;
}

// An empty handout, with the friendly defaults a blank one starts from.
function handoutBlank(t) {
    const start = {
        wanted: { terms: 'Dead or Alive', portrait: true, issuer: 'By order of the Watch' },
        letter: { close: 'Yours,', seal: 'red' },
        board: { title: 'Notices & Bounties' },
        prices: { foot: 'Prices change with the market bell.' },
        guild: HANDOUT_GUILD_WORDS,
        paper: { name: 'The Town Crier', price: 'One copper', cols: '3', ears: true, adsLabel: 'Notices & Advertisements' },
        cipher: { code: 'caesar', shift: '3', keyLabel: 'The key (for the DM)', plainLabel: 'The message reads' },
        decree: { head: 'Proclamation', seal: 'red', ribbon: true, byLabel: 'By order of' },
        map: { drawing: 'dungeon', shape: '1', x: true, compass: true, backLabel: 'On the back' },
        ticket: hoTicketStart('invite'),
        menu: { look: 'chalk', ...HANDOUT_MENU_WORDS, foot: 'No credit. Not even for heroes.',
            items: HANDOUT_MENU_PARTS.map(([part]) => ({ part })) }
    }[t];
    return handoutClean(t, start);
}

// A blank ticket of one kind: its top line, its labels with nothing filled in, and its small print.
const HANDOUT_TICKET_STARTS = {
    invite: { head: 'You Are Invited', lines: ['When', 'Where', 'Dress', 'Reply to'], seal: 'red', stub: false, foot: 'Admits the bearer and one guest.' },
    passage: { head: 'Passage Ticket', lines: ['From', 'To', 'Departs', 'Berth', 'Fare'], seal: '', stub: true, foot: 'Not transferable. Keep it until journey\'s end.' },
    pass: { head: 'Writ of Passage', lines: ['Bearer', 'May enter', 'Good until'], seal: 'red', stub: false, foot: 'To be shown on demand to any officer of the watch.' }
};
function hoTicketStart(style) {
    const s = HANDOUT_TICKET_STARTS[style] || HANDOUT_TICKET_STARTS.invite;
    return { style: HANDOUT_TICKET_STARTS[style] ? style : 'invite', copies: '4', ...s, lines: s.lines.map(label => ({ label, text: '' })), noLabel: 'No.' };
}

// ── Sources: a rolled NPC, quest, or shop, replayed from its link ──
// from -> the handouts it can fill (the first is where its "Make a Handout" link lands)
// and the URL keys its link uses besides the seed.
// text: keys that take one free-text value (a given name, a shop's sign), checked again by the roll that reads them.
// long: keys whose value may run past 40 characters (a one-shot's kept parts, an article id).
const HANDOUT_SOURCES = {
    npc: { icon: '🎭', label: 'NPC', fills: ['wanted', 'letter'], keys: ['race', 'profession', 'age', 'gender', 'cls', 'level', 'lock', 'world'], text: ['name', 'role', 'faith'], page: 'npc-generator' },
    quest: { icon: '📜', label: 'quest', fills: ['board', 'letter', 'guild', 'cipher', 'ticket'], keys: ['lvl', 'n', 'job', 'world', 'rules'], text: ['town'], page: 'toolbox?tab=quest' },
    // at: the market's 15-minute slot the price list was filled in (added when the link has none), so the
    // list reopens with the prices it was made with, as the shop showed them then.
    shop: { icon: '🏪', label: 'shop', fills: ['prices'], keys: ['type', 'wealth', 'at'], text: ['name'], page: 'shop' },
    // A One-Shot Generator adventure (its address: seed, level, party, len, tone, kind, set, art). Only the D&D page links here.
    oneshot: { icon: '🗺️', label: 'one-shot', fills: ['guild', 'cipher'], keys: ['level', 'party', 'len', 'tone', 'kind', 'set', 'art', 'rules'], text: [], long: ['set', 'art'], page: 'dnd-one-shot-generator' },
    // A Worldbuilder town (F78): the Town tab's own keys, its linked pantheon's, and its continent's (kept only for the
    // link back), plus gov=, the rule a continent's realm gave it (rollTown's opts.govs), so no continent needs rolling here.
    town: { icon: '🏘️', label: 'town', fills: ['paper', 'decree', 'ticket'], keys: ['size', 'setting', 'wealth', 'world', 'gov', 'gods', 'gsize', 'gshape', 'gnaming', 'gworld',
        'cont', 'csize', 'cland', 'cnat', 'ctown'], text: [], page: 'worldbuilder?tab=town' },
    // A Worldbuilder site (F81): the Sites tab's own keys (hold= is who should hold it, from the Continent's lairs).
    site: { icon: '🏚️', label: 'site', fills: ['map'], keys: ['kind', 'size', 'level', 'party', 'hold', 'rules'], text: [], page: 'worldbuilder?tab=sites' },
    // A Toolbox tavern (F83): the Tavern tab's keys (its name= and town= are free text), plus at=, the market slot
    // its menu was priced in, as a shop's price list has.
    tavern: { icon: '🍺', label: 'tavern', fills: ['menu'], keys: ['q', 'world', 'rumor', 'rules', 'at'], text: ['name', 'town'], page: 'toolbox?tab=tavern' }
};

// rumors.json's rumors, which a town's rumors are draws into (the Handout Maker fetches them before it replays a town link).
const hoRumorList = [];

// The article campaign blocks a one-shot link's art= names, by id, as osArticleGiven made them
// (the Handout Maker fetches them before it replays the link; one missing rolls as the One-Shot page does offline).
const hoOneShotGiven = {};

// The market slot a shop's price list reads: the link's at=, else now's.
function hoMarketSlot(v) {
    const n = /^\d{1,9}$/.test(v || '') ? Number(v) : NaN;
    return n > 0 ? n : Math.floor(Date.now() / MARKET_SLOT_MS);
}

// A free-text link value: one line, no markup, at most 80 characters, or ''.
function hoTextParam(v) {
    v = typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim() : '';
    return v.length <= 80 ? v : '';
}

// URLSearchParams -> { from, seed, query } with the source's own keys only, or null.
// query is the canonical link (from=…&seed=…&…), which a filled handout keeps as src.
function handoutSourceParams(p) {
    const from = p.get('from'), def = Object.hasOwn(HANDOUT_SOURCES, from) ? HANDOUT_SOURCES[from] : null, seed = parseSeed(p.get('seed'));
    if (!def || !seed) return null;
    const q = new URLSearchParams({ from, seed });
    def.keys.forEach(k => k !== 'at' && p.getAll(k).slice(0, NPC_PARTS.length).forEach(v => {
        if (def.long && def.long.includes(k) ? /^[\w.,-]{1,300}$/.test(v) : /^[\w.-]{1,40}$/.test(v)) q.append(k, v);
    }));
    def.text.forEach(k => { const v = hoTextParam(p.get(k)); if (v) q.set(k, v); });
    if (def.keys.includes('at')) q.set('at', hoMarketSlot(p.get('at')));
    return { from, seed, p: q, query: q.toString() };
}

const hoPick = (v, list, def = 'random') => list.includes(v) ? v : def;
// A select of 1..max read the way setFieldValue reads it: the option's exact value, else the default.
const hoOption = (v, max, def) => /^[1-9]\d?$/.test(v || '') && +v <= max ? +v : def;

// The roll a source names: { from, seed, query, npc | quest | shop, title }, or null.
function handoutSource(src) {
    if (!src) return null;
    const p = src.p;
    try {
        if (src.from === 'npc') {
            const fields = {
                race: hoPick(p.get('race'), NPC_RACES), profession: hoPick(p.get('profession'), Object.keys(npcData.professions)),
                age: hoPick(p.get('age'), NPC_AGE_BUCKETS), gender: hoPick(p.get('gender'), NPC_GENDERS),
                name: p.get('name'), role: p.get('role'), world: p.get('world'), faith: p.get('faith')
            };
            const pinned = Object.fromEntries(p.getAll('lock').map(t => parseNpcLock(t)).filter(Boolean));
            const npc = rollNpcPinned(fields, src.seed, pinned);
            return { ...src, npc, title: npc.name };
        }
        if (src.from === 'quest') {
            const job = p.get('job');
            const quest = rollQuest(src.seed, {
                // The Quest tab's own choices (level 1-20, party of 1-8, as written there): "05" or "1e1" falls back
                // to its defaults there, so it does here too, and the handout matches its source link (B977).
                level: hoOption(p.get('lvl'), 20, 3), size: hoOption(p.get('n'), 8, 4),
                job: Object.hasOwn(QUEST_JOBS, job) ? job : 'random', world: p.get('world')
            });
            // The Worldbuilder town a Realms job is near (the Quest tab's town=, B537), in place of the rolled city.
            const town = npcGiven(p.get('town'));
            if (quest.realms && town) quest.realms = { ...quest.realms, city: town };
            return { ...src, quest, title: quest.title };
        }
        if (src.from === 'shop') {
            const opts = { type: hoPick(p.get('type'), Object.keys(SHOP_TYPES)), wealth: hoPick(p.get('wealth'), Object.keys(SHOP_WEALTH)) };
            const shop = { ...withSeed(src.seed, () => rollShop({ ...opts, seed: src.seed })), seed: src.seed };
            const sign = p.get('name');   // the shop page's own sign (?name=, at most 60 characters)
            if (sign && sign.length <= 60) shop.name = sign;
            shop.at = hoMarketSlot(p.get('at'));
            return { ...src, shop, title: shop.name };
        }
        if (src.from === 'oneshot') {
            if (typeof rollOneShot !== 'function') return null;
            // As the One-Shot page reads its own address (osFromUrl).
            const { set, pin } = osParseSet(p.get('set'));
            const art = p.get('art'), len = p.get('len'), tone = p.get('tone'), kind = p.get('kind');
            const oneshot = rollOneShot(src.seed, {
                level: p.get('level') ? osClamp(p.get('level'), 1, 20, 3) : 3, party: p.get('party') ? osClamp(p.get('party'), 1, 8, 4) : 4,
                length: Object.hasOwn(OS_LENGTHS, len) ? len : 'standard', tone: Object.hasOwn(OS_TONES, tone) ? tone : '',
                kind: Object.hasOwn(SITE_KINDS, kind) ? kind : '', given: art && Object.hasOwn(hoOneShotGiven, art) ? hoOneShotGiven[art] : null
            }, set, pin);
            return { ...src, oneshot, title: oneshot.title };
        }
        if (src.from === 'town') {
            if (typeof rollTown !== 'function') return null;
            // As the Town tab reads its address (applyTownUrl); rollTown rolls any option it doesn't know.
            const gov = p.get('gov'), gods = parseSeed(p.get('gods'));
            const town = rollTown(src.seed, { size: p.get('size'), setting: p.get('setting'), wealth: p.get('wealth'), world: p.get('world') === 'realms' ? 'realms' : '',
                govs: TOWN_GOVS.some(g => g.key === gov) ? [gov] : null });
            let pantheon = null;
            if (gods && typeof rollPantheon === 'function') {
                const g = { seed: gods };
                [['gsize', 'size'], ['gshape', 'shape'], ['gnaming', 'naming'], ['gworld', 'world']].forEach(([key, opt]) => { g[opt] = p.get(key) || 'random'; });
                pantheon = rollPantheon(gods, g);
            }
            return { ...src, town, ctx: { factions: townFactions(town), pantheon, realm: null }, title: town.name };
        }
        if (src.from === 'site') {
            if (typeof rollSite !== 'function') return null;
            // As the Sites tab reads its address (applySiteUrl): rollSite takes any kind or size it knows and clamps the rest.
            const hold = p.get('hold'), kind = p.get('kind'), size = p.get('size');
            const site = rollSite(src.seed, { kind: Object.hasOwn(SITE_KINDS, kind) ? kind : '', size: Object.hasOwn(SITE_SIZES, size) ? size : '',
                level: hoOption(p.get('level'), 20, 3), party: hoOption(p.get('party'), 8, 4),
                bands: hold && Object.hasOwn(ENC_BAND_BY_KEY, hold) ? [hold] : null });
            return { ...src, site, title: site.name };
        }
        if (src.from === 'tavern') {
            if (typeof rollTavern !== 'function') return null;
            // As the Tavern tab reads its address (applyTavUrl): a quality it doesn't know rolls one.
            const tavern = rollTavern(src.seed, { quality: p.get('q') || '', world: p.get('world') === 'realms' ? 'realms' : '' });
            const name = npcGiven(p.get('name')), town = npcGiven(p.get('town'));
            if (tavern.realms && town) tavern.realms = { ...tavern.realms, city: town };
            if (name) tavern.name = name;
            tavern.at = hoMarketSlot(p.get('at'));
            return { ...src, tavern, title: tavern.name };
        }
    } catch (e) {
        return null;
    }
    return null;
}

// The roll's own page, opened on the same roll.
function handoutSourceLink(src) {
    const q = new URLSearchParams(src.p);
    q.delete('from');
    q.delete('at');   // the shop page shows today's prices
    q.delete('gov');  // the Town tab takes its rule from the continent (cont=…) instead
    const page = HANDOUT_SOURCES[src.from].page;
    return page + (page.includes('?') ? '&' : '?') + q.toString();
}

// ── Tables ────────────────────────────────────────────────
// [crime, tier]: tier 1 pays pocket money, 3 pays a fortune.
const HANDOUT_CRIMES = [
    ['Highway robbery on the north road', 2], ['Horse theft (three horses, one of them the magistrate\'s)', 2],
    ['Counterfeiting coin, badly', 2], ['Arson. The granary. Twice.', 3], ['Smuggling owlbear cubs in hatboxes', 2],
    ['Selling "dragon eggs" that hatched into chickens', 1], ['Forging writs of passage and one marriage certificate', 2],
    ['Stealing the temple bell', 2], ['Impersonating a member of the Watch', 2], ['Poaching in the baron\'s woods', 1],
    ['Unlicensed necromancy in a residential district', 3], ['Murder on the Mill Road', 3], ['Breaking out of the town gaol', 2],
    ['Cheating at cards with a fifth ace', 1], ['Desertion from the militia, with the militia\'s payroll', 3],
    ['Selling potions of healing that were mostly pond water', 1], ['Grave robbing', 2], ['Kidnapping a merchant\'s heir', 3],
    ['Releasing the menagerie\'s animals "as a statement"', 1], ['Treason against the crown', 3], ['Piracy on the river', 3],
    ['Assault on a tax collector (cheered by onlookers)', 1], ['Running an unlicensed fighting pit', 2],
    ['Theft of a wizard\'s spellbook', 3], ['Burglary of the guildhall', 2], ['Extortion of the market stalls', 2],
    ['Poisoning the well at the crossroads', 3], ['Pickpocketing at the harvest fair', 1], ['Bribing a judge, and then robbing him', 2],
    ['Selling maps to treasure that does not exist', 1], ['Summoning something in the cellar of the Crooked Lantern', 3],
    ['Stealing the mayor\'s prize pig', 1], ['Hiring out as a bodyguard and then guarding nobody', 1],
    ['Vandalizing the statue of the town founder', 1], ['Waylaying pilgrims on the old pilgrim road', 2],
    ['Black-market trade in cursed goods', 2], ['Spying for a foreign power', 3], ['Leading a jailbreak', 3],
    ['Insulting a noble in verse, in public, at length', 1], ['Theft from the temple poor box', 1]
];
const HANDOUT_REWARDS = { 1: [5, 10, 12.5, 15, 20, 25, 30, 40], 2: [50, 75, 100, 120, 150, 200, 250], 3: [300, 400, 500, 750, 1000, 1500, 2500] };
const HANDOUT_ISSUERS = [
    'By order of the Captain of the Watch', 'By order of the Magistrate\'s Court', 'By order of the Town Council',
    'By authority of the Baron, his seal attached', 'Posted by the Merchants\' Guild', 'By order of the Harbormaster',
    'Posted by the Temple, with the gods watching', 'By decree of the Sheriff of the shire', 'By order of the Road Wardens',
    'Posted by a private party who prefers not to be named'
];
const HANDOUT_PAID = [
    'Paid on delivery to the Watch House.', 'Paid in full at the Magistrate\'s office. Bring the prisoner, not just the head.',
    'Half again if taken alive.', 'Paid on proof. Ears are not proof.', 'Collect from the sheriff, weekdays before noon.',
    'Paid in coin, no questions asked.', 'No reward for information already known.', 'Paid at the town hall, after the paperwork.'
];

const HANDOUT_LETTER_TO = [
    'To the adventurers lodging upstairs', 'To whoever finds this', 'To the bearer of this letter', 'To the brave and the broke',
    'To the party with the loud dwarf', 'To you, the one reading this', 'To the hired swords at the corner table', 'To my new friends'
];
const HANDOUT_LETTER_OPEN = [
    'I will be brief, as the matter is pressing.', 'Forgive the plain paper. The good stationery would draw attention.',
    'We have not met, but I know your reputation, or at least the version of it told in taverns.',
    'I am not in the habit of writing to strangers, so you will understand how desperate I am.',
    'Read this somewhere private.', 'I write in haste and in poor light, so forgive the hand.',
    'A friend of a friend says you can be trusted. I hope they are a better judge than they are a friend.'
];
const HANDOUT_LETTER_ASK = [
    'I am told you solve problems for coin. I have a problem, and I have coin.',
    'I cannot go to the Watch with this. I am coming to you instead.',
    'I need help, discreetly and soon.', 'There is work in it for you, and pay to match.',
    'You will want to hear the rest in person.', 'I would sooner ask anyone else, but there is no one else.'
];
const HANDOUT_LETTER_END = [
    'Burn this after reading. I mean it.', 'Come alone, or at least come quietly.', 'Tell no one you had this from me.',
    'If you are not interested, forget you read this.', 'I will know you by the look of you. Do not be late.',
    'Ask for me by name, and only by name.'
];
const HANDOUT_LETTER_CLOSE = ['Yours,', 'Yours in haste,', 'With hope,', 'Sincerely,', 'Your servant,', 'Until we meet,', 'In confidence,'];

// Small public notices that fill out a board between the jobs.
const HANDOUT_FILLER_NOTICES = [
    { head: 'Lost: One Cat', text: 'Grey, answers to Biscuit, does not answer to Biscuit. Last seen chasing a mimic.', reward: 1, contact: 'Ask at the bakery' },
    { head: 'Room to Let', text: 'Clean, dry, only slightly haunted. Breakfast included. Ghost not included in breakfast.', reward: 0, contact: 'Widow Harrow, Tallow Lane' },
    { head: 'Found: One Boot', text: 'Left foot. Still warm. Owner may collect it from the well, where the rest of them was not.', reward: 0, contact: 'The Watch House' },
    { head: 'Apprentice Wanted', text: 'Alchemist seeks apprentice. Must have eyebrows to spare.', reward: 0, contact: 'The green door on Kiln Street' },
    { head: 'Notice of Toll', text: 'The bridge toll is now 2 cp a head, 5 cp a cart, and 1 sp for anything with more than four legs.', reward: 0, contact: 'By order of the Bridgewarden' },
    { head: 'Choir Practice', text: 'The temple choir meets at dusk. Tone-deaf welcome. Bards discouraged.', reward: 0, contact: 'Brother Aldous' },
    { head: 'Stolen: Prize Turnip', text: 'Weighed a full stone. Has sentimental value. Questions will be asked.', reward: 2, contact: 'Farmer Gudrun, east field' },
    { head: 'For Sale: Cart', text: 'One cart, three wheels. The fourth wheel is negotiable.', reward: 0, contact: 'Ask for Pell at the stables' },
    { head: 'Missing Dog', text: 'Brown, friendly, the size of a pony. Do not let it lick you. Ask why later.', reward: 5, contact: 'The tanner\'s yard' },
    { head: 'Wrestling Tonight', text: 'Beat the Ox and win a purse. Healers on hand. Most nights.', reward: 0, contact: 'The Bent Nail, back room' },
    { head: 'Curfew', text: 'No one on the streets after the second bell, by order of the Watch. Yes, that means you.', reward: 0, contact: 'The Watch Captain' },
    { head: 'Lessons Offered', text: 'Swordplay, letters, and sums. Swordplay extra on Tuesdays.', reward: 0, contact: 'Master Ilse, by the fountain' },
    { head: 'Lost: Spectacles', text: 'Wire rims, cracked lens. Owner cannot read this notice. Please read it to him.', reward: 1, contact: 'The scribe\'s stall' },
    { head: 'Warning', text: 'Do not feed the geese by the mill. Do not look the geese in the eye. Do not go near the mill.', reward: 0, contact: 'A concerned citizen' }
];
const HANDOUT_BOARD_TITLES = ['Notices & Bounties', 'Help Wanted', 'Town Notice Board', 'Work for Willing Hands', 'Public Notices', 'Jobs Going'];
// Jobs fit to pin up in public (no stealing or sabotage on the town board).
const HANDOUT_PUBLIC_JOBS = ['fetch', 'escort', 'hunt', 'rescue', 'deliver', 'investigate', 'clear', 'guard', 'collect', 'parley', 'scout', 'bounty', 'cleanse'];
const HANDOUT_SHOP_FOOT = [
    'No credit. No exceptions. No, not even for heroes.', 'Prices change with the market bell.', 'You break it, you bought it, at double.',
    'Haggling welcome. Winning not guaranteed.', 'No refunds on anything that has been cursed, eaten, or set on fire.',
    'Payment in coin only. Teeth, scales, and promises are not coin.'
];

// ── Guild request slips (F77) ──
// A client's plea starts with one of these and ends with one of the closes.
const HANDOUT_GUILD_OPEN = [
    'I don\'t write much, so I\'ll be plain.', 'Begging your pardon for the hand. The clerk said my own words would do.',
    'Nobody else will listen, so I\'m writing it down for you.', 'I was told you take any job if the fee is honest. Mine is.',
    'I\'ve stood at this counter an hour working out how to put it.', 'The short of it is this.',
    'My neighbor says you\'re the people for this. I hope she\'s right.', 'I\'d rather not be asking, but here I am.',
    'Please read this all the way through. It gets worse at the end.', 'I can\'t say all of it here. What I can say is this.'
];
const HANDOUT_GUILD_ASK = ['Please', 'I need someone to', 'We need someone to', 'Send somebody to', 'I\'m asking you to'];
// Before a one-shot's "<villain> dealt with and <item> brought back from <site>".
const HANDOUT_GUILD_WANT = ['I need', 'I want', 'We need', 'All I ask is', 'I\'m paying to have'];
const HANDOUT_GUILD_CLOSE = [
    'Fee enclosed. It is what I have.', 'Please send someone soon.', 'Please send someone. Anyone.', 'I\'ll be waiting by the door.',
    'I can find a little more when it\'s done.', 'Send someone who can keep quiet about it.', 'I\'ve paid in full. Please don\'t make me regret it.',
    'Ask for me at the counter. They know my face by now.', 'Whoever comes, tell them to hurry.', 'I\'ll pray for whoever takes it.'
];
// How the fee came in, by grade (1 Copper .. 4 Sealed): '' is just the sum.
const HANDOUT_GUILD_FEE = {
    1: [', mostly in copper', ', in a knotted sock', ', counted out twice', ', in a jam jar', ', some of it in buttons', ''],
    2: [', in silver', ', in a leather purse', ', short two silver', ''],
    3: [', in gold', ', half now, half on return', ', by banker\'s note', ''],
    4: [', in a sealed purse', ', by sealed draft', ', unopened and uncounted', '']
};
// The grade a fee earns: under 100 gp Copper, under 1,000 Silver, under 10,000 Gold, then Sealed.
const hoGuildGrade = gp => gp < 100 ? '1' : gp < 1000 ? '2' : gp < 10000 ? '3' : '4';
// A line to follow other words: no closing stop, and a small first letter unless it opens with a name.
function hoLower(s, names = []) {
    s = String(s || '').trim();
    return names.some(n => n && s.startsWith(n)) ? s : s.replace(/^\p{Lu}(?!\p{Lu})/u, c => c.toLowerCase());
}

// A client's job in their own voice: what they ask (whole sentences), then when, what happens if nobody
// comes, and a close. The client's own name in it reads "my" ("Sable's good name" -> "my good name").
// names: the names a line may start with, which keep their capital.
const hoStop = s => /[.!?]["”']?$/.test(s) ? s : s + '.';
function hoGuildPlea(ask, { client = '', names = [], deadline = '', stakes = '' } = {}) {
    const mine = s => client ? String(s || '').split(`${client}'s `).join('my ') : String(s || '');
    const lines = [randomArray(HANDOUT_GUILD_OPEN), mine(ask)];
    deadline = mine(deadline);
    // "No rush, but…" and "Whenever, but…" stand alone; "As the job says" adds nothing to the job.
    if (/^(no rush|whenever)/i.test(deadline)) lines.push(hoStop(deadline));
    else if (deadline && !/^as the job says/i.test(deadline)) lines.push(hoStop(`It has to be done ${hoLower(deadline, names)}`));
    if (stakes) lines.push(hoStop(`If nobody comes, ${hoLower(mine(stakes), names)}`));
    lines.push(randomArray(HANDOUT_GUILD_CLOSE));
    return lines.join(' ');
}

// ── Broadsheets (F78): a town's own paper ──
// The paper is "The <town> <one of these>".
const HANDOUT_PAPER_NAMES = ['Crier', 'Courier', 'Herald', 'Chronicle', 'Tidings', 'Bell', 'Lantern', 'Post', 'Intelligencer', 'Broadsheet',
    'Weekly', 'Messenger', 'Town Crier', 'Observer', 'Advertiser', 'Clarion'];
const HANDOUT_PAPER_MOTTOS = [
    'All the news the watch allows', 'Printed by candle, read by lamplight', 'Truth, rumor, and the price of grain',
    'If it happened here, we heard about it', 'Read it before your neighbor tells you', 'Fit for the tavern, the temple, and the privy',
    'Honest news at an honest price', 'We print what others only whisper', 'Every word checked twice, most of them once',
    'The news, and then some', 'Older than the town hall, and better kept', 'Spreading word since the first well was dug'
];
const HANDOUT_PAPER_DAYS = ['Market Day Edition', 'Morning Edition', 'Evening Edition', 'Holy Day Edition', 'Special Edition', 'Second Printing',
    'The Tenday\'s End', 'First of the Month'];
const HANDOUT_PAPER_PRICES = {
    poor: ['Half a copper', 'One copper, or a turnip', 'One copper', 'Free to anyone who can read it'],
    modest: ['One copper', 'Two coppers', 'One copper, two on holy days', 'Two coppers, and worth it'],
    prosperous: ['Five coppers', 'One silver', 'One silver, and worth every bit', 'Three coppers, gilt edges extra']
};
// The lead story's headline: {town}, {district}, {Leader} (the leader's title).
const HANDOUT_PAPER_HEADS = ['Trouble in {town}', 'Fear Grips {district}', 'Watch Baffled', 'What Is Happening in {district}?', '{Leader} Urges Calm',
    'Townsfolk Demand Answers', 'Nobody Is Talking', 'Strange Days in {town}', '{town} Holds Its Breath', 'Is Anyone Safe?',
    'Worse Than Last Week', 'The Talk of {town}'];
const HANDOUT_PAPER_QUOTES = [
    'I have lived here all my life and never seen the like', 'Somebody knows more than they are saying', 'I lock my door now. I never used to lock my door',
    'It is the worst thing to happen here since the flood', 'If the watch will not do something, somebody else will have to', 'My grandmother warned us about this',
    'I am not scared. I am just staying indoors', 'Mark my words, it will get worse before it gets better', 'Everyone has a theory, and they are all wrong but mine',
    'We need hired help, and we need it soon', 'I saw it with my own eyes, and I wish I had not', 'It is bad for business, and it is bad for sleep'
];
// What the town's leader did about it (after the leader's title and name).
const HANDOUT_PAPER_LEADER = [
    'has promised a full inquiry.', 'said there was no cause for alarm, from behind a locked door.', 'could not be reached for comment.',
    'has called a meeting, to be held as soon as somebody can find the key to the hall.', 'blamed outsiders, as is tradition.',
    'has posted a reward, the size of which is still being argued.', 'told this paper the matter is "in hand", and would not say whose.',
    'is said to be furious, and also asleep.', 'has asked every household to keep a lamp lit and a bucket full.'
];
// The lead story's last line: who to tell.
const HANDOUT_PAPER_CLOSE = [
    'Anyone who knows more is asked to speak to {who}.', '{Who} asks that anyone with information come forward.',
    'Readers with word of it should leave it with {who}.', 'Any able hands willing to look into it should see {who}.',
    'This paper will print more as soon as {who} tells us anything.'
];
// A rumor as a short item: its headline ({tavern}: the town's first tavern), and a line after it.
const HANDOUT_PAPER_RUMOR_HEADS = ['Overheard at {tavern}', 'Word on the Street', 'They Say', 'Heard at Market', 'Unconfirmed', 'Our Correspondent at the Bar',
    'Whispers', 'Is It True?'];
const HANDOUT_PAPER_RUMOR_TAILS = ['This paper could not confirm it.', 'Our source would not give a name.', 'The watch declined to comment.',
    'Make of it what you will.', 'We print it as we heard it.', 'Three people swore to it. Two of them were sober.', 'Readers who know better may write in.'];
const HANDOUT_PAPER_PIECES = {
    market: ['Market Day', 'At the Market', 'Bargains and Bunting'],
    peddler: ['The Peddler\'s Cart', 'When the Peddler Comes', 'Buying and Selling'],
    law: ['By Order', 'Mind the Law', 'A Reminder'],
    legend: ['From the Old Stories', 'As Grandmother Tells It', 'A Tale of {town}'],
    custom: ['Our Ways', 'For Visitors', 'Local Custom'],
    sight: ['Worth a Visit', 'Seen About Town', 'Do Not Miss']
};
const HANDOUT_PAPER_JOBS = ['Help Wanted', 'Capable Hands Wanted', 'Work Going', 'Brave Souls Wanted', 'Situation Vacant'];
// A lead story with one of these in it gets the monster woodcut.
const HANDOUT_PAPER_MONSTER = /dragon|beast|creature|monster|wol(f|ves)|rats|howl|sheep|livestock|troll|ogre|undead|ghost|spider|serpent|wyvern|thing in/i;

// Shuffled with rand(), so a seed deals it the same way.
function hoShuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
}

// A town's paper: the masthead, its trouble as the lead story, its rumors and other news as short items,
// and two ads (its quest as a job, then one of its shops or a classified). Runs inside a withSeed.
function hoPaperFromTown(tw, ctx) {
    const town = tw.name, paper = `The ${town} ${randomArray(HANDOUT_PAPER_NAMES)}`;
    const tavern = tw.taverns.length && typeof rollTavern === 'function' ? townTavern(tw.taverns[0]).name : '';
    const district = tw.districts[Math.floor(tw.trouble.district * tw.districts.length)].name;
    const leader = `${tw.leader.title} ${tw.leader.npc.name}`;
    // Headline case for the district, which always sits mid-headline: "the hamlet" -> "the Hamlet", small words kept small.
    const headCase = s => s.split(' ').map(w => /^(of|the|and|by|on|in|at|a)$/.test(w) ? w : hoCap(w)).join(' ');
    const fill = s => s.replace(/\{town\}/g, town).replace(/\{district\}/g, headCase(district)).replace(/\{Leader\}/g, tw.leader.title)
        .replace(/\{tavern\}/g, tavern);
    // Quoted: anyone in town but whoever is behind the trouble.
    const behind = Math.floor(tw.trouble.person * tw.people.length);
    const others = tw.people.filter((p, i) => i !== behind);
    const who = randomArray(others.length ? others : tw.people);
    const ask = tw.captain ? `${tw.captain.npc.name}, captain of ${tw.watch.name}` : tavern ? `the keeper of ${tavern.replace(/^The /, 'the ')}` : leader;
    const trouble = townTroubleText(tw, ctx);
    const close = randomArray(HANDOUT_PAPER_CLOSE);
    const lead = [
        trouble,
        `"${randomArray(HANDOUT_PAPER_QUOTES)}," says ${who.npc.name}, ${hoLower(who.role)}.`,
        `${leader} ${randomArray(HANDOUT_PAPER_LEADER)}`,
        close.startsWith('{Who}') ? hoCap(close.replace('{Who}', ask.includes(', captain of ') ? ask + ',' : ask)) : close.replace('{who}', ask)
    ];
    const h = {
        name: paper, motto: randomArray(HANDOUT_PAPER_MOTTOS),
        dateline: `${randomArray(HANDOUT_PAPER_DAYS)} · No. ${randomInt(12, 980)}`,
        price: randomArray(HANDOUT_PAPER_PRICES[tw.wealth] || HANDOUT_PAPER_PRICES.modest),
        leadHead: fill(randomArray(HANDOUT_PAPER_HEADS)), leadText: lead.join('\n\n'),
        leadArt: HANDOUT_PAPER_MONSTER.test(trouble) ? 'monster-sighting' : 'rumor'
    };

    // Two or three short items: up to two of the town's rumors, and its other news between them.
    const total = randomInt(2, 3);
    const heads = hoShuffle(HANDOUT_PAPER_RUMOR_HEADS.filter(x => tavern || !x.includes('{tavern}')));
    // The town's own rumors (the Town tab's), less the quest hooks (no truth to them yet: "Find the thief.").
    const rumors = townRumorIndexes(tw, hoRumorList).filter(i => typeof hoRumorList[i].truth === 'number').slice(0, total - 1)
        .map((i, k) => ({ head: fill(heads[k]), text: `${hoStop(hoRumorList[i].text)} ${randomArray(HANDOUT_PAPER_RUMOR_TAILS)}` }));
    const piece = {
        market: () => townMarketText(tw, ctx),
        law: () => townLawLines(tw)[0],
        legend: () => `They say ${tw.legend.tale}.`,
        custom: () => tw.customs[0],
        sight: () => `Visitors should not miss ${tw.sights[0]}.`
    };
    const news = hoShuffle(Object.keys(piece).filter(k => k !== 'law' || tw.laws.length))
        .map(k => ({ head: fill(randomArray(HANDOUT_PAPER_PIECES[k === 'market' && tw.size === 'hamlet' ? 'peddler' : k])), text: piece[k]() }));
    const stories = [];
    for (let k = 0; stories.length < total; k++) {
        if (rumors[k]) stories.push(rumors[k]);
        if (stories.length < total) stories.push(news[k]);
    }
    h.stories = stories;

    // The town's job in its giver's words, then a shop of the town's or a small ad (its box number at this paper).
    const q = townQuest(tw), g = q.giver;
    Object.assign(h, { ad1Head: randomArray(HANDOUT_PAPER_JOBS), ad1Text: q.task.replace(/\bthe giver's /g, 'my '), ad1By: `Ask for ${g.name}, ${String(g.profession || '').toLowerCase()}`, ad1Art: 'ad-wanted' });
    const small = typeof CLASSIFIEDS !== 'undefined' ? CLASSIFIEDS.filter(a => ['hire', 'sale', 'lost'].includes(a.k)) : [];
    if (rand() < 0.5 && tw.shops.length || !small.length) {
        const sh = randomArray(tw.shops), s = townShop(sh);
        Object.assign(h, { ad2Head: s.name, ad2Text: `${SHOP_TYPES[sh.type].label}, ${tw.districts[sh.district].name}. "${s.greeting}"`,
            ad2By: `${s.keeper.name}, proprietor`, ad2Art: 'ad-display' });
    } else {
        const a = randomArray(small);
        Object.assign(h, { ad2Head: a.h, ad2Text: a.t, ad2By: (a.by || '').replace(/\bthe Gazette\b/g, paper.replace(/^The /, 'the ')), ad2Art: CLASSIFIED_KINDS[a.k].art });
    }
    return h;
}

// ── Newer lines (E7) ──────────────────────────────────────
// A filled handout rolls its words from the tables above first; a later draw (deriveSeed(seed, 'handout-<t>.more'))
// then swaps in one of these by its share of the whole list, so an old link keeps the rest of its handout.
const HANDOUT_CRIMES_MORE = [
    ['Selling the same horse to four different buyers', 1], ['Walking off with the church roof, one lead sheet at a time', 2],
    ['Leading travelers into the marsh and selling their boots back to them', 2], ['Turning the mayor\'s nephew into a newt (he got better)', 1],
    ['Robbing the royal mail coach', 3], ['Faking a death to escape a debt, and then attending the funeral', 1],
    ['Setting fire to a rival\'s ship in harbor', 3], ['Cattle rustling on the high pastures', 2], ['Breaking into the dwarven vault', 3],
    ['Selling holy water drawn from the horse trough', 1], ['Opening a door in the old ruins that should have stayed shut', 3],
    ['Stealing the crown jewels for one evening, as a wager', 3], ['Swindling widows with a false shipping company', 2],
    ['Tampering with the town\'s weights and measures', 1], ['Trading arms to the goblins in the hills', 3],
    ['Escaping with a prisoner bound for the gallows', 2], ['Charming the guards, literally, with a spell', 2],
    ['Stealing an entire wedding cake, and the bride\'s ring inside it', 1], ['Hunting griffons out of season', 2],
    ['Robbing a tomb in the royal crypt', 3]
];
const HANDOUT_ISSUERS_MORE = [
    'By order of the Lord Mayor', 'Posted by the Thieves\' Guild, who want their cut back', 'By order of the Castellan',
    'By writ of the High Court, sealed in red', 'Posted by the Adventurers\' Guild, members first', 'By order of the Warden of the Marches',
    'Posted by the family of the victim', 'By order of the Customs House', 'By decree of the Duchess, read aloud at the gate',
    'Posted by the Mages\' College, who want their property back'
];
const HANDOUT_PAID_MORE = [
    'Paid in silver at the Watch House door.', 'Reward doubled if the stolen goods come back too.', 'Paid by the week to anyone with useful word.',
    'Bring a witness. The last three claimants lied.', 'Paid in full. Bounty hunters from out of town take a tithe off the top.',
    'Paid only if taken inside the town walls.', 'Half now, half when the rope is tied.', 'The Guild pays. Do not ask the Guild why.'
];

const HANDOUT_LETTER_TO_MORE = [
    'To the strangers who arrived on the evening coach', 'To the heroes of the hour (I hope)', 'To the one with the honest face',
    'To the travelers at the sign of the Boar', 'To the company of adventurers, care of the innkeeper', 'To the people who handled the trouble at the mill',
    'To the wizard, or whoever reads the wizard\'s mail', 'To the bold, in confidence'
];
const HANDOUT_LETTER_OPEN_MORE = [
    'I have watched you for two days, and I think you are what I need.', 'My hands shake as I write this, so forgive the blots.',
    'You do not know me, but I owe a debt to someone who knows you.', 'I have tried every other door. Yours is the last.',
    'I would sign my real name, but it would only put you in danger.', 'Do not show this letter to the innkeeper.',
    'By the time you read this I will have left town, but I will come back for your answer.', 'I am told you ask few questions. Good.',
    'The bearer of this letter is paid to forget your face. Please let them.'
];
const HANDOUT_LETTER_ASK_MORE = [
    'Something has gone wrong, and the people meant to fix it are the ones who caused it.', 'I need someone who can fight, and keep quiet about it after.',
    'I will make it worth your while. More than worth it.', 'My family is in danger, and I do not know who else to trust.',
    'There is a job no sensible person would take. That is why I am asking you.', 'I have a name, a place, and a deadline. I lack the courage.',
    'What I ask is not quite legal. It is entirely right.', 'Help me, and I will owe you a favor I can actually pay.',
    'Every day that passes makes this harder to put right.', 'I can pay half now, and the rest when it is done.'
];
const HANDOUT_LETTER_END_MORE = [
    'Meet me at the old well at midnight. Bring a lantern, but keep it shuttered.', 'If anyone asks, you never received this.',
    'Wear something blue so I know you.', 'Keep this letter. You may need it to prove who sent you.', 'I am counting on you. More people are than you know.',
    'Do not trust the man with the silver ring.', 'Leave your answer under the third stone of the bridge.', 'Come before the next full moon, or do not come at all.',
    'Destroy this letter, and the envelope, and the string.', 'Answer by the same messenger. They cannot read.'
];
const HANDOUT_LETTER_CLOSE_MORE = ['Gratefully,', 'In your debt,', 'Faithfully,', 'With trust,', 'Respectfully,', 'Hopefully yours,', 'In desperation,', 'Your friend, I hope,'];

const HANDOUT_FILLER_NOTICES_MORE = [
    { head: 'Lost: Wedding Ring', text: 'Gold band, inscribed inside. Possibly swallowed by a goat. The goat is also missing.', reward: 10, contact: 'Ask at the chapel' },
    { head: 'Rat Catchers Wanted', text: 'The granary needs clearing. The rats are large. Bring your own dog, and a bigger dog.', reward: 3, contact: 'The miller, mornings' },
    { head: 'Harvest Hands', text: 'Strong backs wanted for the barley. Meals, a bed of straw, and all the ale you can earn.', reward: 0, contact: 'Ostler farm, past the bridge' },
    { head: 'Do Not Buy', text: 'The tonic sold by the man in the purple coat. It is mostly vinegar. The rest is worse.', reward: 0, contact: 'An unhappy customer' },
    { head: 'Found: Small Dragon', text: 'Probably a lizard. Breathes smoke when frightened. Has eaten two candles. Owner, please.', reward: 0, contact: 'The chandler\'s shop' },
    { head: 'Duel at Dawn', text: 'Sir Corwin will meet any man who insulted his mustache, at the green, tomorrow at dawn. Spectators welcome.', reward: 0, contact: 'Sir Corwin\'s squire' },
    { head: 'Market Day Moved', text: 'Because of the flooding, market day moves to the hill until further notice. Bring boots.', reward: 0, contact: 'The Reeve' },
    { head: 'Fortunes Told', text: 'Your future read in tea leaves, bones, or cards. Bad news at half price.', reward: 0, contact: 'Old Nana Thrush, wagon by the gate' },
    { head: 'Wanted: Brave Taster', text: 'The baker\'s new pie needs a second opinion. The first opinion is resting.', reward: 1, contact: 'The bakery' },
    { head: 'Ferry Closed', text: 'The ferry will not run until the thing in the river has been dealt with. Ask about the thing.', reward: 0, contact: 'The ferryman' }
];
const HANDOUT_BOARD_TITLES_MORE = ['Wanted & Wanting', 'The Notice Post', 'Work Going Begging', 'Coin for Courage', 'Town Business', 'Read Me',
    'Jobs, Lost & Found', 'Notices of the Week'];
const HANDOUT_SHOP_FOOT_MORE = [
    'Shoplifters will be turned into frogs. We have done it before.', 'Ask about our discounts for repeat customers who survived.',
    'All sales final. All sales very final.', 'Returns accepted within a day, if unopened and not on fire.',
    'Prices higher for anyone who mentions dragons.', 'We buy too. Fair prices for honest goods. Lower prices for the other kind.',
    'Closed on holy days and when the owner is fishing.', 'If it is not on this list, we can probably get it. Probably.'
];

// One of the newer lines in place of cur, by its share of the whole list (always two draws).
function hoSwap(cur, old, more) {
    const newer = more[Math.floor(rand() * more.length)];
    return rand() < more.length / (old.length + more.length) ? newer : cur;
}

// ── Cipher notes (F79) ────────────────────────────────────
const HO_ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
// The Gazette's own rune alphabet, A to Z: stave shapes drawn after the old runes (c: the Unicode rune a copied
// note uses for it), on a 10×16 grid. The letters don't follow the runes' old sounds.
const HANDOUT_RUNES = [
    ['ᚠ', 'M3 1V15M3 6L8 2M3 10L8 6'], ['ᚢ', 'M2 15V2L8 6V15'], ['ᚦ', 'M3 1V15M3 5L7 8L3 11'], ['ᚨ', 'M3 1V15M3 2L8 6M3 6L8 10'],
    ['ᚱ', 'M3 15V1L8 4.5L3 8L8 15'], ['ᚲ', 'M7 2L3 8L7 14'], ['ᚷ', 'M2 3L8 13M8 3L2 13'], ['ᚹ', 'M3 1V15M3 2L7 5L3 8'],
    ['ᚺ', 'M2 1V15M8 1V15M2 5L8 10'], ['ᚾ', 'M5 1V15M3 6L7 10'], ['ᛁ', 'M5 1V15'], ['ᛃ', 'M4 3L1 6L4 9M6 7L9 10L6 13'],
    ['ᛇ', 'M5 1V15M5 1L8 4M5 15L2 12'], ['ᛈ', 'M3 1V15M3 1L7 4L9 2M3 15L7 12L9 14'], ['ᛉ', 'M5 15V1M5 8L1 3M5 8L9 3'], ['ᛊ', 'M7 1L3 6L7 10L3 15'],
    ['ᛏ', 'M5 1V15M1 5L5 1L9 5'], ['ᛒ', 'M3 1V15M3 1L8 4.5L3 8L8 11.5L3 15'], ['ᛖ', 'M2 15V1L5 5L8 1V15'], ['ᛗ', 'M2 15V1L8 7M8 15V1L2 7'],
    ['ᛚ', 'M3 15V1L8 5'], ['ᛜ', 'M5 3L9 8L5 13L1 8Z'], ['ᛞ', 'M1 2V14L9 2V14L1 2'], ['ᛟ', 'M1 15L8.5 6L5 1L1.5 6L9 15'],
    ['ᛦ', 'M5 1V15M5 9L1 14M5 9L9 14'], ['ᛝ', 'M5 1L9 8L5 15L1 8ZM1 1L9 15M9 1L1 15']
].map(([c, d]) => ({ c, d }));

// The pigpen grid: A–I in a noughts-and-crosses grid, J–R the same with a dot, S–V in an X, W–Z the X with a dot.
// d: the cell's walls on a 10×10 grid; c: how a copied note writes it.
const HANDOUT_PIGPEN = (() => {
    const grid = Array.from({ length: 9 }, (_, i) => {
        const r = Math.floor(i / 3), c = i % 3;
        return [r > 0 && 'M1 1H9', r < 2 && 'M1 9H9', c > 0 && 'M1 1V9', c < 2 && 'M9 1V9'].filter(Boolean).join('');
    });
    const gridText = ['┘', '⊔', '└', '⊐', '□', '⊏', '┐', '⊓', '┌'];
    const x = ['M1 1L5 7L9 1', 'M1 1L7 5L1 9', 'M9 1L3 5L9 9', 'M1 9L5 3L9 9'];
    const xDot = [[5, 3], [3, 5], [7, 5], [5, 7]];
    const xText = ['∨', '⊳', '⊲', '∧'];
    return [
        ...grid.map((d, i) => ({ d, c: gridText[i] })), ...grid.map((d, i) => ({ d, dot: [5, 5], c: gridText[i] + '·' })),
        ...x.map((d, i) => ({ d, c: xText[i] })), ...x.map((d, i) => ({ d, dot: xDot[i], c: xText[i] + '·' }))
    ];
})();

// Plain text with its accents taken off, in capitals (é -> E, Æ -> AE), so every Latin letter can be coded.
// Only a Latin letter's marks go: other scripts keep theirs, and print as written.
const HO_CIPHER_FOLD = { 'Æ': 'AE', 'æ': 'AE', 'Œ': 'OE', 'œ': 'OE', 'Ø': 'O', 'ø': 'O', 'Ð': 'D', 'ð': 'D', 'Þ': 'TH', 'þ': 'TH', 'Ł': 'L', 'ł': 'L', 'Đ': 'D', 'đ': 'D', 'ı': 'I' };
const hoCipherCaps = s => String(s || '').replace(/[ÆæŒœØøÐðÞþŁłĐđı]/g, c => HO_CIPHER_FOLD[c]).normalize('NFD')
    .replace(/([A-Za-z])\p{M}+/gu, '$1').normalize('NFC').toUpperCase();

// The coded alphabet (26 letters, in the place of A..Z) of a letter shift or a keyword, else null.
function hoCipherAlphabet(h) {
    if (h.code === 'caesar') { const n = +h.shift || 0; return Array.from(HO_ABC, (_, i) => HO_ABC[(i + n) % 26]).join(''); }
    if (h.code !== 'keyword') return null;
    return [...new Set([...hoCipherCaps(h.keyword).replace(/[^A-Z]/g, ''), ...HO_ABC])].join('');
}

// The message as lines of words of characters, each A–Z letter as its index (a number), anything else as itself.
// Blocks of five: only the letters and digits, five to a word, on one line.
function hoCipherWords(h) {
    const text = hoCipherCaps(h.msg);
    const lines = h.groups
        ? [(text.replace(/[^A-Z0-9]/g, '').match(/.{1,5}/g) || [])]
        : text.split('\n').map(l => l.split(/\s+/).filter(Boolean));
    return lines.map(words => words.map(w => Array.from(w, ch => { const i = HO_ABC.indexOf(ch); return i < 0 ? ch : i; })));
}

// A line's letters as the eye sees them (a letter with its accents is one).
const hoGraphemes = l => typeof Intl !== 'undefined' && Intl.Segmenter ? Array.from(new Intl.Segmenter().segment(l), x => x.segment)
    : Array.from(l.normalize('NFC'));

// The coded message as plain text (runes as Unicode runes, pigpen as box-drawing marks, mirror writing reversed).
function hoCipherCoded(h) {
    if (h.code === 'mirror') return String(h.msg || '').replace(/\r/g, '').split('\n').map(l => hoGraphemes(l).reverse().join('')).join('\n').trim();
    const abc = hoCipherAlphabet(h);
    const one = i => typeof i !== 'number' ? i : abc ? abc[i] : h.code === 'runes' ? HANDOUT_RUNES[i].c : HANDOUT_PIGPEN[i].c;
    return hoCipherWords(h).map(words => words.map(w => w.map(one).join('')).join(' ')).join('\n').trim();
}

function hoGlyphSvg(code, i) {
    if (code === 'runes') return `<svg class="ho-c-g ho-c-rune" viewBox="0 0 10 16" aria-hidden="true"><path d="${HANDOUT_RUNES[i].d}"/></svg>`;
    const g = HANDOUT_PIGPEN[i];
    return `<svg class="ho-c-g ho-c-pig" viewBox="0 0 10 10" aria-hidden="true"><path d="${g.d}"/>${g.dot ? `<circle cx="${g.dot[0]}" cy="${g.dot[1]}" r="1.15"/>` : ''}</svg>`;
}

// Words for a rolled note: where and when to meet, the word at the door, its top line and hint.
const HANDOUT_CIPHER_SPOTS = ['the old well behind the chapel', 'the back room of the tannery', 'the third milestone on the east road', 'the bell tower',
    'the dry fountain in the square', 'the cellar under the cooper\'s', 'the ferry landing', 'the hanged man\'s oak', 'the rope-walk by the river',
    'the lime kiln', 'the burned mill', 'the fishmonger\'s back door', 'the bridge with the broken lamp', 'the stile past the gallows field'];
const HANDOUT_CIPHER_TIMES = ['at moonrise', 'after the second bell', 'at dawn on market day', 'when the lamps are lit', 'at midnight',
    'an hour before sunrise', 'when the watch changes', 'on the next new moon', 'after the evening prayers'];
const HANDOUT_CIPHER_WORDS = ['bluefinch', 'salt cellar', 'three crows', 'copper kettle', 'grey mare', 'windlass', 'owl feather', 'lamp oil',
    'red thread', 'cold porridge', 'iron key', 'wet boots', 'lark song', 'tallow', 'blackthorn', 'empty cradle', 'barley twist', 'paper moon'];
const HANDOUT_CIPHER_HEADS = ['Burn this after reading.', 'For your eyes only.', 'Read it, then burn it.', 'If found, return to no one.', '', '', ''];
const HANDOUT_CIPHER_SIGNS = ['A friend', 'You know who', 'The Owl', 'Your shadow', ''];
const HANDOUT_CIPHER_HINTS = {
    caesar: ['Count {n} back.', 'Each letter stands {n} places on.', 'Step back {n}.', 'Every letter has walked {n} steps.'],
    runes: ['The old stones by the ford spell it out.', 'Ask the stonecutter.', 'The same marks are on the standing stone.', 'Read it as the barrow-markers read.'],
    pigpen: ['Think of a game of noughts and crosses.', 'Pens and crosses, then the same with dots.', 'Like sheep in their pens.'],
    mirror: ['Hold it up to still water.', 'Read it in a looking-glass.', 'The mirror knows.']
};
// [keyword, its hint]
const HANDOUT_CIPHER_KEYS = [['LANTERN', 'Start with what the watchman carries.'], ['RAVEN', 'Start with the bird on the inn sign.'],
    ['ANCHOR', 'Start with what holds a ship.'], ['THORN', 'Start with what every rose has.'], ['CANDLE', 'Start with what burns at both ends.'],
    ['MARKET', 'Start with where the town meets.'], ['WINTER', 'Start with the cold season.'], ['HONEY', 'Start with what the bees keep.'],
    ['FORGE', 'Start with where the smith works.'], ['WHEAT', 'Start with what the miller grinds.']];
const HANDOUT_CIPHER_CODES = [['caesar', 25], ['keyword', 20], ['runes', 25], ['pigpen', 20], ['mirror', 10]];

// A rolled note: { head, msg, code, shift, keyword, groups, hint, sign } from the plain message and who sends it.
function hoCipherNote(msg, signer) {
    const total = HANDOUT_CIPHER_CODES.reduce((a, [, w]) => a + w, 0);
    let r = rand() * total, code = 'caesar';
    for (const [c, w] of HANDOUT_CIPHER_CODES) { if ((r -= w) < 0) { code = c; break; } }
    const shift = String(randomInt(1, 25));
    const [keyword, keyHint] = randomArray(HANDOUT_CIPHER_KEYS);
    const hint = code === 'keyword' ? keyHint : randomArray(HANDOUT_CIPHER_HINTS[code]).replace('{n}', shift);
    const initial = hoInitial(signer);
    const sign = rand() < 0.5 && initial ? `${initial}.` : randomArray(HANDOUT_CIPHER_SIGNS);
    return { head: randomArray(HANDOUT_CIPHER_HEADS), msg, code, shift: code === 'caesar' ? shift : '3', keyword: code === 'keyword' ? keyword : '',
        groups: code !== 'mirror' && rand() < 0.3, hint: rand() < 0.8 ? hint : '', sign };
}

// ── Decrees (F80): a town ruler's public order ──
// In these lines {town}, {district} (one of the town's), {Title} (the ruler's title), {faction}, and {god} (the temple's).
const HANDOUT_DECREE_HEADS = ['Proclamation', 'Public Decree', 'Hear Ye, Hear Ye', 'Edict', 'Public Notice', 'By Authority', 'Decree', 'Let It Be Known'];
// The ruler's style under their name, and the word for their time in office, by the town's kind of rule.
const HANDOUT_DECREE_STYLES = {
    elder: [['Elder of {town}, by the voice of its folk', 'Eldest of {town} and Keeper of its Peace'], 'eldership'],
    reeve: [['Reeve of {town}, for its absent lord', 'Reeve of {town}, by the lord\'s leave'], 'stewardship'],
    lord: [['{Title} of {town} and all its lands', '{Title} of {town}, Warden of its Roads'], 'rule'],
    mayor: [['Mayor of {town}, by vote of its freeholders', 'Mayor of {town}, for its council'], 'office'],
    council: [['{Title}, for the Council of Guilds of {town}', '{Title} of the Guilds of {town}'], 'chair'],
    temple: [['{Title} of {god}, Keeper of {town}', '{Title} of {god} in {town}'], 'ministry'],
    governor: [['Governor of {town}, in the name of the Crown', 'Military Governor of {town}'], 'command'],
    prince: [['{Title} of {town}, by right of purchase', '{Title} of {town}, First of its Houses'], 'reign'],
    wizard: [['Magister of the Tower and Landlord of {town}', 'Magister of {town}, Master of the Tower'], 'lease'],
    puppet: [['Mayor of {town}, by vote of its freeholders', 'Mayor of {town}, for its council'], 'office'],
    senate: [['{Title}, for the Senate of {town}', '{Title} of the Senate and People of {town}'], 'chair']
};
const HANDOUT_DECREE_DAYS = ['this first day of the Thaw', 'this third day of Harvest', 'this eve of the Midsummer Fair', 'this seventh day of the Long Frost',
    'this feast day of the founding', 'this twelfth day of Sowing', 'this last day of the Reaping', 'this second day of the Rains', 'this holy day',
    'this ninth day of Leaf-Fall'];
const HANDOUT_DECREE_YEARS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth',
    'fifteenth', 'twentieth'];
const HANDOUT_DECREE_FOOTS = ['To be read aloud at the market cross and posted at every gate.', 'Whoever tears down this notice shall answer for it.',
    'Posted by order. Read it to those who cannot.', 'Let it be read aloud on three market days running.', 'A fair copy is kept at the town hall for anyone who doubts it.',
    'Copied out by the clerk, at the usual fee.', 'Nailed up by order. The nail is also the town\'s property.', 'Read it twice. The second time, believe it.'];
// Words a hamlet's decree goes without (it has no market, gates, walls, watch, or town hall).
const HANDOUT_DECREE_TOWNISH = /market|gate|\bwatch\b|town hall|cells|walls/;

// The orders, one per kind: each gives { subject, text, penalty } from the town's words (w) and a coin amount helper (c).
const HANDOUT_DECREE_KINDS = {
    tax: w => {
        const [thing, what] = randomArray([['every cart that comes into {town}', 'Carts'], ['every barrel of ale drawn in {town}', 'Ale'],
            ['every window that faces the street', 'Windows'], ['every hearth with a fire in it', 'Hearths'], ['every beard longer than a hand', 'Beards'],
            ['every horse stabled in {town}', 'Horses'], ['every hat worn on a holy day', 'Hats'], ['every lantern lit after dark', 'Lanterns'],
            ['every pig, goat, and goose kept in {town}', 'Livestock'], ['every sword worn in the street', 'Swords']]);
        const purpose = randomArray(['the mending of the bridge', 'the {Title}\'s wedding feast', 'the clearing of the trouble in {district}',
            'the repair of the roads', 'the hire of sellswords against what troubles {district}', 'a statue of the {Title}', 'the debts of the last {Title}',
            'a new roof for the town hall', 'the mending of the walls']);
        const tax = w.c(randomArray([0.02, 0.05, 0.1, 0.2, 0.5, 1]));
        return {
            subject: randomArray([`Of a Tax Upon ${what}`, 'Concerning a New Tax', `The ${what} Tax`]),
            text: `Whereas ${randomArray(['the coffers of {town} stand empty', 'the treasury is bare', 'the town has spent what it had and somewhat more'])}, and ${purpose} must be paid for, a tax of ${formatCoins(tax)} is laid upon ${thing}, from this day until the {Title} says otherwise.\n\nThe tax is to be paid ${randomArray(['at the town hall, in coin', 'to the {Title}\'s collector, who will call', 'on market day, to the clerk at the market cross', 'in coin, in person, and without complaint'])}.`,
            penalty: randomArray([`Whoever is found to have dodged it shall pay ${formatCoins(tax * 10)}.`, 'Those who dodge it shall pay it tenfold, and the collector\'s time besides.',
                'The goods of any who will not pay shall be taken in its place.'])
        };
    },
    curfew: w => {
        const fine = w.c(randomArray([1, 2, 5]));
        return {
            subject: randomArray(['Concerning a Curfew', 'Of the Night Streets', 'A Curfew Upon {town}']),
            text: `Whereas the peace of {town} has lately been disturbed, no person shall be out of doors between ${randomArray(['the second bell after sunset', 'the lighting of the lamps', 'moonrise', 'the evening prayers', 'the tenth bell'])} and dawn, ${randomArray(['on account of the trouble in {district}', 'until the matter in {district} is settled', 'for the safety of all', 'while the thing that walks at night remains unfound'])}.\n\n${w.watch ? `${hoCap(w.watch)} ${w.is(w.watch)} ordered to send home anyone found abroad without a lantern and a good reason.` : 'Every household is to bar its door at dark and keep a lamp lit until morning.'}`,
            penalty: randomArray([`A fine of ${formatCoins(fine)}, or a day in the stocks.`, `A fine of ${formatCoins(fine)}, and a night in the cells.`, `${formatCoins(fine)} for the first night, and twice that for every night after.`])
        };
    },
    ban: w => {
        const fine = w.c(randomArray([2, 5, 10, 25]));
        const banned = randomArray(['the selling of fireworks', 'the keeping of owlbears, cockatrices, or anything bigger than a dog that bites', 'the casting of spells in the market',
            'dicing and card play on holy days', 'singing in the street after dark', 'the wearing of masks in public', 'the sale of any potion the temple has not tasted',
            'the feeding of the geese by the mill', 'the carrying of bare steel in the street', 'the selling of maps to anywhere underground',
            'any talk of the trouble in {district}', ...w.faction ? ['all dealing with {faction}'] : []]);
        return {
            subject: randomArray(['Of Things Forbidden', 'Concerning a Prohibition', 'A Ban, Effective at Once']),
            text: `Whereas ${randomArray(['certain persons have tried the patience of the town', 'complaints have reached the {Title} without end', 'there was an incident, and nobody wishes to speak of it', 'the town has suffered enough'])}, ${banned} is forbidden in {town} from this day.\n\n${randomArray(['This applies to visitors, and to adventurers in particular.', 'No exception will be made for bards.', 'The {Title} will hear no appeals.', 'Those who ask what counts as such will be told at length.'])}`,
            penalty: randomArray([`${formatCoins(fine)} for a first offense, and the cells for a second.`, `A fine of ${formatCoins(fine)}, and the forbidden thing taken.`,
                `${formatCoins(fine)}, and the offender's name read out on market day.`])
        };
    },
    bounty: w => {
        const [target, gp] = randomArray([['word that leads to whoever is behind the trouble in {district}', [50, 100, 150, 250]],
            ['every goblin ear brought in, one ear to a goblin', [0.5, 1, 2]], ['each wolf pelt taken within a day\'s ride of {town}', [1, 2, 5]],
            ['the rats of {district}, paid by the tail', [0.01, 0.02, 0.05]], ['the highwayman who robs the {town} road, taken alive', [100, 200, 500]],
            ['the head of the beast that has been taking sheep', [50, 100, 200]], ['the return of the {Title}\'s stolen seal, no questions asked', [100, 150, 300]],
            ['the capture of whoever painted that on the {Title}\'s door', [10, 25, 50]]]);
        const pay = w.c(randomArray(gp));
        return {
            subject: randomArray(['A Bounty Offered', 'Concerning a Reward', 'Of a Price Set']),
            text: `Whereas ${randomArray(['the town can no longer sleep easy', 'honest folk are afraid to walk the roads', 'the {Title} has had enough', 'the matter has gone on long enough'])}, a bounty of ${formatCoins(pay)} is offered for ${target}.\n\nClaims are paid ${randomArray(['at the watch house, on proof', 'at the {Title}\'s door, on proof', 'by the {Title}\'s clerk, on proof and in coin', 'on proof, and not before'])}.`,
            penalty: randomArray([`False claims cost the claimant ${formatCoins(pay)} and some dignity.`, 'Any who bring false proof shall pay the bounty back twice over.', 'Claims made in bad faith will be remembered.'])
        };
    },
    levy: w => {
        const out = w.c(randomArray([2, 5, 10, 20]));
        return {
            subject: randomArray(['Concerning a Levy of Arms', 'Of the Militia', 'A Call to Arms']),
            text: `Whereas ${randomArray(['the roads are no longer safe', 'something stirs in the hills', 'the trouble in {district} has grown past the watch', 'a raiding band has been seen within a day\'s ride', ...w.faction ? ['{faction} {faction:grows|grow} bolder by the day'] : []])}, every able-bodied ${randomArray(['soul', 'resident', 'householder'])} of {town} between the ages of ${randomArray([16, 18])} and ${randomArray([40, 50, 60])} shall present themselves ${randomArray(['in the market square', 'at the {Title}\'s door', 'on the green'])} ${randomArray(['at dawn on market day', 'by the next full moon', 'within three days of this notice'])}, to serve ${randomArray(['forty days', 'one season', 'until the danger has passed', 'a tenday'])} in ${randomArray(['the town militia', 'the {Title}\'s levy', 'the road patrols', 'the night watch'])}.\n\nEach shall bring ${randomArray(['a weapon, or a stout stick', 'boots, a blanket, and three days\' bread', 'a spear if they have one, and a pitchfork if not'])}. Those with good cause may buy their service out for ${formatCoins(out)}.`,
            penalty: randomArray([`Any who fail to appear shall be fined ${formatCoins(out * 2)} and fetched.`, `Any who fail to appear shall be fined ${formatCoins(out)} and their names read out on market day.`, 'Any who hide from the levy shall serve twice the term.'])
        };
    },
    closing: w => ({
        subject: randomArray(['Concerning the Sickness', 'Of the Closing of {district}', 'For the Health of {town}']),
        text: `Whereas a sickness has been found in {district}, ${w.districtAt} ${w.is(w.districtAt)} closed to all coming and going until the healers of {god} declare it clean. Food and water will be left at its edge each morning.\n\nAny who have been in {district} since ${randomArray(['the last market day', 'the new moon', 'the start of the tenday'])} are to show themselves to the healers ${randomArray(['at the temple', 'at once', 'before the next bell'])}.`,
        penalty: randomArray(['Any who break the closing shall be held apart for a tenday, at their own cost.', `Any who slip in or out shall pay ${formatCoins(w.c(10))}, and be held apart.`])
    })
};

// A town's decree: its ruler's order (a tax, curfew, ban, bounty, levy, or a district closed for sickness),
// signed (without a nickname) and sealed by them. Runs inside a withSeed.
function hoDecreeFromTown(tw, ctx) {
    const hamlet = tw.size === 'hamlet', title = tw.leader.title, name = tw.leader.npc.name;
    const [styles, office] = HANDOUT_DECREE_STYLES[tw.gov] || HANDOUT_DECREE_STYLES.mayor;
    const district = randomArray(tw.districts).name, god = (typeof townDeity === 'function' && townDeity(tw, ctx) || {}).name || 'the temple';
    const fac = typeof townFactionName === 'function' ? townFactionName(tw, ctx, rand()) : null;
    const mult = { poor: 0.5, prosperous: 2 }[tw.wealth] || 1;
    const w = {
        c: gp => Math.max(0.01, Math.round(gp * mult * 100) / 100), watch: hamlet ? '' : tw.watch.name, faction: fac,
        districtAt: district, is: s => /Men$/.test(s) || typeof facIsPlural === 'function' && facIsPlural(s) ? 'are' : 'is'
    };
    // A hamlet has no second district to close off, nor gates, market, or watch house to name.
    const kinds = Object.keys(HANDOUT_DECREE_KINDS).filter(k => k !== 'closing' || !hamlet);
    let order = HANDOUT_DECREE_KINDS[randomArray(kinds)](w);
    for (let k = 0; hamlet && k < 60 && HANDOUT_DECREE_TOWNISH.test(order.text + order.penalty); k++) order = HANDOUT_DECREE_KINDS[randomArray(kinds)](w);
    const fill = s => (fac ? facAgree(s, 'faction', fac) : s).replace(/\{town\}/g, tw.name).replace(/\{district\}/g, district).replace(/\{Title\}/g, title)
        .replace(/\{faction\}/g, fac || '').replace(/\{god\}/g, god);
    // Headline case for the subject's place names ("Of the Closing of the Old Quarter").
    const headCase = s => s.split(' ').map(x => /^(of|the|and|by|on|in|at|a|for|upon)$/.test(x) ? x : hoCap(x)).join(' ');
    const subject = order.subject.replace(/\{district\}/g, headCase(district)).replace(/\{town\}/g, tw.name);
    const foots = HANDOUT_DECREE_FOOTS.filter(f => !hamlet || !HANDOUT_DECREE_TOWNISH.test(f));
    return {
        head: randomArray(HANDOUT_DECREE_HEADS), issuer: `${title} ${name}`, title: fill(randomArray(styles)), subject: hoCap(subject),
        text: hoCap(fill(order.text)), penalty: fill(order.penalty),
        date: `Given at ${tw.name}, ${randomArray(HANDOUT_DECREE_DAYS)}, in the ${randomArray(HANDOUT_DECREE_YEARS)} year of the ${title}'s ${office}.`,
        sign: name.replace(/\s*"[^"]*"/g, ''), seal: randomArray(Object.keys(HANDOUT_SEALS)), ribbon: rand() < 0.75, foot: randomArray(foots)
    };
}

// ── Treasure maps (F81): a site's hoard, drawn on a torn scrap ──
// In these lines {site} (the site's name, "the" lowered), {first}/{mid}/{end} (its rooms, the way in to the hoard's),
// {where} (where the hoard lies, as the site's key says: "in a cellar under a trapdoor"), and {n} (how many rooms).
const HANDOUT_MAP_HEADS = ['{Site}', 'The Way to {site}', 'What Lies in {site}', 'Here It Lies', 'For Whoever Comes After', 'Mine, Not Yours', ''];
const HANDOUT_MAP_CLUES = [
    'In by {first}, down to {end}. It lies {where}.',
    'Keep to the line, room by room. In the last, it lies {where}.',
    'Not the first door, nor the second. Past {mid}, to {end}. It lies {where}.',
    'Follow the line and nowhere else. It lies {where}.',
    'Where the line ends, the dark begins. It lies {where}.',
    'They guard the door, not the floor. In {end} it lies {where}.',
    'Go quiet past {mid}. What you want lies {where}.'
];
// The coast's own landmarks: where you land, and something inland on the way.
const HANDOUT_MAP_SHORES = ['The landing', 'Gull Rock', 'Old jetty', 'Black sand', 'Seal rocks', 'Driftwood cove', 'The broken mast', 'Smugglers\' steps'];
const HANDOUT_MAP_INLAND = ['Three pines', 'Dead tree', 'Standing stone', 'The dry well', 'Twin hills', 'Hanged man\'s oak', 'Fallen arch', 'Cairn'];
const HANDOUT_MAP_COAST = ['seacave', 'shipwreck', 'lighthouse'];
// The note on the back, from whoever drew it.
const HANDOUT_MAP_OPEN = ['If you are reading this, I did not make it out.', 'I drew this for my brother. If he is gone too, it is yours.',
    'Learn this by heart, then burn it.', 'Whoever finds this: go carefully.', 'I went in with five. I came out alone.', 'Do not sell this map. I mean it.'];
const HANDOUT_MAP_GOT = ['I got as far as {mid} before I ran.', 'We camped in {mid}. Do not.', 'I lost the others in {mid}.', 'I saw it from {mid}, and that was enough.'];
const HANDOUT_MAP_TRAP = ['Mind {trap}: it is trapped.', 'There is a trap in {trap}. I found it the hard way.', 'Walk the edges of {trap}. Something in the floor.'];
const HANDOUT_MAP_CLOSE = ['Take what you can carry and run.', 'Leave a share for my widow.', 'Do not go at night.', 'Good luck. You will need it.', 'If you get rich, light a candle for me.', ''];
const HANDOUT_MAP_SIGNS = ['T.', 'The last of the Red Lanterns', 'Wil', 'Mags, who should have stayed home', 'Brother Ennick', 'Jory Half-hand', 'A friend', 'Corra of the Long Road', ''];

// A room's name on a map ("The stair down" -> "Stair down"), or '' when it won't fit a landmark.
const hoMapRoom = name => { const t = hoCap(String(name || '').replace(/^the\s+/i, '')); return t.length <= 28 ? t : ''; };
const hoMapThe = name => String(name || '').replace(/^The\s/, 'the ');

// A site's treasure map: its rooms as landmarks, the hoard's hiding place in the clue, and a note from
// someone who went in, naming who holds the place and a trap on the way. Runs inside a withSeed.
function hoMapFromSite(s) {
    const rooms = s.rooms, n = rooms.length, end = rooms[n - 1], mid = rooms[Math.floor(n / 2)];
    const coast = HANDOUT_MAP_COAST.includes(s.kind);
    const fill = t => t.replace(/\{Site\}/g, s.name).replace(/\{site\}/g, hoMapThe(s.name)).replace(/\{first\}/g, hoMapThe(rooms[0].name))
        .replace(/\{mid\}/g, hoMapThe(mid.name)).replace(/\{end\}/g, hoMapThe(end.name)).replace(/\{where\}/g, s.hoard.container).replace(/\{n\}/g, n);
    const marks = coast ? [randomArray(HANDOUT_MAP_SHORES), randomArray(HANDOUT_MAP_INLAND), hoMapRoom(s.name) || hoMapRoom(end.name)]
        : [hoMapRoom(rooms[0].name), hoMapRoom(mid.name), hoMapRoom(end.name)];
    // Who holds it now: the boss room's band leads it, else something stronger took the last room.
    const last = end.fight, theirs = !last || last.band === s.band;
    const leader = theirs && s.boss && s.boss.leader && s.boss.leader.name ? `, and ${s.boss.leader.name} leads them` : '';
    const held = theirs ? `It is held by ${siteHolder(s)}${leader}.` : `It is held by ${siteHolder(s)}, and something worse has the last room.`;
    const trapped = rooms.slice(0, -1).filter(r => r.trap);
    const note = [randomArray(HANDOUT_MAP_OPEN), held, fill(randomArray(HANDOUT_MAP_GOT)),
        trapped.length ? randomArray(HANDOUT_MAP_TRAP).replace('{trap}', hoMapThe(randomArray(trapped).name)) : '', randomArray(HANDOUT_MAP_CLOSE)];
    const head = fill(randomArray(HANDOUT_MAP_HEADS));
    return {
        head: head.length <= 60 ? head : s.name.slice(0, 60), drawing: coast ? 'coast' : 'dungeon', shape: String(randomInt(1, 40)),
        mark1: marks[0], mark2: marks[1], mark3: marks[2], x: true,
        clue: fill(randomArray(HANDOUT_MAP_CLUES)), back: rand() < 0.75,
        backText: note.filter(Boolean).join(' '), backSign: randomArray(HANDOUT_MAP_SIGNS)
    };
}

// ── Tickets (F82): an invitation to a town's ball, a ferry or coach ticket out of it, or a pass ──
// In these lines {town}, {Title} (its ruler's title), {district}, {god} (its temple's), {watch}, {years} (since its founding).
const HANDOUT_TICKET_INVITE_HEADS = ['You Are Invited', 'The Honour of Your Company', 'By Invitation Only', 'An Invitation', 'Your Presence Is Requested'];
const HANDOUT_TICKET_EVENTS = ['The Midwinter Masked Ball', 'A Banquet for {years} Years of {town}', 'The Harvest Feast', 'A Garden Party', 'The Hunt Breakfast',
    'A Night of Music and Dancing', 'The Lantern Ball', 'A Supper for the Heroes of {town}', 'The Betrothal Feast of the {Title}\'s Heir', 'A Wake, with Dancing',
    'The Vintners\' Ball', 'A Feast in Honour of {god}', 'The Spring Fair Banquet', 'Card Night at the {Title}\'s', 'A Recital, Followed by Supper'];
const HANDOUT_TICKET_EVENTS_WATER = ['The River Regatta', 'A Supper Aboard the {Title}\'s Barge'];
const HANDOUT_TICKET_EXTRA = ['There will be music.', 'Dancing until the candles give out.', 'Supper at the ninth bell.', 'The wine is from the {Title}\'s own cellar.',
    'Leave your swords with the steward.', 'There will be a short speech. Possibly two.', '', '', ''];
const HANDOUT_TICKET_DAYS = ['The first day of the Thaw', 'The third day of Harvest', 'The eve of the Midsummer Fair', 'The seventh day of the Long Frost',
    'The feast day of the founding', 'The twelfth day of Sowing', 'The last day of the Reaping', 'The second day of the Rains', 'The ninth day of Leaf-Fall',
    'The night of the full moon', 'The next market day'];
const HANDOUT_TICKET_BELLS = ['sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const HANDOUT_TICKET_DRESS = ['Masks required', 'Your finest, or your cleanest', 'Formal. Armor is not formal.', 'Something that won\'t show wine', 'Festival colors',
    'Whatever you were knighted in', 'Hunting clothes, and boots', 'Black, for mourning, and dancing shoes'];
const HANDOUT_TICKET_REPLY = ['The steward, before the tenday is out', 'The host\'s secretary, in writing', 'No reply needed. Simply come.', 'The steward, by return of messenger',
    'The house, by the next market day'];
const HANDOUT_TICKET_INVITE_FOOTS = ['Admits the bearer and one guest.', 'Admits the bearer only. Not transferable.', 'Present this card at the door.',
    'Guests are asked not to bring their own entertainment.', 'Carriages at the second bell after midnight.'];
// Passage by water (a river, harbor, or marsh town) or by road.
const HANDOUT_TICKET_BOATS = ['The Mudlark', 'The Patient Heron', 'The Saucy Gull', 'The Duchess of {town}', 'The Second Chance', 'The Fat Goose', 'The Lucky Eel',
    'The Grey Widow', 'The Merry Oar', 'The Brave Little Kettle'];
const HANDOUT_TICKET_COACHES = ['The {town} Flyer', 'The Night Mail', 'The Red Coach', 'The Old Reliable', 'The Morning Coach', 'The Highway Belle', 'The Swift Badger',
    'The Lantern Coach'];
const HANDOUT_TICKET_LINES = { water: ['{town} Ferry Company', '{town} Packet Line', 'Barge & Ferry Office, {town}', 'The Guild of {town} Boatmen'],
    road: ['{town} Coaching Company', 'The Post Road Coaches', 'Coaching Office, {town}', 'The {town} Mail'] };
const HANDOUT_TICKET_TERMS = {
    water: ['Passengers bring their own food. The company is not answerable for weather, sea serpents, or seasickness.', 'Luggage at the owner\'s risk. No livestock below decks.',
        'The captain\'s word is law aboard. Cheerfully given.', 'Passengers who fall overboard will be waited for, within reason.'],
    road: ['Passengers bring their own food. The company is not answerable for weather, wolves, or highwaymen.', 'One bag each. Chickens ride on the roof.',
        'Passengers may be asked to get out and push on hills.', 'The coach waits for no one, and the driver means it.']
};
const HANDOUT_TICKET_BERTHS = { water: ['Deck, aft', 'Cabin 3', 'Hammock 12', 'Below decks, by the cargo', 'The captain\'s table (paid extra)', 'Deck, wherever is dry'],
    road: ['Inside, facing forward', 'Inside, by the window', 'On the roof', 'Beside the driver', 'Inside, facing back'] };
const HANDOUT_TICKET_LEAVES = { water: ['At first light, tide permitting', 'The sixth bell, if the river allows', 'Dawn on market day', 'When the captain is sober'],
    road: ['At first light, from the coaching inn', 'The sixth bell, sharp', 'Dawn on market day', 'Noon, from the market cross'] };
const HANDOUT_TICKET_PASSAGE_FOOTS = ['Not transferable. Keep it until journey\'s end.', 'Show on boarding. No refunds for dragons.', 'Good for one passage only.',
    'A lost ticket is paid for twice.'];
const HANDOUT_TICKET_PASS_HEADS = ['Writ of Passage', 'Safe Conduct', 'Pass', 'Warrant of Entry', 'Letter of Passage'];
const HANDOUT_TICKET_UNTIL = ['The next full moon', 'The end of the tenday', 'The end of the season', 'Revoked', 'The business is done'];
const HANDOUT_TICKET_PASS_FOOTS = ['To be shown on demand to any officer of {watch}.', 'Forging this writ is a hanging matter.', 'Not good if torn, stained, or eaten.',
    'To be handed back when the business is done.'];
const HANDOUT_TICKET_WATER = ['river', 'coast', 'marsh'];
// Words a hamlet's card goes without (it has no market, gates, cells, curfew, archive, or temple vaults).
const HANDOUT_TICKET_TOWNISH = /market|gate|cells|curfew|archive|vaults|coaching inn/i;

// An invitation's small print that doesn't contradict who it asks (drawn first, so the card's other draws stay put).
function hoInviteFoot(foot, guest) {
    if (guest.includes('one guest')) return /bearer only/.test(foot) ? HANDOUT_TICKET_INVITE_FOOTS[0] : foot;
    if (guest) return /bearer only|one guest/.test(foot) ? HANDOUT_TICKET_INVITE_FOOTS[2] : foot;
    return foot;
}

// A ticket's lines from [label, text] pairs, and a serial number of so many digits.
const hoTicketLines = pairs => pairs.map(([label, text]) => ({ label, text }));
const hoTicketNo = digits => String(randomInt(1, 10 ** digits - 1)).padStart(digits, '0');
const hoNoNick = name => String(name || '').replace(/\s*"[^"]*"/g, '');

// A town's card: an invitation from its ruler or one of its people, passage out by boat or coach, or a pass
// the ruler signed. Runs inside a withSeed.
function hoTicketFromTown(tw, ctx) {
    const hamlet = tw.size === 'hamlet', title = tw.leader.title, ruler = hoNoNick(tw.leader.npc.name);
    const district = randomArray(tw.districts).name, god = (typeof townDeity === 'function' && townDeity(tw, ctx) || {}).name || 'the gods';
    const watch = hamlet ? '' : tw.watch.name;
    const fill = s => s.replace(/\{town\}/g, tw.name).replace(/\{Title\}/g, title).replace(/\{district\}/g, district).replace(/\{god\}/g, god)
        .replace(/\{watch\}/g, watch).replace(/\{years\}/g, tw.founded.years);
    const ok = (s, max) => fill(s).length <= max && (!hamlet || !HANDOUT_TICKET_TOWNISH.test(s));
    const water = HANDOUT_TICKET_WATER.includes(tw.setting);
    const style = randomArray(['invite', 'invite', 'invite', 'passage', 'passage', 'pass', 'pass']);
    if (style === 'invite') {
        // The ruler hosts most balls; now and then one of the town's people does.
        const byRuler = rand() < 0.65 || !tw.people.length;
        const other = byRuler ? null : hoNoNick(randomArray(tw.people).npc.name);
        const host = byRuler ? `${title} ${ruler}` : other;
        const events = [...HANDOUT_TICKET_EVENTS, ...water ? HANDOUT_TICKET_EVENTS_WATER : []].filter(e => ok(e, 70));
        const tavern = tw.taverns.length && typeof townTavern === 'function' ? townTavern(randomArray(tw.taverns)).name : '';
        const at = hamlet ? '' : `, ${district}`;   // a hamlet is its own one district
        let guest = '';   // drawn in the wording below, where it always was
        const where = [byRuler ? `The ${title}'s hall` : `${other}'s house${at}`, ...tavern ? [tavern + at] : [],
            hamlet ? 'The green' : `The great hall, ${district}`, `The temple of ${god}`].filter(w => w.length <= 90);
        return {
            style, head: randomArray(HANDOUT_TICKET_INVITE_HEADS), title: fill(randomArray(events)),
            text: `${host} requests the pleasure of your company${guest = randomArray(['', ' and that of one guest', ' and your companions'])}. ${fill(randomArray(HANDOUT_TICKET_EXTRA))}`.trim(),
            lines: hoTicketLines([['When', `${randomArray(HANDOUT_TICKET_DAYS.filter(d => ok(d, 90)))}, at the ${randomArray(HANDOUT_TICKET_BELLS)} bell`], ['Where', randomArray(where)],
                ['Dress', randomArray(HANDOUT_TICKET_DRESS)], ['Reply to', randomArray(HANDOUT_TICKET_REPLY.filter(r => ok(r, 90)))]]),
            no: rand() < 0.3 ? hoTicketNo(2) : '', stub: false, sign: byRuler ? ruler : other, seal: randomArray(Object.keys(HANDOUT_SEALS)),
            foot: hoInviteFoot(randomArray(HANDOUT_TICKET_INVITE_FOOTS), guest)
        };
    }
    if (style === 'passage') {
        const way = water ? 'water' : 'road';
        let to = townName(randomArray(TOWN_SETTING_KEYS));
        for (let k = 0; to === tw.name && k < 10; k++) to = townName(randomArray(TOWN_SETTING_KEYS));
        const mult = { poor: 0.5, prosperous: 2 }[tw.wealth] || 1, fare = Math.round(randomArray([0.5, 1, 2, 3, 5, 10]) * mult * 100) / 100;
        const head = fill(randomArray(HANDOUT_TICKET_LINES[way]));
        return {
            style, head: head.length <= 60 ? head : 'Passage Ticket', title: fill(randomArray((water ? HANDOUT_TICKET_BOATS : HANDOUT_TICKET_COACHES).filter(v => ok(v, 70)))),
            text: randomArray(HANDOUT_TICKET_TERMS[way]),
            lines: hoTicketLines([['From', tw.name], ['To', to], ['Departs', randomArray(HANDOUT_TICKET_LEAVES[way].filter(d => ok(d, 90)))],
                [water ? 'Berth' : 'Seat', randomArray(HANDOUT_TICKET_BERTHS[way])], ['Fare', `${formatCoins(fare)}, paid`]]),
            no: hoTicketNo(4), stub: true, sign: '', seal: '', foot: randomArray(HANDOUT_TICKET_PASSAGE_FOOTS)
        };
    }
    const enter = [`${hoCap(district)}, at any hour`, `The ${title}'s hall`, 'The town after curfew', 'The cells, to speak with the prisoner', `The vaults under the temple of ${god}`,
        'The gates, at any hour', 'The archive and its records'].filter(e => ok(e, 90));
    return {
        style, head: randomArray(HANDOUT_TICKET_PASS_HEADS), title: tw.name.slice(0, 70),
        text: `Let the bearer pass without hindrance, on the business of the ${title}${watch ? `, and let ${watch} give them such help as they ask` : ''}.`,
        lines: hoTicketLines([['Bearer', ''], ['May enter', randomArray(enter)], ['Good until', randomArray(HANDOUT_TICKET_UNTIL)]]),
        no: rand() < 0.5 ? hoTicketNo(3) : '', stub: false, sign: ruler, seal: randomArray(Object.keys(HANDOUT_SEALS)),
        foot: fill(randomArray(HANDOUT_TICKET_PASS_FOOTS.filter(f => watch || !/\{watch\}/.test(f))))
    };
}

// A quest's card: a pass its client signs, for the place the job is. Runs inside a withSeed.
function hoTicketFromQuest(q) {
    const g = q.giver, role = String(g.profession || '').toLowerCase();
    const near = q.realms && q.realms.city ? `, near ${q.realms.city}` : '';
    const place = hoCap(q.place) + ((hoCap(q.place) + near).length <= 90 ? near : '');
    return {
        style: 'pass', head: randomArray(HANDOUT_TICKET_PASS_HEADS), title: q.title.slice(0, 70),
        text: `Let the bearer pass without hindrance, on the business of ${hoNoNick(g.name)}${role ? `, ${role}` : ''}. ${randomArray(['Whatever they ask for, put it on my account.', 'They speak for me.', 'Help them, and you help me.', ''])}`.trim(),
        lines: hoTicketLines([['Bearer', ''], ['Bound for', place.length <= 90 ? place : ''], ['Good until', randomArray(HANDOUT_TICKET_UNTIL)]]),
        no: rand() < 0.5 ? hoTicketNo(3) : '', stub: false, sign: hoNoNick(g.name), seal: randomArray(Object.keys(HANDOUT_SEALS)),
        foot: randomArray(HANDOUT_TICKET_PASS_FOOTS.slice(1))
    };
}

// ── Tavern menu (F83) ──
// The Market Exchange goods a menu line follows (market-data.js ids): the SRD lines by name, any other dish
// by bread, cheese, and meat together, any other drink by ale. Rooms and baths aren't traded, so they keep the tavern's price.
const HANDOUT_MENU_MARKET = [[/^ale\b/i, ['ale-gallon']], [/^wine, common/i, ['wine-bottle']], [/^wine, fine/i, ['wine-fine-bottle']],
    [/^bread/i, ['bread-loaf']], [/^cheese/i, ['cheese-wedge']], [/^meat/i, ['meat-chunk']], [/^stabling/i, ['stabling-per-day']]];
const HANDOUT_MENU_KIN = { food: ['bread-loaf', 'cheese-wedge', 'meat-chunk'], drink: ['ale-gallon'], room: [] };

// A tavern's price at the market of time t: moved as far as its goods have moved from their base price.
function hoMenuPrice(name, gp, part, t) {
    const hit = HANDOUT_MENU_MARKET.find(([re]) => re.test(name));
    const goods = (hit ? hit[1] : HANDOUT_MENU_KIN[part] || []).map(id => MARKET_ITEMS.find(i => i.id === id)).filter(Boolean);
    if (!goods.length) return gp;
    const moved = goods.reduce((sum, i) => sum + marketPrice(i, t) / i.basePrice, 0) / goods.length;
    return Math.max(0.01, Math.round(gp * moved * 100) / 100);
}

const HANDOUT_MENU_SPECIALS = ['Today: {dish}', 'Special: {dish}', 'Cook recommends the {dish}', 'Ask for the {dish}', 'Fresh today: {dish}'];
const HANDOUT_MENU_GAMES = ['{game} at the corner table, {stake} a hand.', 'Game tonight: {game}, {stake} a hand.', '{game} in the back. {stake} to sit in.'];
const HANDOUT_MENU_FULL = ['No rooms tonight.', 'Full up. Ask about the hayloft.', 'No beds left. Don\'t ask.'];
const HANDOUT_MENU_FOOTS = ['No credit. Not even for heroes.', 'Prices change with the market bell.', 'Pay before you drink.',
    'Broken mugs are charged at the price of a full one.', 'Gold, silver, or copper. No gems, no IOUs, no "magic" beans.',
    'Tips go in the jar, not down the bard\'s shirt.', 'Coin weighed at the bar.', 'The house is not responsible for curses.'];

const hoNoArticle = s => /^(A|An|The) /.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;

function hoMenuFromTavern(tv) {
    const at = tv.at * MARKET_SLOT_MS;
    const line = (part, i) => ({ part, name: i.name.slice(0, 90), price: hoMenuPrice(i.name, i.gp, part, at),
        note: i.special ? 'House special' : i.known ? 'What we\'re known for' : '' });
    const items = [...tv.menu.food.map(i => line('food', i)), ...tv.menu.drink.map(i => line('drink', i)), ...tv.rooms.list.map(i => line('room', i))];
    // The chalked lines: the special, the game, and a full house.
    const special = tv.menu.food.find(i => i.special);
    const game = tv.game.name.replace(/^A /, 'a ');
    const notes = [
        special && rand() < 0.75 ? randomArray(HANDOUT_MENU_SPECIALS).replace('{dish}', special.name.replace(/\s*\(.*\)$/, '')) + '.' : '',
        rand() < 0.6 ? hoCap(randomArray(HANDOUT_MENU_GAMES).replace('{game}', game).replace('{stake}', formatCoins(tv.game.stake))) : '',
        tv.rooms.vacant ? '' : randomArray(HANDOUT_MENU_FULL)
    ].filter(Boolean);
    // Its own house rule, and maybe one more.
    const rules = [tv.rule];
    if (rand() < 0.6) {
        const more = TAVERN_RULES.concat(TAVERN_RULES_MORE).filter(r => r !== tv.rule);
        rules.push(randomArray(more));
    }
    const where = typeof tavernWhere === 'function' ? tavernWhere(tv) : tv.kind.where;
    return {
        ...HANDOUT_MENU_WORDS, name: tv.name, sign: `${hoCap(hoNoArticle(tv.kind.label))}, ${where}`.slice(0, 120), note: notes.join('\n'),
        items: items.slice(0, HANDOUT_LISTS.menu.max), rules: rules.join('\n'), keeper: hoNoNick(tv.owner.name), foot: randomArray(HANDOUT_MENU_FOOTS)
    };
}

// ── From a roll ───────────────────────────────────────────
function hoNpcLook(n) {
    const sentence = t => { t = hoCap(String(t || '').trim()); return t && !/[.!?]$/.test(t) ? t + '.' : t; };
    return [`${hoCap(n.race)} ${String(n.profession || '').toLowerCase()}, ${n.age} old`, n.build, n.hairLook, n.eyes && `${n.eyes} eyes`, n.feature]
        .filter(Boolean).map(sentence).join(' ');
}

function hoQuestNotice(q) {
    const g = q.giver;
    return {
        head: q.title,
        text: `${q.task} ${/^(within|before|by|no rush|whenever|yesterday|tonight)/i.test(q.deadline) ? `Wanted ${q.deadline.charAt(0).toLowerCase() + q.deadline.slice(1)}.` : `Deadline: ${q.deadline}.`}`,
        reward: q.reward.gp,
        contact: `Ask for ${g.name}, ${String(g.profession).toLowerCase()}`
    };
}

// The handout of type t that a source fills, or null when it can't fill that type.
function handoutFromSource(t, src) {
    if (!src || !HANDOUT_SOURCES[src.from].fills.includes(t)) return null;
    let body = null, small = null, jobs = null;
    const h = withSeed(deriveSeed(src.seed, 'handout-' + t), () => {
        let h = null;
        if (src.npc && t === 'wanted') {
            const n = src.npc;
            const [crime, tier] = randomArray(HANDOUT_CRIMES);
            h = {
                terms: randomArray(['Dead or Alive', 'Dead or Alive', 'Alive', 'Alive, Preferably', 'For Questioning']),
                name: n.name, alias: n.nickname || '', crime, look: hoNpcLook(n), portrait: true, likeness: `${n.race}-${n.gender}`,
                reward: randomArray(HANDOUT_REWARDS[tier]), paid: randomArray(HANDOUT_PAID), issuer: randomArray(HANDOUT_ISSUERS)
            };
        } else if (src.npc && t === 'letter') {
            const n = src.npc;
            h = {
                style: rand() < 0.5 ? 'letter' : 'note', to: randomArray(HANDOUT_LETTER_TO), re: hoCap(n.questHook),
                body: body = [randomArray(HANDOUT_LETTER_OPEN), randomArray(HANDOUT_LETTER_ASK), randomArray(HANDOUT_LETTER_END)],
                close: randomArray(HANDOUT_LETTER_CLOSE), from: n.name, title: n.profession, seal: randomArray(Object.keys(HANDOUT_SEALS))
            };
        } else if (src.quest && t === 'letter') {
            const q = src.quest, g = q.giver;
            const pay = `I will pay ${formatCoins(q.reward.gp)} for the job. ${questRewardText(q.reward)}`;
            h = {
                style: 'letter', to: randomArray(HANDOUT_LETTER_TO), re: q.title,
                body: body = [randomArray(HANDOUT_LETTER_OPEN), q.task, `When: ${q.deadline}.`, pay, randomArray(HANDOUT_LETTER_END)],
                close: randomArray(HANDOUT_LETTER_CLOSE), from: g.name, title: g.profession, seal: randomArray(Object.keys(HANDOUT_SEALS))
            };
        } else if (src.quest && t === 'board') {
            // The quest itself, then 2–4 more public jobs from the same seed, then 1–2 small notices.
            const q = src.quest;
            const more = randomInt(2, 4), fill = randomInt(1, 2);
            jobs = Array.from({ length: more }, (_, i) =>
                hoQuestNotice(rollQuest(deriveSeed(src.seed, 'board' + i), { level: q.level, size: q.size, job: randomArray(HANDOUT_PUBLIC_JOBS) })));
            const pool = [...HANDOUT_FILLER_NOTICES];
            small = Array.from({ length: fill }, () => ({ ...pool.splice(Math.floor(rand() * pool.length), 1)[0] }));
            const notices = [hoQuestNotice(q), ...jobs, ...small].slice(0, HANDOUT_LISTS.board.max);
            h = { title: randomArray(HANDOUT_BOARD_TITLES), notices };
        } else if (t === 'guild' && (src.quest || src.oneshot)) {
            // The client, where the trouble is, their plea, the fee, and its grade; the sheet's wording is the blank's.
            let by, place, ask, gp;
            if (src.quest) {
                const q = src.quest, g = q.giver;
                by = `${g.name}, ${String(g.profession || '').toLowerCase()}`;
                place = hoCap(q.place) + (q.realms && q.realms.city ? `, near ${q.realms.city}` : '');
                const first = g.firstName || g.name.split(' ')[0];
                const said = q.task.trim().split(/(?<=[.!?])\s+/);
                ask = hoGuildPlea([hoStop(`${randomArray(HANDOUT_GUILD_ASK)} ${hoLower(said[0], [first]).replace(/\.$/, '')}`), ...said.slice(1)].join(' '),
                    { client: first, names: [first, g.name], deadline: q.deadline, stakes: q.stakes });
                gp = q.reward.gp;
            } else {
                const o = src.oneshot, site = hoMapThe(o.site.name), names = [o.villain.name, o.town, o.site.name, o.patron.name];
                by = `${o.patron.name}, ${o.patron.role}`;
                place = `${o.site.name}, out from ${o.town}`;   // starts the line: keeps its capital
                // An article's job is its own sentence; a rolled one is what the patron wants done.
                ask = hoGuildPlea(o.given ? o.job : `${randomArray(HANDOUT_GUILD_WANT)} ${o.villain.name} dealt with and ${o.item} brought back from ${site}.`,
                    { client: o.patron.name, names, deadline: o.given ? '' : o.deadline, stakes: o.late });
                gp = o.reward;
            }
            const grade = hoGuildGrade(gp);
            h = { ...HANDOUT_GUILD_WORDS, no: String(randomInt(1, 9999)).padStart(4, '0'), by, place, ask,
                fee: formatCoins(gp) + randomArray(HANDOUT_GUILD_FEE[grade]), grade, c1: '', c2: '', c3: '', c4: '' };
        } else if (t === 'cipher' && (src.quest || src.oneshot)) {
            // A meeting, a password, an order: the quest's place and task, or a one-shot's prize and site, from the sender's side.
            const spot = randomArray(HANDOUT_CIPHER_SPOTS), when = randomArray(HANDOUT_CIPHER_TIMES), word = randomArray(HANDOUT_CIPHER_WORDS);
            let msg, signer;
            if (src.quest) {
                const q = src.quest, place = q.place;
                signer = q.giver.firstName || q.giver.name;
                msg = randomArray([
                    `Meet me at ${spot} ${when}. Come alone. The word at the door is ${word}.`,
                    `What you want is at ${place}. Go ${when}. If you are stopped, say ${word}.`,
                    `They are watching ${place}. Keep away from it. Wait for me at ${spot} ${when}.`,
                    `${hoStop(q.task.trim())} Tell no one. Meet at ${spot} ${when} and say ${word}.`,
                    `${hoCap(when)}, at ${spot}. Bring the money and say ${word}, nothing else.`
                ]);
            } else {
                const o = src.oneshot, site = hoMapThe(o.site.name);
                signer = o.villain.name;
                msg = randomArray([
                    `${hoCap(o.item)} is at ${site}. Let no one from ${o.town} near it. The word at the gate is ${word}.`,
                    `Meet at ${spot} ${when}. ${hoCap(o.item)} must leave ${site} before ${o.town} sends anyone.`,
                    `Someone in ${o.town} is asking about ${site}. Find out who. The word is ${word}.`,
                    `${hoCap(when)}, at ${spot}. Bring word of ${o.item}. Say ${word} at the door.`
                ]);
            }
            h = hoCipherNote(msg, signer);
        } else if (src.town && t === 'paper') {
            h = hoPaperFromTown(src.town, src.ctx);
        } else if (src.town && t === 'decree') {
            h = { ...hoDecreeFromTown(src.town, src.ctx), byLabel: 'By order of' };
        } else if (src.site && t === 'map') {
            h = hoMapFromSite(src.site);
        } else if (t === 'ticket' && (src.town || src.quest)) {
            h = { ...src.town ? hoTicketFromTown(src.town, src.ctx) : hoTicketFromQuest(src.quest), copies: '4', noLabel: 'No.' };
        } else if (src.tavern && t === 'menu') {
            h = hoMenuFromTavern(src.tavern);
        } else if (src.shop && t === 'prices') {
            const s = src.shop, def = SHOP_TYPES[s.type];
            h = {
                name: s.name, sub: `${def.label} · Prop. ${s.keeper.name}`, note: `"${s.greeting}"`, foot: randomArray(HANDOUT_SHOP_FOOT),
                items: shopPrices(s, s.at * MARKET_SLOT_MS).slice(0, HANDOUT_LISTS.prices.max).map(p => ({ name: p.name, price: p.price, note: p.sale ? 'Today only' : '' }))
            };
        }
        return h;
    });
    if (!h) return null;
    // The later draw (E7): newer lines in place of some of the old ones.
    withSeed(deriveSeed(src.seed, 'handout-' + t + '.more'), () => {
        if (t === 'wanted') {
            const all = HANDOUT_CRIMES.concat(HANDOUT_CRIMES_MORE);
            const crime = hoSwap(h.crime, HANDOUT_CRIMES, HANDOUT_CRIMES_MORE.map(c => c[0]));
            const tier = all.find(c => c[0] === crime)[1], was = all.find(c => c[0] === h.crime)[1];
            const reward = randomArray(HANDOUT_REWARDS[tier]);
            if (tier !== was) h.reward = reward;
            h.crime = crime;
            h.paid = hoSwap(h.paid, HANDOUT_PAID, HANDOUT_PAID_MORE);
            h.issuer = hoSwap(h.issuer, HANDOUT_ISSUERS, HANDOUT_ISSUERS_MORE);
        } else if (t === 'letter') {
            const last = body.length - 1;
            h.to = hoSwap(h.to, HANDOUT_LETTER_TO, HANDOUT_LETTER_TO_MORE);
            body[0] = hoSwap(body[0], HANDOUT_LETTER_OPEN, HANDOUT_LETTER_OPEN_MORE);
            if (src.npc) body[1] = hoSwap(body[1], HANDOUT_LETTER_ASK, HANDOUT_LETTER_ASK_MORE);
            body[last] = hoSwap(body[last], HANDOUT_LETTER_END, HANDOUT_LETTER_END_MORE);
            h.close = hoSwap(h.close, HANDOUT_LETTER_CLOSE, HANDOUT_LETTER_CLOSE_MORE);
        } else if (t === 'board') {
            h.title = hoSwap(h.title, HANDOUT_BOARD_TITLES, HANDOUT_BOARD_TITLES_MORE);
            // No two jobs on one board with the same title: a repeat is rolled again under its own seed.
            const heads = new Set([h.notices[0].head]);
            jobs.forEach((n, i) => {
                for (let k = 0; heads.has(n.head) && k < 20; k++) {
                    const q = src.quest;
                    Object.assign(n, hoQuestNotice(rollQuest(deriveSeed(src.seed, `board${i}.more${k}`), { level: q.level, size: q.size, job: randomArray(HANDOUT_PUBLIC_JOBS) })));
                }
                heads.add(n.head);
            });
            // The small notices, never one twice.
            const pool = HANDOUT_FILLER_NOTICES_MORE.slice();
            small.forEach(n => {
                const i = Math.floor(rand() * pool.length);
                if (rand() < pool.length / (HANDOUT_FILLER_NOTICES.length + pool.length)) Object.assign(n, pool.splice(i, 1)[0]);
            });
        } else if (t === 'prices') {
            h.foot = hoSwap(h.foot, HANDOUT_SHOP_FOOT, HANDOUT_SHOP_FOOT_MORE);
        }
    });
    if (body) h.body = body.join('\n\n');
    return handoutClean(t, { ...h, src: src.query });
}

// ── Drawing ───────────────────────────────────────────────
// Blank lines (or single line breaks) split paragraphs.
function hoParas(text, cls = '') {
    return String(text || '').split(/\n+/).map(s => s.trim()).filter(Boolean)
        .map(s => `<p${cls ? ` class="${cls}"` : ''}>${hoEsc(s)}</p>`).join('');
}

function hoSealSvg(color, initial) {
    const fill = HANDOUT_SEALS[color];
    if (!fill) return '';
    // A blobby wax edge: 18 bumps around a circle.
    const pts = Array.from({ length: 36 }, (_, i) => {
        const a = i / 36 * Math.PI * 2, r = i % 2 ? 44 : 48;
        return `${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`;
    }).join(' ');
    return `<svg class="ho-seal" viewBox="0 0 100 100" aria-hidden="true">
        <polygon points="${pts}" fill="${fill}"/>
        <circle cx="50" cy="50" r="33" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2.5"/>
        <circle cx="50" cy="50" r="38" fill="none" stroke="rgba(0,0,0,0.25)" stroke-width="1.5"/>
        <text x="50" y="52" text-anchor="middle" dominant-baseline="middle" fill="rgba(255,240,215,0.85)" font-family="Cinzel Decorative, serif" font-weight="700" font-size="34">${hoEsc(initial)}</text>
    </svg>`;
}

// The guild's compass star: four long points and four short over a ring.
function hoCompassSvg() {
    const pt = (a, r) => `${(50 + r * Math.sin(a)).toFixed(1)},${(50 - r * Math.cos(a)).toFixed(1)}`;
    const star = Array.from({ length: 16 }, (_, i) => pt(i * Math.PI / 8, i % 4 === 0 ? 48 : i % 2 ? 10 : 30)).join(' ');
    return `<svg class="ho-g-star" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="25" fill="none" stroke="currentColor" stroke-width="2.5"/>
        <polygon points="${star}" fill="currentColor"/>
    </svg>`;
}

const hoInitial = name => (String(name || '').trim().match(/\p{L}/u) || [''])[0].toUpperCase();

// A broadsheet's ads that have any words: [{ head, text, by, art }].
const hoPaperAds = h => [1, 2].map(i => ({ head: h[`ad${i}Head`], text: h[`ad${i}Text`], by: h[`ad${i}By`], art: h[`ad${i}Art`] }))
    .filter(a => a.head || a.text.trim() || a.by);

// ── Treasure map drawing (F81) ──
// A seeded generator of the drawing's own, so drawing a sheet never moves the page's rolls.
function hoMapRng(seed) {
    let a = seed >>> 0;
    return () => {
        a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
const HO_MAP_W = 300, HO_MAP_H = 200;
let hoMapHeight = HO_MAP_H;   // the drawing's height, as the last one drawn set it (a dungeon on fewer rows is shorter)
const hoN = v => Number(v.toFixed(1));

// A landmark's words at the first of its spots ([x, y], the baseline's middle) where they don't cover words already
// placed (placed: their boxes), else where they cover only rooms, else at the first spot; kept inside the drawing.
function hoMapLabel(text, spots, placed) {
    if (!text || !spots.length) return '';
    const half = text.length * 2.9 + 4;
    const box = ([x, y]) => {
        x = Math.max(half + 3, Math.min(HO_MAP_W - half - 3, x));
        y = Math.max(12, Math.min(hoMapHeight - 4, y));
        return { x, y, x0: x - half, x1: x + half, y0: y - 10, y1: y + 3 };
    };
    const clear = (b, all) => placed.every(o => !all && o.room || o.x1 <= b.x0 || b.x1 <= o.x0 || o.y1 <= b.y0 || b.y1 <= o.y0);
    // Rooms (room: true) give way first: words over a wall still read, words over words don't.
    const boxes = spots.map(box), b = boxes.find(x => clear(x, true)) || boxes.find(x => clear(x, false)) || boxes[0];
    placed.push(b);
    return `<text class="ho-m-label" x="${hoN(b.x)}" y="${hoN(b.y)}" text-anchor="middle">${hoEsc(text)}</text>`;
}

const hoMapX = (x, y) => `<path class="ho-m-x" d="M${hoN(x - 7)} ${hoN(y - 7)}L${hoN(x + 7)} ${hoN(y + 7)}M${hoN(x + 7)} ${hoN(y - 7)}L${hoN(x - 7)} ${hoN(y + 7)}"/>`;

// A dungeon corner: 5-7 rooms grown on a 4 x 3 grid from the way in (an arrow on the left), joined by
// passages, the dotted way through to the deepest room, where the X goes.
function hoMapDungeon(h, r) {
    const cols = 4, rows = 3, cw = 68, ch = 54, ox = 16, oy = 18;
    const n = 5 + Math.floor(r() * 3);
    const cells = [{ x: 0, y: Math.floor(r() * rows), p: -1, d: 0 }], taken = new Set([`0,${cells[0].y}`]);
    while (cells.length < n) {
        const opts = [];
        cells.forEach((c, i) => [[1, 0], [0, 1], [0, -1], [-1, 0]].forEach(([dx, dy]) => {
            const x = c.x + dx, y = c.y + dy;
            if (x >= 0 && y >= 0 && x < cols && y < rows && !taken.has(`${x},${y}`)) opts.push([i, x, y, dx === 1 ? 4 : 1]);
        }));
        if (!opts.length) break;
        let k = r() * opts.reduce((a, o) => a + o[3], 0), pick = opts[opts.length - 1];
        for (const o of opts) { if ((k -= o[3]) < 0) { pick = o; break; } }
        cells.push({ x: pick[1], y: pick[2], p: pick[0], d: cells[pick[0]].d + 1 });
        taken.add(`${pick[1]},${pick[2]}`);
    }
    // Up to the top row the rooms use (the drawing is cropped to the rows it uses: hoMapSvg reads the height).
    const top = Math.min(...cells.map(c => c.y));
    taken.clear();
    cells.forEach(c => { c.y -= top; taken.add(`${c.x},${c.y}`); });
    const used = Math.max(...cells.map(c => c.y)) + 1;
    cells.forEach(c => {
        c.w = 38 + Math.floor(r() * 18); c.h = 26 + Math.floor(r() * 14);
        c.cx = ox + c.x * cw + cw / 2; c.cy = oy + c.y * ch + ch / 2;
    });
    const deep = cells.reduce((b, c, i) => (c.d >= cells[b].d ? i : b), 0);
    const path = [];
    for (let i = deep; i >= 0; i = cells[i].p) path.unshift(cells[i]);
    // Passages: two lines from wall to wall (rooms on the grid line up across or down).
    const halls = cells.slice(1).map(c => {
        const q = cells[c.p], [a, b] = c.x === q.x ? (c.y < q.y ? [c, q] : [q, c]) : (c.x < q.x ? [c, q] : [q, c]);
        if (a.x === b.x) {
            const y1 = a.cy + a.h / 2, y2 = b.cy - b.h / 2;
            return `M${hoN(a.cx - 4)} ${hoN(y1)}V${hoN(y2)}M${hoN(a.cx + 4)} ${hoN(y1)}V${hoN(y2)}`;
        }
        const x1 = a.cx + a.w / 2, x2 = b.cx - b.w / 2;
        return `M${hoN(x1)} ${hoN(a.cy - 4)}H${hoN(x2)}M${hoN(x1)} ${hoN(a.cy + 4)}H${hoN(x2)}`;
    }).join('');
    const start = cells[0], left = start.cx - start.w / 2;
    // Rubble in a room off the way through, now and then.
    const side = cells.filter(c => !path.includes(c));
    const heap = side.length && r() < 0.7 ? side[Math.floor(r() * side.length)] : null;
    const rubble = heap ? Array.from({ length: 5 }, () =>
        `<circle cx="${hoN(heap.cx + (r() - 0.5) * heap.w * 0.6)}" cy="${hoN(heap.cy + (r() - 0.5) * heap.h * 0.5)}" r="${hoN(1 + r() * 1.6)}"/>`).join('') : '';
    const midRoom = path.length >= 3 ? path[Math.floor(path.length / 2)] : side[0] || null;
    const end = cells[deep];
    // A landmark goes under its room or over it (in the order asked), first where no room is in the way,
    // then anywhere it covers no other landmark. Rooms count as placed words, so labels keep off them.
    const placed = cells.map(c => ({ room: true, x0: c.cx - c.w / 2, x1: c.cx + c.w / 2, y0: c.cy - c.h / 2, y1: c.cy + c.h / 2 }));
    const label = (text, c, order) => {
        if (!text || !c) return '';
        const at = side => [c.cx, side > 0 ? c.cy + c.h / 2 + 11 : c.cy - c.h / 2 - 4];
        const sides = [...order.filter(s => !taken.has(`${c.x},${c.y + s}`)), ...order.filter(s => taken.has(`${c.x},${c.y + s}`))];
        // Then the same spots nudged left or right.
        const spots = sides.map(at);
        return hoMapLabel(text, [...spots, ...spots.flatMap(([x, y]) => [[x - 40, y], [x + 40, y]])], placed);
    };
    hoMapHeight = oy + used * ch + 22;
    return `<path class="ho-m-hall" d="${halls}"/>
        ${cells.map(c => `<rect class="ho-m-room" x="${hoN(c.cx - c.w / 2)}" y="${hoN(c.cy - c.h / 2)}" width="${c.w}" height="${c.h}" rx="1.5"/>`).join('')}
        ${rubble ? `<g class="ho-m-dots">${rubble}</g>` : ''}
        <path class="ho-m-hall" d="M3 ${hoN(start.cy)}H${hoN(left - 3)}M${hoN(left - 9)} ${hoN(start.cy - 5)}L${hoN(left - 3)} ${hoN(start.cy)}L${hoN(left - 9)} ${hoN(start.cy + 5)}"/>
        <polyline class="ho-m-path" points="${[[left + 4, start.cy], ...path.slice(1).map(c => [c.cx, c.cy])].map(([x, y]) => `${hoN(x)},${hoN(y)}`).join(' ')}"/>
        ${h.x ? hoMapX(end.cx, end.cy) : ''}
        ${label(h.mark3, end, [1, -1])}
        ${label(h.mark1, start, [1, -1])}
        ${label(h.mark2, midRoom, [-1, 1])}`;
}

// A stretch of coast: the sea along the top with waves, a rock or two, the land below with hills and trees,
// and the dotted way from the landing, past a landmark, to the X.
function hoMapCoast(h, r) {
    const base = 46 + r() * 22, freq = 1 + r() * 2.5, phase = r() * 6;
    const pts = [];
    for (let x = -10; x <= HO_MAP_W + 10; x += 16) pts.push([x, base + Math.sin(x / HO_MAP_W * Math.PI * freq + phase) * 13 + (r() - 0.5) * 12]);
    const coastY = x => {
        const i = Math.max(0, Math.min(pts.length - 2, Math.floor((x + 10) / 16))), [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
        return y1 + (y2 - y1) * (x - x1) / (x2 - x1);
    };
    let line = `M${pts[0][0]} ${hoN(pts[0][1])}`;
    for (let i = 1; i < pts.length - 1; i++) line += `Q${pts[i][0]} ${hoN(pts[i][1])} ${hoN((pts[i][0] + pts[i + 1][0]) / 2)} ${hoN((pts[i][1] + pts[i + 1][1]) / 2)}`;
    line += `L${pts[pts.length - 1][0]} ${hoN(pts[pts.length - 1][1])}`;
    const lx = 36 + r() * 60, ly = coastY(lx) + 6;
    const xx = 195 + r() * 75, xy = 140 + r() * 34;
    const mx = (lx + xx) / 2 + (r() - 0.5) * 50, my = Math.min(165, Math.max(coastY((lx + xx) / 2) + 36, (ly + xy) / 2 + (r() - 0.5) * 40));
    const way = `M${hoN(lx)} ${hoN(ly)}Q${hoN((lx + mx) / 2 + (r() - 0.5) * 30)} ${hoN((ly + my) / 2 + 10)} ${hoN(mx)} ${hoN(my)}T${hoN(xx)} ${hoN(xy)}`;
    // Keep the marks off the way and the words.
    const busy = [[lx, ly], [mx, my], [xx, xy], [(lx + mx) / 2, (ly + my) / 2], [(mx + xx) / 2, (my + xy) / 2], [lx, ly + 14], [mx, my - 10], [xx, xy + 18]];
    const clear = (x, y, d) => busy.every(([bx, by]) => Math.hypot(bx - x, by - y) > d);
    const waves = [], land = [];
    for (let k = 0; k < 40 && waves.length < 6; k++) {
        const x = 12 + r() * (HO_MAP_W - 34), y = 10 + r() * (coastY(x) - 26);
        if (y > 8 && y < coastY(x) - 14 && waves.every(([wx, wy]) => Math.hypot(wx - x, wy - y) > 30)) waves.push([x, y]);
    }
    for (let k = 0; k < 80 && land.length < 9; k++) {
        const x = 10 + r() * (HO_MAP_W - 20), y = coastY(x) + 20 + r() * (HO_MAP_H - coastY(x) - 30);
        if (y < HO_MAP_H - 8 && clear(x, y, 26) && land.every(([gx, gy]) => Math.hypot(gx - x, gy - y) > 24)) land.push([x, y, r() < 0.5]);
    }
    const rx = 30 + r() * (HO_MAP_W - 60), ry = Math.max(10, coastY(rx) - 22 - r() * 12);
    const placed = [];
    return `<path class="ho-m-sea" d="${line}L${HO_MAP_W + 10} -10L-10 -10Z"/>
        <path class="ho-m-coast" d="${line}"/>
        ${waves.length ? `<path class="ho-m-mark" d="${waves.map(([x, y]) => `M${hoN(x)} ${hoN(y)}q4 -4 8 0t8 0`).join('')}"/>` : ''}
        ${r() < 0.7 ? `<path class="ho-m-rock" d="M${hoN(rx - 7)} ${hoN(ry + 3)}q2 -7 7 -6q6 -1 7 6z"/>` : ''}
        ${land.length ? `<path class="ho-m-mark" d="${land.map(([x, y, hill]) => hill ? `M${hoN(x - 8)} ${hoN(y)}q8 -11 16 0` : `M${hoN(x)} ${hoN(y)}v-6m-4 -4a4 4 0 1 0 8 0a4 4 0 1 0 -8 0`).join('')}"/>` : ''}
        <path class="ho-m-path" d="${way}"/>
        ${h.x ? hoMapX(xx, xy) : `<circle class="ho-m-dot" cx="${hoN(xx)}" cy="${hoN(xy)}" r="2.5"/>`}
        ${hoMapLabel(h.mark3, [[xx, xy + 20], [xx, xy - 11]], placed)}
        ${hoMapLabel(h.mark1, [[lx, ly + 14], [lx + 34, ly + 24]], placed)}
        ${hoMapLabel(h.mark2, [[mx, my - 10], [mx, my + 16], [mx - 30, my + 26], [mx + 30, my - 20]], placed)}`;
}

function hoMapSvg(h) {
    if (!h.drawing) return '';
    const r = hoMapRng(Number(h.shape) * 7919 + (h.drawing === 'coast' ? 104729 : 0));
    hoMapHeight = HO_MAP_H;
    const inner = h.drawing === 'coast' ? hoMapCoast(h, r) : hoMapDungeon(h, r);
    return `<svg class="ho-m-svg" viewBox="0 0 ${HO_MAP_W} ${hoMapHeight}" role="img" aria-label="A hand-drawn map of ${h.drawing === 'coast' ? 'a stretch of coast' : 'a dungeon corner'}">${inner}</svg>`;
}

// A torn edge for the scrap (a clip-path polygon), its tears seeded by the drawing.
function hoMapTorn(seed) {
    const r = hoMapRng(seed), d = () => hoN(r() * r() * 3.4 + 0.2), pts = [];
    for (let i = 0; i < 14; i++) pts.push([i / 14 * 100, d()]);
    for (let i = 0; i < 10; i++) pts.push([100 - d(), i / 10 * 100]);
    for (let i = 0; i < 14; i++) pts.push([100 - i / 14 * 100, 100 - d()]);
    for (let i = 0; i < 10; i++) pts.push([d(), 100 - i / 10 * 100]);
    return `polygon(${pts.map(([x, y]) => `${hoN(x)}% ${hoN(y)}%`).join(',')})`;
}

// The handout as a sheet. ink: a plain white sheet that saves printer ink.
function handoutSheetHtml(h, ink = false) {
    const sheet = (cls, inner) => `<div class="ho-sheet ho-${cls}${ink ? ' ho-ink' : ''}">${inner}</div>`;
    if (h.t === 'wanted') {
        return sheet('wanted', `
            <div class="ho-wanted-head">Wanted</div>
            ${h.terms ? `<div class="ho-wanted-terms">${hoEsc(h.terms)}</div>` : ''}
            ${!h.portrait ? '' : h.likeness
                ? `<div class="ho-portrait ho-has-sketch"><img src="img/wanted/${hoEsc(h.likeness)}.webp" alt="A sketched likeness"></div>`
                : '<div class="ho-portrait"><span>Likeness</span></div>'}
            <div class="ho-wanted-name">${hoEsc(h.name || 'Name Unknown')}</div>
            ${h.alias ? `<div class="ho-wanted-alias">also known as “${hoEsc(h.alias)}”</div>` : ''}
            ${h.crime ? `<div class="ho-rule"></div><div class="ho-wanted-label">For the crime of</div><div class="ho-wanted-crime">${hoEsc(h.crime)}</div>` : ''}
            ${h.look ? `<div class="ho-wanted-look">${hoEsc(h.look)}</div>` : ''}
            ${h.reward ? `<div class="ho-wanted-reward"><span>Reward</span>${hoEsc(formatCoins(h.reward))}</div>` : ''}
            ${h.paid ? `<div class="ho-wanted-paid">${hoEsc(h.paid)}</div>` : ''}
            ${h.issuer ? `<div class="ho-wanted-issuer">${hoEsc(h.issuer)}</div>` : ''}`);
    }
    if (h.t === 'letter') {
        return sheet(`letter${h.style === 'note' ? ' ho-note' : ''}`, `
            ${h.to ? `<p class="ho-letter-to">${hoEsc(h.to)},</p>` : ''}
            ${h.re ? `<p class="ho-letter-re">Re: ${hoEsc(h.re)}</p>` : ''}
            <div class="ho-letter-body">${hoParas(h.body) || '<p class="ho-faint">…</p>'}</div>
            <div class="ho-letter-sign">
                ${h.close ? `<p class="ho-letter-close">${hoEsc(h.close)}</p>` : ''}
                ${h.from ? `<p class="ho-letter-from">${hoEsc(h.from)}</p>` : ''}
                ${h.title ? `<p class="ho-letter-title">${hoEsc(h.title)}</p>` : ''}
            </div>
            ${hoSealSvg(h.seal, hoInitial(h.from) || '✦')}`);
    }
    if (h.t === 'board') {
        const tilts = [-1.6, 1.1, -0.6, 1.8, -1.2, 0.7];
        return sheet('board', `
            <div class="ho-board-title">${hoEsc(h.title || 'Notices')}</div>
            <div class="ho-board-grid">${h.notices.map((n, i) => `
                <div class="ho-notice" style="--tilt:${tilts[i % tilts.length]}deg">
                    <span class="ho-pin" aria-hidden="true"></span>
                    ${n.head ? `<div class="ho-notice-head">${hoEsc(n.head)}</div>` : ''}
                    ${hoParas(n.text, 'ho-notice-text')}
                    ${n.reward ? `<div class="ho-notice-reward">Reward: ${hoEsc(formatCoins(n.reward))}</div>` : ''}
                    ${n.contact ? `<div class="ho-notice-contact">${hoEsc(n.contact)}</div>` : ''}
                </div>`).join('')}
            </div>`);
    }
    if (h.t === 'guild') {
        const label = text => text ? `<div class="ho-g-label">${hoEsc(text)}</div>` : '';
        const line = (lab, v) => `<div class="ho-g-field">${label(lab)}<div class="ho-hand ho-g-line">${hoEsc(v) || '&nbsp;'}</div></div>`;
        const grades = [1, 2, 3, 4].filter(i => h['grade' + i]).map(i =>
            `<span class="ho-g-grade"><span class="ho-g-box${h.grade === String(i) ? ' ho-g-ticked' : ''}" aria-hidden="true"></span>${hoEsc(h['grade' + i])}</span>`).join('');
        const clerk = [1, 2, 3, 4].map(i => [h[`c${i}Label`], h['c' + i]]).filter(([l, v]) => l || v);
        return sheet('guild', `
            <span class="ho-g-hole" aria-hidden="true"></span>
            <div class="ho-g-head">
                ${hoCompassSvg()}
                <div class="ho-g-title">
                    ${h.name ? `<div class="ho-g-name">${hoEsc(h.name)}</div>` : ''}
                    ${h.sub ? `<div class="ho-g-sub">${hoEsc(h.sub)}</div>` : ''}
                </div>
                ${h.noLabel || h.no ? `<div class="ho-g-no">${label(h.noLabel)}${h.no ? `<div class="ho-g-num">${hoEsc(h.no)}</div>` : ''}</div>` : ''}
            </div>
            <div class="ho-g-pair">${line(h.byLabel, h.by)}${line(h.placeLabel, h.place)}</div>
            <div class="ho-g-askwrap">
                ${label(h.askLabel)}
                <div class="ho-g-ask${h.stamp ? ' ho-g-stamped' : ''}">
                    <div class="ho-hand ho-g-plea">${hoParas(h.ask)}</div>
                    ${h.stamp ? `<div class="ho-g-stamp">${hoEsc(h.stamp)}</div>` : ''}
                </div>
            </div>
            <div class="ho-g-pair ho-g-feerow">
                ${line(h.feeLabel, h.fee)}
                ${h.gradeLabel || grades ? `<div class="ho-g-field">${label(h.gradeLabel)}<div class="ho-g-grades">${grades}</div></div>` : ''}
            </div>
            ${clerk.length || h.clerkLabel ? `<div class="ho-g-clerk">${label(h.clerkLabel)}
                <div class="ho-g-clerk-lines">${clerk.map(([l, v]) => `<div class="ho-g-sign">${l ? `<span class="ho-g-signlabel">${hoEsc(l)}</span>` : ''}<span class="ho-hand ho-g-line">${hoEsc(v) || '&nbsp;'}</span></div>`).join('')}</div>
            </div>` : ''}
            ${h.foot ? `<div class="ho-g-foot">${hoEsc(h.foot)}</div>` : ''}`);
    }
    if (h.t === 'paper') {
        const pic = (art, cls) => art ? `<img class="${cls}" src="img/woodcut/${hoEsc(art)}.webp" alt="">` : '';
        const ads = hoPaperAds(h);
        const strip = h.dateline || h.motto || h.price;
        const lead = h.leadText.trim() || h.leadArt;
        return sheet(`paper ho-p-cols${h.cols}`, `
            ${h.name || h.ears ? `<div class="ho-p-mast">${h.ears ? pic('weather-vane', 'ho-p-ear') : ''}<div class="ho-p-name">${hoEsc(h.name)}</div>${h.ears ? pic('paperboy', 'ho-p-ear') : ''}</div>` : ''}
            ${strip ? `<div class="ho-p-strip"><span class="ho-p-date">${hoEsc(h.dateline)}</span><span class="ho-p-motto">${hoEsc(h.motto)}</span><span class="ho-p-price">${hoEsc(h.price)}</span></div>` : ''}
            ${h.leadHead ? `<div class="ho-p-head">${hoEsc(h.leadHead)}</div>` : ''}
            <div class="ho-p-body">
                ${lead ? `<div class="ho-p-lead">${pic(h.leadArt, 'ho-p-art')}${hoParas(h.leadText)}</div>` : ''}
                ${h.stories.filter(s => s.head || s.text.trim()).map(s => `<div class="ho-p-story">${s.head ? `<div class="ho-p-story-head">${hoEsc(s.head)}</div>` : ''}${hoParas(s.text)}</div>`).join('')}
                ${ads.length ? `<div class="ho-p-ads">${h.adsLabel ? `<div class="ho-p-adslabel">${hoEsc(h.adsLabel)}</div>` : ''}${ads.map(a => `
                    <div class="ho-p-ad">${pic(a.art, 'ho-p-adart')}${a.head ? `<div class="ho-p-adhead">${hoEsc(a.head)}</div>` : ''}${hoParas(a.text)}${a.by ? `<div class="ho-p-adby">${hoEsc(a.by)}</div>` : ''}</div>`).join('')}
                </div>` : ''}
            </div>`);
    }
    if (h.t === 'cipher') {
        const glyphs = h.code === 'runes' || h.code === 'pigpen', abc = hoCipherAlphabet(h);
        const ch = c => typeof c !== 'number' ? hoEsc(c) : glyphs ? hoGlyphSvg(h.code, c) : abc[c];
        const coded = h.code === 'mirror'
            ? `<div class="ho-hand ho-c-mirror">${hoParas(h.msg)}</div>`
            : `<div class="ho-c-code${glyphs ? ' ho-c-glyphs' : ''}">${hoCipherWords(h).map(words =>
                `<p>${words.map(w => `<span class="ho-c-word">${w.map(ch).join('')}</span>`).join(' ')}</p>`).join('')}</div>`;
        const note = sheet('cipher', `
            ${h.head ? `<div class="ho-c-head">${hoEsc(h.head)}</div>` : ''}
            ${h.msg.trim() && hoCipherCoded(h) ? coded : '<p class="ho-faint ho-c-code">…</p>'}
            ${h.hint ? `<div class="ho-c-hint">${hoEsc(h.hint)}</div>` : ''}
            ${h.sign ? `<div class="ho-hand ho-c-sign">${hoEsc(h.sign)}</div>` : ''}`);
        if (!h.key) return note;
        // The DM's sheet: the alphabet (plain over coded, or each letter with its glyph) and the plain message.
        const table = abc
            ? `<table class="ho-c-abc"><tr>${[...HO_ABC].map(c => `<td>${c}</td>`).join('')}</tr><tr class="ho-c-to">${[...abc].map(c => `<td>${c}</td>`).join('')}</tr></table>`
            : glyphs ? `<div class="ho-c-glyphkey">${[...HO_ABC].map((c, i) => `<span><b>${c}</b>${hoGlyphSvg(h.code, i)}</span>`).join('')}</div>` : '';
        return note + sheet('cipher-key', `
            ${h.keyLabel ? `<div class="ho-c-keyhead">${hoEsc(h.keyLabel)}</div>` : ''}
            ${h.code === 'keyword' && h.keyword ? `<div class="ho-c-keyword">${hoEsc(hoCipherCaps(h.keyword))}</div>` : ''}
            ${table}
            ${h.plainLabel ? `<div class="ho-c-plainlabel">${hoEsc(h.plainLabel)}</div>` : ''}
            <div class="ho-c-plain">${hoParas(h.msg) || '<p class="ho-faint">…</p>'}</div>`);
    }
    if (h.t === 'decree') {
        // The seal takes the signer's initial; the ribbon hangs under it (no seal, no ribbon).
        const seal = hoSealSvg(h.seal, hoInitial(h.sign || h.issuer) || '✦');
        const ribbon = seal && h.ribbon ? `<svg class="ho-d-ribbon" viewBox="0 0 100 110" aria-hidden="true" style="--ho-wax:${HANDOUT_SEALS[h.seal]}">
            <path d="M40 30L18 104L30 96L37 109L55 36Z"/><path d="M60 30L82 104L70 96L63 109L45 36Z"/></svg>` : '';
        return sheet('decree', `
            ${h.head ? `<div class="ho-d-head">${hoEsc(h.head)}</div>` : ''}
            ${h.byLabel ? `<div class="ho-d-by">${hoEsc(h.byLabel)}</div>` : ''}
            ${h.issuer ? `<div class="ho-d-issuer">${hoEsc(h.issuer)}</div>` : ''}
            ${h.title ? `<div class="ho-d-title">${hoEsc(h.title)}</div>` : ''}
            <div class="ho-d-orn" aria-hidden="true"></div>
            ${h.subject ? `<div class="ho-d-subject">${hoEsc(h.subject)}</div>` : ''}
            <div class="ho-d-text">${hoParas(h.text) || '<p class="ho-faint">…</p>'}</div>
            ${h.penalty ? `<div class="ho-d-penalty">${hoParas(h.penalty)}</div>` : ''}
            ${h.date ? `<div class="ho-d-date">${hoEsc(h.date)}</div>` : ''}
            ${h.sign || seal ? `<div class="ho-d-close">
                <div class="ho-d-sign">${h.sign ? `<div class="ho-hand ho-d-signed">${hoEsc(h.sign)}</div>` : ''}</div>
                ${seal ? `<div class="ho-d-wax${ribbon ? ' ho-d-ribboned' : ''}">${ribbon}${seal}</div>` : ''}
            </div>` : ''}
            ${h.foot ? `<div class="ho-d-foot">${hoEsc(h.foot)}</div>` : ''}`);
    }
    if (h.t === 'map') {
        // Torn and scorched in the Illustrated style; plain edges and lines in Ink saver.
        const scrap = (cls, seed, inner) => `<div class="ho-m-wrap"><div class="ho-sheet ${cls}${ink ? ' ho-ink' : ''}"${ink ? '' : ` style="clip-path:${hoMapTorn(seed)}"`}>${inner}</div></div>`;
        const front = scrap('ho-map', Number(h.shape), `
            ${h.compass ? `<div class="ho-m-compass">${hoCompassSvg()}<span>N</span></div>` : ''}
            ${h.head ? `<div class="ho-hand ho-m-head">${hoEsc(h.head)}</div>` : ''}
            ${h.drawing ? `<div class="ho-m-draw">${hoMapSvg(h)}</div>` : ''}
            ${h.clue.trim() ? `<div class="ho-hand ho-m-clue">${hoParas(h.clue)}</div>` : h.drawing || h.head ? '' : '<p class="ho-faint">…</p>'}`);
        if (!h.back) return front;
        return front + scrap('ho-map-back', Number(h.shape) + 977, `
            ${h.backLabel ? `<div class="ho-m-backlabel">${hoEsc(h.backLabel)}</div>` : ''}
            <div class="ho-hand ho-m-backtext">${hoParas(h.backText) || '<p class="ho-faint">…</p>'}</div>
            ${h.backSign ? `<div class="ho-hand ho-m-sign">${hoEsc(h.backSign)}</div>` : ''}`);
    }
    if (h.t === 'ticket') {
        // One card, drawn copies times; a stub (when on) carries the number torn off at the door.
        const n = Number(h.copies) || 1, lines = h.lines.filter(l => l.label || l.text);
        const no = h.no ? `<span class="ho-t-no">${h.noLabel ? `<span class="ho-t-nolabel">${hoEsc(h.noLabel)}</span> ` : ''}${hoEsc(h.no)}</span>` : '';
        const seal = hoSealSvg(h.seal, hoInitial(h.sign) || '✦');
        const close = h.sign || seal || no && !h.stub;
        const card = `<div class="ho-sheet ho-t-card ho-t-${h.style}${h.stub ? ' ho-t-stubbed' : ''}${ink ? ' ho-ink' : ''}">
            ${h.stub ? `<div class="ho-t-stub">${h.head ? `<span class="ho-t-stubhead">${hoEsc(h.head)}</span>` : ''}${no}</div>` : ''}
            <div class="ho-t-main">
                ${h.head ? `<div class="ho-t-head">${hoEsc(h.head)}</div>` : ''}
                ${h.title ? `<div class="ho-t-title">${hoEsc(h.title)}</div>` : ''}
                ${h.text.trim() ? `<div class="ho-t-text">${hoParas(h.text)}</div>` : ''}
                ${lines.length ? `<div class="ho-t-lines">${lines.map(l => `<div class="ho-t-line">${l.label ? `<span class="ho-t-label">${hoEsc(l.label)}</span>` : ''}<span class="ho-hand ho-t-fill">${hoEsc(l.text) || '&nbsp;'}</span></div>`).join('')}</div>` : ''}
                ${close ? `<div class="ho-t-close">${h.stub ? '' : no}<span class="ho-hand ho-t-sign">${hoEsc(h.sign)}</span>${seal}</div>` : ''}
                ${h.foot ? `<div class="ho-t-foot">${hoEsc(h.foot)}</div>` : ''}
            </div>
        </div>`;
        return `<div class="ho-tickets${n > 1 ? ' ho-t-many' : ''}">${card.repeat(n)}</div>`;
    }
    if (h.t === 'menu') {
        // The parts in their fixed order, each under its heading; a part with no lines isn't drawn.
        const parts = HANDOUT_MENU_PARTS.map(([part]) => ({ head: h[part + 'Label'], rows: h.items.filter(i => i.part === part && (i.name || i.price)) }))
            .filter(p => p.rows.length);
        const rules = String(h.rules || '').split(/\n+/).map(r => r.trim()).filter(Boolean);
        return sheet(`menu ho-menu-${h.look}`, `
            <div class="ho-mn-name">${hoEsc(h.name || 'Bill of Fare')}</div>
            ${h.sign ? `<div class="ho-mn-sign">${hoEsc(h.sign)}</div>` : ''}
            ${h.note.trim() ? `<div class="ho-hand ho-mn-note">${hoParas(h.note)}</div>` : ''}
            ${parts.map(p => `<div class="ho-mn-part">
                ${p.head ? `<div class="ho-mn-head">${hoEsc(p.head)}</div>` : ''}
                <ul class="ho-mn-list">${p.rows.map(i => `
                    <li><span class="ho-mn-item">${hoEsc(i.name)}${i.note ? ` <em>${hoEsc(i.note)}</em>` : ''}</span><span class="ho-dots"></span><span class="ho-hand ho-mn-price">${i.price ? hoEsc(formatCoins(i.price, true)) : ''}</span></li>`).join('')}
                </ul></div>`).join('') || (h.note.trim() ? '' : '<p class="ho-faint">…</p>')}
            ${rules.length ? `<div class="ho-mn-rules">${h.rulesLabel ? `<div class="ho-mn-head">${hoEsc(h.rulesLabel)}</div>` : ''}<ul>${rules.map(r => `<li>${hoEsc(r)}</li>`).join('')}</ul></div>` : ''}
            ${h.keeper ? `<div class="ho-mn-keeper">${h.keeperLabel ? `<span>${hoEsc(h.keeperLabel)}</span> ` : ''}<span class="ho-hand">${hoEsc(h.keeper)}</span></div>` : ''}
            ${h.foot ? `<div class="ho-mn-foot">${hoEsc(h.foot)}</div>` : ''}`);
    }
    if (h.t === 'prices') {
        return sheet('prices', `
            <div class="ho-prices-name">${hoEsc(h.name || 'Price List')}</div>
            ${h.sub ? `<div class="ho-prices-sub">${hoEsc(h.sub)}</div>` : ''}
            ${h.note ? `<p class="ho-prices-note">${hoEsc(h.note)}</p>` : ''}
            <ul class="ho-prices-list">${h.items.filter(i => i.name || i.price).map(i => `
                <li><span class="ho-item">${hoEsc(i.name)}${i.note ? ` <em>${hoEsc(i.note)}</em>` : ''}</span><span class="ho-dots"></span><span class="ho-price">${i.price ? hoEsc(formatCoins(i.price, true)) : ''}</span></li>`).join('')}
            </ul>
            ${h.foot ? `<div class="ho-prices-foot">${hoEsc(h.foot)}</div>` : ''}`);
    }
    return '';
}

// ── Plain text for Copy ───────────────────────────────────
function handoutText(h) {
    const lines = [];
    if (h.t === 'wanted') {
        lines.push(`WANTED${h.terms ? `: ${h.terms.toUpperCase()}` : ''}`, h.name || 'Name unknown');
        if (h.alias) lines.push(`Also known as "${h.alias}"`);
        if (h.crime) lines.push(`For the crime of: ${h.crime}`);
        if (h.look) lines.push(`Description: ${h.look}`);
        if (h.reward) lines.push(`Reward: ${formatCoins(h.reward)}.${h.paid ? ` ${h.paid}` : ''}`);
        else if (h.paid) lines.push(h.paid);
        if (h.issuer) lines.push(h.issuer);
    } else if (h.t === 'letter') {
        if (h.to) lines.push(`${h.to},`, '');
        if (h.re) lines.push(`Re: ${h.re}`, '');
        if (h.body) lines.push(h.body.trim(), '');
        [h.close, h.from, h.title].filter(Boolean).forEach(l => lines.push(l));
    } else if (h.t === 'board') {
        lines.push((h.title || 'Notices').toUpperCase());
        h.notices.forEach(n => {
            lines.push('', `- ${n.head || 'Notice'}${n.text ? `: ${n.text.replace(/\s*\n+\s*/g, ' ')}` : ''}`);
            if (n.reward) lines.push(`  Reward: ${formatCoins(n.reward)}`);
            if (n.contact) lines.push(`  ${n.contact}`);
        });
    } else if (h.t === 'prices') {
        lines.push(h.name || 'Price List');
        if (h.sub) lines.push(h.sub);
        if (h.note) lines.push(h.note);
        lines.push('');
        h.items.filter(i => i.name || i.price).forEach(i => lines.push(`- ${i.name}${i.note ? ` (${i.note})` : ''}${i.price ? `: ${formatCoins(i.price, true)}` : ''}`));
        if (h.foot) lines.push('', h.foot);
    } else if (h.t === 'guild') {
        // "Request No. 0412", "Filed by: …"
        const lab = (l, v) => l && v ? `${l}${/[.:]$/.test(l) ? '' : ':'} ${v}` : l || v;
        if (h.name) lines.push(h.name.toUpperCase());
        if (h.sub) lines.push(h.sub);
        if (h.noLabel || h.no) lines.push(lab(h.noLabel, h.no));
        lines.push('');
        [[h.byLabel, h.by], [h.placeLabel, h.place]].forEach(([l, v]) => { if (l || v) lines.push(lab(l, v)); });
        if (h.askLabel) lines.push('', `${h.askLabel}:`);
        if (h.ask.trim()) lines.push(h.askLabel ? h.ask.trim() : `\n${h.ask.trim()}`);
        if (h.stamp) lines.push(`[${h.stamp.toUpperCase()}]`);
        lines.push('');
        if (h.feeLabel || h.fee) lines.push(lab(h.feeLabel, h.fee));
        const grades = [1, 2, 3, 4].filter(i => h['grade' + i]).map(i => `[${h.grade === String(i) ? 'x' : ' '}] ${h['grade' + i]}`).join(' ');
        if (h.gradeLabel || grades) lines.push(lab(h.gradeLabel, grades));
        const clerk = [1, 2, 3, 4].map(i => [h[`c${i}Label`], h['c' + i]]).filter(([l, v]) => l || v);
        if (h.clerkLabel) lines.push('', `${h.clerkLabel}:`);
        else if (clerk.length) lines.push('');
        clerk.forEach(([l, v]) => lines.push(`${l ? `${l}: ` : ''}${v || '____________'}`));
        if (h.foot) lines.push('', h.foot);
    } else if (h.t === 'paper') {
        const flat = s => s.trim().replace(/\n{2,}/g, '\n\n');
        if (h.name) lines.push(h.name.toUpperCase());
        const strip = [h.dateline, h.motto, h.price].filter(Boolean).join(' · ');
        if (strip) lines.push(strip);
        if (h.leadHead) lines.push('', h.leadHead.toUpperCase());
        if (h.leadText.trim()) lines.push('', flat(h.leadText));
        h.stories.filter(s => s.head || s.text.trim()).forEach(s => {
            lines.push('');
            if (s.head) lines.push(s.head.toUpperCase());
            if (s.text.trim()) lines.push(flat(s.text));
        });
        const ads = hoPaperAds(h);
        if (ads.length) {
            lines.push('');
            if (h.adsLabel) lines.push(`${h.adsLabel}:`);
            ads.forEach(a => lines.push(`- ${[a.head, a.text.trim().replace(/\s*\n+\s*/g, ' '), a.by && `(${a.by})`].filter(Boolean).join(' ')}`));
        }
    } else if (h.t === 'cipher') {
        // The key and the plain message only when the key sheet is on.
        if (h.head) lines.push(h.head, '');
        lines.push(hoCipherCoded(h) || '…');
        if (h.hint) lines.push('', h.hint);
        if (h.sign) lines.push('', h.sign);
        if (h.key) {
            const abc = hoCipherAlphabet(h);
            lines.push('', '---', '');
            if (h.keyLabel) lines.push(h.keyLabel.toUpperCase());
            if (h.code === 'keyword' && h.keyword) lines.push(hoCipherCaps(h.keyword));
            if (abc) lines.push([...HO_ABC].join(' '), [...abc].join(' '));
            else if (h.code !== 'mirror') lines.push([...HO_ABC].map((c, i) => `${c}=${h.code === 'runes' ? HANDOUT_RUNES[i].c : HANDOUT_PIGPEN[i].c}`).join(' '));
            if (h.plainLabel) lines.push('', `${h.plainLabel}:`);
            if (h.msg.trim()) lines.push(h.msg.trim());
        }
    } else if (h.t === 'decree') {
        if (h.head) lines.push(h.head.toUpperCase(), '');
        [h.byLabel, h.issuer, h.title].filter(Boolean).forEach(l => lines.push(l));
        if (h.subject) lines.push('', h.subject.toUpperCase());
        if (h.text.trim()) lines.push('', h.text.trim().replace(/\n{2,}/g, '\n\n'));
        if (h.penalty.trim()) lines.push('', h.penalty.trim());
        if (h.date) lines.push('', h.date);
        if (h.sign) lines.push('', h.sign);
        if (h.foot) lines.push('', h.foot);
    } else if (h.t === 'map') {
        // The drawing as words: what it shows, its landmarks, and the X.
        if (h.head) lines.push(h.head.toUpperCase(), '');
        const marks = [h.mark1, h.mark2, h.mark3].filter(Boolean);
        if (h.drawing) lines.push(`[A map of ${h.drawing === 'coast' ? 'a stretch of coast' : 'a dungeon corner'}${marks.length ? `, marked ${marks.join(', ')}` : ''}${h.x ? '. X marks the spot' : ''}.]`);
        if (h.clue.trim()) lines.push('', h.clue.trim());
        if (h.back && (h.backText.trim() || h.backSign)) {
            lines.push('', '---', '');
            if (h.backLabel) lines.push(`${h.backLabel}:`);
            if (h.backText.trim()) lines.push(h.backText.trim().replace(/\n{2,}/g, '\n\n'));
            if (h.backSign) lines.push('', h.backSign);
        }
    } else if (h.t === 'ticket') {
        // One card's words (the sheet repeats it).
        if (h.head) lines.push(h.head.toUpperCase());
        if (h.title) lines.push(h.title);
        if (h.text.trim()) lines.push('', h.text.trim().replace(/\n{2,}/g, '\n\n'));
        const rows = h.lines.filter(l => l.label || l.text);
        if (rows.length) lines.push('');
        rows.forEach(l => lines.push(`${l.label ? `${l.label}: ` : ''}${l.text || '____________'}`));
        if (h.no) lines.push('', `${h.noLabel ? `${h.noLabel} ` : ''}${h.no}`);
        if (h.sign) lines.push('', h.sign);
        if (h.foot) lines.push('', h.foot);
    } else if (h.t === 'menu') {
        lines.push((h.name || 'Bill of Fare').toUpperCase());
        if (h.sign) lines.push(h.sign);
        if (h.note.trim()) lines.push('', h.note.trim().replace(/\n{2,}/g, '\n'));
        HANDOUT_MENU_PARTS.forEach(([part]) => {
            const rows = h.items.filter(i => i.part === part && (i.name || i.price));
            if (!rows.length) return;
            lines.push('');
            if (h[part + 'Label']) lines.push(`${h[part + 'Label']}:`);
            rows.forEach(i => lines.push(`- ${i.name}${i.note ? ` (${i.note})` : ''}${i.price ? `: ${formatCoins(i.price, true)}` : ''}`));
        });
        const rules = String(h.rules || '').split(/\n+/).map(r => r.trim()).filter(Boolean);
        if (rules.length) {
            lines.push('');
            if (h.rulesLabel) lines.push(`${h.rulesLabel}:`);
            rules.forEach(r => lines.push(`- ${r}`));
        }
        if (h.keeper) lines.push('', `${h.keeperLabel ? `${h.keeperLabel}: ` : ''}${h.keeper}`);
        if (h.foot) lines.push('', h.foot);
    }
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
