import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const previousIntersectionObserver = Object.getOwnPropertyDescriptor(globalThis, 'IntersectionObserver');
const observers = [];

class FakeIntersectionObserver {
  constructor(callback, options) {
    this.callback = callback;
    this.options = options;
    this.observed = new Set();
    this.observeCalls = 0;
    this.unobserveCalls = 0;
    this.disconnectCalls = 0;
    observers.push(this);
  }

  observe(section) {
    this.observeCalls += 1;
    this.observed.add(section);
  }

  unobserve(section) {
    this.unobserveCalls += 1;
    this.observed.delete(section);
  }

  disconnect() {
    this.disconnectCalls += 1;
    this.observed.clear();
  }

  trigger(entries) {
    this.callback(entries);
  }
}

function setIntersectionObserver(value) {
  Object.defineProperty(globalThis, 'IntersectionObserver', {
    value,
    configurable: true,
    writable: true
  });
}

function createSection(name) {
  const hidden = {
    present: true,
    style: { display: 'none' },
    removeAttribute(attribute) {
      assert.equal(attribute, 'data-comment-hidden');
      this.present = false;
    }
  };
  return {
    name,
    isConnected: true,
    hidden,
    matches(selector) {
      return selector === '[data-lazy-comment]';
    },
    querySelector(selector) {
      if (selector === 'template[data-comment-template]') return null;
      if (selector === '[data-comment-hidden]') return hidden.present ? hidden : null;
      return null;
    }
  };
}

function createRoot(sections = []) {
  return {
    matches() {
      return false;
    },
    querySelectorAll(selector) {
      assert.equal(selector, '[data-lazy-comment]');
      return sections;
    },
    contains(section) {
      return sections.includes(section);
    }
  };
}

try {
  setIntersectionObserver(FakeIntersectionObserver);
  const lazyCommentUrl = pathToFileURL(
    path.join(root, 'src/shell/desktop-shell/runtime/shared/lazy-comment.js')
  );
  const { disposeLazyComments, initLazyComments } = await import(
    `${lazyCommentUrl.href}?contract=lazy-comment-lifecycle`
  );

  const rootOneSection = createSection('root-one');
  const rootTwoSection = createSection('root-two');
  const rootOne = createRoot([rootOneSection]);
  const rootTwo = createRoot([rootTwoSection]);

  initLazyComments(rootOne);
  initLazyComments(rootOne);
  initLazyComments(rootTwo);

  assert.equal(observers.length, 1, '共享观察器只允许创建一次');
  assert.deepEqual(observers[0].options, { rootMargin: '400px 0px' });
  assert.equal(observers[0].observeCalls, 2, '重复初始化不得重复 observe 同一评论区');
  assert.equal(observers[0].observed.has(rootOneSection), true);
  assert.equal(observers[0].observed.has(rootTwoSection), true);

  disposeLazyComments(rootOne);
  assert.equal(observers[0].observed.has(rootOneSection), false, '页面释放必须解除本页评论观察');
  assert.equal(observers[0].observed.has(rootTwoSection), true, '页面释放不得影响其他 root');
  assert.equal(observers[0].disconnectCalls, 0, '仍有观察目标时不得断开共享观察器');

  observers[0].trigger([{ isIntersecting: true, target: rootTwoSection }]);
  assert.equal(rootTwoSection.hidden.present, false, '进入视口后必须显示评论内容');
  assert.equal(rootTwoSection.hidden.style.display, '');
  assert.equal(observers[0].observed.size, 0);
  assert.equal(observers[0].disconnectCalls, 1, '最后一个目标结束后必须 disconnect');

  initLazyComments(rootTwo);
  assert.equal(observers.length, 1, '已显示评论不得重新创建观察器');

  const disconnectedSection = createSection('disconnected');
  initLazyComments(createRoot([disconnectedSection]));
  assert.equal(observers.length, 2, '观察集合清空后允许创建新观察器');
  disconnectedSection.isConnected = false;
  disposeLazyComments(createRoot([]));
  assert.equal(observers[1].observed.size, 0, 'dispose 必须顺带清理断连评论节点');
  assert.equal(observers[1].disconnectCalls, 1);

  const previousWindow = globalThis.window;
  try {
    const visit = suffix => { globalThis.window = { location: new URL(suffix, 'https://example.test/post') }; };
    for (const suffix of ['#halo-comment', '?comment-page=2', '?comment-page=2#halo-comment=abc&reply=r', '#halo-comment=abc']) {
      visit(suffix);
      const section = createSection(suffix);
      const before = observers.length;
      initLazyComments(createRoot([section]), { reason: 'initial-load' });
      assert.equal(section.hidden.present, false);
      assert.equal(section.hidden.style.display, '');
      initLazyComments(createRoot([section]));
      assert.equal(observers.length, before);
    }
    for (const suffix of ['?comment-page=0', '?comment-page=2&comment-page=3', '?comment-page=x', '#halo-comment=']) {
      visit(suffix);
      const section = createSection(suffix);
      const owner = createRoot([section]);
      initLazyComments(owner);
      const observer = observers.at(-1);
      assert.ok(observer.observed.has(section));
      assert.equal(section.hidden.present, true);
      visit('?comment-page=2');
      initLazyComments(owner);
      assert.equal(section.hidden.present, false);
      assert.equal(observer.observed.size, 0);
      section.hidden.present = true;
      observer.trigger([{ isIntersecting: true, target: section }]);
      assert.equal(section.hidden.present, true, '迟到的回调不得再挂载');
    }
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }

  setIntersectionObserver(undefined);
  const fallbackSection = createSection('fallback');
  initLazyComments(createRoot([fallbackSection]));
  assert.equal(fallbackSection.hidden.present, false, '无 IntersectionObserver 时必须立即显示评论');
  assert.equal(fallbackSection.hidden.style.display, '');

  const pageAppSource = fs.readFileSync(
    path.join(root, 'src/shell/desktop-shell/runtime/shared/page-app.js'),
    'utf8'
  );
  assert.match(pageAppSource, /import \{ disposeLazyComments, initLazyComments \} from '\.\/lazy-comment\.js';/);
  assert.match(
    pageAppSource,
    /registry\.activeApp = null;[\s\S]*?runAllLifecycleSteps\([\s\S]*?\(\) => disposeLazyImages\(activeApp\.root \|\| document\),[\s\S]*?\(\) => disposeLazyComments\(activeApp\.root \|\| document\)/,
    '页面销毁必须先释放归属，并独立尝试图片与评论观察器清理'
  );

  console.log('lazy comment lifecycle contract passed');
} finally {
  if (previousIntersectionObserver) {
    Object.defineProperty(globalThis, 'IntersectionObserver', previousIntersectionObserver);
  } else {
    delete globalThis.IntersectionObserver;
  }
}
