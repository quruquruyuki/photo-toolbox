// 画面づくりの小さな道具（全部の道具で共通）
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

let toastTimer = null;
export function toast(msg, ms = 2600) {
  let t = document.getElementById('toast');
  if (!t) { t = h('div', { id: 'toast', role: 'status' }); document.body.append(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

// 写真を選ぶ欄（複数・HEICも可）
export function photoPicker({ multiple = true, label = '写真を選ぶ', onFiles }) {
  const input = h('input', { type: 'file', accept: 'image/*,.heic,.heif', multiple, hidden: true });
  input.addEventListener('change', () => { if (input.files.length) onFiles([...input.files]); input.value = ''; });
  const zone = h('label', { class: 'drop' }, input,
    h('div', { class: 'drop-icon' }, '＋'), h('div', { class: 'drop-label' }, label),
    h('div', { class: 'drop-sub' }, 'JPEG・HEIC・PNG（RAWはJPEGにしてから）'));
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('over'); if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]); });
  zone.open = () => input.click();
  return zone;
}

export function segmented(options, value, onChange) {
  const wrap = h('div', { class: 'seg' });
  const render = v => wrap.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === String(v)));
  for (const [v, label] of options) {
    wrap.append(h('button', { type: 'button', 'data-v': String(v), onclick: () => { render(v); onChange(v); } }, label));
  }
  render(value);
  return wrap;
}

export function progressBar() {
  const bar = h('div', { class: 'progress' }, h('div', { class: 'progress-fill' }));
  bar.set = (v) => { bar.firstChild.style.width = `${Math.round(v * 100)}%`; };
  return bar;
}

export function store(key, defaults) {
  let v = {};
  try { v = JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) { v = {}; }
  const obj = { ...defaults, ...v };
  obj.save = () => { const { save, ...rest } = obj; localStorage.setItem(key, JSON.stringify(rest)); };
  return obj;
}
