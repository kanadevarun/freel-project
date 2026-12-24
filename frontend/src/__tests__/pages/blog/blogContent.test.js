import { describe, it, expect } from 'vitest';
import { BLOG_CATEGORIES, categoryById } from '../../../pages/public/Blog/blogContent';

const allText = (c) => [c.title, c.intro, ...c.topics.flatMap((t) => [t.tag, t.title, t.text])].join(' ');

describe('blog content', () => {
  it('has the three routed categories, each with an image and topics', () => {
    expect(BLOG_CATEGORIES.map((c) => c.id).sort()).toEqual(['design', 'engineering', 'industry']);
    for (const c of BLOG_CATEGORIES) {
      expect(c.path).toBe(`/blog/${c.id}`);
      expect(c.image).toMatch(/^\/images\/.+\.webp$/);
      expect(c.topics.length).toBeGreaterThanOrEqual(3);
      for (const t of c.topics) expect(t.tag && t.title && t.text).toBeTruthy();
    }
    expect(categoryById('industry').title).toBe('Industry Insights');
    expect(categoryById('nope')).toBeUndefined();
  });

  it('does not pretend articles exist or invent figures', () => {
    for (const c of BLOG_CATEGORIES) {
      const text = allText(c);
      expect(text).not.toMatch(/\d+\s?%|\$\s?\d|\d+\s?min read|\d{1,2},? 20\d\d|\b\d+\+/);
      expect(c.topics.every((t) => !('date' in t) && !('readTime' in t))).toBe(true);
    }
  });

  it('names only the four connected carriers', () => {
    const text = BLOG_CATEGORIES.map(allText).join(' ');
    expect(text).not.toMatch(/CMA CGM|COSCO|Evergreen/i);
  });
});
