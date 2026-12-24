// 道具1：撮影情報の枠（Liitのような白枠＋撮影データ）
import { h, photoPicker, segmented, progressBar, store, toast } from '../lib/ui.js';
import { loadPhotos, openImage, closeImage, baseName } from '../lib/photo.js';
import { exposureLine } from '../lib/meta.js';
import { renderJpeg, renderPreview } from '../lib/render.js';
import { buildExif } from '../lib/exif-writer.js';
import { toFile, shareFiles, download, sizeText } from '../lib/save.js';

const FONT = 'system-ui, "Helvetica Neue", "Hiragino Sans", "Noto Sans JP", sans-serif';

const STYLES = [
  ['white', '白'], ['black', '黒'], ['white-c', '白・中央'], ['black-c', '黒・中央'], ['blur', 'ぼかし'],
];
const RATIOS = [['orig', 'そのまま'], ['4:5', '4:5'], ['1:1', '1:1'], ['9:16', '9:16']];
const THICK = [['0.7', '細め'], ['1', 'ふつう'], ['1.4', '太め']];
const QUALITY = [['90', '軽め'], ['95', '高画質'], ['100', '最高']];
const ITEMS = [['camera', 'カメラ'], ['lens', 'レンズ'], ['focal', '焦点距離'], ['aperture', '絞り'],
  ['shutter', 'シャッター'], ['iso', 'ISO'], ['date', '撮影日']];

export function mount(root) {
  const S = store('pt.frame', {
    style: 'white', ratio: 'orig', thick: '1', quality: '95',
    items: { camera: true, lens: true, focal: true, aperture: true, shutter: true, iso: true, date: false },
    names: {}, lenses: {},
  });
  S.items = { camera: true, lens: true, focal: true, aperture: true, shutter: true, iso: true, date: false, ...S.items };
  let photos = [], cur = null, curImg = null, results = [], busy = false, alive = true;

  const picker = photoPicker({ label: '写真を選ぶ（何枚でも）', onFiles: add });
  const thumbs = h('div', { class: 'thumbs' });
  const canvas = h('canvas', { class: 'preview' });
  const notice = h('div', { class: 'notice', hidden: true });
  const fields = {};
  const fieldBox = h('div', { class: 'fields' });
  const results$ = h('div', { class: 'results' });
  const prog = progressBar(); prog.hidden = true;
  const work = h('div', { class: 'work', hidden: true });

  for (const [k, label, ph] of [['camera', 'カメラ', ''], ['lens', 'レンズ', ''], ['exposure', '設定', ''], ['date', '日付', '']]) {
    const inp = h('input', { type: 'text', autocomplete: 'off', placeholder: ph });
    inp.addEventListener('input', () => {
      if (!cur) return;
      cur.custom = cur.custom || {};
      const v = inp.value;
      const setOrDel = (o, key) => { if (v.trim()) o[key] = v; else delete o[key]; };
      if (k === 'camera') { setOrDel(S.names, cur.meta.make + '|' + cur.meta.model); S.save(); }
      else if (k === 'lens') { if (cur.meta.lensModelRaw) { setOrDel(S.lenses, cur.meta.lensModelRaw); S.save(); } else setOrDel(cur.custom, 'lens'); }
      else setOrDel(cur.custom, k);
      results = []; drawResults(); schedulePreview();
    });
    fields[k] = inp;
    fieldBox.append(h('label', { class: 'field' }, h('span', {}, label), inp));
  }
  const resetBtn = h('button', { class: 'link', type: 'button', onclick: () => {
    if (!cur) return;
    delete S.names[cur.meta.make + '|' + cur.meta.model];
    if (cur.meta.lensModelRaw) delete S.lenses[cur.meta.lensModelRaw];
    cur.custom = {}; S.save(); fillFields(); schedulePreview();
  } }, '写真のデータに戻す');

  const itemsBox = h('div', { class: 'checks' }, ITEMS.map(([k, label]) => {
    const cb = h('input', { type: 'checkbox' }); cb.checked = !!S.items[k];
    cb.addEventListener('change', () => { S.items[k] = cb.checked; S.save(); changed(); });
    return h('label', { class: 'check' }, cb, label);
  }));

  const settings = h('div', { class: 'panel' },
    row('デザイン', segmented(STYLES, S.style, v => { S.style = v; S.save(); changed(); })),
    row('縦横', segmented(RATIOS, S.ratio, v => { S.ratio = v; S.save(); changed(); })),
    row('枠の太さ', segmented(THICK, S.thick, v => { S.thick = v; S.save(); changed(); })),
    row('入れる項目', itemsBox),
    row('画質', segmented(QUALITY, S.quality, v => { S.quality = v; S.save(); results = []; drawResults(); })),
  );

  const oneBtn = h('button', { class: 'btn', type: 'button', onclick: () => exportPhotos(cur ? [cur] : []) }, 'この1枚を書き出す');
  const allBtn = h('button', { class: 'btn primary', type: 'button', onclick: () => exportPhotos(photos) }, '全部を書き出す');

  work.append(
    thumbs,
    h('div', { class: 'stage' }, canvas),
    notice,
    h('div', { class: 'panel' }, h('div', { class: 'panel-title' }, 'この写真の文字', resetBtn), fieldBox),
    settings,
    h('div', { class: 'actions' }, oneBtn, allBtn),
    prog, results$,
  );
  root.append(picker, work);

  function row(label, ctrl) { return h('div', { class: 'row' }, h('div', { class: 'row-label' }, label), ctrl); }

  async function add(files) {
    if (busy) return;
    busy = true; toast('写真を読んでいます…', 8000);
    const { photos: got, errors } = await loadPhotos(files);
    busy = false;
    if (!alive) return;
    photos.push(...got);
    if (errors.length) toast(errors.join('\n'), 6000); else toast(`${got.length}枚を読みました`);
    if (got.length && !cur) select(got[0]);
    results = []; refresh();
  }

  function refresh() {
    work.hidden = photos.length === 0;
    picker.classList.toggle('small', photos.length > 0);
    allBtn.textContent = `全部（${photos.length}枚）を書き出す`;
    allBtn.hidden = photos.length < 2;
    thumbs.replaceChildren(...photos.map(p => h('div', { class: 'thumb' + (p === cur ? ' on' : '') },
      h('img', { src: p.thumb, alt: p.name, onclick: () => select(p) }),
      h('button', { class: 'x', type: 'button', title: '外す', onclick: () => remove(p) }, '×'))),
      h('button', { class: 'thumb add', type: 'button', onclick: () => picker.open() }, '＋'));
    drawResults();
  }

  function remove(p) {
    photos = photos.filter(x => x !== p);
    if (cur === p) { closeImage(curImg); curImg = null; cur = null; if (photos[0]) select(photos[0]); }
    results = []; refresh();
  }

  async function select(p) {
    if (cur !== p) { closeImage(curImg); curImg = null; }
    cur = p; refresh(); fillFields();
    try { curImg = await openImage(p); } catch (e) { toast(e.message); return; }
    if (cur === p && alive) schedulePreview();
  }

  function fillFields() {
    if (!cur) return;
    const a = auto(cur);
    const t = texts(cur);
    fields.camera.placeholder = a.camera || '（データなし）'; fields.camera.value = t.camera === a.camera ? '' : t.camera;
    fields.lens.placeholder = a.lens || '（データなし）'; fields.lens.value = t.lens === a.lens ? '' : t.lens;
    fields.exposure.placeholder = a.exposure || '（データなし）'; fields.exposure.value = cur.custom?.exposure ?? '';
    fields.date.placeholder = a.date || '（データなし）'; fields.date.value = cur.custom?.date ?? '';
    const m = cur.meta;
    if (!m.found) {
      notice.hidden = false;
      notice.textContent = 'この写真には撮影データが入っていません。SNSやメッセージから保存した写真、書き出しで「撮影情報なし」にした写真は消えています。上の欄に手で入れられます。';
    } else if (!m.lens && !/^(apple|google)/i.test(m.make)) {
      notice.hidden = false;
      notice.textContent = 'レンズ名が写真のデータにありません（古いレンズやアダプター使用時など）。必要なら手で入れてください。入れた名前は次から自動で使います。';
    } else notice.hidden = true;
  }

  function auto(p) {
    const m = p.meta;
    return {
      camera: m.camera, lens: m.lens,
      exposure: exposureLine(m, { focal: true, aperture: true, shutter: true, iso: true }), date: m.date,
    };
  }
  // 実際に描く文字（設定の「入れる項目」と手直しを反映）
  function texts(p) {
    const m = p.meta, c = p.custom || {}, it = S.items;
    const camera = S.names[m.make + '|' + m.model] || m.camera;
    const lens = c.lens ?? (m.lensModelRaw && S.lenses[m.lensModelRaw]) ?? m.lens;
    const exposure = c.exposure || exposureLine(m, it);
    const date = c.date || m.date;
    return { camera, lens: lens || '', exposure, date };
  }
  function shown(p) {
    const t = texts(p), it = S.items;
    return {
      camera: it.camera ? t.camera : '', lens: it.lens ? t.lens : '',
      exposure: (it.focal || it.aperture || it.shutter || it.iso || p.custom?.exposure) ? t.exposure : '',
      date: it.date ? t.date : '',
    };
  }

  function changed() { results = []; drawResults(); schedulePreview(); }
  let raf = 0;
  function schedulePreview() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (!cur || !curImg) return;
      const L = layout(cur, S, shown(cur));
      const s = renderPreview(canvas, L.W, L.H, ctx => paint(ctx, L, curImg, 0), 1600);
      canvas.style.aspectRatio = `${L.W} / ${L.H}`;
      canvas.dataset.scale = s;
    });
  }

  async function exportPhotos(list) {
    if (busy || !list.length) return;
    busy = true; oneBtn.disabled = allBtn.disabled = true;
    prog.hidden = false; prog.set(0);
    results = [];
    const q = Number(S.quality);
    try {
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        const img = p === cur && curImg ? curImg : await openImage(p);
        const L = layout(p, S, shown(p));
        const blob = await renderJpeg({
          width: L.W, height: L.H, quality: q, exif: buildExif({ ...p.meta, lensModelRaw: texts(p).lens || p.meta.lensModelRaw }),
          draw: ctx => paint(ctx, L, img, 1),
          onProgress: v => prog.set((i + v) / list.length),
        });
        if (img !== curImg) closeImage(img);
        results.push({ p, file: toFile(blob, `${baseName(p.name)}_frame.jpg`), W: L.W, H: L.H });
        if (!alive) return;
      }
      toast('できました。「写真に保存」を押してください');
    } catch (e) {
      console.error(e); toast(`書き出せませんでした：${e.message}`, 6000);
    } finally {
      busy = false; oneBtn.disabled = allBtn.disabled = false; prog.hidden = true;
      drawResults();
    }
  }

  function drawResults() {
    if (!results.length) { results$.replaceChildren(); return; }
    const files = results.map(r => r.file);
    results$.replaceChildren(
      h('div', { class: 'result-head' },
        h('div', {}, `${results.length}枚できました`),
        h('button', { class: 'btn primary', type: 'button', onclick: () => shareFiles(files) },
          results.length > 1 ? `写真に保存（${results.length}枚）` : '写真に保存')),
      ...results.map(r => h('div', { class: 'result' },
        h('img', { src: r.p.thumb, alt: '' }),
        h('div', { class: 'result-text' }, h('div', {}, r.file.name), h('div', { class: 'sub' }, `${r.W}×${r.H}・${sizeText(r.file.size)}`)),
        h('button', { class: 'btn small', type: 'button', onclick: () => shareFiles([r.file]) }, '保存'),
        h('button', { class: 'btn small ghost', type: 'button', onclick: () => download(r.file) }, 'ダウンロード'))),
      h('p', { class: 'hint' }, 'iPhone：「写真に保存」→ 共有の画面で「画像を保存」。枚数が多くて共有の画面が出ないときは1枚ずつ「保存」を押してください。'),
    );
  }

  return () => { alive = false; closeImage(curImg); cancelAnimationFrame(raf); };
}

// ---------- 配置の計算と描画（見本と書き出しで同じものを使う） ----------
export function layout(p, S, t) {
  const W0 = p.w, H0 = p.h, Lg = Math.max(W0, H0), k = Number(S.thick) || 1;
  const style = S.style, center = style.endsWith('-c'), blur = style === 'blur';
  const hasText = !!(t.camera || t.lens || t.exposure || t.date);
  let pad, band;
  if (blur) { pad = Math.round(Lg * 0.06 * k); band = hasText ? Math.round(Lg * 0.10 * k) : pad; }
  else if (center) { pad = Math.round(Lg * 0.035 * k); band = hasText ? Math.round(Lg * 0.105 * k) : pad; }
  else { pad = Math.round(Lg * 0.022 * k); band = hasText ? Math.round(Lg * 0.085 * k) : pad; }
  const cw = W0 + pad * 2, ch = H0 + pad + band;
  let W = cw, H = ch;
  if (S.ratio !== 'orig') {
    const [a, b] = S.ratio.split(':').map(Number), r = a / b;
    if (cw / ch > r) H = Math.round(cw / r); else W = Math.round(ch * r);
  }
  const ox = Math.round((W - cw) / 2), oy = Math.round((H - ch) / 2);
  const dark = style.startsWith('black');
  return {
    W, H, W0, H0, Lg, pad, band, ox, oy, cw, ch, style, center, blur, t,
    px: ox + pad, py: oy + pad,
    bg: blur ? '#000' : dark ? '#0b0b0b' : '#ffffff',
    fg: blur ? '#ffffff' : dark ? '#f2f2f2' : '#141414',
    sub: blur ? 'rgba(255,255,255,0.78)' : dark ? '#9b9b9b' : '#8a8a8a',
  };
}

const blurCache = new WeakMap();
function blurSource(img) {
  let c = blurCache.get(img);
  if (c) return c;
  const a = document.createElement('canvas');
  const r = 256 / Math.max(img.naturalWidth, img.naturalHeight);
  a.width = Math.max(1, Math.round(img.naturalWidth * r)); a.height = Math.max(1, Math.round(img.naturalHeight * r));
  const ax = a.getContext('2d'); ax.imageSmoothingQuality = 'high'; ax.drawImage(img, 0, 0, a.width, a.height);
  c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(a.width / 10)); c.height = Math.max(1, Math.round(a.height / 10));
  const cx = c.getContext('2d'); cx.imageSmoothingQuality = 'high'; cx.drawImage(a, 0, 0, c.width, c.height);
  blurCache.set(img, c);
  return c;
}

// scaleFlag: 0=見本（ctxが縮小済み） 1=書き出し
export function paint(ctx, L, img) {
  const m = ctx.getTransform ? ctx.getTransform() : { a: 1 };
  const s = Math.abs(m.a) || 1; // 影のぼかしは座標の拡大縮小を受けないので合わせる
  ctx.fillStyle = L.bg;
  ctx.fillRect(0, 0, L.W, L.H);
  if (L.blur) {
    const b = blurSource(img);
    const r = Math.max(L.W / b.width, L.H / b.height);
    const bw = b.width * r, bh = b.height * r;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(b, (L.W - bw) / 2, (L.H - bh) / 2, bw, bh);
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(0, 0, L.W, L.H);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = L.Lg * 0.02 * s; ctx.shadowOffsetY = L.Lg * 0.006 * s;
    ctx.fillStyle = '#000'; ctx.fillRect(L.px, L.py, L.W0, L.H0);
    ctx.restore();
  }
  // 写真は元の画素のまま 1:1 で置く（書き出し時）
  ctx.drawImage(img, L.px, L.py, L.W0, L.H0);
  drawText(ctx, L);
}

function fit(ctx, text, size, weight, maxW) {
  ctx.font = `${weight} ${Math.max(1, Math.round(size))}px ${FONT}`;
  const w = ctx.measureText(text).width;
  return w;
}

function drawText(ctx, L) {
  const { t } = L;
  if (!(t.camera || t.lens || t.exposure || t.date)) return;
  const top = L.py + L.H0, bh = L.band - 0; // 帯（写真の下）
  const left = L.px, right = L.px + L.W0, width = L.W0;
  ctx.textBaseline = 'middle';
  if (L.center || L.blur) {
    const l1 = [t.camera, t.lens].filter(Boolean).join('  ·  ');
    const l2 = [t.exposure, t.date].filter(Boolean).join('    ');
    let f1 = bh * 0.2, f2 = bh * 0.155;
    const w1 = l1 ? fit(ctx, l1, f1, 600) : 0, w2 = l2 ? fit(ctx, l2, f2, 400) : 0;
    const k = Math.min(1, (width * 0.96) / Math.max(w1, w2, 1)); f1 *= k; f2 *= k;
    const lines = [l1 && [l1, f1, 600, L.fg], l2 && [l2, f2, 400, L.sub]].filter(Boolean);
    const gap = bh * 0.07;
    const total = lines.reduce((a, l) => a + l[1], 0) + gap * (lines.length - 1);
    let y = top + bh / 2 - total / 2;
    ctx.textAlign = 'center';
    for (const [txt, f, w, col] of lines) {
      ctx.font = `${w} ${Math.max(1, Math.round(f))}px ${FONT}`; ctx.fillStyle = col;
      ctx.fillText(txt, left + width / 2, y + f / 2); y += f + gap;
    }
    return;
  }
  // 左にカメラ・レンズ、右に設定・日付
  let f1 = bh * 0.24, f2 = bh * 0.18;
  const lw = Math.max(t.camera ? fit(ctx, t.camera, f1, 700) : 0, t.lens ? fit(ctx, t.lens, f2, 400) : 0);
  const rw = Math.max(t.exposure ? fit(ctx, t.exposure, f1, 600) : 0, t.date ? fit(ctx, t.date, f2, 400) : 0);
  const room = width - bh * 0.4;
  const k = Math.min(1, room / Math.max(lw + rw, 1)); f1 *= k; f2 *= k;
  const col = (items, x, align) => {
    const lines = items.filter(i => i[0]);
    if (!lines.length) return;
    const gap = bh * 0.08;
    const total = lines.reduce((a, l) => a + l[1], 0) + gap * (lines.length - 1);
    let y = top + bh / 2 - total / 2;
    ctx.textAlign = align;
    for (const [txt, f, w, c] of lines) {
      ctx.font = `${w} ${Math.max(1, Math.round(f))}px ${FONT}`; ctx.fillStyle = c;
      ctx.fillText(txt, x, y + f / 2); y += f + gap;
    }
  };
  col([[t.camera, f1, 700, L.fg], [t.lens, f2, 400, L.sub]], left, 'left');
  col([[t.exposure, f1, 600, L.fg], [t.date, f2, 400, L.sub]], right, 'right');
}
