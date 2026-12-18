// Erzeugt data/hashes.bin + data/hashes.json (Bild-Fingerabdrücke aller Karten) neu, z. B. nach einem neuen Set.
// Aufruf: npm i sharp && node tools/build-hashes.js   (lädt ~20.000 kleine Kartenbilder von TCGdex)
const fs = require('fs'), path = require('path'), sharp = require('sharp'), CH = require('../cardhash.js');
const OUT = path.join(__dirname, '..', 'data'), TMP = path.join(__dirname, '.imgs');
(async () => {
  fs.mkdirSync(TMP, { recursive: true });
  const pocket = new Set((await (await fetch('https://api.tcgdex.net/v2/en/series/tcgp')).json()).sets.map(s => s.id));
  const m = new Map();
  for (const l of ['de', 'en', 'fr', 'it', 'es', 'pt']) {
    for (const c of await (await fetch(`https://api.tcgdex.net/v2/${l}/cards`)).json()) {
      if (pocket.has(c.id.slice(0, c.id.lastIndexOf('-')))) continue;
      if (c.image && !m.get(c.id)) m.set(c.id, c.image);
    }
  }
  const list = [...m]; let i = 0;
  await Promise.all(Array.from({ length: 32 }, async () => {
    while (i < list.length) {
      const [id, u] = list[i++], f = path.join(TMP, id + '.webp');
      if (fs.existsSync(f)) continue;
      for (let t = 0; t < 3; t++) { try { const r = await fetch(u + '/low.webp'); if (!r.ok) break; fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); break; } catch (e) { } }
    }
  }));
  const ids = [], buf = new Uint32Array(list.length * 4);
  for (const [id] of list) {
    const f = path.join(TMP, id + '.webp'); if (!fs.existsSync(f)) continue;
    try { const { data } = await sharp(f).resize(CH.W, CH.H, { fit: 'fill', kernel: 'lanczos3' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); buf.set(CH.hash(data), ids.length * 4); ids.push(id); } catch (e) { }
  }
  fs.writeFileSync(path.join(OUT, 'hashes.bin'), Buffer.from(buf.buffer, 0, ids.length * 16));
  fs.writeFileSync(path.join(OUT, 'hashes.json'), JSON.stringify(ids));
  console.log('Karten:', ids.length);
})();
