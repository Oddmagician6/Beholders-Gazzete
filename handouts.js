/* ============================================
   HANDOUT MAKER PAGE (F48)
   The form and live preview for handout-engine.js. One handout of each type is kept
   in localStorage (gazette-handouts = { t, ink, forms: { wanted, letter, board, prices, guild, paper, cipher, decree, map, ticket, menu } }),
   so switching types or reloading keeps what you typed.
   A field marked keep (a guild's name, labels, and grades) is the sheet's own wording: filling a
   handout from a roll or a link leaves it as you set it, and it doesn't count as an edit.
   URL: ?t=<type>[&from=npc|quest|shop|oneshot|town|site|tavern&seed=…&<that tool's own keys>]. A link with a roll
   fills the handout from it, unless that handout was already filled from the same roll
   (then your edits stay). If you've edited that handout, the link's roll waits behind a
   Replace / Keep choice (hoPending). A filled handout keeps its roll as src, and the address bar
   shows it, so 🔗 Copy Link shares the roll.
   ============================================ */

const HO_KEY = 'gazette-handouts';
const HO_TYPES = Object.keys(HANDOUT_TYPES);

let ho = { t: 'wanted', ink: false, forms: {} };

function hoLoad() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(HO_KEY)); } catch (e) { saved = null; }
    saved = saved && typeof saved === 'object' ? saved : {};
    const forms = saved.forms && typeof saved.forms === 'object' ? saved.forms : {};
    ho = {
        t: HO_TYPES.includes(saved.t) ? saved.t : 'wanted',
        ink: saved.ink === true,
        forms: Object.fromEntries(HO_TYPES.map(t => [t, forms[t] ? handoutClean(t, forms[t]) : handoutBlank(t)]))
    };
}

// Only the open type's form is written from this tab: the other types take what storage holds now,
// so a second tab's typing on another type (missed here while this tab had focus) isn't written over.
function hoSave() {
    try {
        let saved = null;
        try { saved = JSON.parse(localStorage.getItem(HO_KEY)); } catch (e) { saved = null; }
        const forms = saved && typeof saved === 'object' && saved.forms && typeof saved.forms === 'object' ? saved.forms : {};
        HO_TYPES.forEach(t => { if (t !== ho.t && Object.hasOwn(forms, t)) ho.forms[t] = handoutClean(t, forms[t]); });
        localStorage.setItem(HO_KEY, JSON.stringify(ho));
    } catch (e) {
        // The page still works; say the typing won't survive a refresh (after any message of the caller's).
        queueMicrotask(() => hoFlash("⚠️ This browser wouldn't save your handouts (storage full or blocked)."));
    }
}

const hoForm = () => ho.forms[ho.t];

// A filled handout with the sheet's own wording (its keep fields) as the form of that type has it now.
function hoWithWords(t, h) {
    if (!h) return h;
    const words = HANDOUT_FIELDS[t].filter(f => f.keep);
    return words.length ? { ...h, ...Object.fromEntries(words.map(f => [f.k, ho.forms[t][f.k]])) } : h;
}

// One-shot links (F77), town links (F78), site links (F81), and tavern links (F83) replay through engines only their own pages load: they come
// in here on demand (each script once, in order), with the article a one-shot's art= names and a town's rumors.
const HO_SCRIPTS = {
    oneshot: ['travel-engine.js', 'faction-engine.js', 'history-engine.js', 'tavern-engine.js', 'town-engine.js',
        'site-engine.js', 'loot-data.js', 'loot-engine.js', 'oneshot-engine.js'],
    town: ['pantheon-engine.js', 'faction-engine.js', 'tavern-engine.js', 'town-engine.js', 'classifieds.js'],
    site: ['history-engine.js', 'site-engine.js'],
    tavern: ['tavern-engine.js']
};
const hoScriptLoads = {};

function hoLoadScript(src) {
    if (!hoScriptLoads[src]) hoScriptLoads[src] = document.querySelector(`script[src="${src}"]`) ? Promise.resolve(true) : new Promise(done => {
        const s = document.createElement('script');
        s.src = src;
        s.async = false;   // run in the order asked for
        s.onload = () => done(true);
        s.onerror = () => { delete hoScriptLoads[src]; s.remove(); done(false); };
        document.body.appendChild(s);
    });
    return hoScriptLoads[src];
}

// A source link's roll, in the 2014 or 2024 rules its link names (rules=), with the page's put back after:
// one-shots, sites, quests, and taverns roll from MONSTERS and prices the rules switch swaps.
// The monsters follow rulesShown (rulesSwap); a tavern's prices follow rulesVersion() (rulesPage), so both move.
function hoInRules(query, fn) {
    const want = new URLSearchParams(query || '').get('rules');
    if (want !== '2014' && want !== '2024' || typeof rulesShown !== 'string' || typeof rulesSwap !== 'function' || typeof rulesVersion !== 'function') return fn();
    const shown = rulesShown, page = rulesPage;
    if (want === shown && want === rulesVersion()) return fn();
    rulesPage = want;
    const swapped = want !== shown && rulesSwap(want);
    try { return fn(); } finally {
        rulesPage = page;
        if (swapped) rulesSwap(shown);
    }
}
// The handout of type t a source link (a query string or URLSearchParams) fills, with this page's keep wording; or null.
function hoMake(t, query) {
    const p = new URLSearchParams(query), sp = handoutSourceParams(p);
    return hoWithWords(t, hoInRules(sp && sp.query, () => handoutFromSource(t, handoutSource(sp))));
}

const hoLoadScripts = from => Promise.all(HO_SCRIPTS[from].map(hoLoadScript)).then(ok => ok.every(Boolean));
let hoRumorLoad = null;

// rumors.json into hoRumorList, once (offline: a town's paper runs its other news in their place).
function hoLoadRumors() {
    hoRumorLoad = hoRumorLoad || fetch('rumors.json').then(r => r.json()).then(data => {
        const list = data && Array.isArray(data.rumors) ? data.rumors : [];
        hoRumorList.splice(0, hoRumorList.length, ...list.filter(r => r && typeof r.text === 'string'));
    }).catch(() => {});
    return hoRumorLoad;
}

// Ready every roll in play that needs more than this page loads (the address bar's, the saved handouts'),
// so the page can replay them. froms: also ready these sources (a roll about to be made).
async function hoReadySources(froms = []) {
    const links = [location.search, ...Object.values(ho.forms).map(h => h.src || '')].map(q => new URLSearchParams(q));
    const need = new Set([...froms, ...links.map(p => p.get('from'))].filter(f => Object.hasOwn(HO_SCRIPTS, f)));
    if (links.some(p => p.get('rules') === '2024') && typeof rulesLoadFull === 'function' && typeof SRD52_OK !== 'undefined' && SRD52_OK) {
        try { await rulesLoadFull(); } catch (e) { /* offline: those links replay in the page's rules */ }
    }
    if (need.has('town') && await hoLoadScripts('town')) await hoLoadRumors();
    if (need.has('site')) await hoLoadScripts('site');
    if (need.has('tavern')) await hoLoadScripts('tavern');
    if (!need.has('oneshot') || !(await hoLoadScripts('oneshot'))) return;
    const arts = [...new Set(links.filter(p => p.get('from') === 'oneshot').map(p => p.get('art'))
        .filter(a => /^[a-z0-9][a-z0-9-]{0,99}$/.test(a || '') && !Object.hasOwn(hoOneShotGiven, a)))];
    if (!arts.length) return;
    try {
        const list = await (await fetch('articles.json')).json();
        const all = Array.isArray(list) ? list : list.articles || [];
        arts.forEach(id => { hoOneShotGiven[id] = osArticleGiven(all.find(a => a.id === id)); });
    } catch (e) {
        // Offline: the adventure rolls without its article, as the One-Shot page does then.
    }
}

// all: the sheet's own wording (keep fields) counts too; else only what a roll would fill.
function hoIsBlank(t, all = false) {
    const strip = h => { const { src, ...rest } = h; if (!all) HANDOUT_FIELDS[t].forEach(f => { if (f.keep) delete rest[f.k]; }); return rest; };
    // A ticket switched to another kind while blank is still blank (its kind's own labels, F82).
    const blank = t === 'ticket' && !all ? handoutClean(t, { ...hoTicketStart(ho.forms[t].style), copies: ho.forms[t].copies, noLabel: ho.forms[t].noLabel }) : handoutBlank(t);
    return JSON.stringify(strip(ho.forms[t])) === JSON.stringify(strip(blank));
}

function hoFlash(text) {
    const el = document.getElementById('ho-status');
    el.textContent = text;
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.textContent = ''; }, 3500);
}

// Two clicks for anything that throws away typing.
function hoArmed(btn, action, needed = true, warn = '⚠️ Click again to replace') {
    if (!needed) { action(); return; }
    if (!btn.dataset.armed) {
        btn.dataset.armed = btn.textContent;
        btn.textContent = warn;
        btn._t = setTimeout(() => { btn.textContent = btn.dataset.armed; delete btn.dataset.armed; }, 3000);
        return;
    }
    clearTimeout(btn._t);
    btn.textContent = btn.dataset.armed;
    delete btn.dataset.armed;
    action();
}

// A first click armed on one handout doesn't count for another: a type switch (or Back) puts every
// armed button back (B978). hoRenderTypes then writes the Roll button's label for the new type.
function hoDisarm() {
    document.querySelectorAll('[data-armed]').forEach(btn => {
        clearTimeout(btn._t);
        btn.textContent = btn.dataset.armed;
        delete btn.dataset.armed;
    });
}

// ── URL ───────────────────────────────────────────────────
function hoParams() {
    return hoQueryParams(ho.t, hoForm().src);
}

function hoQueryParams(t, src) {
    const p = { t };
    if (src) new URLSearchParams(src).forEach((v, k) => { p[k] = p[k] ? [].concat(p[k], v) : v; });
    return p;
}

// The address of a roll waiting behind Replace / Keep: its type and the link's roll.
const hoPendingParams = pend => hoQueryParams(pend.t, pend.query);

// Read the address bar: pick the type, and fill it from the roll in the link if that's new.
function hoApplyUrl() {
    const p = urlParams();
    const src = handoutSourceParams(p);
    const fills = src ? HANDOUT_SOURCES[src.from].fills : [];
    let t = p.get('t');
    if (!HO_TYPES.includes(t)) t = fills[0] || ho.t;
    ho.t = t;
    hoPending = null;
    if (src && fills.includes(t) && ho.forms[t].src !== src.query) {
        const made = hoInRules(src.query, () => handoutSource(src));
        const h = hoMake(t, src.query);
        if (!h) { hoFlash('⚠️ That link names a roll this page could not rebuild.'); return false; }
        // A handout you've typed into isn't replaced by a link without asking (B387): the link's roll waits.
        else if (!hoIsBlank(t) && hoIsEdited()) hoPending = { t, h, src: made, query: src.query };
        else ho.forms[t] = h;
    }
}

// A linked roll waiting while your edited handout of that type stays: { t, h, src, query }, or null.
let hoPending = null;

function hoRenderPending() {
    const box = document.getElementById('ho-pending');
    if (!box) return;
    const p = hoPending && hoPending.t === ho.t ? hoPending : null;
    if (!p) { box.hidden = true; box.innerHTML = ''; return; }
    const def = HANDOUT_SOURCES[p.src.from];
    box.hidden = false;
    box.innerHTML = `<span>This link brings a ${def.icon} ${def.label} roll, <a href="${hoEsc(handoutSourceLink(p.src))}">${hoEsc(p.src.title)}</a>. Your edited ${HANDOUT_TYPES[p.t].label} is still here.</span>
        <button type="button" class="btn" id="ho-take" title="Throw away your edits and fill it from the link's roll">Replace Mine with It</button>
        <button type="button" class="btn" id="ho-keep">Keep Mine</button>`;
}

// ── Form ──────────────────────────────────────────────────
// A picker's option text: a named option shows the field that names it (a guild's grade names).
const hoOptionText = (f, i, h) => f.named && i > 0 && h && h[f.named[i - 1]] ? `${f.options[i][1]}: ${h[f.named[i - 1]]}` : f.options[i][1];

function hoFieldHtml(f, v, id, h) {
    const label = `<label for="${id}">${hoEsc(f.label)}</label>`;
    if (f.check) return `<div class="ho-f"><label class="ho-f-check"><input type="checkbox" id="${id}" data-k="${f.k}"${v ? ' checked' : ''}> ${hoEsc(f.label)}</label></div>`;
    if (f.options) return `<div class="ho-f">${label}<select id="${id}" data-k="${f.k}">${f.options.map(([o], i) => `<option value="${hoEsc(o)}"${o === v ? ' selected' : ''}>${hoEsc(hoOptionText(f, i, h))}</option>`).join('')}</select></div>`;
    if (f.gp) return `<div class="ho-f">${label}<input type="number" id="${id}" data-k="${f.k}" min="0" max="${HANDOUT_GP_MAX}" step="any" inputmode="decimal" value="${v || ''}" placeholder="0"><span class="ho-coins" data-coins="${id}">${v ? '= ' + formatCoins(v) : ''}</span></div>`;
    if (f.area) return `<div class="ho-f">${label}<textarea id="${id}" data-k="${f.k}" maxlength="${f.max}" rows="${f.rows || 3}">${hoEsc(v)}</textarea></div>`;
    return `<div class="ho-f">${label}<input type="text" id="${id}" data-k="${f.k}" maxlength="${f.max}" value="${hoEsc(v)}"></div>`;
}

// The folded "Labels and wording" part stays open or shut across redraws (not saved).
let hoWordsOpen = false;

function hoRenderForm() {
    const h = hoForm(), list = HANDOUT_LISTS[ho.t], fields = HANDOUT_FIELDS[ho.t], more = fields.filter(f => f.more);
    // The fields, then the list (a board's notices, a paper's stories), the late fields (a paper's ads), and the folded wording.
    let html = `<h2>${HANDOUT_TYPES[ho.t].icon} ${HANDOUT_TYPES[ho.t].label}</h2>`
        + fields.filter(f => !f.more && !f.late).map(f => hoFieldHtml(f, h[f.k], `ho-${f.k}`, h)).join('');
    if (list) {
        const rows = h[list.key];
        html += `<div class="ho-${list.key}">${rows.map((r, i) => `
            <fieldset class="ho-row" data-i="${i}">
                <legend>${list.one} ${i + 1}
                    <button type="button" data-move="-1" data-i="${i}" title="Move up" aria-label="Move ${list.one.toLowerCase()} ${i + 1} up"${i ? '' : ' disabled'}>▲</button>
                    <button type="button" data-move="1" data-i="${i}" title="Move down" aria-label="Move ${list.one.toLowerCase()} ${i + 1} down"${i < rows.length - 1 ? '' : ' disabled'}>▼</button>
                    <button type="button" data-drop="${i}" title="Remove" aria-label="Remove ${list.one.toLowerCase()} ${i + 1}"${rows.length > list.min ? '' : ' disabled'}>✕</button>
                </legend>
                ${list.fields.map(f => hoFieldHtml(f, r[f.k], `ho-${list.key}-${i}-${f.k}`)).join('')}
            </fieldset>`).join('')}</div>
            <button type="button" class="btn ho-add" id="ho-add"${rows.length >= list.max ? ' disabled' : ''}>${rows.length >= list.max ? `${list.max} is the most that fit` : list.add}</button>`;
    }
    html += fields.filter(f => f.late).map(f => hoFieldHtml(f, h[f.k], `ho-${f.k}`, h)).join('');
    if (more.length) html += `<details class="ho-words" id="ho-words"${hoWordsOpen ? ' open' : ''}><summary>✏️ Labels and wording</summary>
        <p class="ho-words-note">Every word printed on the sheet. 🎲 Roll One and links leave these as you set them; 🧽 Clear puts them back.</p>
        ${more.map(f => hoFieldHtml(f, h[f.k], `ho-${f.k}`, h)).join('')}</details>`;
    document.getElementById('ho-form').innerHTML = html;
}

function hoRenderPreview() {
    document.getElementById('ho-preview').innerHTML = handoutSheetHtml(hoForm(), ho.ink);
}

function hoRenderSource() {
    const box = document.getElementById('ho-source');
    const sp = hoForm().src ? handoutSourceParams(new URLSearchParams(hoForm().src)) : null;
    const src = sp && handoutSource(sp);
    if (!src) { box.hidden = true; box.innerHTML = ''; return; }
    const def = HANDOUT_SOURCES[src.from];
    const others = def.fills.filter(t => t !== ho.t);
    box.hidden = false;
    box.innerHTML = `<span>Filled from the ${def.icon} ${def.label} <a href="${hoEsc(handoutSourceLink(src))}">${hoEsc(src.title)}</a>.</span>
        <button type="button" class="btn" id="ho-refill" title="Throw away your edits and fill it from the roll again">↩️ Refill</button>
        ${others.map(t => `<button type="button" class="btn" data-also="${t}">Also make a ${HANDOUT_TYPES[t].icon} ${HANDOUT_TYPES[t].label}</button>`).join('')}`;
}

function hoRenderTypes() {
    document.querySelectorAll('#ho-types button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === ho.t));
    const roll = document.getElementById('ho-roll');
    if (!roll.dataset.armed) roll.textContent = `🎲 Roll a ${HANDOUT_TYPES[ho.t].label}`;
}

// push: true = new history entry, false = replace, null = leave the URL alone.
// save: false when the state just came from another tab's save (writing it back would bounce between tabs).
function hoRender(push = false, save = true) {
    hoRenderTypes();
    hoRenderForm();
    hoRenderPreview();
    hoRenderSource();
    hoRenderPending();
    document.getElementById('ho-ink').checked = ho.ink;
    // While a link's roll waits, the address shows that link (a refresh asks again), also on coming back
    // to its type from another one (B979).
    if (push !== null) setUrlParams(hoPending && hoPending.t === ho.t ? hoPendingParams(hoPending) : hoParams(), push);
    if (save) hoSave();
}

// ── Actions ───────────────────────────────────────────────
function hoSetType(t) {
    if (t === ho.t) return;
    // The type being opened takes what storage holds now: another tab may have written it while this
    // one kept focus (and skipped its storage events), and the save below would put the stale copy back.
    try {
        const saved = JSON.parse(localStorage.getItem(HO_KEY));
        const f = saved && saved.forms && typeof saved.forms === 'object' && saved.forms[t];
        if (f) ho.forms[t] = handoutClean(t, f);
    } catch (e) { /* nothing saved: keep this tab's copy */ }
    hoDisarm();
    ho.t = t;
    hoRender(true);
}

// A new roll of the kind this handout is filled from.
async function hoRoll() {
    const party = typeof loadParty === 'function' ? loadParty() : [];
    const t = ho.t, from = { wanted: 'npc', letter: 'quest', board: 'quest', prices: 'shop', guild: 'quest', paper: 'town', cipher: 'quest', decree: 'town', map: 'site', ticket: 'town', menu: 'tavern' }[t];
    const before = JSON.stringify(ho.forms[t]);
    if (Object.hasOwn(HO_SCRIPTS, from)) await hoReadySources([from]);
    if (t !== ho.t) return;   // the type changed while the engines came in
    // Typed into while the engines came in: keep the typing (the Roll button asks again).
    if (JSON.stringify(ho.forms[t]) !== before) { hoFlash('✏️ You typed while the roll loaded, so it kept your words. Roll again to replace them.'); return; }
    const q = new URLSearchParams({ from, seed: newSeed() });
    if (from === 'quest' && party.length) { q.set('lvl', partyLevel(party)); q.set('n', Math.min(8, party.length)); }
    if (from === 'site' && party.length) { q.set('level', partyLevel(party)); q.set('party', Math.min(8, party.length)); }
    if (HANDOUT_SOURCES[from].keys.includes('rules') && typeof rulesShown === 'string' && typeof SRD52_OK !== 'undefined' && SRD52_OK) q.set('rules', rulesShown);
    const h = hoMake(ho.t, q);
    if (!h) { hoFlash('⚠️ The roll failed. Try again.'); return; }
    ho.forms[ho.t] = h;
    if (hoPending && hoPending.t === ho.t) hoPending = null;
    hoRender(true);
}

function hoFillFrom(t, src) {
    const h = hoMake(t, src);
    if (h) ho.forms[t] = h;
    return !!h;
}

function hoPrint() {
    window.print();
}

function hoCopy() {
    navigator.clipboard.writeText(handoutText(hoForm()))
        .then(() => hoFlash('📋 Copied as plain text.'))
        .catch(() => hoFlash('⚠️ Copy blocked by the browser.'));
}

function hoCopyLink() {
    const filled = !!hoForm().src;
    const done = ok => hoFlash(!ok ? '⚠️ Copy blocked by the browser.'
        : filled ? (hoIsEdited() ? '🔗 Link copied. It opens this handout as it was filled from the roll; your edits stay here.'
            : hoOwnWords() ? '🔗 Link copied. It opens this same roll in the standard wording; your labels and settings stay here.' : '🔗 Link copied. It opens this same handout.')
        : '🔗 Link copied, but this one was typed by hand, so the link opens a blank one. Use 📋 Copy Text to share the words.');
    // While a link's roll waits behind Replace / Keep, the address bar still holds that link: copy the handout on screen.
    if (!(hoPending && hoPending.t === ho.t)) { copyPageLink(done); return; }
    if (!navigator.clipboard || !navigator.clipboard.writeText) { done(false); return; }
    navigator.clipboard.writeText(`${location.origin}${location.pathname}?${paramsQuery(hoParams())}`).then(() => done(true), () => done(false));
}

// The sheet's own wording (keep fields) changed from a blank's: a copied link doesn't carry it.
function hoOwnWords() {
    const h = hoForm(), blank = handoutBlank(ho.t);
    return HANDOUT_FIELDS[ho.t].some(f => f.keep && JSON.stringify(h[f.k]) !== JSON.stringify(blank[f.k]));
}

function hoIsEdited() {
    const h = hoForm();
    if (!h.src) return true;
    // The sheet's own wording (keep fields) isn't part of the roll, so changing it isn't an edit.
    const fresh = hoMake(ho.t, h.src);
    return !fresh || JSON.stringify(fresh) !== JSON.stringify(h);
}

// A ticket still as its kind's blank start left it (the copies and the number label aside).
function hoTicketUntouched(h) {
    const strip = x => { const { src, copies, noLabel, ...rest } = x; return JSON.stringify(rest); };
    return !h.src && strip(h) === strip(handoutClean('ticket', hoTicketStart(h.style)));
}

// Typing: change the field, redraw the sheet (not the form, so the cursor stays put).
function hoOnInput(e) {
    const el = e.target;
    if (!el.dataset.k) return;
    const h = hoForm(), list = HANDOUT_LISTS[ho.t];
    const row = el.closest('.ho-row');
    const target = row ? h[list.key][+row.dataset.i] : h;
    const fields = row ? list.fields : HANDOUT_FIELDS[ho.t];
    const f = fields.find(x => x.k === el.dataset.k);
    if (!f || !target) return;
    // A ticket nobody has filled in yet takes the new kind's own labels and small print (F82).
    if (ho.t === 'ticket' && f.k === 'style' && !row && hoTicketUntouched(h)) {
        ho.forms.ticket = handoutClean('ticket', { ...hoTicketStart(el.value), copies: h.copies, noLabel: h.noLabel });
        hoRender(null);
        return;
    }
    target[f.k] = hoField(f, f.check ? el.checked : el.value);
    if (f.gp) {
        const hint = document.querySelector(`[data-coins="${el.id}"]`);
        if (hint) hint.textContent = target[f.k] ? '= ' + formatCoins(target[f.k]) : '';
    }
    if (!row) fields.filter(p => p.named && p.named.includes(f.k)).forEach(p => {
        const sel = document.getElementById(`ho-${p.k}`);
        if (sel) [...sel.options].forEach((o, i) => { o.textContent = hoOptionText(p, i, h); });
    });
    hoRenderPreview();
    hoSave();
}

function hoOnClick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const list = HANDOUT_LISTS[ho.t];
    const rows = list && hoForm()[list.key];
    if (b.id === 'ho-add' && rows.length < list.max) {
        rows.push(handoutClean(ho.t, { [list.key]: [{}] })[list.key][0]);
    } else if (b.dataset.move) {
        const i = +b.dataset.i, j = i + +b.dataset.move;
        if (j < 0 || j >= rows.length) return;
        [rows[i], rows[j]] = [rows[j], rows[i]];
    } else if (b.dataset.drop) {
        if (rows.length <= list.min) return;
        rows.splice(+b.dataset.drop, 1);
    } else {
        return;
    }
    hoRender(null);
    const focus = b.id === 'ho-add' ? document.querySelector('.ho-row:last-of-type input') : null;
    if (focus) focus.focus();
}

function hoOnSourceClick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const src = hoForm().src;
    if (b.id === 'ho-refill') {
        hoArmed(b, () => { if (hoFillFrom(ho.t, src)) { hoRender(null); hoFlash('↩️ Filled from the roll again.'); } }, hoIsEdited());
    } else if (b.dataset.also) {
        const t = b.dataset.also;
        const go = () => {
            if (ho.forms[t].src !== src) hoFillFrom(t, src);
            hoDisarm();
            ho.t = t;
            hoRender(true);
        };
        hoArmed(b, go, ho.forms[t].src !== src && !hoIsBlank(t));
    }
}

// ── Init ──────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('year').textContent = new Date().getFullYear();
    document.getElementById('ho-types').innerHTML = HO_TYPES.map(t =>
        `<button type="button" data-t="${t}" aria-pressed="false">${HANDOUT_TYPES[t].icon} ${HANDOUT_TYPES[t].label}</button>`).join('');

    hoLoad();
    await hoReadySources();
    hoRender(hoApplyUrl() === false ? null : false);
    document.getElementById('ho-form').addEventListener('toggle', e => { if (e.target.id === 'ho-words') hoWordsOpen = e.target.open; }, true);

    document.getElementById('ho-types').addEventListener('click', e => {
        const b = e.target.closest('button[data-t]');
        if (b) hoSetType(b.dataset.t);
    });
    const form = document.getElementById('ho-form');
    form.addEventListener('input', hoOnInput);
    form.addEventListener('change', hoOnInput);
    form.addEventListener('click', hoOnClick);
    document.getElementById('ho-source').addEventListener('click', hoOnSourceClick);
    const pending = document.getElementById('ho-pending');
    if (pending) pending.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b || !hoPending) return;
        const p = hoPending;
        hoPending = null;
        if (b.id === 'ho-take') { ho.forms[p.t] = hoWithWords(p.t, p.h); hoRender(false); hoFlash('Filled from the link\'s roll.'); }
        else if (b.id === 'ho-keep') { hoRender(false); hoFlash('Kept your handout.'); }
    });
    const roll = document.getElementById('ho-roll');
    roll.addEventListener('click', () => hoArmed(roll, hoRoll, !hoIsBlank(ho.t) && hoIsEdited()));
    document.getElementById('ho-print').addEventListener('click', hoPrint);
    document.getElementById('ho-copy').addEventListener('click', hoCopy);
    document.getElementById('ho-link').addEventListener('click', hoCopyLink);
    const clear = document.getElementById('ho-clear');
    clear.addEventListener('click', () => hoArmed(clear, () => {
        ho.forms[ho.t] = handoutBlank(ho.t);
        if (hoPending && hoPending.t === ho.t) hoPending = null;
        hoRender(true);
        hoFlash('🧽 Cleared.');
    }, !hoIsBlank(ho.t, true), '⚠️ Click again to clear'));
    document.getElementById('ho-ink').addEventListener('change', e => {
        ho.ink = e.target.checked;
        hoRenderPreview();
        hoSave();
    });

    // Back/Forward: another type, or another roll.
    window.addEventListener('popstate', async () => {
        hoDisarm();
        await hoReadySources();
        hoApplyUrl();
        hoRender(null);
    });
    // Another tab saved: pick it up unless we're mid-typing here.
    window.addEventListener('storage', e => {
        if (e.key !== HO_KEY || document.activeElement && document.activeElement.closest('#ho-form')) return;
        const t = ho.t;
        hoLoad();
        ho.t = t;
        hoRender(null, false);
    });
});
