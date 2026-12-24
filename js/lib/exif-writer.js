// 書き出すJPEGに入れる撮影データ（EXIF）を作る。
// 入れるのは機種・レンズ・設定・撮影日時だけ。位置情報（GPS）は入れない。
// 向きはすでに正しく描いてあるので Orientation = 1。

const ASCII = 2, SHORT = 3, LONG = 4, RATIONAL = 5;

function strBytes(s) { return [...new TextEncoder().encode(s), 0]; }

function rational(v) {
  // 1/250 のような値をなるべくきれいな分数にする
  if (v < 1) { const d = Math.round(1 / v); if (Math.abs(1 / d - v) / v < 0.01) return [1, d]; }
  const den = 10000; return [Math.round(v * den), den];
}

function buildIFD(entries, offset, le) {
  // entries: [{tag,type,count,bytes}] を tag 順に。戻り値: {bytes, size}
  entries.sort((a, b) => a.tag - b.tag);
  const n = entries.length, head = 2 + n * 12 + 4;
  const out = [], extra = [];
  const w16 = (a, v) => le ? a.push(v & 255, (v >> 8) & 255) : a.push((v >> 8) & 255, v & 255);
  const w32 = (a, v) => le ? a.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255)
    : a.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  w16(out, n);
  for (const e of entries) {
    w16(out, e.tag); w16(out, e.type); w32(out, e.count);
    if (e.bytes.length <= 4) { const b = e.bytes.slice(); while (b.length < 4) b.push(0); out.push(...b); }
    else {
      w32(out, offset + head + extra.length);
      extra.push(...e.bytes); if (extra.length % 2) extra.push(0);
    }
  }
  w32(out, 0);
  return out.concat(extra);
}

export function buildExif(m, software = 'Photo Toolbox') {
  const le = true;
  const s16 = v => [v & 255, (v >> 8) & 255];
  const s32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  const rat = v => { const [a, b] = rational(v); return [...s32(a), ...s32(b)]; };
  const asc = (tag, s) => { const b = strBytes(s); return { tag, type: ASCII, count: b.length, bytes: b }; };

  const ifd0 = [];
  if (m.make) ifd0.push(asc(0x010F, m.make));
  if (m.model) ifd0.push(asc(0x0110, m.model));
  ifd0.push({ tag: 0x0112, type: SHORT, count: 1, bytes: s16(1) });
  ifd0.push(asc(0x0131, software));
  if (m.dateRaw) ifd0.push(asc(0x0132, m.dateRaw));
  ifd0.push({ tag: 0x8769, type: LONG, count: 1, bytes: s32(0) }); // あとで埋める

  const ex = [];
  if (m.exposure) ex.push({ tag: 0x829A, type: RATIONAL, count: 1, bytes: rat(m.exposure) });
  if (m.fnum) ex.push({ tag: 0x829D, type: RATIONAL, count: 1, bytes: rat(m.fnum) });
  if (m.iso) ex.push({ tag: 0x8827, type: SHORT, count: 1, bytes: s16(Math.min(65535, m.iso)) });
  if (m.dateRaw) { ex.push(asc(0x9003, m.dateRaw)); ex.push(asc(0x9004, m.dateRaw)); }
  if (m.offset) ex.push(asc(0x9011, m.offset));
  if (m.focal) ex.push({ tag: 0x920A, type: RATIONAL, count: 1, bytes: rat(m.focal) });
  if (m.focal35) ex.push({ tag: 0xA405, type: SHORT, count: 1, bytes: s16(Math.round(m.focal35)) });
  if (m.lensModelRaw) ex.push(asc(0xA434, m.lensModelRaw));

  // 先に IFD0 の大きさを出して ExifIFD の位置を決める
  let ifd0Bytes = buildIFD(ifd0, 8, le);
  const exifOffset = 8 + ifd0Bytes.length;
  ifd0.find(e => e.tag === 0x8769).bytes = s32(exifOffset);
  ifd0Bytes = buildIFD(ifd0, 8, le);
  const exBytes = buildIFD(ex, exifOffset, le);
  const tiff = [0x49, 0x49, 0x2A, 0x00, ...s32(8), ...ifd0Bytes, ...exBytes];
  return new Uint8Array([0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]); // "Exif\0\0"
}
