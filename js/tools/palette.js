// 道具2：配色パレット（Adobe Colorのように写真の主な色を取り出す）
import { h, photoPicker, segmented, progressBar, store, toast } from '../lib/ui.js';
import { loadPhotos, openImage, closeImage, baseName } from '../lib/photo.js';
import { samplePixels, dominantColors, hex, colorName, tendency, tendencyWords } from '../lib/color.js';
import { renderJpeg } from '../lib/render.js';
import { toFile, shareFiles } from '../lib/save.js';

const FONT = 'system-ui, "Helvetica Neue", "Hiragino Sans", "Noto Sans JP", sans-serif';

export function mount(root) {
  const S = store('pt.palette', { count: 5, widths: 'equal' });
  let photos = [], alive = true, busy = false;

  const picker = photoPicker({ label: '写真を選ぶ（何枚でも）', onFiles: add });
  const list = h('div', { class: 'pal-list' });
  const trend = h('div', { class: 'trend', hidden: true });
  const opts = h('div', { class: 'panel', hidden: true },
    h('div', { class: 'row' }, h('div', { class: 'row-label' }, '写真'),
      h('button', { class: 'btn small', type: 'button', onclick: () => picker.open() }, '＋ 写真を足す')),
    h('div', { class: 'row' }, h('div', { class: 'row-label' }, '色の数'),
      segmented([[3, '3色'], [5, '5色'], [7, '7色']], S.count, v => { S.count = v; S.save(); recompute(); })),
    h('div', { class: 'row' }, h('div', { class: 'row-label' }, '帯の幅'),
      segmented([['equal', 'そろえる'], ['share', '使われている割合']], S.widths, v => { S.widths = v; S.save(); draw(); })),
  );
  const prog = progressBar(); prog.hidden = true;
  root.append(picker, opts, trend, list, prog);

  async function add(files) {
    if (busy) return;
    busy = true; toast('写真を読んでいます…', 8000);
    const { photos: got, errors } = await loadPhotos(files);
    if (!alive) return;
    for (const p of got) {
      const img = await new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(i); i.src = p.thumb; });
      p.pixels = samplePixels(img, 160);
    }
    photos.push(...got); busy = false;
    if (errors.length) toast(errors.join('\n'), 6000); else toast(`${got.length}枚を読みました`);
    recompute();
  }

  function recompute() {
    for (const p of photos) p.colors = dominantColors(p.pixels, S.count);
    draw();
  }

  function strip(colors, cls = 'strip') {
    return h('div', { class: cls }, colors.map(c => {
      const code = hex(c.rgb);
      const light = (c.rgb[0] * 0.299 + c.rgb[1] * 0.587 + c.rgb[2] * 0.114) > 150;
      return h('button', {
        type: 'button', class: 'sw' + (light ? ' light' : ''), title: `${code}（タップでコピー）`,
        style: { background: code, flex: S.widths === 'share' ? `${Math.max(c.share, 0.04)} 1 0` : '1 1 0' },
        onclick: () => copy(code),
      }, h('span', { class: 'sw-code' }, code), h('span', { class: 'sw-pct' }, `${Math.round(c.share * 100)}%`));
    }));
  }

  function draw() {
    opts.hidden = photos.length === 0;
    picker.classList.toggle('small', photos.length > 0);
    list.replaceChildren(...photos.map(p => h('div', { class: 'pal-card' },
      h('img', { class: 'pal-photo', src: p.thumb, alt: p.name }),
      strip(p.colors),
      h('div', { class: 'pal-names' }, p.colors.map(c => h('span', {}, `${colorName(c.rgb)} ${hex(c.rgb)}`))),
      h('div', { class: 'pal-actions' },
        h('button', { class: 'btn small', type: 'button', onclick: () => copy(p.colors.map(c => hex(c.rgb)).join(' ')) }, '色コードをコピー'),
        h('button', { class: 'btn small', type: 'button', onclick: () => makeImage(p) }, '画像にする'),
        h('button', { class: 'btn small ghost', type: 'button', onclick: () => { photos = photos.filter(x => x !== p); draw(); } }, '外す')),
      h('div', { class: 'pal-out' }),
    )));
    drawTrend();
  }

  function drawTrend() {
    if (photos.length < 2) { trend.hidden = true; return; }
    trend.hidden = false;
    // 1枚ごとの画素数をそろえて合わせる（大きい写真に引っぱられないように）
    const per = 4000, pool = [];
    for (const p of photos) { const st = Math.max(1, p.pixels.length / per); for (let i = 0; i < p.pixels.length; i += st) pool.push(p.pixels[Math.floor(i)]); }
    const top = dominantColors(pool, 8);
    const t = tendency(pool);
    const max = Math.max(...t.hues, 1);
    const hueBars = h('div', { class: 'hues' }, t.hues.map((v, i) =>
      h('div', { class: 'hue', title: `${i * 30}〜${i * 30 + 30}°` },
        h('div', { class: 'hue-bar', style: { height: `${Math.round(v / max * 100)}%`, background: `hsl(${i * 30 + 15} 70% 55%)` } }))));
    trend.replaceChildren(
      h('div', { class: 'panel-title' }, `${photos.length}枚の色の傾向`),
      h('p', { class: 'trend-words' }, tendencyWords(t).join('・')),
      h('div', { class: 'sub' }, 'よく使われている色（全体の割合）'),
      strip(top, 'strip big'),
      h('div', { class: 'pal-names' }, top.map(c => h('span', {}, `${colorName(c.rgb)} ${Math.round(c.share * 100)}%`))),
      h('div', { class: 'sub' }, '色合いの分布（鮮やかな部分ほど強く数える）'),
      hueBars,
      h('div', { class: 'hue-scale' }, h('span', {}, '赤'), h('span', {}, '黄'), h('span', {}, '緑'), h('span', {}, '水色'), h('span', {}, '青'), h('span', {}, '紫'), h('span', {}, '赤')),
      h('div', { class: 'stats' },
        stat('明るさ', `${Math.round(t.lightness)}`, '0〜100'), stat('鮮やかさ', `${Math.round(t.chroma)}`, '0〜100くらい'),
        stat('暖色', `${Math.round(t.warm * 100)}%`, ''), stat('寒色', `${Math.round(t.cool * 100)}%`, '')),
    );
  }
  const stat = (k, v, u) => h('div', { class: 'stat' }, h('div', { class: 'stat-k' }, k), h('div', { class: 'stat-v' }, v), u && h('div', { class: 'stat-u' }, u));

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast(`コピーしました：${text}`); }
    catch (e) { prompt('コピーしてください', text); }
  }

  // 写真の下に色の帯と色コードをつけた画像（写真は元の大きさのまま）
  async function makeImage(p) {
    if (busy) return;
    busy = true; prog.hidden = false; prog.set(0);
    const out = list.children[photos.indexOf(p)]?.querySelector('.pal-out');
    let img = null;
    try {
      img = await openImage(p);
      const W = p.w, Hp = p.h, Lg = Math.max(W, Hp), pad = Math.round(Lg * 0.03);
      const bandH = Math.round(Lg * 0.11), labelH = Math.round(Lg * 0.05);
      const Wt = W + pad * 2, Ht = Hp + pad * 3 + bandH + labelH;
      const cols = p.colors;
      const blob = await renderJpeg({
        width: Wt, height: Ht, quality: 95, onProgress: v => prog.set(v),
        draw: ctx => {
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, Wt, Ht);
          ctx.drawImage(img, pad, pad, W, Hp);
          const y = pad * 2 + Hp;
          const total = S.widths === 'share' ? cols.reduce((a, c) => a + Math.max(c.share, 0.04), 0) : cols.length;
          let x = pad;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          cols.forEach((c, i) => {
            const w = (S.widths === 'share' ? Math.max(c.share, 0.04) : 1) / total * W;
            const x1 = i === cols.length - 1 ? pad + W : Math.round(x + w);
            ctx.fillStyle = hex(c.rgb); ctx.fillRect(Math.round(x), y, x1 - Math.round(x), bandH);
            ctx.fillStyle = '#555'; ctx.font = `500 ${Math.round(labelH * 0.42)}px ${FONT}`;
            ctx.fillText(hex(c.rgb), (Math.round(x) + x1) / 2, y + bandH + labelH * 0.55);
            x += w;
          });
        },
      });
      const file = toFile(blob, `${baseName(p.name)}_palette.jpg`);
      if (out) out.replaceChildren(h('button', { class: 'btn primary small', type: 'button', onclick: () => shareFiles([file]) }, '写真に保存'));
      toast('できました。「写真に保存」を押してください');
    } catch (e) { toast(`作れませんでした：${e.message}`, 6000); }
    finally { closeImage(img); busy = false; prog.hidden = true; }
  }

  return () => { alive = false; };
}
