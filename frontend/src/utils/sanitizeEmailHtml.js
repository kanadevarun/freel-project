/**
 * sanitizeEmailHtml.js — Sanitizes untrusted email HTML before it is rendered
 * with dangerouslySetInnerHTML.
 *
 * Email bodies are written by outside senders, so they are treated as hostile.
 * DOMPurify strips scripts, event handlers, javascript:/data: URLs and other
 * active content. On top of its defaults we also drop forms and <style> blocks
 * (which could restyle or overlay the app), and force links to open in a new
 * tab without access to window.opener.
 */
import createDOMPurify from 'dompurify';

const FORBID_TAGS = [
  'style',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'option',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'base',
  'link',
  'meta',
];

const FORBID_ATTR = ['formaction', 'srcdoc', 'action'];

let purifier = null;

function getPurifier() {
  if (purifier) return purifier;
  if (typeof window === 'undefined') return null;

  purifier = createDOMPurify(window);
  purifier.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A' && node.hasAttribute('href')) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer nofollow');
    }
  });
  return purifier;
}

export function sanitizeEmailHtml(rawHtml) {
  if (!rawHtml) return '';
  const p = getPurifier();
  // Fail closed: without a DOM we cannot sanitize safely, so render nothing.
  if (!p || !p.isSupported) return '';

  return p.sanitize(String(rawHtml), {
    USE_PROFILES: { html: true },
    FORBID_TAGS,
    FORBID_ATTR,
  });
}

export default sanitizeEmailHtml;
