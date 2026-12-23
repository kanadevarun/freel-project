import api, { API_BASE_URL } from './api';

// Stored files are only served to signed-in users of the company that owns them,
// so they are fetched with the sign-in attached instead of opened as plain links.

/** Turns a stored file link (full URL or /uploads/... path) into an API path. */
export function storedFilePath(urlOrPath) {
  if (!urlOrPath) return '';
  let p = String(urlOrPath);
  if (API_BASE_URL && p.startsWith(API_BASE_URL)) p = p.slice(API_BASE_URL.length);
  else if (/^https?:\/\//i.test(p)) {
    try {
      p = new URL(p).pathname;
    } catch {
      return '';
    }
  }
  if (!p.startsWith('/')) p = `/uploads/${p}`;
  return p;
}

/**
 * Fetches a stored file and opens it in a new tab ('view') or saves it ('download').
 * @param {string} path API path such as /api/v1/documents/7/download or /uploads/...
 */
export async function openStoredFile(path, fileName = 'document', mode = 'view') {
  const blob = await api.get(path, { responseType: 'blob' });
  if (!(blob instanceof Blob)) {
    throw { message: 'This file is not available to open.' };
  }
  const url = URL.createObjectURL(blob);
  if (mode === 'download') {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } else {
    window.open(url, '_blank', 'noopener');
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
