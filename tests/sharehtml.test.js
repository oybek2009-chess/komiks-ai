import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildShareHtml, escapeHtml } from '../js/core/sharehtml.js';

const jpg = (n) => `data:image/jpeg;base64,${'QUJD'.repeat(n)}`;

test('share HTML: one self-contained file with N images and no http URLs', () => {
  const html = buildShareHtml({ title: 'Mening komiksim', pages: [jpg(1), jpg(2), jpg(3)], lang: 'uz' });
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.equal((html.match(/<img\b/g) ?? []).length, 3);
  assert.doesNotMatch(html, /https?:/i);
  assert.doesNotMatch(html, /\bsrc="(?!data:image\/)/); // every source is embedded
  assert.doesNotMatch(html, /<link\b|@import|url\(/i);
  assert.match(html, /<title>Mening komiksim<\/title>/);
  assert.match(html, /<html lang="uz">/);
  assert.match(html, /Content-Security-Policy/); // the file itself refuses any external request
  assert.match(html, /Pastga aylantirish/);
  assert.match(html, /<script>/);
});

test('share HTML escapes the title and ignores non-image sources', () => {
  const html = buildShareHtml({ title: '<script>alert("x")</script> & \'q\'', pages: [jpg(1), 'javascript:alert(1)', 'https://x.test/a.jpg'] });
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; &#39;q&#39;/);
  assert.equal((html.match(/<img\b/g) ?? []).length, 1);
  assert.doesNotMatch(html, /javascript:alert/);
  assert.doesNotMatch(html, /https?:/i);
});

test('share HTML: an empty title falls back to Komiks; lang is sanitised', () => {
  const html = buildShareHtml({ title: '  ', pages: [jpg(1)], lang: 'x"><b' });
  assert.match(html, /<title>Komiks<\/title>/);
  assert.match(html, /<html lang="uz">/);
  assert.equal(escapeHtml('a<b>&"\''), 'a&lt;b&gt;&amp;&quot;&#39;');
});
