/* ============================================
   DM TOOLBOX: QUEST TAB (F32)
   A side quest from quest-engine.js (rollQuest): a title, the giver, the job, the place
   and what's there, a first lead, what's in the way, a twist, what's at stake, a deadline,
   a reward scaled to the party, and sometimes a foe that opens in the Encounter tab. Nothing is stored: the URL holds the quest.
   📓 Save to Notebook (F50) files its link in the campaign notebook (notebook.js) as an open quest.
   With 🐉 Forgotten Realms picked (realms.js), the job is near a Realms city (world=realms).
   URL: ?tab=quest&seed=&lvl=&n=&job=&world=
   A new quest (no seed in the URL) starts at the Party tab's level and size (party.js); a shared
   one keeps its own (a missing lvl or n means level 3, party of 4).
   ============================================ */

const QUEST_FIELDS = { lvl: 'qs-level', n: 'qs-size', job: 'qs-job', world: 'qs-world' };

// town: the Worldbuilder town a Realms job is near (its link's town=), in place of a rolled city (B537).
let quest = { seed: null, data: null, town: '' };

function questOpts() {
    return {
        level: Number(document.getElementById('qs-level').value),
        size: Number(document.getElementById('qs-size').value),
        job: document.getElementById('qs-job').value,
        world: realmsOn('qs-world') ? 'realms' : ''
    };
}

function questParams() {
    const params = {};
    Object.entries(QUEST_FIELDS).forEach(([key, id]) => {
        const el = document.getElementById(id);
        params[key] = fieldValue(el) === defaultValue(el) ? null : el.value;
    });
    params.seed = quest.seed;
    params.town = quest.town || null;
    return urlFor('quest', params);
}

// push: true = new history entry, false = replace, null = leave the URL alone.
// town: given by a link; otherwise the same quest keeps its town and a new one drops it.
function rollQuestFor(seed = newSeed(), push = true, town = null) {
    quest.town = town !== null ? town : seed === quest.seed ? quest.town : '';
    quest.seed = seed;
    quest.data = rollQuest(seed, questOpts());
    if (quest.data.realms && quest.town) quest.data.realms = { ...quest.data.realms, city: quest.town };
    renderQuest();
    if (push !== null) setUrlParams(questParams(), push);
}

function applyQuestUrl(p) {
    const seed = parseSeed(p.get('seed'));
    Object.entries(QUEST_FIELDS).forEach(([key, id]) => {
        const el = document.getElementById(id);
        // A visit with no quest in the link keeps the World remembered from last time (realmsPicker).
        if (!setFieldValue(el, p.get(key)) && !(key === 'world' && !seed && !p.has('world'))) el.value = defaultValue(el);
    });
    if (!seed && !p.has('lvl') && !p.has('n')) questUseParty();
    if (!seed) return false;
    rollQuestFor(seed, null, npcGiven(p.get('town')));
    return true;
}

// ── Render ────────────────────────────────────────────────
function questFoeHTML(q) {
    if (!q.foe) return `<p class="tv-muted">No fight is planned. Whether it stays that way is up to the party.</p>`;
    const lvl = ENCOUNTER_LEVELS[q.foe.rating];
    return `<ul class="qs-foes">${q.foe.list.map(e => `
            <li><b>${e.count} × ${esc(e.m.name)}</b> <span class="tv-npc-sub">${esc(crLabel(e.m.cr))} · AC ${e.m.ac} · HP ${e.m.hp}</span></li>`).join('')}
        </ul>
        <p class="tv-small">${q.foe.xp.toLocaleString('en-US')} XP${lvl ? `: ${lvl.icon} ${esc(lvl.label)} for a party of ${q.size} at level ${q.level}` : ''}.</p>
        <a class="btn qs-enc" href="${esc(questEncounterLink(q))}">👹 Open in Encounter</a>`;
}

function renderQuest() {
    const q = quest.data;
    if (!q) return;
    const j = QUEST_JOBS[q.job], g = q.giver;
    document.getElementById('quest-card').innerHTML = `
        <header class="tv-head">
            <div class="tv-tier">${j.icon} ${esc(j.label)} · party of ${q.size}, level ${q.level}</div>
            <h3 class="tv-name">${esc(q.title)}</h3>
            <p class="qs-task">${esc(q.task)}</p>
        </header>
        <div class="tv-grid">
            <section class="tv-block">
                <h4>🗣️ Quest giver</h4>
                <div class="tv-npc">
                    <span class="tv-icon" aria-hidden="true">${npcFaceHtml(g)}</span>
                    <div>
                        <div class="tv-npc-name">${esc(g.name)}</div>
                        <div class="tv-npc-sub">${npcSub(g, ruleWord('class', g.profession))}</div>
                    </div>
                </div>
                <p>${esc(g.trait)}. ${esc(g.voice)}.</p>
                <p class="tv-quote">"${esc(g.dialogue)}"</p>
                <p><b class="qs-b">Why you:</b> ${esc(g.why)}</p>
                <p class="tv-secret"><b>Secret:</b> ${esc(g.secret)}</p>
            </section>
            <section class="tv-block">
                <h4>📍 The job</h4>
                <p><b class="qs-b">Where:</b> ${esc(capWord(q.place))}${q.realms ? `, near ${esc(q.realms.city)}` : ''}</p>
                <p><b class="qs-b">What's there:</b> ${esc(q.feature)}</p>
                <p><b class="qs-b">Where to start:</b> ${esc(q.lead)}</p>
                <p><b class="qs-b">Deadline:</b> ${esc(q.deadline)}</p>
                ${q.realms ? `<p><b class="qs-b">🐉 Who else cares:</b> ${esc(q.realms.interest)}</p>` : ''}
                <h4 class="tv-h-gap">💰 Reward</h4>
                <p class="qs-reward">${esc(formatCoins(q.reward.gp))} <span class="tv-npc-sub">for the party</span></p>
                <p>${esc(questRewardText(q.reward))}</p>
            </section>
        </div>
        <section class="tv-block tv-wide">
            <h4>🌀 The twist</h4>
            <p>${esc(q.twist)}</p>
            ${q.obstacle ? `<h4 class="tv-h-gap">🚧 In the way</h4>
            <p>${esc(q.obstacle)}</p>` : ''}
            <h4 class="tv-h-gap">⏳ If it fails</h4>
            <p>${esc(q.stakes)}</p>
            <h4 class="tv-h-gap">⚔️ The foe</h4>
            ${questFoeHTML(q)}
        </section>`;
}

// The Party tab's level and size, when a party is saved.
function questUseParty() {
    return partyFillLevelSize(document.getElementById('qs-level'), document.getElementById('qs-size'));
}

function printQuest() {
    if (!quest.data) return;
    document.body.classList.add('print-quest');
    window.print();
}

// The Worldbuilder's notebook (notebook.js, F50) keeps the quest's link as an open quest to track.
function saveQuestToNotebook() {
    const q = quest.data;
    if (!q) return;
    const g = q.giver;
    const r = nbAdd({
        kind: 'quest',
        title: q.title,
        sub: q.task,
        href: 'toolbox?' + paramsQuery(questParams()),
        status: 'open',
        giver: [g.name, ruleWord('class', g.profession)].filter(Boolean).join(', '),
        reward: `${formatCoins(q.reward.gp)} for the party. ${questRewardText(q.reward)}`
    });
    if (!r) flash('quest-status', "⚠️ This browser won't keep a notebook (storage is full or off).");
    else if (r.full) flash('quest-status', '⚠️ The notebook is full. Remove an entry first.');
    else if (r.existed) flash('quest-status', '📓 This quest is already in the notebook.');
    else flash('quest-status', '📓 Saved to the notebook as an open quest. Track it on the Worldbuilder\'s Notebook tab.');
}

function setupQuest() {
    const lvl = document.getElementById('qs-level');
    for (let n = 1; n <= 20; n++) lvl.add(new Option(`Level ${n}`, n, n === 3, n === 3));
    const size = document.getElementById('qs-size');
    for (let n = 1; n <= 8; n++) size.add(new Option(`Party of ${n}`, n, n === 4, n === 4));
    const job = document.getElementById('qs-job');
    Object.entries(QUEST_JOBS).forEach(([key, j]) => job.add(new Option(`${j.icon} ${j.label}`, key)));
    realmsPicker('qs-world', 'quest');
    questUseParty();
    partyChip(document.getElementById('qs-party-chip'), {
        label: 'Use the Party', title: "Set the level and party size to the Party tab's",
        act: () => { if (questUseParty() && quest.seed) rollQuestFor(quest.seed, false); }
    });

    // Same seed: a new level or size rescales the reward and the foe; a new job keeps the giver.
    Object.values(QUEST_FIELDS).forEach(id => document.getElementById(id).addEventListener('change', () => {
        if (quest.seed) rollQuestFor(quest.seed, false);
    }));
    // The 2014/2024 rules switched (the Encounter tab's picker, another tab, Back): the foe is drawn from
    // the new monster list, so roll the same quest again; the card, the address, and Save stay one quest.
    if (typeof srd52OnChange === 'function') srd52OnChange(() => {
        if (quest.seed) rollQuestFor(quest.seed, currentTab() === 'quest' ? false : null);
    });
    document.getElementById('qs-roll').addEventListener('click', () => rollQuestFor());
    document.getElementById('qs-copy').addEventListener('click', () => {
        if (quest.data) copyText(questText(quest.data), 'quest-status', 'the quest');
    });
    document.getElementById('qs-print').addEventListener('click', printQuest);
    window.addEventListener('afterprint', () => document.body.classList.remove('print-quest'));
    // The Handout Maker (F48) rebuilds the quest from its link: a bounty board first, a letter one click away.
    // It has no Pathfinder page yet, so a Pathfinder quest doesn't offer it.
    const handoutOk = ruleLinkOk('handouts');
    document.getElementById('qs-handout').hidden = !handoutOk;
    if (!handoutOk) document.getElementById('qs-handout').style.display = 'none';
    document.getElementById('qs-handout').addEventListener('click', () => {
        if (!quest.seed || !handoutOk) return;
        // rules= (srd52.js) goes along, so the handout's link back opens this same quest and foe.
        const { tab, ...p } = typeof rulesLinkParams === 'function' ? rulesLinkParams(questParams()) : questParams();
        location.href = 'handouts?' + paramsQuery({ t: 'board', from: 'quest', ...p });
    });
    document.getElementById('qs-save').addEventListener('click', saveQuestToNotebook);
    document.getElementById('qs-link').addEventListener('click', () =>
        copyPageLink(ok => flash('quest-status', ok ? '🔗 Link copied. It opens this same quest.' : '⚠️ Copy blocked by the browser.')));
}
