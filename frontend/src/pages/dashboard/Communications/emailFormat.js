// Plain text typed (or quoted from an incoming email) is escaped, so it can never become live HTML.
export function toEmailHtml(text) {
  const escaped = String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\n/g, '<br/>');
  return `<div style="font-family: sans-serif; font-size: 14px; color: #1e293b;">${escaped}</div>`;
}

export function parseEmailList(input) {
  if (!input || !input.trim()) return [];
  return input
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((addr) => {
      // Check if format is "Name <email@example.com>"
      const match = addr.match(/^(.*?)\s*<(.+?)>$/);
      if (match) {
        return { name: match[1].trim(), email: match[2].trim() };
      }
      return { name: '', email: addr };
    });
}
