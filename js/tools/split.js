// 道具3：横長写真の分割（インスタで横にスワイプするとつながる複数枚に）
import { h, photoPicker, segmented, progressBar, store, toast } from '../lib/ui.js';
import { loadPhotos, openImage, closeImage, baseName } from '../lib/photo.js';
import { renderJpeg, renderPreview } from '../lib/render.js';
import { buildExif } from '../lib/exif-writer.js';
import { toFile, shareFiles, download, sizeText } from '../lib/save.js';

export function mount(root) {
  const S = store('pt.split', { n: 3, ratio: '4:5', mode: 'crop', bg: 'white', pos: 50, quality: '95' });
  let photo = null, img = null, results = [], busy = false, alive = true;

  const picker = photoPicker({ multiple: false, label: '横長の写真を1枚選ぶ', onFiles: add });
  const canvas = h('canvas', { class: 'preview' });
  const carousel = h('div', { class: 'carousel' });
  const info = h('div', { class: 'sub center' });
  const posInput = h('input', { type: 'range', min: 0, max: 100, value: S.pos });
  posInput.addEventListener('input', () => { S.pos = Number(posInput.value); S.save(); changed(); });
  const posRow = row('位置', posInput);
  const bgRow = row('余白の色', segmented([['white', '白'], ['black', '黒']], S.bg, v => { S.bg = v; S.save(); changed(); }));
  const prog = progressBar(); prog.hidden = true;
  const results$ = h('div', { class: 'results' });
  const makeBtn = h('button', { class: 'btn primary', type: 'button', onclick: exportAll }, '切り分ける');

  const work = h('div', { class: 'work', hidden: true },
    h('div', { class: 'stage' }, canvas), info,
    h('div', { class: 'sub' }, 'インスタで見たときの並び'), carousel,
    h('div', { class: 'panel' },
      row('枚数', segmented([[2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6']], S.n, v => { S.n = v; S.save(); changed(); })),
      row('1枚の形', segmented([['4:5', '4:5（縦長）'], ['1:1', '1:1（正方形）'], ['orig', '高さそのまま']], S.ratio, v => { S.ratio = v; S.save(); changed(); })),
      row('合わせ方', segmented([['crop', 'はみ出しを切る'], ['pad', '全体を入れる（余白）']], S.mode, v => { S.mode = v; S.save(); changed(); })),
      posRow, bgRow,
      row('画質', segmented([['90', '軽め'], ['95', '高画質'], ['100', '最高']], S.quality, v => { S.quality = v; S.save(); results = []; drawResults(); })),
    ),
    h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: () => picker.open() }, '別の写真にする'), makeBtn), prog, results$);
  root.append(picker, work);

  function row(label, ctrl) { return h('div', { class: 'row' }, h('div', { class: 'row-label' }, label), ctrl); }

  async function add(files) {
    if (busy) return;
    const { photos, errors } = await loadPhotos(files.slice(0, 1));
    if (!alive) return;
    if (errors.length) { toast(errors.join('\n'), 6000); return; }
    closeImage(img); img = null;
    photo = photos[0];
    try { img = await openImage(photo); } catch (e) { toast(e.message); return; }
    work.hidden = false; picker.classList.add('small');
    if (photo.w < photo.h) toast('縦長の写真です。横長の写真のほうが向いています', 4000);
    changed();
  }

  function changed() { results = []; drawResults(); preview(); }

  function preview() {
    if (!photo || !img) return;
    const G = geometry(photo.w, photo.h, S);
    posRow.hidden = !(S.mode === 'crop' && G.cropMoves);
    bgRow.hidden = S.mode !== 'pad';
    // 全体図：切る部分を暗く、切れ目に線
    renderPreview(canvas, G.VW, G.VH, ctx => {
      ctx.fillStyle = S.bg === 'black' ? '#000' : '#fff'; ctx.fillRect(0, 0, G.VW, G.VH);
      ctx.drawImage(img, G.ix, G.iy, photo.w, photo.h);
      const s = ctx.getTransform().a;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2 / s; ctx.setLineDash([8 / s, 6 / s]);
      for (let i = 1; i < G.n; i++) { ctx.beginPath(); ctx.moveTo(i * G.sw, 0); ctx.lineTo(i * G.sw, G.VH); ctx.stroke(); }
    }, 1400);
    canvas.style.aspectRatio = `${G.VW} / ${G.VH}`;
    const lost = S.mode === 'crop' ? Math.round((1 - (G.VW * G.VH) / (photo.w * photo.h)) * 100) : 0;
    info.textContent = `1枚 ${G.sw}×${G.sh}px × ${G.n}枚` + (lost > 0 ? `（元の写真の${lost}%を切ります）` : '');
    // 1枚ずつの見本
    carousel.replaceChildren(...Array.from({ length: G.n }, (_, i) => {
      const c = h('canvas', { class: 'slide' });
      renderPreview(c, G.sw, G.sh, ctx => drawSlice(ctx, G, i), 320);
      c.style.aspectRatio = `${G.sw} / ${G.sh}`;
      return h('div', { class: 'slide-wrap' }, c, h('div', { class: 'slide-no' }, `${i + 1}/${G.n}`));
    }));
  }

  function drawSlice(ctx, G, i) {
    ctx.fillStyle = S.bg === 'black' ? '#000' : '#fff';
    ctx.fillRect(0, 0, G.sw, G.sh);
    ctx.drawImage(img, G.ix - i * G.sw, G.iy, photo.w, photo.h);
  }

  async function exportAll() {
    if (busy || !photo) return;
    busy = true; makeBtn.disabled = true; prog.hidden = false; prog.set(0); results = [];
    const G = geometry(photo.w, photo.h, S);
    const exif = buildExif(photo.meta || {});
    try {
      for (let i = 0; i < G.n; i++) {
        const blob = await renderJpeg({
          width: G.sw, height: G.sh, quality: Number(S.quality), exif,
          draw: ctx => drawSlice(ctx, G, i), onProgress: v => prog.set((i + v) / G.n),
        });
        results.push({ file: toFile(blob, `${baseName(photo.name)}_${i + 1}of${G.n}.jpg`), W: G.sw, H: G.sh });
        if (!alive) return;
      }
      toast('できました。「写真に保存」を押してください');
    } catch (e) { toast(`切り分けられませんでした：${e.message}`, 6000); }
    finally { busy = false; makeBtn.disabled = false; prog.hidden = true; drawResults(); }
  }

  function drawResults() {
    if (!results.length) { results$.replaceChildren(); return; }
    const files = results.map(r => r.file);
    results$.replaceChildren(
      h('div', { class: 'result-head' }, h('div', {}, `${results.length}枚できました`),
        h('button', { class: 'btn primary', type: 'button', onclick: () => shareFiles(files) }, `写真に保存（${results.length}枚）`)),
      ...results.map(r => h('div', { class: 'result' },
        h('div', { class: 'result-text' }, h('div', {}, r.file.name), h('div', { class: 'sub' }, `${r.W}×${r.H}・${sizeText(r.file.size)}`)),
        h('button', { class: 'btn small', type: 'button', onclick: () => shareFiles([r.file]) }, '保存'),
        h('button', { class: 'btn small ghost', type: 'button', onclick: () => download(r.file) }, 'ダウンロード'))),
      h('p', { class: 'hint' }, 'インスタには 1/n から順に選ぶと、横にスワイプしたときつながって見えます。写真アプリには名前の順に入るので、選ぶ順に気をつけてください。'),
    );
  }

  return () => { alive = false; closeImage(img); };
}

// 切り分けの計算（元の画素を拡大・縮小せずに使う）
export function geometry(W, H, S) {
  const n = Number(S.n);
  let sw, sh, ix = 0, iy = 0, cropMoves = false;
  if (S.ratio === 'orig') {
    sw = Math.floor(W / n); sh = H;
    ix = -Math.floor((W - sw * n) / 2);
  } else {
    const [a, b] = S.ratio.split(':').map(Number), r = a / b;
    const wide = W / H >= n * r;
    const pos = (S.pos ?? 50) / 100;
    if (S.mode === 'pad') {
      if (wide) { sw = Math.ceil(W / n); sh = Math.round(sw / r); }
      else { sh = H; sw = Math.ceil(H * r); }
      ix = Math.round((sw * n - W) / 2); iy = Math.round((sh - H) / 2);
    } else if (wide) {
      sh = H; sw = Math.floor(H * r);
      ix = -Math.round((W - sw * n) * pos); cropMoves = W - sw * n > 1;
    } else {
      sw = Math.floor(W / n); sh = Math.round(sw / r);
      ix = -Math.floor((W - sw * n) / 2);
      iy = -Math.round((H - sh) * pos); cropMoves = H - sh > 1;
    }
  }
  return { n, sw, sh, VW: sw * n, VH: sh, ix, iy, cropMoves };
}
