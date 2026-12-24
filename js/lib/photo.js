// 写真の読み込み（どの道具でも共通）
// ・撮影データを読む ・小さな見本を作る ・必要なときだけ元の大きさで開く
import { readMeta } from './meta.js';

let seq = 0;
const HEIC_RE = /\.(heic|heif)$/i;

export function isHeic(file) {
  return /image\/hei[cf]/i.test(file.type) || HEIC_RE.test(file.name || '');
}
const RAW_RE = /\.(arw|cr2|cr3|nef|nrw|raf|orf|rw2|dng|pef|srw|3fr|iiq)$/i;

export async function loadPhotos(fileList, { withMeta = true } = {}) {
  const out = [], errors = [];
  for (const file of fileList) {
    if (RAW_RE.test(file.name || '')) { errors.push(`${file.name}：RAWは読めません。JPEGで書き出してから入れてください`); continue; }
    if (!/^image\//.test(file.type) && !isHeic(file) && !/\.(jpe?g|png|webp|avif)$/i.test(file.name || '')) {
      errors.push(`${file.name}：写真のファイルではないようです`); continue;
    }
    const p = { id: ++seq, file, name: file.name || `photo-${seq}.jpg`, meta: null, w: 0, h: 0, thumb: '', decodable: null };
    try {
      if (withMeta) p.meta = await readMeta(file);
      const img = await openImage(p);
      p.w = img.naturalWidth; p.h = img.naturalHeight;
      p.thumb = makeThumb(img, 480);
      closeImage(img);
      out.push(p);
    } catch (e) {
      errors.push(`${p.name}：${e.message || '開けませんでした'}`);
    }
  }
  return { photos: out, errors };
}

function decode(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.decoding = 'async';
    img.onload = async () => {
      try { if (img.decode) await img.decode(); } catch (e) { /* onloadで足りる */ }
      img._url = url; resolve(img);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('この形式はこの端末では開けません')); };
    img.src = url;
  });
}

let heicLib = null;
function loadHeicLib() {
  if (heicLib) return heicLib;
  heicLib = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = new URL('../../vendor/heic2any.min.js', import.meta.url).href;
    s.onload = () => window.heic2any ? resolve(window.heic2any) : reject(new Error('HEICの読み込み部品が使えません'));
    s.onerror = () => { heicLib = null; reject(new Error('HEICの読み込み部品を取れませんでした（通信を確かめてください）')); };
    document.head.appendChild(s);
  });
  return heicLib;
}

// 元の大きさで開く（向きはブラウザが撮影データどおりに直してくれる）
export async function openImage(p) {
  if (p.converted) return decode(p.converted);
  try {
    return await decode(p.file);
  } catch (e) {
    if (!isHeic(p.file)) throw e;
    // iPhone・Mac以外ではHEICを直接開けないので、端末の中で変換する（色・画質を保つためPNG）
    const heic2any = await loadHeicLib();
    let blob = await heic2any({ blob: p.file, toType: 'image/png' });
    if (Array.isArray(blob)) blob = blob[0];
    p.converted = blob;
    return decode(blob);
  }
}

export function closeImage(img) {
  if (!img) return;
  if (img._url) URL.revokeObjectURL(img._url);
  img.src = '';
}

export function makeThumb(img, max) {
  const r = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * r));
  c.height = Math.max(1, Math.round(img.naturalHeight * r));
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}

export function baseName(name) { return (name || 'photo').replace(/\.[^.]+$/, ''); }
