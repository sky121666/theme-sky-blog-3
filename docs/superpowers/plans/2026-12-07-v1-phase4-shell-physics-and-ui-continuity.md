# Sky Blog 3 v1.0 Phase 4：壳层物理交互、统一浮层栈与 `015` 空间连续性转场 Implementation Plan

> **For agentic workers:** Use the already selected execution method. Inline execution can use `engineering-executing-plans`; authorized independent tasks may use a separately verified delegation workflow; the optional `engineering-subagent-driven-development` adapter is not installed by default. Read the spec and carry forward current authorization and restrictions (`main` branch only, `pnpm` only, no feature branches or worktrees, no commits unless explicitly authorized). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建 `src/core/overlay/` 统一浮层微内核与 `src/core/motion/` 物理空间连续性引擎，升级 macOS 27 桌面壳层的无重排弹簧 Dock、零延迟漫游 + `002` 安全三角区级联顶栏菜单、触发角碰撞翻转弹性浮层（`026 / 027` + 开发态实时调参面板）、`005` 拖拽避让涟漪、`016` 可撤销胶囊 Toast 与通知中心分流，以及桌面图标 / Dock / 小组件 ↔ 应用窗口的 `015` 空间连续性开合转场。

**Architecture:** `src/core/overlay/` 统一接管全站菜单、Popover、Popconfirm、Spotlight 与模态层的栈式 `Escape` 退栈、焦点捕获/回焦、背景 `inert`、视口边缘碰撞翻转（`026`）、最近触发角 `transform-origin`、`025` 热区延时共享与 `002` 斜移几何安全三角区。`src/core/motion/` 基于原生 `WAAPI`、`linear()` 弹簧与 `document.startViewTransition`（无支持自动回退 FLIP）实现可中途打断的图标/小组件↔窗口几何生长转场、滑动胶囊指示器、`005` 拖拽排序避让涟漪、轻量可撤销 `ToastCapsule` 以及仅在 `general.debug_mode` 开启时按需动态加载的 `Alt+Shift+M` 实时动效调参面板。

**Tech Stack:** TypeScript, Web Animations API (WAAPI), CSS `linear()` springs / `@starting-style` / View Transitions API, `ResizeObserver`, Halo `>=2.27.0`, `pnpm@12.5.1`.

**Spec:** `docs/superpowers/specs/2026-12-07-v1-macos27-architecture-and-design-spec.md`（§1, §3.5, §4, §5）

## Global Constraints

- 包管理器固定使用 `pnpm`（严禁 `npm`）；Git 固定在 `main` 分支工作（严禁新建分支或 worktree）；未经明确授权不执行 `git commit` / `git push`。
- 单向架构边界：`src/core/overlay/**` 与 `src/core/motion/**` 不得反向导入任何 `src/shell/**`、`src/apps/**` 或 `src/widgets/**`。
- 零同步布局抖动（Zero Layout Thrashing）：Dock `pointermove`、菜单安全三角区检测与拖拽跟手循环严禁在高频指针回调中同步读取 `offsetWidth / getBoundingClientRect` 后交替写布局属性；几何写操作仅限合成层属性 `transform` 与 `opacity`。
- 无障碍与首屏预算：`@media (prefers-reduced-motion: reduce)` 下所有几何变形、弹性过冲与弹跳必须自动降级为 `<= 120ms` 透明度过渡；开发态动效调参面板必须独立懒加载，访客主包 `0 B` 增量，`shell-core` JS gzip 保持 `< 130 KiB`。
- 完整检查遵循 `AGENTS.md`：先 `pnpm run build-only`，再跑离线测试、`pnpm run verify:reload` 与 Playwright 双端交互冒烟。

## Review Focus

- Dock 高频指针移动零同步重排：鼠标快速横扫 Dock 时仅读取缓存的图标静止中心点并在单次 `requestAnimationFrame` 中批量写入 `transform: translate3d(...) scale(...)`，仅在 `ResizeObserver` 或 Dock 项增删时重算锚点缓存。
- 级联子菜单斜向移动防误关与多层浮层 `Escape` 单层退栈：从一级菜单项斜向移向二级子菜单的 `180ms` 安全三角窗口内不得误切换到下方兄弟项；窗口内打开 Popconfirm 或右键菜单时按 `Escape` 仅关闭栈顶浮层并将焦点精确归还触发按钮，不得误关宿主窗口。
- 空间连续性开合动画中途打断与清理安全：在图标/小组件展开为窗口（或窗口最小化回 Dock）动画进行中途再次点击关闭、切换其他窗口或触发 Swup 导航时，必须立即平滑中止/反向衔接，确保零残留克隆节点、零死锁 `pointer-events: none`，且 `setWindowInteracting(false)` 必定在 `finally` 中恢复。
- Toast 5 秒撤销竞态与开发态调参面板隔离：删除小组件/单条动态后在 5 秒倒计时结束前点击胶囊 Toast「撤销」，必须取消破坏性提交并通过 FLIP 平滑恢复原位；当 `general.debug_mode === false` 时按 `Alt+Shift+M` 不发起任何网络加载。

---

## File Structure

### 新建文件
- `src/core/overlay/safe-polygon.ts` — `isPointerInsideSafeTriangle(prev, curr, submenuRect, graceMs)`（`002` 斜向移入子菜单几何保护三角计算）。
- `src/core/overlay/positioning.ts` — `computeAnchoredPosition(triggerRect, floatingSize, viewport, placement)`（`026` 视口碰撞翻转与最近触发角 `transformOrigin` 推导）。
- `src/core/overlay/hover-group.ts` — `createHoverDelayGroup({ openDelay, warmWindowMs })`（`025` 首次悬停延时、相邻项热区共享 `0ms` 瞬时切换）。
- `src/core/overlay/stack.ts` & `src/core/overlay/index.ts` — 全局浮层栈管理（`pushOverlay`、栈顶 `Escape` 退栈、模态 `inert` 与 Focus Trap、关闭回焦触发器、`027` 外框先行+列表前 8 项 `20ms` 错峰弹性入场）。
- `src/core/motion/springs.ts` — 标准临界阻尼/微过冲 WAAPI 动画预设、`prefersReducedMotion()` 响应式守卫与可中断动画句柄。
- `src/core/motion/continuity.ts` — `morphRectToWindow({ sourceRect, windowEl, mode })`、`morphWidgetToWindow({ widgetEl, targetUrl })`、`bindSlidingIndicator(container)` 与 `pulseSpotlightEdge(el)`（`015` 空间连续性与 `013` 单次克制流光）。
- `src/core/motion/flip-reorder.ts` — `createFlipReorderController(container, options)`（`005` 拖拽排序周围项 FLIP 弹簧避让涟漪与落点预览框）。
- `src/core/motion/toast.ts` — `showToast({ message, tone, undoLabel, onUndo, onCommit, durationMs })`（`016` 顶部/底部胶囊回执队列与 5 秒延迟提交撤销机制）。
- `src/core/motion/dev-tuning-panel.ts` — [独立动态 chunk] `027` 开发态悬浮实时动效与液态玻璃参数滑块调参器（支持一键复制 CSS 变量）。
- `src/core/motion/index.ts` — 统一导出 `core/motion` 公共接口。
- `scripts/verify-overlay-stack-and-safe-polygon.test.mjs`、`scripts/verify-spring-dock-and-menubar.test.mjs`、`scripts/verify-spatial-continuity-and-flip.test.mjs` — 浮层、物理壳层与连续性单元测试。

### 修改文件
- `src/shell/desktop-shell/runtime/desktop/{dock-geometry,dock-runtime,dock}.js` & `styles/desktop/dock.css` — 升级为无重排缓存锚点 + 高斯弹簧邻域放大 + `createHoverDelayGroup` 气泡提示 + 启动微弹跳。
- `src/shell/desktop-shell/runtime/desktop/shell.js` & `styles/desktop/menubar.css` — 顶栏菜单接入 `core/overlay`（展开后横向 `0ms` 漫游、`002` 二级子菜单安全三角区、最近触发角弹性展开）及 `Cmd+K` Spotlight `013` 单次边缘微流光；在 `general.debug_mode` 下绑定 `Alt+Shift+M` 按需 `import('../../../../core/motion/dev-tuning-panel.ts')`。
- `src/shell/desktop-shell/runtime/desktop/{window,window-manager}.js` & `surface/index.js` — 桌面图标、Dock 图标、桌面小组件打开/关闭/最小化窗口统一接入 `morphRectToWindow` / `morphWidgetToWindow`，联动 `refractionPool.setWindowInteracting()`；桌面编辑态小组件/图标拖拽接入 `createFlipReorderController` 与可撤销 `showToast`。
- `src/shell/desktop-shell/runtime/desktop/notification-center-motion.js`（或 `lazy-panels/notification-center`）— 明确职责边界：即时操作回执全面分流至 `showToast`，通知中心专职承载站点通知并支持单条通知 `014` 微缩消散清除。

---

## Tasks

### Task 1: 实现 `src/core/overlay/`（浮层栈、`002` 安全三角区、`025` 悬停热区组、`026` 碰撞翻转与触发角 `027` 弹性入场）

**Files:**
- Create: `src/core/overlay/safe-polygon.ts`
- Create: `src/core/overlay/positioning.ts`
- Create: `src/core/overlay/hover-group.ts`
- Create: `src/core/overlay/stack.ts`
- Create: `src/core/overlay/index.ts`
- Test: `scripts/verify-overlay-stack-and-safe-polygon.test.mjs`

**Interfaces:**
- Produces:
  - `isPointerInsideSafeTriangle(prev: Point, curr: Point, submenuRect: RectLike, elapsedMs: number, graceMs?: number): boolean`
  - `computeAnchoredPosition(opts: AnchorOptions): { x: number; y: number; placement: Placement; transformOrigin: string }`
  - `createHoverDelayGroup(opts?: { openDelayMs?: number; warmWindowMs?: number }): HoverDelayGroup`
  - `openOverlay(config: OverlayConfig): OverlayHandle` (manages LIFO `Escape`, modal `inert` + Focus Trap, trigger focus restoration, and `027` staggered entrance up to 8 items at `20ms`).

- [ ] **Step 1: 编写安全三角区、碰撞翻转触发角与 LIFO 浮层栈测试 `scripts/verify-overlay-stack-and-safe-polygon.test.mjs`（RED）**

```js
import test from 'node:test';
import assert from 'node:assert/strict';

test('protects diagonal cursor trajectory toward submenu inside 180ms grace window and releases on away/timeout', () => {
  const submenu = { left: 220, top: 80, right: 400, bottom: 260 };
  assert.equal(isPointerInsideSafeTriangle({ x: 140, y: 100 }, { x: 185, y: 145 }, submenu, 90, 180), true);
  assert.equal(isPointerInsideSafeTriangle({ x: 140, y: 100 }, { x: 140, y: 210 }, submenu, 90, 180), false);
  assert.equal(isPointerInsideSafeTriangle({ x: 140, y: 100 }, { x: 185, y: 145 }, submenu, 240, 180), false);
});

test('flips bottom-overflowing menu upward and updates transformOrigin to matching trigger corner', () => {
  const pos = computeAnchoredPosition({
    triggerRect: { left: 900, top: 720, width: 80, height: 32, right: 980, bottom: 752 },
    floatingSize: { width: 200, height: 220 },
    viewport: { width: 1024, height: 768 },
    preferredPlacement: 'bottom-start'
  });
  assert.equal(pos.placement, 'top-end');
  assert.equal(pos.transformOrigin, '100% 100%');
});

test('pops only topmost overlay on Escape and restores focus to its trigger without closing underlying window/overlay', () => {
  // push parent overlay -> push child popconfirm -> dispatch Escape -> assert child closed, parent still open, child trigger focused
});
```

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test scripts/verify-overlay-stack-and-safe-polygon.test.mjs`
Expected: FAIL（`src/core/overlay/` 尚未创建）。

- [ ] **Step 3: 实现 `src/core/overlay/` 五个模块**

按 Spec §3.5 实现叉积点在三角形内判定（含 `180ms` 超时自动解锁）、四象限碰撞避让与 `transformOrigin` 映射、`warmWindowMs = 320ms` 共享悬停热区，以及支持 Focus Trap / `inert` / `027` 分层微弹性入场（`scale(0.96, 0.86) -> scale(1)`）的全局 LIFO 浮层栈。

- [ ] **Step 4: 运行浮层栈单元测试与 TS 检查（GREEN）**

Run: `pnpm exec tsc --noEmit && node --test scripts/verify-overlay-stack-and-safe-polygon.test.mjs`
Expected: PASS。

- [ ] **Step 5: 记录已验证变更**

记录 `src/core/overlay/` 接口签名与测试结果；保持未提交状态。

---

### Task 2: 升级无重排物理弹簧 Dock 与零延迟漫游级联 MenuBar

**Files:**
- Modify: `src/shell/desktop-shell/runtime/desktop/{dock-geometry,dock-runtime,dock}.js`
- Modify: `src/shell/desktop-shell/styles/desktop/dock.css`
- Modify: `src/shell/desktop-shell/runtime/desktop/shell.js`
- Modify: `src/shell/desktop-shell/styles/desktop/menubar.css`
- Test: `scripts/verify-spring-dock-and-menubar.test.mjs`

**Interfaces:**
- Consumes: `openOverlay`, `isPointerInsideSafeTriangle`, `createHoverDelayGroup`, `computeAnchoredPosition` from `src/core/overlay/index.ts`.
- Produces:
  - Reflow-free `DockController` reading cached `Float64Array` icon centers on `pointermove` and writing GPU `transform: translate3d(dx, dy, 0) scale(s)` in a single `requestAnimationFrame`.
  - Roaming `MenuBarController` supporting `0ms` horizontal menu switching once armed and `002` safe-triangle submenu traversal.

- [ ] **Step 1: 编写 Dock 零同步布局重排与 MenuBar 零延迟漫游测试 `scripts/verify-spring-dock-and-menubar.test.mjs`（RED）**

```js
import test from 'node:test';
import assert from 'node:assert/strict';

test('updates Dock magnification via GPU transform without calling getBoundingClientRect during pointermove frames', () => {
  // 初始化完成后将 item.getBoundingClientRect 替换为抛错/计数 spy
  // 连续派发 20 次 pointermove + rAF tick -> 断言 rectReadCount === 0 且相邻图标产生对称高斯位移与缩放
});

test('switches open MenuBar dropdown immediately on horizontal hover and holds parent open during diagonal submenu entry', () => {
  // 点击“文件”展开下拉 -> 指针横移到“显示” -> 0ms 切换为“显示”菜单
  // 斜向移向二级子菜单 -> 父项保持展开不闪断
});
```

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test scripts/verify-spring-dock-and-menubar.test.mjs`
Expected: FAIL（现有 Dock / MenuBar 尚未实现锚点只读缓存、零延迟横向漫游与安全三角保护）。

- [ ] **Step 3: 重构 Dock 物理放大循环与 MenuBar 级联漫游控制器**

1. 在 `dock-geometry.js` / `dock-runtime.js` 中于初始化及 `ResizeObserver` 回调时一次性测量静止图标中心点缓存；`pointermove` 仅更新目标指针 `clientX`，在 `rAF` 弹簧步进中纯数学计算每个图标的缩放因子 `s` 与累计水平推开偏移 `dx`，统一写 `style.transform`，并接入 `createHoverDelayGroup` 驱动图标提示胶囊与点击启动微弹跳。
2. 在 `shell.js` / `menubar.css` 中将顶栏下拉菜单接入 `core/overlay`：任一菜单打开期间进入 `armed` 漫游态（滑过相邻顶栏按钮 `0ms` 切换），二级菜单连接 `isPointerInsideSafeTriangle`。

- [ ] **Step 4: 运行 Dock 与 MenuBar 测试及现有桌面回归（GREEN）**

Run: `node --test scripts/verify-spring-dock-and-menubar.test.mjs && pnpm run verify:desktop-dock`
Expected: 全部 PASS。

- [ ] **Step 5: 记录已验证变更**

记录 Dock 帧循环改动与测试输出；保持未提交状态。

---

### Task 3: 实现 `src/core/motion/`（`015` 图标/小组件↔窗口连续性转场、`005` 拖拽避让涟漪、`016` 可撤销 Toast 与 `027` 开发态调参面板）

**Files:**
- Create: `src/core/motion/springs.ts`
- Create: `src/core/motion/continuity.ts`
- Create: `src/core/motion/flip-reorder.ts`
- Create: `src/core/motion/toast.ts`
- Create: `src/core/motion/dev-tuning-panel.ts`
- Create: `src/core/motion/index.ts`
- Modify: `src/shell/desktop-shell/runtime/desktop/{window,window-manager,shell}.js`, `src/shell/desktop-shell/runtime/desktop/surface/index.js`, `src/shell/desktop-shell/runtime/desktop/notification-center-motion.js`
- Test: `scripts/verify-spatial-continuity-and-flip.test.mjs`

**Interfaces:**
- Produces:
  - `morphRectToWindow(opts: { sourceRect: DOMRectReadOnly; windowEl: HTMLElement; direction: 'open' | 'close' | 'minimize' }): InterruptibleMotion`
  - `morphWidgetToWindow(opts: { widgetEl: HTMLElement; navigateFn: () => Promise<boolean> }): Promise<boolean>`
  - `createFlipReorderController(container: HTMLElement, opts: FlipReorderOptions): FlipReorderController`
  - `showToast(opts: ToastOptions): ToastHandle`
  - Lazy dev chunk `mountDevMotionTuningPanel(): Promise<void>` (loaded ONLY when `general.debug_mode === true` on `Alt+Shift+M`).

- [ ] **Step 1: 编写空间连续性中途打断、拖拽 FLIP、Toast 5s 撤销与调参面板零泄漏测试 `scripts/verify-spatial-continuity-and-flip.test.mjs`（RED）**

```js
import test from 'node:test';
import assert from 'node:assert/strict';

test('interrupts open morph cleanly on mid-flight close/retarget and always resets setWindowInteracting(false)', async () => {
  // 启动 morphRectToWindow({ direction: 'open' }) -> 60ms 后立即触发 close
  // 断言无残留动画锁、pointer-events 正常、html.dataset.windowInteracting !== 'true'
});

test('cancels destructive commit and restores item via FLIP when Toast Undo is clicked within 5s window', async () => {
  // showToast({ undoLabel: '撤销', onUndo, onCommit, durationMs: 5000 }) -> 1200ms 点击撤销 -> assert onCommit 未调用且 onUndo 调用 1 次
});

test('keeps dev-tuning-panel out of shell-core static bundle closure', () => {
  // 扫描 templates/assets/js/shell-core/index.js 静态导入闭包：断言不包含 dev-tuning-panel
});
```

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test scripts/verify-spatial-continuity-and-flip.test.mjs`
Expected: FAIL（`src/core/motion/` 尚未创建）。

- [ ] **Step 3: 实现 `src/core/motion/` 并接入窗口管理器、桌面表面、Spotlight 与通知分流**

1. 实现 `springs.ts`、`continuity.ts`（桌面图标/Dock 图标↔窗口几何缩放位移衔接、小组件↔App 窗口 `startViewTransition` / FLIP 共享变形、分段控件/侧栏微拉伸胶囊滑块、`Cmd+K` 与开机交接 `013` 单次流光脉冲）、`flip-reorder.ts`（桌面编辑态与设置列表拖拽 FLIP 让位涟漪）、`toast.ts`（支持撤销倒计时的 `L1` 胶囊回执）以及独立懒加载的 `dev-tuning-panel.ts`。
2. 在 `window.js` / `window-manager.js` / `surface/index.js` 中串联开窗/关窗/最小化连续性转场与 `refractionPool.setWindowInteracting()`（`try/finally` 保底释放）；将复制、保存、加购、删除小组件回执统一路由到 `showToast`，通知中心单条清除应用 `014` 微缩消散补位。

- [ ] **Step 4: 运行连续性单元测试、构建与资源预算检查（GREEN）**

Run: `pnpm exec tsc --noEmit && pnpm run build-only && node --test scripts/verify-spatial-continuity-and-flip.test.mjs && pnpm run verify:asset-budget`
Expected: 全部 PASS，`dev-tuning-panel` 生成为独立按需 chunk，`shell-core` 预算达标。

- [ ] **Step 5: 记录已验证变更**

记录新增 `core/motion` 模块与分包结果；保持未提交状态。

---

### Task 4: Halo `8090` 壳层物理交互与空间连续性真页验收

**Files:**
- Create: `scripts/verify-shell-physics-live.mjs`
- Modify: `package.json`（将 Phase 4 离线测试接入 `verify:experience` / `verify:contracts`）

**Interfaces:**
- Consumes: Tasks 1–3 shell physics, overlay stack, and continuity controllers.
- Produces: Automated Playwright verification on `http://localhost:8090` covering Dock, MenuBar roaming, `Cmd+K` Spotlight, Icon/Widget -> Window morph, `Escape` LIFO stack, and `prefers-reduced-motion`.

- [ ] **Step 1: 编写 `8090` 真页物理交互与连续性回归脚本 `scripts/verify-shell-physics-live.mjs`**

在 Playwright 桌面（`1440×900`）与移动（`390×844`）以及 `reducedMotion: 'reduce'` 模式下自动验证：
1. 顶栏点击展开菜单后横向漫游切换、二级菜单斜移保持与按 `Escape` 单层退栈回焦；
2. 点击桌面图标、Dock 图标、桌面小组件平滑展开对应窗口，中途快速点击关闭或切换另一 Dock 应用无卡死或残影；
3. 桌面编辑态拖拽小组件产生周围项平滑避让，移除小组件弹出胶囊 Toast 且点击「撤销」完整恢复。

- [ ] **Step 2: 执行全量构建、离线契约、`8090` 重载与真页物理交互验收**

Run: `pnpm run check && pnpm run verify:reload && SMOKE_BASE_URL=${HALO_BASE_URL:-http://localhost:8090} pnpm run smoke:playwright && node scripts/verify-shell-physics-live.mjs`
Expected: 全部 PASS，0 console/pageerror。

- [ ] **Step 3: 记录 Phase 4 完整验收基线**

归档壳层交互帧率/无错日志与 diff；保持未提交状态，等待用户审阅或进入 Phase 5。
