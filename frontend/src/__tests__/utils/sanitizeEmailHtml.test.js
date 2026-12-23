import { describe, it, expect } from 'vitest';
import { sanitizeEmailHtml } from '../../utils/sanitizeEmailHtml';

function render(html) {
  const container = document.createElement('div');
  container.innerHTML = sanitizeEmailHtml(html);
  return container;
}

describe('sanitizeEmailHtml', () => {
  it('returns an empty string for empty input', () => {
    expect(sanitizeEmailHtml('')).toBe('');
    expect(sanitizeEmailHtml(null)).toBe('');
  });

  it('keeps ordinary email formatting', () => {
    const out = render('<p style="color:red">Hi <strong>Team</strong></p><table><tr><td>2x40HC</td></tr></table><img src="https://cdn.example.com/logo.png" alt="logo">');
    expect(out.querySelector('p strong').textContent).toBe('Team');
    expect(out.querySelector('p').getAttribute('style')).toContain('color');
    expect(out.querySelector('td').textContent).toBe('2x40HC');
    expect(out.querySelector('img').getAttribute('src')).toBe('https://cdn.example.com/logo.png');
  });

  it.each([
    ['script tag', '<script>alert(1)</script>'],
    ['img onerror', '<img src=x onerror="alert(1)">'],
    ['svg onload', '<svg onload="alert(1)"><circle r="1"/></svg>'],
    ['javascript href', '<a href="javascript:alert(1)">x</a>'],
    ['entity-encoded javascript href', '<a href="java&#9;script:alert(1)">x</a>'],
    ['svg xlink href', '<svg><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>'],
    ['iframe srcdoc', '<iframe srcdoc="<script>alert(1)</script>"></iframe>'],
    ['form formaction', '<form action="https://evil.example"><button formaction="javascript:alert(1)">x</button></form>'],
    ['data html url', '<a href="data:text/html,<script>alert(1)</script>">x</a>'],
    ['math mxss', '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>'],
  ])('neutralises %s', (_, payload) => {
    const html = sanitizeEmailHtml(payload);
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
    expect(html).not.toMatch(/javascript:/i);
    expect(html).not.toMatch(/<(iframe|form|button|style)\b/i);
    expect(html).not.toMatch(/srcdoc|formaction|data:text\/html/i);
  });

  it('drops <style> and <base> blocks that could restyle or redirect the app', () => {
    const html = sanitizeEmailHtml('<style>body{display:none}</style><base href="https://evil.example/"><p>ok</p>');
    expect(html).not.toMatch(/<style|<base/i);
    expect(html).toContain('<p>ok</p>');
  });

  it('forces links to open safely in a new tab', () => {
    const link = render('<a href="https://example.com/track">Track</a>').querySelector('a');
    expect(link.getAttribute('href')).toBe('https://example.com/track');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.getAttribute('rel')).toContain('noreferrer');
  });
});
