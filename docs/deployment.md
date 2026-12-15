# 部署与升级 / Deployment and upgrades

## 生产部署 · Cloudflare Workers Builds

**[中文逐步指南](cloudflare-setup.zh-CN.md) · [English dashboard walkthrough](cloudflare-setup.md)**

本项目由 Cloudflare 直接监听 GitHub 的 `main` 分支。首次安装、升级和手工验收都可以通过控制台完成。唯一目标是 `familyroots`，要求 `FR_ENV=production`。所有成员必须用 Admin 或 User 口令登录。

| 阶段 | 执行内容 |
| --- | --- |
| `pnpm build:cloudflare` | 检查分支、部署参数和迁移摘要。运行配置检查、Lint、严格类型检查、`pnpm test:production` 以及 Vite 构建。生成 `dist/familyroots/target.json`，执行 Wrangler dry run，记录构建 ID、提交及产物摘要 |
| `pnpm deploy:cloudflare` | 重新检查配置、迁移和产物。用同一配置先运行 D1 migrations apply，再运行 Wrangler deploy。前一步失败即停止 |
| `pnpm test:cloudflare` | 可选的本地演练。以虚构资源编译，模拟远程命令与错误，用临时本地 D1 重复执行迁移，最后清理临时数据库 |

### 测试家谱升级到 Schema 2 / Upgrading a test tree

1. 升级前确认旧版仅存放可舍弃的测试数据。如需留档，请在旧版导出完整备份并妥善保管。Schema 1 备份只能在匹配的旧版隔离环境中恢复。
2. 保留域名、绑定及凭证。0006 只新增列。已初始化的旧家谱暂时禁止业务访问。管理员登录后选择“新建空家谱”，确认并重新输入口令。系统将旧家谱转为非活动副本，创建空家谱并使全部会话失效。取消或切换失败时旧家谱仍为活动副本。
3. 重新登录并初始化。进入“管理 → 备份与迁移”，按版本及时间核对旧副本，确认永久删除并再次输入口令。逐一核对其他旧暂存或非活动副本。清理包括该副本的 D1 人物、历史、回收站和 R2 文件。失败可重新选择同一副本重试。已下载的文件须单独保管或清理。切换后不要直接回滚到旧 Worker。

Before updating, confirm that the old tree contains disposable test data only. Archive it in the old release if needed. A Schema 1 ZIP requires a matching isolated old release. Keep the existing hostname, bindings and credentials. Migration 0006 only adds columns. Normal access to an initialised old tree is blocked. Sign in as Admin, choose **Start an empty tree**, confirm and re-enter the passcode. This retires the old tree and signs everyone out. Cancelling leaves the active tree unchanged.

Sign in again and initialise the new tree. Under **Administration → Backups & migration**, check the old copy’s schema and date, confirm permanent deletion and re-enter the passcode. Review other inactive or staged copies separately. Deletion covers the copy’s D1 records, history, trash and R2 files. Retry the same copy after an interruption. Manage downloaded files separately. Do not roll back to an old Worker after switching.

### 迁移审核与回滚

- 自动路径只接受 [审核清单](../scripts/approved-migrations.json)中的 SQL 文件和对应的 SHA-256。当前 0001–0006 用于空库初始化及升级。后续只追加文件。审查者在本地临时存储验证新迁移与新旧代码均兼容、确认有可恢复备份后，将新文件名及文件字节的 SHA-256 一起合入受保护的 main。可用 `shasum -a 256 migrations/0006_person_fields.sql` 计算单个文件的摘要。构建不会自动批准新 SQL。
- 清单检查文件完整性，SQL 语义由合并者审核。删除、重建、数据清理或不兼容变更须暂停自动上线，单独复核与批准，准备恢复演练及维护窗口。不要把此类 SQL 加入自动执行清单。已有数据库必须先核对 `d1_migrations` 与实际表结构。
- 每个迁移独立执行。后续迁移或 Worker 上传失败时，之前成功的迁移仍然存在。先核对活动版本和迁移记录，再修复并重试。仅在兼容时从 Deployments 选择旧版本回滚，并在 GitHub 撤回有问题的代码提交，保留已经应用的迁移及摘要。数据库和 R2 不会随 Worker 回滚。若不兼容，先在本地临时存储验证完整备份，再由部署者安排维护窗口并审批恢复。
- 云端轮换时一次更新四个 Worker Secret，保留原 `FR_INSTANCE_ID`，递增构建变量 `FR_AUTH_VERSION` 并重新构建，检查旧会话失效。不要复用本地凭证。

### Migration review and recovery

Workers Builds checks the branch, generated configuration, reviewed SQL digests and build output. It applies D1 migrations before deploying the Worker. Only append backward-compatible migrations after testing both code versions with a recoverable backup. A reviewer must add the new SQL filename and SHA-256 digest to [the manifest](../scripts/approved-migrations.json) via a protected branch. The check verifies bytes. Review SQL semantics separately. Keep destructive changes out of the automatic path and require a maintenance plan and explicit approval.

Previously successful migrations persist after a later migration or deployment fails. Check the active version and D1 history before retrying. Roll back only to a compatible Worker, revert the faulty code in GitHub and retain applied SQL and digests. Worker rollback leaves D1 and R2 untouched. For incompatible schemas, rehearse recovery on isolated local storage first. Rotate all four runtime secrets together, keep `FR_INSTANCE_ID`, increment `FR_AUTH_VERSION` and rebuild. Run `pnpm test:cloudflare` for an optional local rehearsal with a temporary D1 and a simulated remote deploy.

### 容量与数据安全 / Capacity and data safety

升级前导出完整 ZIP，保留上一版配置和迁移号。检查应用存储页、D1 用量和 R2 请求费用，应用内 8 GB 预留限制不能替代平台预算。压力、故障注入和覆盖恢复测试只用本地临时数据。不要为验收清空生产数据库或桶。

Before upgrades, take a complete ZIP backup and retain the prior configuration and migration history. Check platform usage and billing independently of the in-app 8 GB reservation limit. Use temporary local data for load, failure and full restore tests. Never clear live storage to run acceptance checks.
