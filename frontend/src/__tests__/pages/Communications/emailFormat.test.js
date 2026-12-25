import { describe, it, expect } from 'vitest';
import { parseEmailList, toEmailHtml } from '../../../pages/dashboard/Communications/emailFormat';

describe('emailFormat', () => {
  it('escapes HTML so quoted email text cannot become live markup', () => {
    const html = toEmailHtml('Hi <script>alert(1)</script>\n"rates" & terms');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;<br/>&quot;rates&quot; &amp; terms');
  });

  it('reads plain and named addresses', () => {
    expect(parseEmailList('Shipper Global <shipper@example.com>, ops@example.com')).toEqual([
      { name: 'Shipper Global', email: 'shipper@example.com' },
      { name: '', email: 'ops@example.com' },
    ]);
  });
});
