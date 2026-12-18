// Erzeugt data/hashes.bin + data/hashes.json (Bild-Fingerabdrücke aller Karten) neu, z. B. nach einem neuen Set.
// Aufruf: npm i sharp && node tools/build-hashes.js   (lädt ~25.000 kleine Kartenbilder von TCGdex)
// Japanische Karten haben eigene IDs (z. B. M6-079) und werden mit Präfix „ja:“ gespeichert.
const fs = require('fs'), path = require('path'), sharp = require('sharp'), CH = require('../cardhash.js');
const OUT = path.join(__dirname, '..', 'data'), TMP = process.env.IMGS || path.join(__dirname, '.imgs');
(async () => {
  fs.mkdirSync(TMP, { recursive: true });
  const pocket = new Set((await (await fetch('https://api.tcgdex.net/v2/en/series/tcgp')).json()).sets.map(s => s.id));
  const m = new Map(); // id → alle Bild-URLs (Sprachen in Reihenfolge), falls eine fehlt
  for (const l of ['de', 'en', 'fr', 'it', 'es', 'pt', 'ja']) {
    for (const c of await (await fetch(`https://api.tcgdex.net/v2/${l}/cards`)).json()) {
      if (pocket.has(c.id.slice(0, c.id.lastIndexOf('-'))) || !c.image) continue;
      const id = l === 'ja' ? 'ja:' + c.id : c.id;
      if (!m.has(id)) m.set(id, []); m.get(id).push(c.image);
    }
  }
  const list = [...m]; let i = 0;
  const file = id => path.join(TMP, id.replace(':', '_') + '.webp');
  await Promise.all(Array.from({ length: 32 }, async () => {
    while (i < list.length) {
      const [id, urls] = list[i++], f = file(id);
      if (fs.existsSync(f)) continue;
      for (const u of urls) {
        let r = null;
        for (let t = 0; t < 3 && !r; t++) r = await fetch(u + '/low.webp').catch(() => null);
        if (r?.ok) { fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); break; }
      }
    }
  }));
  // 1) Merkmale aller Karten, 2) Durchschnitt, 3) Bits relativ zum Durchschnitt
  const ids = [], F = [];
  for (const [id] of list) {
    const f = file(id); if (!fs.existsSync(f)) continue;
    try { const { data } = await sharp(f).resize(CH.W, CH.H, { fit: 'fill', kernel: 'lanczos3' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); F.push(CH.features(data)); ids.push(id); } catch (e) { }
  }
  const mean = new Array(128).fill(0); for (const f of F) for (let k = 0; k < 128; k++) mean[k] += f[k] / F.length;
  CH.setMean(mean);
  const buf = new Uint32Array(ids.length * 4);
  F.forEach((f, i) => buf.set([...CH.bits(f.slice(0, 64), 0), ...CH.bits(f.slice(64), 64)], i * 4));
  fs.writeFileSync(path.join(OUT, 'hashes.bin'), Buffer.from(buf.buffer));
  fs.writeFileSync(path.join(OUT, 'hashes.json'), JSON.stringify(ids));
  fs.writeFileSync(path.join(OUT, 'hashmean.json'), JSON.stringify(mean.map(x => +x.toFixed(6))));
  console.log('Karten:', ids.length, 'von', list.length);
})();
