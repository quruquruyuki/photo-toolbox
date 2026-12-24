// できた画像を保存する（iPhoneは共有シートの「画像を保存」で写真アプリへ）
export function toFile(blob, name) {
  return new File([blob], name, { type: blob.type || 'image/jpeg', lastModified: Date.now() });
}

export function canShareFiles(files) {
  try { return !!(navigator.canShare && navigator.share && navigator.canShare({ files })); } catch (e) { return false; }
}

// 押したその場で呼ぶこと（iPhoneは時間がたつと共有シートを出せない）
export async function shareFiles(files) {
  if (canShareFiles(files)) {
    try { await navigator.share({ files }); return 'shared'; }
    catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled';
      // 数が多すぎて断られたなど → ダウンロードに切り替え
    }
  }
  for (const f of files) { download(f); await new Promise(r => setTimeout(r, 350)); }
  return 'downloaded';
}

export function download(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

export function sizeText(bytes) {
  return bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)}MB` : `${Math.round(bytes / 1e3)}KB`;
}
