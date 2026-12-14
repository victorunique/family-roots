# 部署与升级 / Deployment and upgrades

## 隔离测试

当前仅本地验收。独立测试实例准备好之前请使用 `pnpm dev`。云端操作需要部署者另行授权。以下步骤不会在构建、测试或安装依赖时自动执行。

1. 运行 `pnpm verify`。生产应用与 Demo 分别生成到 dist/client、dist/familyroots 和 dist/demo。默认 wrangler.jsonc 的数据库 ID 仅供本地使用。
2. 由实例所有者在独立测试环境准备 D1、私有 R2、限流命名空间和已获授权的 HTTPS 来源。关闭 R2 公开访问、开发子域名和预览，不与生产环境复用资源。核对平台免费预算，超限停止。先使用虚构家庭。
3. 将 [配置示例](target.example.json) 复制到不入库的 `.private/target.json`。替换全部示例值。origin 仅写协议加主机，末尾不加斜线。instanceId 用独立 UUID。通过以下本地命令生成并预检。每次重建后重新生成目标配置。
4. 部署者授权后才可在目标账户进行远程操作。核对账户、资源 ID、Worker 名称及迁移目录；先运行备份。新部署先保持无公开入口，完成迁移和不带流量的初次部署，在 Worker Secrets 配置凭证后才可启用经批准的来源。此项目不创建 DNS 或路由。使用 `pnpm secret:generate` 在受信任的交互式终端生成两条不同的口令及四个绑定。只向 Worker Secrets 写入下面四个绑定。明文口令由家人自行保管。
5. 确认健康检查、登录与注销、角色访问、隐私过滤、PDF 下载授权、备份还原、Demo 隔离。保留真实 CPU、D1 用量和 R2 请求测量。只在全部发布条件满足后批准正式部署。

```sh
pnpm build
node scripts/prepare-deploy.mjs .private/target.json
pnpm exec wrangler deploy --dry-run --config dist/familyroots/target.json
```

下列命令会修改远程环境，供获授权的实例管理员使用。每条 secret put 交互输入对应值，不在终端命令中保存密钥。

```sh
pnpm exec wrangler d1 migrations apply DB --remote --config dist/familyroots/target.json
pnpm exec wrangler deploy --config dist/familyroots/target.json
pnpm exec wrangler secret put ADMIN_PASSCODE_VERIFIER --config dist/familyroots/target.json
pnpm exec wrangler secret put VIEWER_PASSCODE_VERIFIER --config dist/familyroots/target.json
pnpm exec wrangler secret put CSRF_SECRET --config dist/familyroots/target.json
pnpm exec wrangler secret put RATE_KEY_SECRET --config dist/familyroots/target.json
```

## 升级、回滚与恢复

升级前导出完整 ZIP 并在空实例演练，保留上一版代码、配置和迁移号。检查待应用的增量迁移。只有数据库向后兼容时才回退 Worker。若表结构不兼容，在新实例使用兼容版本恢复已验证的备份，再由部署者决定切换。禁止直接删除活跃数据库或回滚单独的媒体桶。轮换时更新同一批生成的验证器和密钥，递增 authVersion 后重新部署，验证旧会话失效。使用家庭 UI 的存储页查看业务对象容量，同时通过平台监控核对请求和账单。应用内部 8 GB 预留限制不能代替平台预算管理。

## English operator notes

Use Node 24, the locked pnpm version and `pnpm verify`. The two output directories for the private app are dist/client and dist/familyroots. The separate demo uses dist/demo and wrangler.demo.jsonc with no backend bindings. Keep all environments, credentials and origins separate. Use a dedicated test database, a non-public bucket, a rate limit namespace and an approved HTTPS origin. Confirm Free capacity and use only fictional records. Replace every placeholder in a private copy of target.example.json at .private/target.json. Use an origin without a trailing slash. The first command block only prepares a target and runs a dry run. Recreate it after each build.

The second block changes remote resources and requires explicit authorisation. Check the selected account first. Apply migrations after backing up. Deploy with no public route, generate credentials in a private terminal with `pnpm secret:generate`, install the four named secrets interactively, and enable the approved origin independently. Keep both plaintext passcodes outside Cloudflare. Verify health, role access, file protection, restore, CPU and usage before rollout.

For upgrades, keep the previous code, configuration and a tested full backup. Roll back code only against compatible schemas. Otherwise restore to a fresh instance with a compatible build and verify it before any traffic switch. Rotate the four secrets together, increment authVersion, redeploy and check that old sessions fail. Use provider billing and usage reports alongside the app's local 8 GB reservation ceiling. This guide still requires a real Free rehearsal.
