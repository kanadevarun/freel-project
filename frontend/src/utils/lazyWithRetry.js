import { lazy } from 'react';

const RELOAD_FLAG = 'lhq_chunk_reload';

/**
 * React.lazy with one automatic page reload when a code chunk fails to load.
 *
 * After a deploy, a tab opened on the old build asks for chunk files that no
 * longer exist. Reloading once fetches the new index.html and its chunks.
 * The session flag stops a reload loop if the chunk is genuinely missing.
 */
export default function lazyWithRetry(importer) {
  return lazy(async () => {
    try {
      const mod = await importer();
      sessionStorage.removeItem(RELOAD_FLAG);
      return mod;
    } catch (err) {
      const isChunkError = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i
        .test(String(err?.message || err));
      if (isChunkError && typeof window !== 'undefined' && !sessionStorage.getItem(RELOAD_FLAG)) {
        sessionStorage.setItem(RELOAD_FLAG, '1');
        window.location.reload();
        return new Promise(() => {}); // keep suspended until the reload happens
      }
      throw err;
    }
  });
}
