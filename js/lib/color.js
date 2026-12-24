// 色の計算（配色パレットなどで共通）

function srgbToLin(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
export function rgbToLab(r, g, b) {
  const R = srgbToLin(r), G = srgbToLin(g), B = srgbToLin(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = (R * 0.2126 + G * 0.7152 + B * 0.0722);
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function hex([r, g, b]) {
  return '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  let hh = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hh *= 60;
  }
  return [hh, s, l];
}

export function colorName(rgb) {
  const [hh, s, l] = rgbToHsl(rgb);
  if (s < 0.12 || l > 0.94 || l < 0.07) return l > 0.85 ? '白' : l < 0.18 ? '黒' : 'グレー';
  let n;
  if (hh < 15 || hh >= 340) n = '赤';
  else if (hh < 42) n = l < 0.42 ? '茶' : 'オレンジ';
  else if (hh < 66) n = l < 0.38 ? 'オリーブ' : '黄';
  else if (hh < 95) n = '黄緑';
  else if (hh < 165) n = '緑';
  else if (hh < 200) n = '水色';
  else if (hh < 255) n = '青';
  else if (hh < 290) n = '紫';
  else n = 'ピンク';
  if (n === '茶' || n === 'オリーブ') return n;
  if (l < 0.3) return `暗い${n}`;
  if (l > 0.78) return `淡い${n}`;
  if (s < 0.3) return `くすんだ${n}`;
  return n;
}

// 画像から画素を取り出す（最大 maxSide に縮めて）
export function samplePixels(source, maxSide = 160) {
  const w0 = source.naturalWidth || source.width, h0 = source.naturalHeight || source.height;
  const r = Math.min(1, maxSide / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * r)); c.height = Math.max(1, Math.round(h0 * r));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const px = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) px.push([d[i], d[i + 1], d[i + 2]]);
  return px;
}

// 決まった並びの乱数（同じ写真なら毎回同じ結果に）
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

/** Lab空間での k-means。戻り値: [{rgb:[r,g,b], share}] を多い順に */
export function kmeans(pixels, k = 5, iters = 14) {
  if (!pixels.length) return [];
  const rand = rng(12345);
  let pts = pixels;
  if (pts.length > 15000) { const step = pts.length / 15000; pts = Array.from({ length: 15000 }, (_, i) => pixels[Math.floor(i * step)]); }
  const labs = pts.map(p => rgbToLab(p[0], p[1], p[2]));
  const n = labs.length;
  k = Math.min(k, n);
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  // k-means++ で最初の中心を選ぶ
  const centers = [labs[Math.floor(rand() * n)].slice()];
  const dist = new Float64Array(n).fill(Infinity);
  while (centers.length < k) {
    let sum = 0;
    const c = centers[centers.length - 1];
    for (let i = 0; i < n; i++) { const v = d2(labs[i], c); if (v < dist[i]) dist[i] = v; sum += dist[i]; }
    if (sum === 0) break;
    let t = rand() * sum, j = 0;
    for (; j < n - 1; j++) { t -= dist[j]; if (t <= 0) break; }
    centers.push(labs[j].slice());
  }
  const assign = new Int32Array(n);
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < n; i++) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < centers.length; c++) { const v = d2(labs[i], centers[c]); if (v < bd) { bd = v; best = c; } }
      assign[i] = best;
    }
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) { const s = sums[assign[i]]; s[0] += labs[i][0]; s[1] += labs[i][1]; s[2] += labs[i][2]; s[3]++; }
    sums.forEach((s, c) => { if (s[3]) centers[c] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  // 色は元の画素の平均（RGB）で出す
  const acc = centers.map(() => [0, 0, 0, 0]);
  for (let i = 0; i < n; i++) { const a = acc[assign[i]], p = pts[i]; a[0] += p[0]; a[1] += p[1]; a[2] += p[2]; a[3]++; }
  return acc.filter(a => a[3]).map(a => ({ rgb: [a[0] / a[3], a[1] / a[3], a[2] / a[3]], share: a[3] / n }))
    .sort((a, b) => b.share - a.share);
}

/** 主な色を、見てわかるくらい違う色で k 個（暗い写真で黒ばかり並ばないように） */
export function paletteColors(pixels, k = 5, minDist = 14) {
  const many = kmeans(pixels, k * 3);
  if (many.length <= k) return many;
  const lab = c => rgbToLab(c.rgb[0], c.rgb[1], c.rgb[2]);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const picked = [];
  for (const c of many) {
    const L = lab(c);
    const near = picked.find(p => dist(p.lab, L) < minDist);
    if (near) { mergeInto(near, c); continue; }
    if (picked.length < k) picked.push({ ...c, rgb: c.rgb.slice(), lab: L });
    else { // 残りはいちばん近い色に足す
      let best = picked[0], bd = Infinity;
      for (const p of picked) { const d = dist(p.lab, L); if (d < bd) { bd = d; best = p; } }
      mergeInto(best, c);
    }
  }
  if (picked.length < k) {
    // 似た色ばかりの写真（暗い写真など）：残りの画素から、違う色を探して足す
    const rest = pixels.filter(px => { const L = rgbToLab(px[0], px[1], px[2]); return picked.every(p => dist(p.lab, L) >= minDist); });
    if (rest.length >= 20) {
      const more = paletteColors(rest, k - picked.length, minDist);
      const r = rest.length / pixels.length;
      for (const c of more) picked.push({ ...c, share: c.share * r, lab: lab(c) });
    }
  }
  if (picked.length < k) return kmeans(pixels, k); // ほぼ1色の写真：近い色どうしでも5つ出す
  return picked.map(({ lab, ...c }) => c).sort((a, b) => b.share - a.share);
  function mergeInto(p, c) {
    const t = p.share + c.share;
    p.rgb = p.rgb.map((v, i) => (v * p.share + c.rgb[i] * c.share) / t); p.share = t;
  }
}

// 何枚かの写真の傾向（明るさ・鮮やかさ・暖色/寒色・色相の分布）
export function tendency(pixels) {
  let L = 0, C = 0, warm = 0, cool = 0, colorful = 0;
  const hues = new Float64Array(12);
  for (const p of pixels) {
    const [l, a, b] = rgbToLab(p[0], p[1], p[2]);
    const c = Math.hypot(a, b);
    L += l; C += c;
    if (c > 12) {
      colorful++;
      const [hh] = rgbToHsl(p);
      hues[Math.floor(hh / 30) % 12] += c;
      if (hh < 70 || hh >= 300) warm++; else if (hh >= 160 && hh < 290) cool++;
    }
  }
  const n = pixels.length || 1;
  return { lightness: L / n, chroma: C / n, warm: warm / n, cool: cool / n, colorful: colorful / n, hues: [...hues] };
}

export function tendencyWords(t) {
  const w = [];
  w.push(t.lightness > 62 ? '明るめ' : t.lightness < 40 ? '暗め' : '明るさはふつう');
  w.push(t.chroma > 30 ? '鮮やか' : t.chroma < 14 ? '落ち着いた色（彩度ひかえめ）' : '彩度はふつう');
  if (t.warm > t.cool * 1.5) w.push('暖色が多め'); else if (t.cool > t.warm * 1.5) w.push('寒色が多め'); else w.push('暖色と寒色が半々');
  return w;
}

export const dominantColors = paletteColors;
