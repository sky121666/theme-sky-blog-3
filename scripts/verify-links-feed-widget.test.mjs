import assert from 'node:assert/strict';
import test from 'node:test';

import { renderWidget } from '../src/widgets/plugin/links-feed/render.js';

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const feedItem = (overrides = {}) => ({
  id: 'feed-1',
  linkName: 'link-vp9boyjo',
  title: 'Real English Title',
  summary: '',
  author: 'Real Author',
  authorUrl: 'https://example.test',
  authorLogo: '',
  url: 'https://example.test/post',
  publishedAt: '2026-09-20T16:15:00Z',
  ...overrides
});

const render = (items, size = 'medium', mode = 'live') => renderWidget({
  sources: { hydrated: true, friendsAvailable: true, recentFriends: items },
  escapeHtml,
  mode
}, { size });

const renderSources = (sources, size = 'medium', mode = 'live') => renderWidget({
  sources,
  escapeHtml,
  mode
}, { size });

const count = (html, needle) => html.split(needle).length - 1;

test('medium keeps a real title and a distinct summary without filler copy', () => {
  const html = render([feedItem({ title: '英文原文标题', summary: '这是与标题不同的真实摘要。' })]);

  assert.equal(count(html, '>英文原文标题<'), 1);
  assert.equal(count(html, '>这是与标题不同的真实摘要。<'), 1);
  assert.ok(html.includes('<b>Real Author</b>'));
  assert.match(html, /<time datetime="2026-09-20T16:15:00\.000Z">\d{2}\.\d{2}<\/time>/);
  assert.match(html, /href="https:\/\/example\.test\/post" target="_blank" rel="noopener noreferrer"/);
  assert.ok(html.includes('aria-label="打开 英文原文标题"'));
  assert.ok(!html.includes('link-vp9boyjo'));
  assert.ok(!html.includes('打开原文继续阅读'));
  assert.ok(!html.includes('分享有价值的内容，连接有趣的灵魂。'));
});

test('medium drops a summary that repeats the title and never invents an author', () => {
  const same = '标题和摘要重复的同一句话。';
  const html = render([feedItem({
    title: same,
    summary: same,
    author: '',
    authorLogo: 'https://example.test/logo.png'
  })]);

  assert.equal(count(html, `>${same}<`), 1);
  assert.ok(!html.includes('wg-friends-author'));
  assert.ok(!html.includes('wg-friends-avatar'));
  assert.ok(!html.includes('>友链<'));
  assert.ok(!html.includes('>朋友圈动态<'));
  assert.ok(!html.includes('新的友链动态'));
  assert.ok(!html.includes('打开原文继续阅读'));
  assert.ok(!html.includes('分享有价值的内容，连接有趣的灵魂。'));
});

test('medium keeps the avatar but does not repeat an author already named at the start of the title', () => {
  const html = render([feedItem({ title: '狄伊 对《真实标题》的评论', author: '狄伊' })]);

  assert.ok(html.includes('>狄伊 对《真实标题》的评论<'));
  assert.ok(html.includes('wg-friends-author'));
  assert.ok(html.includes('wg-friends-avatar'));
  assert.ok(!html.includes('<b>狄伊</b>'));
});

test('a missing title uses only real summary content and does not duplicate it', () => {
  const html = render([feedItem({ title: '', summary: '作为标题展示的真实摘要。' })]);

  assert.equal(count(html, '>作为标题展示的真实摘要。<'), 1);
  assert.ok(!html.includes('新的友链动态'));
});

test('small renders only real content and omits empty time or avatar placeholders', () => {
  const minimal = render([feedItem({ title: 'Small 真实标题', summary: '', author: '', publishedAt: '' })], 'small');
  assert.ok(minimal.includes('wg-friends--small'));
  assert.ok(minimal.includes('Small 真实标题'));
  assert.ok(!minimal.includes('最新'));
  assert.ok(!minimal.includes('wg-friends-small-foot'));
  assert.ok(!minimal.includes('wg-friends-avatar'));
  assert.ok(!minimal.includes('link-vp9boyjo'));

  const populated = render([feedItem({ title: 'Small 真实标题' })], 'small');
  assert.ok(populated.includes('wg-friends-small-foot'));
  assert.ok(populated.includes('wg-friends-avatar'));
  assert.match(populated, /<time datetime="2026-09-20T16:15:00\.000Z">\d{2}\.\d{2}<\/time>/);
  assert.ok(!populated.includes('link-vp9boyjo'));
});

test('large deduplicates the feature and list, keeps only meaningful summaries, and hides machine ids', () => {
  const html = render([
    feedItem({ id: '1', title: 'Feature Title', summary: 'Feature summary', author: 'Author A' }),
    feedItem({ id: '2', title: 'Second Title', summary: '', author: 'Author B', publishedAt: '' }),
    feedItem({ id: '3', title: 'Third Title', summary: 'Third summary', author: 'Author C' })
  ], 'large');

  assert.ok(html.includes('wg-friends--large'));
  assert.ok(!html.includes('is-solo'));
  assert.ok(html.includes('wg-friends-divider'));
  assert.equal(count(html, '>Feature Title<'), 1);
  assert.equal(count(html, '>Feature summary<'), 1);
  assert.equal(count(html, '>Second Title<'), 1);
  assert.equal(count(html, '>Third Title<'), 1);
  assert.equal(count(html, '>Third summary<'), 1);
  assert.equal(count(html, 'wg-friends-description'), 1);
  assert.ok(!html.includes('link-vp9boyjo'));
  assert.ok(!html.includes('打开原文继续阅读'));
  assert.ok(!html.includes('分享有价值的内容，连接有趣的灵魂。'));

  const solo = render([feedItem({ title: 'Only Item', summary: 'Only summary' })], 'large');
  assert.ok(solo.includes('is-solo'));
  assert.ok(!solo.includes('wg-friends-divider'));
  assert.ok(!solo.includes('wg-friends-list'));
});

test('clipped feed headlines do not echo the same sentence in the subheading', () => {
  const beginning = '走了好久，在邮局后面的小巷里';
  for (const suffix of ['...', '…']) {
    const html = render([feedItem({ title: beginning + suffix, summary: beginning + '，遇到一家旧书店。' })]);
    assert.ok(html.includes('>' + beginning + suffix + '<'));
    assert.ok(!html.includes('遇到一家旧书店'));
  }
  const different = render([feedItem({ title: 'Sam in Paris', author: 'Sam', summary: 'Sam in Paris comes out in May.' })]);
  assert.ok(different.includes('<b>Sam</b>'));
  assert.ok(different.includes('>Sam in Paris comes out in May.<'));
});

test('missing records do not displace valid entries', () => {
  const html = render([null, feedItem({ title: ' ', summary: '' }), feedItem()]);
  assert.ok(html.includes('Real English Title'));
  assert.ok(!html.includes('wg-friends--empty'));
});

test('empty states stay concise and preview mode keeps non-link markup', () => {
  const missingPlugin = renderSources({ hydrated: true, friendsAvailable: false });
  const cold = renderSources({ hydrated: false, friendsAvailable: true });
  const empty = renderSources({ hydrated: true, friendsAvailable: true, recentFriends: [] });
  assert.ok(missingPlugin.includes('朋友圈暂不可用'));
  assert.ok(cold.includes('朋友圈动态待同步'));
  assert.ok(empty.includes('暂无朋友圈动态'));
  assert.ok(empty.includes('href="/links?view=friends"'));
  for (const html of [missingPlugin, cold, empty]) assert.doesNotMatch(html, /<p>|PluginLinks|RSS|插件/);
  const config = renderSources({ friendsAvailable: false }, 'medium', 'preview');
  assert.ok(config.includes('链接管理插件'));
  assert.ok(!config.includes('<a '));

  const preview = render([feedItem()], 'medium', 'preview');
  assert.ok(!preview.includes('<a '));
  assert.ok(preview.includes('class="wg-friends wg-friends--medium"'));
  assert.ok(preview.includes('Real English Title'));
});

test('escaped real titles and authors survive markup and attribute rendering', () => {
  const html = render([feedItem({ title: 'A "quoted" & real title', author: 'A & B' })]);

  assert.ok(html.includes('A &quot;quoted&quot; &amp; real title'));
  assert.ok(html.includes('aria-label="打开 A &quot;quoted&quot; &amp; real title"'));
  assert.ok(html.includes('<b>A &amp; B</b>'));
  assert.ok(!html.includes('A "quoted" & real title'));
});
