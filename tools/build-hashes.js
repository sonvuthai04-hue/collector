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
  const ids = [], buf = new Uint32Array(list.length * 4);
  for (const [id] of list) {
    const f = file(id); if (!fs.existsSync(f)) continue;
    try { const { data } = await sharp(f).resize(CH.W, CH.H, { fit: 'fill', kernel: 'lanczos3' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); buf.set(CH.hash(data), ids.length * 4); ids.push(id); } catch (e) { }
  }
  fs.writeFileSync(path.join(OUT, 'hashes.bin'), Buffer.from(buf.buffer, 0, ids.length * 16));
  fs.writeFileSync(path.join(OUT, 'hashes.json'), JSON.stringify(ids));
  console.log('Karten:', ids.length, 'von', list.length);
})();
