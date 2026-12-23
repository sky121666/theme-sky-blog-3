# Sky Blog 3 交付

交付与任务匹配的主题修改、预览或安装包，项目脚本与依赖仅用 pnpm，沿用 main。未经明确要求不创建分支或 worktree。文档和只读诊断不触发切版。可复现的模板或交互回归经用户选择可在明确预算内持续修复。测试包按同一构建验收，正式发布不自动重试。

## Version Discipline

- 开发、联调、本地 8090 重载和测试打包必须使用 SemVer 预发布号（如 `1.0.0-rc.1`、`1.0.0-rc.2`），禁止复用正式版号。
- 每轮新构建、重载或测试包迭代开始前，先运行 `pnpm run version:bump-dev` 递增序号，再运行 `pnpm run check` 重建前台和 Console 资源。可用 `pnpm run version:bump-dev --dry-run` 预览。核对 `package.json`、`theme.yaml` 与 `templates/assets/asset-manifest.json` 的版本一致后，使用同一构建重载、打包并校验对应的 `dist/*.zip`，避免 Halo 缓存、Console 资源和安装包串版本。
- 仅在用户明确授权正式发布切版时，才同步改为无后缀正式版号（如 `1.0.0`），重新构建、验证并按授权执行正式发布流程。

## 真实环境验收

- Halo 直接解析的模板或配置变化（`templates/**`、`settings.yaml`、`theme.yaml`、`theme-setting.yaml` 等）运行 `pnpm run verify:reload`。凭据由项目根目录 `.env.local` 的 `FIVEEE_PAT` 提供，可选 `HALO_BASE_URL`，不得回显。
- 重载后首页恢复，必需页面全部返回 200，`data-page-mode`、`data-window-variant` 与已安装插件的 `data-app-id` 符合契约。可选页面 404 按未安装跳过并单列，不计入通过数。
- 交互、PJAX、分页、瀑布流或页面协议变更还需 `SMOKE_BASE_URL=${HALO_BASE_URL:-http://localhost:8090} pnpm run smoke:playwright`。目标场景失败 0，报告实际运行与跳过数。

## Build Verify

- 完整检查须先执行 `pnpm run build-only` 生成当前源码对应的资源，再执行类型检查、契约与离线测试、资源预算和构建 smoke。读取 `templates/assets/**` 的检查不得依赖上一轮构建产物。
- `pnpm run check` 的执行顺序必须遵守上述要求；构建失败时停止后续依赖生成资源的检查。结果按实际执行记录，不从脚本或规则已修改推导通过。

## Release Package

- 正式主题 ZIP 按明确的分发范围打包，保留主题运行、版本声明、许可和发布展示所需文件；本地 DEMO 与测试专用素材、测试数据、调试截图和日志不得进入正式安装包。开发素材可以保留在仓库或本地环境，通过打包规则排除，不以删除素材替代发布包检查。
- `templates/assets/**` 归主题运行资源所有；本地 DEMO 原图、测试 fixture、调试截图和日志不得存入该目录。商城 DEMO 原图归档到 `docs/商城/演示素材/`，测试图片归档到 `scripts/fixtures/images/`，这两类路径不能作为正式主题资源引用。
- 本地 DEMO 商品图片应使用 Halo 附件地址；迁移时核对商品引用与附件可访问性，完成状态以实际迁移和页面验证记录为准。
- `docs/**`、`scripts/**` 属于开发文档与工具范围，必须从正式 ZIP 排除。旧 `templates/assets/images/shop-demo` 目录及其后代继续作为禁止路径，防止重新引入。新增开发素材目录时，同步维护打包 CLI 的 `ignorePatterns` 与 `scripts/verify-release-package.mjs` 的禁止路径检查。
- `pnpm run package` 和 `pnpm run build` 必须在写入第三方声明后自动执行发布包校验；校验失败即打包失败，不得将该 ZIP 用于发布。
- 发布前检查 ZIP 条目、必需运行文件、版本、许可证、字节大小与 SHA-256，并与上一正式 ZIP 比较。异常增大时先定位新增条目和体积来源，说明原因后再发布；不设置未经验证的体积硬阈值。
- 官方 v5 CD 通过 `pnpm build` 调用项目现有的 `build` → `package` → `finalize-theme-package.mjs` 链路；[v0.9.49 CD 日志](https://github.com/sky121666/theme-sky-blog-3/actions/runs/38040449674)已记录 finalizer 和发布包校验执行成功。公开 Release 后仍须下载正式 ZIP，显式执行 `pnpm run verify:release-package "<zip-path>"`，不得用本地候选包或 CD 日志结果代替正式制品复核。
