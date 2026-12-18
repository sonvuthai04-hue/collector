// Kartenbinder – private Sammel-App. Daten: TCGdex (api.tcgdex.net), gespeichert im Browser (localStorage).
{
const API = 'https://api.tcgdex.net/v2/';
const LANGS = { de: 'Deutsch', en: 'Englisch', ja: 'Japanisch', fr: 'Französisch', it: 'Italienisch', es: 'Spanisch' };
const PTYPES = ['Booster', 'Booster-Display', 'Top-Trainer-Box (ETB)', 'Kollektion / Box', 'Tin', 'Blister', 'Booster-Bundle', 'Sonstiges'];
const CONDS = ['Near Mint', 'Excellent', 'Good', 'Light Played', 'Played', 'Poor'];
const K = { items: 'kb2-items', hist: 'kb2-hist', set: 'kb2-settings' };
const BOX = '<svg viewBox="0 0 40 40" fill="none" stroke="#5fd3a0" stroke-width="1.5"><path d="M20 4 36 11v18L20 36 4 29V11z"/><path d="M4 11l16 7 16-7M20 18v18"/></svg>';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = n => (+n || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: (+n || 0) >= 1000 ? 0 : 2 });
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const dm = d => String(d).split('-').reverse().slice(0, 2).join('.');
const relTxt = r => r ? new Date(r.slice(0, 7) + '-15').toLocaleDateString('de-DE', { month: 'short', year: 'numeric' }) : '';
const httpsOnly = u => /^https:\/\//.test(u || '') ? u : '';
const img = (base, q = 'low') => httpsOnly(base) ? `${base}/${q}.webp` : '';
const logo = base => httpsOnly(base) ? `${base}.webp` : '';
const cmSearch = (name, extra) => 'https://www.cardmarket.com/de/Pokemon/Products/Search?searchString=' + encodeURIComponent([name, extra].filter(Boolean).join(' '));
const uid = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 2600); }

// ---------- Speicher ----------
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Speichern im Browser fehlgeschlagen.'); } };
let items = load(K.items, []);
let hist = load(K.hist, []);
let settings = load(K.set, { lang: 'de' });
function persist() {
  save(K.items, items);
  const d = today(), v = Math.round(total(items) * 100) / 100;
  const i = hist.findIndex(x => x.d === d); i < 0 ? hist.push({ d, v }) : hist[i].v = v;
  save(K.hist, hist);
  render();
}

// ---------- API ----------
const mem = {};
async function api(path, { cache = true } = {}) {
  if (cache && mem[path]) return mem[path];
  const lsKey = 'kb2-c-' + path;
  if (cache) { const c = load(lsKey, null); if (c && Date.now() - c.t < 864e5) return (mem[path] = c.v); }
  const r = await fetch(API + path);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const v = await r.json();
  mem[path] = v;
  // kleine Antworten (Set-Listen) auch im Browser zwischenspeichern
  if (cache && /\/sets\?|\/series\//.test(path)) save(lsKey, { t: Date.now(), v });
  return v;
}
// Sets neueste zuerst, ohne die digitalen „TCG Pocket“-Sets
async function getSets(lang) {
  const [list, pocket] = await Promise.all([api(`${lang}/sets?sort:field=releaseDate&sort:order=DESC`), api(`${lang}/series/tcgp`).catch(() => null)]);
  const skip = new Set((pocket?.sets || []).map(x => x.id));
  return (Array.isArray(list) ? list : []).filter(x => !skip.has(x.id));
}
const getSet = (lang, id) => api(`${lang}/sets/${encodeURIComponent(id)}`);
const getCard = (lang, id, fresh) => api(`${lang}/cards/${encodeURIComponent(id)}`, { cache: !fresh });

// Cardmarket-Preis aus TCGdex-Antwort (Trend, sonst Durchschnitt, sonst Tiefstpreis)
function cmPrice(card) {
  const p = card?.pricing?.cardmarket; if (!p) return null;
  const num = k => typeof p[k] === 'number' && p[k] > 0 ? p[k] : null;
  for (const k of ['trend', 'avg', 'avg30', 'avg7', 'low']) if (num(k)) return { v: p[k], d: (p.updated || '').slice(0, 10), a1: num('avg1'), a7: num('avg7'), a30: num('avg30') };
  return null;
}
// Cardmarket listet Produkte unter englischem Namen – deshalb mit englischem Namen suchen
const cmLink = enName => cmSearch(enName);

// ---------- Ersatzbilder & Logos ----------
// Fehlt ein Bild/Logo in der gewählten Sprache, nehmen wir es aus einer anderen Sprache (TCGdex: en, fr, it, es).
const ALT = ['en', 'fr', 'it', 'es'];
let LOGOS = load('kb2-logos', { t: 0, m: {} });
async function loadLogos() {
  if (Date.now() - LOGOS.t < 7 * 864e5 && Object.keys(LOGOS.m).length) return;
  const m = {};
  for (const l of ['es', 'it', 'fr', 'en']) { const r = await api(`${l}/sets`).catch(() => []); (r || []).forEach(x => { if (x.logo) m[x.id] = x.logo; }); }
  LOGOS = { t: Date.now(), m }; save('kb2-logos', LOGOS); render(); if (setsCache.length && !currentSet) renderSetList();
}
const initials = n => String(n || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean).map(w => /^\d+$/.test(w) ? w : w[0]).join('').slice(0, 4).toUpperCase();
function setLogo(id, own, name, cls = '') {
  const u = own || LOGOS.m[id];
  const badge = `<span class="sbadge ${cls}" title="${esc(name)}">${esc(initials(name))}</span>`;
  return u ? `<img class="${cls}" src="${esc(logo(u))}" alt="" loading="lazy" data-badge="${esc(initials(name))}" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:('sbadge '+this.className).trim(),textContent:this.dataset.badge}))">` : badge;
}
let IMGS = load('kb2-imgs', {});
// neue Ersatzbild-Regeln → früher gemerkte „kein Bild“-Einträge einmalig neu prüfen
if (IMGS['~v'] !== 3) { for (const k of Object.keys(IMGS)) if (!IMGS[k] || k[0] === '~') delete IMGS[k]; IMGS['~v'] = 3; save('kb2-imgs', IMGS); }
const imgQueue = []; let imgBusy = 0;
// Dieselbe Karte in einer anderen Sprache finden, wenn die IDs verschieden sind (Japanisch ↔ Englisch):
// gleiches Pokémon (Pokédex-Nr.) + gleicher Zeichner, bei mehreren die gleiche Seltenheit
async function twin(from, cardId, to) {
  const c = await getCard(from, cardId);
  if (!c?.illustrator || c.category !== 'Pokemon') return null;
  let dexId = c.dexId?.[0];
  // neue Karten haben oft keine Pokédex-Nr. → bei einer älteren Karte mit gleichem Namen nachsehen
  if (!dexId) {
    const same = await api(`${from}/cards?name=eq:${encodeURIComponent(c.name)}`).catch(() => []);
    for (const x of (Array.isArray(same) ? same : []).slice(0, 4)) { const d = await getCard(from, x.id).catch(() => null); if (d?.dexId?.[0]) { dexId = d.dexId[0]; break; } }
  }
  if (!dexId) return null;
  const [byIll, byDex] = await Promise.all([api(`${to}/cards?illustrator=eq:${encodeURIComponent(c.illustrator)}`), api(`${to}/cards?dexId=eq:${dexId}`)]);
  const dl = Array.isArray(byDex) ? byDex : [], ids = new Set(dl.map(x => x.id)), names = new Set(dl.map(x => x.name));
  const pool = (Array.isArray(byIll) ? byIll : []).filter(x => ids.has(x.id) || names.has(x.name));
  if (!pool.length) return null;
  const det = (await Promise.all(pool.slice(0, 8).map(x => getCard(to, x.id).catch(() => null)))).filter(Boolean);
  const same = det.filter(d => d.rarity === c.rarity);
  return (same.length ? same : det).sort((a, b) => !!b.image - !!a.image)[0] || null;
}
// Bild einer anderen Ausgabe mit gleichem Namen; gleiche Seltenheit/Kategorie bevorzugt. Gemerkt als „ähnliches Bild“.
async function nameImg(names, card, cardId) {
  for (const [l, name] of names) {
    const r = await api(`${l}/cards?name=eq:${encodeURIComponent(name)}`).catch(() => []);
    const list = (Array.isArray(r) ? r : []).filter(x => x.image && x.id !== cardId);
    if (!list.length) continue;
    const det = (await Promise.all(list.slice(0, 6).map(x => getCard(l, x.id).catch(() => null)))).filter(Boolean);
    const best = det.find(d => d.rarity === card?.rarity && d.category === card?.category) || det.find(d => d.category === card?.category) || list[0];
    if (best?.image) { IMGS['≈' + cardId] = 1; return best.image; }
  }
  return '';
}
async function altImg(lang, cardId) {
  // gefundene Bilder bleiben gemerkt; „kein Bild“ wird nach 3 Tagen erneut geprüft
  if (IMGS[cardId] || (cardId in IMGS && Date.now() - (IMGS['~' + cardId] || 0) < 3 * 864e5)) return IMGS[cardId];
  let u = '';
  if (lang === 'ja') {
    // japanische Karten haben eigene IDs → Bild der gleichen Karte aus dem englischen Set (gleiches Pokémon, gleicher Zeichner)
    const c = await getCard('ja', cardId).catch(() => null);
    u = c?.image || (await twin('ja', cardId, 'en').catch(() => null))?.image || '';
    if (!u && c) u = await nameImg([['ja', c.name]], c, cardId);
  } else {
    for (const l of [...new Set([lang, ...ALT])].filter(l => l !== 'ja')) {
      const c = await getCard(l, cardId).catch(() => null);
      if (c?.image) { u = c.image; break; }
    }
    // keine Sprache hat ein Bild → Bild einer anderen Ausgabe mit gleichem Namen (z. B. Nachdruck, Promo)
    if (!u) {
      const [c, en] = await Promise.all([getCard(lang, cardId).catch(() => null), getCard('en', cardId).catch(() => null)]);
      const names = [c && [lang, c.name], en && ['en', en.name]].filter(Boolean);
      if (names.length) u = await nameImg(names, c || en, cardId);
    }
  }
  IMGS[cardId] = u; if (!u) IMGS['~' + cardId] = Date.now(); else delete IMGS['~' + cardId]; save('kb2-imgs', IMGS);
  // gespeicherte Karten ohne Bild gleich mit reparieren
  let fixed = false; items.forEach(it => { if (it.cardId === cardId && !it.img && u) { it.img = u; fixed = true; } });
  if (fixed) save(K.items, items);
  return u;
}
function pump() {
  while (imgBusy < 4 && imgQueue.length) {
    const el = imgQueue.shift(); imgBusy++;
    altImg(el.dataset.lang, el.dataset.need2).then(u => { if (u) el.insertAdjacentHTML('beforeend', `<img src="${esc(img(u))}" alt="" onerror="this.remove()">`); })
      .finally(() => { imgBusy--; pump(); });
  }
}
const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && e.target.dataset.need) { io.unobserve(e.target); imgQueue.push(e.target); e.target.dataset.need2 = e.target.dataset.need; e.target.removeAttribute('data-need'); pump(); } }), { rootMargin: '300px' });
function hydrate(root) { root.querySelectorAll('.art[data-need]').forEach(el => { if (IMGS[el.dataset.need]) { el.insertAdjacentHTML('beforeend', `<img src="${esc(img(IMGS[el.dataset.need]))}" alt="" onerror="this.remove()">`); el.removeAttribute('data-need'); } else io.observe(el); }); }

// ---------- Hilfen ----------
const kindOf = c => c.kind === 'sealed' ? 'sealed' : 'card';
// Gegradete Karten: Firma + Note, Wert immer selbst eingetragen (keine freie Preisdatenbank für Slabs)
const GRADERS = ['PSA', 'BGS (Beckett)', 'CGC', 'TAG', 'ACE', 'SGC', 'Andere'];
const GRADES = ['10', '9.5', '9', '8.5', '8', '7.5', '7', '6.5', '6', '5.5', '5', '4.5', '4', '3.5', '3', '2.5', '2', '1.5', '1'];
const isGraded = c => kindOf(c) === 'card' && !!c.grader;
const gradeTxt = c => isGraded(c) ? `${String(c.grader).replace(/ \(.*\)/, '')} ${String(c.grade || '').replace('.', ',')}`.trim() : '';
const ebaySold = q => 'https://www.ebay.de/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw=' + encodeURIComponent(q);
const val = c => (+c.price || 0) * (+c.qty || 1);
const total = l => l.reduce((s, c) => s + val(c), 0);
const count = l => l.reduce((s, c) => s + (+c.qty || 1), 0);
const owned = (lang, cardId) => items.filter(c => kindOf(c) === 'card' && c.lang === lang && c.cardId === cardId);
const langOpts = (first) => (first ? `<option value="">${first}</option>` : '') + Object.entries(LANGS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');

$('fLang').innerHTML = langOpts('Alle Sprachen');
for (const id of ['setLang', 'sLang', 'eLang', 'defLang']) { $(id).innerHTML = langOpts(); $(id).value = settings.lang; }
$('eType').innerHTML = PTYPES.map(x => `<option>${x}</option>`).join('');
$('defLang').onchange = () => { settings.lang = $('defLang').value; save(K.set, settings); for (const id of ['setLang', 'sLang', 'eLang']) $(id).value = settings.lang; loadSets(); };

// ---------- Tabs ----------
function tab(t) {
  if (t === 'sealed') { t = 'suche'; setMode('sealed'); }
  document.querySelectorAll('[role=tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.t === t));
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('on', p.id === 'p-' + t));
  if (t === 'sets' && !$('setList').children.length) loadSets();
  if (t === 'suche' && addMode === 'card' && matchMedia('(min-width:700px)').matches) setTimeout(() => $('sq').focus(), 50);
  if (t === 'wert') drawChart();
  if (location.hash !== '#' + t) history.replaceState(null, '', '#' + t);
  // war man weit unten, springt der neue Reiter an den Anfang (Leiste bleibt oben sichtbar)
  const top = document.querySelector('header').offsetHeight + (parseFloat(getComputedStyle($('navbar')).marginTop) || 0);
  if (window.scrollY > top) window.scrollTo({ top });
}
document.querySelectorAll('[role=tab]').forEach(b => b.onclick = () => tab(b.dataset.t));
document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) tab(g.dataset.go); });
// Hinzufügen: Karte oder Sealed-Produkt
let addMode = 'card';
function setMode(m) {
  addMode = m;
  document.querySelectorAll('[data-m]').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
  $('modeCard').hidden = m !== 'card'; $('modeSealed').hidden = m !== 'sealed';
  if (m === 'sealed') fillSetList();
}
document.querySelectorAll('[data-m]').forEach(b => b.onclick = () => setMode(b.dataset.m));
let kindF = '';
document.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { kindF = b.dataset.k; document.querySelectorAll('[data-k]').forEach(x => x.setAttribute('aria-pressed', x === b)); render(); });

// ---------- Sealed: eigene Grafik + eigene Fotos ----------
// Eigene Produktgrafik (keine Original-Verpackung): Form je Produktart, Set-Logo, Farbe aus dem Set-Namen
const SHAPE = { 'Booster': 'pack', 'Booster-Display': 'display', 'Top-Trainer-Box (ETB)': 'etb', 'Kollektion / Box': 'coll', 'Tin': 'tin', 'Blister': 'blister', 'Booster-Bundle': 'bundle' };
const SHORT = { 'Top-Trainer-Box (ETB)': 'Top-Trainer-Box', 'Kollektion / Box': 'Kollektion' };
function sealArt(it) {
  let h = 0; for (const ch of String(it.setName || it.name)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  const shape = SHAPE[it.ptype] || 'other', label = SHORT[it.ptype] || it.ptype || 'Sealed';
  const lg = it.setLogo || LOGOS.m[it.setId] ? setLogo(it.setId, it.setLogo, it.setName || it.name, 'sa-logo') : `<span class="sa-name">${esc(it.setName || it.name)}</span>`;
  return `<div class="sa sa-${shape}" style="--h:${h}"><div class="sa-box">${lg}<span class="sa-type">${esc(label)}</span></div></div>`;
}
// Fotos liegen im Browser-Speicher (IndexedDB), nicht im Netz
const PH = { db: null, urls: {} };
function phDb() {
  return PH.db || (PH.db = new Promise((res, rej) => { const r = indexedDB.open('kb-photos', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
}
async function phOp(mode, fn) { const db = await phDb(); return new Promise((res, rej) => { const t = db.transaction('p', mode), q = fn(t.objectStore('p')); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); }); }
const phGet = id => phOp('readonly', s => s.get(id));
const phPut = (id, blob) => phOp('readwrite', s => s.put(blob, id));
const phDel = id => phOp('readwrite', s => s.delete(id));
async function phUrl(id) { if (PH.urls[id]) return PH.urls[id]; const b = await phGet(id).catch(() => null); return b ? (PH.urls[id] = URL.createObjectURL(b)) : ''; }
// Foto verkleinern (max. 900 px, JPEG) → wenig Speicher
async function phShrink(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const s = Math.min(1, 900 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', .82));
}
async function phSet(it, file) {
  const blob = await phShrink(file); await phPut(it.id, blob);
  if (PH.urls[it.id]) URL.revokeObjectURL(PH.urls[it.id]); delete PH.urls[it.id];
  it.photo = true; persist(); navigator.storage?.persist?.();
}
async function phRemove(it) { await phDel(it.id).catch(() => {}); delete PH.urls[it.id]; it.photo = false; persist(); }
function hydratePhotos(root) { root.querySelectorAll('img[data-photo]:not([src])').forEach(async el => { const u = await phUrl(el.dataset.photo); if (u) el.src = u; else el.remove(); }); }

// ---------- Kachel ----------
function tile(c, { miss = false, q = 0 } = {}) {
  const s = kindOf(c) === 'sealed';
  const src = s ? '' : img(c.img || IMGS[c.cardId]);
  const need = !s && !src && c.cardId;
  return `<button class="pc ${miss ? 'miss' : ''}" data-open="${esc(c.id)}" data-lang="${esc(c.lang || '')}" data-card="${esc(c.cardId || '')}">
   <div class="art"${need ? ` data-need="${esc(c.cardId)}" data-lang="${esc(c.lang)}"` : ''}>${s ? sealArt(c) + (c.photo ? `<img data-photo="${esc(c.id)}" alt="${esc(c.name)}">` : '') : `<span class="ph">${esc(c.name)}</span>`}${src ? `<img src="${esc(src)}" alt="${esc(c.name)}" loading="lazy" onerror="this.remove()">` : ''}
    ${!s && c.photo ? `<img data-photo="${esc(c.id)}" alt="${esc(c.name)}">` : ''}${c.lang ? `<span class="tag l">${esc(c.lang.toUpperCase())}</span>` : ''}${isGraded(c) ? `<span class="tag g">${esc(gradeTxt(c))}</span>` : ''}${(q || +c.qty) > 1 ? `<span class="tag q">×${q || +c.qty}</span>` : ''}</div>
   <div class="info"><div class="nm">${esc(c.name)}</div><div class="meta"><span>${esc(s ? (c.ptype || 'Sealed') : (c.localId || ''))}</span>${miss ? '' : `<span class="val">${c.price ? eur(c.price) : '–'}</span>`}</div></div></button>`;
}

// ---------- Rendern ----------
function render() {
  const cards = items.filter(c => kindOf(c) === 'card'), seal = items.filter(c => kindOf(c) === 'sealed');
  const tot = total(items);
  $('sTotal').textContent = eur(tot);
  $('sCount').textContent = count(cards);
  $('sCountL').textContent = 'Karten · ' + count(seal) + ' Sealed';
  $('sSets').textContent = new Set(items.map(c => c.lang + '|' + (c.setId || c.setName)).filter(x => !/\|$/.test(x))).size;
  const prev = hist.length > 1 ? hist[hist.length - 2] : null, ch = prev ? tot - prev.v : 0;
  $('sChange').textContent = (ch >= 0 ? '+' : '−') + eur(Math.abs(ch));
  $('sChange').className = 'num ' + (ch > 0 ? 'up' : ch < 0 ? 'down' : '');
  $('sChangeL').textContent = prev ? 'seit ' + dm(prev.d) : 'Verlauf startet heute';
  $('lvl').textContent = items.length ? `${count(cards)} Karten in ${$('sSets').textContent} Sets` : 'Deine Sammlung';
  $('eSetList').innerHTML = [...new Set(items.map(c => c.setName).filter(Boolean))].map(s => `<option value="${esc(s)}">`).join('');
  renderColl(); renderSealed(); renderValue();
  if (currentSet) renderSetView();
}

function renderColl() {
  const q = $('q').value.toLowerCase(), fl = $('fLang').value, so = $('sort').value;
  if (!items.length) { $('coll').innerHTML = `<div class="empty"><p>Deine Sammlung ist noch leer.</p><div class="act" style="justify-content:center;margin:0"><button class="sun" data-go="suche">Karte hinzufügen</button><button class="ghost" data-go="sealed">Sealed-Produkt hinzufügen</button><button class="ghost" data-go="sets">Sets durchstöbern</button></div></div>`; return; }
  const g = items.filter(c => (!kindF || (kindF === 'graded' ? isGraded(c) : kindOf(c) === kindF)) && (!fl || c.lang === fl) && (!q || [c.name, c.setName, c.localId, c.ptype].join(' ').toLowerCase().includes(q)));
  const groups = {};
  g.forEach(c => { const k = (c.lang || '') + '|' + (c.setId || c.setName || 'Ohne Set'); (groups[k] = groups[k] || []).push(c); });
  const ent = Object.entries(groups).map(([k, cs]) => {
    const withRel = cs.find(c => c.rel), withLogo = cs.find(c => c.setLogo), withOff = cs.find(c => c.official);
    return { k, cs, name: cs.find(c => c.setName)?.setName || 'Ohne Set', lang: cs[0].lang, rel: withRel?.rel || '', logo: withLogo?.setLogo || '', official: withOff?.official || 0 };
  });
  ent.sort(so === 'name' ? (a, b) => a.name.localeCompare(b.name) : so === 'val' ? (a, b) => total(b.cs) - total(a.cs) :
    (a, b) => { if (!a.rel !== !b.rel) return a.rel ? -1 : 1; return so === 'old' ? a.rel.localeCompare(b.rel) : b.rel.localeCompare(a.rel); });
  if (!ent.length) { $('coll').innerHTML = kindF === 'graded' && !q ? '<div class="empty"><p>Noch keine gegradeten Karten. Öffne eine Karte aus deiner Sammlung und trage unter „Gegradet“ Firma und Note ein.</p></div>' : kindF === 'sealed' && !q ? '<div class="empty"><p>Noch keine Sealed-Produkte in deiner Sammlung.</p><button class="sun" data-go="sealed">Sealed-Produkt hinzufügen</button></div>' : '<div class="empty"><p>Nichts gefunden.</p></div>'; return; }
  $('coll').innerHTML = ent.map(s => {
    const cardsIn = s.cs.filter(c => kindOf(c) === 'card').sort((a, b) => (parseInt(a.localId) || 9999) - (parseInt(b.localId) || 9999) || String(a.localId).localeCompare(b.localId));
    const sealIn = s.cs.filter(c => kindOf(c) === 'sealed');
    const uniq = new Set(cardsIn.map(c => c.cardId)).size;
    const setId = s.cs.find(c => c.setId)?.setId;
    return `<details class="set" open><summary>
      ${setLogo(s.cs.find(c => c.setId)?.setId, s.logo, s.name, 'logo')}
      <h3>${esc(s.name)} <span class="lang">${esc((s.lang || '?').toUpperCase())}</span></h3><span class="sv">${eur(total(s.cs))}</span>
      <span class="sm">${s.rel ? `<span>Erschienen ${esc(relTxt(s.rel))}</span>` : ''}<span>${[cardsIn.length && count(cardsIn) + ' Karten', sealIn.length && count(sealIn) + ' Sealed'].filter(Boolean).join(' · ')}</span>
      ${s.official && cardsIn.length ? `<span>${uniq} / ${s.official} im Set</span><span class="prog"><i style="width:${Math.min(100, uniq / s.official * 100)}%"></i></span>` : ''}
      ${setId ? `<a href="#sets" data-set="${esc(setId)}" data-setlang="${esc(s.lang)}">Ganzes Set ansehen</a>` : ''}</span></summary>
      <div class="grid">${[...cardsIn, ...sealIn].map(c => tile(c)).join('')}</div></details>`;
  }).join('');
}
['q', 'fLang', 'sort'].forEach(i => $(i).addEventListener('input', renderColl));

function renderSealed() {
  const s = items.filter(c => kindOf(c) === 'sealed');
  $('sealList').innerHTML = s.length ? s.map(c => tile(c)).join('') : '<p class="note">Noch keine Sealed-Produkte.</p>';
}

function renderValue() {
  const top = [...items].sort((a, b) => b.price - a.price).slice(0, 6);
  $('top').innerHTML = top.map((c, i) => `<li><span class="l">${c.img ? `<img src="${esc(img(c.img))}" alt="">` : ''}<span><b>${i + 1}. ${esc(c.name)}</b><br><span class="note">${esc(c.setName || '')} · ${esc((c.lang || '').toUpperCase())}</span></span></span>
    <span class="r"><b class="num">${eur(c.price)}</b><a href="${esc(c.cm || cmSearch(c.name, c.setName))}" target="_blank" rel="noopener">Cardmarket</a></span></li>`).join('') || '<li class="note">Noch keine Stücke.</li>';
  const rows = m => { const e = Object.entries(m).sort((a, b) => b[1] - a[1]); const mx = e[0]?.[1] || 1; return e.map(([n, v]) => `<div><span title="${esc(n)}">${esc(n)}</span><span class="b"><i style="width:${v / mx * 100}%"></i></span><em>${eur(v)}</em></div>`).join('') || '<p class="note">Noch leer.</p>'; };
  const by = f => { const m = {}; items.forEach(c => { const k = f(c); m[k] = (m[k] || 0) + val(c); }); return m; };
  $('bySet').innerHTML = rows(by(c => (c.setName || 'Ohne Set') + ' ' + (c.lang || '').toUpperCase()));
  $('byKind').innerHTML = rows(by(c => kindOf(c) === 'sealed' ? 'Sealed' : isGraded(c) ? 'Gegradete Karten' : 'Karten'));
  $('byLang').innerHTML = rows(by(c => LANGS[c.lang] || '?'));
  drawChart();
}

// ---------- Wertverlauf wie ein Aktienkurs ----------
let chartRange = '1M';
const RANGES = { '1W': 7, '1M': 30, '3M': 91, '1J': 365, 'Max': 1e5 };
const RLABEL = { '1W': 'seit 1 Woche', '1M': 'seit 1 Monat', '3M': 'seit 3 Monaten', '1J': 'seit 1 Jahr', 'Max': 'seit Beginn' };
const dayMs = 864e5, dOf = s => new Date(s + 'T12:00:00'), dStr = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
// Tageswerte lückenlos (Tage ohne Eintrag übernehmen den letzten Wert); heute = aktueller Wert
function series() {
  const m = {}; hist.forEach(x => m[x.d] = x);
  m[today()] = { d: today(), v: Math.round(total(items) * 100) / 100 };
  const ds = Object.keys(m).sort(); if (!ds.length) return [];
  const out = []; let last = null;
  for (let t = dOf(ds[0]).getTime(), end = dOf(today()).getTime(); t <= end; t += dayMs) {
    const k = dStr(t); if (m[k]) last = m[k]; if (!last) continue;
    // zwischen geschätzten Punkten gleichmäßig verbinden, sonst letzten Wert übernehmen
    let v = last.v;
    if (last.e && !m[k]) { const nx = ds.find(d => d > k); if (nx) { const a = dOf(last.d).getTime(), b = dOf(nx).getTime(); v = last.v + (m[nx].v - last.v) * (t - a) / (b - a); } }
    out.push({ d: k, v: Math.round(v * 100) / 100, e: last.e ? 1 : 0 });
  }
  return out;
}
const pct = (a, b) => b ? (a - b) / b * 100 : 0;
const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '±') ;
function chartHead(cur, base, label) {
  const diff = cur - base, up = diff >= 0;
  $('cVal').textContent = eur(cur);
  $('cChg').className = 'chg ' + (diff > 0 ? 'up' : diff < 0 ? 'down' : '');
  $('cChg').textContent = `${sign(diff)}${eur(Math.abs(diff))} (${sign(diff)}${Math.abs(pct(cur, base)).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %)`;
  $('cLbl').textContent = label;
  return up;
}
function drawChart() {
  const svg = $('chart'), w = svg.clientWidth; if (!w) return;
  const H = 240, pt = 16, pb = 28, pr = 58, pl = 6;
  const all = series(), n = RANGES[chartRange], first = dStr(dOf(today()).getTime() - (n - 1) * dayMs);
  let h = all.filter(x => x.d >= first);
  if (h.length === 1) h = [{ ...h[0], d: dStr(dOf(h[0].d).getTime() - dayMs) }, h[0]];
  document.querySelectorAll('[data-r]').forEach(b => b.setAttribute('aria-pressed', b.dataset.r === chartRange));
  if (!h.length) { svg.innerHTML = ''; return; }
  const cur = h[h.length - 1].v, base = h[0].v, up = chartHead(cur, base, RLABEL[chartRange]);
  const col = cur > base ? 'var(--acc)' : cur < base ? 'var(--neg)' : 'var(--mute)';
  const vs = h.map(x => x.v); let mn = Math.min(...vs), mx = Math.max(...vs);
  if (mx - mn < Math.max(1, mx * .02)) { const c = (mx + mn) / 2, r = Math.max(1, mx * .02); mn = c - r; mx = c + r; }
  const padV = (mx - mn) * .12; mn = Math.max(0, mn - padV); mx += padV;
  const X = i => pl + i * (w - pl - pr) / Math.max(1, h.length - 1), Y = v => pt + (1 - (v - mn) / (mx - mn)) * (H - pt - pb);
  const pts = h.map((x, i) => `${X(i).toFixed(1)},${Y(x.v).toFixed(1)}`);
  // Hilfslinien mit €-Werten rechts
  let grid = '';
  for (let k = 0; k <= 3; k++) { const v = mn + (mx - mn) * k / 3, y = Y(v); grid += `<line x1="${pl}" x2="${w - pr}" y1="${y}" y2="${y}" stroke="#25302a" stroke-dasharray="2 4"/><text x="${w - pr + 8}" y="${y + 4}" font-size="11" fill="#8d9a92">${esc(eur(v).replace(/,\d\d /, ' '))}</text>`; }
  // Datumsbeschriftung: Anfang, Mitte, Ende
  const lab = [0, Math.floor((h.length - 1) / 2), h.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((i, j, a) => `<text x="${X(i)}" y="${H - 8}" font-size="11" fill="#8d9a92" text-anchor="${j === 0 ? 'start' : j === a.length - 1 ? 'end' : 'middle'}">${esc(dm(h[i].d))}</text>`).join('');
  // geschätzte Werte (aus Cardmarket-Durchschnitten) gestrichelt
  const lastEst = h.map(x => x.e).lastIndexOf(1);
  const line = (from, to, dash) => to > from ? `<polyline points="${pts.slice(from, to + 1).join(' ')}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"${dash ? ' stroke-dasharray="4 4" opacity=".7"' : ''}/>` : '';
  svg.innerHTML = `<defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${up ? '#5fd3a0' : '#e0796b'}" stop-opacity=".28"/><stop offset="1" stop-color="${up ? '#5fd3a0' : '#e0796b'}" stop-opacity="0"/></linearGradient></defs>${grid}
    <polygon points="${X(0)},${H - pb} ${pts.join(' ')} ${X(h.length - 1)},${H - pb}" fill="url(#cg)"/>
    ${lastEst >= 0 ? line(0, lastEst + 1 < h.length ? lastEst + 1 : lastEst, true) + line(Math.min(lastEst + 1, h.length - 1), h.length - 1) : line(0, h.length - 1)}
    <line x1="${pl}" x2="${w - pr}" y1="${Y(base)}" y2="${Y(base)}" stroke="#8d9a92" stroke-dasharray="1 3" opacity=".6"/>
    <circle cx="${X(h.length - 1)}" cy="${Y(cur)}" r="4" fill="${col}"/>${lab}
    <g id="cHover" style="display:none"><line id="cHl" y1="${pt}" y2="${H - pb}" stroke="#eef2ef" stroke-opacity=".5"/><circle id="cHc" r="5" fill="${col}" stroke="#0a0c0b" stroke-width="2"/></g>`;
  $('cEst').hidden = lastEst < 0;
  // Finger/Maus über den Verlauf → Wert an diesem Tag
  const at = ev => { const r = svg.getBoundingClientRect(), x = (ev.touches?.[0] || ev).clientX - r.left; return Math.max(0, Math.min(h.length - 1, Math.round((x - pl) / ((w - pl - pr) / Math.max(1, h.length - 1))))); };
  const show = ev => {
    const i = at(ev), g = $('cHover'); g.style.display = '';
    $('cHl').setAttribute('x1', X(i)); $('cHl').setAttribute('x2', X(i)); $('cHc').setAttribute('cx', X(i)); $('cHc').setAttribute('cy', Y(h[i].v));
    chartHead(h[i].v, base, new Date(h[i].d + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }) + (h[i].e ? ' · geschätzt' : ''));
  };
  const hide = () => { $('cHover').style.display = 'none'; chartHead(cur, base, RLABEL[chartRange]); };
  svg.onpointerdown = svg.onpointermove = e => { if (e.pointerType === 'mouse' || e.buttons || e.type === 'pointerdown') show(e); };
  svg.onpointerleave = svg.onpointerup = svg.onpointercancel = hide;
}
document.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { chartRange = b.dataset.r; drawChart(); });
const ro = new ResizeObserver(drawChart); ro.observe($('chart'));

// ---------- Alle Sets ----------
let setsCache = [], currentSet = null, onlyMissing = false;
async function loadSets() {
  const lang = $('setLang').value;
  $('setView').hidden = true; $('setList').hidden = false; $('setQ').parentElement.hidden = false; currentSet = null;
  $('setList').innerHTML = '<p class="note"><span class="spin"></span>Lade Sets …</p>';
  try {
    const list = await getSets(lang);
    setsCache = list;
    renderSetList();
  } catch (e) { $('setList').innerHTML = '<div class="empty"><p>Sets konnten nicht geladen werden. Bist du online?</p></div>'; }
}
function renderSetList() {
  const lang = $('setLang').value, q = $('setQ').value.toLowerCase();
  const l = setsCache.filter(s => !q || String(s.name).toLowerCase().includes(q));
  $('setList').innerHTML = l.map(s => {
    const have = new Set(items.filter(c => c.lang === lang && c.setId === s.id).map(c => c.cardId)).size;
    const off = s.cardCount?.official || 0;
    return `<button class="st" data-set="${esc(s.id)}" data-setlang="${esc(lang)}">${setLogo(s.id, s.logo, s.name)}
      <span><b>${esc(s.name)}</b><span>${have ? `${have} / ${off || '?'} gesammelt` : `${off || s.cardCount?.total || '?'} Karten`}</span>${have && off ? `<span class="prog"><i style="width:${Math.min(100, have / off * 100)}%"></i></span>` : ''}</span></button>`;
  }).join('') || '<p class="note">Keine Sets gefunden.</p>';
}
$('setLang').onchange = loadSets;
$('setQ').oninput = renderSetList;
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-set]'); if (!b) return;
  e.preventDefault();
  tab('sets'); $('setLang').value = b.dataset.setlang;
  openSet(b.dataset.setlang, b.dataset.set);
});
async function openSet(lang, id) {
  $('setList').hidden = true; $('setQ').parentElement.hidden = true; $('setView').hidden = false;
  $('setView').innerHTML = '<p class="note"><span class="spin"></span>Lade Set …</p>';
  window.scrollTo({ top: 0 });
  try { currentSet = { lang, data: await getSet(lang, id) }; renderSetView(); }
  catch (e) { $('setView').innerHTML = '<div class="empty"><p>Set konnte nicht geladen werden.</p><button class="ghost" id="backSets">Zurück</button></div>'; $('backSets').onclick = loadSets; }
}
function renderSetView() {
  const { lang, data: s } = currentSet;
  const cards = s.cards || [];
  const have = new Set(items.filter(c => c.lang === lang && c.setId === s.id).map(c => c.cardId));
  const off = s.cardCount?.official || cards.length;
  const shown = onlyMissing ? cards.filter(c => !have.has(c.id)) : cards;
  $('setView').innerHTML = `<div class="vhead"><div class="t">${setLogo(s.id, s.logo, s.name)}<div><h2 style="margin:0">${esc(s.name)}</h2>
    <div class="note">${s.releaseDate ? 'Erschienen ' + esc(relTxt(s.releaseDate)) + ' · ' : ''}${have.size} / ${off} gesammelt${cards.length > off ? ` (+${cards.length - off} Secret)` : ''}</div></div></div>
    <div class="act" style="margin:0"><div class="seg"><button aria-pressed="${!onlyMissing}" id="vAll">Alle</button><button aria-pressed="${onlyMissing}" id="vMiss">Fehlende</button></div><button class="ghost" id="backSets">Alle Sets</button></div></div>
    <div class="grid">${shown.map(c => { const o = owned(lang, c.id); return tile({ id: '', name: c.name, img: c.image, localId: c.localId, lang, cardId: c.id, price: o[0]?.price }, { miss: !o.length, q: count(o) }); }).join('')}</div>`;
  $('backSets').onclick = () => { currentSet = null; $('setView').hidden = true; $('setList').hidden = false; $('setQ').parentElement.hidden = false; renderSetList(); };
  $('vAll').onclick = () => { onlyMissing = false; renderSetView(); };
  $('vMiss').onclick = () => { onlyMissing = true; renderSetView(); };
}

// ---------- Suche ----------
$('searchForm').onsubmit = async e => {
  e.preventDefault();
  const q = $('sq').value.trim(), lang = $('sLang').value; if (!q) return;
  $('sRes').innerHTML = ''; $('sNote').innerHTML = '<span class="spin"></span>Suche …';
  try {
    const [res, sets] = await Promise.all([api(`${lang}/cards?name=${encodeURIComponent(q)}`), getSets(lang).catch(() => [])]);
    const setName = {}; (sets || []).forEach((s, i) => setName[s.id] = { n: s.name, i });
    const list = (Array.isArray(res) ? res : []).filter(c => { const s = c.id.slice(0, c.id.lastIndexOf('-')); return setName[s]; });
    // neueste Sets zuerst (Set-Liste ist bereits neu → alt sortiert)
    const sid = c => c.id.slice(0, c.id.lastIndexOf('-'));
    list.sort((a, b) => setName[sid(a)].i - setName[sid(b)].i || (parseInt(a.localId) || 0) - (parseInt(b.localId) || 0));
    $('sNote').textContent = list.length ? `${list.length} Treffer${list.length > 120 ? ' – die ersten 120 werden gezeigt' : ''}. Tippe auf eine Karte.` : 'Keine Karte gefunden. Prüfe die Schreibweise und die Sprache.';
    $('sRes').innerHTML = list.slice(0, 120).map(c => { const o = owned(lang, c.id); return tile({ id: '', name: c.name, img: c.image, localId: (setName[sid(c)]?.n || '') + ' ' + c.localId, lang, cardId: c.id, price: o[0]?.price }, { q: count(o) }); }).join('');
  } catch (err) { $('sNote').textContent = 'Suche fehlgeschlagen. Bist du online?'; }
};

// ---------- Scan (Texterkennung läuft komplett auf dem Gerät) ----------
const workers = {};
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
// tl: 'eng' oder 'deu'. Ziffern liest das englische Modell zuverlässiger, Namen das passende Sprachmodell.
async function getWorker(tl) {
  if (workers[tl]) return workers[tl];
  if (!window.Tesseract) await loadScript('vendor/tesseract/tesseract.min.js');
  const base = new URL('vendor/tesseract/', location.href).href;
  return (workers[tl] = Tesseract.createWorker(tl, 1, { workerPath: base + 'worker.min.js', corePath: base + 'core/', langPath: base + 'lang', gzip: true }));
}
// Bild verkleinern, Graustufen + Kontrast; optional nur ein Ausschnitt (relativ 0..1)
function prep(bmp, crop = [0, 0, 1, 1], max = 1600, cap = 2.5) {
  const [x, y, w, h] = [crop[0] * bmp.width, crop[1] * bmp.height, crop[2] * bmp.width, crop[3] * bmp.height];
  const s = Math.min(cap, max / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
  const g = c.getContext('2d'); g.drawImage(bmp, x, y, w, h, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height), a = d.data;
  for (let i = 0; i < a.length; i += 4) { let v = .299 * a[i] + .587 * a[i + 1] + .114 * a[i + 2]; v = Math.max(0, Math.min(255, (v - 128) * 1.6 + 128)); a[i] = a[i + 1] = a[i + 2] = v; }
  g.putImageData(d, 0, 0); return c;
}
const NUM = /(?<![\dA-Za-z])(\d{1,3})\s*[\/|lI]\s*(\d{2,3})(?!\d)/;
const normName = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
function lev(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } }
  return d[b.length];
}
// 1 = Name steht exakt auf dem Foto, 0.8 = fast (1–2 Lesefehler), sonst 0
function nameScore(cardName, text) {
  const n = normName(cardName).replace(/(ex|gx|vmax|vstar|v)$/, '');
  if (n.length < 3) return 0;
  const t = normName(text); if (t.includes(n)) return 1;
  const tol = Math.max(1, Math.floor(n.length * .2));
  const words = String(text).split(/\s+/).map(normName).filter(w => w.length >= 3);
  for (let i = 0; i < words.length; i++) for (const w of [words[i], words[i] + (words[i + 1] || '')]) {
    const ww = w.replace(/(ex|gx|vmax|vstar|v)$/, '');
    if (Math.abs(ww.length - n.length) <= tol && lev(ww, n) <= tol) return .8;
  }
  return 0;
}
$('scanBtn').onclick = () => $('scanFile').click();
// ---------- Bild-Abgleich: Foto wird mit den Fingerabdrücken aller Kartenbilder verglichen (auf dem Gerät) ----------
let HDB = null;
async function hashDb() {
  if (HDB) return HDB;
  if (!window.CardHash) await loadScript('cardhash.js?v=8');
  const [ids, bin, mean] = await Promise.all([fetch('data/hashes.json?v=3').then(r => r.json()), fetch('data/hashes.bin?v=3').then(r => r.arrayBuffer()), fetch('data/hashmean.json?v=3').then(r => r.json())]);
  CardHash.setMean(mean);
  return (HDB = { ids, db: new Uint32Array(bin) });
}
// Bild schrittweise verkleinern (sauberer als ein großer Sprung) und Pixel holen
function shrink(src, sw, sh, max, crop) {
  let [x, y, w, h] = crop || [0, 0, sw, sh], cur = src;
  let s = Math.min(1, max / Math.max(w, h));
  while (true) {
    const step = Math.max(s, .5), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * step)); c.height = Math.max(1, Math.round(h * step));
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
    g.drawImage(cur, x, y, w, h, 0, 0, c.width, c.height);
    cur = c; x = 0; y = 0; w = c.width; h = c.height; s /= step;
    if (s >= .999) return c;
  }
}
function pixelsOf(c) { return c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data; }
// Beste Treffer: [{ id, d }] sortiert, kleiner Abstand = ähnlicher
function topHits(best, n = 30) {
  const r = []; for (let i = 0; i < best.length; i++) if (best[i] < 34) r.push(i);
  return r.sort((a, b) => best[a] - best[b]).slice(0, n).map(i => ({ id: HDB.ids[i], d: best[i] }));
}
// Treffer an die Sprache anpassen: japanische Bilder haben eigene IDs („ja:M6-079“)
async function langHits(hits, lang) {
  if (lang !== 'ja') return hits.filter(h => !h.id.startsWith('ja:'));
  const out = [], seen = new Set();
  for (const h of hits.slice(0, 10)) {
    let id = h.id.startsWith('ja:') ? h.id.slice(3) : (await twin('en', h.id, 'ja').catch(() => null))?.id;
    if (id && !seen.has(id)) { seen.add(id); out.push({ id, d: h.d }); }
  }
  return out;
}
const numOf = id => parseInt(id.slice(id.lastIndexOf('-') + 1).replace(/^\D+/, ''), 10);
// Bild (Foto oder Kamerabild) erkennen. hint = Kamerarahmen (relativ), sonst ganze Fläche.
async function scanImage(src, sw, sh, lang, say, hint) {
  say('<span class="spin"></span>Erkenne Karte …');
  const { db } = await hashDb();
  const small = shrink(src, sw, sh, 480), k = small.width / sw;
  const { best, box } = CardHash.search(db, pixelsOf(small), small.width, small.height, hint);
  const hits = await langHits(topHits(best), lang);
  // Karte für die Texterkennung ausschneiden (etwas Rand dazu)
  let cardImg = src, cw = sw, ch = sh;
  if (box) { const [x, y, w, h] = box.map(v => v / k), m = .04; const cx = Math.max(0, x - w * m), cy = Math.max(0, y - h * m); cardImg = shrink(src, sw, sh, 1600, [cx, cy, Math.min(sw - cx, w * (1 + 2 * m)), Math.min(sh - cy, h * (1 + 2 * m))]); cw = cardImg.width; ch = cardImg.height; }
  const d0 = hits[0]?.d ?? 99, gap = (hits[1]?.d ?? 99) - d0;
  // Eindeutig: sehr ähnlich und klar besser als die nächste Karte
  if (d0 <= 22 && gap >= 6) return showHits(lang, hits, say, hits[0].id);
  // Sonst die Kartennummer lesen und damit entscheiden (z. B. gleiche Grafik in mehreren Sets)
  if (d0 <= 34) {
    say('<span class="spin"></span>Mehrere ähnliche Karten – lese die Nummer …');
    const nums = await readNums(cardImg, lang).catch(() => []);
    const near = hits.filter(h => h.d <= d0 + 8);
    const pick = near.find(h => nums.some(([nr]) => nr === numOf(h.id)));
    if (pick) return showHits(lang, [pick, ...hits.filter(h => h !== pick)], say, pick.id);
    if (d0 <= 26) return showHits(lang, hits, say, null);
  }
  // Bild-Abgleich unsicher → Texterkennung (Name + Nummer), Bild-Treffer als Bonus
  return ocrScan(cardImg, cw, ch, lang, say, hits);
}
async function showHits(lang, hits, say, sureId) {
  const list = hits.slice(0, 12);
  const cards = await Promise.all(list.map(h => getCard(lang, h.id).catch(() => getCard('en', h.id).catch(() => null))));
  const sets = await getSets(lang).catch(() => []);
  const setIdx = {}; sets.forEach(s => setIdx[s.id] = s.name);
  const ok = cards.map((c, i) => c && { ...c, _id: list[i].id }).filter(Boolean);
  if (!ok.length) { say('Keine Karte erkannt. Tipp: Karte formatfüllend und gerade fotografieren – oder Namen oben eintippen.'); return; }
  const best = ok.find(c => c._id === sureId);
  say(best ? `Erkannt: <b>${esc(best.name)}</b> (${esc(best.set?.name || setIdx[best.set?.id] || '')}). Prüfe die Karte und tippe auf „Zur Sammlung“.` : `Ähnliche Karten gefunden – tippe auf die richtige.`);
  $('sRes').innerHTML = ok.map(c => { const o = owned(lang, c._id); return tile({ id: '', name: c.name, img: c.image, localId: (c.set?.name || setIdx[c.set?.id] || '') + ' ' + c.localId, lang, cardId: c._id, price: o[0]?.price }, { q: count(o) }); }).join('');
  if (best) { navigator.vibrate?.(60); openCard(lang, best._id); }
}
// Kartennummer(n) unten auf der Karte lesen → [[nr, gesamt], …]
async function readNums(bmp, lang) {
  const w = await getWorker('eng');
  const offs = new Set((await getSets(lang)).map(s => s.cardCount?.official).filter(Boolean));
  await w.setParameters({ tessedit_char_whitelist: '0123456789/', tessedit_pageseg_mode: '11' });
  const hits = {};
  for (const x of [0, .45]) {
    for (let y = .82; y <= .96; y += .02) {
      const t = (await w.recognize(prep(bmp, [x, y, .55, .07], 2400, 4))).data.text;
      for (const mm of t.matchAll(new RegExp(NUM.source, 'g'))) { const nr = parseInt(mm[1], 10), off = parseInt(mm[2], 10); if (nr > 0 && offs.has(off)) { const k = nr + '/' + off; hits[k] = (hits[k] || 0) + 1; } }
    }
    if (Object.keys(hits).length) break;
  }
  return Object.entries(hits).sort((a, b) => b[1] - a[1]).map(([k]) => k.split('/').map(Number));
}
let lastThumb = '';
const scanSay = t => $('sNote').innerHTML = `<span class="scanprev">${lastThumb ? `<img src="${lastThumb}" alt="">` : ''}<span>${t}</span></span>`;
$('scanFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const lang = $('sLang').value; $('sRes').innerHTML = '';
  lastThumb = URL.createObjectURL(f);
  try {
    scanSay('<span class="spin"></span>Lade Foto …');
    const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
    await scanImage(bmp, bmp.width, bmp.height, lang, scanSay);
  } catch (err) { console.error(err); scanSay('Scan fehlgeschlagen. Bitte nochmal versuchen oder den Namen eintippen.'); }
};
// ---------- Live-Kamera mit Rahmen ----------
const cam = { stream: null, timer: 0, busy: false, last: null, same: 0 };
// Rahmen (Bildschirm) → Ausschnitt im Videobild (relativ, mit etwas Rand)
function camHint() {
  const v = $('camVid'), r = v.getBoundingClientRect(), f = $('camFrame').getBoundingClientRect();
  const vw = v.videoWidth, vh = v.videoHeight, s = Math.max(r.width / vw, r.height / vh);
  const ox = (r.width - vw * s) / 2, oy = (r.height - vh * s) / 2, m = .06;
  const x = (f.left - r.left - ox) / s, y = (f.top - r.top - oy) / s, w = f.width / s, h = f.height / s;
  const x0 = Math.max(0, x - w * m), y0 = Math.max(0, y - h * m), x1 = Math.min(vw, x + w * (1 + m)), y1 = Math.min(vh, y + h * (1 + m));
  return [x0 / vw, y0 / vh, (x1 - x0) / vw, (y1 - y0) / vh];
}
function camStop() {
  clearInterval(cam.timer); cam.timer = 0;
  cam.stream?.getTracks().forEach(t => t.stop()); cam.stream = null;
  $('cam').hidden = true; document.body.style.overflow = '';
}
function camFrame() {
  const v = $('camVid'), c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0); return c;
}
async function camFinish() {
  const v = $('camVid'); if (!v.videoWidth) return;
  const hint = camHint(), still = camFrame(); camStop();
  lastThumb = shrink(still, still.width, still.height, 300, hint.map((t, i) => t * (i % 2 ? still.height : still.width))).toDataURL('image/jpeg', .7);
  $('sRes').innerHTML = '';
  try { await scanImage(still, still.width, still.height, $('sLang').value, scanSay, hint); }
  catch (err) { console.error(err); scanSay('Scan fehlgeschlagen. Bitte nochmal versuchen oder den Namen eintippen.'); }
}
async function camTick() {
  const v = $('camVid'); if (cam.busy || !v.videoWidth || $('cam').hidden) return;
  cam.busy = true;
  try {
    const hint = camHint(), [hx, hy, hw, hh] = hint;
    const small = shrink(v, v.videoWidth, v.videoHeight, 420, [hx * v.videoWidth, hy * v.videoHeight, hw * v.videoWidth, hh * v.videoHeight]);
    const { best } = CardHash.search(HDB.db, pixelsOf(small), small.width, small.height, [0, 0, 1, 1]);
    const hits = topHits(best, 3), d0 = hits[0]?.d ?? 99;
    $('camFrame').classList.toggle('ok', d0 <= 20);
    if (d0 <= 20 && hits[0].id === cam.last) cam.same++; else { cam.same = 0; cam.last = hits[0]?.id; }
    $('camHint').textContent = d0 <= 20 ? 'Erkannt – kurz stillhalten …' : 'Karte in den Rahmen halten';
    // zweimal hintereinander dieselbe Karte → fertig
    if (cam.same >= 1) await camFinish();
  } catch (e) { console.error(e); }
  cam.busy = false;
}
function camErr(err) {
  const n = err?.name || '';
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Kamera-Zugriff nicht erlaubt. iPhone: Einstellungen → Safari → Kamera → „Erlauben“ (bzw. beim Hinweis „Erlauben“ tippen). Oder „Foto wählen“ nutzen.';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'Keine Kamera gefunden. Nutze „Foto wählen“.';
  if (n === 'NotReadableError') return 'Kamera wird gerade von einer anderen App benutzt. Andere App schließen und nochmal versuchen.';
  if (n === 'Timeout') return 'Kamera startet nicht. App schließen, neu öffnen und nochmal versuchen – oder „Foto wählen“ nutzen.';
  return 'Kamera konnte nicht gestartet werden' + (n ? ` (${n})` : '') + '. Nutze „Foto wählen“.';
}
$('camBtn').onclick = async () => {
  if (cam.stream || !$('cam').hidden) return;
  lastThumb = '';
  if (!navigator.mediaDevices?.getUserMedia) { scanSay('Dieser Browser erlaubt keinen Live-Kamera-Zugriff. Öffne die App in Safari bzw. Chrome – oder nutze „Foto wählen“ (dort kannst du auch ein Foto aufnehmen).'); return; }
  // Ansicht sofort zeigen, damit man sieht, dass etwas passiert
  $('cam').hidden = false; document.body.style.overflow = 'hidden';
  $('camHint').textContent = 'Starte Kamera …'; scanSay('<span class="spin"></span>Starte Kamera …');
  try {
    const timeout = new Promise((_, rej) => setTimeout(() => rej({ name: 'Timeout' }), 15000));
    const getCam = () => navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .catch(e => e?.name === 'OverconstrainedError' ? navigator.mediaDevices.getUserMedia({ video: true, audio: false }) : Promise.reject(e));
    const stream = await Promise.race([getCam(), timeout]);
    cam.stream = stream; cam.last = null; cam.same = 0;
    if ($('cam').hidden) { camStop(); return; } // inzwischen abgebrochen
    const v = $('camVid'); v.srcObject = stream;
    await v.play().catch(() => {});
    $('camHint').textContent = 'Lade Kartendaten …';
    await Promise.race([hashDb(), timeout]);
    if ($('cam').hidden) return;
    $('camHint').textContent = 'Karte in den Rahmen halten';
    scanSay('Kamera läuft …');
    cam.timer = setInterval(camTick, 450);
  } catch (err) {
    console.error(err); camStop();
    scanSay(camErr(err));
  }
};
document.addEventListener('visibilitychange', () => { if (document.hidden && cam.stream) camStop(); });
$('camClose').onclick = () => { camStop(); scanSay('Scan abgebrochen.'); };
$('camShot').onclick = () => camFinish();
// Texterkennung (Name + Nummer) – Rückfall, wenn der Bild-Abgleich unsicher ist
async function ocrScan(bmp, bw, bh, lang, say, imgHits = []) {
    say('<span class="spin"></span>Lade Texterkennung … (beim ersten Mal ein paar Sekunden)');
    const w = await getWorker('eng');
    say('<span class="spin"></span>Lese Karte …');
    const sets = await getSets(lang);
    const setIdx0 = {}; sets.forEach((s, i) => setIdx0[s.id] = i);
    const offs = new Set(sets.map(s => s.cardCount?.official).filter(Boolean));
    // 1) Kartennummer: schmale Streifen am unteren Rand, nur Ziffern und „/“ (links, dann rechts für ältere Karten)
    await w.setParameters({ tessedit_char_whitelist: '0123456789/', tessedit_pageseg_mode: '11' });
    const hits = {};
    for (const x of [0, .45]) {
      for (let y = .72; y <= .94; y += .02) {
        const t = (await w.recognize(prep(bmp, [x, y, .5, .08], 2400, 4))).data.text;
        for (const mm of t.matchAll(new RegExp(NUM.source, 'g'))) { const nr = parseInt(mm[1], 10), off = parseInt(mm[2], 10); if (nr > 0 && offs.has(off)) { const k = nr + '/' + off; hits[k] = (hits[k] || 0) + 1; } }
      }
      if (Object.keys(hits).length) break;
    }
    // häufigste und längste Lesung zuerst
    const nums = Object.entries(hits).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, 4).map(([k]) => k.split('/').map(Number));
    // 2) ganze Karte für den Namen
    const wn = await getWorker(lang === 'de' ? 'deu' : 'eng');
    if (wn === w) await w.setParameters({ tessedit_char_whitelist: '', tessedit_pageseg_mode: '3' });
    const full = (await wn.recognize(prep(bmp))).data.text;
    let cands = [];
    for (const [nr, off] of nums) {
      say(`<span class="spin"></span>Nummer erkannt: <b>${nr}/${off}</b> – suche passende Karte …`);
      const ss = sets.filter(s => s.cardCount?.official === off).slice(0, 12);
      const ids = [...new Set(ss.flatMap(s => [String(nr), String(nr).padStart(3, '0'), String(nr).padStart(2, '0')].map(l => `${s.id}-${l}`)))];
      const got = await Promise.all(ids.map(id => getCard(lang, id).catch(() => null)));
      cands.push(...got.filter(Boolean));
    }
    cands.forEach(c => c._s = nameScore(c.name, full));
    // Nummer gelesen, aber kein Name passt → zusätzlich per Name suchen
    if (cands.length && Math.max(...cands.map(c => c._s)) < .6) cands.push(...(await nameSearch()));
    if (!cands.length) cands = await nameSearch();
    async function nameSearch() {
      // Fallback: Namenssuche mit dem längsten Wort aus der oberen Kartenhälfte
      // Name steht oben auf der Karte: Wörter aus den ersten Zeilen, ohne ex/V/GX-Endung, auch Teile von Bindestrich-Namen
      const lines = full.split('\n').filter(l => /[A-Za-zÄÖÜäöü]{3}/.test(l));
      const clean = x => x.replace(/([a-zäöüß])[A-Z]{1,4}$/, '$1').replace(/-(ex|EX|GX|V|VMAX|VSTAR)$/, '');
      const words = [];
      for (const l of lines.slice(0, 2)) for (const x of l.split(/[^A-Za-zÄÖÜäöüß\-]+/)) { const y = clean(x); for (const z of [y, ...y.split('-')]) if (z.length >= 4 && !words.includes(z)) words.push(z); }
      for (const wd of words.slice(0, 6)) {
        const r = await api(`${lang}/cards?name=${encodeURIComponent(wd)}`).catch(() => []);
        if (Array.isArray(r) && r.length && r.length < 200) return r.filter(c => setIdx0[c.id.slice(0, c.id.lastIndexOf('-'))] != null);
      }
      return [];
    }
    if (!cands.length) { if (imgHits.length) return showHits(lang, imgHits, say, null); say('Keine Karte erkannt. Tipp: näher ran, ohne Spiegelung, Nummer unten scharf – oder Namen oben eintippen.'); return; }
    const seen = new Set(); cands = cands.filter(c => !seen.has(c.id) && seen.add(c.id));
    cands.forEach(c => c._s = c._s ?? nameScore(c.name, full));
    // Bonus, wenn eine (teilweise) gelesene Nummer zur Karte passt, z. B. „6/132“ bei Karte 086/132
    const offOf = {}; sets.forEach(s => offOf[s.id] = s.cardCount?.official);
    cands.forEach(c => { const sid = c.set?.id || c.id.slice(0, c.id.lastIndexOf('-')), ln = String(parseInt(c.localId, 10));
      if (Object.keys(hits).some(k => { const [nr, off] = k.split('/'); return +off === offOf[sid] && ln.endsWith(nr); })) c._s += .3; });
    const hd = {}; imgHits.forEach(h => hd[h.id] = h.d);
    cands.forEach(c => { if (hd[c.id] != null) c._s += hd[c.id] <= 30 ? .5 : .25; });
    cands.sort((a, b) => b._s - a._s || (setIdx0[a.set?.id] ?? 999) - (setIdx0[b.set?.id] ?? 999));
    const setIdx = {}; sets.forEach(s => setIdx[s.id] = s.name);
    const sid = c => c.set?.id || c.id.slice(0, c.id.lastIndexOf('-'));
    const best = cands[0], sure = best._s >= .6 && (cands[1]?._s ?? 0) < best._s - .2;
    say(sure ? `Erkannt: <b>${esc(best.name)}</b> (${esc(setIdx[sid(best)] || '')}). Prüfe die Karte und tippe auf „Zur Sammlung“.` : `${cands.length} mögliche Karten – tippe auf die richtige.`);
    $('sRes').innerHTML = cands.slice(0, 40).map(c => { const o = owned(lang, c.id); return tile({ id: '', name: c.name, img: c.image, localId: (setIdx[sid(c)] || '') + ' ' + c.localId, lang, cardId: c.id, price: o[0]?.price }, { q: count(o) }); }).join('');
    if (sure) openCard(lang, best.id);
}

// ---------- Karten-Dialog ----------
document.addEventListener('click', e => {
  const b = e.target.closest('[data-open]'); if (!b) return;
  const it = b.dataset.open && items.find(c => c.id === b.dataset.open);
  if (it && kindOf(it) === 'sealed') return openSealed(it);
  openCard(b.dataset.lang || it?.lang, b.dataset.card || it?.cardId, it);
});
async function openCard(lang, cardId, item) {
  const body = $('dlgBody');
  body.innerHTML = '<p class="note"><span class="spin"></span>Lade Karte …</p>';
  $('dlg').showModal();
  let card = null, en = null;
  try { [card, en] = await Promise.all([getCard(lang, cardId), lang === 'en' || lang === 'ja' ? null : getCard('en', cardId).catch(() => null)]); } catch (e) { }
  if (lang === 'en') en = card;
  if (!card && !item) { body.innerHTML = '<div><p>Karte konnte nicht geladen werden.</p><button class="ghost" id="dClose">Schließen</button></div>'; $('dClose').onclick = () => $('dlg').close(); return; }
  const bigSrc = card?.image || en?.image || item?.img || await altImg(lang, cardId);
  const approx = !card?.image && !en?.image && IMGS['≈' + cardId];
  const name = card?.name || item.name, setName = card?.set?.name || item?.setName || '';
  const mine = owned(lang, cardId);
  const p = cmPrice(card);
  const cm = card ? cmLink(en?.name || name) : (item.cm || cmSearch(name));
  const cur = item || mine[0];
  const gr = cur?.grader || '';
  body.innerHTML = `<div>${cur?.photo ? `<img class="big" data-photo="${esc(cur.id)}" alt="${esc(name)}">` : bigSrc ? `<img class="big" src="${esc(img(bigSrc, 'high'))}" alt="${esc(name)}" onerror="this.remove()">${approx ? '<p class="note">Bild einer anderen Ausgabe dieser Karte – für diese gibt es noch kein Foto.</p>' : ''}` : ''}
    ${cur ? `<div class="act phact"><button class="ghost" id="dPh" type="button">${cur.photo ? 'Foto ändern' : 'Eigenes Foto'}</button>${cur.photo ? '<button class="ghost" id="dPhDel" type="button">Foto entfernen</button>' : ''}<input type="file" id="dPhFile" accept="image/*" hidden></div>` : ''}</div>
   <div><h2>${esc(name)}</h2>
    <p class="note">${[setName, (card?.localId || item?.localId) && '#' + (card?.localId || item?.localId), card?.rarity, LANGS[lang], gradeTxt(cur || {}), cur?.cert && 'Zert. ' + cur.cert].filter(Boolean).map(esc).join(' · ')}</p>
    <p>${p ? `Cardmarket: <b class="num" style="color:var(--acc)">${eur(p.v)}</b> <span class="note">${p.d ? '· Stand ' + esc(p.d.split('-').reverse().join('.')) : ''}</span>` : '<span class="note">Kein Cardmarket-Preis in der Datenbank – bitte selbst eintragen.</span>'}</p>
    ${mine.length ? `<p class="note">In deiner Sammlung: ${count(mine)}×</p>` : ''}
    <div class="form">
     <label>Anzahl<input id="dQty" type="number" min="1" value="${+cur?.qty || 1}" inputmode="numeric"></label>
     <label>Zustand<select id="dCond">${CONDS.map(c => `<option ${c === (cur?.cond || 'Near Mint') ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
     <label>Gegradet<select id="dGrader"><option value="">Nein</option>${GRADERS.map(g => `<option ${g === gr ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
     <label class="gonly">Note<select id="dGrade">${GRADES.map(g => `<option value="${g}" ${g === String(cur?.grade || '10') ? 'selected' : ''}>${g.replace('.', ',')}</option>`).join('')}</select></label>
     <label class="full gonly">Zertifikatsnummer (optional)<input id="dCert" value="${esc(cur?.cert || '')}" inputmode="numeric" placeholder="z. B. 12345678"></label>
     <label class="full"><span id="dPriceL">Wert pro Karte (€)</span><input id="dPrice" type="number" min="0" step="0.01" inputmode="decimal" value="${(cur?.price ?? p?.v ?? '') === '' ? '' : (+(cur?.price ?? p.v)).toFixed(2)}"></label>
    </div>
    <p class="note gonly" id="dGNote">Für gegradete Karten gibt es keine freie Preisdatenbank. Schau bei verkauften Angeboten nach und trag den Wert selbst ein – er wird nicht automatisch überschrieben. <a id="dEbay" target="_blank" rel="noopener" href="#">Verkaufte Angebote auf eBay</a></p>
    <div class="act">
     <button class="sun" id="dSave">${cur ? 'Speichern' : 'Zur Sammlung'}</button>
     ${cur ? '<button class="ghost" id="dAddNew">Als weiteres Exemplar hinzufügen</button>' : ''}
     <a class="btn ghost" href="${esc(cm)}" target="_blank" rel="noopener">Auf Cardmarket ansehen</a>
     ${cur ? '<button class="ghost" id="dDel">Entfernen</button>' : ''}
     <button class="ghost" id="dClose">Schließen</button>
    </div></div>`;
  $('dClose').onclick = () => $('dlg').close();
  hydratePhotos(body);
  // Gegradet: Felder ein-/ausblenden, eBay-Suche mit Firma + Note
  const gUpd = () => {
    const on = !!$('dGrader').value;
    body.querySelectorAll('.gonly').forEach(el => el.hidden = !on);
    $('dPriceL').textContent = on ? 'Wert gegradet (€)' : 'Wert pro Karte (€)';
    $('dEbay').href = ebaySold([en?.name || name, card?.localId && card?.set?.cardCount?.official ? card.localId + '/' + card.set.cardCount.official : '', $('dGrader').value.replace(/ \(.*\)/, ''), $('dGrade').value].filter(Boolean).join(' '));
  };
  $('dGrader').onchange = () => { gUpd(); if ($('dGrader').value && !gr) $('dPrice').value = ''; };
  $('dGrade').onchange = gUpd; gUpd();
  if (cur) {
    $('dPh').onclick = () => $('dPhFile').click();
    $('dPhFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { await phSet(cur, f); openCard(lang, cardId, cur); toast('Foto gespeichert.'); } catch (err) { toast('Foto konnte nicht gespeichert werden.'); } };
    if ($('dPhDel')) $('dPhDel').onclick = async () => { await phRemove(cur); openCard(lang, cardId, cur); };
  }
  const saveCard = async asNew => {
    let setInfo = null;
    if (card?.set?.id) { try { setInfo = await getSet(lang, card.set.id); } catch (e) { } }
    const base = {
      kind: 'card', lang, cardId, name, localId: card?.localId || cur?.localId || '', img: bigSrc || cur?.img || '', rarity: card?.rarity || cur?.rarity || '',
      setId: card?.set?.id || cur?.setId || '', setName, setLogo: card?.set?.logo || setInfo?.logo || cur?.setLogo || '',
      rel: (setInfo?.releaseDate || cur?.rel || '').slice(0, 10), official: setInfo?.cardCount?.official || card?.set?.cardCount?.official || cur?.official || 0,
      qty: Math.max(1, parseInt($('dQty').value) || 1), cond: $('dCond').value, price: Math.max(0, parseFloat($('dPrice').value) || 0), cm,
      priceSrc: !$('dGrader').value && p && Math.abs((parseFloat($('dPrice').value) || 0) - p.v) < .005 ? 'cardmarket' : 'manuell', priced: today(),
      grader: $('dGrader').value, grade: $('dGrader').value ? $('dGrade').value : '', cert: $('dGrader').value ? $('dCert').value.trim() : ''
    };
    if (cur && !asNew) Object.assign(cur, base); else items.push({ id: uid(), added: Date.now(), ...base });
    persist(); $('dlg').close(); toast(cur && !asNew ? 'Gespeichert.' : `${name}${base.grader ? ' (' + gradeTxt(base) + ')' : ''} ist in deiner Sammlung.`);
  };
  $('dSave').onclick = () => saveCard(false);
  if ($('dAddNew')) $('dAddNew').onclick = () => saveCard(true);
  if (cur) $('dDel').onclick = () => { if ($('dDel').dataset.sure) { items = items.filter(c => c !== cur); if (cur.photo) phDel(cur.id).catch(() => {}); persist(); $('dlg').close(); toast('Entfernt.'); } else { $('dDel').dataset.sure = 1; $('dDel').textContent = 'Wirklich entfernen?'; } };
}

// ---------- Sealed ----------
const updECM = () => $('eCM').href = cmSearch($('eName').value);
$('eName').addEventListener('input', updECM);
// Set-Vorschläge: alle Sets der gewählten Sprache aus der Datenbank
let sealSets = [];
async function fillSetList() {
  sealSets = await getSets($('eLang').value).catch(() => []);
  $('eSetList').innerHTML = sealSets.map(s => `<option value="${esc(s.name)}">`).join('');
}
$('eLang').addEventListener('change', fillSetList);
$('ePhBtn').onclick = () => $('ePhoto').click();
$('ePhoto').onchange = () => $('ePhName').textContent = $('ePhoto').files[0] ? '✓ ' + $('ePhoto').files[0].name : '';
$('sealForm').onsubmit = async e => {
  e.preventDefault();
  const name = $('eName').value.trim(); if (!name) return;
  const setName = $('eSet').value.trim(), lang = $('eLang').value;
  const ref = items.find(c => c.setName && c.setName.toLowerCase() === setName.toLowerCase() && c.lang === lang);
  const ds = sealSets.find(s => s.name.toLowerCase() === setName.toLowerCase());
  let full = null; if (ds && !ref) full = await getSet(lang, ds.id).catch(() => null);
  const it = { id: uid(), kind: 'sealed', name, ptype: $('eType').value, setName, setId: ref?.setId || ds?.id || '', setLogo: ref?.setLogo || ds?.logo || '', rel: ref?.rel || (full?.releaseDate || '').slice(0, 10), official: ref?.official || ds?.cardCount?.official || 0, lang, cond: $('eCond').value, qty: Math.max(1, parseInt($('eQty').value) || 1), price: Math.max(0, parseFloat($('ePrice').value) || 0), cm: cmSearch(name), added: Date.now(), priced: today() };
  items.push(it);
  const pf = $('ePhoto').files[0]; if (pf) await phSet(it, pf).catch(() => toast('Foto konnte nicht gespeichert werden.'));
  persist(); e.target.reset(); $('ePhName').textContent = ''; $('eLang').value = lang; updECM(); toast(`${name} ist in deiner Sammlung.`);
};
function openSealed(it) {
  $('dlgBody').innerHTML = `<div><div class="art dart">${sealArt(it)}${it.photo ? `<img data-photo="${esc(it.id)}" alt="${esc(it.name)}">` : ''}</div>
   <div class="act phact"><button class="ghost" id="dPh" type="button">${it.photo ? 'Foto ändern' : 'Eigenes Foto'}</button>${it.photo ? '<button class="ghost" id="dPhDel" type="button">Foto entfernen</button>' : ''}<input type="file" id="dPhFile" accept="image/*" hidden></div></div><div><h2>${esc(it.name)}</h2><p class="note">${[it.ptype, it.setName, LANGS[it.lang], it.cond].filter(Boolean).map(esc).join(' · ')}</p>
   <div class="form"><label>Anzahl<input id="dQty" type="number" min="1" value="${+it.qty || 1}"></label><label>Wert pro Stück (€)<input id="dPrice" type="number" min="0" step="0.01" value="${(+it.price).toFixed(2)}"></label></div>
   <div class="act"><button class="sun" id="dSave">Speichern</button><a class="btn ghost" href="${esc(it.cm || cmSearch(it.name))}" target="_blank" rel="noopener">Auf Cardmarket ansehen</a><button class="ghost" id="dDel">Entfernen</button><button class="ghost" id="dClose">Schließen</button></div></div>`;
  $('dlg').showModal(); hydratePhotos($('dlgBody'));
  $('dPh').onclick = () => $('dPhFile').click();
  $('dPhFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { await phSet(it, f); openSealed(it); toast('Foto gespeichert.'); } catch (err) { toast('Foto konnte nicht gespeichert werden.'); } };
  if ($('dPhDel')) $('dPhDel').onclick = async () => { await phRemove(it); openSealed(it); };
  $('dClose').onclick = () => $('dlg').close();
  $('dSave').onclick = () => { it.qty = Math.max(1, parseInt($('dQty').value) || 1); const np = Math.max(0, parseFloat($('dPrice').value) || 0); if (np !== it.price) it.priced = today(); it.price = np; persist(); $('dlg').close(); };
  $('dDel').onclick = () => { if ($('dDel').dataset.sure) { items = items.filter(c => c !== it); if (it.photo) phDel(it.id).catch(() => {}); persist(); $('dlg').close(); } else { $('dDel').dataset.sure = 1; $('dDel').textContent = 'Wirklich entfernen?'; } };
}

// ---------- Preise aktualisieren ----------
// Alle Kartenpreise frisch von Cardmarket (über TCGdex). Von Hand eingetragene Preise bleiben.
let refreshing = null;
function refreshPrices(onStep) {
  if (refreshing) return refreshing;
  return (refreshing = (async () => {
    const list = items.filter(c => kindOf(c) === 'card' && c.cardId && c.priceSrc !== 'manuell' && !isGraded(c));
    // gleiche Karte nur einmal laden
    const keys = [...new Set(list.map(c => c.lang + '|' + c.cardId))], prices = {};
    let done = 0, ok = 0;
    const run = async () => { while (keys.length) { const k = keys.shift(), [l, id] = k.split('|'); try { prices[k] = cmPrice(await getCard(l, id, true)); ok++; } catch (e) { } onStep?.(++done, done + keys.length); } };
    await Promise.all(Array.from({ length: 6 }, run));
    let changed = 0;
    for (const c of list) { const p = prices[c.lang + '|' + c.cardId]; if (p && Math.abs(p.v - c.price) >= .005) { c.price = p.v; changed++; } if (p) c.priced = today(); }
    persist();
    // Rückblick schätzen: Wert der jetzigen Sammlung vor 30 / 7 / 1 Tag(en) aus den Cardmarket-Durchschnitten
    // (nur für Tage ohne echten Eintrag; echte Tageswerte haben immer Vorrang)
    if (ok) {
      const est = key => items.reduce((s, c) => { const p = prices[c.lang + '|' + c.cardId]; const v = p && list.includes(c) ? (p[key] ?? p.v) : (+c.price || 0); return s + v * (+c.qty || 1); }, 0);
      const firstReal = hist.filter(x => !x.e).map(x => x.d).sort()[0] || today();
      for (const [days, key] of [[30, 'a30'], [7, 'a7'], [1, 'a1']]) {
        const d = dStr(dOf(today()).getTime() - days * dayMs); if (d >= firstReal) continue;
        const i = hist.findIndex(x => x.d === d), v = Math.round(est(key) * 100) / 100;
        if (i < 0) hist.push({ d, v, e: 1 }); else if (hist[i].e) hist[i].v = v;
      }
      hist.sort((a, b) => a.d.localeCompare(b.d)); save(K.hist, hist); drawChart();
    }
    return { changed, total: done, ok };
  })().finally(() => { refreshing = null; }));
}
$('refreshAll').onclick = async () => {
  const m = $('refreshMsg'); m.hidden = false;
  if (!items.some(c => kindOf(c) === 'card' && c.cardId && c.priceSrc !== 'manuell' && !isGraded(c))) { m.textContent = 'Keine Karten mit Cardmarket-Preis zum Aktualisieren. (Von Hand eingetragene Preise bleiben unverändert.)'; return; }
  $('refreshAll').disabled = true;
  const r = await refreshPrices((d, t) => m.textContent = `Aktualisiere … ${d} / ${t}`);
  if (r.ok) { settings.priceDay = today(); settings.priceAt = Date.now(); save(K.set, settings); }
  $('refreshAll').disabled = false;
  m.textContent = r.ok ? `Fertig: ${r.changed} Preise geändert. Von Hand eingetragene Preise wurden nicht überschrieben.` : 'Keine Verbindung – bitte später nochmal versuchen.';
  showPriceDay();
};
// Einmal am Tag beim ersten Öffnen automatisch
function showPriceDay() {
  const el = $('priceDay'); if (!el) return;
  el.textContent = settings.priceAt ? `Preise zuletzt aktualisiert: ${new Date(settings.priceAt).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} Uhr` : '';
}
async function dailyPrices() {
  if (settings.priceDay === today() || refreshing || !navigator.onLine) return;
  if (!items.some(c => kindOf(c) === 'card' && c.cardId && c.priceSrc !== 'manuell' && !isGraded(c))) return;
  const bar = $('upd'); bar.hidden = false;
  const r = await refreshPrices((d, t) => { $('updTxt').textContent = `Preise werden aktualisiert … ${d} / ${t}`; $('updBar').style.width = Math.round(d / t * 100) + '%'; });
  bar.hidden = true; $('updBar').style.width = '0';
  if (r.ok) { settings.priceDay = today(); settings.priceAt = Date.now(); save(K.set, settings); toast(r.changed ? `Preise aktualisiert – ${r.changed} geändert.` : 'Preise aktualisiert.'); }
  showPriceDay();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) dailyPrices(); });

// ---------- Sicherung ----------
const toDataUrl = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
$('exp').onclick = async () => {
  // eigene Fotos kommen mit in die Sicherung
  const photos = {};
  for (const it of items.filter(x => x.photo)) { const b = await phGet(it.id).catch(() => null); if (b) photos[it.id] = await toDataUrl(b); }
  const blob = new Blob([JSON.stringify({ app: 'kartenbinder', v: 3, items, hist, photos }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `kartenbinder-${today()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$('impBtn').onclick = () => $('imp').click();
$('imp').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  const m = $('bMsg'); m.hidden = false;
  try {
    const d = JSON.parse(await f.text());
    if (!Array.isArray(d.items)) throw 0;
    items = d.items.filter(x => x && typeof x === 'object' && x.name); hist = Array.isArray(d.hist) ? d.hist : hist;
    for (const [id, u] of Object.entries(d.photos && typeof d.photos === 'object' ? d.photos : {})) { if (typeof u === 'string' && u.startsWith('data:image/')) await phPut(id, await (await fetch(u)).blob()).catch(() => {}); delete PH.urls[id]; }
    persist(); m.textContent = `Sicherung geladen: ${items.length} Einträge.`;
  } catch (err) { m.textContent = 'Diese Datei ist keine gültige Kartenbinder-Sicherung.'; }
  e.target.value = '';
};

// Seite hinter offenem Fenster festhalten (iPhone scrollt sonst die Seite mit)
let lockY = 0;
function lockPage(on) {
  const b = document.body;
  if (on && !b.classList.contains('locked')) { lockY = scrollY; b.style.top = -lockY + 'px'; b.classList.add('locked'); }
  else if (!on && b.classList.contains('locked')) { b.classList.remove('locked'); b.style.top = ''; scrollTo(0, lockY); }
}
new MutationObserver(() => lockPage($('dlg').open)).observe($('dlg'), { attributes: true, attributeFilter: ['open'] });
$('dlg').addEventListener('close', () => lockPage(false));

// ---------- Start ----------
render();
new MutationObserver(() => { hydrate(document.body); hydratePhotos(document.body); }).observe(document.querySelector('main'), { childList: true, subtree: true });
hydrate(document.body);
loadLogos();
const start = location.hash.slice(1);
if (document.getElementById('p-' + start) || start === 'sealed') tab(start);
showPriceDay();
setTimeout(dailyPrices, 600);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
}
