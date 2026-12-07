# Sky Blog 3 v1.0 Phase 2：单一配置契约源、Console `ui-plugin` 与 Halo 2.27 官方组件体系 Implementation Plan

> **For agentic workers:** Use the already selected execution method. Inline execution can use `engineering-executing-plans`; authorized independent tasks may use a separately verified delegation workflow; the optional `engineering-subagent-driven-development` adapter is not installed by default. Read the spec and carry forward current authorization and restrictions (`main` branch only, `pnpm` only, no feature branches or worktrees, no commits unless explicitly authorized). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建立 `src/config-schema/` 单一配置契约源（统一驱动 `settings.yaml`、前端系统设置模型与 SSR 安全默认值，提供 `v0.9.x` 旧 ConfigMap 无损回退），移植 `theme-sky-blog-1` 的 `@halo-dev/ui-plugin-bundler-kit@2.27.0` 后台增强包并将后台 14 个 Tab 收敛为 6 大分组胶囊导航，全面升级为 Halo 2.27 官方 `$formkit: range / attachment(16:9) / select(icon+description) / iconify / url` 组件及 `Equipment` 3D 卡面材质、`Post` 版权/AI 声明注解。

**Architecture:** 由 `src/config-schema/` 集中声明全部主题设置字段的类型、默认值、`v0.9.x` 旧路径回退映射、CSS 安全白名单清洗器与 FormKit 元数据，通过 `scripts/generate-settings-yaml.mjs` 确定性生成并校验 `settings.yaml`，彻底消除 `layout.html` 与 `settings.yaml` 默认值漂移及幽灵字段。后台侧通过独立 `ui-plugin/vite.config.ts` 编译 `src/console/{settings,settings-arrays}.ts` 到 `ui-plugin/dist/`（与前台访客 bundle 严格物理隔离），提供横向胶囊子分区、插件设置入口显隐管理、跨隐藏分区校验错误一键跳转定位与数组卡片可读摘要；SSR 侧拆分千行 `layout.html` 并以预计算布尔索引 `active_sources` 取代每次请求 12 次 JSON 字符串扫描。

**Tech Stack:** TypeScript, `@halo-dev/ui-plugin-bundler-kit@2.27.0`, `@halo-dev/theme-package-cli@1.2.0`, Vue `3.5` / `@formkit/core` (Console `ui-plugin` build-only), Svelte `5.53.10` (Frontend `theme-settings` lazy island), Halo `>=2.27.0` FormKit Schema, `pnpm@12.5.1`.

**Spec:** `docs/superpowers/specs/2026-12-07-v1-macos27-architecture-and-design-spec.md`（§1, §2, §3.3, §4, §5）

## Global Constraints

- 包管理器固定使用 `pnpm`（严禁 `npm`）；Git 固定在 `main` 分支工作（严禁新建分支或 worktree）；未经明确授权不执行 `git commit` / `git push`。
- 存量站点零破坏升级：未重新保存配置的 `v0.9.x` 站点升级后，SSR 模板与前端系统设置必须自动回退读取旧 14 组顶层 ConfigMap 键（如 `appearance`、`header`、`dock`、`post`、`shop` 等），不得把用户已有壁纸、菜单或商城配置重置为默认值。
- 前后台打包物理隔离与发布合规：`src/console/**` 仅可编译进 `ui-plugin/dist/**`，严禁进入 `templates/assets/**` 前台访客资源；`ui-plugin/dist/**` 纳入主题发布包校验与第三方许可证声明范围。
- 安全清洗红线：所有拼入 SSR `style` 属性或前端 CSS 自定义属性的配置值（颜色、透明度、像素尺寸、URL）必须经过 `sanitizeCssTokenValue()` 白名单校验，非法输入自动回退安全默认值。
- 涉及 `settings.yaml`、`annotation-setting.yaml`、`templates/**` 改动后，必须执行 `pnpm run build-only`、`pnpm run check`、`pnpm run verify:reload` 与 Playwright 冒烟验收。

## Review Focus

- `v0.9.x` 存量 ConfigMap 无损回退与局部保存归并：仅配置了旧 `appearance` / `dock` / `shop` 键而无 v1.0 `visual` / `desktop` / `plugins` 键的站点，首屏渲染与打开系统设置须完整呈现旧值；修改单个字段保存后不得丢失未触碰插件配置或桌面布局未知元数据。
- CSS 自定义属性注入防护：向 `light_bg`、`accent_color`、`custom_radius` 等字段传入 `rgba(0,0,0,.5);background:url(//evil)`、`"</style><script>` 或越界数值（如 `glass_clarity: 999`）时，SSR 与前端均须净化或钳制到合法范围（`0..100`）或默认值。
- 后台跨隐藏胶囊/折叠面板的表单校验卡死防护：当未激活胶囊子分区、已隐藏插件分区或收起的 `<details>` 内存在非法 URL/必填项时，`SkyBlogSettingsFeedback` 必须列出错误并在点击后自动切换到对应胶囊、展开祖先 `<details>` 并聚焦出错输入框。
- 数组项可读标题与全量图标回退：`shop.category_appearances` 与 `widgets.custom_icons` 在未填自定义标题或分类已删除时显示语义化回退标题而非 `$value.category_id` 模板字面量；`iconify` SVG、图片附件与预设图标三种模式均可正常预览。
- 发布包与供应链校验同步：升级 `@halo-dev/theme-package-cli@1.2.0` 产出 `ui-plugin/dist/ui-plugin.json` 后，`verify-release-package.mjs` 与 `notices:check` 必须精确校验 `ui-plugin/dist/**` 条目一致性且不把 `ui-plugin/vite.config.ts` 或 `src/console/**` 源码打入正式 ZIP。

---

## File Structure

### 新建文件
- `src/config-schema/types.ts` — 6 大顶级分组（`general`, `visual`, `desktop`, `widgets`, `pages`, `plugins`）、字段元数据、FormKit 控件描述与 `ActiveWidgetSources` 强类型定义。
- `src/config-schema/sanitize.ts` — `sanitizeCssColor`、`sanitizeCssLength`、`clampRange`、`sanitizeSafeUrl` 与 `computeActiveWidgetSources(layoutJson)`。
- `src/config-schema/migration.ts` — `resolveThemeConfigWithLegacyFallback(rawConfigMap)` 与 `mergeV1ConfigForSave(prevRaw, nextDraft)`，实现 14 个 `v0.9.x` 旧分组到 6 个 `v1.0` 分组的双向无损兼容。
- `src/config-schema/groups/{general,visual,desktop,widgets,pages,plugins}.ts` — 6 大分组完整字段契约（含 **macOS 27 `visual.glass_clarity` `0..100` 连续滑块**、`visual.glass_edge_refraction`、官方 `range`、`16/9` `attachment`、`icon+description` `select`、全量 `iconify` 与插件入口显隐开关）。
- `src/config-schema/index.ts` — 聚合导出 `THEME_CONFIG_SCHEMA`、`DEFAULT_THEME_CONFIG`、校验器与迁移器。
- `scripts/generate-settings-yaml.mjs` — 从 `src/config-schema/index.ts` 确定性生成 `settings.yaml`（`--write`）或在 `pnpm run check` 中执行零漂移比对（`--check`）。
- `ui-plugin/vite.config.ts` — 基于 `@halo-dev/ui-plugin-bundler-kit/vite` 的主题 Console UI 插件构建配置（输入 `src/console/settings.ts`，输出 `ui-plugin/dist`）。
- `src/console/settings.ts` & `src/console/settings-arrays.ts` & `src/console/settings.css` — 移植并适配 `theme-sky-blog-1` 的后台横向胶囊分段器、插件设置入口显隐管理器、`SkyBlogSettingsFeedback` 跨分区错误定位器、`<details>` 高级项披露与 `mountSettingsArrays` 可读数组卡片增强。
- `templates/modules/config/resolve.html` & `templates/modules/shell/{head-meta,css-vars,desktop-stage,window-host}.html` — 从 1,059 行 `layout.html` 抽离的职责单一 SSR 配置兼容解析与壳层片段。
- `scripts/verify-config-schema-and-migration.test.mjs`、`scripts/verify-console-ui-plugin.test.mjs`、`scripts/verify-ssr-config-resolution.test.mjs` — 单一契约源、Console UI 插件与 SSR 兼容/防注入测试。

### 修改文件
- `package.json` — 升级 `@halo-dev/theme-package-cli` 至 `1.2.0`，新增 devDependencies `@halo-dev/ui-plugin-bundler-kit@2.27.0`、`@vitejs/plugin-vue`、`vue`、`@formkit/core`；在 `build-only` 中串联 `pnpm run build:settings`，在 `check` 中串联 `node scripts/generate-settings-yaml.mjs --check`。
- `settings.yaml` — 由 `scripts/generate-settings-yaml.mjs --write` 生成的 6 大分组 + Halo 2.27 官方最佳组件配置表。
- `annotation-setting.yaml` — 新增 `Equipment` 7 种 3D 卡面光学材质与卡背规格注解、`Post` 版权与 AI 参与声明注解，以及 `Tag / PhotoGroup / LinkGroup / EquipmentGroup` 点缀色 `color` 注解。
- `src/shell/desktop-shell/runtime/desktop/settings-model/**` & `theme-settings*.js`（或 `src/shell/lazy-panels/theme-settings/**`）— 切换消费 `src/config-schema/`，同步上线前端「系统设置 → 外观」中的 **macOS 27 液态玻璃透明度连续滑块**、全量图标选择器与保存时写入 `widgets.active_sources`。
- `templates/modules/shell/layout.html` & 相关读取 `theme.config.*` 的模板 — 接入 `resolve.html` 无损读取 v1.0/v0.9.x 配置、清除 `glass_light_color` 等幽灵字段、应用安全 CSS 变量输出、以 `active_sources` 替代 12 次 `#strings.contains(desktopLayoutJson, ...)`。
- `scripts/verify-release-package.mjs`、`scripts/generate-third-party-notices.mjs`、`scripts/audit-dependency-policy.mjs`、`scripts/lint-architecture.mjs` — 纳入 `ui-plugin/dist/**` 发布包完整性校验与前后台依赖隔离规则。

---

## Tasks

### Task 1: 构建 `src/config-schema/` 单一配置契约源、CSS 安全清洗器与 `v0.9.x` 无损迁移层

**Files:**
- Create: `src/config-schema/types.ts`
- Create: `src/config-schema/sanitize.ts`
- Create: `src/config-schema/migration.ts`
- Create: `src/config-schema/groups/{general,visual,desktop,widgets,pages,plugins}.ts`
- Create: `src/config-schema/index.ts`
- Create: `scripts/generate-settings-yaml.mjs`
- Modify: `settings.yaml`
- Test: `scripts/verify-config-schema-and-migration.test.mjs`

**Interfaces:**
- Produces:
  - `THEME_CONFIG_SCHEMA: Readonly<ThemeConfigSchema>`
  - `DEFAULT_THEME_CONFIG: Readonly<ResolvedThemeConfig>`
  - `resolveThemeConfigWithLegacyFallback(rawConfigMap: Record<string, unknown>): ResolvedThemeConfig`
  - `mergeV1ConfigForSave(existingRaw: Record<string, unknown>, patch: Partial<ResolvedThemeConfig>): Record<string, unknown>`
  - `sanitizeCssColor(input: unknown, fallback: string): string`
  - `clampRange(input: unknown, min: number, max: number, fallback: number): number`
  - `computeActiveWidgetSources(desktopLayoutJson: string): ActiveWidgetSources`

- [ ] **Step 1: 编写单一配置契约、防注入清洗与 `v0.9.x` 迁移测试 `scripts/verify-config-schema-and-migration.test.mjs`（RED）**

```js
import test from 'node:test';
import assert from 'node:assert/strict';

test('resolves legacy v0.9.x 14-group ConfigMap seamlessly into v1.0 6-group config without data loss', () => {
  const legacy = {
    appearance: { color_scheme: 'dark' },
    header: { dropdown: { dark_bg: 'rgba(70, 74, 82, 0.72)' } },
    dock: { appearance: { icon_size: 54 } },
    shop: { hero: { title: 'Sky Store' } }
  };
  const resolved = resolveThemeConfigWithLegacyFallback(legacy);
  assert.equal(resolved.visual.color_scheme, 'dark');
  assert.equal(resolved.visual.glass_clarity, 50); // macOS 27 Balanced default
  assert.equal(resolved.desktop.header_dropdown_dark_bg, 'rgba(70, 74, 82, 0.72)');
  assert.equal(resolved.desktop.dock_icon_size, 54);
  assert.equal(resolved.plugins.shop.hero.title, 'Sky Store');
});

test('sanitizes malicious CSS injection strings and clamps out-of-range slider numbers', () => {
  assert.equal(
    sanitizeCssColor('rgba(0,0,0,.5);background:url(//evil.example)', 'rgba(88, 92, 100, 0.66)'),
    'rgba(88, 92, 100, 0.66)'
  );
  assert.equal(clampRange(999, 0, 100, 50), 100);
  assert.equal(clampRange(-20, 0, 100, 50), 0);
});

test('computes deterministic active_sources booleans from desktop_layout JSON and verifies generated settings.yaml has zero drift', () => {
  // assert generateSettingsYaml() === fs.readFileSync('settings.yaml', 'utf8')
  // assert only 6 top-level spec.forms groups: general, visual, desktop, widgets, pages, plugins
  // assert range, attachment (aspectRatio: '16/9'), select (icon/description), iconify, and url FormKit schemas exist
});
```

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test scripts/verify-config-schema-and-migration.test.mjs`
Expected: FAIL（`src/config-schema/` 尚未实现且当前 `settings.yaml` 仍为 14 个顶级分组）。

- [ ] **Step 3: 实现 `src/config-schema/` 6 大分组定义、清洗/迁移函数与 `scripts/generate-settings-yaml.mjs`**

1. 按 Spec §3.3 定义 `general`、`visual`（新增 `glass_clarity: 0..100` 默认 `50`、`glass_edge_refraction: boolean` 默认 `true`）、`desktop`（补齐 `header.time` 与 `dock.magnification_scale` 的 `if:` 条件折叠及 `$formkit: range`）、`widgets`（含 `active_sources` 与全量 `iconify` 自定义图标）、`pages`（含归档时光机默认视图开关）、`plugins`（含 `enabled_plugin_tabs` 入口显隐开关与全量 `iconify` 商城分类外观）。
2. 修复原 `header.dropdown.light_bg` / `dark_bg` 默认值漂移（统一锁定为 `rgba(88, 92, 100, 0.66)` / `rgba(70, 74, 82, 0.72)`），彻底移除幽灵字段 `glass_light_color` / `glass_dark_color`。
3. 运行 `node scripts/generate-settings-yaml.mjs --write` 生成全新 `settings.yaml`。

- [ ] **Step 4: 运行契约与零漂移校验（GREEN）**

Run: `node scripts/generate-settings-yaml.mjs --check && node --test scripts/verify-config-schema-and-migration.test.mjs && pnpm exec tsc --noEmit`
Expected: 全部 PASS。

- [ ] **Step 5: 记录已验证变更**

记录新增 schema 模块与生成的 `settings.yaml` 分组摘要；保持未提交状态。

---

### Task 2: 升级 `annotation-setting.yaml`（`Equipment` 3D 卡面材质、`Post` 版权/AI 声明与分组点缀色）

**Files:**
- Modify: `annotation-setting.yaml`
- Test: `scripts/verify-annotation-settings.test.mjs`

**Interfaces:**
- Produces:
  - Halo `AnnotationSetting` definitions for:
    - `Equipment` (`equipment.halo.run`): `card_finish` (`'holo-iridescent' | 'holo' | 'iridescent' | 'pearl' | 'sparkle' | 'chrome' | 'etched'`), `accent_glow` (`$formkit: color`), `card_back_specs` (multiline key specs), `focal_point`.
    - `Post` (`content.halo.run`): `creation_type` (`'original' | 'repost' | 'ai-assisted' | 'derivative'`), `license_type`, `source_url` (`$formkit: url`, conditional `if:`), `ai_disclosure_note`.
    - `Tag`, `PhotoGroup`, `LinkGroup`, `EquipmentGroup`: unified `color` (`$formkit: color`) & optional `icon` (`$formkit: iconify`).

- [ ] **Step 1: 编写注解表单 Schema 完整性测试 `scripts/verify-annotation-settings.test.mjs`（RED）**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('defines Equipment 7-finish 3D card annotations, Post copyright/AI disclosure annotations, and group accent colors', () => {
  const yaml = fs.readFileSync('annotation-setting.yaml', 'utf8');
  for (const finish of ['holo-iridescent', 'holo', 'iridescent', 'pearl', 'sparkle', 'chrome', 'etched']) {
    assert(yaml.includes(finish), `缺少装备 3D 卡面材质选项: ${finish}`);
  }
  assert(yaml.includes('ai-assisted') && yaml.includes('creation_type'), '缺少文章创作与 AI 声明注解');
});
```

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test scripts/verify-annotation-settings.test.mjs`
Expected: FAIL（当前 `annotation-setting.yaml` 尚未包含装备 3D 卡面与文章 AI 声明注解）。

- [ ] **Step 3: 参照 `theme-sky-blog-1/annotation-setting.yaml` 与 Halo 2.27 FormKit 规范更新 `annotation-setting.yaml`**

保持已有注解键向后兼容，新增 `Equipment` 3D 光学卡面与卡背规格字段（配 Halo 2.25+ 带 `description` 的 `select`）、`Post` 版权与 AI 参与度条件联动字段（转载/二创才展开原文 `$formkit: url`），以及 `Tag / PhotoGroup / LinkGroup / EquipmentGroup` 点缀色字段。

- [ ] **Step 4: 运行注解 Schema 测试（GREEN）**

Run: `node --test scripts/verify-annotation-settings.test.mjs`
Expected: PASS。

- [ ] **Step 5: 记录已验证变更**

记录 `annotation-setting.yaml` 新增 targetRef 清单与字段名；保持未提交状态。

---

### Task 3: 移植并集成 Halo Console `ui-plugin`（胶囊子导航、插件显隐、跨分区错误定位、数组可读卡片）与发布包校验

**Files:**
- Create: `ui-plugin/vite.config.ts`
- Create: `src/console/settings.ts`
- Create: `src/console/settings-arrays.ts`
- Create: `src/console/settings.css`
- Modify: `package.json`
- Modify: `scripts/lint-architecture.mjs`
- Modify: `scripts/verify-release-package.mjs`
- Modify: `scripts/generate-third-party-notices.mjs`
- Modify: `scripts/verify-distributed-dependency-scope.test.mjs`
- Test: `scripts/verify-console-ui-plugin.test.mjs`

**Interfaces:**
- Produces:
  - `pnpm run build:settings` (`vite build --config ui-plugin/vite.config.ts`), automatically invoked inside `pnpm run build-only`.
  - Built Console plugin artifacts: `ui-plugin/dist/ui-plugin.json` and `ui-plugin/dist/main.*.js` (isolated from `templates/assets/**`).
  - Release package validator verifying `ui-plugin/dist/**` inside `dist/theme-sky-blog-3-<version>.zip` while forbidding `ui-plugin/vite.config.ts` and `src/**`.

- [ ] **Step 1: 编写 Console `ui-plugin` 交互与构建隔离测试 `scripts/verify-console-ui-plugin.test.mjs`（RED）**

```js
import test from 'node:test';
import assert from 'node:assert/strict';

test('switches segment pill, opens ancestor <details>, and focuses invalid field when clicking SkyBlogSettingsFeedback item', async () => {
  // 构造含 2 个 .sky-setting-segments 分区 + 收起的 <details class="sky-settings-details"> + data-invalid 输入框的 DOM
  // 触发错误汇总点击 -> 断言目标分区激活、details.open === true、document.activeElement === invalidInput
});

test('renders human-readable summary title, color swatch, and keyboard reorder focus recovery for repeater arrays', async () => {
  // 断言未命名商城分类外观卡片显示关联分类名或 "分类外观 #1"，绝不出现 "$value.category_id"
});

test('builds ui-plugin/dist/ui-plugin.json cleanly without leaking vue or src/console into templates/assets/', () => {
  // 断言 fs.existsSync('ui-plugin/dist/ui-plugin.json') === true
  // 断言 templates/assets/** 中不包含 SkyBlogSettingsFeedback
});
```

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test scripts/verify-console-ui-plugin.test.mjs`
Expected: FAIL（`ui-plugin/vite.config.ts` 与 `src/console/settings.ts` 尚未创建）。

- [ ] **Step 3: 安装 `@halo-dev/ui-plugin-bundler-kit@2.27.0` + `@halo-dev/theme-package-cli@1.2.0`，实现 `src/console/*` 并同步发布包校验**

1. 执行 `pnpm add -D @halo-dev/ui-plugin-bundler-kit@2.27.0 @halo-dev/theme-package-cli@1.2.0 @vitejs/plugin-vue vue @formkit/core`。
2. 创建 `ui-plugin/vite.config.ts`（`provider: "theme"`, `manifestPath: "theme.yaml"`, `outDir: "ui-plugin/dist"`, `input: "src/console/settings.ts"`）。
3. 参照 `theme-sky-blog-1/src/console/{settings,settings-arrays}.js` 实现 TypeScript 版 `src/console/settings.ts` 与 `src/console/settings-arrays.ts`：支持 `.sky-setting-segments` 横向胶囊切换、`plugins` 分组「插件配置 / 设置入口管理」显隐过滤、`SkyBlogSettingsFeedback` 跨隐藏分区定位、`<details>` 披露及数组可读摘要卡片。
4. 更新 `package.json` 的 `build-only` 为 `vite build && pnpm run build:settings`；更新 `scripts/lint-architecture.mjs` 禁止前台模块导入 `src/console/**`；更新 `scripts/verify-release-package.mjs`、`scripts/generate-third-party-notices.mjs` 与 `scripts/verify-distributed-dependency-scope.test.mjs` 以精确校验 `ui-plugin/dist/**` 及其随包分发许可证声明。

- [ ] **Step 4: 构建前后台产物并运行隔离、许可证与打包测试（GREEN）**

Run: `pnpm run build-only && pnpm run notices:generate && node --test scripts/verify-console-ui-plugin.test.mjs && pnpm run notices:check && pnpm run verify:release-package:tests`
Expected: 全部 PASS。

- [ ] **Step 5: 记录已验证变更**

记录 `ui-plugin/dist` 产物体积与发布包校验结果；保持未提交状态。

---

### Task 4: 重构 SSR 配置解析（拆分 `layout.html` + `active_sources` 索引）与前端「系统设置」孤岛同步

**Files:**
- Create: `templates/modules/config/resolve.html`
- Create: `templates/modules/shell/{head-meta,css-vars,desktop-stage,window-host}.html`
- Modify: `templates/modules/shell/layout.html`
- Modify: `templates/**/*.html`（读取已收敛分组配置的模板片段）
- Modify: `src/shell/desktop-shell/runtime/desktop/settings-model/**` & `theme-settings*.js`
- Test: `scripts/verify-ssr-config-resolution.test.mjs`

**Interfaces:**
- Consumes: `THEME_CONFIG_SCHEMA`, `resolveThemeConfigWithLegacyFallback`, `mergeV1ConfigForSave`, `sanitizeCssColor`, `clampRange`, `computeActiveWidgetSources` from `src/config-schema/index.ts`.
- Produces:
  - Modularized `templates/modules/shell/layout.html` (`< 350` lines) with zero `#strings.contains(desktopLayoutJson, ...)` hot-path calls when `widgets.active_sources` is populated, zero ghost fields (`glass_light_color`/`glass_dark_color`), sanitized `--sky-glass-clarity` (`0..1`) & dropdown CSS variables, and live frontend Liquid Glass Clarity Slider preview.

- [ ] **Step 1: 编写 SSR 配置兼容、零幽灵字段与前端设置模型同步测试 `scripts/verify-ssr-config-resolution.test.mjs`（RED）**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('eliminates ghost glass_*_color fields, 12x desktopLayoutJson substring scans, and defaults drift in shell templates', () => {
  const layout = fs.readFileSync('templates/modules/shell/layout.html', 'utf8');
  assert(!layout.includes('glass_light_color') && !layout.includes('glass_dark_color'));
  assert(!layout.includes('rgba(53, 53, 56, 0.82)'), '不得残留与 settings.yaml 冲突的硬编码下拉菜单底色');
  assert(layout.split(/\r?\n/).length <= 360, 'layout.html 必须拆分为职责清晰的模块片段');
});

test('syncs frontend theme-settings model with config-schema including live --sky-glass-clarity slider and active_sources persistence', async () => {
  // 调整 visual.glass_clarity = 75 -> document.documentElement.style.getPropertyValue('--sky-glass-clarity') === '0.75'
  // 保存桌面布局时自动写入 widgets.active_sources 并保留未知插件配置
});
```

- [ ] **Step 2: 运行测试确认 RED**

Run: `node --test scripts/verify-ssr-config-resolution.test.mjs`
Expected: FAIL（`layout.html` 仍为 800+ 行且包含幽灵字段与 `rgba(53, 53, 56, 0.82)` 漂移默认值）。

- [ ] **Step 3: 拆分 `layout.html`、落地 `resolve.html` 安全回退与前端系统设置孤岛对齐**

1. 创建 `templates/modules/config/resolve.html` 与 `head-meta.html`、`css-vars.html`、`desktop-stage.html`、`window-host.html`，统一支持 `v1.0` 新分组优先、`v0.9.x` 旧分组回退读取；在 `css-vars.html` 安全输出 `--sky-glass-clarity`（`visual.glass_clarity / 100.0`）等受控 CSS 变量；当 `widgets.active_sources` 存在时直接按布尔标志注入按需数据源，仅对未迁移旧布局做单次兼容兜底。
2. 将前端 `settings-model` 切换为直接复用 `src/config-schema/`，在前端「系统设置」懒加载孤岛中同步呈现 6 大分组、**macOS 27 液态玻璃透明度实时滑块**、全量 `Iconify / SVG / 附件图片` 图标选择器，并在保存时调用 `mergeV1ConfigForSave` 与 `computeActiveWidgetSources`。
3. 在 Reader 文章页模板与 Equipments 装备页模板接入 Task 2 新增的 `Post` 版权/AI 声明与 `Equipment` 3D 卡面材质 `data-card-finish` 属性输出。

- [ ] **Step 4: 执行全量构建、离线契约、Halo `8090` 重载与正式打包校验（GREEN）**

Run: `pnpm run check && pnpm run verify:reload && SMOKE_BASE_URL=${HALO_BASE_URL:-http://localhost:8090} pnpm run smoke:playwright && pnpm run package`
Expected:
1. `generate-settings-yaml.mjs --check`、`verify:settings-model`、`verify:theme-settings`、`notices:check`、`verify:asset-budget` 全部 PASS；
2. `verify:reload` 在 `http://localhost:8090` 全部页面返回 `200`，后台主题设置加载 `ui-plugin` 胶囊分段与滑块正常，前台「系统设置」滑块实时预览与保存冲突保护正常；
3. `pnpm run package` 成功生成包含 `ui-plugin/dist/ui-plugin.json` 的候选 ZIP 并通过 `verify-release-package.mjs`。

- [ ] **Step 5: 记录 Phase 2 完整验收基线**

记录 `settings.yaml` 6 大分组映射、前后台设置截图/验证输出与候选包 SHA-256；保持未提交状态，等待用户审阅或进入 Phase 3。
