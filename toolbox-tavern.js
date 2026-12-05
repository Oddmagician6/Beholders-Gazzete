/* ============================================
   DM TOOLBOX: TAVERN TAB (F26)
   A whole tavern or inn from tavern-engine.js (rollTavern), plus a rumor dealt from
   the shared rumor deck (rumor-deck.js, the same 'all' deck as the Tavern page).
   The URL holds the seed and the rumor's index in rumors.json, so a link shows the
   same tavern and the same rumor without dealing from anyone's deck.
   A link may also give the tavern its name (&name=, an article's tavern, F69); a new roll drops it.
   With 🐉 Forgotten Realms picked (realms.js), the tavern stands in a Realms city (world=realms).
   URL: ?tab=tavern&seed=&q=<quality>&world=&rumor=<index>&name=
   ============================================ */

const TAVERN_RUMOR_CATS = {
    local: '🏘️ Local Gossip', politics: '👑 Politics', economics: '💰 Economics',
    adventures: '⚔️ Adventures', monsters: '🐉 Monsters', magic: '✨ Magic & Weird'
};

// town: the Worldbuilder town a Realms tavern stands in (its link's town=), in place of a rolled city (B537).
let tavern = { seed: null, data: null, rumorIdx: null, name: '', town: '' };
let tavernRumors = [];

const capWord = s => s.charAt(0).toUpperCase() + s.slice(1);

// The tavern for this seed and quality, under its given name if it has one.
function tavernRoll(seed, quality) {
    const tv = rollTavern(seed, { quality, world: realmsOn('tv-world') ? 'realms' : '' });
    if (tv.realms && tavern.town) tv.realms = { ...tv.realms, city: tavern.town };
    return tavern.name ? { ...tv, name: tavern.name } : tv;
}

function tavernQuality() {
    return document.getElementById('tv-quality').value;
}

function tavernRumor() {
    return tavern.rumorIdx !== null && rumorFits(tavernRumors[tavern.rumorIdx]) ? tavernRumors[tavern.rumorIdx] : null;
}

// Deal the next rumor (no repeats until the deck runs out). Waits if rumors.json hasn't loaded.
function dealTavernRumor() {
    if (!tavernRumors.length) { tavern.rumorIdx = null; return; }
    const idx = dealRumor(tavernRumors, tavernRumors.length, 'all', tavern.rumorIdx ?? -1).idx;
    tavern.rumorIdx = idx >= 0 ? idx : null;
}

function tavParams() {
    const q = document.getElementById('tv-quality');
    return urlFor('tavern', {
        q: fieldValue(q) === defaultValue(q) ? null : q.value,
        world: realmsOn('tv-world') ? 'realms' : null,
        seed: tavern.seed,
        rumor: tavern.rumorIdx !== null ? String(tavern.rumorIdx) : null,
        name: tavern.name || null,
        town: tavern.town || null
    });
}

// push: true = new history entry, false = replace, null = leave the URL alone.
function rollTavernFor(seed = newSeed(), push = true) {
    tavern.seed = seed;
    tavern.name = '';
    tavern.town = '';
    tavern.data = tavernRoll(seed, tavernQuality());
    dealTavernRumor();
    renderTavern();
    if (push !== null) setUrlParams(tavParams(), push);
}

function applyTavUrl(p) {
    const q = document.getElementById('tv-quality');
    if (!setFieldValue(q, p.get('q'))) q.value = defaultValue(q);
    const seed = parseSeed(p.get('seed'));
    const world = document.getElementById('tv-world');
    // A visit with no tavern in the link keeps the World remembered from last time (realmsPicker).
    if (!setFieldValue(world, p.get('world')) && (seed || p.has('world'))) world.value = defaultValue(world);
    if (!seed) return false;
    tavern.seed = seed;
    tavern.name = npcGiven(p.get('name'));
    tavern.town = npcGiven(p.get('town'));
    tavern.data = tavernRoll(seed, q.value);
    const idx = /^\d+$/.test(p.get('rumor') || '') ? Number(p.get('rumor')) : null;
    tavern.rumorIdx = idx;
    // A link with no rumor (or one rumors.json no longer has, or a D&D-only one on a Pathfinder page) gets a fresh deal.
    if (tavernRumors.length && !rumorFits(tavernRumors[idx])) { tavern.rumorIdx = null; dealTavernRumor(); setUrlParams(tavParams(), false); }
    renderTavern();
    return true;
}

// ── Render ────────────────────────────────────────────────
function priceRows(items) {
    return items.map(i => `
        <li><span class="tv-item">${esc(i.name)}${i.special ? ' <em class="tv-special">house special</em>' : ''}${i.known ? ' <em class="tv-special">known for it</em>' : ''}</span>
            <span class="tv-dots" aria-hidden="true"></span>
            <span class="tv-price">${esc(formatCoins(i.gp))}</span></li>`).join('');
}

function npcSub(n, extra) {
    return [extra, capWord(ruleWord('race', n.race)), n.age].filter(Boolean).map(esc).join(' · ');
}

function rumorBlock() {
    const r = tavernRumor();
    if (!r) return `<p class="tv-muted">${tavernRumors.length ? 'The room has gone quiet.' : 'Listening for gossip…'}</p>`;
    return `<p class="tv-rumor">"${esc(r.text)}"</p>
        <div class="tv-tags">
            <span class="tv-tag">${TAVERN_RUMOR_CATS[r.category] || esc(r.category)}</span>
            <span class="tv-tag">${Number(r.truth) || 0}% true</span>
        </div>
        ${r.followup ? `<details class="tv-next"><summary>📜 What happened next…</summary><p>${esc(r.followup)}</p></details>` : ''}`;
}

// The picture for a kind of tavern: its label as a file name ('tavern & inn' -> tavern-inn).
function tavernArtSlug(label) { return label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

function renderTavern() {
    const tv = tavern.data;
    if (!tv) return;
    const t = TAVERN_TIERS[tv.tier];
    const o = tv.owner;
    const vacant = tv.rooms.vacant;
    const art = `img/tavern/${tavernArtSlug(tv.kind.label)}`;
    document.getElementById('tavern-card').innerHTML = `
        <div class="tv-art" aria-hidden="true"><img src="${art}.webp" srcset="${art}-sm.webp 480w, ${art}.webp 960w" sizes="(max-width: 1000px) 100vw, 960px" alt="" width="960" height="640" decoding="async"></div>
        <header class="tv-head">
            <h3 class="tv-name">${esc(tv.name)}</h3>
            <div class="tv-tier">${t.icon} ${esc(t.label)} ${esc(tv.kind.label)} · ${esc(tavernWhere(tv))}</div>
            <p class="tv-scene">${esc(tavernSceneText(tv.scene))}</p>
            <p class="tv-small tv-history"><b>The sign:</b> ${esc(tv.sign)}. ${esc(tv.history)}</p>
        </header>
        <div class="tv-grid">
            <section class="tv-block">
                <h4>🧑‍🍳 Behind the bar</h4>
                <div class="tv-npc">
                    <span class="tv-icon" aria-hidden="true">${npcFaceHtml(o)}</span>
                    <div>
                        <div class="tv-npc-name">${esc(o.name)}</div>
                        <div class="tv-npc-sub">${npcSub(o, o.role)}</div>
                    </div>
                </div>
                <p>${esc(o.trait)}. ${esc(o.voice)}.</p>
                <p class="tv-quote">"${esc(o.dialogue)}"</p>
                <p class="tv-secret"><b>Secret:</b> ${esc(o.secret)}</p>
                ${o.realms ? `<p class="tv-small">🐉 ${esc(realmsNpcLine(o))}</p>` : ''}
                <ul class="tv-regulars tv-staff">${tv.staff.map(s => `
                    <li>
                        <div class="tv-npc-name">${npcFaceHtml(s)} ${esc(s.name)}</div>
                        <div class="tv-npc-sub">${npcSub(s, s.role)}</div>
                        <p>${esc(capWord(s.note))}.</p>
                    </li>`).join('')}
                </ul>
            </section>
            <section class="tv-block">
                <h4>🪑 The regulars</h4>
                <ul class="tv-regulars">${tv.regulars.map((r, i) => `
                    <li>
                        <div class="tv-npc-name">${npcFaceHtml(r)} ${esc(r.name)}</div>
                        <div class="tv-npc-sub">${npcSub(r, ruleWord('class', r.profession))}</div>
                        <p>Found ${esc(r.habit)}. ${esc(r.trait)}.${r.tie ? ` ${esc(capWord(r.tie))}.` : ''}${esc(tavernTieText(r))}</p>
                        ${i === 0 ? `<p class="tv-hook"><b>Has work:</b> ${esc(r.questHook)}</p>` : ''}
                    </li>`).join('')}
                </ul>
            </section>
            <section class="tv-block">
                <h4>🍲 Food</h4>
                <ul class="tv-prices">${priceRows(tv.menu.food)}</ul>
                <h4 class="tv-h-gap">🍺 Drink</h4>
                <ul class="tv-prices">${priceRows(tv.menu.drink)}</ul>
                <p class="tv-small">${tv.menu.meal ? `A meal here runs about ${esc(formatCoins(tv.menu.meal))}` : `A day's meals here run about ${esc(formatCoins(tv.menu.meals))}`}.</p>
            </section>
            <section class="tv-block">
                <h4>🛏️ Rooms, per night</h4>
                <ul class="tv-prices">${priceRows(tv.rooms.list)}</ul>
                <p class="tv-small">${vacant ? `${vacant} room${vacant === 1 ? '' : 's'} free tonight.` : 'Full tonight, unless someone can be persuaded to share.'}</p>
            </section>
        </div>
        <section class="tv-block tv-wide">
            <h4>✨ The quirk</h4>
            <p>${esc(tv.quirk)}</p>
            <p><b class="qs-b">House rule:</b> ${esc(tv.rule)}</p>
            <h4 class="tv-h-gap">🎻 Tonight</h4>
            <p>${esc(tv.tonight)}</p>
            ${tv.trouble ? `<p class="tv-secret"><b>Trouble brewing:</b> ${esc(tv.trouble)}</p>` : ''}
            <h4 class="tv-h-gap">🎲 The game in the corner</h4>
            <p><b class="qs-b">${esc(tv.game.name)}</b>, ${esc(formatCoins(tv.game.stake))} a hand. ${esc(tv.game.how)}</p>
            <h4 class="tv-h-gap">👂 Overheard at the bar</h4>
            <div id="tavern-rumor">${rumorBlock()}</div>
        </section>`;
    document.getElementById('tv-rumor').disabled = !tavernRumors.length;
}

function printTavern() {
    if (!tavern.data) return;
    document.querySelectorAll('#tavern-card details').forEach(d => { d.open = true; });
    document.body.classList.add('print-tavern');
    window.print();
}

function setupTavern() {
    const sel = document.getElementById('tv-quality');
    Object.entries(TAVERN_TIERS).forEach(([key, t]) => sel.add(new Option(`${t.icon} ${t.label}`, key)));
    realmsPicker('tv-world', 'tavern');
    // Same tavern and rumor, new quality (only the menu and rooms change) or world (names and city).
    [sel, document.getElementById('tv-world')].forEach(el => el.addEventListener('change', () => {
        if (!tavern.seed) return;
        tavern.data = tavernRoll(tavern.seed, sel.value);
        renderTavern();
        setUrlParams(tavParams(), false);
    }));
    document.getElementById('tv-roll').addEventListener('click', () => rollTavernFor());
    // The 2014/2024 switch changes the menu's prices: the same tavern, priced again.
    if (typeof srd52OnChange === 'function') srd52OnChange(() => {
        if (!tavern.seed) return;
        tavern.data = tavernRoll(tavern.seed, sel.value);
        renderTavern();
    });
    document.getElementById('tv-rumor').addEventListener('click', () => {
        dealTavernRumor();
        document.getElementById('tavern-rumor').innerHTML = rumorBlock();
        setUrlParams(tavParams(), true);
    });
    document.getElementById('tv-copy').addEventListener('click', () => {
        if (tavern.data) copyText(tavernText(tavern.data, tavernRumor()), 'tavern-status', `“${tavern.data.name}”`);
    });
    document.getElementById('tv-print').addEventListener('click', printTavern);
    // The Handout Maker (F83) rebuilds the tavern from its link as a menu. It has no Pathfinder page yet,
    // so a Pathfinder tavern doesn't offer it. rules= (srd52.js) goes along, so the menu's prices are this page's.
    const handout = document.getElementById('tv-handout');
    const handoutOk = ruleLinkOk('handouts');
    handout.hidden = !handoutOk;
    if (!handoutOk) handout.style.display = 'none';   // .btn's display would beat [hidden]
    handout.addEventListener('click', () => {
        if (!tavern.seed || !handoutOk) return;
        const { tab, ...p } = typeof rulesLinkParams === 'function' ? rulesLinkParams(tavParams()) : tavParams();
        location.href = 'handouts?' + paramsQuery({ t: 'menu', from: 'tavern', ...p });
    });
    window.addEventListener('afterprint', () => document.body.classList.remove('print-tavern'));
    document.getElementById('tv-link').addEventListener('click', () =>
        copyPageLink(ok => flash('tavern-status', !ok ? '⚠️ Copy blocked by the browser.'
            // The rumors still loading (or failed): the address has no rumor in it yet.
            : tavern.rumorIdx !== null ? '🔗 Link copied. It opens this tavern with this rumor.' : '🔗 Link copied. It opens this tavern (the rumor hadn\'t come in yet).')));

    fetch('rumors.json').then(r => r.json()).then(data => {
        tavernRumors = (data && data.rumors) || [];
        if (!tavern.data) return;
        // The tavern rolled before the rumors arrived: deal now, or keep the linked one.
        if (!rumorFits(tavernRumors[tavern.rumorIdx])) {
            tavern.rumorIdx = null;
            dealTavernRumor();
            if (currentTab() === 'tavern') setUrlParams(tavParams(), false);
        }
        renderTavern();
    }).catch(() => {
        const box = document.getElementById('tavern-rumor');
        if (box) box.innerHTML = '<p class="tv-muted">The gossip didn\'t reach us. Try refreshing.</p>';
    });
}
