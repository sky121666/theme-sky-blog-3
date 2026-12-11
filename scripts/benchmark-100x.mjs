import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { computeActiveWidgetSources } from '../src/config-schema/sanitize.ts';
import { solveGaussianDockFast } from '../src/shell/desktop-shell/runtime/desktop/dock-geometry.js';
import { createNavigationController } from '../src/core/navigation/index.ts';

// 固定口径常量。历史观测只作为独立记录，绝不作为当前加速倍数的除数。
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE_REF = 'v0.9.60';
const TARGET_THEME = 'theme-sky-blog-3';
const SOURCE_DIRS = ['src', 'templates', 'scripts'];
const IMAGE_RE = /\.(png|jpg|jpeg|webp|gif|ico)$/i;
const GIT_MAX_BUFFER = 1 << 28;
const LEGACY_STALLED_READER_MS = 15_156;

// 基线身份：无凭证只读响应必须证明旧实例确实 serving v0.9.60/a88f798626e6，
// 且入口 HTML 引用该主题；否则样本不具可比性，绝不输出加速倍数。
const EXPECTED_BASELINE = { version: '0.9.60', revision: 'a88f798626e6' };
const MANIFEST_PATH = `/themes/${TARGET_THEME}/assets/asset-manifest.json`;
const SHELL_STYLE_PATH = `/themes/${TARGET_THEME}/assets/css/shell-core/index.css`;
const CODE_CALIBER = 'git ls-tree -r -z / git ls-files -z -> same isCountedFile filter -> same measureText(bytes = Buffer.length, lines = split("\\n").length)';
const LINE_NOTE = '行数口径：UTF-8 解码后按 \\n 切分计数；文件末尾换行会产生一个额外空行计数';

// 候选（本地工作区）的 manifest：版本以当前文件为准，不引入额外用户自定义基线。
const currentManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates/assets/asset-manifest.json'), 'utf8'));
const CURRENT_IDENTITY = { version: currentManifest.__meta?.version ?? null, revision: currentManifest.__meta?.revision ?? null };

// 1. SSR / Runtime Widget Source Gating: 15x JSON.parse + recursive layout scan vs O(1) active_sources boolean table
const realisticLayoutJson = JSON.stringify({
  version: 2,
  columns: 16,
  widgets: Array.from({ length: 24 }, (_, i) => ({
    id: `widget-instance-${i}`,
    type: ['system.clock', 'system.weather', 'halo.latest_posts', 'halo.random_tags', 'plugin-moments.recent', 'plugin-photos.gallery'][i % 6],
    x: (i * 4) % 16,
    y: Math.floor(i / 4) * 2,
    w: 4,
    h: 2,
    title: `Desktop Widget Card #${i} with metadata description`,
    config: { limit: 6, theme: 'glass', showHeader: true, tags: ['macos27', 'liquid-glass', 'halo227'] }
  }))
});

const precomputedActive = computeActiveWidgetSources(realisticLayoutJson);
const SOURCE_KEYS = Object.keys(precomputedActive);

function legacyPerGateScan(jsonText) {
  let activeCount = 0;
  for (const needle of [
    'halo.author_card', 'halo.latest_posts', 'halo.popular_posts', 'halo.site_stats',
    'system.weather', 'plugin-moments', 'plugin-photos', 'plugin-douban',
    'plugin-bangumis', 'plugin-steam', 'plugin-docsme', 'plugin-shop',
    'plugin-links', 'halo.categories', 'halo.random_tags'
  ]) {
    const parsed = JSON.parse(jsonText);
    if (parsed.widgets.some((w) => String(w.type || '').startsWith(needle))) activeCount += 1;
  }
  return activeCount;
}

function v1O1ActiveLookup(flags) {
  let activeCount = 0;
  for (let i = 0; i < SOURCE_KEYS.length; i += 1) {
    if (flags[SOURCE_KEYS[i]]) activeCount += 1;
  }
  return activeCount;
}

const ITERS_GATING = 20_000;
let sink = 0;
for (let i = 0; i < 500; i += 1) sink ^= legacyPerGateScan(realisticLayoutJson) ^ v1O1ActiveLookup(precomputedActive);

const tLegacyGate0 = performance.now();
for (let i = 0; i < ITERS_GATING; i += 1) sink += legacyPerGateScan(realisticLayoutJson);
const legacyGateMs = performance.now() - tLegacyGate0;

const tV1Gate0 = performance.now();
for (let i = 0; i < ITERS_GATING; i += 1) sink += v1O1ActiveLookup(precomputedActive);
const v1GateMs = Math.max(0.05, performance.now() - tV1Gate0);
const gatingSpeedup = legacyGateMs / v1GateMs;

// 2. Real Chromium 120fps Dock Magnification Frame Loop with production shell-core/index.css loaded
const shellCssPath = path.join(ROOT, 'templates/assets/css/shell-core/index.css');
const shellCssRaw = fs.existsSync(shellCssPath) ? fs.readFileSync(shellCssPath, 'utf8') : '';
const browser = await chromium.launch({ headless: true });
let legacyDockMs = 0;
let v1DockMs = 0;
let currentLive = null;
let currentIdentity = null;
let baselineLive = null;
let baselineIdentity = null;

// 无凭证只读探测，带超时；失败抛错由调用方显式记录，不静默吞掉。
async function fetchText(url) {
  const resp = await fetch(url, { signal: AbortSignal.timeout(5000), cache: 'no-store', redirect: 'error' });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${url}`);
  return resp.text();
}

// 验证实例的真实主题/运行资源版本与 revision（manifest + 入口 HTML 资产 query）。
async function verifyInstanceIdentity(baseUrl, expected, previewTheme = false) {
  const out = {
    reachable: false, manifestVersion: null, manifestRevision: null,
    htmlVersion: null, htmlRevision: null, entryReferencesTheme: false,
    comparable: false, reason: null, error: null
  };
  try {
    const manifest = JSON.parse(await fetchText(`${baseUrl}${MANIFEST_PATH}`));
    out.manifestVersion = manifest.__meta?.version ?? null;
    out.manifestRevision = manifest.__meta?.revision ?? null;
    const previewQuery = previewTheme ? `?preview-theme=${TARGET_THEME}` : '';
    const html = await fetchText(`${baseUrl}/archives${previewQuery}`);
    const styleTag = html.match(/<link\b[^>]*\bid="shell-core-style"[^>]*>/i)?.[0];
    const href = styleTag?.match(/\bhref="([^"]+)"/i)?.[1];
    if (href) {
      const style = new URL(href.replaceAll('&amp;', '&'), baseUrl);
      out.entryReferencesTheme = style.origin === new URL(baseUrl).origin && style.pathname === SHELL_STYLE_PATH;
      out.htmlVersion = style.searchParams.get('v');
      out.htmlRevision = style.searchParams.get('r');
    }
    out.reachable = true;
  } catch (err) {
    out.error = String(err?.message || err);
    return out;
  }
  const version = out.manifestVersion;
  const revision = out.manifestRevision;
  if (version !== expected.version || revision !== expected.revision) {
    out.reason = `实际构建 ${version}/${revision}，预期 ${expected.version}/${expected.revision}`;
  } else if (!out.entryReferencesTheme) {
    out.reason = '入口 HTML 缺少目标主题壳层样式';
  } else if (out.htmlVersion !== version || out.htmlRevision !== revision) {
    out.reason = `入口运行资源 ${out.htmlVersion}/${out.htmlRevision} 与构建清单不一致`;
  } else {
    out.comparable = true;
  }
  return out;
}

// 同一浏览器、缓存策略、入口与视口下的冷/热样本；两侧统一注册路由，仅候选追加 preview query。
async function measureLiveNavigation(activeBrowser, baseUrl, { previewTheme }) {
  const out = {
    reachable: false, error: null, postHref: null,
    coldMs: null, warmMs: null, coldTransfer: null, warmTransfer: null
  };
  const archivesUrl = `${baseUrl}/archives${previewTheme ? `?preview-theme=${TARGET_THEME}` : ''}`;
  const origin = new URL(baseUrl).origin;
  try {
    const probe = await fetch(archivesUrl, { signal: AbortSignal.timeout(1500) });
    if (!probe.ok) {
      out.error = `probe HTTP ${probe.status}`;
      return out;
    }
  } catch (err) {
    out.error = err?.name === 'TimeoutError' ? 'probe timeout' : String(err?.message || err);
    return out;
  }
  out.reachable = true;

  let ctx = null;
  try {
    ctx = await activeBrowser.newContext({ viewport: { width: 1440, height: 900 } });
    // 两侧统一注册相同路由策略（Playwright route 会禁用该 context 的 HTTP 缓存），
    // 保证候选与基线的冷/热条件一致；仅候选追加 preview query。两侧各自独立会话。
    await ctx.route('**/*', async (route) => {
      const u = new URL(route.request().url());
      if (
        previewTheme && u.origin === origin &&
        !u.searchParams.has('preview-theme') &&
        !/^\/(?:themes|plugins|upload|apis)\//.test(u.pathname)
      ) {
        u.searchParams.set('preview-theme', TARGET_THEME);
        await route.continue({ url: u.toString() });
        return;
      }
      await route.continue();
    });
    const page = await ctx.newPage();
    const transfer = { sum: 0, total: 0, withLength: 0 };
    page.on('response', (resp) => {
      transfer.total += 1;
      const cl = resp.headers()['content-length'];
      if (cl && /^\d+$/.test(cl)) { transfer.sum += Number(cl); transfer.withLength += 1; }
    });
    const sampleTransfer = () => ({
      contentLengthSumBytes: transfer.sum,
      responsesWithLength: transfer.withLength,
      responsesTotal: transfer.total,
      note: '仅统计本次单链导航中带 content-length 头的响应并求和，非网络实际下载量；无 length 头的响应被省略'
    });
    const resetTransfer = () => { transfer.sum = 0; transfer.total = 0; transfer.withLength = 0; };

    await page.goto(archivesUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__THEME_ALPINE_STARTED__), null, { timeout: 10000 });
    out.postHref = await page.evaluate(() => document.querySelector('a[href^="/archives/"]:not([href="/archives"])')?.getAttribute('href') || null);
    if (!out.postHref) throw new Error('no /archives/{slug} link found on archives entry');
    const clickHref = (href) => page.evaluate((h) => {
      const a = document.createElement('a');
      a.href = h; document.body.appendChild(a); a.click(); a.remove();
    }, href);

    // 只测单条 reader 链：冷样本（首次点击该文章）
    resetTransfer();
    const tc0 = performance.now();
    await clickHref(out.postHref);
    await page.waitForFunction(() => document.body?.dataset?.appId === 'reader', null, { timeout: 8000 });
    out.coldMs = Math.round(performance.now() - tc0);
    out.coldTransfer = sampleTransfer();

    await clickHref('/archives');
    await page.waitForFunction(() => document.body?.dataset?.appId === 'explorer-archives', null, { timeout: 8000 });

    // 热样本：回到 archives 后再次点击同一篇文章
    resetTransfer();
    const tw0 = performance.now();
    await clickHref(out.postHref);
    await page.waitForFunction(() => document.body?.dataset?.appId === 'reader', null, { timeout: 8000 });
    out.warmMs = Math.round(performance.now() - tw0);
    out.warmTransfer = sampleTransfer();
    await ctx.close();
  } catch (err) {
    out.error = String(err?.message || err);
    if (ctx) { try { await ctx.close(); } catch { /* best effort */ } }
  }
  return out;
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.setContent(`<!doctype html><html><head><style>${shellCssRaw}</style></head><body>
    <div class="desktop-surface">
      <div class="desktop-widgets-grid" style="display:grid;grid-template-columns:repeat(12,1fr);gap:12px;padding:24px">
        ${Array.from({ length: 360 }, (_, i) => `<article class="desktop-widget-card surface-liquid-glass"><header><span>Widget ${i}</span></header><p>Desktop item</p></article>`).join('')}
      </div>
    </div>
    <div class="dock-container"><div class="dock-bar">
      ${Array.from({ length: 14 }, (_, i) => `<a class="dock-icon" href="#${i}"><span class="dock-icon-face"><svg class="dock-icon-svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg></span><span class="dock-tooltip">App ${i}</span></a>`).join('')}
    </div></div>
  </body></html>`);

  const dockTimings = await page.evaluate((solverSource) => {
    const solverFn = new Function('return (' + solverSource + ')')();
    const icons = [...document.querySelectorAll('.dock-icon')];
    const n = icons.length;
    const frames = 2400;
    const restCenters = Float64Array.from(icons, (el) => {
      const r = el.getBoundingClientRect();
      return r.left + r.width * 0.5;
    });
    const outScales = new Float64Array(n);
    const outShifts = new Float64Array(n);
    const outLifts = new Float64Array(n);
    const sigma = 140 * 0.42;
    const negHalfInvSigmaSq = -0.5 / (sigma * sigma);
    const liftFactor = 5 / 0.4;

    let acc = 0;
    const t0 = performance.now();
    for (let f = 0; f < frames; f += 1) {
      const mx = 420 + (f % 520);
      for (let i = 0; i < n; i += 1) {
        const rect = icons[i].getBoundingClientRect();
        const dist = Math.abs(mx - (rect.left + rect.width * 0.5));
        const s = dist < 140 ? 1 + 0.4 * Math.cos((dist / 140) * (Math.PI / 2)) : 1;
        icons[i].style.width = (48 * s).toFixed(2) + 'px';
        icons[i].style.height = (48 * s).toFixed(2) + 'px';
        acc += rect.width;
      }
    }
    const legacyElapsed = performance.now() - t0;
    for (const el of icons) { el.style.width = '48px'; el.style.height = '48px'; }
    document.body.offsetHeight;

    const t1 = performance.now();
    for (let f = 0; f < frames; f += 1) {
      const mx = 420 + (f % 520);
      const idx = solverFn(mx, restCenters, 1, 48, 140, negHalfInvSigmaSq, 0.4, liftFactor, outScales, outShifts, outLifts);
      acc += idx + outScales[0];
    }
    const v1Elapsed = Math.max(0.05, performance.now() - t1);
    return { legacyElapsed, v1Elapsed, acc };
  }, solveGaussianDockFast.toString());

  legacyDockMs = dockTimings.legacyElapsed;
  v1DockMs = dockTimings.v1Elapsed;
  sink += dockTimings.acc;
  await page.close();

  // 实时样本：当前目标主题（保持 preview-theme 不变）；可选的第二实例用于同条件对比。
  const baseUrl = (process.env.HALO_BASE_URL || 'http://localhost:8090').replace(/\/+$/, '');
  const baselineUrl = process.env.HALO_BASELINE_URL ? process.env.HALO_BASELINE_URL.replace(/\/+$/, '') : null;
  currentIdentity = await verifyInstanceIdentity(baseUrl, CURRENT_IDENTITY, true);
  if (currentIdentity.comparable) {
    currentLive = await measureLiveNavigation(browser, baseUrl, { previewTheme: true });
  }
  if (baselineUrl) {
    baselineIdentity = await verifyInstanceIdentity(baselineUrl, EXPECTED_BASELINE);
    if (baselineIdentity.comparable && currentIdentity.comparable) {
      baselineLive = await measureLiveNavigation(browser, baselineUrl, { previewTheme: false });
    }
  }
} finally {
  await browser.close();
}
const dockSpeedup = legacyDockMs / v1DockMs;

// 3. In-memory Pure Swup 4 Navigation Controller commit（仅微基准，不与历史页面级卡死相除）
const readerHtml = '<!doctype html><html><head><title>Post</title></head><body data-page-mode="browser-post" data-window-variant="browser" data-app-id="reader"><div id="window-frame-root"><div data-window-content-root><article>Hello</article></div></div></body></html>';
const navCtrl = createNavigationController({
  initialUrl: 'https://blog.test/',
  initialHtml: '<!doctype html><html><head><title>Home</title></head><body data-page-mode="browser-home" data-window-variant="none"><div id="window-frame-root"></div></body></html>',
  fetchPage: async (url) => ({ status: 200, url, html: readerHtml })
});
const NAV_ITERS = 200;
const tNav0 = performance.now();
for (let i = 0; i < NAV_ITERS; i += 1) {
  await navCtrl.navigate(`https://blog.test/archives/post-${i}`);
}
const avgNavCommitMs = (performance.now() - tNav0) / NAV_ITERS;

// 4. Codebase metrics：基线与当前共用同一文件判定、字节/行数算法；排除未跟踪临时产物，保留已跟踪文件的当前工作区修改。
function isCountedFile(relPath) {
  const normalized = relPath.split(path.sep).join('/');
  if (normalized.startsWith('templates/assets/')) return false;
  if (IMAGE_RE.test(normalized)) return false;
  return true;
}

function measureText(buf) {
  return { bytes: buf.length, lines: buf.toString('utf8').split('\n').length };
}

function emptyStats() {
  const byDir = {};
  for (const d of SOURCE_DIRS) byDir[d] = { files: 0, bytes: 0, lines: 0 };
  return { files: 0, bytes: 0, lines: 0, byDir };
}

function accumulate(stats, dir, buf) {
  const c = measureText(buf);
  stats.files += 1;
  stats.bytes += c.bytes;
  stats.lines += c.lines;
  const bucket = stats.byDir[dir];
  bucket.files += 1;
  bucket.bytes += c.bytes;
  bucket.lines += c.lines;
}

// 基线来自固定 tag（v0.9.60），内容取其 git blob，按同一算法计数。
// git 列表统一按 NUL（-z）读取，避免路径含换行时被拆错；读失败直接抛出不吞。
function readBaselineStats(ref) {
  const stats = emptyStats();
  const listing = execFileSync('git', ['ls-tree', '-r', '-z', ref, ...SOURCE_DIRS], {
    cwd: ROOT, maxBuffer: GIT_MAX_BUFFER
  });
  const blobs = [];
  for (const line of listing.toString('utf8').split('\0')) {
    if (!line) continue;
    const tab = line.indexOf('\t');
    if (tab < 0) continue;
    const meta = line.slice(0, tab).split(/\s+/);
    const relPath = line.slice(tab + 1);
    if (meta[1] !== 'blob' || !isCountedFile(relPath)) continue;
    blobs.push({ hash: meta[2], dir: relPath.split('/')[0] });
  }
  if (blobs.length === 0) return stats;
  const out = execFileSync('git', ['cat-file', '--batch'], {
    cwd: ROOT, input: blobs.map((b) => b.hash).join('\n') + '\n', maxBuffer: GIT_MAX_BUFFER
  });
  let off = 0;
  for (let i = 0; i < blobs.length; i += 1) {
    const nl = out.indexOf(0x0a, off);
    if (nl < 0) throw new Error(`git cat-file --batch: missing header for blob ${blobs[i].hash}`);
    const header = out.toString('utf8', off, nl).split(' ');
    off = nl + 1;
    const size = Number(header[2]);
    if (!Number.isFinite(size)) throw new Error(`git cat-file --batch: invalid size for blob ${blobs[i].hash}`);
    const buf = out.subarray(off, off + size);
    off += size + 1;
    accumulate(stats, blobs[i].dir, buf);
  }
  return stats;
}

// 当前统计仅取 git 已跟踪文件（排除未跟踪临时产物），内容读取工作区版本（保留已跟踪文件的修改）。
function readCurrentStats() {
  const stats = emptyStats();
  let skippedMissing = 0;
  const listing = execFileSync('git', ['ls-files', '-z', ...SOURCE_DIRS], {
    cwd: ROOT, maxBuffer: GIT_MAX_BUFFER
  });
  for (const relPath of listing.toString('utf8').split('\0')) {
    if (!relPath || !isCountedFile(relPath)) continue;
    const abs = path.join(ROOT, relPath);
    if (!fs.existsSync(abs)) {
      skippedMissing += 1;
      continue;
    }
    accumulate(stats, relPath.split('/')[0], fs.readFileSync(abs));
  }
  stats.skippedMissingTrackedFiles = skippedMissing;
  return stats;
}

const baselineStats = readBaselineStats(BASELINE_REF);
const currentStats = readCurrentStats();
const shellCssGzip = shellCssRaw ? zlib.gzipSync(Buffer.from(shellCssRaw)).length : 0;

function fmtPct(value) {
  return value === null || !Number.isFinite(value) ? null : `${value.toFixed(2)}%`;
}

function deltaPct(now, before) {
  return before ? ((now - before) / before) * 100 : null;
}

function buildComparison(currentLiveSample, baselineLiveSample, baselineId) {
  const baselineUrl = process.env.HALO_BASELINE_URL || null;
  const common = {
    dualTargetEnabled: Boolean(baselineUrl),
    baselineRef: BASELINE_REF,
    conditions: {
      viewport: '1440x900',
      entry: '/archives -> post -> /archives -> post (single reader link, cold/warm)',
      browser: 'same Playwright Chromium launch',
      cache: 'identical route policy registered on both contexts (Playwright routes disable HTTP caching on both); separate fresh contexts; cold then warm within each',
      currentTheme: TARGET_THEME,
      currentIdentity,
      baselineIdentity: baselineId,
      dataSource: 'content-length header sums only, not network actual transfer; responses without length omitted'
    }
  };
  // 合并所有无倍数分支，避免重复输出块；任何一项不满足都返回 status != ok。
  const fail = (status, reason) => ({ ...common, status, reason, samples: null, coldSpeedupX: null, warmSpeedupX: null });
  if (!baselineUrl) return fail('missing-baseline-instance', '默认没有可用旧实例：拒绝用历史墙钟观测或微基准充当同条件加速倍数');
  if (!baselineId?.reachable) return fail('baseline-identity-unreachable', baselineId?.error || '无法只读探测基线实例');
  if (!baselineId.comparable) return fail('not-comparable', baselineId.reason || '基线主题版本/入口不满足 v0.9.60 口径');
  if (!currentIdentity?.comparable) return fail('current-instance-unusable', currentIdentity?.reason || currentIdentity?.error || '无法确认候选构建身份');
  if (baselineId.manifestRevision === currentIdentity.manifestRevision) return fail('not-comparable', '基线与候选的构建相同');
  if (!baselineLiveSample?.reachable || baselineLiveSample.coldMs === null || baselineLiveSample.warmMs === null) {
    return fail('baseline-instance-unusable', baselineLiveSample?.error || 'baseline instance did not yield cold/warm samples');
  }
  if (!currentLiveSample?.reachable || currentLiveSample.coldMs === null || currentLiveSample.warmMs === null) {
    return fail('current-instance-unusable', currentLiveSample?.error || 'current instance did not yield cold/warm samples');
  }
  if (baselineLiveSample.postHref !== currentLiveSample.postHref) {
    return fail('not-comparable', '两侧样本文章路径不一致');
  }
  const coldSpeedupX = baselineLiveSample.coldMs / Math.max(1, currentLiveSample.coldMs);
  const warmSpeedupX = baselineLiveSample.warmMs / Math.max(1, currentLiveSample.warmMs);
  const pick = (s) => ({
    coldMs: s.coldMs, warmMs: s.warmMs, postHref: s.postHref,
    coldTransfer: s.coldTransfer, warmTransfer: s.warmTransfer
  });
  return {
    ...common,
    status: 'ok',
    reason: null,
    samples: { baseline: pick(baselineLiveSample), current: pick(currentLiveSample) },
    coldSpeedupX: Number(coldSpeedupX.toFixed(1)),
    warmSpeedupX: Number(warmSpeedupX.toFixed(1))
  };
}

const comparison = buildComparison(currentLive, baselineLive, baselineIdentity);
const byteDeltaPercent = deltaPct(currentStats.bytes, baselineStats.bytes);
const lineDeltaPercent = deltaPct(currentStats.lines, baselineStats.lines);
const microWidgetAchieved = gatingSpeedup >= 100;
const microDockAchieved = dockSpeedup >= 100;

// 目标状态只做报告，不抛出断言：真实执行失败仍由异常/非零退出码暴露。
const goals = {
  codeHalved50Percent: {
    target: 'bytes <= 50% of v0.9.60 (i.e. -50%)',
    status: baselineStats.bytes === 0 ? 'pending' : (byteDeltaPercent <= -50 ? 'achieved' : 'not-met'),
    measured: { byteDeltaPercent: fmtPct(byteDeltaPercent), lineDeltaPercent: fmtPct(lineDeltaPercent) },
    note: '以固定 tag v0.9.60 为基线，基线与当前共用同一文件判定/字节/行数算法'
  },
  speed100x: {
    target: 'whole-site cold/warm >= 100x vs v0.9.60 under same conditions',
    // 站点层目标保持待测：只采集单条 reader 链样本，不用其替代整站结论。
    status: 'pending',
    microBenchmarkEvidence: {
      widgetSourceGating: { speedupX: Number(gatingSpeedup.toFixed(1)), achieved100x: microWidgetAchieved, scope: 'micro-benchmark only; not whole-site evidence' },
      dockFrameSolver: { speedupX: Number(dockSpeedup.toFixed(1)), achieved100x: microDockAchieved, scope: 'micro-benchmark only; not whole-site evidence' }
    },
    wholeSite: {
      status: 'pending',
      note: '仅采集单条 reader 链接的冷/热样本，未覆盖整站，站点层 100x 保持待测',
      comparisonStatus: comparison.status,
      reason: comparison.reason,
      singleLink: {
        comparable: comparison.status === 'ok',
        coldSpeedupX: comparison.coldSpeedupX,
        warmSpeedupX: comparison.warmSpeedupX
      }
    },
    note: '默认无可用旧实例时明确记为 pending；基线版本不可比时不输出倍数；历史观测与跨层计时不参与倍数计算'
  },
  functionalityPreserved: {
    status: 'pending',
    note: '本脚本不验证功能；由专项回归/属性/不变量套件覆盖，父代理整合'
  }
};

console.log(JSON.stringify({
  meta: {
    baselineRef: BASELINE_REF,
    currentRef: 'working tree: tracked files only (workspace modifications kept, untracked artifacts excluded)',
    targetTheme: TARGET_THEME,
    caliber: CODE_CALIBER,
    lineNote: LINE_NOTE
  },
  microBenchmarks: {
    widgetSourceGating: {
      iterations: ITERS_GATING,
      legacyMs: Number(legacyGateMs.toFixed(2)),
      v1Ms: Number(v1GateMs.toFixed(2)),
      speedupX: Number(gatingSpeedup.toFixed(1))
    },
    dockFrameSolver: {
      frames: 2400,
      legacyReflowMs: Number(legacyDockMs.toFixed(2)),
      v1Float64SolverMs: Number(v1DockMs.toFixed(2)),
      speedupX: Number(dockSpeedup.toFixed(1))
    },
    navigationCommitInMemory: {
      iterations: NAV_ITERS,
      avgCommitMs: Number(avgNavCommitMs.toFixed(4)),
      note: 'in-memory controller commit only; not a whole-site or page-load timing'
    }
  },
  liveSamples: {
    targetTheme: TARGET_THEME,
    identity: currentIdentity,
    current: currentLive,
    note: 'single current-build sample; not a whole-site conclusion'
  },
  historicalObservations: {
    legacyReaderModulepreloadStallMs: LEGACY_STALLED_READER_MS,
    description: '历史观测：旧版阅读页 modulepreload 死锁的页面级卡死墙钟时长',
    usedAsCurrentSpeedupDivisor: false,
    note: '仅作独立历史记录，与内存提交/单次实时计时属不同层，不用于计算加速倍数'
  },
  comparison,
  codeMetrics: {
    caliber: CODE_CALIBER,
    lineNote: LINE_NOTE,
    baseline: baselineStats,
    current: currentStats,
    delta: {
      files: currentStats.files - baselineStats.files,
      bytes: currentStats.bytes - baselineStats.bytes,
      bytesPercent: fmtPct(byteDeltaPercent),
      lines: currentStats.lines - baselineStats.lines,
      linesPercent: fmtPct(lineDeltaPercent)
    }
  },
  firstPaintCssGzip: {
    referenceBytes: 48_747,
    referenceLabel: '历史固定参考值（非 v0.9.60 文件统计）',
    currentBytes: shellCssGzip,
    savedBytes: shellCssGzip ? 48_747 - shellCssGzip : 0
  },
  goals,
  sinkGuard: sink !== 0
}, null, 2));
