# Sky Blog 3 v1.0 Phase 1：纯正 Swup 4 导航内核与首屏零瀑布重构 Implementation Plan

> **For agentic workers:** Use the already selected execution method. Inline execution can use `engineering-executing-plans`; authorized independent tasks may use a separately verified delegation workflow; the optional `engineering-subagent-driven-development` adapter is not installed by default. Read the spec and carry forward current authorization and restrictions (`main` branch only, `pnpm` only, no feature branches or worktrees, no commits unless explicitly authorized). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 彻底物理删除全部 28 个旧 `MoOx/pjax` 兼容模拟器及过渡文件（24 个 `pjax/*` + 4 个关联遗留文件）与 `window.pjax` / `pjax:*` 遗产，落地 `src/core/navigation/` 100% 纯正原生 Swup 4 多窗口动态容器导航内核，同时消除首屏 `<head>` `asset-manifest.json` 无缓存串行瀑布并将系统设置/通知中心/小组件编辑器剥离为按需懒加载孤岛。

**Architecture:** 构建期由 `scripts/theme-build-scripts.mjs` 直接生成带确定性指纹的 `templates/assets/build-scripts.html`（含同步资产映射与并行 `modulepreload`），合并 21 个零碎 `shared/*` chunk 并将冷面板拆为独立动态 chunk（首屏 `shell-core` CSS gzip `< 48 KiB`，登录态 HTML 减重 ~50%）。站内导航由全局唯一原生 `Swup` 实例（配 `@swup/head-plugin`、`@swup/preload-plugin`、`@swup/a11y-plugin` 与 `WindowScrollPlugin`）统一驱动：单次解析 `visit.to.document`，按窗口协议动态切换 `visit.containers`（`#window-frame-root` / `[data-window-content-root]` / `[data-moments-feed-content]`），在组件挂载前原生提交 URL，并通过 `AbortSignal` 确定性管理 Halo 插件生命周期。

**Tech Stack:** TypeScript (`ES2022`, Vite 8 bundler resolution), `swup@4.10.0`, `@swup/head-plugin`, `@swup/a11y-plugin`, `@swup/preload-plugin@3.2.12`, Alpine.js `3.17.3`, Svelte `5.53.10`, Halo `>=2.27.0`, `pnpm@12.5.1`.

**Spec:** `docs/superpowers/specs/2026-12-07-v1-macos27-architecture-and-design-spec.md`（§1, §2, §3.1, §3.2, §4, §5）

## Global Constraints

- 包管理器固定使用 `pnpm`（严禁 `npm`）；Git 工作流固定只使用 `main` 分支（严禁 `git checkout -b`、`git switch -c` 或创建 worktree）；未经用户明确授权不执行 `git commit` / `git push`。
- 零旧 PJAX 兼容：`window.pjax`、`pjax:send`、`pjax:complete`、`pjax:success`、`pjax:error`、`pjax:same-variant-*`、`theme:pjax-ready`、`theme:before-pjax-navigation`、`.pjax-link`、`#pjax-container`、`data-pjax-target-url` 必须在 `src/` 与 `templates/`（不含构建产物与插件服务端输出特征提取正则）中清零。
- 保留构建产物 `templates/assets/asset-manifest.json` 供 `scripts/lib/build-identity.mjs` 与 `scripts/verify-release-package.mjs` 离线校验，但严禁前端首屏发起运行时 HTTP `fetch` 请求该文件。
- 首屏资源硬预算：`shell-core` 静态闭包 JS 文件数 `<= 4` 且 gzip `< 130 KiB`；`shell-core` CSS gzip `< 48 KiB`（`<= 49,152 B`）；管理员登录态首页/文章页 SSR HTML 体积 `<= 175 KB`。
- 完整检查必须遵循 `AGENTS.md` 顺序：先 `pnpm run build-only` 生成当前资源，再执行类型检查、契约与离线测试、资源预算和 `pnpm run verify:reload` + Playwright 实站验证。

## Review Focus

- 快速连点与中途抢占：在慢响应下连续点击 `归档 -> 文档 -> 图库 -> 后退`，Swup 原生 `visit:abort` 必须同步作废前序在途请求、资源等待与转场，只提交最后一次目标，绝不串行等待上一跳结束。
- 未保存草稿离页拦截：系统设置未保存草稿、桌面小组件编辑态、评论框非空草稿时，无论点击链接还是触发浏览器后退（`popstate`），离页守卫返回 `false` 后当前 URL、历史栈位置和已挂载 DOM 实例必须保持原状。
- 认证重定向与非窗口响应安全交接：目标 URL 被 Halo 重定向至登录页（`data-page-mode="auth"` 或 `/login`）、控制台或响应缺少 `#window-frame-root` 时，必须在 DOM 替换前中止 Swup Visit 并交接 `window.location.assign()`，绝不把登录页嵌进桌面窗口。
- 商城 `POST` 表单单次提交保真：订单操作等 `<form method="post">` 必须携带原方法、请求体与凭据提交一次；HTTP 非 2xx 时保留原表单错误态，绝不重放为 `GET` 请求。
- 多滚动容器独立恢复：Reader `.window-body`、Docsme 正文与 `.docsme-sidebar-scroll`、Photos `.photos-sidebar-scroll` 在历史前进/后退时各自恢复离开时的精确 `scrollTop`，带 `#comment-*` 锚点时精准滚入视口。
- 冷面板懒加载并发重入与媒体缩略图带宽：连续快速双击顶栏「系统设置」只发起一次面板脚本/样式与片段加载；`Photos` 瀑布流列表不得输出指向同一 `9MB+` 无缩放原图的伪多宽度 `srcset`。

---

## File Structure

### 新建文件
- `scripts/theme-build-scripts.mjs` — 构建期根据 Rollup 产物生成 `templates/assets/build-scripts.html`（注入冻结的 `window.__THEME_ASSET_IDENTITY__`、输出 `shell-core` 与按页 `pageApp` 的 `modulepreload` 及入口 `<script type="module">`）。
- `src/shell/lazy-panels/loader.ts` — 按需单飞（single-flight）动态加载并挂载 `theme-settings`、`notification-center`、`widget-editor` 孤岛样式、模板与运行时。
- `templates/fragments/theme-settings-panel.html`（或独立异步端点片段）— 供已认证管理员首次打开系统设置时按需获取设置面板 DOM（或由前端 Svelte/模板片段直接渲染），移出 `layout.html` 首屏全局内联。
- `src/core/navigation/types.ts` — `VisitScope`、`NavigateOptions`、`LeaveGuardContext`、`LeaveGuard`、`SkyVisitDetail` 与 `sky:visit:*` 自定义事件类型声明。
- `src/core/navigation/policy.ts` — `shouldIgnoreVisit(url, ctx)` 与 `resolveCanonicalVisitUrl(url)`，统一管理同源可接管链接判定、认证/后台路径排除与 `[data-no-swup]` 规则。
- `src/core/navigation/leave-guard.ts` — `registerLeaveGuard(guard)` 与同步/异步离页投票器，覆盖 `link:click`、`popstate` 回滚与编程导航。
- `src/core/navigation/containers.ts` — 基于当前 DOM 与 `visit.to.document` 单次读取页面协议，决议 `visit.containers`（`#window-frame-root` / `[data-window-content-root]` / `[data-moments-feed-content]`），校验认证回退并同步 `<body data-*>` 与窗口标题栏。
- `src/core/navigation/window-scroll.ts` — Swup 插件 `WindowScrollPlugin`，以历史栈条目键快照并恢复窗口及侧栏多滚动容器位置与 `#hash` / 评论永久链接定位。
- `src/core/navigation/preload.ts` — 封装 `@swup/preload-plugin`，仅对公开 `GET` 路由做意图预取并联动 `warmupAppAssets(appId)`，严格遵守 `Cache-Control: private | no-store`。
- `src/core/navigation/transitions.ts` — 协调开窗几何预览、同窗口方向微过渡与 `Photos` 列表↔详情原生 `View Transition`。
- `src/core/navigation/plugin-lifecycle.ts` — 以每次访问独立的 `AbortController` 托管 CommentWidget、ContactForm、Shiki、LightGallery、Online、RestrictedReading、WeChat 分享与 SearchWidget 跳转。
- `src/core/navigation/index.ts` — 初始化全局唯一原生 `Swup` 实例并导出 `initNavigation`、`navigate`、`submitFormVisit`、`updateLocalHistory`、`registerLeaveGuard`、`onVisitStart`、`onVisitReady`、`onVisitEnd`。
- `scripts/verify-pure-swup-navigation.test.mjs` — 纯正 Swup 4 内核行为级单元测试。
- `scripts/verify-zero-pjax-legacy.test.mjs` — 源码与模板零旧 PJAX 遗产门禁测试。

### 修改文件
- `package.json`、`tsconfig.json` — 新增 `@swup/head-plugin`、`@swup/a11y-plugin`、`typescript`；挂载 TS 类型检查与新导航契约脚本。
- `scripts/lint-architecture.mjs`、`scripts/lib/architecture-contracts.mjs` — 支持 `.ts` 依赖图解析，强制执行 `src/core/**` 不得反向依赖 `shell / apps / widgets`，移除旧 `pjax/index.js` 特判。
- `vite.config.ts` — 合并碎片化 `shared/*` chunk，拆分 `lazy-panels/{theme-settings,notification-center,widget-editor}` 独立 CSS/JS chunk，并在 `closeBundle` 调用 `writeBuildScriptsTemplate`。
- `templates/modules/shell/layout.html`、`templates/photos.html`（及图库缩略图模块）— 删除 220 行 `asset-manifest.json` 阻塞加载器，改为引入 `build-scripts.html`；将 `theme-settings` 替换为轻量挂载槽位；修正图库瀑布流缩略图 `srcset`。
- 14 个站内导航消费模块：`src/shell/desktop-shell/entry-main.js`、`src/shell/desktop-shell/runtime/desktop/{shell,window,window-manager}.js`、`src/shell/desktop-shell/runtime/desktop/surface/index.js`、`src/apps/docsme/runtime.js`、`src/apps/links/runtime.js`、`src/apps/moments/{hydrate,interactions,publish}.js`、`src/apps/shop/{runtime,chrome}.js`、`src/apps/shop/commerce-ui/components/SubscriptionBuyBox.svelte`、`src/apps/shop/commerce-ui/pages/Payments.svelte`、`src/shared/{search-widget-runtime,comment-permalink}.js`、`src/shell/desktop-shell/runtime/shared/plugin-compat.js`，以及含 `#pjax-container` / `.pjax-link` 的模板与样式文件。
- `docs/主题导航契约.md`、`docs/架构总览.md` 及 `scripts/verify-*` 中引用旧 `pjax` 事件名或路径的验证脚本。

### 物理删除文件（共 28 个旧文件）
- `src/shell/desktop-shell/runtime/desktop/pjax/` 整个目录（含 `index.js`、`swup-navigation.js`、`click-controller.js`、`css-router.js`、`browser-nav-state.js`、`comment-draft-guard.js`、`comment-history.js`、`launch-preview.js`、`loading-controller.js`、`moments-feed.js`、`navigation-admission.js`、`navigation-feedback.js`、`navigation-guard.js`、`navigation-motion.js`、`navigation-progress.js`、`navigation-ui.js`、`prefetch.js`、`protocol.js`、`reader-images.js`、`seo.js`、`shiki-bridge.js`、`shiki-bridge-loader.js`、`wechat-share.js`、`wechat-share-loader.js` — 24 个文件）
- `src/shell/desktop-shell/styles/desktop/pjax.css`
- `src/shared/swup-client.js`、`src/shared/docs-swup.js`、`src/shared/docs-swup-loader.js`

---

## Tasks

### Task 1: TypeScript 编译底座、Swup 官方插件依赖与 `src/core/` 架构门禁

**Files:**
- Modify: `package.json`
- Modify: `tsconfig.json`
- Modify: `scripts/lint-architecture.mjs`
- Modify: `scripts/lib/architecture-contracts.mjs`
- Test: `scripts/verify-core-architecture-lint.test.mjs`

**Interfaces:**
- Produces:
  - Installed runtime packages: `@swup/head-plugin@^2.3.1`, `@swup/a11y-plugin@^5.2.2`
  - Installed dev package: `typescript@^5.8.0` (or repo-compatible stable TS 5.x)
  - `pnpm run typecheck:ts` (`tsc --noEmit`)
  - Architecture lint support for `.ts` imports and unidirectional rule: `src/core/**` cannot import `src/shell/**`, `src/apps/**`, or `src/widgets/**`.

- [ ] **Step 1: 编写 `.ts` 架构依赖方向单元测试 `scripts/verify-core-architecture-lint.test.mjs`（RED）**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeLayerViolation } from './lib/architecture-contracts.mjs';

test('forbids src/core/*.ts from importing shell, apps, or widgets while allowing shared', () => {
  assert.equal(analyzeLayerViolation('src/core/navigation/index.ts', 'src/shared/url.js'), null);
  assert.match(
    analyzeLayerViolation('src/core/navigation/index.ts', 'src/apps/shop/runtime.js') ?? '',
    /core.*apps/i
  );
  assert.match(
    analyzeLayerViolation('src/core/navigation/index.ts', 'src/shell/desktop-shell/runtime/desktop/window.js') ?? '',
    /core.*shell/i
  );
});
```

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test scripts/verify-core-architecture-lint.test.mjs`
Expected: FAIL（`analyzeLayerViolation` 尚未导出或未覆盖 `src/core/**/*.ts` 分层规则）。

- [ ] **Step 3: 使用 `pnpm` 安装依赖并升级 `tsconfig.json` 与架构 lint 规则**

1. 执行 `pnpm add @swup/head-plugin@2.3.1 @swup/a11y-plugin@5.2.2 && pnpm add -D typescript`；运行 `pnpm run notices:generate` 同步第三方许可声明。
2. 更新 `tsconfig.json`：`target: "ES2022"`、`module: "ESNext"`、`moduleResolution: "bundler"`、`strict: true`、`allowJs: true`、`checkJs: false`、`noEmit: true`、`include: ["src/**/*.ts", "src/**/*.d.ts", "vite.config.ts"]`。
3. 在 `scripts/lib/architecture-contracts.mjs` 与 `scripts/lint-architecture.mjs` 中把文件扫描扩展名升级为 `.js/.mjs/.ts/.svelte`，导出 `analyzeLayerViolation(fromPath, toPath)`，新增 `core` 层单向校验并移除对 `runtime/desktop/pjax/index.js` 的旧路径耦合。

- [ ] **Step 4: 运行架构测试、TS 检查与第三方许可证审计（GREEN）**

Run: `node --test scripts/verify-core-architecture-lint.test.mjs && pnpm exec tsc --noEmit && pnpm run lint && pnpm run audit:licenses`
Expected: 全部 PASS，退出码 `0`。

- [ ] **Step 5: 记录已验证变更**

记录本任务变更文件、命令输出与可审阅 diff；保持未提交状态。

---

### Task 2: 首屏零瀑布直出引导、冷面板懒加载拆包与图库缩略图减重

**Files:**
- Create: `scripts/theme-build-scripts.mjs`
- Create: `src/shell/lazy-panels/loader.ts`
- Modify: `vite.config.ts`
- Modify: `templates/modules/shell/layout.html`
- Modify: `templates/modules/shell/theme-settings.html`
- Modify: `templates/photos.html`
- Modify: `src/shell/desktop-shell/entry-main.js`
- Modify: `src/shell-core/runtime/app-loader.js`
- Test: `scripts/verify-shell-bootstrap-contract.mjs`

**Interfaces:**
- Produces:
  - `writeBuildScriptsTemplate(options: { rootDir: string; manifest: AssetManifest }): void` in `scripts/theme-build-scripts.mjs`, generating `templates/assets/build-scripts.html` (`th:fragment="scripts(pageApp)"`).
  - `window.__THEME_ASSET_IDENTITY__: Readonly<{ version: string; revision: string; entries: Record<string, { js?: string; css?: string[] }> }>`
  - `openLazyPanel(panelId: 'theme-settings' | 'notification-center' | 'widget-editor'): Promise<HTMLElement>` in `src/shell/lazy-panels/loader.ts` (single-flight deduplicated).

- [ ] **Step 1: 升级 `scripts/verify-shell-bootstrap-contract.mjs` 与媒体缩略图断言（RED）**

```js
// 在 scripts/verify-shell-bootstrap-contract.mjs 中新增硬性断言：
assert(!layoutHtml.includes("fetch(manifestUrl"), "layout.html 严禁在运行时 fetch asset-manifest.json");
assert(!layoutHtml.includes("cache: 'no-store'"), "layout.html 严禁包含 no-store 阻塞引导请求");
assert(layoutHtml.includes("assets/build-scripts :: scripts"), "layout.html 必须直出 build-scripts 片段");
assert(!layoutHtml.includes("modules/shell/theme-settings ::"), "layout.html 首屏不得全量内联渲染 theme-settings 表单");
assert(fs.existsSync("templates/assets/asset-manifest.json"), "构建必须继续产出 asset-manifest.json 供发布包校验");
assert(shellCoreStaticJsFiles.length <= 4, `shell-core 静态 JS 闭包须 <= 4 个文件，实际 ${shellCoreStaticJsFiles.length}`);
assert(shellCoreCssGzipBytes <= 49152, `shell-core CSS gzip 须 <= 48 KiB，实际 ${shellCoreCssGzipBytes} B`);
```

同时在 `scripts/verify-media-performance-contract.mjs` 中断言 `Photos` 列表缩略图不会输出 `400w`、`800w`、`1200w` 指向同一无缩放 URL 的伪 `srcset`。

- [ ] **Step 2: 运行引导契约与媒体契约确认 RED**

Run: `node scripts/verify-shell-bootstrap-contract.mjs`
Expected: FAIL（`layout.html` 仍含 `fetch(manifestUrl` 与内联 `theme-settings`，且 `shell-core` 为 21 个静态 JS 文件、`65,507 B` CSS gzip）。

- [ ] **Step 3: 实现 `theme-build-scripts.mjs`、Rollup 合包拆包、冷面板孤岛加载器与图库真实缩略图候选**

1. 实现 `scripts/theme-build-scripts.mjs` 并在 `vite.config.ts` 构建钩子中生成 `templates/assets/build-scripts.html`：同步注入 `window.__THEME_ASSET_IDENTITY__`，为 `shell-core` 与非空 `pageApp` 并行输出 `<link rel="modulepreload">` 与 `<script type="module">`。
2. 调整 `vite.config.ts` `manualChunks`：取消 `src/shared/*` 逐文件切碎策略，使核心公共工具并入 `shell-core`；将 `theme-settings`、`notification-center`、`widgets/center` 的 JS 与 CSS 拆为独立懒加载入口并写入 `__THEME_ASSET_IDENTITY__.entries`。
3. 实现 `src/shell/lazy-panels/loader.ts` 的单飞 `openLazyPanel(panelId)`（并发重入共享同一 `Promise`）；在 `layout.html` 删除 `172-393` 行阻塞加载器与全量 `theme-settings` 引用，改为 `<div id="theme-settings-host" data-lazy-island="theme-settings" th:if="${isAuthenticated}"></div>`（面板 HTML 通过独立轻量同源片段或构建模板在首次打开时拉取挂载）。
4. 更新 `src/shell-core/runtime/app-loader.js` 直接读取 `window.__THEME_ASSET_IDENTITY__`，零网络请求决议任意 `appId` 的 JS/CSS URL。
5. 修正 `templates/photos.html`（及相关列表缩略图模板）：仅当 Halo `#thumbnail.gen(url, size)` 生成的候选 URL 互不相同且有效时输出 `srcset="... 400w, ... 800w"` + `sizes`，否则回退单 `src` + `loading="lazy"` + `decoding="async"`。

- [ ] **Step 4: 构建并校验零瀑布契约与资源预算（GREEN）**

Run: `pnpm run build-only && node scripts/verify-shell-bootstrap-contract.mjs && node scripts/verify-media-performance-contract.mjs && pnpm run verify:asset-budget`
Expected: 全部 PASS；`shell-core` 静态 JS 文件 `<= 4`，`shell-core` CSS gzip `< 48 KiB`。

- [ ] **Step 5: 记录已验证变更**

记录本任务变更文件、构建体积对比数据与 diff；保持未提交状态。

---

### Task 3: 实现 `src/core/navigation/` 纯正 Swup 4 多窗口动态容器微内核

**Files:**
- Create: `src/core/navigation/types.ts`
- Create: `src/core/navigation/policy.ts`
- Create: `src/core/navigation/leave-guard.ts`
- Create: `src/core/navigation/containers.ts`
- Create: `src/core/navigation/window-scroll.ts`
- Create: `src/core/navigation/preload.ts`
- Create: `src/core/navigation/transitions.ts`
- Create: `src/core/navigation/plugin-lifecycle.ts`
- Create: `src/core/navigation/index.ts`
- Test: `scripts/verify-pure-swup-navigation.test.mjs`

**Interfaces:**
- Consumes: `ensureAppAssetsLoaded(appId: string)`, `warmupAppAssets(appId: string)` from `src/shell-core/runtime/app-loader.js`.
- Produces (exact exports of `src/core/navigation/index.ts` per Spec §3.2):
  - `initNavigation(): Swup`
  - `navigate(url: string, options?: NavigateOptions): Promise<boolean>`
  - `submitFormVisit(form: HTMLFormElement): Promise<boolean>`
  - `updateLocalHistory(url: string, state?: Record<string, unknown>): void`
  - `registerLeaveGuard(guard: LeaveGuard): () => void`
  - `onVisitStart(cb: (detail: Omit<SkyVisitDetail, 'signal'>) => void): () => void`
  - `onVisitReady(cb: (detail: SkyVisitDetail) => void): () => void`
  - `onVisitEnd(cb: (detail: SkyVisitDetail) => void): () => void`
  - Custom DOM Events on `document`: `'sky:visit:start'`, `'sky:visit:ready'`, `'sky:visit:end'` (`window.pjax === undefined`, zero `pjax:*` events).

- [ ] **Step 1: 编写纯正 Swup 4 导航内核行为测试套件 `scripts/verify-pure-swup-navigation.test.mjs`（RED）**

覆盖全部 `Review Focus` 核心契约：

```js
import test from 'node:test';
import assert from 'node:assert/strict';

test('resolves dynamic visit.containers across desktop->window, same-variant window, and moments-feed', async () => {
  // desktop -> reader => ['#window-frame-root']
  // reader -> reader => ['[data-window-content-root]']
  // moments?tag=a -> moments?tag=b => ['[data-moments-feed-content]']
});

test('commits target URL before sky:visit:ready and never defines window.pjax or dispatches pjax:*', async () => {
  // assert.equal(window.pjax, undefined);
  // inside onVisitReady: assert.equal(window.location.pathname, '/archives');
});

test('aborts in-flight visit immediately on rapid consecutive navigation without awaiting previous teardown', async () => {
  // trigger /archives (slow 300ms) -> immediately trigger /docs (20ms)
  // assert first visit aborted, only /docs DOM and AbortSignal remain active
});

test('vetoes link click and popstate navigation and restores history when a registered leave guard returns false', async () => {
  // registerLeaveGuard(() => false); click /photos and simulate popstate -> URL & DOM unchanged
});

test('aborts Swup visit before DOM swap and falls back to native location.assign on auth redirect or missing #window-frame-root', async () => {
  // response HTML has data-page-mode="auth" -> assert assignSpy called with target URL, current window DOM untouched
});

test('submits POST forms once with original method/body and preserves form state without GET replay on HTTP 422/500', async () => {
  // submitFormVisit(postForm) -> fetch called once with method: 'POST'; on 422 returns false without GET request
});

test('snapshots and restores per-container scrollTop across history back/forward and scrolls #comment-* anchors into view', async () => {
  // set .window-body scrollTop=420 & .docsme-sidebar-scroll scrollTop=180 -> navigate -> back -> assert 420 & 180
});
```

- [ ] **Step 2: 运行单元测试确认 RED**

Run: `node --test scripts/verify-pure-swup-navigation.test.mjs`
Expected: FAIL（`src/core/navigation/index.ts` 尚未创建）。

- [ ] **Step 3: 实现 `src/core/navigation/` 九个高内聚 TypeScript 模块**

1. `policy.ts`：默认接管同源 `a[href]`（无需 `.pjax-link`），排除跨域、`target="_blank"`、`[download]`、`mailto:/tel:/javascript:`、`/login`、`/logout`、`/uc`、`/console`、`/apis`、`/actuator`、`[data-no-swup]` 及桌面小组件编辑态。
2. `leave-guard.ts`：维护守卫集合，内置 `CommentWidget` 阴影/常规输入框非空草稿检测；在 `link:click` 同步/异步拦截，在 `popstate` 否决时自动反向 `history.go(delta)` 恢复原 URL。
3. `containers.ts`：单次读取 `visit.to.document`（严禁二次 `DOMParser`），执行认证页/无 `#window-frame-root` 原生跳转交接，按 Spec §3.2 矩阵覆写 `visit.containers`，并在 `content:replace` 同步更新 `document.body.dataset`、窗口标题与激活导航态。
4. `window-scroll.ts`、`preload.ts`、`transitions.ts`：分别实现多滚动容器历史恢复、`Cache-Control` 安全的公开路由预取+App 资产预热、以及 `Photos` 列表↔详情原生 `View Transition` 类名协调。
5. `plugin-lifecycle.ts`：以每次页面就绪创建的 `AbortController` 托管 CommentWidget（只读解析 `<script type="module" data-pjax>`）、ContactForm、Shiki、LightGallery、Online、RestrictedReading、WeChatShare 与 SearchWidget 结果点击跳转。
6. `index.ts`：实例化 `new Swup({ containers: ['#window-frame-root'], linkSelector: 'a[href]', native: true, animateHistoryBrowsing: true, cache: true, plugins: [...] })`，在 `visit:transition` 并行等待 `ensureAppAssetsLoaded(toAppId)`，实现 `submitFormVisit` 单次 `POST` 提交与 `updateLocalHistory`。

- [ ] **Step 4: 运行 TS 类型检查与导航内核单元测试（GREEN）**

Run: `pnpm exec tsc --noEmit && node --test scripts/verify-pure-swup-navigation.test.mjs`
Expected: 全部测试 PASS。

- [ ] **Step 5: 记录已验证变更**

记录 `src/core/navigation/` 导出接口与测试结果；保持未提交状态。

---

### Task 4: 迁移全站 14 个调用方与模板样式，物理删除全部 28 个旧 PJAX 文件

**Files:**
- Delete: `src/shell/desktop-shell/runtime/desktop/pjax/**` (24 files), `src/shell/desktop-shell/styles/desktop/pjax.css`, `src/shared/swup-client.js`, `src/shared/docs-swup.js`, `src/shared/docs-swup-loader.js`
- Modify: `src/shell/desktop-shell/runtime/desktop/{shell,window,window-manager}.js`, `src/shell/desktop-shell/runtime/desktop/surface/index.js`
- Modify: `src/apps/docsme/runtime.js`, `src/apps/links/runtime.js`, `src/apps/moments/{hydrate,interactions,publish}.js`
- Modify: `src/apps/shop/{runtime,chrome}.js`, `src/apps/shop/commerce-ui/components/SubscriptionBuyBox.svelte`, `src/apps/shop/commerce-ui/pages/Payments.svelte`
- Modify: `src/shared/{search-widget-runtime,comment-permalink}.js`, `src/shell/desktop-shell/runtime/shared/plugin-compat.js`
- Modify: `src/apps/explorer/*/styles.css`, `src/apps/photos/styles/index.css`, `src/apps/docsme/styles/index.css`, `templates/**/*.html`（清理 `#pjax-container`、`.pjax-link`、`data-pjax-target-url`、`.is-pjax-loading`）
- Test: `scripts/verify-zero-pjax-legacy.test.mjs`

**Interfaces:**
- Consumes: `initNavigation`, `navigate`, `submitFormVisit`, `updateLocalHistory`, `registerLeaveGuard`, `onVisitStart`, `onVisitReady`, `onVisitEnd` from `src/core/navigation/index.ts`.
- Produces: Zero legacy PJAX identifiers or files anywhere in `src/` or `templates/` (excluding `templates/assets/` and the read-only `PluginCommentWidget` `<script[^>]*data-pjax>` extractor regex in `src/core/navigation/plugin-lifecycle.ts`).

- [ ] **Step 1: 编写零旧 PJAX 遗产扫描测试 `scripts/verify-zero-pjax-legacy.test.mjs`（RED）**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('eliminates legacy pjax directory, globals, events, classes, and attributes from src/ and templates/', () => {
  assert.equal(fs.existsSync('src/shell/desktop-shell/runtime/desktop/pjax'), false);
  assert.equal(fs.existsSync('src/shared/docs-swup.js'), false);
  // 扫描 src/** 与非构建 templates/**（豁免 plugin-lifecycle.ts 中只读匹配上游评论插件 script[data-pjax] 的单处注释标记）：
  // 禁止命中: window.pjax | pjax.loadUrl | pjax:send | pjax:complete | pjax:success | pjax:error
  //          | pjax:same-variant | theme:pjax-ready | theme:before-pjax-navigation
  //          | data-pjax-target-url | pjax-link | #pjax-container | is-pjax-loading
});
```

- [ ] **Step 2: 运行残留门禁确认 RED**

Run: `node --test scripts/verify-zero-pjax-legacy.test.mjs`
Expected: FAIL（列出 14 个调用方、模板 `.pjax-link` / `#pjax-container` 及 28 个待删旧文件）。

- [ ] **Step 3: 迁移全部 14 个内部调用方与模板选择器，并物理删除 28 个旧文件**

1. `shell.js`、`window.js`、`window-manager.js`、`surface/index.js`：接入 `initNavigation()`、`navigate()`、`registerLeaveGuard()` 与 `onVisitStart / onVisitReady / onVisitEnd`。
2. `docsme/runtime.js`、`links/runtime.js`、`moments/{hydrate,interactions,publish}.js`、`shop/{runtime,chrome}.js`、`SubscriptionBuyBox.svelte`、`Payments.svelte`、`search-widget-runtime.js`：全部改用 `navigate()`、`submitFormVisit()`、`updateLocalHistory()`；因 Swup 4 在 `content:replace` 前已原生提交 URL，直接读取 `window.location.href`，彻底移除 `data-pjax-target-url` 与伪造 `pjax` UID。
3. 模板与 CSS：将残余 `#pjax-container` 统一替换为语义化的 `[data-window-content-root]`，移除所有 `.pjax-link` 与 `.is-pjax-loading`（改用 Swup 原生 `html.is-changing / html.is-animating / [data-swup-busy]`）。
4. 物理删除 File Structure 所列的全部 28 个旧 `pjax/*`、`pjax.css`、`swup-client.js` 与 `docs-swup*.js` 文件。

- [ ] **Step 4: 执行零残留门禁、TS 类型检查、架构 lint 与完整构建（GREEN）**

Run: `node --test scripts/verify-zero-pjax-legacy.test.mjs && pnpm exec tsc --noEmit && pnpm run lint && pnpm run build-only`
Expected: 全部 PASS，且 `templates/assets/js/` 中不再生成任何 `pjax` 或 `docs-swup` chunk。

- [ ] **Step 5: 记录已验证变更**

记录删除文件清单、迁移文件清单与构建产物校验结果；保持未提交状态。

---

### Task 5: 同步契约测试矩阵、导航文档与 `8090` 实站冷启动/切页基准验收

**Files:**
- Modify: `package.json`
- Modify: `scripts/typecheck-contracts.mjs`
- Modify: `scripts/verify-*`（更新原引用 `pjax/*` 路径或监听 `theme:pjax-ready` / `pjax:complete` 的验证脚本至 `src/core/navigation/` 与 `sky:visit:ready`）
- Modify: `docs/主题导航契约.md`
- Modify: `docs/架构总览.md`

**Interfaces:**
- Consumes: All outputs from Tasks 1–4.
- Produces: Passing `pnpm run check`, `pnpm run verify:reload`, `SMOKE_BASE_URL=http://localhost:8090 pnpm run smoke:playwright`, and live cold-start / navigation benchmark report in `output/`.

- [ ] **Step 1: 升级契约验证脚本与 `docs/主题导航契约.md`**

将 `package.json` 中的导航契约脚本接入 `verify-core-architecture-lint.test.mjs`、`verify-pure-swup-navigation.test.mjs` 与 `verify-zero-pjax-legacy.test.mjs`；将现有浏览器验证脚本（导航、评论、ContactForm、微信分享、商城、Docsme、Photos View Transition）中旧的 `theme:pjax-ready` / `window.pjax` 断言同步升级为纯正 Swup 4 契约 v2（`sky:visit:ready` 与 `window.pjax === undefined`）；同步更新 `docs/主题导航契约.md` 与 `docs/架构总览.md`。

- [ ] **Step 2: 运行全量离线构建与契约总门禁**

Run: `pnpm run check && pnpm run notices:check`
Expected: 退出码 `0`（架构 `lint`、`build-only`、`verify:current-build`、`tsc --noEmit`、`typecheck-contracts`、`verify:contracts`、`notices:check`、`verify:asset-budget`、`smoke-theme` 全部通过）。

- [ ] **Step 3: 执行 Halo `8090` 主题重载、双端 Playwright 真页矩阵与冷启动/切页性能实测**

Run: `pnpm run verify:reload && SMOKE_BASE_URL=${HALO_BASE_URL:-http://localhost:8090} pnpm run smoke:playwright && pnpm run verify:navigation:live && pnpm run verify:navigation:pages`
Expected:
1. `verify:reload` 全部核心与已安装插件路由返回 `200` 且 `data-page-mode / data-window-variant / data-app-id` 一致；
2. 管理员登录态文章页 HTML 响应体积 `<= 175 KB`，首屏 Network `0` 次 `asset-manifest.json` 请求；
3. 桌面（`1440×900`）与移动（`390×844`）跨窗口、同窗口、快速连点抢占、后退多容器滚动恢复、图库 View Transition、未保存草稿拦截、商城 `POST` 交互、点击打开「系统设置」懒加载孤岛全部 `0` console/pageerror。

- [ ] **Step 4: 记录 Phase 1 完整验收基线**

汇总 `shell-core` JS/CSS gzip 体积、登录态 HTML 字节数、首屏请求瀑布与切页耗时前后对比数据及完整 diff；保持未提交状态，等待用户审阅或进入 Phase 2。
