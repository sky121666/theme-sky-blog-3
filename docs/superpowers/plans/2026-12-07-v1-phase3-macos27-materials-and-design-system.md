# Sky Blog 3 v1.0 Phase 3：macOS 27 四级材质系统、同心连续圆角与中西文精排设计系统 Implementation Plan

> **For agentic workers:** Use the already selected execution method. Inline execution can use `engineering-executing-plans`; authorized independent tasks may use a separately verified delegation workflow; the optional `engineering-subagent-driven-development` adapter is not installed by default. Read the spec and carry forward current authorization and restrictions (`main` branch only, `pnpm` only, no feature branches or worktrees, no commits unless explicitly authorized). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 落地 `src/design-system/`（`tokens/`、`materials/`、`primitives/`），实现对齐 **macOS 27** 的「非全局、分场景、无级透明滑块驱动」四级光学材质架构、5 级 `r = R - p` 连续曲率同心圆角、6 组标准缓动曲线、中西文精排（`007`）、零布局偏移（`028`）、移动端原生触控规范（`023`）以及 10 个跨窗口共享 UI 原语，清退全仓散落的 225 处 `backdrop-filter`、61 种杂乱圆角与全部 `transition: all`。

**Architecture:** 在 Tailwind CSS v4 `@layer` 体系下建立三层设计系统：`tokens/` 注册 `@property --sky-glass-clarity`、语义色阶、同心圆角（渐进增强 `corner-shape: superellipse(1.25)`）、6 组缓动曲线与中西文精排规则；`materials/` 严格界定 `L1` 液态玻璃（仅限 OS 悬浮壳层与浮层，配 `0.5px` 暗色结构边 + 双层锐利内高光 + 噪点柔化 + `64×36` `OffscreenCanvas` 壁纸亮度采样 + Chromium 3 大静态容器边缘微折射透镜池）、`L2` 彩色语义图标高阻尼侧栏、`L3` 100% 不透明温润实色阅读/工作画布与 `L4` 多层高对比应用图标；`primitives/` 封装 10 个共享 UI 原语供壳层与 15 个窗口应用直接复用。

**Tech Stack:** Tailwind CSS `4.3.3`, CSS `@property` / `@supports (corner-shape: superellipse(1.25))` / `@starting-style`, TypeScript (`OffscreenCanvas` 64×36 sampler & Chromium SVG `feDisplacementMap` refraction pool), Halo `>=2.27.0`, `pnpm@12.5.1`.

**Spec:** `docs/superpowers/specs/2026-12-07-v1-macos27-architecture-and-design-spec.md`（§1, §2, §3.4, §4, §5）

## Global Constraints

- 包管理器固定使用 `pnpm`（严禁 `npm`）；Git 固定只使用 `main` 分支（严禁创建分支或 worktree）；未经明确授权不执行 `git commit` / `git push`。
- 严禁全局滥用液态玻璃与“玻璃叠玻璃”：业务 CSS（`src/apps/**`、`src/widgets/**`）禁止私自声明裸 `backdrop-filter`，所有半透模糊表面必须且仅能通过 `src/design-system/materials/` 的 `L1 (.surface-liquid-glass)` 与 `L2 (.surface-vibrancy-sidebar)` 类或 `@apply` 消费；`.surface-liquid-glass .surface-liquid-glass` 与 `.surface-grounded-canvas` 内计算出的 `backdrop-filter` 必须为 `none`。
- 全仓 `src/**/*.css` 与 `.svelte` 样式中 `transition: all` 必须清零；`:hover` 位移/浮起变换必须包裹在 `@media (hover: hover) and (pointer: fine)` 内。
- 资源预算红线：新增设计系统后，`shell-core` CSS gzip 仍须严格保持 `< 48 KiB`（通过合并清理壳层与组件重复样式实现净减重）。
- 完整检查遵循 `AGENTS.md`：先 `pnpm run build-only`，再执行离线契约、`pnpm run verify:reload` 与 Playwright 桌面/移动双端真页对比度及材质审计。

## Review Focus

- 严防“玻璃叠玻璃”与阅读区透底伤眼：通知中心内部单条通知卡、小组件内部子块、下拉菜单二级项以及 Reader/Docsme/Shop/Moments/设置表单主画布均不得产生嵌套 `backdrop-filter`；亮/暗模式与任意壁纸下正文对比度须 `>= 4.5:1`（WCAG AA）。
- 跨域壁纸 `SecurityError` 静默回退与无障碍降透明适配：当壁纸来自无 CORS 头的第三方图床或加载失败时，`sampleWallpaperOptics()` 必须捕获异常不报控制台错误并回退 `--sky-wallpaper-luma: 0.45`；系统开启 `prefers-reduced-transparency: reduce` 或滑块拉至 `100` 时自动切换为高对比不透明磨砂面。
- SVG 边缘折射透镜的浏览器兼容与交互零掉帧：SVG `backdrop-filter: url(#sky-macos27-edge-refraction)` 仅在特性检测通过的 Chromium 桌面端挂载于 Dock 托盘、锁屏主卡、Spotlight 搜索框 3 个静态容器；Safari/Firefox/移动端或 `html[data-window-interacting="true"]` 拖拽缩放期必须自动旁路为标准模糊层。
- 零布局偏移（Zero CLS）与移动端 `44×44px` 触控热区：按钮 `默认 -> 加载中 -> 已成功` 状态切换宽度变化须为 `0px`；分段胶囊切换不因字重变化挤压相邻项；手机端（`390×844`）无 `:hover` 粘滞且顶栏/底栏按钮热区 `>= 44×44px`。

---

## File Structure

### 新建文件
- `src/design-system/tokens/properties.css` — 注册 CSS `@property --sky-glass-clarity`、`@property --sky-wallpaper-luma`、语义颜色与阴影层级变量。
- `src/design-system/tokens/geometry-motion.css` — 5 级 `r = R - p` 同心圆角阶梯（`18px / 12px / 10px / 7px / 5px` + `@supports (corner-shape: superellipse(1.25))`）、4px 间距栅格、6 组标准缓动曲线（`--ease-out`、`--ease-out-strong`、`--ease-in`、`--ease-in-out`、`--ease-overshoot`、`--ease-spring`）与 `prefers-reduced-motion` 全局折叠规则。
- `src/design-system/tokens/typography-mobile.css` — `007` 中西文精排（`text-wrap: balance/pretty`、`:lang(zh)` `text-autospace` & `text-spacing-trim`、`tabular-nums`）、`028` 零 CLS 辅助类与 `023` `100dvh` + `safe-area-inset` 移动端规范。
- `src/design-system/materials/liquid-glass.css` — `L1` `.surface-liquid-glass`（含 `--sky-glass-clarity` 连续联动、`0.5px` 深色结构外边、双层锐利内高光、`1.5%` 噪点柔化层、嵌套子层自动禁用 `backdrop-filter` 与 `prefers-reduced-transparency` 回退）。
- `src/design-system/materials/vibrancy-and-canvas.css` — `L2` `.surface-vibrancy-sidebar`（配 `.sky-sidebar-icon--{blue,purple,pink,orange,green,teal,amber,slate}` macOS 27 彩色语义图标）、`L3` `.surface-grounded-canvas`（三级温润不透明实色阶）与 `L4` `.icon-macos27-layered`（多层景深高对比应用图标底座）。
- `src/design-system/materials/wallpaper-optics.ts` — `sampleWallpaperOptics(imgUrl)`（`64×36` `OffscreenCanvas` 亮度采样、防跨域污染静默回退、平滑更新 `--sky-wallpaper-luma`）。
- `src/design-system/materials/refraction-pool.ts` — Chromium 特性检测与静态大容器 SVG `feDisplacementMap` 边缘微折射滤镜池（支持 `setWindowInteracting(active)` 拖拽期零开销旁路）。
- `src/design-system/primitives/primitives.css` & `src/design-system/primitives/index.ts` — 10 个跨应用共享 UI 原语（`WindowSplitLayout`、`SidebarNav`、`CollapsibleWindowHeader`、`SegmentedControl`、`TactileButton`、`PopoverMenu`、`ToastCapsule`、`StatePlaceholder`、`MediaFrame`、`FilterToolbar`）。
- `src/design-system/index.css` — 设计系统统一样式总入口。
- `scripts/verify-design-tokens-and-typography.test.mjs`、`scripts/verify-macos27-material-boundaries.test.mjs`、`scripts/verify-ui-primitives.test.mjs` — 设计系统与材质边界契约测试。

### 修改文件
- `src/shell/desktop-shell/styles/desktop/{surface,shell,menubar,dock,window}.css` & `src/apps/auth/styles/**` & `src/widgets/shared/**` — 接入 `src/design-system/index.css`；顶栏、下拉菜单、Dock、小组件外框、通知中心外框、Spotlight、锁屏主卡统一迁移至 `L1 .surface-liquid-glass`；窗口侧栏迁移至 `L2 .surface-vibrancy-sidebar` + 彩色语义图标；窗口正文画布迁移至 `L3 .surface-grounded-canvas`；Dock 与桌面图标升级为 `L4 .icon-macos27-layered`。
- `src/apps/**/*.css` & `.svelte` — 清除私自声明的裸 `backdrop-filter`、非标圆角与全部 11 处 `transition: all`，包裹裸 `:hover` 位移到 `@media (hover: hover) and (pointer: fine)`。
- `scripts/lint-architecture.mjs` — 增加 CSS 架构静态守卫：禁止 `src/apps/**` 与 `src/widgets/**` 直接书写裸 `backdrop-filter` 或 `transition: all`。

---

## Tasks

### Task 1: 建立 `src/design-system/tokens/`（同心连续圆角、6 组标准缓动、中西文精排、零 CLS 与移动端细节）

**Files:**
- Create: `src/design-system/tokens/properties.css`
- Create: `src/design-system/tokens/geometry-motion.css`
- Create: `src/design-system/tokens/typography-mobile.css`
- Modify: `src/apps/**/*.css`, `src/shell/**/*.css`, `src/widgets/**/*.css`, `src/apps/shop/commerce-ui/**/*.svelte`（清除 11 处 `transition: all`，收敛非标圆角与裸 `:hover` 位移）
- Modify: `scripts/lint-architecture.mjs`
- Test: `scripts/verify-design-tokens-and-typography.test.mjs`

**Interfaces:**
- Produces CSS custom properties on `:root`:
  - `--sky-glass-clarity` (`@property <number>`, initial `0.5`), `--sky-wallpaper-luma` (`@property <number>`, initial `0.45`)
  - `--radius-window: 18px`, `--radius-panel: 12px`, `--radius-card: 10px`, `--radius-control: 7px`, `--radius-badge: 5px`, `--radius-pill: 9999px`
  - `--ease-out`, `--ease-out-strong`, `--ease-in`, `--ease-in-out`, `--ease-overshoot`, `--ease-spring`

- [ ] **Step 1: 编写 Token、排版、零 `transition: all` 与悬停媒体门禁测试 `scripts/verify-design-tokens-and-typography.test.mjs`（RED）**

```js
import test from 'node:test';
import assert from 'node:assert/strict';

test('registers @property --sky-glass-clarity, 5 concentric radii with superellipse(1.25), 6 easing tokens, and 007 CJK typography', () => {
  // 校验 tokens/*.css 定义了 5 级圆角、superellipse(1.25)、6 组曲线、text-wrap: balance/pretty、text-autospace、text-spacing-trim、tabular-nums
});

test('enforces zero transition: all and wraps hover translateY/scale transforms inside @media (hover: hover) across src/', () => {
  // 扫描 src/**/*.{css,svelte}：断言 /transition\s*:\s*all\b/ 命中数为 0
});
```

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test scripts/verify-design-tokens-and-typography.test.mjs`
Expected: FAIL（`src/design-system/tokens/` 尚未创建，且现有 CSS 存在 11 处 `transition: all`）。

- [ ] **Step 3: 实现 `src/design-system/tokens/` 并清理全仓 `transition: all` 与裸悬停位移**

1. 按 Spec §3.4 创建 `properties.css`、`geometry-motion.css`、`typography-mobile.css`。
2. 将全仓 11 处 `transition: all` 精确替换为显式属性（`transform, opacity, background-color, border-color, color`）+ 标准 `--ease-*` Token；将卡片/按钮 `:hover` 位移统一收入 `@media (hover: hover) and (pointer: fine)`；在 `scripts/lint-architecture.mjs` 加入 `transition: all` 静态拦截。

- [ ] **Step 4: 运行 Token 测试与架构 lint（GREEN）**

Run: `node --test scripts/verify-design-tokens-and-typography.test.mjs && pnpm run lint`
Expected: PASS。

- [ ] **Step 5: 记录已验证变更**

记录 Token 清单与清理的 `transition: all` 文件列表；保持未提交状态。

---

### Task 2: 实现 macOS 27 四级光学材质系统（`src/design-system/materials/`）、壁纸亮度采样与静态容器微折射池

**Files:**
- Create: `src/design-system/materials/liquid-glass.css`
- Create: `src/design-system/materials/vibrancy-and-canvas.css`
- Create: `src/design-system/materials/wallpaper-optics.ts`
- Create: `src/design-system/materials/refraction-pool.ts`
- Create: `src/design-system/index.css`
- Modify: `src/shell/desktop-shell/styles/desktop/{surface,shell,menubar,dock,window}.css`, `src/apps/**/*.css`, `src/widgets/**/*.css`
- Modify: `scripts/lint-architecture.mjs`
- Test: `scripts/verify-macos27-material-boundaries.test.mjs`

**Interfaces:**
- Produces:
  - CSS surface classes: `.surface-liquid-glass`, `.surface-liquid-glass--refract`, `.surface-vibrancy-sidebar`, `.surface-grounded-canvas`, `.icon-macos27-layered`
  - `sampleWallpaperOptics(imageUrl: string): Promise<{ luma: number; isDarkBackdrop: boolean }>` in `wallpaper-optics.ts`
  - `initRefractionPool(): { setWindowInteracting(active: boolean): void; destroy(): void }` in `refraction-pool.ts`

- [ ] **Step 1: 编写 macOS 27 四级材质边界、跨域回退与折射旁路测试 `scripts/verify-macos27-material-boundaries.test.mjs`（RED）**

```js
import test from 'node:test';
import assert from 'node:assert/strict';

test('forbids raw backdrop-filter in src/apps/** and src/widgets/** and prevents nested glass-on-glass', () => {
  // 1. 静态扫描 src/apps/** 与 src/widgets/** 不含裸 backdrop-filter（统一消费材质类）
  // 2. 校验 liquid-glass.css 明确声明 .surface-liquid-glass .surface-liquid-glass { backdrop-filter: none; }
  // 3. 校验 vibrancy-and-canvas.css 中 .surface-grounded-canvas 不含 backdrop-filter 且背景 alpha === 1
});

test('falls back silently to luma 0.45 when OffscreenCanvas is tainted by cross-origin wallpaper or load fails', async () => {
  const res = await sampleWallpaperOptics('https://cross-origin-broken.invalid/wallpaper.webp');
  assert.equal(res.luma, 0.45);
});

test('enables SVG edge refraction only on Chromium desktop when not interacting and disables it during drag or on Safari/mobile', () => {
  // 模拟 UA Safari / mobile -> data-refraction-ready !== 'true'
  // 模拟 Chromium -> setWindowInteracting(true) -> html.dataset.windowInteracting === 'true'（CSS 自动切回标准 blur）
});
```

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test scripts/verify-macos27-material-boundaries.test.mjs`
Expected: FAIL（`materials/` 尚未创建，且 `src/apps/**` 与 `src/widgets/**` 仍散落大量裸 `backdrop-filter`）。

- [ ] **Step 3: 实现四级光学材质、壁纸采样器与折射透镜池，并收拢全仓 225 处 `backdrop-filter`**

1. 实现 `liquid-glass.css`（L1 光学公式、随 `--sky-glass-clarity` 连续插值、`0.5px` 暗边 + 双层镜面内高光、噪点层、禁嵌套玻璃与 `prefers-reduced-transparency` 回退）与 `vibrancy-and-canvas.css`（L2 着色侧栏 + 8 色语义侧栏图标、L3 三级不透明实色阅读画布、L4 多层高对比应用图标）。
2. 实现 `wallpaper-optics.ts`（`64×36` 下采样计算感知亮度 `0.2126R + 0.7152G + 0.0722B`，异常静默回退 `0.45`）与 `refraction-pool.ts`（仅 Chromium 桌面注入隐藏 SVG `#sky-macos27-edge-refraction`，仅绑定 Dock、锁屏主卡、Spotlight，拖拽/缩放自动旁路）。
3. 将壳层、小组件与 15 个 App 的表面严格归位至 L1/L2/L3/L4，清退业务 CSS 中的裸 `backdrop-filter`，并在 `scripts/lint-architecture.mjs` 启用裸 `backdrop-filter` 守卫。

- [ ] **Step 4: 运行材质边界测试、架构 lint 与构建体积门禁（GREEN）**

Run: `node --test scripts/verify-macos27-material-boundaries.test.mjs && pnpm exec tsc --noEmit && pnpm run lint && pnpm run build-only && pnpm run verify:asset-budget`
Expected: 全部 PASS，且 `shell-core` CSS gzip `< 48 KiB`。

- [ ] **Step 5: 记录已验证变更**

记录四级材质归位表与 CSS 体积变化；保持未提交状态。

---

### Task 3: 构建 10 个跨应用共享 macOS 27 UI 原语（`src/design-system/primitives/`）

**Files:**
- Create: `src/design-system/primitives/primitives.css`
- Create: `src/design-system/primitives/index.ts`
- Modify: `src/design-system/index.css`
- Test: `scripts/verify-ui-primitives.test.mjs`

**Interfaces:**
- Produces:
  - Standard classes & lightweight helpers for Spec §3.4's 10 primitives:
    1. `.sky-split-layout` (`WindowSplitLayout` with `@container windowframe`)
    2. `.sky-sidebar-nav` & `.sky-sidebar-icon--*` (`SidebarNav`)
    3. `.sky-window-subheader` (`CollapsibleWindowHeader`)
    4. `.sky-segmented` (`SegmentedControl`, zero font-weight width jump)
    5. `.sky-btn` (`TactileButton`, `001` top highlight + `:active scale(0.97)` + CSS Grid zero-CLS loading/done overlay + `min-height: 44px` on coarse pointer)
    6. `.sky-popover-menu` (`PopoverMenu`)
    7. `.sky-toast-capsule` (`ToastCapsule`)
    8. `.sky-state-placeholder` (`StatePlaceholder` for `017` 4 loading states & `022` empty / no-result / error states)
    9. `.sky-media-frame` (`MediaFrame` with explicit `aspect-ratio` + `024` soft optical reveal on image decode)
    10. `.sky-filter-toolbar` (`FilterToolbar`)
  - `bindOpticalMediaReveal(root: ParentNode, signal?: AbortSignal): void` in `src/design-system/primitives/index.ts`

- [ ] **Step 1: 编写 10 大共享原语零 CLS、触控热区与图片显影测试 `scripts/verify-ui-primitives.test.mjs`（RED）**

```js
import test from 'node:test';
import assert from 'node:assert/strict';

test('locks TactileButton width across idle/loading/done via single-cell grid stack and enforces >=44px coarse-pointer target', () => {
  // 校验 .sky-btn__stack > * 共处 grid-area: 1 / 1，非激活态 visibility: hidden 不塌缩宽度
  // 校验 @media (pointer: coarse) 下交互控件 min-height / min-width >= 44px
});

test('marks decoded MediaFrame images ready without white flash and skips blur transition when already cached', async () => {
  // img.complete === true && naturalWidth > 0 -> 同步标记 data-media-ready="instant"（0ms 无闪烁）
  // 异步 decode 完成 -> 标记 data-media-ready="revealed"
});
```

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test scripts/verify-ui-primitives.test.mjs`
Expected: FAIL（`src/design-system/primitives/` 尚未创建）。

- [ ] **Step 3: 实现 `primitives.css` 与 `primitives/index.ts` 并接入 `design-system/index.css`**

按 Spec §3.4 实现全部 10 个共享原语样式与轻量无框架辅助函数（含已缓存图片 0ms 直显、未缓存图片解码柔焦显影、分段胶囊防撑宽、粗指针 `44×44px` 最小热区）。

- [ ] **Step 4: 运行原语测试与构建检查（GREEN）**

Run: `node --test scripts/verify-ui-primitives.test.mjs && pnpm exec tsc --noEmit && pnpm run build-only`
Expected: PASS。

- [ ] **Step 5: 记录已验证变更**

记录 10 个共享原语类名契约；保持未提交状态。

---

### Task 4: Halo `8090` 双端材质光学、可读性对比度与滑块联动实站验收

**Files:**
- Create: `scripts/verify-design-system-live.mjs`
- Modify: `package.json`（将 Phase 3 离线测试并入 `verify:contracts`）

**Interfaces:**
- Consumes: Tasks 1–3 design system & Phase 2 `--sky-glass-clarity` config binding.
- Produces: Live Playwright verification across Light/Dark modes and `glass_clarity` values (`0`, `50`, `100`) on `http://localhost:8090`.

- [ ] **Step 1: 编写 `8090` 实站材质分层与对比度验证脚本 `scripts/verify-design-system-live.mjs`**

在 Playwright 桌面（`1440×900`）与手机（`390×844`）视口下自动核验：
1. MenuBar、Dock、小组件、锁屏主卡应用 `L1 .surface-liquid-glass`；拖动外观「液态玻璃透明度滑块」从 `0 -> 50 -> 100` 时，`getComputedStyle` 模糊半径与底色不透明度实时连续变化；
2. 嵌套在小组件/通知中心内部的子项及 Reader / Docsme / Shop 正文画布计算 `backdropFilter === 'none'`；
3. Finder / Docsme / Shop / 系统设置左侧边栏呈现 `L2` 着色材质与彩色语义图标；
4. 手机视口下核心顶栏/导航按钮包围盒 `>= 44×44px`。

- [ ] **Step 2: 执行全量构建、离线门禁、`8090` 重载与双端真页材质验收**

Run: `pnpm run check && pnpm run verify:reload && SMOKE_BASE_URL=${HALO_BASE_URL:-http://localhost:8090} pnpm run smoke:playwright && node scripts/verify-design-system-live.mjs`
Expected: 全部 PASS，0 console/pageerror。

- [ ] **Step 3: 记录 Phase 3 完整验收基线**

归档亮/暗模式与三档玻璃透明度实测数据及 diff；保持未提交状态，等待用户审阅或进入 Phase 4。
