// Offline only. No Console, Halo account or network access required.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { buildGroupHeaderNodes } from '../src/config-schema/formkit-helpers.ts';
import { assertCurrentBuild } from './lib/build-identity.mjs';
import { chromium } from 'playwright';
import { WALLPAPER_PRESET_OPTIONS as presets } from '../src/config-schema/wallpaper-presets.ts';

const output = process.env.WALLPAPER_OUTPUT;
if (output) await mkdir(output, { recursive: true });
assertCurrentBuild();
const ui = JSON.parse(await readFile('ui-plugin/dist/ui-plugin.json', 'utf8'));
const visual = await build({
  entryPoints: ['src/console/settings-visual.ts'], bundle: true, write: false, globalName: 'visual',
});
const browser = await chromium.launch();
try {
  const template = await readFile('templates/modules/shell/settings/wallpaper.html', 'utf8');
  assert.ok(template.includes(':data-wallpaper="$store.themeSettings.previewWallpaperPreset()"'));
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(4000);
  const options = presets.map(({ label }) => `<button type="button" role="radio">${label}</button>`).join('');
  const [style] = buildGroupHeaderNodes({ segmentsId: 'fixture', segments: [], label: '', defaultValue: '' });
  const fixture = `<!doctype html><meta charset="utf-8"><style>${style.children}</style>
    <form><div class="sky-setting-segments"></div><div data-sky-wallpaper-preview></div><label><input type="checkbox" checked>动态光影</label>
    <div class="sky-host-visual_background_preset formkit-outer"><div>
      <label class="formkit-label">内置墙纸</label>
      <div role="radiogroup" style="display:grid;grid-template-columns:repeat(3,1fr)">${options}</div>
    </div><div role="alert">校验消息</div></div></form>`;
  if (output) await writeFile(output + '/fixture.html', fixture);
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: fixture });
    if (presets.some(item => [item.image, item.render].includes(path)))
      return route.fulfill({ path: path.replace('/themes/theme-sky-blog-3/', 'templates/') });
    return route.abort();
  });
  await page.goto('http://wallpaper.invalid/');
  await page.addStyleTag({ path: 'ui-plugin/dist/' + ui.style });
  await page.addScriptTag({ content: visual.outputFiles[0].text });
  await page.evaluate(() => {
    const listeners = new Map();
    window.writes = [];
    window.bg = { mode: 'preset', flow: true, preset: 'sonoma-sunset' };
    window.sync = () => listeners.forEach(fn => fn());
    const group = {
      value: bg,
      on(event, fn) { listeners.set(event, fn); return event; },
      off(event) { listeners.delete(event); },
    };
    const node = {
      get value() { return bg.preset; },
      input(value) { writes.push(value); bg.preset = value; sync(); },
    };
    window.host = document.querySelector('.formkit-outer');
    window.mount = () => visual.mountVisualSettingsPolish(document.querySelector('form'), id =>
      id === 'visual_background_group' ? group : id === 'visual_background_preset' ? node : undefined);
  });
  const groups = page.getByRole('radiogroup');
  const radios = page.getByRole('radio');
  const checkGroup = async () => {
    assert.equal(await groups.count(), 1);
    assert.equal(await page.locator('[role=radiogroup]:visible').count(), 1);
    assert.equal(await radios.count(), 8);
    assert.equal(await page.getByRole('alert').isVisible(), true);
    assert.equal(await page.getByRole('checkbox').isVisible(), true);
    assert.equal(await page.locator('.formkit-label').isVisible(), true);
  };
  await checkGroup();
  if (output) await page.screenshot({ path: output + '/native.png' });
  await radios.first().focus();
  await page.evaluate(() => { window.dispose = mount(); });
  await checkGroup();
  const selected = page.locator('[role=radio][aria-checked=true]:focus');
  assert.equal(await selected.textContent(), '晚霞流光');
  assert.equal(await groups.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length), 4);
  if (output) await page.screenshot({ path: output + '/console.png' });
  await radios.nth(5).press('ArrowRight');
  assert.equal(await selected.textContent(), '极光冰川');
  await radios.nth(1).click();
  assert.deepEqual(await page.evaluate(() => writes), ['deep-sea', 'tahoe-blue']);
  await page.evaluate(() => { host.remove(); bg.mode = 'solid'; sync(); });
  assert.equal(await groups.count(), 0);
  const stage = page.locator('.sky-wallpaper-stage');
  for (const mode of ['solid', 'image']) {
    await page.evaluate(mode => { bg.mode = mode; sync(); }, mode);
    assert.equal(await stage.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
  }
  await page.evaluate(() => { bg.mode = 'preset'; sync(); document.querySelector('form').append(host); });
  await checkGroup();
  assert.equal(await page.locator('[aria-checked=true]').textContent(), '液态湖光');
  await page.evaluate(() => dispose());
  await checkGroup();
  assert.equal(await page.locator('[data-sky-native-choice]').count(), 0);
  await page.evaluate(() => { window.dispose = mount(); });
  await checkGroup();

  async function capture(locator, name, time) {
    await locator.evaluate(async (el, time) => {
      const animations = el.getAnimations({ subtree: true });
      for (const animation of animations) { animation.pause(); animation.currentTime = time; }
      await Promise.all(animations.map(a => a.ready));
    }, time);
    const shot = await locator.screenshot();
    if (output) await writeFile(`${output}/${name}-${time}.png`, shot);
    return shot.toString('base64');
  }
  async function compare(locator, name, moving) {
    const count = await locator.evaluate(el => el.getAnimations({ subtree: true }).length);
    assert.equal(count, moving ? 2 : 0, name);
    const first = await capture(locator, name, 0);
    const second = await capture(locator, name, 1500);
    const fraction = await page.evaluate(async shots => {
      const pixels = await Promise.all(shots.map(async data => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + data;
        await img.decode();
        const canvas = new OffscreenCanvas(img.width, img.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, img.width, img.height).data;
      }));
      let changed = 0;
      for (let i = 0; i < pixels[0].length; i += 4) {
        for (let c = i; c < i + 3; c++) {
          if (Math.abs(pixels[0][c] - pixels[1][c]) >= 10) { changed++; break; }
        }
      }
      return changed * 4 / pixels[0].length;
    }, [first, second]);
    console.log(name, (fraction * 100).toFixed(2) + '%');
    if (moving) assert.ok(fraction > .02 && fraction < .5, name);
    else assert.equal(first === second, true, name);
  }
  for (const { value } of presets) {
    await page.locator(`[data-mode="${value}"]`).click();
    await compare(stage, 'console-' + value, true);
  }
  await page.evaluate(() => { bg.flow = false; sync(); });
  await compare(stage, 'console-off', false);
  await page.evaluate(() => { dispose(); document.body.innerHTML = '<div class="desktop-wallpaper"></div>'; });
  await page.addStyleTag({ path: 'templates/assets/css/shell-core/index.css' });
  const layer = page.locator('.desktop-wallpaper');
  for (const { value, image } of presets) {
    await page.evaluate(async ({ value, image }) => {
      const img = new Image();
      img.src = image;
      document.body.className = 'w-screen h-screen relative wallpaper-flow wallpaper-' + value;
      await img.decode();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await Promise.all(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished));
      if (document.body.offsetHeight !== innerHeight || !getComputedStyle(document.body).backgroundImage.includes(image))
        throw new Error('Missing desktop still image: ' + value);
    }, { value, image });
    await compare(layer, 'desktop-' + value, true);
  }
  await page.addStyleTag({ path: 'templates/assets/css/apps/auth/index.css' });
  await page.evaluate(() => {
    document.body.classList.remove('w-screen', 'h-screen', 'relative');
    document.body.classList.add('auth-gateway-page', 'auth-gateway-page--lockscreen');
    document.documentElement.classList.add('dark');
  });
  assert.ok(await page.locator('body').evaluate(el => el.offsetHeight >= innerHeight && getComputedStyle(el).backgroundImage.includes('graphite-night')));
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter(a => a instanceof CSSTransition).map(a => a.finished)));
  await compare(layer, 'gateway-dark', true);
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<div class="theme-settings-wallpaper-current is-flowing" style="position:relative;overflow:hidden;width:200px;height:125px;z-index:1"><img style="width:100%;height:100%;object-fit:cover" alt=""></div>');
  });
  const draft = page.locator('.theme-settings-wallpaper-current');
  const desktopScene = await layer.evaluate(el => getComputedStyle(el, '::before').backgroundImage);
  let previous = desktopScene;
  for (const value of ['sonoma-sunset', 'deep-sea']) {
    await draft.evaluate(async (el, { value, render }) => {
      el.dataset.wallpaper = value;
      const img = el.querySelector('img');
      img.src = render;
      await img.decode();
    }, presets.find(item => item.value === value));
    const scene = await draft.evaluate(el => getComputedStyle(el, '::before').backgroundImage);
    assert.notEqual(scene, previous);
    assert.notEqual(scene, desktopScene);
    previous = scene;
    await compare(draft, 'draft-' + value, true);
  }
  await page.evaluate(() => {
    document.documentElement.dataset.windowInteracting = 'true';
  });
  for (const target of [layer, draft])
    assert.equal(await target.evaluate(el => getComputedStyle(el, '::after').animationPlayState), 'paused');
  await page.evaluate(() => {
    delete document.documentElement.dataset.windowInteracting;
    document.body.classList.remove('wallpaper-flow');
  });
  assert.equal(await layer.isVisible(), false);
  await page.evaluate(() => document.body.classList.add('wallpaper-flow'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await layer.isVisible(), false);
  await compare(draft, 'draft-reduced', false);
} finally {
  await browser.close();
}
