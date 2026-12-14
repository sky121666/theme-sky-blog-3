import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

import { renderClockWidget } from '../src/widgets/shared/clock-calendar.js';

// Keep the production runtime intact; control only its renderer loading boundary.
const loaderUrl = new URL('../src/widgets/loaders.js', import.meta.url).href;
const fixtureUrl = `data:text/javascript,${encodeURIComponent(`
  export const requests = [];
  export function loadWidgetRenderer(type) {
    return new Promise((resolve, reject) => requests.push({ type, resolve, reject }));
  }
`)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (new URL(specifier, context.parentURL).href === loaderUrl) {
      return { url: fixtureUrl, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  }
});
const { ensureWidgetRendererRuntime } = await import('../src/shell/desktop-shell/runtime/widgets/render-runtime.js');
const { requests } = await import(fixtureUrl);
hooks.deregister();

function host() {
  const events = [];
  return {
    widgetsDisposed: false,
    widgetRenderers: {}, widgetRendererPromises: {},
    widgetRendererErrors: { clock: 'previous error' }, widgetRenderVersions: { clock: 4 },
    _widgetHtmlCache: new Map([['existing', '<p>cached</p>']]), events,
    onWidgetRendererReady: (type) => events.push(['ready', type]),
    onWidgetRendererError: (type, error) => events.push(['error', type, error.message])
  };
}

function assertDisposedState(state) {
  assert.deepEqual(state.events, []);
  assert.deepEqual(state.widgetRenderers, {});
  assert.deepEqual(state.widgetRendererErrors, { clock: 'previous error' });
  assert.deepEqual(state.widgetRenderVersions, { clock: 4 });
  assert.deepEqual([...state._widgetHtmlCache], [['existing', '<p>cached</p>']]);
  assert.deepEqual(state.widgetRendererPromises, {});
}

test('disposed host ignores a renderer that resolves after destruction', async () => {
  const state = host();
  const result = ensureWidgetRendererRuntime(state, 'clock');
  state.widgetsDisposed = true;
  requests.at(-1).resolve(() => '<p>clock</p>');
  assert.equal(await result, null);
  assertDisposedState(state);
});

test('disposed host ignores a renderer that rejects after destruction', async () => {
  const state = host();
  const result = ensureWidgetRendererRuntime(state, 'clock');
  state.widgetsDisposed = true;
  requests.at(-1).reject(new Error('late failure'));
  assert.equal(await result, null);
  assertDisposedState(state);
});

test('already disposed host returns null before reading a cached renderer or starting a load', async () => {
  const state = host();
  const renderer = () => 'cached';
  state.widgetRenderers.clock = renderer;
  state.widgetsDisposed = true;
  const count = requests.length;
  assert.equal(await ensureWidgetRendererRuntime(state, 'clock'), null);
  assert.equal(await ensureWidgetRendererRuntime(state, 'weather'), null);
  assert.equal(requests.length, count);
  assert.deepEqual(state.widgetRendererPromises, {});
  assert.deepEqual(state.events, []);
});

test('live host merges same-type requests, caches success and keeps different types independent', async () => {
  const state = host();
  const count = requests.length;
  const first = ensureWidgetRendererRuntime(state, ' clock ');
  const second = ensureWidgetRendererRuntime(state, 'clock');
  const weather = ensureWidgetRendererRuntime(state, 'weather');
  assert.equal(requests.length, count + 2);
  assert.deepEqual(requests.slice(count).map((request) => request.type), ['clock', 'weather']);
  const clockRenderer = () => 'clock';
  const weatherRenderer = () => 'weather';
  requests[count + 1].resolve(weatherRenderer);
  assert.equal(await weather, weatherRenderer);
  assert.equal(state.widgetRenderers.clock, undefined);
  requests[count].resolve(clockRenderer);
  assert.deepEqual(await Promise.all([first, second]), [clockRenderer, clockRenderer]);
  assert.equal(state.widgetRenderVersions.clock, 5);
  assert.equal(state.widgetRenderVersions.weather, 1);
  assert.deepEqual(state.widgetRendererErrors, {});
  assert.deepEqual(state.events, [['ready', 'weather'], ['ready', 'clock']]);
  assert.deepEqual(state.widgetRendererPromises, {});
  assert.equal(await ensureWidgetRendererRuntime(state, 'clock'), clockRenderer);
  assert.equal(requests.length, count + 2);
});

test('live host reports load failure and permits a successful retry', async () => {
  const state = host();
  const failed = ensureWidgetRendererRuntime(state, 'clock');
  requests.at(-1).reject(new Error('resource unavailable'));
  assert.equal(await failed, null);
  assert.equal(state.widgetRendererErrors.clock, 'resource unavailable');
  assert.equal(state.widgetRenderVersions.clock, 5);
  assert.deepEqual(state.events, [['error', 'clock', 'resource unavailable']]);
  assert.deepEqual(state.widgetRendererPromises, {});
  const retry = ensureWidgetRendererRuntime(state, 'clock');
  const renderer = () => 'recovered';
  requests.at(-1).resolve(renderer);
  assert.equal(await retry, renderer);
  assert.deepEqual(state.widgetRendererErrors, {});
  assert.equal(state.widgetRenderVersions.clock, 6);
  assert.deepEqual(state.events, [['error', 'clock', 'resource unavailable'], ['ready', 'clock']]);
  assert.deepEqual(state.widgetRendererPromises, {});
});

// A system, extension or screenshot tool may resolve the clock animation to `none`.
// The hand then falls back to static CSS, so the static angle must reuse the single
// `transform-origin` center instead of rotating a second time around (50 50).
const clockBaseCss = readFileSync(new URL('../src/shell/desktop-shell/styles/widgets/base.css', import.meta.url), 'utf8');
const clockHandClasses = ['is-hour', 'is-minute', 'is-second'];

function clockHandMarkup(handClass) {
  const now = new Date(2024, 0, 1, 3, 30, 15, 500);
  const line = renderClockWidget({ now })
    .split('\n')
    .find((candidate) => candidate.includes(`desktop-widget-clock-hand ${handClass}`));
  assert.ok(line, `clock widget must render the ${handClass} hand`);
  return line;
}

test('clock hands keep one rotation center when CSS animation is unavailable', () => {
  clockHandClasses.forEach((handClass) => {
    const line = clockHandMarkup(handClass);
    const nativeAngle = line.match(/transform="rotate\(([\d.]+) 50 50\)"/);
    assert.ok(nativeAngle, `${handClass} must keep the native SVG static angle around (50 50) so markup stays correct without CSS`);
    const staticAngle = line.match(/--desktop-clock-angle:([\d.]+)deg/);
    assert.ok(staticAngle, `${handClass} must seed the CSS static angle that applies when animation resolves to none`);
    assert.equal(
      Number(staticAngle[1]), Number(nativeAngle[1]),
      `${handClass} CSS static angle must equal the native SVG angle; a different angle means the hand pivots about a second center`
    );
    assert.match(
      line, /--desktop-clock-duration:[\d.]+s;--desktop-clock-delay:-[\d.]+s/,
      `${handClass} must keep the wall-clock-seeded negative delay so running time stays aligned`
    );
  });
});

test('clock hand CSS reuses the animation origin for its static fallback', () => {
  const ruleStart = clockBaseCss.indexOf('.desktop-widget-clock-hand {');
  assert.ok(ruleStart >= 0, 'clock hand rule must exist');
  const block = clockBaseCss.slice(ruleStart + '.desktop-widget-clock-hand {'.length);
  const rule = block.slice(0, block.indexOf('}'));
  const staticTransform = rule.match(/(?:^|\n)\s*transform:\s*([^;]+);/);
  assert.ok(staticTransform, 'the hand rule must declare a static transform so animation:none keeps the wall-clock angle');
  assert.equal(
    staticTransform[1].trim(), 'rotate(var(--desktop-clock-angle, 0deg))',
    'the static transform must not carry its own rotation center; transform-origin is the only center'
  );
  assert.match(rule, /transform-box:\s*view-box;/);
  assert.match(rule, /transform-origin:\s*50px 50px;/);
  assert.match(rule, /animation-name:\s*desktop-widget-clock-rotate;/);
  assert.match(rule, /animation-duration:\s*var\(--desktop-clock-duration\);/);
  assert.match(rule, /animation-delay:\s*var\(--desktop-clock-delay\);/);
  const keyframes = clockBaseCss.match(/@keyframes desktop-widget-clock-rotate \{([\s\S]*?)\n\}/);
  assert.ok(keyframes, 'the clock rotation keyframes must stay in place for normal running');
  assert.match(keyframes[1], /from \{ transform: rotate\(0deg\); \}/);
  assert.match(keyframes[1], /to \{ transform: rotate\(360deg\); \}/);
  assert.match(
    clockBaseCss, /\.desktop-widget-clock-hand\.is-second \{[\s\S]*?animation-timing-function:\s*steps\(60, end\);/,
    'the second hand must keep its stepped timing'
  );
});
