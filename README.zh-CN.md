# FamilyRoots

[English](README.md) · [交付进度](docs/delivery.md) · [安全说明](SECURITY.md)

每个家庭独立部署的中英双语家谱。源码版本 1.0.0，等待[手工验收](docs/ga-checklist.md)。验收期间请使用虚构资料。

## 从 GitHub 自动部署

先按[Cloudflare 控制台配置指南](docs/cloudflare-setup.zh-CN.md)配置唯一的生产实例（`FR_ENV=production`）并连接 GitHub。使用 `pnpm build:cloudflare` 和 `pnpm deploy:cloudflare` 作为平台命令。每次更新 `main`，Cloudflare 自动编译、迁移和部署。首次配置无需本机安装开发工具。部署后按[验收单](docs/ga-checklist.md)手工核对。

## 添加亲人

管理员在「家谱」中选中一人，点击「添加父母」「添加配偶或伴侣」「添加子女」或「添加兄弟姐妹」。可以新建人物，也可以选择「关联已有成员」，按姓名或昵称搜索。核对关系方向后保存。每次只记录所选两人的关系，连续录入可用「保存并继续添加」。

在「人物」中新增时，可同时选择一位亲人，也可暂不关联。已有两个人物时，在「称谓」中选好双方，点击「去家谱关联这两人」，再选择关系。普通用户只能浏览。

## 人物资料与旧版升级

名和姓氏均必填，可使用任意语言。勾选“姓名未知”可将两项同时留空。中文界面姓在前，纯汉字姓名连写。英文界面名在前，姓在后。搜索可输入任一顺序的姓名或昵称。姓氏默认家庭可见，可单独隐藏。“更多资料”只提供一份个人简介，默认仅管理员可见。亲属称谓继续显示拼音。

**旧测试家谱需要单独处理。** 本版只接受 Schema 2 备份。旧家谱无法直接打开。管理员确认新建空家谱后需重新登录、初始化，再单独确认清理旧副本。详见[升级步骤](docs/deployment.md)。

## 可选的本地开发

使用 Node 24.24.0 和 pnpm 10.32.1。

```sh
pnpm install --frozen-lockfile
pnpm secret:generate --local
pnpm db:migrate:local
pnpm dev
```

首次启动才需生成凭证。重复执行会拒绝覆盖。打开 [本地站点](http://localhost:5173)，在 `.private/local-access.txt` 中查阅本地口令。先用 Admin 完成初始化，再用 User 验证浏览权限。

不要分享本地凭证文件、.dev.vars、.wrangler 或测试记录。数据库仅在本地持久化。根目录 wrangler.jsonc 保留本地占位值。Workers Builds 使用独立生成的部署配置。

## 测试

运行 `pnpm exec playwright install --only-shell chromium firefox webkit` 安装浏览器，执行 `pnpm verify` 完成本地验证。单独执行 `pnpm test:e2e` 之前先执行 `pnpm build`。测试通过独立临时数据库运行。

[需求追踪](tests/traceability.json) · [技术决策](docs/adr/001-foundations.md) · [第三方许可](docs/third-party.md)

## 使用与维护

React 前端与 Hono Worker 共用同一来源。D1 保存带版本的业务数据，R2 保存私有文件；浏览器只在已授权的关系图上计算称谓。管理员可在管理中心更新家庭资料和标志、查阅历史、恢复回收站记录、导出备份。性别默认对家人可见，可逐人隐藏。完整生日、去世日期、地点、简介和媒体默认仅管理员可见。

同一个生产站点要求 Admin 和 User 使用各自的口令登录。User 为只读家人，沿用 `VIEWER_PASSCODE_VERIFIER`。未登录时无法查看家谱、故事或媒体。

参阅[部署升级](docs/deployment.md)、[备份迁移](docs/backup.md)和[验收记录](docs/delivery.md)。可用 `pnpm test:cloudflare` 在本地演练构建和迁移，不修改云端资源。真实环境验证和发布批准仍待完成。
