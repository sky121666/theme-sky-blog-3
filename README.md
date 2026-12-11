# Sky Blog 3

Sky Blog 3 是面向 Halo 的 macOS 桌面风格博客主题。把文章、生活记录和兴趣收藏放进一张桌面：通过 Dock 打开内容，在窗口中浏览，再回到桌面。

- 当前正式版本：[v0.9.60](https://github.com/sky121666/theme-sky-blog-3/releases/tag/v0.9.60)
- 基于 Halo `2.27` 开发，最低要求 `>=2.27.0`；[本次更新说明](docs/发布说明.md#v0960)
- 开发验收：Halo `2.27.3`，桌面与手机主要流程见[最终集中验收](docs/2026-11-17-最终集中验收.md)
- 支持 Halo 商城版的商店窗口；[商城使用与截图](docs/商城/README.md)
- 获取主题：[GitHub Releases](https://github.com/sky121666/theme-sky-blog-3/releases) · [Halo 应用市场](https://www.halo.run/store/apps/app-gqnoxtpt)
- 使用指南：[文档索引](docs/文档索引.md) · [完整功能截图](docs/功能展示.md)

## v0.9.60 更新

- **新增**：Swup 统一导航、公开链接预加载、应用资源预热和桌面开窗预览。
- **修改**：优化加载、阅读、文档、图库与商城体验，修复搜索、通知中心、Dock 及插件导航衔接。
- **删除**：移除旧导航库、重复加载提示和冗余动画，保留既有插件兼容接口。
- **其他**：最低 Halo 要求提升至 `>=2.27.0`，同步使用指南、插件适配文档及部分展示截图。

## 功能总览

每个功能一张代表图，点击图片或「详细截图」查看图集；操作步骤见「使用说明」。文档窗口与开机画面更新于 **2026-11-16**，其余保留历史截图，各图集注明采集版本。

| 桌面与个性化 | 内容与社交 | 兴趣、文档与手机 |
| :---: | :---: | :---: |
| **桌面与窗口**：图标、Dock、无刷新开窗与最小化恢复。 | **Finder 浏览**：分类、归档、标签与作者文章预览。 | **豆瓣书影音**：书影音筛选与 Quick Look 预览。 |
| [![桌面主页、小组件与 Dock](screenshots/showcase/v0.9.47/desktop.jpg)](docs/功能/桌面壳层/截图.md) | [![Finder 分类、文章列表与预览](screenshots/showcase/v0.9.47/finder.jpg)](docs/功能/浏览列表/截图.md) | [![豆瓣书影音 Quick Look 预览](screenshots/showcase/v0.9.47/douban-quick-look.jpg)](docs/功能/豆瓣/截图.md) |
| [详细截图](docs/功能/桌面壳层/截图.md) · [使用说明](docs/功能/桌面壳层.md) | [详细截图](docs/功能/浏览列表/截图.md) · [使用说明](docs/功能/浏览列表.md) | [详细截图](docs/功能/豆瓣/截图.md) · [使用说明](docs/功能/豆瓣.md) |
| **系统设置**：分类设置、外观预览与草稿应用。 | **文章与页面**：正文优先显示、目录与阅读位置恢复。 | **Steam**：游戏库、搜索与排序。 |
| [![系统设置的分类导航与外观设置](screenshots/showcase/v0.9.47/settings-appearance.jpg)](docs/功能/系统设置/截图.md) | [![文章标题、阅读统计与封面](screenshots/showcase/v0.9.47/reader.jpg)](docs/功能/阅读页/截图.md) | [![Steam 游戏库和搜索排序工具栏](screenshots/showcase/v0.9.47/steam-library.jpg)](docs/功能/Steam/截图.md) |
| [详细截图](docs/功能/系统设置/截图.md) · [使用说明](docs/设置/前端系统设置.md) | [详细截图](docs/功能/阅读页/截图.md) · [使用说明](docs/功能/阅读页.md) | [详细截图](docs/功能/Steam/截图.md) · [使用说明](docs/功能/Steam.md) |
| **图片与图标**：附件图片、图片地址与 Iconify 图标。 | **瞬间**：标签、图文动态与详情浏览。 | **追番追剧**：类型与状态筛选、卡片列表。 |
| [![Iconify 图标选择与预览](screenshots/showcase/v0.9.47/icon-picker.jpg)](docs/功能/图片与图标/截图.md) | [![瞬间标签与图文动态列表](screenshots/showcase/v0.9.47/moments.jpg)](docs/功能/瞬间/截图.md) | [![追番类型状态导航与卡片列表](screenshots/showcase/v0.9.47/bangumis.jpg)](docs/功能/追番/截图.md) |
| [详细截图](docs/功能/图片与图标/截图.md) · [使用说明](docs/设置/前端图片与图标设置.md) | [详细截图](docs/功能/瞬间/截图.md) · [使用说明](docs/功能/瞬间.md) | [详细截图](docs/功能/追番/截图.md) · [使用说明](docs/功能/追番.md) |
| **桌面小组件**：组件分类、尺寸外观与默认布局。 | **图库**：相册、瀑布流、连续看图与右侧评论。 | **装备**：分组展示设备信息与外链。 |
| [![小组件中心的分类、尺寸与外观预览](screenshots/showcase/v0.9.47/widget-center.jpg)](docs/功能/桌面小组件/截图.md) | [![相册侧栏与照片瀑布流](screenshots/showcase/v0.9.47/photos.jpg)](docs/功能/图库/截图.md) | [![装备分组与设备展示](screenshots/showcase/v0.9.47/equipment.jpg)](docs/功能/装备/截图.md) |
| [详细截图](docs/功能/桌面小组件/截图.md) · [使用说明](docs/桌面小组件.md) | [详细截图](docs/功能/图库/截图.md) · [使用说明](docs/功能/图库.md) | [详细截图](docs/功能/装备/截图.md) · [使用说明](docs/功能/装备.md) |
| **首屏加载**：普通显示、开机效果与播放频率。 | **友链**：站点分组、详情与申请入口。 | **Docsme 文档**：资料库、版本、章节树与可固定目录。 |
| [![开机标识与细进度条](docs/功能/首屏加载/截图/01-正式开机.png)](docs/功能/首屏加载/截图.md) | [![友链分组与站点卡片](screenshots/showcase/v0.9.47/links.jpg)](docs/功能/链接页/截图.md) | [![macOS 风格文档资料库与项目侧栏](docs/功能/Docsme/截图/01-资料库.png)](docs/功能/Docsme/截图.md) |
| [详细截图](docs/功能/首屏加载/截图.md) · [使用说明](docs/设置/前端系统设置.md#首屏加载) | [详细截图](docs/功能/链接页/截图.md) · [使用说明](docs/功能/链接页.md) | [详细截图](docs/功能/Docsme/截图.md) · [使用说明](docs/功能/Docsme.md) |
| **通知中心**：菜单栏入口与通知中心小组件。 | **朋友圈**：RSS 来源、公开动态与内容阅读。 | **手机布局**：正文聚焦、相册浏览与文档目录。 |
| [![展开的通知中心与公共小组件](screenshots/showcase/v0.9.47/notification-widgets.jpg)](docs/功能/通知中心/截图.md) | [![朋友圈的公开 RSS 动态列表](screenshots/showcase/v0.9.47/friends.jpg)](docs/功能/朋友圈/截图.md) | [![手机窄屏文章阅读布局](screenshots/showcase/v0.9.47/mobile-reader.jpg)](docs/功能/手机布局/截图.md) |
| [详细截图](docs/功能/通知中心/截图.md) · [使用说明](docs/功能/桌面壳层.md) | [详细截图](docs/功能/朋友圈/截图.md) · [使用说明](docs/功能/链接页.md) | [详细截图](docs/功能/手机布局/截图.md) · [使用说明](docs/功能/阅读页.md) |
| **全站搜索**：关键词查找、高亮与无刷新结果跳转。 | **登录**：锁屏式登录、第三方与 Passkey 入口。 | **商城**：探索、商品、类别、展示切换与官方交易组件。 |
| [![Halo 关键词的搜索结果与高亮](screenshots/showcase/v0.9.47/search.jpg)](docs/功能/搜索/截图.md) | [![未填写账户名的登录首步](screenshots/showcase/v0.9.47/login.jpg)](docs/功能/登录/截图.md) | [![商城探索首页与商品推荐](docs/商城/截图/38-首页细节.png)](docs/商城/README.md#历史截图) |
| [详细截图](docs/功能/搜索/截图.md) · [使用说明](docs/功能/桌面壳层.md) | [详细截图](docs/功能/登录/截图.md) · [使用说明](docs/功能/桌面壳层.md) | [详细截图](docs/商城/README.md#历史截图) · [使用说明](docs/商城/README.md) |

更多界面状态按「截图 1、2、3…」收录在 [功能展示](docs/功能展示.md) 对应图集中；手机图片为浏览器窄屏预览。

## 安装与配置

1. **v0.9.60 起要求 Halo `>=2.27.0`**。确认 Halo 版本后，从正式 Release 下载主题 ZIP，在后台「外观 → 主题」上传并启用。
2. 按 [后台配置指南](docs/设置/后台设置协助说明.md) 设置菜单、桌面入口和插件页面。
3. 登录具有主题配置权限的账号，从 Dock 或菜单栏打开「系统设置」，查看草稿效果后应用。素材选择与布局编辑见上方指南。

升级前备份主题配置和上一稳定 ZIP，完整步骤见 [发布与回滚](docs/发布与回滚.md)。

瞬间、图库、友链与朋友圈、追番、豆瓣、Steam、装备和 Docsme 等内容需要对应插件；搜索、评论和代码高亮也由相应插件提供。安装与更新前请查看 [插件适配状态](docs/插件适配状态.md) 与 [插件契约](docs/插件适配契约.md)。

## 文档入口

| 要了解什么 | 阅读入口 |
| --- | --- |
| v0.9.60 更新与 Halo 2.27 要求 | [本次更新说明](docs/发布说明.md#v0960) · [发布记录](docs/2026-11-17-v0.9.60发布.md) |
| 全部截图与功能操作 | [功能展示](docs/功能展示.md) · [文档索引](docs/文档索引.md) |
| 外观、墙纸、导航与首屏加载 | [前端系统设置](docs/设置/前端系统设置.md) |
| 图片、图标与桌面布局 | [素材选择](docs/设置/前端图片与图标设置.md) · [小组件指南](docs/桌面小组件.md) |
| 商城探索、商品、类别与展示配置 | [商城使用与截图](docs/商城/README.md) |
| Halo 应用市场介绍与精选素材 | [展示文案](docs/Halo应用市场展示文案.md) |
| 当前实现、验证范围与已知限制 | [项目进度](docs/项目进度.md) · [最终集中验收](docs/2026-11-17-最终集中验收.md) · [验证矩阵](docs/验证与审计矩阵.md) |
| 无刷新导航与插件适配 | [导航契约](docs/主题导航契约.md) · [插件兼容](docs/插件适配契约.md) |
| 架构、开发约束与发布历史 | [架构总览](docs/架构总览.md) · [开发约束](docs/开发约束.md) · [发布说明](docs/发布说明.md) |

## 开发

Node `>=24.23.0 <25`，固定使用 pnpm `12.25.1`。

```bash
pnpm install --frozen-lockfile
pnpm run lint
pnpm run typecheck
pnpm run check
```

`check` 包含构建并改写 `templates/assets/**`；运行时变更需同步对应构建资源。其他命令、Halo 重载与浏览器验证要求见 [开发约束](docs/开发约束.md) 和 [验证矩阵](docs/验证与审计矩阵.md)。截图展示与真实配置保存、认证提交、真机验收分别记录。

## 反馈

- GitHub Issues：[提交问题或建议](https://github.com/sky121666/theme-sky-blog-3/issues)
- Release 下载：[版本发布页](https://github.com/sky121666/theme-sky-blog-3/releases)
- 加入社群：打开下方二维码，扫码交流使用问题和功能建议

| 企业微信（备注进群） | QQ 群 |
| :---: | :---: |
| [打开企业微信二维码](https://api.minio.yyds.pink/kunkunyu/files/2025/02/%E5%BE%AE%E4%BF%A1%E5%9B%BE%E7%89%87_20250212142105-pbceif.jpg) | [打开 QQ 群二维码](https://api.minio.yyds.pink/kunkunyu/files/2025/05/qq-708998089-iqowsh.webp) |

> 卖服务器的广告人，就不要加了。
