// Bild-Fingerabdruck einer Karte (pHash). Läuft im Browser und in Node (zum Erzeugen der Datenbank).
// Eingabe: RGBA-Pixel einer auf W×H normierten Karte. Ausgabe: 4 × 32 Bit (ganze Karte + Bildfeld).
(function (root) {
  const W = 64, H = 89, N = 32;
  const COS = []; for (let u = 0; u < 9; u++) { COS[u] = new Float64Array(N); for (let x = 0; x < N; x++) COS[u][x] = Math.cos((2 * x + 1) * u * Math.PI / (2 * N)); }
  const PAIRS = [[8, 0]]; for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) if (u || v) PAIRS.push([u, v]);
  function gray(px) { const g = new Float64Array(W * H); for (let i = 0; i < W * H; i++) g[i] = .299 * px[i * 4] + .587 * px[i * 4 + 1] + .114 * px[i * 4 + 2]; return g; }
  // Ausschnitt (relativ) bilinear auf 32×32
  function sample(g, x0, y0, x1, y1) {
    const o = new Float64Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x0 + (x + .5) / N * (x1 - x0)) * W - .5, fy = (y0 + (y + .5) / N * (y1 - y0)) * H - .5;
      const ix = Math.max(0, Math.min(W - 2, Math.floor(fx))), iy = Math.max(0, Math.min(H - 2, Math.floor(fy)));
      const dx = Math.min(1, Math.max(0, fx - ix)), dy = Math.min(1, Math.max(0, fy - iy));
      const a = g[iy * W + ix], b = g[iy * W + ix + 1], c = g[(iy + 1) * W + ix], d = g[(iy + 1) * W + ix + 1];
      o[y * N + x] = a * (1 - dx) * (1 - dy) + b * dx * (1 - dy) + c * (1 - dx) * dy + d * dx * dy;
    }
    return o;
  }
  // DCT-Koeffizienten (63 + 1), auf Länge 1 normiert → unabhängig von Helligkeit/Kontrast
  function coefs(p) {
    const co = [];
    for (const [u, v] of PAIRS) { let s = 0; for (let y = 0; y < N; y++) { let r = 0; for (let x = 0; x < N; x++) r += p[y * N + x] * COS[u][x]; s += r * COS[v][y]; } co.push(s); }
    let n = 0; for (const c of co) n += c * c; n = Math.sqrt(n) || 1;
    return co.map(c => c / n);
  }
  // MEAN: Durchschnitt aller Karten. Abziehen entfernt, was alle Karten gemeinsam haben (Rahmen, Textfeld) → Unterschiede zählen mehr
  let MEAN = null;
  function bits(co, off) {
    const h = [0, 0];
    if (MEAN) co.forEach((c, i) => { if (c > MEAN[off + i]) h[i >> 5] |= 1 << (i & 31); });
    else { const m = [...co].sort((a, b) => a - b)[32]; co.forEach((c, i) => { if (c > m) h[i >> 5] |= 1 << (i & 31); }); }
    return h.map(x => x >>> 0);
  }
  const ART = [.08, .1, .92, .52];
  function features(px) { const g = gray(px); return [...coefs(sample(g, 0, 0, 1, 1)), ...coefs(sample(g, ...ART))]; }
  function hash(px) { const f = features(px); return [...bits(f.slice(0, 64), 0), ...bits(f.slice(64), 64)]; }
  function setMean(m) { MEAN = m; }
  function pop(x) { x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; }
  // Ausschnitt (Pixel) aus einem RGBA-Bild auf W×H mitteln (Box-Filter)
  function crop(px, iw, ih, x, y, cw, ch) {
    const o = new Uint8ClampedArray(W * H * 4), sx = cw / W, sy = ch / H;
    for (let j = 0; j < H; j++) {
      const y0 = Math.max(0, Math.floor(y + j * sy)), y1 = Math.min(ih, Math.max(y0 + 1, Math.floor(y + (j + 1) * sy)));
      for (let i = 0; i < W; i++) {
        const x0 = Math.max(0, Math.floor(x + i * sx)), x1 = Math.min(iw, Math.max(x0 + 1, Math.floor(x + (i + 1) * sx)));
        let r = 0, g = 0, b = 0, n = 0;
        for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const k = (yy * iw + xx) * 4; r += px[k]; g += px[k + 1]; b += px[k + 2]; n++; }
        const k = (j * W + i) * 4; n = n || 1; o[k] = r / n; o[k + 1] = g / n; o[k + 2] = b / n; o[k + 3] = 255;
      }
    }
    return o;
  }
  // bester Abstand je Karte für einen Fingerabdruck; db = Uint32Array (4 Wörter je Karte)
  function dist(db, h, best) {
    const n = db.length >> 2;
    for (let i = 0; i < n; i++) {
      const d = pop((db[i * 4] ^ h[0]) >>> 0) + pop((db[i * 4 + 1] ^ h[1]) >>> 0) + pop((db[i * 4 + 2] ^ h[2]) >>> 0) + pop((db[i * 4 + 3] ^ h[3]) >>> 0);
      if (d < best[i]) best[i] = d;
    }
  }
  function minDist(db, h) {
    let m = 999; const n = db.length >> 2;
    for (let i = 0; i < n; i++) {
      const d = pop((db[i * 4] ^ h[0]) >>> 0) + pop((db[i * 4 + 1] ^ h[1]) >>> 0) + pop((db[i * 4 + 2] ^ h[2]) >>> 0) + pop((db[i * 4 + 3] ^ h[3]) >>> 0);
      if (d < m) m = d;
    }
    return m;
  }
  // Kartenumriss finden: Rechtecke im Kartenformat, deren Ränder auf starken Kanten liegen (Summen-Tabellen → schnell)
  function locate(px, iw, ih, hint, K = 8) {
    const sc = Math.min(1, 200 / Math.max(iw, ih)), w = Math.max(8, Math.round(iw * sc)), h = Math.max(8, Math.round(ih * sc));
    const g = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const X = Math.min(iw - 1, Math.floor((x + .5) / sc)), Y = Math.min(ih - 1, Math.floor((y + .5) / sc)), k = (Y * iw + X) * 4;
      g[y * w + x] = .299 * px[k] + .587 * px[k + 1] + .114 * px[k + 2];
    }
    // Kantenkarten (horizontal / vertikal), etwas verbreitert gegen leichte Schräglage, als Zeilen- bzw. Spalten-Präfixsummen
    const eh = new Float32Array(w * h), ev = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      eh[i] = Math.abs(g[i + w] - g[i - w]); ev[i] = Math.abs(g[i + 1] - g[i - 1]);
    }
    const bh = new Float32Array(w * h), bv = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      bh[i] = Math.max(eh[i - w], eh[i], eh[i + w]); bv[i] = Math.max(ev[i - 1], ev[i], ev[i + 1]);
    }
    const rh = new Float32Array((w + 1) * h), cv = new Float32Array(w * (h + 1));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rh[y * (w + 1) + x + 1] = rh[y * (w + 1) + x] + bh[y * w + x];
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) cv[x * (h + 1) + y + 1] = cv[x * (h + 1) + y] + bv[y * w + x];
    const row = (y, x0, x1) => rh[y * (w + 1) + x1] - rh[y * (w + 1) + x0];
    const col = (x, y0, y1) => cv[x * (h + 1) + y1] - cv[x * (h + 1) + y0];
    const [hx, hy, hw, hh] = hint ? [hint[0] * w, hint[1] * h, hint[2] * w, hint[3] * h] : [0, 0, w, h];
    const out = [];
    for (let ch = Math.round(Math.min(hh, hw * 88 / 63)); ch >= Math.max(24, h * (hint ? .5 : .25)); ch -= 2) {
      for (const asp of [63 / 88, .69, .74]) {
        const cw = Math.round(ch * asp);
        for (let y = Math.max(1, Math.round(hy)); y + ch < Math.min(h - 1, hy + hh + 1); y += 2) for (let x = Math.max(1, Math.round(hx)); x + cw < Math.min(w - 1, hx + hw + 1); x += 2) {
          // Rand: Mittelwert der Kantenstärke; Innenrand-Abzug verhindert, dass beliebige Linien gewinnen
          const sTop = row(y, x, x + cw), sBot = row(y + ch, x, x + cw), sL = col(x, y, y + ch), sR = col(x + cw, y, y + ch);
          const m = Math.min(sTop / cw, sBot / cw, sL / ch, sR / ch), avg = (sTop + sBot + sL + sR) / (2 * (cw + ch));
          out.push([(.6 * m + .4 * avg) * Math.sqrt(ch / h), x, y, cw, ch]);
        }
      }
    }
    out.sort((a, b) => b[0] - a[0]);
    const pick = [];
    for (const o of out) {
      if (pick.some(p => Math.abs(p[1] - o[1]) < o[3] * .15 && Math.abs(p[2] - o[2]) < o[4] * .15 && Math.abs(p[4] - o[4]) < o[4] * .15)) continue;
      pick.push(o); if (pick.length >= K) break;
    }
    return pick.map(p => [p[1] / sc, p[2] / sc, p[3] / sc, p[4] / sc]);
  }
  // Graustufen-Gradienten eines (verkleinerten) Bildes
  function grads(px, iw, ih, max = 320) {
    const sc = Math.min(1, max / Math.max(iw, ih)), w = Math.max(8, Math.round(iw * sc)), h = Math.max(8, Math.round(ih * sc));
    const g = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // kleiner Box-Filter beim Verkleinern
      let s = 0, n = 0;
      const X0 = Math.floor(x / sc), X1 = Math.max(X0 + 1, Math.floor((x + 1) / sc)), Y0 = Math.floor(y / sc), Y1 = Math.max(Y0 + 1, Math.floor((y + 1) / sc));
      for (let Y = Y0; Y < Math.min(ih, Y1); Y += 2) for (let X = X0; X < Math.min(iw, X1); X += 2) { const k = (Y * iw + X) * 4; s += .299 * px[k] + .587 * px[k + 1] + .114 * px[k + 2]; n++; }
      g[y * w + x] = n ? s / n : 0;
    }
    const gx = new Float32Array(w * h), gy = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      gx[i] = (g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1]) / 4;
      gy[i] = (g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1]) / 4;
    }
    return { gx, gy, w, h, sc };
  }
  // Eine Kante genauer finden: Linie mit Neigung ±14°, nahe der groben Kante; gibt [a, b] mit y = a + b·x (bzw. x = a + b·y)
  function fitEdge(G, horiz, pos, from, to, range) {
    const { gx, gy, w, h } = G, M = horiz ? gy : gx, mid = (from + to) / 2, L = to - from;
    let best = -1, bp = null;
    for (let t = -14; t <= 14; t += 1) {
      const b = Math.tan(t * Math.PI / 180);
      for (let o = pos - range; o <= pos + range; o += .5) {
        let s = 0, n = 0;
        for (let k = .1; k <= .9; k += .025) {
          const u = from + k * L, v = o + (u - mid) * b;
          const x = horiz ? u : v, y = horiz ? v : u;
          const xi = Math.round(x), yi = Math.round(y);
          if (xi < 1 || yi < 1 || xi >= w - 1 || yi >= h - 1) continue;
          s += Math.abs(M[yi * w + xi]); n++;
        }
        if (n < 20) continue;
        const sc = s / n;
        if (sc > best) { best = sc; bp = [o - mid * b, b]; }
      }
    }
    return bp;
  }
  // Rechteck → genaue vier Ecken (auch bei schräg gehaltener Karte)
  function corners(G, box) {
    const k = G.sc, [x, y, cw, ch] = box.map(v => v * k), r = .12;
    const top = fitEdge(G, true, y, x, x + cw, ch * r), bot = fitEdge(G, true, y + ch, x, x + cw, ch * r);
    const lef = fitEdge(G, false, x, y, y + ch, cw * r), rig = fitEdge(G, false, x + cw, y, y + ch, cw * r);
    if (!top || !bot || !lef || !rig) return null;
    // Schnittpunkt: y = a1 + b1·x und x = a2 + b2·y
    const cross = (hl, vl) => { const yy = (hl[0] + hl[1] * vl[0]) / (1 - hl[1] * vl[1]); return [(vl[0] + vl[1] * yy) / k, yy / k]; };
    return [cross(top, lef), cross(top, rig), cross(bot, rig), cross(bot, lef)];
  }
  // Perspektive: Ecken (oben-links, oben-rechts, unten-rechts, unten-links) → W×H
  function homography(q) {
    const src = [[0, 0], [W, 0], [W, H], [0, H]], A = [], B = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = q[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
    }
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
      if (Math.abs(A[c][c]) < 1e-12) return null;
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; B[r] -= f * B[c]; }
    }
    return B.map((b, i) => b / A[i][i]);
  }
  function warp(px, iw, ih, q) {
    const m = homography(q); if (!m) return null;
    const o = new Uint8ClampedArray(W * H * 4);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let r = 0, g = 0, b = 0;
      for (const [dx, dy] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) {
        const x = i + dx, y = j + dy, d = m[6] * x + m[7] * y + 1;
        const u = Math.min(iw - 1, Math.max(0, Math.round((m[0] * x + m[1] * y + m[2]) / d))), v = Math.min(ih - 1, Math.max(0, Math.round((m[3] * x + m[4] * y + m[5]) / d)));
        const k = (v * iw + u) * 4; r += px[k]; g += px[k + 1]; b += px[k + 2];
      }
      const k = (j * W + i) * 4; o[k] = r / 4; o[k + 1] = g / 4; o[k + 2] = b / 4; o[k + 3] = 255;
    }
    return o;
  }
  // Karte im Foto erkennen: Umriss-Kandidaten → Ecken begradigen → Fingerabdruck. Gibt Abstände je Karte zurück.
  function search(db, px, iw, ih, hint) {
    const cands = locate(px, iw, ih, hint, 5);
    if (hint) { const A = 63 / 88, hh = hint[3] * ih, hw = hint[2] * iw, ch = Math.min(hh, hw / A); cands.unshift([hint[0] * iw + (hw - ch * A) / 2, hint[1] * ih + (hh - ch) / 2, ch * A, ch]); }
    const G = grads(px, iw, ih);
    const best = new Float64Array(db.length >> 2).fill(999);
    let box = null, quad = null, bd = 999;
    const tryPx = (p, b, q) => { if (!p) return; const hq = hash(p), m = minDist(db, hq); if (m < bd) { bd = m; box = b; quad = q; } dist(db, hq, best); };
    for (const b of cands) {
      const q = corners(G, b);
      if (q) {
        // Ecken leicht variieren (nach innen/außen), dann entzerren
        const cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2;
        for (const s of [1, .97, 1.03]) tryPx(warp(px, iw, ih, q.map(([x, y]) => [cx + (x - cx) * s, cy + (y - cy) * s])), b, q);
      }
      const [x, y, cw, ch] = b;
      for (const ds of [0, .03, -.03]) for (const dx of [-.02, 0, .02]) for (const dy of [-.02, 0, .02]) {
        const w2 = cw * (1 - ds), h2 = ch * (1 - ds);
        tryPx(crop(px, iw, ih, x + (cw - w2) / 2 + dx * cw, y + (ch - h2) / 2 + dy * ch, w2, h2), b, null);
      }
    }
    return { best, box, quad, d: bd };
  }
  const api = { W, H, hash, features, setMean, bits, pop, crop, dist, locate, search, corners, grads, warp };
  if (typeof module !== 'undefined') module.exports = api; else root.CardHash = api;
})(this);
