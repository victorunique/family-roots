# FamilyRoots · 从 GitHub 自动部署到 Cloudflare

[English](cloudflare-setup.md) · [升级与回滚](deployment.md) · [手工验收](ga-checklist.md)

完成一次配置后，每次推送或合并到 `main`，Cloudflare Workers Builds 都会从 GitHub 拉取源码，安装依赖，检查代码，编译网页与 API，应用已审核的 D1 迁移，再部署同一个 Worker。整个流程不需要本机编译、Wrangler 登录或 GitHub Actions。

**只部署一个生产实例。** 一个 `familyroots` Worker 绑定一个 D1 和一个私有 R2 桶，使用一个 HTTPS 域名。构建变量 `FR_ENV` 必须为 `production`。登录页只有一个口令框。Admin 可管理家谱，User 只能读取授权内容。两者都必须登录。

> **已按旧指南配置过的用户** 先核对现有 Worker、域名、D1 名称及 ID、R2 桶和实例 ID 是否确实用于生产。确认后复用它们，保留原密钥和 `FR_INSTANCE_ID`，在 Build variables 中设置 `FR_ENV=production` 并重新构建最新的 `main`。其他值会在迁移前被拒绝。修改该变量不会搬迁或清空数据。已有业务数据时先备份，跳过下面已完成的创建和初始化步骤。

## 1. 准备生产资源

登录 [Cloudflare 控制台](https://dash.cloudflare.com/)，全程选定同一个生产账户。准备一个在该账户生效的域名，选择未被网站、邮件或其他服务占用的子域名。先记录网址，最后再绑定。

| 位置 | 操作 | 需记录的值 |
| --- | --- | --- |
| Storage & databases → D1 SQL database | Create database，创建空库，例如 `familyroots-prod-db` | 数据库名称与 Database ID（UUID） |
| Storage & databases → R2 object storage | Create bucket，例如 `familyroots-prod-media`，用 Standard，禁用公开访问、开发 URL 和自定义域名 | 桶名 |
| Workers & Pages → Create application | 先用 Hello World 创建空白 Worker，名称必须为 `familyroots`，部署占位代码 | Worker 名称 |

如果已有同名服务，先确认归属，避免覆盖。当前脚本固定使用仓库根目录中的 Worker 名称。只连接这一个 Worker。在首次连接前核对 GitHub 的 main 分支写入权限。

在这个 Worker 的 **Settings → Domains & Routes** 禁用 `workers.dev` 与 Preview URLs，暂不添加域名。若 R2 要求开通订阅或绑定付款方式，先核对 [R2 价格及免费额度](https://developers.cloudflare.com/r2/pricing/) 和账户预算，再自行决定是否继续。不要向仓库提交资源配置。

## 2. 创建口令并设置运行时密钥

1. 打开仓库中的 [离线凭证生成器](credentials-offline.html)，在 GitHub 文件页选择 **Download raw file**，保存为 HTML。用可信设备的浏览器打开下载的文件，确认地址以 `file://` 开头。可断网操作，无需安装 Node。
2. 点击“生成一套”。用密码管理器保管全部结果。Admin 和 User 是两个角色的登录口令，只交给相应使用者。两条明文口令均不要填到 Cloudflare、GitHub 或构建日志中。
3. 到 **Workers & Pages → familyroots → Settings → Variables and Secrets**。用 Add 添加下表四项，类型全部选择 **Secret**，逐个复制同名输入框的完整值。不加引号，不复制变量名或等号。保存并部署密钥变更。
4. 单独留好 `FR_INSTANCE_ID`，供下一步填写。确认保存后清空并关闭离线页面。

| Worker Secret | 值 |
| --- | --- |
| `ADMIN_PASSCODE_VERIFIER` | 管理员验证值，以 `v1:` 开头 |
| `VIEWER_PASSCODE_VERIFIER` | User 验证值，内部角色名保留 `viewer`，以 `v1:` 开头 |
| `CSRF_SECRET` | 43 个字符 |
| `RATE_KEY_SECRET` | 另一串独立的 43 个字符 |

Wrangler 在正式部署时检查四个名称。登录时应用还会校验格式。缺少任一项都会影响上线。切勿将它们设置为 Build variables，也不要使用 `VITE_` 前缀。

## 3. 连接 GitHub 并配置构建

在现有的 `familyroots` Worker 上进入 **Settings → Builds（部分界面为 Build）→ Connect**。授权 Cloudflare GitHub App 只访问目标仓库。选择 GitHub → `victorunique/family-roots`。确认构建使用的 Git 提交已经包含本指南和三个云端脚本。

| 设置 | 填写值 |
| --- | --- |
| Production branch | `main` |
| Root directory | 仓库根目录，保留默认值或填 `/` |
| Build command | `pnpm build:cloudflare` |
| Deploy command | `pnpm deploy:cloudflare` |
| Automatic builds | 开启，保留默认全部路径，文档提交也会触发 |
| Branch control → Enable Preview Builds | 关闭，旧面板关闭 Non-production branch builds |
| API token | 选定有 D1 编辑权限的构建令牌，见下文 |

**构建令牌** 由 Workers Builds 使用。Cloudflare [默认令牌的权限清单](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#api-token)没有列出 D1 编辑权限。使用现有受限部署用户令牌，或让 Builds 创建令牌后，到 **My Profile → API Tokens → 对应令牌 → Edit**，在保留 Worker 部署权限的基础上补充 **Account → D1 → Edit**。限定到目标账户，核对 Builds 中选用的是这一枚令牌。不要将令牌写入仓库、构建命令或 Worker 的四个应用密钥中。

在 **Settings → Build → Build variables and secrets** 添加以下八项普通构建变量。复制变量名，按自己的资源填写值。若连接界面允许展开 Advanced settings，建议在首次保存前填好。若保存后已经触发构建，先等它结束，补齐配置后对最新提交重新构建。

| 变量 | 示例或来源 |
| --- | --- |
| `FR_ENV` | 必填，唯一允许值为 `production` |
| `FR_ORIGIN` | 你的完整 HTTPS 来源，例如 `https://roots.你的域名`，使用小写 ASCII 域名，不含结尾斜线、端口、路径或参数。不要照抄示例 |
| `FR_DATABASE_NAME` | 第 1 步的 D1 名称，如 `familyroots-prod-db` |
| `FR_DATABASE_ID` | D1 详情中的 Database ID。不能填 Cloudflare Account ID |
| `FR_BUCKET` | 第 1 步的私有桶名，如 `familyroots-prod-media` |
| `FR_INSTANCE_ID` | 第 2 步的实例 UUID，首次设置后保持不变 |
| `FR_NAMESPACE_ID` | 为登录限流选取未与其他实例共享的正整数，例如 `71001`。1 到 9 位，无前导零 |
| `FR_AUTH_VERSION` | 初始填 `1`。轮换口令时递增 |

数据库和桶名应以小写字母开头，使用 3 至 63 位小写字母、数字或连字符，末尾为字母或数字。保留平台自动安装依赖，仓库的 `.node-version` 和 `packageManager` 已锁定 Node 24.24.0 和 pnpm 10.32.1。如需显式使用冻结锁文件，可设置 `SKIP_DEPENDENCY_INSTALL=1` 并将 Build command 改为 `pnpm install --frozen-lockfile && pnpm build:cloudflare`。保留开发依赖以便编译。

不用设置 `WORKERS_CI*`、`WRANGLER_CI_*` 或 `CLOUDFLARE_ENV`。脚本读取平台注入的分支、构建 ID 和提交 SHA。无需修改根目录 Wrangler 配置或手工添加 DB、MEDIA 绑定。云端构建会运行 `pnpm test:production`，以临时数据验证配置、双角色口令和权限。失败会阻止部署。

## 4. 首次部署及绑定域名

已有站点保留原域名和绑定。迁移 0006 仅新增列。已初始化的测试家谱请按[升级与清理步骤](deployment.md)切换。旧版备份无法在新版还原，需要保留原家谱继续使用时请勿直接升级。

1. 保存连接配置。在 **Deployments → View build history** 打开最新的 `main` 构建。未触发时可重试最新构建，或在 GitHub 上提交一次有效变更。部署前确认所选 SHA 与 GitHub 一致。
2. 查看日志。出现 `FamilyRoots cloud build ready` 代表编译与预检通过。出现 `D1 ready` 后才开始上传。等到部署成功，并在 **Deployments** 确认 Active Deployment。检查绑定 `DB`、`MEDIA` 和 `AUTH_RATE_LIMIT` 指向预期资源。
3. 在 D1 的 Console 中执行以下只读查询。当前版本应依次看到 `0001_core.sql` 至 `0006_person_fields.sql`。下一次构建会跳过已应用的迁移。

```sql
SELECT name, applied_at FROM d1_migrations ORDER BY id;
```

4. 到 **Worker → Settings → Domains & Routes → Add → Custom Domain**，只输入 `FR_ORIGIN` 中的主机名，不带协议。Cloudflare 会创建 DNS 记录并签发证书。确认主机名空闲再保存，等待 HTTPS 生效。不要将域名指向 R2。
5. 访问站点的 `/api/v1/health`，应返回 HTTP 200、`data.status = ok` 和版本号。健康检查只证明 Worker 可访问。在无痕窗口直达 `/tree` 和 `/admin/setup` 应看到登录页。空库首次使用 Admin 口令登录并初始化，用虚构资料核对隐私。退出后用 User 口令登录，确认没有管理入口，无法读取私密内容。退出并刷新应回到登录页。继续完成[手工验收单](ga-checklist.md)。
6. 保留默认的全部路径触发设置，向 `main` 推送一次文档修改。记下 GitHub 提交 SHA，在构建历史中找到相同 SHA 的自动构建，确认部署成功且对应版本已成为 **Active Deployment**。仅修改文档时，健康检查返回的应用版本号可能保持不变。
7. 再次登录，确认原有记录和附件仍可读取。正式使用前保护 `main` 的写入和合并权限，并复核脚本与迁移变更。能写入该分支的人可改变远程构建和运行代码。

## 5. 故障排查

| 现象 | 检查方式 |
| --- | --- |
| 没有触发 | 检查 GitHub App 仓库授权、分支、自动构建和路径过滤器。普通功能分支不会部署 |
| Worker 名称错误 | 指定已有的 `familyroots`，根目录选仓库根；无需重命名仓库 |
| Set FR_ENV=production | 在 Build variables 中设 `FR_ENV` 为小写 `production`，重新构建最新提交 |
| Missing or invalid Workers Builds settings | 核对第 3 步八个变量的作用域、拼写和值，拒绝占位 UUID 和本地来源 |
| D1 无权限或数据库不存在 | 复核账户、Database ID 和部署令牌的 D1 Edit。重试前检查迁移记录 |
| Unreviewed or missing D1 migration | 暂停发布，按[迁移审核流程](deployment.md)核对文件与摘要，勿跳过保护 |
| Missing required secrets | 在 Worker 运行时设置四个 Secret 并保存，再重试最新构建 |
| 站点无法打开 | 默认关闭 workers.dev。核对 Custom Domain 是否已生效、证书以及最新部署 |
| 健康检查成功但登录出现 403 或 503 | 403 先核对访问来源与 `FR_ORIGIN` 完全相同，503 检查四项密钥的格式、限流绑定和迁移记录。修改构建变量后需重新构建 |
| 更新失败 | 在 Deployments 核对当前活动版本。已成功的数据库迁移会保留，切勿清空 D1 或 R2。按[回滚指南](deployment.md)操作 |

平台参考见 [Git 集成](https://developers.cloudflare.com/workers/ci-cd/builds/)、[分支控制](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/)、[构建镜像](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/)、[Worker Secrets](https://developers.cloudflare.com/workers/configuration/secrets/) 和 [自定义域名](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)。
