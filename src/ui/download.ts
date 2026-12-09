/** Hands a text to the browser's own download: a local file in the user's download folder. Nothing is sent anywhere. */
export function downloadText(fileName: string, text: string, type = 'application/json'): void {
  downloadParts(fileName, [text], type);
}

/** The same for a text given in pieces: the browser joins them, so a large file is never held as one string. */
export function downloadParts(fileName: string, parts: string[], type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob(parts, { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // The download has started by then; the browser keeps what it needs.
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
