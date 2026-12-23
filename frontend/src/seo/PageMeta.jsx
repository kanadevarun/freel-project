import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { metaForPath } from './routeMeta';

function upsertMeta(selector, create) {
  let el = document.head.querySelector(selector);
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  return el;
}

function setNamedMeta(name, content) {
  const el = upsertMeta(`meta[name="${name}"]`, () => {
    const m = document.createElement('meta');
    m.setAttribute('name', name);
    return m;
  });
  el.setAttribute('content', content);
}

function setPropertyMeta(property, content) {
  const el = upsertMeta(`meta[property="${property}"]`, () => {
    const m = document.createElement('meta');
    m.setAttribute('property', property);
    return m;
  });
  el.setAttribute('content', content);
}

/**
 * Keeps <title>, meta description, canonical link, robots and Open Graph tags
 * in step with the current route. Render once inside <BrowserRouter>.
 */
export default function PageMeta() {
  const { pathname } = useLocation();

  useEffect(() => {
    const meta = metaForPath(pathname);
    document.title = meta.title;
    setNamedMeta('description', meta.description);
    setNamedMeta('robots', meta.indexable ? 'index, follow' : 'noindex, follow');
    setPropertyMeta('og:title', meta.title);
    setPropertyMeta('og:description', meta.description);
    setPropertyMeta('og:type', 'website');

    const existing = document.head.querySelector('link[rel="canonical"]');
    if (meta.canonical) {
      const link = existing || document.head.appendChild(document.createElement('link'));
      link.setAttribute('rel', 'canonical');
      link.setAttribute('href', meta.canonical);
      setPropertyMeta('og:url', meta.canonical);
    } else if (existing) {
      existing.remove();
    }
  }, [pathname]);

  return null;
}
