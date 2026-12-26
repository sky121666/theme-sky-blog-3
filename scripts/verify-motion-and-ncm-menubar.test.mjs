import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('bindCopyMorphFeedback swaps zero-CLS stack layers cleanly without leaking timers on abort', async () => {
  const { bindCopyMorphFeedback } = await import('../src/core/motion/inline-feedback.ts');
  const prevNav = globalThis.navigator;
  const copiedValues = [];
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        async writeText(val) {
          copiedValues.push(val);
        }
      }
    }
  });
  try {
    const listeners = new Map();
    const attrs = (obj) => ({
      dataset: {},
      attrs: obj,
      setAttribute(k, v) { this.attrs[k] = v; },
      removeAttribute(k) { delete this.attrs[k]; }
    });
    const idleLayer = attrs({});
    const doneLayer = attrs({});
    const errorLayer = attrs({});
    const button = {
      dataset: {},
      animateCalls: 0,
      animate() {
        this.animateCalls += 1;
        return { cancel() {}, finished: Promise.resolve() };
      },
      querySelector(sel) {
        if (sel === '[data-copy-idle]') return idleLayer;
        if (sel === '[data-copy-done]') return doneLayer;
        if (sel === '[data-copy-error]') return errorLayer;
        return null;
      },
      addEventListener(type, fn) {
        listeners.set(type, fn);
      }
    };
    const ac = new AbortController();
    bindCopyMorphFeedback(button, () => 'https://example.com/posts/demo', ac.signal, { resetMs: 600 });
    assert.equal(button.dataset.copyState, 'idle');
    assert.equal(idleLayer.dataset.inactive, 'false');
    assert.equal(doneLayer.dataset.inactive, 'true');
    assert.equal(doneLayer.attrs['aria-hidden'], 'true');

    await listeners.get('click')();
    assert.deepEqual(copiedValues, ['https://example.com/posts/demo']);
    assert.equal(button.dataset.copyState, 'copied');
    assert.equal(button.dataset.copied, 'true');
    assert.equal(idleLayer.dataset.inactive, 'true');
    assert.equal(idleLayer.attrs['aria-hidden'], 'true');
    assert.equal(doneLayer.dataset.inactive, 'false');
    assert.equal(doneLayer.attrs['aria-hidden'], undefined);
    assert.equal(button.animateCalls, 1);

    ac.abort();
  } finally {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNav });
  }
});

test('bindInlineUpvoteFeedback pulses inner heart icon and cancels overlapping pulse animations', async () => {
  const { bindInlineUpvoteFeedback } = await import('../src/core/motion/inline-feedback.ts');
  let clickFn = null;
  let cancelled = 0;
  const makeNode = () => ({
    calls: 0,
    animate() {
      this.calls += 1;
      return { cancel() { cancelled += 1; }, finished: new Promise(() => {}) };
    }
  });
  const heart = makeNode();
  const button = {
    ...makeNode(),
    querySelector: (sel) => (sel.includes('post-action-icon--heart') ? heart : null),
    addEventListener(type, fn) { if (type === 'click') clickFn = fn; }
  };
  const ac = new AbortController();
  bindInlineUpvoteFeedback(button, ac.signal);
  clickFn();
  clickFn();
  assert.equal(heart.calls, 2);
  assert.equal(button.calls, 2);
  assert.equal(cancelled, 2, 'second rapid click must cancel in-flight heart and chip pulses');
  ac.abort();
});

test('bindOpticalMediaReveal skips pending data-src and marks broken images error cleanly', async () => {
  const { bindOpticalMediaReveal } = await import('../src/design-system/primitives/index.ts');
  const pendingLazy = { complete: true, naturalWidth: 0, dataset: { src: '/img/a.webp' }, getAttribute: () => null };
  const brokenCached = { complete: true, naturalWidth: 0, src: 'https://bad.invalid/x.png', dataset: {}, getAttribute: () => 'https://bad.invalid/x.png' };
  let rejectDecode;
  const asyncBroken = {
    complete: false,
    naturalWidth: 0,
    src: 'https://bad.invalid/y.png',
    dataset: {},
    getAttribute: () => 'https://bad.invalid/y.png',
    decode: () => new Promise((_, rej) => { rejectDecode = rej; })
  };
  bindOpticalMediaReveal({ querySelectorAll: () => [pendingLazy, brokenCached, asyncBroken] });
  assert.equal(pendingLazy.dataset.mediaReady, undefined, 'pending lazy data-src must stay untouched until src loads');
  assert.equal(brokenCached.dataset.mediaReady, 'error');
  assert.equal(asyncBroken.dataset.mediaReady, 'loading');
  rejectDecode(new Error('decode failed'));
  await new Promise((r) => setImmediate(r));
  assert.equal(asyncBroken.dataset.mediaReady, 'error');
});

test('applyBrokenImageFallback converts failed links-feed avatars into initial badges and triggers sibling fallbacks', async () => {
  const { applyBrokenImageFallback } = await import('../src/shell/desktop-shell/runtime/shared/lazy-media.js');
  const appended = [];
  const classes = new Set();
  const avatarWrap = {
    dataset: { fallbackInitial: '友' },
    classList: { add: (c) => classes.add(c) },
    querySelector: () => null,
    ownerDocument: {
      createElement: (tag) => ({ tag, textContent: '' })
    },
    appendChild: (node) => appended.push(node)
  };
  let removed = false;
  const avatarImg = {
    nodeType: 1,
    tagName: 'IMG',
    closest: (sel) => (sel === '.wg-friends-avatar' ? avatarWrap : null),
    remove: () => { removed = true; }
  };
  assert.equal(applyBrokenImageFallback(avatarImg), true);
  assert.equal(removed, true);
  assert.equal(classes.has('is-fallback'), true);
  assert.equal(appended[0]?.textContent, '友');

  const sibling = { style: { display: 'none' } };
  const coverImg = {
    nodeType: 1,
    tagName: 'IMG',
    dataset: { fallbackSibling: 'true' },
    style: {},
    nextElementSibling: sibling,
    closest: () => null,
    matches: () => false,
    hasAttribute: () => false
  };
  assert.equal(applyBrokenImageFallback(coverImg), true);
  assert.equal(coverImg.style.display, 'none');
  assert.equal(sibling.style.display, 'flex');
});

test('menubar player shortens only explicit access notes and clears badges on track change', async () => {
  const { registerNcmMenubarPlayer } = await import('../src/shell/desktop-shell/runtime/desktop/ncm-menubar-player.js');
  let player;
  registerNcmMenubarPlayer({ data(_, create) { player = create(); } });
  const preview = '当前账号仅可试听此歌曲';
  const member = '网易云音乐需要会员才能播放';
  const check = (snapshot, trialHint, memberHint, visibleNote = '') => {
    player.applySnapshot(snapshot);
    assert.deepEqual([player.trialHint, player.memberHint, player.visibleNote], [trialHint, memberHint, visibleNote]);
  };
  check({ note: preview }, preview, '');
  check({ trial: true, note: preview }, preview, '');
  check({ note: '试听 30 秒' }, '试听 30 秒', '');
  check({ bindingRequired: true, note: '前往绑定账号' }, '', '');
  check({ trial: true, note: '' }, preview, '');
  check({ track: { id: '1' }, trial: true, note: member }, preview, member);
  check({ track: { id: '2', title: '会员试听' }, duration: 30, vip: true, bindingRequired: true }, '', '');
  for (const note of ['QQ音乐需要会员才能播放', 'QQ 音乐需要会员才能播放', '网易云需要会员才能播放', '需要会员才能播放']) {
    check({ note }, '', note);
  }
  for (const note of ['可能需要会员才能播放', '网易云音乐可能需要会员才能播放', '需要会员或购买才能播放', '请先登录', '请先绑定账号']) {
    check({ note }, '', '', note);
  }
  check({ trial: true, note: '播放失败' }, preview, '', '播放失败');
  check({ playingElsewhere: true, note: '其他标签页正在播放' }, '', '');
  check({ playingElsewhere: true, note: '正在其他页面播放' }, '', '');
  check({ bindingRequired: true, note: '请先在音乐页绑定账号' }, '', '');
  check({ needsUserGesture: true, note: '点击播放' }, '', '');
  check({ needsUserGesture: true, note: '音源加载失败' }, '', '', '音源加载失败');
});

test('normalizeNcmSnapshot handles plugin-ncm 0.1.1 snapshot schema and rejects unsafe cover schemes', async () => {
  const { formatPlayerTime, nextLoopMode, normalizeNcmSnapshot } = await import(
    '../src/shell/desktop-shell/runtime/desktop/ncm-menubar-player.js'
  );
  assert.equal(formatPlayerTime(0), '0:00');
  assert.equal(formatPlayerTime(125.9), '2:05');
  assert.equal(formatPlayerTime(-5), '0:00');
  assert.equal(nextLoopMode('off'), 'all');
  assert.equal(nextLoopMode('all'), 'one');
  assert.equal(nextLoopMode('one'), 'off');

  const valid = normalizeNcmSnapshot({
    track: { id: '29759733', title: '可乐', artist: '赵紫骅', cover: 'https://p4.music.126.net/a.jpg' },
    phase: 'playing',
    position: 12,
    duration: 30,
    size: 100,
    trial: true,
    note: '试听 30 秒',
    playingElsewhere: false,
    needsUserGesture: false,
    bindingRequired: false,
    loopMode: 'all',
    liked: true,
    canToggle: true,
    canStep: true,
    canSeek: true,
    canSetLoopMode: true,
    canLike: true
  });
  assert.equal(valid.title, '可乐');
  assert.equal(valid.artist, '赵紫骅');
  assert.equal(valid.cover, 'https://p4.music.126.net/a.jpg');
  assert.equal(valid.isPlaying, true);
  assert.equal(valid.position, 12);
  assert.equal(valid.duration, 30);

  const unsafe = normalizeNcmSnapshot({
    track: { id: '1', title: 'X', cover: 'javascript:alert(1)' },
    phase: 'paused',
    position: 99,
    duration: 30,
    canToggle: false,
    playingElsewhere: true
  });
  assert.equal(unsafe.cover, '');
  assert.equal(unsafe.position, 30);
  assert.equal(unsafe.canToggle, false);
  assert.equal(unsafe.playingElsewhere, true);
});

test('static wiring preserves CSP safety, showcase bindings, and plugin-ncm floating owner separation', () => {
  const headerHtml = fs.readFileSync('templates/modules/shell/header.html', 'utf8');
  const resolveHtml = fs.readFileSync('templates/modules/config/resolve.html', 'utf8');
  assert.ok(
    headerHtml.includes("ncmMenubarVisible != false and pluginFinder.available('plugin-ncm')"),
    'ncm menubar widget must guard on both ncmMenubarVisible and pluginFinder.available'
  );
  assert.match(resolveHtml, /ncmPlayerEnabled\s*=\s*\$\{v1Plugins\?\.music\?\.enabled\s*!=\s*false\}/, 'resolve.html must read plugins.music.enabled with default true');
  assert.match(resolveHtml, /ncmPlayerMode\s*=\s*\$\{rawNcmPlayerMode\s*==\s*'menubar'\s+or\s+rawNcmPlayerMode\s*==\s*'floating'\s*\?\s*rawNcmPlayerMode\s*:\s*'both'\}/, 'resolve.html must normalize plugins.music.player_mode to menubar|floating|both');
  assert.match(resolveHtml, /ncmMenubarVisible\s*=\s*\$\{ncmPlayerEnabled\s+and\s+ncmPlayerMode\s*!=\s*'floating'\}/, 'resolve.html must compute ncmMenubarVisible from enabled and player_mode');
  assert.match(resolveHtml, /ncmThemeOwnsFloating\s*=\s*\$\{ncmPlayerEnabled\s+and\s+ncmPlayerMode\s*==\s*'menubar'\}/, 'resolve.html must only claim floating ownership when player_mode is menubar');
  assert.ok(
    resolveHtml.includes("data-ncm-floating-owner=${ncmThemeOwnsFloating ? 'theme' : null}"),
    'body must conditionally emit data-ncm-floating-owner="theme" only when ncmThemeOwnsFloating is true'
  );
  const meta = headerHtml.split('class="menubar-ncm-meta"')[1].split('</div>')[0];
  assert.match(meta, /menubar-ncm-artist[\s\S]*x-show="trialHint \|\| memberHint"/);
  for (const [hint, label] of [['trialHint', '试听'], ['memberHint', '会员']]) {
    assert.ok(meta.includes(`:title="${hint}" :aria-label="${hint}">${label}</span>`));
  }
  assert.ok(meta.includes('x-show="visibleNote" x-text="visibleNote"'));
  assert.doesNotMatch(meta, /x-html|x-text="note"/);
  assert.ok(headerHtml.includes('data-ncm-player-controls'), 'ncm menubar controls must prevent floating vinyl collapse');
  assert.ok(!headerHtml.includes('data-ncm-floating-owner="theme"'), 'header.html must not unconditionally hijack plugin floating vinyl');
  assert.ok(headerHtml.includes('x-teleport="body"'), 'ncm liquid-glass popover must teleport to body to prevent glass-on-glass nesting');

  for (const tpl of ['templates/modules/bangumis-app/list.html', 'templates/modules/equipments-app/list.html']) {
    const content = fs.readFileSync(tpl, 'utf8');
    assert.ok(!/\bonerror\s*=/.test(content), `${tpl} must not use inline onerror= handlers`);
    assert.ok(content.includes('data-fallback-sibling="true"'), `${tpl} must wire CSP-safe data-fallback-sibling`);
  }

  const library = fs.readFileSync('templates/modules/docsme-app/content.html', 'utf8');
  assert.ok(library.includes('enable_3d_bookshelf != false'));
  assert.ok(library.includes("bookshelf ? 'book-card' : null"));
  assert.ok(fs.readFileSync('src/apps/douban/runtime.js', 'utf8').includes('data-showcase="book-card"'));

  for (const cssPath of [
    'src/design-system/primitives/primitives.css',
    'src/apps/reader/styles/post.css',
    'src/shell/desktop-shell/styles/desktop/menubar.css',
    'src/core/showcase/book-card.css'
  ]) {
    const css = fs.readFileSync(cssPath, 'utf8');
    assert.ok(!/transition\s*:\s*all\b/i.test(css), `${cssPath} must never use transition: all`);
  }

  // Menubar glass strip must live on sibling .menubar-backdrop so dropdowns & notification center
  // do not inherit a Backdrop Root or match .surface-liquid-glass .surface-liquid-glass.
  assert.ok(headerHtml.includes('class="menubar-backdrop surface-liquid-glass"'), 'menubar must render sibling .menubar-backdrop glass layer');
  assert.ok(!/class="menubar\s+surface-liquid-glass"/.test(headerHtml), '.menubar wrapper itself must not carry .surface-liquid-glass');
  assert.ok(headerHtml.includes('class="menubar-mobile-dropdown surface-liquid-glass sky-popover-menu"'), 'mobile dropdown must use .surface-liquid-glass');
  assert.ok(headerHtml.includes("'is-open': notificationCenterVisible"), 'notification center panel must toggle .is-open with notificationCenterVisible');

  // Zero inline onerror=/onload= across src/ and templates/modules/
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = `${dir}/${entry.name}`;
    return entry.isDirectory() ? walk(full) : [full];
  });
  const inlineOffenders = [];
  for (const file of [...walk('src'), ...walk('templates/modules')]) {
    if (!/\.(?:html|js|ts|svelte)$/.test(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    if (/\bon(?:error|load)\s*=\s*["']/.test(text)) inlineOffenders.push(file);
  }
  assert.deepEqual(inlineOffenders, [], `inline onerror=/onload= forbidden (use lazy-media delegation): ${inlineOffenders.join(', ')}`);
});

test('lazy-media handles data-fallback-src retry, grid sibling fallback, hide-on-error, and data-load-class', async () => {
  const { applyBrokenImageFallback, applyLoadedImageState } = await import(
    '../src/shell/desktop-shell/runtime/shared/lazy-media.js'
  );
  const loadedClasses = new Set();
  const okImg = {
    nodeType: 1,
    tagName: 'IMG',
    dataset: { loadClass: 'is-loaded' },
    classList: { add: (c) => loadedClasses.add(c) }
  };
  assert.equal(applyLoadedImageState(okImg), true);
  assert.equal(loadedClasses.has('is-loaded'), true);

  const sibling = { style: { display: 'none' } };
  const retryImg = {
    nodeType: 1,
    tagName: 'IMG',
    src: 'https://primary.invalid/a.jpg',
    dataset: {
      fallbackSrc: 'https://backup.invalid/b.jpg',
      fallbackSibling: 'true',
      fallbackSiblingDisplay: 'grid'
    },
    style: {},
    nextElementSibling: sibling,
    getAttribute: () => 'https://primary.invalid/a.jpg',
    closest: () => null,
    matches: () => false,
    hasAttribute: () => false
  };
  assert.equal(applyBrokenImageFallback(retryImg), true);
  assert.equal(retryImg.src, 'https://backup.invalid/b.jpg');
  assert.equal(retryImg.dataset.fallbackSrc, '');
  assert.equal(retryImg.style.display, undefined, 'first error must retry fallbackSrc before hiding');

  assert.equal(applyBrokenImageFallback(retryImg), true);
  assert.equal(retryImg.style.display, 'none');
  assert.equal(sibling.style.display, 'grid');

  const hideImg = {
    nodeType: 1,
    tagName: 'IMG',
    dataset: { hideOnError: 'true' },
    style: {},
    closest: () => null,
    matches: () => false,
    hasAttribute: () => false
  };
  assert.equal(applyBrokenImageFallback(hideImg), true);
  assert.equal(hideImg.style.display, 'none');
});

test('readShikiModuleSrc accepts same-origin shiki 1.5.2 module scripts and rejects cross-origin scripts', async () => {
  const { readShikiModuleSrc } = await import('../src/core/navigation/plugin-lifecycle.ts');
  const makeDoc = (srcs) => ({
    head: {
      querySelectorAll: () => srcs.map((s) => ({ getAttribute: () => s }))
    }
  });
  assert.equal(
    readShikiModuleSrc(makeDoc(['/plugins/shiki/assets/static/shiki-code.js?version=1.5.2'])),
    '/plugins/shiki/assets/static/shiki-code.js?version=1.5.2'
  );
  assert.equal(
    readShikiModuleSrc(makeDoc(['https://evil.example/plugins/shiki/assets/static/shiki-code.js'])),
    null
  );
  assert.equal(readShikiModuleSrc(makeDoc(['/other.js'])), null);
});

async function menubarFixture(t) {
  const { registerNcmMenubarPlayer } = await import('../src/shell/desktop-shell/runtime/desktop/ncm-menubar-player.js');
  const previous = { window: globalThis.window, document: globalThis.document };
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), { getElementById: () => null });
  const seeks = [];
  const ticks = [];
  let player;
  registerNcmMenubarPlayer({ data(_, create) { player = create(); } });
  player.$refs = {};
  player.$nextTick = fn => ticks.push(fn);
  player.init();
  t.after(() => {
    player.destroy();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  const snap = { track: { id: 'a', title: 'A' }, index: 0, duration: 90, position: 3, canSeek: true, phase: 'paused' };
  let emit;
  const api = Object.freeze({
    subscribe(fn) { emit = fn; fn(snap); return () => {}; },
    seek(value) { seeks.push(value); },
    play() { assert.fail('paused seek must not play'); },
    prepare() { assert.fail('paused seek must not prepare'); }
  });
  window.NcmThemePlayer = api;
  window.dispatchEvent(new Event('ncm:theme-player-ready'));
  return { player, emit, snap, ticks, seeks };
}

test('a pending scrub cannot cross tracks, queue entries or a lost seek capability', async t => {
  const { player, snap, emit, seeks } = await menubarFixture(t);
  const input = { target: { value: '18.2' } };
  for (const change of [{ track: { id: 'b', title: 'B' } }, { index: 1 }, { canSeek: false }, { duration: 0 }]) {
    emit(snap);
    player.handleScrubInput(input);
    emit({ ...snap, position: 4 });
    assert.equal(player.displayPosition, 18.2);
    emit({ ...snap, ...change });
    assert.equal(player.displayPosition, 3);
    emit(snap);
    const range = { value: '64' };
    player.handleScrubInput({ currentTarget: range, target: range });
    assert.equal(player.isScrubbing, false, 'the old drag may still emit input after the switch');
    assert.equal(Number(range.value), 3, 'keyboard steps start at the native thumb value');
    range.value = '64';
    player.handleScrubCommit({ currentTarget: range, target: range });
    assert.equal(Number(range.value), 3);
    assert.deepEqual(seeks, []);
  }
  player.handleScrubInput(input);
  player.handleScrubCommit(input);
  assert.deepEqual(seeks, [18.2]);
});

test('a replaced music subscription cannot update the new player', async t => {
  const { player, snap, emit } = await menubarFixture(t);
  player.attachPlayer(Object.freeze({ getSnapshot: () => ({ ...snap, position: 9 }) }));
  emit(snap);
  assert.equal(player.position, 9);
});

test('a queued open and late snapshot cannot outlive the music control', async t => {
  const { player, snap, emit, ticks } = await menubarFixture(t);
  player.openPopover();
  player.destroy();
  assert.equal(player.open, false);
  ticks.shift()();
  assert.equal(player._overlayHandle, null);
  emit({ ...snap, position: 12 });
  assert.equal(player.position, 3);
});

test('an unattached music panel cannot leave a phantom overlay', async t => {
  const { player, ticks } = await menubarFixture(t);
  player.openPopover();
  ticks.shift()();
  assert.equal(player.open, false);
  assert.equal(player._overlayHandle, null);
});

test('prefers window.NcmThemePlayer over window.MusicPlayer when both are present and falls back to queue.length when only MusicPlayer exists', async t => {
  const { normalizeNcmSnapshot, registerNcmMenubarPlayer } = await import('../src/shell/desktop-shell/runtime/desktop/ncm-menubar-player.js');
  const previous = { window: globalThis.window, document: globalThis.document };
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), { getElementById: () => null });
  const created = [];
  t.after(() => {
    for (const item of created) item.destroy();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });

  // Case 1: Both window.MusicPlayer and window.NcmThemePlayer exist -> NcmThemePlayer wins & ready === true
  window.MusicPlayer = Object.freeze({
    getState: () => ({ playing: false, currentTrack: null, queue: [] })
  });
  window.NcmThemePlayer = Object.freeze({
    getSnapshot: () => ({ track: { id: 't1', title: 'Theme Track' }, size: 3, canStep: true, phase: 'paused' })
  });
  let playerBoth;
  registerNcmMenubarPlayer({ data(_, create) { playerBoth = create(); } });
  playerBoth.$refs = {};
  playerBoth.$nextTick = () => {};
  playerBoth.init();
  created.push(playerBoth);
  assert.equal(playerBoth.ready, true, 'menubar player must be visible when NcmThemePlayer provides snapshot');
  assert.equal(playerBoth.title, 'Theme Track');
  assert.equal(playerBoth.size, 3);

  // Case 2: Only window.MusicPlayer exists without size -> normalizeNcmSnapshot derives size from queue.length
  const fallbackSnap = normalizeNcmSnapshot({
    playing: false,
    currentTrack: null,
    queue: [{ id: '1', title: 'Song' }]
  });
  assert.equal(fallbackSnap.size, 1, 'queue.length must populate size when raw.size is absent');

  delete window.NcmThemePlayer;
  window.MusicPlayer = Object.freeze({
    getState: () => ({ playing: false, currentTrack: null, queue: [{ id: '1', title: 'Song' }] })
  });
  let playerFallback;
  registerNcmMenubarPlayer({ data(_, create) { playerFallback = create(); } });
  playerFallback.$refs = {};
  playerFallback.$nextTick = () => {};
  playerFallback.init();
  created.push(playerFallback);
  assert.equal(playerFallback.size, 1);
  assert.equal(playerFallback.ready, true, 'menubar player must stay visible when MusicPlayer queue is non-empty');
});
