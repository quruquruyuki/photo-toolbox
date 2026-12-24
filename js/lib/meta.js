// 写真の中の撮影データ（EXIF）を読んで、表示しやすい形にそろえる
import * as exifr from '../../vendor/exifr.esm.js';

const PICK = ['Make', 'Model', 'LensModel', 'LensMake', 'FocalLength', 'FocalLengthIn35mmFormat',
  'FNumber', 'ExposureTime', 'ISO', 'ISOSpeedRatings', 'PhotographicSensitivity',
  'DateTimeOriginal', 'CreateDate', 'OffsetTimeOriginal', 'Orientation'];

export async function readMeta(file) {
  let raw = null;
  try {
    raw = await exifr.parse(file, {
      tiff: true, exif: true, gps: false, ifd1: false, xmp: false, icc: false, iptc: false,
      jfif: false, makerNote: false, userComment: false, reviveValues: false, translateValues: false, pick: PICK,
    });
  } catch (e) { raw = null; }
  return normalize(raw || {});
}

const MAKERS = [
  [/^nikon/i, 'Nikon'], [/^canon/i, 'Canon'], [/^sony/i, 'SONY'], [/^fujifilm/i, 'FUJIFILM'],
  [/^olympus/i, 'OLYMPUS'], [/^om digital/i, 'OM SYSTEM'], [/^panasonic/i, 'Panasonic'],
  [/^ricoh/i, 'RICOH'], [/^pentax/i, 'PENTAX'], [/^leica/i, 'Leica'], [/^hasselblad/i, 'Hasselblad'],
  [/^sigma/i, 'SIGMA'], [/^apple/i, 'Apple'], [/^google/i, 'Google'],
];

// よくある型番を、ふだん呼ばれている名前にする（違っていても画面で直せて、直した名前は覚える）
const SONY_ALPHA = {
  'ILCE-7': 'α7', 'ILCE-7M2': 'α7 II', 'ILCE-7M3': 'α7 III', 'ILCE-7M4': 'α7 IV', 'ILCE-7M5': 'α7 V',
  'ILCE-7C': 'α7C', 'ILCE-7CM2': 'α7C II', 'ILCE-7CR': 'α7CR', 'ILCE-7R': 'α7R', 'ILCE-7RM2': 'α7R II',
  'ILCE-7RM3': 'α7R III', 'ILCE-7RM3A': 'α7R III', 'ILCE-7RM4': 'α7R IV', 'ILCE-7RM4A': 'α7R IV', 'ILCE-7RM5': 'α7R V',
  'ILCE-7S': 'α7S', 'ILCE-7SM2': 'α7S II', 'ILCE-7SM3': 'α7S III', 'ILCE-9': 'α9', 'ILCE-9M2': 'α9 II',
  'ILCE-9M3': 'α9 III', 'ILCE-1': 'α1', 'ILCE-1M2': 'α1 II', 'ILCE-6000': 'α6000', 'ILCE-6100': 'α6100',
  'ILCE-6300': 'α6300', 'ILCE-6400': 'α6400', 'ILCE-6500': 'α6500', 'ILCE-6600': 'α6600', 'ILCE-6700': 'α6700',
  'ZV-E10': 'ZV-E10', 'ZV-E10M2': 'ZV-E10 II', 'ZV-E1': 'ZV-E1',
};

export function cameraName(make, model) {
  make = (make || '').trim(); model = (model || '').trim();
  if (!make && !model) return '';
  let maker = make;
  for (const [re, name] of MAKERS) if (re.test(make)) { maker = name; break; }
  let m = model;
  if (/^sony/i.test(make) && SONY_ALPHA[m.toUpperCase()]) m = SONY_ALPHA[m.toUpperCase()];
  if (/^canon/i.test(make)) m = m.replace(/^canon\s+/i, '').replace(/m2$/i, ' Mark II').replace(/m3$/i, ' Mark III');
  if (/^nikon/i.test(make)) m = m.replace(/^nikon\s+/i, '').replace(/_2$/, 'II').replace(/_3$/, 'III');
  if (/^(apple|google)/i.test(make)) return m;           // iPhone 15 Pro / Pixel 8
  if (m.toLowerCase().startsWith(maker.toLowerCase())) return m;
  return maker ? `${maker} ${m}` : m;
}

function num(v) {
  if (v == null) return null;
  if (Array.isArray(v)) v = v[0];
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function fmtShutter(t) {
  if (!t) return '';
  if (t >= 0.3) return `${Math.round(t * 10) / 10}s`.replace('.0s', 's');
  return `1/${Math.round(1 / t)}s`;
}
export function fmtF(f) { return f ? `f/${(Math.round(f * 10) / 10).toString()}` : ''; }
export function fmtMm(mm) { return mm ? `${Math.round(mm)}mm` : ''; }

function normalize(r) {
  const focal = num(r.FocalLength), focal35 = num(r.FocalLengthIn35mmFormat);
  const iso = num(r.ISO) || num(r.ISOSpeedRatings) || num(r.PhotographicSensitivity);
  const dt = (r.DateTimeOriginal || r.CreateDate || '');
  const dts = typeof dt === 'string' ? dt : '';
  const md = dts.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):?(\d{2})?/);
  const isPhone = /^(apple|google|samsung|xiaomi|sony mobile)/i.test(r.Make || '') || (focal && focal < 10 && focal35);
  let lens = (r.LensModel || '').trim();
  if (/^apple/i.test(r.Make || '')) lens = '';            // iPhoneのレンズ名は長いので出さない
  const meta = {
    make: r.Make || '', model: r.Model || '',
    camera: cameraName(r.Make, r.Model),
    lens, lensModelRaw: (r.LensModel || '').trim(),
    focal, focal35,
    focalShown: isPhone && focal35 ? focal35 : focal,
    fnum: num(r.FNumber), exposure: num(r.ExposureTime), iso,
    dateRaw: md ? `${md[1]}:${md[2]}:${md[3]} ${md[4]}:${md[5]}:${md[6] || '00'}` : '',
    date: md ? `${md[1]}.${md[2]}.${md[3]}` : '',
    time: md ? `${md[4]}:${md[5]}` : '',
    offset: typeof r.OffsetTimeOriginal === 'string' ? r.OffsetTimeOriginal : '',
    orientation: r.Orientation || 1,
  };
  meta.found = !!(meta.camera || meta.fnum || meta.exposure || meta.iso);
  return meta;
}

export function exposureLine(m, items) {
  const p = [];
  if (items.focal && m.focalShown) p.push(fmtMm(m.focalShown));
  if (items.aperture && m.fnum) p.push(fmtF(m.fnum));
  if (items.shutter && m.exposure) p.push(fmtShutter(m.exposure));
  if (items.iso && m.iso) p.push(`ISO${m.iso}`);
  return p.join('  ');
}
