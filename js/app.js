// 写真の道具箱：ホーム（道具を選ぶ）と、道具ごとの画面の切り替え
import { TOOLS } from './tools/registry.js';
import { h } from './lib/ui.js';

const main = document.getElementById('main');
const title = document.getElementById('title');
const back = document.getElementById('back');
let unmount = null;

function home() {
  title.textContent = 'Lenskit';
  back.hidden = true;
  document.title = 'Lenskit';
  main.replaceChildren(
    h('p', { class: 'lead' }, '写真は端末の中だけで処理します。どこにも送りません。'),
    h('div', { class: 'tool-grid' }, TOOLS.map(t =>
      h('a', { class: 'tool-card', href: `#/${t.id}` },
        h('div', { class: 'tool-icon' }, t.icon),
        h('div', { class: 'tool-text' }, h('div', { class: 'tool-title' }, t.title), h('div', { class: 'tool-desc' }, t.desc)),
        h('div', { class: 'chev' }, '›'))))
  );
}

async function route() {
  if (unmount) { try { unmount(); } catch (e) { console.error(e); } unmount = null; }
  window.scrollTo(0, 0);
  const id = (location.hash.match(/^#\/([\w-]+)/) || [])[1];
  const tool = TOOLS.find(t => t.id === id);
  if (!tool) return home();
  title.textContent = tool.title;
  document.title = `${tool.title}｜Lenskit`;
  back.hidden = false;
  main.replaceChildren(h('div', { class: 'loading' }, '読み込み中…'));
  try {
    const mod = await tool.load();
    const root = h('div', { class: `tool tool-${tool.id}` });
    main.replaceChildren(root);
    unmount = mod.mount(root, { tool }) || null;
  } catch (e) {
    console.error(e);
    main.replaceChildren(h('div', { class: 'error' }, `開けませんでした：${e.message}`));
  }
}

back.addEventListener('click', () => { location.hash = '#/'; });
window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
