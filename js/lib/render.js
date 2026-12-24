// 大きな写真でも画質を落とさずJPEGにする共通の仕組み。
// iPhoneのSafariは1枚のcanvasの大きさに上限（約1600万画素）があるため、
// 横長の帯に分けて描き、帯ごとに自前のJPEG書き出し（間引きなし 4:4:4）に流す。
import { JPEGEncoder } from './jpeg-encoder.js';

const STRIP_PIXELS = 4_000_000;

/**
 * @param {object} o
 * @param {number} o.width 書き出す幅（px）
 * @param {number} o.height 書き出す高さ（px）
 * @param {(ctx:CanvasRenderingContext2D)=>void} o.draw 全体の座標で描く関数（帯の位置は呼ぶ側で気にしなくてよい）
 * @param {number} [o.quality=95]
 * @param {Uint8Array} [o.exif]
 * @param {(done:number)=>void} [o.onProgress] 0〜1
 */
export async function renderJpeg({ width, height, draw, quality = 95, exif = null, onProgress }) {
  width = Math.round(width); height = Math.round(height);
  if (width < 1 || height < 1) throw new Error('大きさが正しくありません');
  if (width > 65500 || height > 65500) throw new Error('JPEGにできる大きさ（65500px）を超えています');
  const enc = new JPEGEncoder(quality);
  enc.start(width, height, exif, quality);
  const stripH = Math.max(8, Math.floor(STRIP_PIXELS / width / 8) * 8);
  const c = document.createElement('canvas');
  c.width = width;
  let ctx = null;
  for (let y = 0; y < height; y += stripH) {
    const h = Math.min(stripH, height - y);
    if (c.height !== h || !ctx) { c.height = h; ctx = c.getContext('2d', { willReadFrequently: true, alpha: false }); }
    ctx.setTransform(1, 0, 0, 1, 0, -y);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = 1;
    draw(ctx);
    const data = ctx.getImageData(0, 0, width, h).data;
    enc.addStrip(data, h);
    if (onProgress) onProgress(Math.min(1, (y + h) / height));
    await new Promise(r => setTimeout(r, 0));
  }
  return new Blob(enc.finish(), { type: 'image/jpeg' });
}

// 見本の表示用（小さく描く）
export function renderPreview(canvas, width, height, draw, maxSide = 1400) {
  const s = Math.min(1, maxSide / Math.max(width, height));
  const dpr = 1;
  canvas.width = Math.max(1, Math.round(width * s * dpr));
  canvas.height = Math.max(1, Math.round(height * s * dpr));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(s * dpr, 0, 0, s * dpr, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  draw(ctx);
  return s;
}
