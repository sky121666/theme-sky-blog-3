# Sky Blog 3 v1.0 架构重构、纯正 Swup 4 引擎与 macOS 27 设计工程总规范

日期：2026-12-07

状态：已确认技术与设计方向，作为 v1.0 五阶段实施计划的唯一权威规范基准。

适用：`theme-sky-blog-3`（基线 `0.9.60` → 目标 `1.0.0`），Halo `>=2.27.0`，Node `>=24.21.0 <25`，`pnpm@12.5.1`。

关联分阶段实施计划：
1. [Phase 1：100% 纯正 Swup 4 导航内核与首屏零瀑布重构](../plans/2026-12-07-v1-phase1-pure-swup4-and-zero-waterfall.md)
2. [Phase 2：单一配置契约源、Console `ui-plugin` 与 Halo 2.27 官方组件体系](../plans/2026-12-07-v1-phase2-unified-config-and-console-ui.md)
3. [Phase 3：macOS 27 四级材质系统、同心连续圆角与中西文精排设计系统](../plans/2026-12-07-v1-phase3-macos27-materials-and-design-system.md)
4. [Phase 4：壳层物理交互、统一浮层栈与 `015` 空间连续性转场](../plans/2026-12-07-v1-phase4-shell-physics-and-ui-continuity.md)
5. [Phase 5：15 应用容器化收敛、按需点睛特效与 v1.0.0 封版发布验收](../plans/2026-12-07-v1-phase5-deep-modules-apps-and-showcase-effects.md)

---

## 1. 核心目标与已冻结决策

本规范确立 `theme-sky-blog-3` 从 `v0.9.60` 迈向 `v1.0.0` 正式版的四项冻结工程与设计决策：

| 决策域 | 冻结结论 | 明确排除项（Non-Goals） |
| --- | --- | --- |
| **1. 技术栈与性能红线** | 保持 `Vite 8` + `Tailwind CSS v4` + 渐进式 `TypeScript` 微内核 + `Alpine.js 3.17`（SSR 轻量胶水）+ `Svelte 5.53`（高复杂度交互孤岛，如商城交易与系统设置）+ 原生 `WAAPI / CSS @starting-style / linear() / View Transitions`。以首屏极速加载、站内瞬时交互、深模块代码复用与精细工艺为最高优先级。 | 不引入 React、Framer Motion 或全局 WebGL 背景常驻循环；不使用 `npm`；不创建 Git 功能分支或 worktree。 |
| **2. 站内导航引擎** | **零旧 PJAX 兼容，100% 纯正原生 Swup 4（`swup@4.10.0`）**。彻底物理删除 `src/shell/desktop-shell/runtime/desktop/pjax/**`（24 个模拟器文件）及 `pjax.css / swup-client.js / docs-swup*.js`（共 28 个旧文件）、`window.pjax`、`pjax:*` 事件、`.pjax-link`、`#pjax-container`、`data-pjax-target-url`；借鉴兄弟主题 `theme-sky-blog-1` 的纯净 Swup 4 管线，扩展适配 macOS 多窗口动态容器与 `AbortSignal` 插件生命周期。 | 不保留任何 `window.pjax` 或 `pjax:complete` 兼容垫片；不再双轨维护 `executeFullNavigation` 与 `navigateWithinVariant`。 |
| **3. macOS 27 视觉与分场景材质** | 对齐 **macOS 27（2026）** 光学演进，**拒绝全局滥用液态玻璃**。严格按四级材质各司其职：`L1` 液态光学玻璃（仅限顶栏、Dock、通知中心、桌面小组件、下拉/右键浮层、Spotlight、锁屏、浮动胶囊工具条，配 **macOS 27 液态玻璃透明度连续滑块**、`0.5px` 深色结构外框 + 双层锐利内高光、噪点扩散柔化、壁纸 `64×36` 亮度采样与 Chromium 静态大容器边缘微折射）；`L2` 高阻尼着色振动侧栏（恢复 **macOS 27 彩色语义侧栏图标**）；`L3` 100% 不透明温润实色阅读/工作画布；`L4` 多层高对比锐利应用图标。 | 严禁在长文阅读区、商品/文章密集列表底板使用玻璃；严禁“玻璃叠玻璃”；严禁 macOS 26 式低对比单色透明应用图标。 |
| **4. 前后端配置与官方组件升级** | 建立 `src/config-schema/` 单一配置契约源（同步驱动 `settings.yaml`、前端系统设置模型与 SSR 默认值，彻底消灭配置漂移）；移植 `theme-sky-blog-1` 的 `@halo-dev/ui-plugin-bundler-kit@2.27.0` 后台 `ui-plugin`，将 14 个平铺 Tab 收敛为 **6 大高内聚分组 + 横向胶囊子导航 + 插件入口显隐管理**；全面换用 Halo 2.27 官方 `$formkit: range` 滑块、`16/9` 宽幅 `attachment`、带 `icon + description` 的增强 `select`、全量 `iconify` 与 `url` 校验；移植 `Equipment` 7 种 3D 卡面材质注解与 `Post` 版权/AI 声明注解。 | 不因分组收敛破坏存量 `v0.9.x` 站点数据（提供 ConfigMap 旧路径无损回退读取与保存自动归并）。 |

---

## 2. 现状根因基线（已核验事实）

| 核验维度 | `v0.9.60` 实测现状 | `v1.0.0` 目标指标 |
| --- | --- | --- |
| **首屏引导链路** | `templates/modules/shell/layout.html:172-393` 内联脚本先 `fetch('/assets/asset-manifest.json', { cache: 'no-store' })`（1 次无缓存阻塞 RTT），再串行 `await syncStyles()` → `await import(initialAppUrl)` → `await import(shellUrl)`，随后扇出 **21 个** `js/chunks/shared/*` 微模块。 | **0 次**运行时 `asset-manifest.json` 请求；SSR 直出确定性指纹 `build-styles.html` + `build-scripts.html`（含 `modulepreload`），浏览器 0ms 并行拉取 `shell-core`（静态 JS 闭包 `<= 4` 个文件，gzip `< 130 KiB`）与当前 `app` 入口。 |
| **首屏 CSS 与登录态 HTML** | `shell-core` CSS 达 `449,913 B raw / 65,507 B gzip`（距 `64 KiB` 门禁仅余 `29 B`），首屏静态打包了 `notification-center.css`（1,826 行）与 `theme-settings*.css`；`layout.html:623` 每次请求全量 SSR `theme-settings.html`，导致管理员登录态 HTML 从 `177 KB` 暴涨至 `328 KB`。 | `theme-settings`、`notification-center`、`widget-editor` 全部剥离为按需懒加载孤岛（Island）；`shell-core` CSS gzip **`< 48 KiB`**；登录态整页 HTML 降至 **`<= 175 KB`**。 |
| **站内导航与插件协作** | `swup-client.js` 禁用原生链接、历史、缓存与动画，外层套 24 个 `pjax/*` 文件（~4,500 行）旧 PJAX 模拟器；`swup-navigation.js:207` 连点时串行 `await previous.completion.promise`；单次跳转重复 `DOMParser` 解析 2–3 次；URL 在 DOM 水合后才提交导致 `Payments.svelte` / `shop` / `docsme` / `links` 依赖 `data-pjax-target-url`；派发 `pjax:success` 诱发 `PluginContactForm` 自身旧监听器抢占冲突。 | 唯一原生 `Swup 4` 实例（`src/core/navigation/`，`~400` 行 TS）；`visit.to.document` **单次解析**；连点触发原生 `visit:abort` 0ms 抢占；URL 在 `content:replace` 前原生提交；零 `pjax:*` 事件，以 `AbortSignal` 确定性托管全部插件生命周期。 |
| **视觉与配置一致性** | 84 个 CSS 文件散落 **225 处** `backdrop-filter`、**61 种** `border-radius`、**15 种**贝塞尔曲线、**11 处** `transition: all`、`0` 处 `@property / @starting-style / corner-shape`；`165` 处 `@media` vs `29` 处 `@container`；`header.dropdown` 在 `layout.html` 与 `settings.yaml` 默认值冲突且存在幽灵字段 `glass_light_color` / `glass_dark_color`；`layout.html` 每次 SSR 执行 12 次 `#strings.contains(desktopLayoutJson, ...)`。 | 四级材质统一由 `src/design-system/materials/` 提供（业务 CSS 禁止私自声明裸 `backdrop-filter`）；圆角收敛为 5 级 `r = R - p` 同心阶梯；15 个 App 全面迁移至 `@container windowframe`；单一配置契约源 `100%` 一致且 CSS 变量严格清洗防注入。 |

---

## 3. 核心子系统技术规范

### 3.1 首屏零瀑布引导与按需孤岛（Cold-Start & Lazy Islands）

1. **构建期静态指纹注入**：
   - 保留 `templates/assets/asset-manifest.json` 作为构建身份校验（`scripts/lib/build-identity.mjs`）与正式发布包完整性校验（`scripts/verify-release-package.mjs`）产物，**禁止前端首屏运行时发起 HTTP `fetch` 读取它**。
   - 新增构建生成器 `scripts/theme-build-scripts.mjs`（与现有 `scripts/theme-build-styles.mjs` 对称），在 `vite build` 结束时写出 `templates/assets/build-scripts.html`：
     - 同步注入内联常量 `<script>window.__THEME_ASSET_IDENTITY__ = Object.freeze({ version: "...", revision: "...", entries: {...} });</script>`（统一包含每个 App 入口与懒加载面板的相对 CSS/JS 路径映射，体积 `< 1.5 KB`）。
     - 输出 `<link rel="modulepreload" th:href="@{/assets/js/shell-core/index.js(v=...,r=...)}" />`，并在存在 `pageApp` 时并行输出对应 App 入口的 `<link rel="modulepreload">` 与 `<script type="module">`。
2. **Rollup 分包合并与冷面板剥离**：
   - 在 `vite.config.ts` 中合并原本碎片化的 21 个 `js/chunks/shared/*` 核心工具进 `shell-core`，确保首屏静态 JS 请求数 **`<= 4`**（`shell-core` + 第三方基础运行时 chunk + 当前 `pageApp`）。
   - 将以下三类低频重面板拆出 `shell-core` 与 `layout.html` 全局 SSR：
     - **系统设置孤岛（`lazy-panels/theme-settings`）**：`layout.html` 仅保留 `<div id="theme-settings-host" data-lazy-island="theme-settings" th:if="${isAuthenticated}"></div>` 空挂载点；首次点击顶栏「系统设置…」或快捷键触发时并行加载 `lazy-panels/theme-settings.js` + `theme-settings.css` 并以 Svelte 5 / 模板片段渲染。
     - **通知中心抽屉孤岛（`lazy-panels/notification-center`）**：顶栏保留轻量未读数徽章；首次悬停/点击通知中心按钮或浏览器 `requestIdleCallback`（桌面宽屏空闲 2.5s 后）按需加载 `notification-center.css` 与交互模块。
     - **桌面小组件编辑抽屉孤岛（`lazy-panels/widget-editor`）**：仅在进入桌面编辑态时按需加载 `widgets/center.css` 与编辑器脚本。
3. **媒体列表带宽保护**：
   - `Photos` 瀑布流列表与 `Shop` 商品卡缩略图必须使用 Halo 响应式缩略图参数或真实宽度候选（`400w / 800w / 1200w` 不得重复指向无缩放参数的 `9MB+` 原图 URL）；未提供服务端多尺寸衍生图时回退单 `src` + `decoding="async"` + `loading="lazy"`，防止浏览器误选最大 `1200w` 原图。

### 3.2 纯正 Swup 4 导航契约 v2（`src/core/navigation/`）

```mermaid
sequenceDiagram
    participant U as 用户点击 / Popstate / navigate()
    participant G as leave-guard.ts
    participant S as Swup 4 Core (native: true)
    participant C as containers.ts & app-loader
    participant P as plugin-lifecycle.ts (AbortSignal)

    U->>G: link:click / popstate / 编程导航
    G-->>U: 若存在未保存设置/编辑态/评论草稿且用户取消 -> 原地中止，URL 不变
    G->>S: 允许导航（若有前序在途 Visit -> Swup 原生 visit:abort 瞬时抢占）
    S->>S: 单次拉取 HTML 并解析 visit.to.document
    S->>C: visit:transition 校验目标协议（auth/无窗口容器 -> 原生 window.location 交接）
    C->>C: 动态决议 visit.containers 并行预备目标 App CSS/JS + HeadPlugin
    S->>S: 原生提交 History URL -> content:replace（必要时启用 View Transition）
    S->>P: WindowScrollPlugin 恢复多容器滚动 -> A11y 播报 -> sky:visit:ready
    P->>P: 以新页面 AbortController 挂载当前窗口 App 与 Halo 插件组件
```

1. **核心模块职责与公开 TypeScript 接口（`src/core/navigation/index.ts`）**：

```ts
export type VisitScope = 'window' | 'content' | 'moments-feed' | 'local';

export interface NavigateOptions {
  history?: 'push' | 'replace';
  scopeHint?: VisitScope;
  sourceEl?: Element | null;
  skipGuards?: boolean;
}

export interface LeaveGuardContext {
  fromUrl: URL;
  toUrl: URL;
  trigger: 'click' | 'popstate' | 'programmatic' | 'form';
}

export type LeaveGuard = (ctx: LeaveGuardContext) => boolean | Promise<boolean>;

export interface SkyVisitDetail {
  fromUrl: string;
  toUrl: string;
  scope: VisitScope;
  pageMode: string;
  windowVariant: string;
  appId: string;
  signal: AbortSignal;
}

export function initNavigation(): Swup;
export function navigate(url: string, options?: NavigateOptions): Promise<boolean>;
export function submitFormVisit(form: HTMLFormElement): Promise<boolean>;
export function updateLocalHistory(url: string, state?: Record<string, unknown>): void;
export function registerLeaveGuard(guard: LeaveGuard): () => void;
export function onVisitStart(cb: (detail: Omit<SkyVisitDetail, 'signal'>) => void): () => void;
export function onVisitReady(cb: (detail: SkyVisitDetail) => void): () => void;
export function onVisitEnd(cb: (detail: SkyVisitDetail) => void): () => void;
```

2. **动态容器决议矩阵（`containers.ts`）**：
   - **跨窗口 / 桌面↔窗口（`scope = 'window'`）**：当 `from.windowVariant !== to.windowVariant` 或任一侧 `pageMode === 'desktop'` 时，`visit.containers = ['#window-frame-root']`，同步更新 `<body data-page-mode data-window-variant data-app-id>`、Dock 活跃指示点与顶栏当前应用菜单标题。
   - **同窗口内切页（`scope = 'content'`）**：当两侧均为 `pageMode === 'window'` 且 `windowVariant` 相同（如 Finder 分类/标签/归档切换、Reader 上下篇、Docsme 同文档库内切换、Shop 目录/详情切换）且新旧文档均存在唯一 `[data-window-content-root]` 时，`visit.containers = ['[data-window-content-root]']`，外壳窗口几何位置、最大化状态、侧栏展开状态保持零闪动，仅同步窗口标题栏文本与激活导航项。
   - **瞬间标签局部切换（`scope = 'moments-feed'`）**：两侧均为 `appId === 'moments'` 且均含 `[data-moments-feed-content]` 时，`visit.containers = ['[data-moments-feed-content]']`，保留顶部分类胶囊与发布框输入态。
   - **非窗口/认证响应安全交接**：若 `visit.to.document` 为 `data-page-mode="auth"`、路径匹配 `/login|/console|/uc`、或缺少 `#window-frame-root`，在 `content:replace` 前立即 `visit.abort()` 并执行 `window.location.assign(visit.to.url)`。
3. **官方插件组合与窗口滚动恢复**：
   - `@swup/head-plugin`（`awaitAssets: true`，`persistAssets: true`，`persistTags` 保留已加载主题 CSS/JS 及第三方持久插件样式/脚本，拒绝重复卸载闪烁）。
   - `@swup/preload-plugin`（仅对公开 `GET` 路由开启悬停/触控/焦点预取，同时调用 `warmupAppAssets(appId)` 预热目标窗口 CSS/JS，严格遵循响应 `Cache-Control: private / no-store` 不写入缓存）。
   - `@swup/a11y-plugin`（无障碍标题播报与焦点合理落位）。
   - 自研轻量 `WindowScrollPlugin`（以 `history.state.__skyScrollKey` 为键，精确快照并恢复 `.window-body`、`[data-window-scroll-region]`、`.docsme-sidebar-scroll`、`.photos-sidebar-scroll` 的 `scrollTop`，并处理 `#hash` 与评论永久链接锚点）。
4. **零 `pjax:*` 事件的纯净插件生命周期（`plugin-lifecycle.ts`）**：
   - 每次页面就绪创建一个页面级 `AbortController`，离开或被新 Visit 抢占时立即 `.abort()`，自动销毁上一页注册的全部事件监听、Observer 与异步回调。
   - 统一纳管：`CommentWidget`（只读解析服务端 `<script type="module" data-pjax>` 参数挂载 `<comment-widget>`，视口接近 `320px` 时挂载；锚点直达评论时立即挂载）、`ContactForm`、`Shiki` 代码高亮与复制按钮、`LightGallery`、`OnlineStats`、`RestrictedReading`、`WeChatShare`、`SearchWidget` 结果跳转。

### 3.3 单一配置契约源与 Halo 2.27 Console `ui-plugin`（`src/config-schema/` & `src/console/`）

1. **单一配置契约源（`src/config-schema/`）**：
   - 以 TypeScript 结构化定义全部主题字段的：**分组路径、默认值、类型校验/清洗器（含 CSS 颜色/长度安全白名单清洗，彻底阻断 `<body style>` 属性注入）、v0.9.x 旧 ConfigMap 回退路径、以及 Halo FormKit 表单 Schema 元数据**。
   - 提供 `scripts/generate-settings-yaml.mjs`（支持 `--write` 生成 `settings.yaml` 与 `--check` CI 一致性校验），并直接导出前端 `settings-model` 与模板默认回退表，从根源消灭 `header.dropdown.light_bg` 默认值漂移与 `glass_light_color` 等幽灵字段。
   - **桌面布局活跃源索引**：前端系统设置或桌面小组件保存 `desktop_layout` 时，同步在同一分组计算并写入轻量布尔摘要 `active_sources`（如 `has_weather, has_moments, has_photos, has_douban, has_bangumis, has_steam, has_docsme, has_shop`）；SSR 模板直接读取布尔字段，彻底删除 `layout.html` 中每次请求对大段 JSON 跑 12 次 `#strings.contains(...)` 的性能热点，并将 1,059 行的 `layout.html` 按职责拆分为清晰的 Thymeleaf 模块片段。
2. **后台 6 大顶级分组与无损旧配置兼容映射**：

| v1.0 顶级 Group Key | 后台分组名称 | 横向胶囊子分区（`.sky-setting-segments`, `ignore: true`） | 自动兼容回退的 v0.9.x 旧 Group |
| --- | --- | --- | --- |
| `general` | **基础与导航** | 品牌标识 · 菜单来源（顶栏/Dock） · 开机与启动 · SEO 与开发调试 | `general`, `navigation`, `startup`, `seo`, `developer` |
| `visual` | **视觉与材质** | 外观与色板 · **macOS 27 液态玻璃** · 桌面壁纸 · 字体与中西文精排 | `appearance` |
| `desktop` | **桌面与壳层** | 顶部菜单栏 · Dock 程序坞 · 通知中心 | `header`, `dock`, `notification_center` |
| `widgets` | **桌面图标与小组件** | 小组件行为与天气 · 桌面挂载内容与自定义图标 · 布局同步说明 | `widgets`, `desktop_content` |
| `pages` | **阅读与内置页** | 文章阅读页（目录/版权/互动） · 归档与时光机 · 锁屏登录页 | `post`, `archive`, `auth` |
| `plugins` | **应用窗口与插件** | **「插件配置 / 设置入口管理」双模式切换**：瞬间 · 图库 · 友链与朋友圈 · 文档 · 豆瓣 · 追番 · Steam · 装备 · 商城 | `moments`, `photos`, `links`, `docsme`, `douban`, `bangumis`, `steam`, `equipments`, `shop` |

   - **无损迁移准则**：新增 SSR 辅助片段 `templates/modules/config/resolve.html` 与前端 `src/config-schema/migration.ts`：当新路径字段为 `null/undefined` 时自动回退读取上表对应的 v0.9.x 旧 Group 同名字段；管理员在前端系统设置或后台首次点击保存时平滑写入 v1.0 结构。
3. **Halo 2.27 官方最佳 FormKit 组件与 Console `ui-plugin` 增强**：
   - 升级 `@halo-dev/theme-package-cli` 至 `1.2.0`，引入 `@halo-dev/ui-plugin-bundler-kit@2.27.0` 与 `ui-plugin/vite.config.ts`（产出 `ui-plugin/dist/ui-plugin.json` 与 `main.<hash>.js`，随 `pnpm run build-only` 自动构建并纳入 `verify-release-package.mjs` 校验）。
   - **官方组件替换规范**：
     - 连续数值项（**macOS 27 液态玻璃透明度 `glass_clarity`: `0..100` 默认 `50`**、Dock 图标尺寸 `36..64`、间距 `4..16`、内边距 `6..20`、放大倍率 `100..200`%）统一采用 `$formkit: range`；
     - 横幅/壁纸类图片（亮暗壁纸、瞬间头图、Steam 横幅、商城主推横幅）统一采用 `$formkit: attachment` 并声明 `width: "12rem"`、`aspectRatio: "16/9"`；
     - 枚举与实体选择器统一采用 Halo 2.25+ `$formkit: select`（配置 `icon`、`description`、`searchable: true`、`clearable: true`）；
     - 商城分类外观 `category_appearances` 与自定义桌面图标 `custom_icons` 统一开放 `$formkit: iconify`（`format: svg` / 图标名）+ 自定义图片上传 + `$formkit: color` 底色，URL 字段统一采用 `$formkit: url`。
   - **移植 `sky-blog-1` Console 四大体验增强**：
     1. `SkyBlogSettingsFeedback`：跨隐藏胶囊分区与折叠 `<details>` 的校验错误汇总横幅，点击一键展开对应分区并平滑聚焦出错控件；
     2. `mountSettingsArrays`：为后台 `repeater / array` 项渲染实时可读标题、颜色圆点、关联分类名称与无障碍上下移动/删除回焦（彻底解决显示 `$value.category_id` 原始 ID 问题）；
     3. `<details class="sky-settings-details">` 与 `.sky-settings-field-row` 双列短字段紧凑排版；
     4. **扩展 `annotation-setting.yaml`**：移植 `Equipment` 单件装备 **7 种 3D 卡面光学材质注解**（`holo-iridescent` 棱镜×虹彩、`holo` 棱镜、`iridescent` 虹彩、`pearl` 珍珠、`sparkle` 星闪、`chrome` 镜铬、`etched` 蚀刻 + 卡面柔光色 + 卡背规格参数）、`Post` 文章级**版权与 AI 参与声明注解**（原创 / 转载 / AI 辅助 / 二创 + CC 协议联动），并为 `Tag / PhotoGroup / LinkGroup / EquipmentGroup` 补齐主题点缀色 `color` 注解。

### 3.4 macOS 27 四级材质系统与设计系统底座（`src/design-system/`）

1. **macOS 27 四级材质光学契约（拒绝全局玻璃，禁止玻璃叠玻璃）**：
   - **全局变量与透明度连续滑块**：注册 CSS `@property --sky-glass-clarity`（`<number>`，范围 `0` 至 `1`；`0 = Ultraclear 极致清透`，`0.5 = Balanced 默认平衡`，`1 = Tinted 高对比着色`）及 `--sky-wallpaper-luma`（`0..1`，由 `64×36` `OffscreenCanvas` 对当前壁纸主区域下采样计算并在壁纸切换时平滑更新，跨域或失败回退默认 `0.45`）。
   - **`L1：.surface-liquid-glass`（仅限悬浮 OS 壳层与轻量浮层）**：
     - **白名单宿主**：顶部 `MenuBar` 及级联下拉菜单、底部 `Dock` 托盘与提示胶囊、右侧 `通知中心` 卡片外框、桌面 `小组件` 顶层容器、`Cmd+K` Spotlight 面板、右键上下文菜单、分享弹窗、胶囊 Toast、锁屏登录主卡、相册/阅读浮动胶囊工具条。
     - **光学配方**：`backdrop-filter: blur(calc(16px + var(--sky-glass-clarity) * 14px)) saturate(calc(185% - var(--sky-glass-clarity) * 25%))`；外层 `0.5px` 深色结构细描边（亮色模式 `rgba(15, 23, 42, 0.16)`，暗色模式 `rgba(0, 0, 0, 0.52)`）搭配左上 `inset 0 1px 0.5px` 锐利双层镜面高光与 `1.5%` 极细噪点柔化层；在支持 SVG `backdrop-filter: url(#sky-macos27-edge-refraction)` 的 Chromium 桌面端，仅对 **Dock 托盘、锁屏主卡、Spotlight 搜索框** 三个静态旗舰大容器开启可配置的边缘微折射透镜池（窗口拖拽、缩放或动画期以及 Safari/Firefox/移动端自动零开销降级为标准光学层）。
     - **无障碍与嵌套铁律**：`@media (prefers-reduced-transparency: reduce)` 或用户将滑块拉至 `1.0` 极值时收敛为高对比不透明磨砂面；**任何位于 `.surface-liquid-glass` 内部的子卡片/列表项严禁再次声明 `backdrop-filter`**（改用纯半透色阶 `--sky-glass-inner-fill`）。
   - **`L2：.surface-vibrancy-sidebar`（窗口侧边栏与折叠吸顶标题栏）**：
     - 高阻尼着色半透（亮色不透明度 `0.78..0.90`，暗色 `0.74..0.88`，随 `--sky-glass-clarity` 联动），微映桌面主色调但不透出壁纸碎纹理；全面恢复 **macOS 27 彩色语义侧栏图标**（蓝/紫/粉/橙/绿/青系统色徽章或着色矢量图标）。
   - **`L3：.surface-grounded-canvas`（阅读与工作主画布）**：
     - `100%` 不透明温润多级实色（Light: `#FFFFFF` / `#F6F7F9` / `#EEF0F4`；Dark: `#16171A` / `#1D1F24` / `#252830`），零 `backdrop-filter`，保障 Reader、Docsme、Shop、Moments、媒体收藏与设置表单长时阅读高对比与 `120fps` 滚动。
   - **`L4：.icon-macos27-layered`（Dock / 桌面 / 启动器图标）**：
     - 多层景深渐变底板 + 顶部受光细边 + 高对比前景图形，统一使用连续曲率圆角。
2. **设计 Token 与排版/防抖铁律（VibeDesign `004 / 007 / 011 / 023 / 028`）**：
   - **5 级递进同心圆角（`r = R - p`）**：`--radius-window: 18px` → `--radius-panel: 12px` → `--radius-card: 10px` → `--radius-control: 7px` → `--radius-badge: 5px`（外加 `--radius-pill: 9999px`），统一附带 `@supports (corner-shape: superellipse(1.25)) { corner-shape: superellipse(1.25); }`。
   - **6 组标准缓动曲线与时长阶梯（`011`）**：
     - `--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`（标准入场/悬停，`140–220ms`）
     - `--ease-out-strong: cubic-bezier(0.16, 1, 0.3, 1)`（大面板/窗口落位，`220–300ms`）
     - `--ease-in: cubic-bezier(0.4, 0, 1, 1)`（快速收起离场，`110–160ms`）
     - `--ease-in-out: cubic-bezier(0.45, 0, 0.55, 1)`（同屏状态平滑过渡）
     - `--ease-overshoot: cubic-bezier(0.34, 1.42, 0.64, 1)`（小菜单/气泡微弹性展开，`180–240ms`）
     - `--ease-spring: linear(...)`（16 点标准临界阻尼弹簧曲线，用于 Dock/窗口连续性转场与胶囊滑块）
     - 全仓清零 `transition: all`；`@media (prefers-reduced-motion: reduce)` 下所有空间位移/缩放折叠为 `<= 120ms` 纯透明度切换。
   - **中西文精排（`007`）与零布局偏移（`028`）**：标题 `text-wrap: balance`、正文 `text-wrap: pretty`、`:lang(zh)` 启用 `text-autospace: normal` 与 `text-spacing-trim: trim-start`、所有动态数字/价格/时间/计数强制 `font-variant-numeric: tabular-nums`；异步按钮采用单格 CSS Grid 叠层锁定宽度；导航激活态禁止靠 `font-weight` 变化撑宽；媒体位强制 `aspect-ratio`。
   - **移动端原生细节（`023`）**：全站视口高度统一 `100dvh` + `env(safe-area-inset-*)`；所有 `:hover` 浮起/位移严格包裹在 `@media (hover: hover) and (pointer: fine)`；核心交互热区 `>= 44×44px`；移动端长文下滑隐藏底部栏、上滑即现。
3. **10 个跨应用共享 UI 原语（`src/design-system/primitives/`）**：
   `WindowSplitLayout`（`@container windowframe` 侧栏+主画布双栏/三栏骨架）、`SidebarNav`（彩色语义图标 + 滑动胶囊高亮）、`CollapsibleWindowHeader`（滚动折叠吸顶小标题栏）、`SegmentedControl`（微拉伸胶囊分段器）、`TactileButton`（`001` 顶边高光 + `:active scale(0.97)` + Grid 防抖态）、`PopoverMenu`（触发角展开 + 键盘漫游）、`ToastCapsule`（`016` 带撤销动作的胶囊回执）、`StatePlaceholder`（`017` 四态加载与 `022` 空数据/无搜索结果/局部错误可恢复视图）、`MediaFrame`（`aspect-ratio` + `024` 柔焦玻璃显影过渡）、`FilterToolbar`（搜索框 + 排序下拉 + 视图切换胶囊）。

### 3.5 壳层物理交互、统一浮层栈与 `015` 空间连续性（`src/core/overlay/` & `src/core/motion/`）

1. **无重排物理弹簧 Dock**：缓存图标静止锚点中心坐标，鼠标移动仅在 `requestAnimationFrame` 内通过高斯邻域核更新 `transform: translate3d(...) scale(...)`（严禁在 `pointermove` 中读写 `offsetWidth/getBoundingClientRect` 触发同步布局重排）；支持 `025` 热区共享无延迟提示气泡与点击启动微弹跳。
2. **顶栏零延迟漫游与 `002` 级联菜单安全三角区**：任一顶栏菜单展开后，指针横向划过相邻顶栏项 `0ms` 切换激活菜单；斜向移入二级子菜单时，由 `src/core/overlay/safe-polygon.ts` 计算指针历史点与子菜单上下顶点的几何三角形保护区，在 `180ms` 斜移窗口内锁定父项不误关。
3. **统一浮层栈（`src/core/overlay/`，`009 / 026 / 027 / Popover Origin`）**：
   - 统一管理全站菜单、Popover、Popconfirm、模态框、Lightbox 的 `Escape` 栈顶单层退栈、模态 `inert` 背景隔离、焦点捕获与关闭回焦触发器。
   - 自动计算视口/窗口边缘碰撞翻转（`026`），并将 `transform-origin` 动态绑定至距离触发器最近的锚点角；小浮层采用 `027` 分层微弹性入场（外框 `scale(0.96, 0.86)` 先行，列表项延迟 `20ms`、最多前 8 项错峰）。
   - **开发态实时动效调参面板（`027`）**：当 `general.debug_mode === true` 时，按 `Alt+Shift+M` 按需动态加载 `src/core/motion/dev-tuning-panel.ts`，可在 `http://localhost:8090` 实时拖动滑块微调弹簧刚度、过冲量、菜单错峰延迟与液态玻璃折射强度并一键复制 CSS 变量。
4. **`005` 拖拽避让涟漪与 `016` Toast / 通知分流**：
   - 桌面编辑态拖拽小组件/图标及设置列表拖拽排序统一走 `src/core/motion/flip-reorder.ts`，周围元素通过 FLIP 弹簧平滑让位并展示半透落点框。
   - 即时操作回执（已复制、已加入购物车、删除瞬间/小组件并支持 5 秒 `撤销`）统一走轻量胶囊 `ToastCapsule`；站点级广播与异步事件归入右侧 `通知中心`。
5. **`015` UI 空间连续性转场（`src/core/motion/continuity.ts`）**：
   - **桌面图标 / Dock 图标 ↔ 应用窗口**：点击图标开窗或关闭/最小化窗口时，从触发图标真实 `DOMRect` 几何生长展开至目标窗口矩形（或反向收拢），中途再次点击可瞬时打断反向恢复。
   - **桌面小组件 ↔ 完整应用窗口**：点击天气/瞬间/图库/追番/Steam/访客等小组件打开对应窗口时，通过原生 `document.startViewTransition`（不支持时自动回退 WAAPI FLIP）完成圆角卡片到完整窗口的连续变形。
   - **单次克制流光反馈（`013`）**：仅在 `Cmd+K` 唤醒 Spotlight 搜索框与开机启动画面交接桌面完成瞬间播放单次柔和边缘流光脉冲。

### 3.6 15 应用容器化收敛与按需点睛高级特效（`src/apps/` & `src/core/catalog/` & `src/core/showcase/`）

1. **`@container windowframe` 全面替代视口断点**：
   - `.window-body` 统一声明 `container-type: inline-size; container-name: windowframe;`；标准容器断点固定为 `480px`（紧凑单栏）、`720px`（双栏起点）、`960px`（标准桌面窗口）、`1200px`（宽屏三栏，如 Docsme `008` Wiki 布局与 Shop 宽屏展柜）。桌面多窗口缩放至 `560px` 窄窗时自动优雅切换为抽屉侧栏+单栏正文，彻底消灭横向裁切。
2. **统一目录与流式加载引擎（`src/core/catalog/`）**：
   - 收拢 Explorer（归档/分类/标签/作者）、Moments、Photos、Links、Friends、Douban、Bangumis、Steam、Equipments、Shop 共用的无限滚动/分页预取、代次序号防竞态（`requestId` + `AbortSignal`）、本地关键字/标签即时过滤与 `027` 首批卡片交错入场（最多前 8 张），净削减各 App 重复样板代码与样式。
3. **Amicro 行内微交互与按需懒加载高级点睛特效（`src/core/showcase/`，首屏 0 KB）**：
   - **全站行内微交互**：文章/瞬间点赞弹性图标 morph + 滚轮数字递增、代码块/链接复制勾号 morph、商城数量加减器与加购飞入徽章弹性跳动、瞬间评论与友链留言 `012` 气泡光泽、删除瞬间/清空单条通知 `014` 微缩消散离场 + 平滑补位。
   - **`src/core/showcase/holo-card.ts`（`018` 3D 倾斜翻转镭射闪卡）**：**仅在 `Equipments` 装备窗口（结合后台 7 种单件装备卡面光学材质注解，支持悬停彩虹折射与点击翻转查看卡背核心规格）与桌面「个人名片」小组件按需 `import()`**，严禁放入普通文章列表。
   - **`src/core/showcase/book-card.ts`（`006` 悬停微翻页 3D 书本卡片）**：**仅在 `Docsme` 文档资料库书架首页与 `Douban` 读书分类网格启用**。
   - **`src/core/showcase/time-machine.ts`（`019` + Amicro 时光机景深叠卡）**：**仅在 `Archives` 归档窗口切换到「时光机视图」胶囊时按需加载**（保留高效默认分栏列表双视图切换，支持滚轮/键盘穿梭年份栈）。
   - **`src/core/showcase/coverflow.ts`（`021` macOS 经典 CoverFlow 景深展廊）**：**仅在 `Photos` 精选相册顶栏与 `Shop` 探索页精选专题头图开启时按需加载**，下方主目录保持高可读规整网格。

---

## 4. v1.0 目标源码目录与单向依赖边界

```text
src/
├── config-schema/              # 单一配置契约源：字段定义、默认值、CSS 安全清洗、v0.9.x 迁移、settings.yaml 生成源
├── console/                    # [仅打包进 ui-plugin/dist] Halo 后台表单增强（SkyBlogSettingsFeedback + 数组可读卡片）
├── design-system/              # macOS 27 设计系统：tokens/ + materials/(L1..L4) + primitives/(10 大共享组件样式与轻量交互)
├── core/                       # 5 大 TypeScript 深模块内核
│   ├── navigation/             # 纯正 Swup 4 唯一导航内核 + 动态窗口容器 + WindowScroll + AbortSignal 插件生命周期
│   ├── motion/                 # 弹簧曲线、View Transitions / FLIP 空间连续性(015/005) + 开发态实时调参面板(027)
│   ├── overlay/                # Focus Trap、inert、Escape 栈、触发角 origin、安全三角区(002)、碰撞避让(026)
│   ├── catalog/                # 跨应用分页/无限流、防竞态请求、即时筛选与交错入场
│   └── showcase/               # [全部动态 import 按需分包] holo-card(018) / book-card(006) / time-machine / coverflow(021)
├── shared/                     # 零 DOM 副作用纯工具与跨层基础协议常量
├── shell/                      # macOS 27 桌面壳层：bootstrap / desktop(MenuBar, Dock, Surface) / window / lazy-panels
├── widgets/                    # 17 类桌面小组件（L1 液态玻璃底座 + 015 窗口连续展开）
└── apps/                       # 15 个窗口应用（统一 @container windowframe，消费 primitives 与 core）
```

**架构 Lint 硬性单向依赖律（由 `scripts/lint-architecture.mjs` 强制执行）**：
1. `config-schema`、`shared`、`design-system/tokens` 处于最底层，不得依赖 `core`、`shell`、`apps`、`widgets`、`console`。
2. `core/**` 仅可依赖 `config-schema`、`shared`、`design-system`，**严禁反向导入任何 `shell/**`、`apps/**`、`widgets/**`**。
3. `apps/**` 与 `widgets/**` 可消费 `core/**`、`design-system/**`、`config-schema`、`shared`，不同 App 之间严禁互相直接导入私有运行时。
4. `src/console/**` 仅由 `ui-plugin/vite.config.ts` 编译进后台增强包，严禁打入前台访客 bundle。

---

## 5. 五阶段里程碑拆分与验收总门禁

每个阶段完成后均必须保持仓库处于可独立构建、可重载、可冒烟通过的健康状态，严格遵守 `AGENTS.md` 执行顺序：

1. **构建与离线全量门禁**：`pnpm run check`（依次执行架构 `lint` → `pnpm run build-only`（含前台 Vite 构建与 Phase 2 起的 `build:settings`）→ `verify:current-build` → `tsc --noEmit` & `typecheck-contracts` → `verify:contracts` → `verify:halo-page-layout` → `notices:check` → `verify:asset-budget` → `smoke-theme`）。
2. **Halo 本地实站重载门禁**：`pnpm run verify:reload`（读取 `.env.local` 中 `FIVEEE_PAT` 对 `http://localhost:8090` 触发主题重载并校验关键页面 200 与协议属性）。
3. **浏览器真页交互门禁**：`SMOKE_BASE_URL=${HALO_BASE_URL:-http://localhost:8090} pnpm run smoke:playwright` 及对应阶段新增的 Playwright 桌面（`1440×900`）与移动（`390×844`）双端专项验证。
4. **正式发布包门禁（Phase 5 封版）**：同步 `package.json` 与 `theme.yaml` 版本号为 `1.0.0`，执行 `pnpm run build` 自动写入 `THIRD_PARTY_NOTICES.md` 并通过 `scripts/verify-release-package.mjs` 全条目、许可证、禁止开发路径与 SHA-256 复核。
