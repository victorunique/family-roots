# 部署与升级 / Deployment and upgrades

## 默认流程 · Cloudflare Workers Builds

**[中文逐步指南](cloudflare-setup.zh-CN.md) · [English dashboard walkthrough](cloudflare-setup.md)**

本项目默认由 Cloudflare 直接监听 GitHub 的 `main` 分支。首次安装、升级和手工验收都可以通过控制台完成。下方 CLI 仅用于开发者单独演练。

| 阶段 | 执行内容 |
| --- | --- |
| `pnpm build:cloudflare` | 检查分支、部署参数和迁移摘要。运行配置检查、Lint、严格类型检查及 Vite 构建。生成 `dist/familyroots/target.json`，执行 Wrangler dry run，记录构建 ID、提交及产物摘要 |
| `pnpm deploy:cloudflare` | 重新检查配置、迁移和产物。用同一配置先运行 D1 migrations apply，再运行 Wrangler deploy。前一步失败即停止 |
| `pnpm test:cloudflare` | 可选的本地演练。以虚构资源编译，模拟远程命令与错误，用临时本地 D1 重复执行迁移，最后清理临时数据库 |

### 迁移审核与回滚

- 自动路径只接受 [审核清单](../scripts/approved-migrations.json)中的 SQL 文件和对应的 SHA-256。当前 0001–0005 用于空库初始化。后续只追加文件。审查者在隔离环境验证新迁移与新旧代码均兼容、确认有可恢复备份后，将新文件名及文件字节的 SHA-256 一起合入受保护的 main。可用 `shasum -a 256 migrations/0006_name.sql` 计算单个文件的摘要。构建不会自动批准新 SQL。
- 清单检查文件完整性，SQL 语义由合并者审核。删除、重建、数据清理或不兼容变更须暂停自动上线，单独复核与批准，准备恢复演练及维护窗口。不要把此类 SQL 加入自动执行清单。已有数据库必须先核对 `d1_migrations` 与实际表结构。
- 每个迁移独立执行。后续迁移或 Worker 上传失败时，之前成功的迁移仍然存在。先核对活动版本和迁移记录，再修复并重试。仅在兼容时从 Deployments 选择旧版本回滚，并在 GitHub 撤回有问题的代码提交，保留已经应用的迁移及摘要。数据库和 R2 不会随 Worker 回滚。若不兼容，先在独立资源恢复已验证的完整备份，再由部署者决定切换。
- 云端轮换时一次更新四个 Worker Secret，保留原 `FR_INSTANCE_ID`，递增构建变量 `FR_AUTH_VERSION` 并重新构建，检查旧会话失效。不要复用本地凭证。

### Migration review and recovery

Workers Builds checks the branch, generated configuration, reviewed SQL digests and build output. It applies D1 migrations before deploying the Worker. Only append backward-compatible migrations after testing both code versions with a recoverable backup. A reviewer must add the new SQL filename and SHA-256 digest to [the manifest](../scripts/approved-migrations.json) via a protected branch. The check verifies bytes. Review SQL semantics separately. Keep destructive changes out of the automatic path and require a maintenance plan and explicit approval.

Previously successful migrations persist after a later migration or deployment fails. Check the active version and D1 history before retrying. Roll back only to a compatible Worker, revert the faulty code in GitHub and retain applied SQL and digests. Worker rollback leaves D1 and R2 untouched. For incompatible schemas, rehearse recovery on independent resources first. Rotate all four runtime secrets together, keep `FR_INSTANCE_ID`, increment `FR_AUTH_VERSION` and rebuild. Run `pnpm test:cloudflare` for an optional local rehearsal with a temporary D1 and a simulated remote deploy.

## 备选流程 · 独立 CLI 演练

下方 CLI 流程使用独立 Worker 名称和私有文件。使用 Workers Builds 的实例跳过本节。仅对获授权的独立资源运行远程命令。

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

## Optional CLI rehearsal in English

Skip this section when using Workers Builds. Use a separate Worker name for CLI rehearsals. Use Node 24, the locked pnpm version and `pnpm verify`. The two output directories for the private app are dist/client and dist/familyroots. The separate demo uses dist/demo and wrangler.demo.jsonc with no backend bindings. Keep all environments, credentials and origins separate. Use a dedicated test database, a non-public bucket, a rate limit namespace and an approved HTTPS origin. Confirm Free capacity and use only fictional records. Replace every placeholder in a private copy of target.example.json at .private/target.json. Use an origin without a trailing slash. The first command block only prepares a target and runs a dry run. Recreate it after each build.

The second block changes remote resources and requires explicit authorisation. Check the selected account first. Apply migrations after backing up. Deploy with no public route, generate credentials in a private terminal with `pnpm secret:generate`, install the four named secrets interactively, and enable the approved origin independently. Keep both plaintext passcodes outside Cloudflare. Verify health, role access, file protection, restore, CPU and usage before rollout.

For upgrades, keep the previous code, configuration and a tested full backup. Roll back code only against compatible schemas. Otherwise restore to a fresh instance with a compatible build and verify it before any traffic switch. Rotate the four secrets together, increment authVersion, redeploy and check that old sessions fail. Use provider billing and usage reports alongside the app's local 8 GB reservation ceiling. This guide still requires a real Free rehearsal.
