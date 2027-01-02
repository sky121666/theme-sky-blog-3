# Sky Blog 3

macOS 桌面风格的 Halo Pro `2.28.1+` 博客主题。桌面小组件、Dock、Swup 4 局部切页、28 项插件契约与 Halo 商城版适配。

[![Halo Pro](https://img.shields.io/badge/Halo_Pro-2.28.1%2B-007aff)](https://halo.run)
[![License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

[在线演示](https://www.5ee.net/?preview-theme=theme-sky-blog-3) · [在线手册](https://www.5ee.net/docs/theme-sky-blog-3/jianjie) · [Halo 应用市场](https://www.halo.run/store/apps/app-gqnoxtpt) · [Releases](https://github.com/sky121666/theme-sky-blog-3/releases) · [v1.1.8 更新说明](docs/发布说明.md#v118) · [文档总览](docs/文档索引.md)

[![Sky Blog 3 桌面上的小组件、应用图标与 Dock](screenshots/showcase/v1.1.0/desktop.jpg)](https://www.5ee.net/?preview-theme=theme-sky-blog-3)

*v1.1.0 桌面预览，点击可在线体验。* [功能图集](docs/功能展示.md)

## 安装

| 依赖 | 最低版本 | 说明 |
| --- | --- | --- |
| Halo Pro | `2.28.1+` | 唯一支持基线，不再兼容旧版 |
| Halo 商城版 | `2.28.1+` | 仅商城页面需要，普通版不受影响 |

1. 在 Halo Console「外观 → 主题」从应用市场安装，或上传 [Releases](https://github.com/sky121666/theme-sky-blog-3/releases) 中的 ZIP。
2. 在「基础 → 菜单」选择顶栏和 Dock 菜单，在「小组件 → 图标」配置桌面入口。
3. 前往首页打开顶栏或 Dock 中的「系统设置」调整外观、墙纸与小组件；布局编辑器独立保存布局。

> **升级提示**：`v1.1.x` 仅适配 Halo Pro `2.28.1+` 并统一使用 v1.0 六组配置（不再在运行态读取旧 14 组配置键或旧壁纸别名）。`v1.0.0` / `v1.1.0` 站点升级至 Halo `2.28.1` 后直接安装即可；`default_layout.layout_json` 保留只读回退并在下次保存自动迁移至 `widgets.layout_json`。从 `0.9.x` 升级前请先备份站点、配置与布局并核对[升级对照表](docs/发布与回滚.md#升级到-100)；Halo `2.27` 站点请留用 [`v1.0.0`](https://github.com/sky121666/theme-sky-blog-3/releases/tag/v1.0.0)。

## 核心特性

| 模块 | 核心能力 |
| --- | --- |
| Halo Pro `2.28.1` 与认证 | 注册协议安全白名单、`trim()` 与 `minLength` 校验、直载 ALTCHA `3.2.3`、Passkey `2.0.0` 不支持态降级禁用、直读 `site.darkLogo`、Console `2.28` 原生数组控件、UC API |
| 桌面、墙纸与液态玻璃 | 8 套内置 WebP 墙纸与动态光影、可调玻璃强度/深浅色着色/边缘折射、开机启动画面与桌面小组件编排 |
| 前后台统一六组设置 | `general` / `visual` / `desktop` / `widgets` / `pages` / `plugins` 单轨收口；支持搜索、草稿预览、冲突检测与独立布局保存 |
| Swup 4 局部切页与懒加载 | 跨应用统一导航、预加载与预热、私有页面缓存隔离；文章/单页/文档/瞬间/作者/商品 7 处富文本 SSR + 客户端原生懒加载（首图立即加载） |
| 阅读、归档与文章版权 | 大纲目录、归档时光机、按篇选填版权与 AI 声明（全站声明卡默认关闭）；依赖 `window.pjax` 的脚本需改为监听 `sky:visit:ready` |

## 插件与商城

| 模块 | 能力 | 文档 |
| --- | --- | --- |
| 商城（Halo 商城版 `2.28+`） | 探索首页、目录、分类外观、CoverFlow、配送费动态重算、订单成功页、物流轨迹与官方交易组件 | [商城指南](docs/商城/README.md) |
| 内容插件 | 瞬间（`1.19.0`）、图库（`2.2.0` CoverFlow）、Docsme（`1.12.0` 书架与文档树） | [瞬间](docs/功能/瞬间.md) · [图库](docs/功能/图库.md) · [Docsme](docs/功能/Docsme.md) |
| 友链与朋友圈 | `PluginLinks 2.6.0` 分组友链、RSS 动态与访客自助申请 | [链接页](docs/功能/链接页.md) |
| 收藏展馆 | 豆瓣（`1.2.7` 3D 书脊）、装备（`1.1.1` 材质卡）、追番（`1.5.1`）、Steam（`1.0.0`） | [豆瓣](docs/功能/豆瓣.md) · [装备](docs/功能/装备.md) · [追番](docs/功能/追番.md) · [Steam](docs/功能/Steam.md) |
| 音乐、日程与在线 | 网抑云（`1.0.10` 顶栏/悬浮双端配置与 Swup 跨页续播）、日程安排（`3.6.0` 时间轴/周历双视图、卡片与日历小组件联动）、在线统计（`1.0.5`） | [插件适配契约](docs/插件适配契约.md) |
| 正文、认证与组件 | 搜索 `1.8.0`、评论 `3.6.0`、Shiki `1.5.2`、KaTeX `3.1.0`、Mermaid `1.6.0`、超链接卡片 `1.10.0`、表单 `2.1.3`、投票 `1.1.3`、抽奖 `1.1.1`、限制阅读 `1.10.0`、AI 助手 `3.1.0`、Passkey `3.0.0`、OAuth2 `1.7.2`、维护模式 `1.1.0`、SEO `1.12.0`、灯箱 `1.2.1` | [插件适配状态](docs/插件适配状态.md) |

## 开发

环境：Node.js `>=24.23.0 <25`、pnpm `12.29.0`。技术栈：Thymeleaf · Alpine.js · Swup 4 · Tailwind CSS 4 · Vite 8。

```bash
pnpm install --frozen-lockfile
pnpm dev          # 监听构建前台资源
pnpm check        # 架构检查、settings.yaml 校验、前后台构建、契约与资源预算
pnpm build        # 完整构建并打包校验 dist/*.zip
```

[开发约束](docs/开发约束.md) · [验证与审计矩阵](docs/验证与审计矩阵.md) · [项目进度](docs/项目进度.md) · [Issues](https://github.com/sky121666/theme-sky-blog-3/issues)

## 交流

| 企业微信（备注进群） | QQ 群 |
| --- | --- |
| <img alt="企业微信" width="180" src="https://api.minio.yyds.pink/kunkunyu/files/2025/02/%E5%BE%AE%E4%BF%A1%E5%9B%BE%E7%89%87_20250212142105-pbceif.jpg" /> | <img alt="QQ 群" width="180" src="https://api.minio.yyds.pink/kunkunyu/files/2025/05/qq-708998089-iqowsh.webp" /> |

[MIT License](LICENSE)
