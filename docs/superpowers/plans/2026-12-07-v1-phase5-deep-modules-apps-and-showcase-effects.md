# Sky Blog 3 v1.0 Phase 5：15 应用容器化收敛、按需点睛特效与 v1.0.0 封版发布验收 Implementation Plan

> **For agentic workers:** Use the already selected execution method. Inline execution can use `engineering-executing-plans`; authorized independent tasks may use a separately verified delegation workflow; the optional `engineering-subagent-driven-development` adapter is not installed by default. Read the spec and carry forward current authorization and restrictions (`main` branch only, `pnpm` only, no feature branches or worktrees, no commits/tags/pushes unless explicitly authorized per `theme-sky-blog-3-commit-sync`). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建 `src/core/catalog/` 统一流式目录微内核，将全部 15 个窗口应用全面迁移至 `@container windowframe` 容器响应式与共享 UI 原语（含通用滚动折叠标题栏、四态加载/三类空态与 Amicro 行内微交互），按严格场景边界注入独立懒加载的 `src/core/showcase/` 四大点睛特效（装备/名片 `018` 3D 镭射翻转闪卡、文档/豆瓣 `006` 翻书卡、归档 `019` Time Machine 时光机、图库/商城 `021` CoverFlow 精选展廊），并完成 `v1.0.0` 全链路验收与正式发布包复核。

**Architecture:** `src/core/catalog/` 统一收拢 Explorer（归档/分类/标签/作者）、Moments、Photos、Links、Friends、Douban、Bangumis、Steam、Equipments、Shop 的分页/无限流加载、代次序号防竞态（`requestId` + `AbortSignal`）、本地即时过滤与首批前 8 项交错入场，配合 Phase 3 的 10 个共享原语将各应用高度重复的布局与状态样式大幅削减。全部 15 个窗口应用统一响应 `.window-body` 的 `@container windowframe`（`480px / 720px / 960px / 1200px`），彻底解决桌面窄窗裁切。`src/core/showcase/` 下的四项高级视觉交互全部拆为按需动态 `import()` 独立 chunk（首屏与普通阅读页 `0 B` 开销），最后依据 `AGENTS.md` 与 `theme-sky-blog-3-commit-sync` 完成 `1.0.0` 版本同步与正式 ZIP 制品校验。

**Tech Stack:** TypeScript, CSS Container Queries (`@container windowframe`), CSS 3D Transforms & Custom Properties, Svelte `5.53.10` (`shop`), Alpine.js `3.17.3`, Playwright `1.63.0`, `@halo-dev/theme-package-cli@1.2.0`, `pnpm@12.5.1`.

**Spec:** `docs/superpowers/specs/2026-12-07-v1-macos27-architecture-and-design-spec.md`（§1, §3.6, §4, §5）

## Global Constraints

- 包管理器固定使用 `pnpm`（严禁 `npm`）；Git 固定在 `main` 分支工作（严禁新建分支或 worktree）；严格遵守 `.agents/skills/theme-sky-blog-3-commit-sync/SKILL.md` 授权边界——未经明确授权不执行 `git add / commit / tag / push`。
- 容器响应优先准则：所有处于 `#window-frame-root` 内的应用布局断点必须基于 `@container windowframe (min-width: 480px | 720px | 960px | 1200px)`，仅壳层顶栏/Dock/全屏移动端外壳保留视口 `@media`。
- 点睛特效克制与零首屏污染：`src/core/showcase/{holo-card,book-card,time-machine,coverflow}.ts` 必须通过动态 `import()` 按需加载，严禁进入 `shell-core` 或 `reader` 静态导入闭包；严禁在普通文章列表使用 3D 闪卡。
- 正式发布包铁律：`docs/**`、`scripts/**`、`output/**`、`screenshots/**`、`templates/assets/images/shop-demo` 及根目录调试截图严禁进入 `dist/theme-sky-blog-3-1.0.0.zip`；`pnpm run build` 必须自动写入 `THIRD_PARTY_NOTICES.md` 并通过 `verify-release-package.mjs`。

## Review Focus

- 桌面窄窗口（`1440px` 视口内缩窄窗口至 `520px`）零横向裁切：在桌面宽视口下将 Docsme、Shop、Reader、Archives、Photos、Douban 窗口拖拽缩窄至 `520px` 时，侧边栏与工具栏必须通过 `@container windowframe` 自动折叠为紧凑布局，`.window-body` 横向溢出为零（`scrollWidth <= clientWidth + 1`）。
- 无限流与即时筛选的并发竞态防护：分页第 2 页慢请求在途时快速切换分类筛选或输入搜索词，旧代次请求必须被 `AbortController` 作废且绝不追加到新筛选结果中；无匹配结果与网络失败分别展示可一键清空筛选或原地重试的 `StatePlaceholder`。
- 4 大点睛特效的无障碍、键盘可达与 Swup 销毁零泄漏：`holo-card` 必须支持键盘聚焦后按 `Enter / Space` 翻转查看卡背硬件规格，并在 `prefers-reduced-motion: reduce` 下冻结鼠标倾斜光斑；Swup 切页触发页面 `AbortSignal` 时，全部 3D 指针/滚轮/键盘监听器必须在当帧干净卸载。
- `1.0.0` 发布制品完整性与体积溯源：`package.json` 与 `theme.yaml` 版本一致为 `1.0.0`，正式 ZIP 包含 `ui-plugin/dist/ui-plugin.json`、`templates/assets/asset-manifest.json`、双份 `THIRD_PARTY_NOTICES.md`，与上一正式 ZIP 对比条目变化可完整解释。

---

## File Structure

### 新建文件
- `src/core/catalog/types.ts` & `src/core/catalog/index.ts` — `createCatalogController(root, options)`（统一管理无限流 `IntersectionObserver` / 分页加载、`requestId + AbortSignal` 防竞态、客户端即时关键字/标签过滤、`017/022` 状态切换与首批前 8 张卡片 `027` 交错入场）。
- `src/core/motion/inline-feedback.ts` — Amicro 行内微交互原语：点赞弹性图标 morph + `tabular-nums` 滚轮数字递增、代码/链接复制勾号 morph、商城数量加减器与徽章弹性跳动、`014` 卡片删除微缩消散离场 + 可撤销 `showToast`。
- `src/core/showcase/holo-card.ts` & `src/core/showcase/holo-card.css` — [独立动态 chunk] `018` 3D 倾斜翻转光学闪卡（支持后台 7 种单件装备材质 `holo-iridescent / holo / iridescent / pearl / sparkle / chrome / etched`、鼠标光学折射、点击或键盘 `Enter/Space` 翻转卡背参数、`prefers-reduced-motion` 静态高光回退）。
- `src/core/showcase/book-card.ts` & `src/core/showcase/book-card.css` — [独立动态 chunk] `006` 悬停微翻开 3D 书本封面卡片（仅服务 Docsme 资料库首页与 Douban 读书网格）。
- `src/core/showcase/time-machine.ts` & `src/core/showcase/time-machine.css` — [独立动态 chunk] `019` + Amicro macOS Time Machine 年份景深叠卡穿梭器（仅服务 Archives 归档窗口「时光机视图」模式，支持滚轮/上下方向键穿梭年份）。
- `src/core/showcase/coverflow.ts` & `src/core/showcase/coverflow.css` — [独立动态 chunk] `021` macOS CoverFlow 景深精选画廊（仅服务 Photos 精选集顶栏与 Shop 探索专题头图，支持触控滑动与左右方向键）。
- `scripts/verify-catalog-engine.test.mjs`、`scripts/verify-window-container-queries.test.mjs`、`scripts/verify-showcase-lazy-and-a11y.test.mjs`、`scripts/verify-v1-release-live.mjs` — 目录引擎、容器查询、点睛特效按需分包及 `v1.0.0` 全链路实站验收测试。

### 修改文件
- 15 个应用运行时、模板与样式目录：
  - `src/apps/reader/**` & `templates/post.html`, `templates/page.html`（接入 `L3` 温润纸面、`@container windowframe` 窄窗自动收起浮动目录、滚动折叠小标题栏、`Post` 版权与 AI 参与声明徽章卡、点赞/复制/分享 Amicro 行内微交互、`024` 首图柔焦显影）。
  - `src/apps/docsme/**` & `templates/doc*.html`（对齐 `008` 三栏自适应 Wiki 容器布局，资料库书架页按需加载 `book-card.ts`）。
  - `src/apps/explorer/**` & `templates/{archives,categories,tags,author}.html`（统一接入 `createCatalogController` + `L2` 彩色语义侧栏；`archives` 顶部增加「分栏列表 / 时光机」分段胶囊并按需加载 `time-machine.ts`）。
  - `src/apps/moments/**`, `src/apps/links/**`, `src/apps/friends/**` & 对应模板（接入 `createCatalogController`、评论/留言 `012` 气泡光泽、删除本人瞬间 `014` 微缩消散 + 5s 撤销 Toast）。
  - `src/apps/photos/**` & `templates/photos*.html`（接入 `createCatalogController`、`024` 大图查看器柔焦显影、可选精选集顶栏按需加载 `coverflow.ts`）。
  - `src/apps/{douban,bangumis,steam,equipments}/**` & 对应模板（共享媒体馆卡片与筛选底座；`douban` 读书分类按需加载 `book-card.ts`；`equipments` 读取 `data-card-finish` 按需加载 `holo-card.ts`）。
  - `src/apps/shop/**` & `templates/shop/**/*.html`（迁移 `@container windowframe`、接入 `TactileButton` / `FilterToolbar` / 数量加减器微反馈、探索页顶栏专题可选按需加载 `coverflow.ts`）。
  - `src/apps/auth/**` & `templates/login.html`（对齐 macOS 27 `L1` 锁屏主卡光学材质与 Passkey/密码流畅切换）。
  - `src/widgets/system/**`（桌面「个人名片」小组件可选启用单张轻量 `holo-card.ts` 点睛）。
- 发布与文档同步文件（按 `theme-sky-blog-3-commit-sync`）：`package.json`、`theme.yaml`、`THIRD_PARTY_NOTICES.md`、`templates/assets/licenses/THIRD_PARTY_NOTICES.md`、`README.md`、`docs/项目进度.md`、`docs/架构总览.md`、`docs/发布说明.md`。

---

## Tasks

### Task 1: 构建 `src/core/catalog/` 统一流式目录微内核与 `inline-feedback.ts` 行内微交互原语

**Files:**
- Create: `src/core/catalog/types.ts`
- Create: `src/core/catalog/index.ts`
- Create: `src/core/motion/inline-feedback.ts`
- Modify: `src/core/motion/index.ts`
- Test: `scripts/verify-catalog-engine.test.mjs`

**Interfaces:**
- Produces:
  - `createCatalogController(root: HTMLElement, opts: CatalogOptions): CatalogController` (`loadNextPage()`, `applyFilter(query)`, `retry()`, `destroy()`, linked to page `AbortSignal`)
  - `bindInlineUpvoteFeedback(button: HTMLElement, signal?: AbortSignal): void`
  - `bindCopyMorphFeedback(button: HTMLElement, getText: () => string, signal?: AbortSignal): void`
  - `animateCardDissolveWithUndo(cardEl: HTMLElement, opts: { message: string; onCommit: () => Promise<void> }): void`

- [ ] **Step 1: 编写目录引擎防竞态、空态恢复与行内微交互零 CLS 测试 `scripts/verify-catalog-engine.test.mjs`（RED）**

```js
import test from 'node:test';
import assert from 'node:assert/strict';

test('aborts in-flight page-2 load when filter changes so stale items never append into filtered catalog', async () => {
  // 触发 loadNextPage()（慢 250ms）-> 30ms 后调用 applyFilter({ tag: 'macos' })
  // 断言第 2 页慢响应被丢弃，DOM 仅含 'macos' 匹配项，且首批交错延迟仅作用于前 8 项
});

test('renders recoverable empty-filter and network-error StatePlaceholders and clears/retries cleanly', async () => {
  // 搜索无结果 -> 展示 data-state="no-results" + 清空筛选按钮；点击清空 -> 恢复原列表
  // 网络 500 -> 展示 data-state="error" + 重试按钮；点击重试 -> 成功加载
});
```

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test scripts/verify-catalog-engine.test.mjs`
Expected: FAIL（`src/core/catalog/index.ts` 尚未创建）。

- [ ] **Step 3: 实现 `src/core/catalog/` 与 `src/core/motion/inline-feedback.ts`**

实现带递增 `generationId` + 子 `AbortController` 的分页/无限滚动加载器、`017/022` 四态加载与三类空状态切换、前 8 项 `20ms` 交错入场，以及点赞滚轮计数、复制勾号 morph、加购弹性跳动与 `014` 微缩消散离场 + `showToast` 撤销联动。

- [ ] **Step 4: 运行目录引擎单元测试与 TS 检查（GREEN）**

Run: `pnpm exec tsc --noEmit && node --test scripts/verify-catalog-engine.test.mjs`
Expected: PASS。

- [ ] **Step 5: 记录已验证变更**

记录 `core/catalog` 与 `inline-feedback` 公开接口；保持未提交状态。

---

### Task 2: 全部 15 个窗口应用迁移至 `@container windowframe`、共享原语与通用滚动折叠标题栏

**Files:**
- Modify: `src/shell/desktop-shell/styles/desktop/window.css`（确保 `.window-body` 固定声明 `container: windowframe / inline-size` 并接入 `.sky-window-subheader` 滚动折叠吸顶栏）
- Modify: `src/apps/{reader,docsme,explorer,moments,photos,links,friends,douban,bangumis,steam,equipments,shop,auth}/**` & 对应 `templates/**/*.html`
- Test: `scripts/verify-window-container-queries.test.mjs`

**Interfaces:**
- Consumes: `src/design-system/primitives/*`, `createCatalogController`, `bindInlineUpvoteFeedback`, `bindCopyMorphFeedback`, `animateCardDissolveWithUndo`.
- Produces: Unified `@container windowframe` responsiveness (`480px / 720px / 960px / 1200px`) across all window apps, Reader `Post` copyright/AI declaration card, `012` message bubbles in Moments/Links, and net reduction of duplicated per-app CSS/JS pagination boilerplate.

- [ ] **Step 1: 编写窗口容器查询覆盖率与窄窗零横向溢出契约测试 `scripts/verify-window-container-queries.test.mjs`（RED）**

```js
import test from 'node:test';
import assert from 'node:assert/strict';

test('migrates window-internal app layout breakpoints from viewport @media to @container windowframe', () => {
  // 扫描 src/apps/{reader,docsme,explorer,moments,photos,links,douban,bangumis,steam,equipments,shop}/**/*.css：
  // 断言全部主分栏应用均包含 @container windowframe 规则，不再依赖仅看浏览器总宽度的桌面多栏断点
});
```

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test scripts/verify-window-container-queries.test.mjs`
Expected: FAIL（当前多数 App 仍依赖 `@media (max-width: 768px / 1024px)` 视口断点）。

- [ ] **Step 3: 分组推进 15 个应用的容器化、共享原语复用与细节打磨**

1. **阅读与文档组（`reader`, `docsme`）**：`reader` 实装 `L3` 纸面、窄窗自动折叠目录、滚动折叠小标题顶栏、`Post` 版权/AI 声明卡片、代码块复制 morph 与点赞滚轮反馈；`docsme` 实装 `008` 三栏 `@container windowframe` Wiki 布局。
2. **探索与社交组（`explorer` 归档/分类/标签/作者、`moments`、`links`、`friends`、`photos`）**：统一接入 `createCatalogController`、`L2` 彩色语义图标侧栏、`FilterToolbar` 与 `StatePlaceholder`；`moments` 与 `links` 互动区应用 `012` 气泡光泽与 `014` 删除消散撤销。
3. **媒体馆、装备、商城与锁屏组（`douban`, `bangumis`, `steam`, `equipments`, `shop`, `auth`）**：四大媒体收藏页共用统一画廊卡片与容器断点；`shop` 完成容器化双栏/三栏自适应与加减器微交互；`auth` 对齐 macOS 27 锁屏光学主卡。

- [ ] **Step 4: 运行容器查询测试、全量现有应用专项契约与构建（GREEN）**

Run: `node --test scripts/verify-window-container-queries.test.mjs && pnpm exec tsc --noEmit && pnpm run build-only && pnpm run verify:docsme && pnpm run verify:moments && pnpm run verify:links && pnpm run verify:commerce`
Expected: 全部 PASS，且各 App CSS 产物体积显著下降。

- [ ] **Step 5: 记录已验证变更**

记录 15 个 App 迁移清单与样式净减行数；保持未提交状态。

---

### Task 3: 实现 `src/core/showcase/` 四大按需懒加载高级点睛特效（`018 / 006 / 019 / 021`）

**Files:**
- Create: `src/core/showcase/holo-card.ts` & `src/core/showcase/holo-card.css`
- Create: `src/core/showcase/book-card.ts` & `src/core/showcase/book-card.css`
- Create: `src/core/showcase/time-machine.ts` & `src/core/showcase/time-machine.css`
- Create: `src/core/showcase/coverflow.ts` & `src/core/showcase/coverflow.css`
- Modify: `src/apps/equipments/runtime.js` & `templates/equipments.html`
- Modify: `src/widgets/system/**`（个人名片小组件可选单卡点睛）
- Modify: `src/apps/docsme/runtime.js` & `src/apps/douban/runtime.js`
- Modify: `src/apps/explorer/archives/**` & `templates/archives.html`
- Modify: `src/apps/photos/runtime.js` & `src/apps/shop/**`
- Test: `scripts/verify-showcase-lazy-and-a11y.test.mjs`

**Interfaces:**
- Produces 4 dynamic-import-only showcase modules (all accepting `{ signal: AbortSignal }`):
  - `mountHoloCards(root: ParentNode, opts: { signal: AbortSignal }): void` (`018`, 7 optical finishes + click/Enter/Space card-back flip)
  - `mountBookCards(root: ParentNode, opts: { signal: AbortSignal }): void` (`006`, 3D book spine & page-fan hover)
  - `mountTimeMachineArchive(root: HTMLElement, opts: { signal: AbortSignal }): TimeMachineHandle` (`019`, year depth stack with wheel & Up/Down key navigation)
  - `mountCoverFlowStage(root: HTMLElement, opts: { signal: AbortSignal }): CoverFlowHandle` (`021`, 3D depth carousel with pointer swipe & Left/Right key navigation)

- [ ] **Step 1: 编写点睛特效首屏零污染、无障碍键盘可达与 Swup 销毁测试 `scripts/verify-showcase-lazy-and-a11y.test.mjs`（RED）**

```js
import test from 'node:test';
import assert from 'node:assert/strict';

test('keeps all 4 showcase chunks strictly out of shell-core and reader static import closures', () => {
  // 构建产物静态闭包分析：shell-core/index.js 与 reader/index.js 静态依赖树中 0 命中 holo-card / book-card / time-machine / coverflow
});

test('supports keyboard Enter/Space card-back flip on holo-card, freezes tilt on prefers-reduced-motion, and cleans up listeners on AbortSignal', () => {
  // 聚焦 .sky-holo-card 按 Enter -> aria-expanded / data-flipped === 'true'，卡背规格可读
  // abortController.abort() -> 后续 pointermove / keydown 不再触发任何状态变更
});
```

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test scripts/verify-showcase-lazy-and-a11y.test.mjs`
Expected: FAIL（`src/core/showcase/` 尚未创建）。

- [ ] **Step 3: 实现四大点睛模块并按精确场景边界动态接入**

1. `holo-card.ts`：仅在 `equipments` 窗口与桌面个人名片小组件检测到 `[data-holo-card]` 时动态 `import()`，读取 Phase 2 配置的 7 种 `data-card-finish` 渲染对应光学虹彩图层与卡背硬件参数。
2. `book-card.ts`：仅在 `docsme` 书架首页与 `douban` 读书分类检测到 `[data-book-card]` 时动态 `import()`。
3. `time-machine.ts`：仅在 `archives` 窗口用户点击切换到「时光机」胶囊（或后台设为默认时光机视图）时动态 `import()`，默认保留清爽双栏列表可随时无缝切回。
4. `coverflow.ts`：仅在 `photos` 精选集顶栏或 `shop` 探索页精选头图存在 `[data-coverflow-stage]` 时动态 `import()`。

- [ ] **Step 4: 构建并运行点睛分包、键盘无障碍与资源预算检查（GREEN）**

Run: `pnpm exec tsc --noEmit && pnpm run build-only && node --test scripts/verify-showcase-lazy-and-a11y.test.mjs && pnpm run verify:asset-budget`
Expected: 全部 PASS，4 个特效均生成为独立按需 chunk，`shell-core` 与 `reader` 零增量。

- [ ] **Step 5: 记录已验证变更**

记录 4 个 showcase chunk 的 gzip 字节数（每个预期 `2–5 KiB`）与接入页面；保持未提交状态。

---

### Task 4: `v1.0.0` 版本同步、文档对齐、Halo `8090` 全矩阵实站验收与正式发布包复核

**Files:**
- Create: `scripts/verify-v1-release-live.mjs`
- Modify: `package.json`（`"version": "1.0.0"`，将 Phase 5 测试并入 `verify:contracts`）
- Modify: `theme.yaml`（`spec.version: "1.0.0"`）
- Modify: `THIRD_PARTY_NOTICES.md`, `templates/assets/licenses/THIRD_PARTY_NOTICES.md`
- Modify: `README.md`, `docs/项目进度.md`, `docs/架构总览.md`, `docs/发布说明.md`（遵循 `.agents/skills/theme-sky-blog-3-commit-sync/SKILL.md`）

**Interfaces:**
- Consumes: All deliverables from Phases 1–5.
- Produces: Verified `dist/theme-sky-blog-3-1.0.0.zip` release candidate passing `pnpm run check`, `pnpm run verify:reload`, `pnpm run smoke:playwright`, `verify-v1-release-live.mjs`, and `pnpm run verify:release-package`.

- [ ] **Step 1: 同步 `1.0.0` 版本号、第三方许可声明与归属文档**

将 `package.json` 与 `theme.yaml` 同步更新为 `1.0.0`；按 `theme-sky-blog-3-commit-sync` 规范同步 `README.md`（纯正 Swup 4、macOS 27 分场景液态玻璃与后台 6 分组能力摘要）、`docs/架构总览.md`、`docs/项目进度.md` 与 `docs/发布说明.md`（仅更新有实测证据支撑的条目，不篡改未经重验的上游插件最新版本号）。

- [ ] **Step 2: 编写 `8090` 全链路综合验收脚本 `scripts/verify-v1-release-live.mjs`**

在 `http://localhost:8090` 上自动执行跨阶段端到端回归：
1. 首屏 `0` 次 `asset-manifest.json` 请求，`window.pjax === undefined`；
2. 桌面宽屏（`1440×900`）内把 Docsme、Shop、Reader、Archives 窗口缩窄至 `520px` 核验 `scrollWidth <= clientWidth + 1`；
3. 遍历验证装备 3D 闪卡键盘翻转、文档翻书卡、归档时光机切换、图库/商城 CoverFlow、外观液态玻璃透明度滑块与跨窗口连续性转场均 `0` 运行时错误；
4. 移动端（`390×844`）与 `prefers-reduced-motion / prefers-reduced-transparency` 无障碍模式全绿通过。

- [ ] **Step 3: 执行正式构建打包、全量离线门禁、实站重载与正式 ZIP 供应链校验**

Run: `pnpm run notices:generate && pnpm run build && pnpm run check && pnpm run verify:reload && SMOKE_BASE_URL=${HALO_BASE_URL:-http://localhost:8090} pnpm run smoke:playwright && node scripts/verify-v1-release-live.mjs && pnpm run verify:release-package "dist/theme-sky-blog-3-1.0.0.zip"`
Expected:
1. `pnpm run build` 自动完成前台 Vite 构建、`ui-plugin` 构建、主题打包、写入第三方声明并通过 `verify-release-package.mjs`；
2. `pnpm run check`、`verify:reload`、`smoke:playwright`、`verify-v1-release-live.mjs` 全部退出码 `0`；
3. 输出 `dist/theme-sky-blog-3-1.0.0.zip` 的条目数、字节大小、SHA-256，并与上一正式 ZIP 比对确认无任何 `docs/**`、`scripts/**`、`output/**`、`screenshots/**` 或 `shop-demo` 开发文件混入。

- [ ] **Step 4: 记录 `v1.0.0` 封版复核报告并移交用户裁决 Git 操作**

输出完整的五阶段测试通过清单、性能/体积前后对比表与 `dist/theme-sky-blog-3-1.0.0.zip` SHA-256 指纹；严格按 `theme-sky-blog-3-commit-sync` 保持工作区未暂存/未提交/未打 Tag 状态，交由用户确认是否执行本地提交或发版。
