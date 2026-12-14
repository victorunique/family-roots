# FamilyRoots — 技术设计说明书（TDD）

> 公开版本已将私人站点地址替换为示例域名。部署时使用自己的 HTTPS 来源。

> Technical Design Document · v1.0.0 GA 研发实施基线

| 属性 | 内容 |
| --- | --- |
| 产品 / 目标版本 | FamilyRoots / v1.0.0 GA |
| 文档版本 | 1.0 |
| 日期 | 2026-12-14 |
| 状态 | 技术设计基线，待实现及技术验证；非已部署系统或测试报告 |
| 需求来源 | `docs/PRD.md`（FamilyRoots PRD v1.0，域名已修订） |
| 建议保存路径 | `docs/TDD.md` |
| 产品语言 | zh-CN / en-GB |
| 私人站点 | `https://familyroots.example.invalid`（已确认目标；DNS/绑定未验证） |
| 许可 | MIT Licence |
| 架构 | Cloudflare Workers + Static Assets + D1 + R2；每个实例一个家谱 |

## 0. 阅读指南与变更控制

本文回答如何实现 PRD，供开发者、AI Coding Agent、代码审查者和测试人员使用。PRD 决定产品范围，TDD 决定实现契约；如有冲突，以已确认 PRD 为准并通过 ADR（Architecture Decision Record）修订 TDD。所有 P0/P1 需求均为 v1.0 GA 发布门槛，Phase 仅为内部实施顺序，不代表可缩减的 MVP。本文中的 SQL、TypeScript 接口和配置为拟定实施规格或示例，不是已生成的应用源码。除明确写明已验证的事项外，平台兼容性与性能均需实测。

规范用语：MUST（必须）为正确性、安全和验收约束；SHOULD（应）为默认技术方案，偏离需记录原因；MAY（可）为不改变范围的实现自由。本文补充的工程阈值、依赖选择、错误码、数据格式版本均为拟定技术决策，见 §24；不以静默降级替代承诺功能。

### 目录

- [1. 范围及技术决策](#1-范围及技术决策)
- [2. 系统架构与信任边界](#2-系统架构与信任边界)
- [3. 工程结构与依赖](#3-工程结构与依赖)
- [4. 数据模型与 SQL 设计](#4-数据模型与-sql-设计)
- [5. 事务、并发及数据一致性](#5-事务并发及数据一致性)
- [6. 认证、授权与隐私](#6-认证授权与隐私)
- [7. API 契约](#7-api-契约)
- [8. 人物、亲属关系、日期及搜索](#8-人物亲属关系日期及搜索)
- [9. 双语亲属称谓引擎](#9-双语亲属称谓引擎)
- [10. 前端架构及家谱可视化](#10-前端架构及家谱可视化)
- [11. 国际化、主题及可访问性](#11-国际化主题及可访问性)
- [12. 家庭媒体与对象存储](#12-家庭媒体与对象存储)
- [13. 事件、时间轴及家庭故事](#13-事件时间轴及家庭故事)
- [14. 审计、回收站及永久删除](#14-审计回收站及永久删除)
- [15. 数据交换及完整备份](#15-数据交换及完整备份)
- [16. 批量导入及恢复状态机](#16-批量导入及恢复状态机)
- [17. Demo、配置及初始化](#17-demo配置及初始化)
- [18. 免费额度、性能及可靠性](#18-免费额度性能及可靠性)
- [19. 安全威胁建模](#19-安全威胁建模)
- [20. 测试设计及需求追踪](#20-测试设计及需求追踪)
- [21. 部署、迁移及维护](#21-部署迁移及维护)
- [22. Phase 实施计划](#22-phase-实施计划)
- [23. GA 发布门槛及交付](#23-ga-发布门槛及交付)
- [24. ADR、待验证事项及技术风险](#24-adr待验证事项及技术风险)
- [25. 参考文档](#25-参考文档)

## 1. 范围及技术决策

### 1.1 设计目标

- 轻量、可配置、自主部署；业务源码不含作者私人域名、家庭档案或云资源 ID。
- 数据只存放于家庭自己的 Cloudflare 实例和用户明确下载的备份；同源应用、两种共享 Passcode、无个人账号、无第三方分析及运行时 AI。
- 家谱是有类型的属性图而非严格树；保留生物、收养、继亲、伴侣及历史关系语义，任意两人双向称谓由可见图确定性计算。
- 中英双语、儿童教育风、Light/Dark/System、键盘与触屏、真实 Safari 等兼容；不做儿童小游戏。
- 一千人性能验收、不设置固定人数及代数上限；计算及请求设资源预算，超限可说明、重试或分批。
- 真实数据与 Demo 完全隔离；支持 JSON/CSV 无损完整备份（含媒体）和 GEDCOM 核心交换；无自动备份、GitHub Actions/Workflows。

### 1.2 技术选择及取舍

| 层 | 选择 | 理由 / 替代 |
| --- | --- | --- |
| 语言 | TypeScript strict | 前后端共享 schema 与确定性领域函数；不在 Worker 引入 Node HTTP 服务器 |
| UI | React、Vite、Tailwind CSS | 已确认；React Router、Radix/shadcn 风格组件、Lucide 为推荐候选 |
| 服务端 | Hono + Workers Fetch API | 同源、轻量路由与中间件，无常驻服务器 |
| 数据访问 | D1 原生 prepared statements + repository | 优先可控 SQL、原子 batch、可测索引；不为 ORM 引入不透明多次调用 |
| 校验 | Zod 或等价 TS schema（默认 Zod） | 输入、领域 DTO、备份规范共享；真实 Free CPU 验证 |
| 图谱 | React Flow（@xyflow/react）+ ELK.js（拟定） | 可交互节点与分层布局；必要时改为自有 SVG/D3，保持独立 layout adapter |
| 本地规则 | 自有 graph engine + relationship.js adapter | 规则可测、离线计算；拒绝外部 API/LLM；词库经许可及文化审查 |
| 前端数据 | TanStack Query（拟定）+ React 局部状态 | 管理内存缓存、请求失效；无持久化插件 |
| 国际化 | i18next + react-i18next | zh-CN/en-GB 资源、插值、复数、语言切换 |
| 媒体 | R2 Standard 私有 bucket | D1 元数据 + R2 文件；流式授权、配额和补偿 |
| 测试 | Vitest、RTL、Cloudflare Workers 测试集成、Playwright、axe-core | 共享逻辑、真实 runtime、三浏览器引擎、手工真机 |
| 包管理 | pnpm Workspace + lockfile | 单仓库；无 GitHub Workflow；支持 Cloudflare Builds |

不得引入 Kubernetes、VPS、独立 Node 服务、外部数据库、Firebase/Supabase、付费 TTS 或 SaaS 认证。KV/DO/Queues/Cron 并非基线依赖；若必要，须经 ADR 和成本评审，不能作为未经批准的额外收费依赖。

## 2. 系统架构与信任边界

### 2.1 容器图

```mermaid
flowchart LR
  GH[Public GitHub repository] --> BUILD[Cloudflare Workers Builds]
  BUILD --> PROD[Production Worker + Static Assets]
  BUILD --> DEMO[Independent Demo Worker]
  FAMILY[Family browser] -->|HTTPS same origin| PROD
  VISITOR[Public visitor] --> DEMO
  subgraph PRODENV[Production trust boundary]
    PROD --> API[Hono API and access policy]
    API --> DB[(D1 primary)]
    API --> R2[(Private R2 Standard)]
    SECRET[Secrets] --> API
    API --> RATE[Rate limiting binding]
  end
  DEMO --> FIX[Bundled fictional fixtures]
  FAMILY --> LOCAL[In-memory graph, kinship and layout Web Workers]
  VISITOR --> DEMOMEM[Local demo copy only]
```

信任边界：浏览器，包括管理员浏览器，一律不可信；客户端校验、隐藏按钮和 Demo 模式标志均不是授权机制。生产 Worker 是唯一业务数据入口；D1/R2 仅通过 server bindings 访问。开源者、部署者、Admin、Viewer 权限不同；Cloudflare 账户管理员可以直接读取资源，产品不承诺抵御平台所有者。部署者的生产资源与公开 repo、构建预览、测试环境分开。

### 2.2 请求分层与路由

- 公共静态 HTML/JS/CSS/插画无真实数据。前端路由允许 SPA shell fallback，但 `/api`、`/api/*` MUST 先进入 Worker；未知 API 返回 JSON 404，浏览器直接打开媒体 URL 也不可得到 SPA 200 假响应。Worker 不为 API 回落到 assets。
- 静态文件缓存按文件哈希；入口 HTML 不含家庭名称且建议 no-cache。所有认证、业务、媒体和导出响应 `Cache-Control: private, no-store`；禁止 CDN cache everything 规则覆盖。
- API 调用经 HTTPS 同源；不设置 `Access-Control-Allow-Origin: *`；拒绝跨源写入。Cookie host-only，生产和 Demo 不共享 Cookie 或资源。
- Worker 先匹配路由、限制体积、校验配置、认证、授权、schema validation，再进入 service/repository。所有数据出口（JSON、媒体流、错误、导出）执行统一投影；静态 shell 不作授权。
- D1 直接使用 primary binding，不开启 read replication，不使用 first-unconstrained。D1 `batch()` 原子执行；不手工发送 BEGIN/COMMIT。参见 [T1][T2][T3]。

```mermaid
sequenceDiagram
  participant UI as Browser SPA
  participant API as Worker API
  participant DB as D1 primary
  UI->>API: GET /api/v1/auth/session
  API->>DB: Check token hash, epochs, expiry
  DB-->>API: role and current dataset
  API-->>UI: role + CSRF token / 401
  UI->>API: GET /api/v1/graph?limit=100
  API->>DB: Authorised projection + revision
  DB-->>API: Bounded visible rows
  API-->>UI: no-store DTO + revision + cursor
  UI->>UI: Build graph and compute kinship locally
```

### 2.3 环境矩阵

| 环境 | 资源 | 数据 | 部署 |
| --- | --- | --- | --- |
| local | Vite/workerd local D1/R2 | 虚构 seed | pnpm dev；禁止 remote bindings |
| test | 独立临时本地 DB/bucket 或独立 Cloudflare test | 虚构；每 suite 隔离 | 本地测试命令及显式部署 |
| production | 部署者独占 D1、R2、Secrets | 真实私人资料 | Workers Builds / CLI |
| demo | 独立 Worker + assets；无 DB/R2/生产 secrets | 固定虚构 fixtures，浏览器内存 | 独立 build target |

生产关闭 `workers.dev` 和 preview URLs，或同等认证且资源明确隔离；默认禁止预览绑定生产。私人站点 `familyroots.example.invalid` 只作为部署配置示例；其他家庭自定义域名。Demo 的域名由部署者选择，未指定，不自动假设任何域名已存在。

## 3. 工程结构与依赖

### 3.1 Monorepo 目录

```text
familyroots/
├── apps/
│   ├── web/
│   │   ├── index.html
│   │   └── src/
│   │       ├── app/                  # Router, providers, AppShell
│   │       ├── features/             # auth, people, tree, kinship, media,
│   │       │                         # events, stories, admin, exchange
│   │       ├── components/           # Accessible UI primitives
│   │       ├── adapters/             # HTTP / demo data port
│   │       ├── workers/              # layout, kinship, exchange parsing
│   │       └── styles/               # Design tokens and print styles
│   └── worker/
│       └── src/
│           ├── index.ts              # Hono entry and route registration
│           ├── env.ts                # Bindings and runtime config
│           ├── middleware/           # requestId, limits, auth, csrf, errors
│           ├── routes/               # HTTP endpoints only
│           ├── services/             # Use cases and domain orchestration
│           ├── repositories/         # Prepared D1 SQL, transaction guard
│           ├── policies/             # Authorisation and DTO projection
│           └── storage/              # R2 adapter and job reconciliation
├── packages/
│   ├── domain/                       # types, schema, dates, graph invariants
│   ├── kinship/                      # graph, paths, zh/en rules, pinyin
│   ├── exchange/                     # GEDCOM, JSON, CSV, archive contract
│   └── i18n/                         # zh-CN, en-GB dictionaries
├── migrations/                       # ordered SQL, root config points here
├── fixtures/                         # demo, golden, performance, exchange
├── tests/{integration,e2e,security,performance}/
├── scripts/                          # config, passcode, verify, seed
├── docs/{PRD.md,TDD.md,adr/}
├── vite.config.ts                    # root points to apps/web + worker
├── wrangler.example.jsonc
├── wrangler.demo.jsonc               # no production bindings
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── package.json
├── tsconfig.base.json
├── .dev.vars.example
├── .gitignore
├── README.md
├── README.zh-CN.md
├── SECURITY.md
├── CONTRIBUTING.md
├── CHANGELOG.md
└── LICENSE
```

### 3.2 依赖方向

```mermaid
flowchart TD
  WEB[apps/web] --> DOMAIN[packages/domain]
  WEB --> KIN[packages/kinship]
  WEB --> EX[packages/exchange]
  WEB --> I18N[packages/i18n]
  API[apps/worker] --> DOMAIN
  API --> EX
  KIN --> DOMAIN
  EX --> DOMAIN
```

共享模块不得 import `apps/*`、DOM、D1 binding 或 Node fs。`domain` 不依赖 React、Hono。`kinship` 纯函数接受图快照和策略，不读 DB、不使用当前时间或随机数作为隐式输入。`exchange` 解析器与编码器不执行存储副作用。Browser worker 与 Cloudflare Worker 是不同 runtime；分别使用 DOM/WebWorker/Cloudflare 类型配置，避免全局类型冲突。生成的 binding types 通过 `wrangler types` 或当期支持工具维护，不能把生产 secrets 值生成进类型。

### 3.3 工具链与命令契约

Node 选择 Phase 1 时仍受支持且同时满足 Vite、Wrangler、Playwright 的 LTS；pnpm、React 等版本锁定在 package.json/lockfile，禁止凭本文虚构版本号。`strict`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`、`noImplicitOverride` 开启；`unknown` 经 schema narrowing；禁用无解释的 `@ts-ignore`。TypeScript project references 或 workspace package exports 确保可独立检查。Worker 运行时避免 Node-only 依赖，若需 nodejs_compat 须验证 bundle 和安全。生产构建不包含 test fixtures（独立 Demo target 除外）或 source maps 中的私密数据。

| 命令 | 合约 |
| --- | --- |
| `pnpm dev` | 本地 SPA+Hono/workerd 同源运行 |
| `pnpm build` / `pnpm build:demo` | 独立产物；不读取真实数据 |
| `pnpm lint` / `pnpm format:check` / `pnpm typecheck` | 全 workspace 非交互检查 |
| `pnpm test:unit` / `pnpm test:component` | Vitest、RTL |
| `pnpm test:integration` / `pnpm test:e2e` | Workers runtime、Playwright |
| `pnpm test:coverage` / `pnpm test:security` | 覆盖率门槛及安全负例 |
| `pnpm test:performance` | 可复现 1,000 人性能矩阵 |
| `pnpm verify` | lint、format、types、build、unit/component/integration/E2E/security；真实云/真机另有记录 |
| `pnpm db:migrate:local` | 显式本地迁移 |
| `pnpm config:check` / `pnpm secret:generate` | 配置检查、交互式凭证生成，不输出至 CI 日志 |
| `pnpm deploy -- --env <target>` | wrapper 验证环境，生产须显式选择；不隐式迁移 |

命令均为实施契约，不表示已有 package.json 或可立即执行的代码。

## 4. 数据模型与 SQL 设计

### 4.1 全局策略

D1 为业务真值；使用 generation（数据集版本）支持恢复/合并的原子发布。正常编辑修改 active generation 的行，不为每次编辑克隆全库；`instance_state.data_revision` 单调递增（所有业务可见变化，包括隐私、媒体及审计内容），用作乐观全局 guard 与一致性读取。`graph_revision` 仅在 graph DTO、搜索相关字段、隐私、图节点派生值、称谓覆盖或 generation 切换时增加；UI 缓存以 generation + revision + role + auth epoch + policy version 为键。时间相关显示加入实例时区日历日，不把年龄存入 DB。恢复不得回滚全局 revision；旧 generation 不可由普通 API 指定。

ID 使用 `crypto.randomUUID()` 生成的 UUID v4（小写规范字符串）；导入使用规范 UUID 并按显式 mapping；GEDCOM XREF 从不直接当业务 ID。UTC epoch 毫秒用于系统时间、ISO 局部日历日期用于生平。所有业务行采用 `(generation,id)` 主键，复合外键阻止跨 generation 引用；可软删除行仍保留 FK。普通关联表按复合主键；附件存物理对象索引和逻辑媒体分离。Schema migration 版本与备份格式版本独立。

### 4.2 实体关系

```mermaid
erDiagram
  GENERATIONS ||--o{ PEOPLE : contains
  GENERATIONS ||--|| FAMILY_SETTINGS : configures
  PEOPLE ||--o{ PARENT_EDGES : parent_or_child
  PEOPLE ||--o{ PARTNER_EDGES : partner
  PEOPLE ||--o{ SIBLING_ASSERTIONS : sibling
  PEOPLE ||--o{ PERSON_NAMES : aliases
  PEOPLE ||--o{ EVENT_PEOPLE : participant
  EVENTS ||--o{ EVENT_PEOPLE : links
  PEOPLE ||--o{ STORY_PEOPLE : mentioned
  STORIES ||--o{ STORY_PEOPLE : links
  PHYSICAL_OBJECTS ||--o{ MEDIA : stores
  MEDIA ||--o{ MEDIA_LINKS : attachments
  PEOPLE ||--o{ KINSHIP_OVERRIDES : directed_pair
  GENERATIONS ||--o{ AUDIT_LOG : history
  GENERATIONS ||--o{ IMPORT_JOBS : stages
```

### 4.3 字段约定

除特别注明，业务主表均含 `version INTEGER NOT NULL DEFAULT 1`、`created_at INTEGER NOT NULL`、`updated_at INTEGER NOT NULL`、`deleted_at INTEGER NULL`。字段语义如下。列表为实施 schema 合约；下面 SQL 展示核心完整性关键表，剩余表按本节列级定义生成 migration，并统一测试，不把示例当作已执行的全量 migration。

| 表 | 关键列（除通用列外） | 约束 / 索引 |
| --- | --- | --- |
| `generations` | id TEXT, state TEXT `staging/active/retired/abandoned`, created_at, retired_at | UUID；最多一个 active；状态只由受控 service 修改 |
| `instance_state` | singleton INTEGER=1, active_generation TEXT, data_revision INTEGER, graph_revision INTEGER, auth_epoch INTEGER, maintenance_job TEXT NULL | 非备份数据；FK generation；单调版本；维护状态由 job 控制 |
| `family_settings` | generation PK, family_name_zh/en TEXT, description_zh/en TEXT, timezone TEXT, logo_media_id TEXT?, default_focus_id TEXT?, quota_config_json TEXT, visibility_defaults_json TEXT, initialized INTEGER, version, timestamps | IANA zone；logo/中心必须同 generation；配置不含秘密 |
| `people` | generation,id, name_zh/en,surname,pinyin,gender,gender_label,birth_date_json,birth_place,life_status,death_date_json,country,city,ancestral_place,bio_zh/en,version,timestamps | gender male/female/other/unknown；life living/deceased/unknown；默认允许未知姓名；头像在 media_links 表 |
| `person_names` | generation,id, person_id, kind=`nickname`, value, locale?, visibility,version,timestamps | 多昵称；索引(generation,person_id,deleted_at) |
| `parent_edges` | generation,id,parent_id,child_id,kind,status,certainty,start_date_json,end_date_json,visibility,version,timestamps | 有向；self/cycle/active duplicate 禁止；双向遍历索引 |
| `partner_edges` | generation,id,a_id,b_id,kind,status,certainty,start_date_json,end_date_json,visibility,version,timestamps | a_id<b_id；kind marriage/partnership/unknown；status current/separated/divorced/widowed/ended/unknown；不限制多段历史 |
| `sibling_assertions` | generation,id,a_id,b_id,kind,relative_order,certainty,visibility,version,timestamps | a_id<b_id；kind full/half/unknown；relative_order a_older/b_older/same/unknown；与已知图冲突时提示人工修正 |
| `relative_order` | generation,id,a_id,b_id,order_value,certainty,visibility,version,timestamps | 适用于兄弟及同辈堂表亲；仅直接比较，不用任意长幼猜测；反向转换 |
| `field_visibility` | generation,resource_type,resource_id,field_key,visibility | 复合 PK；按白名单字段，服务端多态引用校验；缺失按默认策略 |
| `events` | generation,id,type,title_zh/en,date_json,place,description_zh/en,visibility,source_kind,source_ref?,version,timestamps | source manual/derived（派生项通常不持久化）；按 generation/visibility/日期索引 |
| `event_people` | generation,event_id,person_id,visibility | 复合 PK，双向 FK/索引 |
| `stories` | generation,id,title_zh/en,markdown_zh/en,date_json,visibility,version,timestamps | 双语任选至少一标题/正文；每语正文建议 ≤64 KiB |
| `story_people` | generation,story_id,person_id,visibility | 复合 PK，双向 FK/索引 |
| `physical_objects` | object_id PK, r2_key UNIQUE, sha256, bytes, mime,state,created_at,updated_at, reservation_id? | 跨 generation 物理对象，可复用不可变对象；状态 reserved/stored/deleting/deleted/failed；不按外部文件名构造 key |
| `media` | generation,id,object_id,mime,bytes,sha256,filename_safe,width?,height?,visibility,state,version,timestamps | 逻辑对象；FK physical_objects；ready 才可读；媒体哈希与物理对象一致 |
| `media_links` | generation,id,media_id,resource_type,resource_id,purpose,caption_zh/en,date_json,sort_order,visibility,version,timestamps | resource_type person/story/event/settings；purpose avatar/photo/attachment/cover/logo；每人物一个未删 avatar；索引 resource 和 media |
| `kinship_overrides` | generation,id,scope,from_person_id?,to_person_id?,relation_key?,zh?,pinyin?,en?,visibility,version,timestamps | scope pair/type；两种 scope 互斥；一个有效定向 pair 或 relation_key 唯一 |
| `audit_log` | generation,id,resource_type,resource_id,action,actor_role,before_json,after_json,batch_id,origin,timestamp,redacted | 历史快照需限大小；origin local/imported；不保存会话秘密；索引时间及资源 |
| `audit_subjects` | generation,audit_id,person_id | 复合 PK；为隐私删除追踪结构化引用；person_id 不设强制 FK，允许历史已删 |
| `trash_entries` | generation,id,resource_type,resource_id,deleted_at,expires_at,delete_batch_id,version | UNIQUE(generation,resource_type,resource_id)；指向软删行；不重复保存完整资料 |
| `sessions` | token_hash PK,role,created_at,expires_at,revoked_at,auth_version,auth_epoch,csrf_hash,reconfirmed_until | 不备份；索引 expiry；token 原文不入库 |
| `idempotency_records` | scope,key PK,request_hash,result_ref,status,expires_at | scope 包括 session hash + action + active generation；不保存私人响应 body；重复 key 不重复写 |
| `import_jobs` | id PK,kind,mode,state,base_generation,base_revision,staging_generation,job_version,manifest_hash,progress_json,created_at,expires_at,errors_json | job 独立于业务数据；不备份；stage 不可普通读 |
| `import_chunks` | job_id,section,chunk_no,sha256,row_count,state | 复合 PK；幂等；FK job |
| `import_validation` | job_id,section,validation_cursor,checked_count,expected_count,status,stage_version | 验证 checkpoint；提交前全部完成 |
| `import_topology` | generation,person_id,rank INTEGER | 客户端提出拓扑证书，服务端核对每条活跃亲子边；暂存验证专用 |
| `quota_usage` | scope PK,bytes_reserved,bytes_committed,updated_at | 物理对象总和，含暂存/回收站；应用预算 |
| `upload_reservations` | id PK,object_id,expected_bytes,expected_hash,mime,expires_at,state,owner_generation,job_id?,version | reserve/upload/finalise/cancel 状态；不含公开签名链接 |
| `mutation_guard` | id PK,expected_generation,expected_revision,session_hash,auth_epoch,auth_version,now_ms | 一次事务内插入及删除；trigger 拒绝过期、维护中、失效身份或 stale revision |

多态引用在服务端统一 allowlist resolver + 同 generation 校验；必要时分表实现真实 FK，但不可降低完整性。永久删除先处理依赖，禁止无条件 CASCADE 删除其他人物。

### 4.4 核心 SQL 示例（`0001_core.sql` 摘要）

以下示例可用于确定核心约束，完整 migration 还需加入 §4.3 其余字段、索引、触发器、初始化及状态迁移。D1 默认执行外键约束，测试时 SQLite 开启 `PRAGMA foreign_keys=ON`；不要使用 `PRAGMA foreign_keys=OFF` 绕过关系检查。[T4]

```sql
CREATE TABLE generations (
  id TEXT PRIMARY KEY NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('staging','active','retired','abandoned')),
  created_at INTEGER NOT NULL,
  retired_at INTEGER
);
CREATE UNIQUE INDEX one_active_generation ON generations(state) WHERE state='active';
CREATE TABLE instance_state (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1),
  active_generation TEXT NOT NULL REFERENCES generations(id),
  data_revision INTEGER NOT NULL DEFAULT 0 CHECK(data_revision>=0),
  graph_revision INTEGER NOT NULL DEFAULT 0 CHECK(graph_revision>=0),
  auth_epoch INTEGER NOT NULL DEFAULT 0 CHECK(auth_epoch>=0),
  maintenance_job TEXT
);
CREATE TABLE people (
  generation TEXT NOT NULL REFERENCES generations(id),
  id TEXT NOT NULL,
  name_zh TEXT, name_en TEXT, surname TEXT, pinyin TEXT,
  gender TEXT NOT NULL DEFAULT 'unknown' CHECK(gender IN ('male','female','other','unknown')),
  gender_label TEXT,
  birth_date_json TEXT CHECK(birth_date_json IS NULL OR json_valid(birth_date_json)),
  birth_place TEXT,
  life_status TEXT NOT NULL DEFAULT 'unknown' CHECK(life_status IN ('living','deceased','unknown')),
  death_date_json TEXT CHECK(death_date_json IS NULL OR json_valid(death_date_json)),
  country TEXT, city TEXT, ancestral_place TEXT, bio_zh TEXT, bio_en TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
  PRIMARY KEY(generation,id)
);
CREATE INDEX people_live ON people(generation,deleted_at,id);
CREATE TABLE parent_edges (
  generation TEXT NOT NULL, id TEXT NOT NULL,
  parent_id TEXT NOT NULL, child_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('biological','adoptive','step','guardian','unknown')),
  status TEXT NOT NULL CHECK(status IN ('current','historical','unknown')),
  certainty TEXT NOT NULL CHECK(certainty IN ('confirmed','reported','uncertain')),
  start_date_json TEXT CHECK(start_date_json IS NULL OR json_valid(start_date_json)),
  end_date_json TEXT CHECK(end_date_json IS NULL OR json_valid(end_date_json)),
  visibility TEXT NOT NULL CHECK(visibility IN ('family','admin')),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
  CHECK(parent_id<>child_id),
  PRIMARY KEY(generation,id),
  FOREIGN KEY(generation,parent_id) REFERENCES people(generation,id),
  FOREIGN KEY(generation,child_id) REFERENCES people(generation,id)
);
CREATE INDEX parent_edges_out ON parent_edges(generation,parent_id,deleted_at,child_id);
CREATE INDEX parent_edges_in ON parent_edges(generation,child_id,deleted_at,parent_id);
CREATE UNIQUE INDEX parent_edges_unique_current
  ON parent_edges(generation,parent_id,child_id,kind)
  WHERE deleted_at IS NULL AND status IN ('current','unknown');
CREATE TABLE partner_edges (
  generation TEXT NOT NULL, id TEXT NOT NULL,
  a_id TEXT NOT NULL, b_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('marriage','partnership','unknown')),
  status TEXT NOT NULL CHECK(status IN ('current','separated','divorced','widowed','ended','unknown')),
  certainty TEXT NOT NULL CHECK(certainty IN ('confirmed','reported','uncertain')),
  start_date_json TEXT CHECK(start_date_json IS NULL OR json_valid(start_date_json)),
  end_date_json TEXT CHECK(end_date_json IS NULL OR json_valid(end_date_json)),
  visibility TEXT NOT NULL CHECK(visibility IN ('family','admin')),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
  CHECK(a_id<b_id), PRIMARY KEY(generation,id),
  FOREIGN KEY(generation,a_id) REFERENCES people(generation,id),
  FOREIGN KEY(generation,b_id) REFERENCES people(generation,id)
);
CREATE INDEX partner_a ON partner_edges(generation,a_id,deleted_at);
CREATE INDEX partner_b ON partner_edges(generation,b_id,deleted_at);
CREATE UNIQUE INDEX partner_current_unique ON partner_edges(generation,a_id,b_id,kind)
 WHERE deleted_at IS NULL AND status IN ('current','separated','unknown');
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('viewer','admin')),
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked_at INTEGER,
  auth_version TEXT NOT NULL, auth_epoch INTEGER NOT NULL,
  csrf_hash TEXT NOT NULL, reconfirmed_until INTEGER,
  CHECK(expires_at>created_at)
);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE TABLE mutation_guard (
  id TEXT PRIMARY KEY NOT NULL,
  expected_generation TEXT NOT NULL, expected_revision INTEGER NOT NULL,
  session_hash TEXT NOT NULL, auth_epoch INTEGER NOT NULL,
  auth_version TEXT NOT NULL, now_ms INTEGER NOT NULL
);
CREATE TRIGGER require_active_revision BEFORE INSERT ON mutation_guard
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM instance_state s JOIN sessions a ON a.token_hash=NEW.session_hash
    WHERE s.singleton=1 AND s.active_generation=NEW.expected_generation
      AND s.data_revision=NEW.expected_revision AND s.maintenance_job IS NULL
      AND s.auth_epoch=NEW.auth_epoch AND a.auth_epoch=s.auth_epoch
      AND a.auth_version=NEW.auth_version AND a.role='admin'
      AND a.revoked_at IS NULL AND a.expires_at>NEW.now_ms
  ) THEN RAISE(ABORT,'FR_MUTATION_GUARD') END;
END;
```

`now_ms` 由服务端生成，不能从请求接受。高风险写入另有要求 `reconfirmed_until` 的 guard variant。维护提交需要单独 job guard，不能绕过普通 guard 后执行无条件 UPDATE。SQL 约束不替代服务端 schema，尤其日期、历史区间、重复历史边、软删依赖及祖先循环。每个业务查询显式 generation；不得使用 `SELECT *` 作为对外 DTO。

### 4.5 索引及容量

复合索引始终以 generation 开头（全局对象/session 除外）；列表 keyset 用 `(generation,deleted_at,id)`，事件按派生日期排序索引（未知日期不构造假日期），故事按更新时间/id，日志按 `(generation,timestamp,id)`；附件双向索引。PRD 的中英文搜索采用授权快照本地索引，管理/分页回退服务端受限搜索；D1 LIKE 50 bytes 模式上限，不直接拼接用户词，用 JS Unicode 规范化及 `instr`/按分词辅助表的参数化查询，避免全表大字段扫描。索引增加写入计量，实际 EXPLAIN QUERY PLAN 检查后增删。数据行单字段与全行限制由应用更低阈值约束，拒绝将图片/ZIP 存 D1。完整 schema 迁移按 §21 验收。

## 5. 事务、并发及数据一致性

### 5.1 普通业务写入

所有编辑、删除、恢复、审计回退及设置变更通过 `MutationService` 执行。不能先读后无条件写，也不能在 `batch()` 成功后发现某 UPDATE 为 0 行才声称已回滚。D1 的单条 UPDATE 影响 0 行不是 SQL 错误，必须用能中止事务的 guard。

1. 认证取得 session、角色及 auth epoch；读取当前 generation/data revision、目标版本及依赖（同一主库）。对读取过程前后核对 revision；若变化，重新读取或返回 409。
2. 校验 `If-Match`（目标资源 version）、字段、关系循环和依赖；生成 before/after、审计关联索引及 idempotency request hash。禁止接受客户端提交的 before snapshot、actor、generation 和版本真值。
3. 使用 `DB.batch([guardInsert, ...domainStatements, ...auditStatements, revisionUpdate, idempotencyInsert, guardDelete])`。guard 检查读取的全局 revision、session 仍有效、未进入维护模式；SQL CHECK/FK/UNIQUE 或 guard 失败使整个 batch 失败。所有业务修改均增加全局 revision，不能存在绕开 guard 的管理 CRUD。
4. 写入成功后返回新版本、revision 及最小 DTO；客户端 invalidate 查询和图。网络超时是“结果未知”，客户端用原 idempotency key 查询/重试，不生成另一条记录。
5. 捕获 `FR_MUTATION_GUARD` 后重新读取状态分类为 401、409 或 423；不把 SQL 文本返回给浏览器。仅无冲突且业务语义允许的内部重试最多一次。对用户编辑不自动覆盖。

```mermaid
sequenceDiagram
  participant A as Admin A
  participant B as Admin B
  participant API as Worker
  participant DB as D1
  A->>API: PATCH person (version=3, key=A)
  B->>API: PATCH person (version=3, key=B)
  API->>DB: Read r=41, v=3
  API->>DB: A batch guard r=41, change, audit, r=42
  DB-->>API: Commit
  API-->>A: 200 v=4
  API->>DB: B batch guard r=41
  DB-->>API: Abort entire batch
  API-->>B: 409 VERSION_CONFLICT
```

并发 guard 粒度为实例全局，对同家庭低频编辑简单可靠；不同人物同时编辑也可能冲突，UI 友好重载/重试。将来如需细粒度并发，需证明不破坏图循环、审计和备份一致性。会话/配额维护等非业务写入使用各自条件 guard；媒体 ready/deleted、日志清理及可见性变化属于 data revision 变更。读请求在认证和数据读取之间存在并发窗口：在同一 batch 中检查 session/epoch/revision 并获取 DTO，或读取前后重新检查；若不一致则丢弃响应并重试/拒绝。已经发送的字节不能撤回，隐私撤销对其后授权操作生效，绝不承诺远程删除既有下载。

### 5.2 祖先循环

对于 parent→child 的新增/修改，若 child 已可沿任何未删且两端有效的亲子边到达 parent，则拒绝。所有保存的有效亲子种类（含 step/unknown/historical）参加结构性 DAG 检查，不能用可见性过滤绕过。更新排除自身旧边；恢复人物/边时考虑整批重新启用的边。SQL 示例（绑定 generation、child、被替换边 ID、parent；空 ID 使用明确哨兵）：

```sql
WITH RECURSIVE descendants(id) AS (
  SELECT ?1
  UNION
  SELECT e.child_id FROM parent_edges e JOIN descendants d ON e.parent_id=d.id
    JOIN people p ON p.generation=e.generation AND p.id=e.parent_id AND p.deleted_at IS NULL
    JOIN people c ON c.generation=e.generation AND c.id=e.child_id AND c.deleted_at IS NULL
  WHERE e.generation=?2 AND e.deleted_at IS NULL AND e.id<>?3
)
SELECT EXISTS(SELECT 1 FROM descendants WHERE id=?4) AS would_cycle;
```

`UNION` 按节点去重避免爆炸；查询失败/超资源时不能放行。正常单边校验依赖读时全局 revision，写 batch guard 防止 A→B/B→A 并发。复合写入（一次添加多边、批量恢复）须验证最终候选图，而非逐边独立读旧图；小批使用预计算 DAG + guard，大批使用 §16 拓扑证书。伴侣和 sibling 边不进入 DAG，不拒绝家族网络的合法环。

### 5.3 一致性读取和缓存

`GET /graph`、导出分页等以 `(generation, revision, role)` 固定读取。每页在同一 DB batch 中获取当前 revision 和授权行，若与首请求不一致返回 `409 SNAPSHOT_CHANGED`，客户端丢弃整个集合重新加载。游标是经过 schema 校验的不透明结构（资源、排序、末 ID、generation/revision、filter hash）；不能越权指定 generation。前端清除旧 session 的所有内存查询和正在运行的 worker tasks；角色切换不继承旧 cache。Viewer 返回的 revision 可以使用随机/签名不透明版本 token，不返回私密变更数、隐藏记录统计；即使私密变化导致快照失效，也不给出变化内容。

## 6. 认证、授权与隐私

### 6.1 凭证设计

采用两个独立的高熵共享 Passcode（Viewer/Admin），不接受普通弱 PIN 作为默认配置。生成工具使用 CSPRNG 生成至少 128 bit 随机熵（例如 20 随机字节 base64url，或具有等效熵的随机词组），不保存真实明文；部署者安全传递凭证。`VIEWER_PASSCODE_VERIFIER`、`ADMIN_PASSCODE_VERIFIER` 使用版本化 `v1:<salt base64url>:<digest base64url>`，digest 为 SHA-256(domain separator || salt || UTF-8 passcode)，盐各 16 随机字节，digest 32 字节；仅适用于高熵凭证，不把快速哈希宣称为弱口令 KDF。生成工具限定生成式凭证，认证不自动 trim/大小写转换。若产品后续允许用户自定义低熵口令，必须改用经评审的慢 KDF 和真实 Free CPU 验证，不能仅减小迭代数。[T5]

为防两个验证值使用不同盐时无法发现同一口令，登录时同时计算并恒时比较两者，若同时命中则 fail closed，部署生成脚本也拒绝重复凭证。配置缺失/格式错误/版本缺失拒绝认证；Secrets 轮换时 `AUTH_VERSION` 必须同步更新（可由部署流程派生 verifier 指纹作为实际 auth version 的一部分，避免遗漏轮换）。不得打印验证值或口令。`INSTANCE_ID` 随机部署标识；`SESSION` 不使用 JWT，不需要 `SESSION_SECRET` 签名；可选独立 `RATE_KEY_SECRET` 对限流 key HMAC，禁止用 passcode verifier 当密钥。

### 6.2 会话协议

- 登录 `POST /api/v1/auth/login` 校验 same-origin JSON 和长度 ≤256 bytes，先限流，再对两个 verifier 比较，错误统一 `INVALID_CREDENTIALS`。成功生成 32 随机字节 token，D1 保存带 instance domain separation 的 SHA-256 hash，原文仅放 Cookie；按下述 HMAC 方案派生 CSRF token，保存其 hash。
- Cookie 名 `__Host-familyroots_session`，`Secure; HttpOnly; SameSite=Lax; Path=/`，不含 Domain；默认 Max-Age=86400，Remember me=2592000。非勾选可在浏览器关闭时选择 session-cookie 形式，但服务端 24 小时硬上限不变；本文默认固定 24h Cookie。开发仅 localhost 可用专用非生产 Cookie 名，禁止生产不安全配置。
- `GET /auth/session` 用 Cookie 验证 hash、角色、expiry、revoked、auth_version/epoch，返回角色和 CSRF token。为了页面重载后可用，CSRF token 采用从独立 CSRF secret 与会话 token 派生的 HMAC（不存明文，D1 `csrf_hash` 保存验证摘要）；登录与 session GET 使用同一派生，避免每标签页刷新导致其他标签页失效。CSRF secret 轮换并更新 auth_version；CSRF token 只存 JS 内存，不放 URL/LocalStorage。
- 写请求要求 `Origin === request.url.origin` 且匹配部署 allowlist；缺失或 null Origin 的浏览器修改请求拒绝。`X-CSRF-Token` 恒时比较 hash；登录尚无 session，仅检查 Origin、Content-Type、限流；退出需 CSRF。禁止 method override / GET mutation。API 不允许跨域 CORS。
- 重新验证 `POST /auth/reconfirm` 仅 Admin，验证 Admin Passcode 与限流，设置 `reconfirmed_until=now+5min`（拟定）。恢复、清空、永久删除、批量 purge、完整备份导出（额外保护）、恢复历史敏感操作检查 guard 内有效期。恢复提交增加 `auth_epoch` 使全旧 session 失效，返回提示重新登录；部署者通过 `AUTH_VERSION` 轮换全部会话。退出撤销当前 hash，Cookie Max-Age=0。
- 不记录 IP 原文到业务审计；限流使用 Cloudflare 信任的连接 IP 计算短期 key（本地测试明确 mock），不能信任客户端 X-Forwarded-For。Workers Rate Limiting 默认每 key 5 次/60 秒的登录尝试，另设重认证、导入、媒体限流及实例级软上限；其计数按 location 近似，不是全球强一致或绝对费用保护；部署者评估账户可用 WAF/rate limit 能力。[T6] 不对每次失败写 D1，以免暴力请求耗尽写额度；429 + Retry-After，避免永久锁定。

### 6.3 权限矩阵和统一投影

| 资源/操作 | Public | Viewer | Admin | Demo |
| --- | --- | --- | --- | --- |
| 静态 shell、健康检查、登录 | 是 | 是 | 是 | 独立静态 |
| 基础人物、授权关系/称谓 | 否 | family 可见 | 全部 | 虚构 |
| Admin-only 字段/关系/事件/媒体 | 否 | 否 | 是 | 仅虚构 |
| 编辑、关联、审计、回收站 | 否 | 否 | 是 | 内存模拟 |
| PNG/SVG/打印 | 否 | 只含授权 | 是 | 虚构 |
| 完整备份/导入/恢复 | 否 | 否 | 是 | 仅安全示例 |
| Secrets 维护 | 否 | 否 | 否 | 否 |

`AccessContext` 在 middleware 构造，不接收客户端角色。Repository 查询必须带 generation + role filter，Policy layer 使用显式 DTO 白名单二次投影，不用 `{...row}`。对字段 `family/admin`，缺少 visibility entry 采用 schema 白名单默认。人物 ID、非私密姓名/未知占位、必要可见连接为基本图谱；允许管理员隐藏敏感关系类型/边，但不能把姓名隐式泄漏为 fallback。默认 sensitive 字段为完整生日、去世日期、出生地/城市、祖籍、简介、照片、别称中的私人资料；性别默认 family-visible，Admin 可逐人设置 admin，隐藏后不可用于称谓推断，不从头像猜测。

建议 `PersonDto` 用缺省字段表示不可用（未知与不可见对 Viewer 统一为不可用），而不是 `hiddenFields:['birthDate']`。不向 Viewer 发送私密记录计数、ID、原始值、内部 visibility map、搜索索引、审计、错误详情。Admin DTO 另含字段可见性编辑元数据。关系级 Admin-only 边整个不返回（端点 ID 不泄漏），称谓引擎不得知道隐藏边是否存在。

| 派生数据 | 允许条件 |
| --- | --- |
| 出生年、年龄、享年、生肖 | 原始日期授权且精度允许；独立出生年公开是未来需评审的显式策略，默认不从私密日期输出 |
| 生日/纪念日 | 必要月日、事件、关联人物均授权；不公开不可见年龄 |
| 长幼称谓 | 两方可见日期区间，或独立授权的长幼断言；隐藏日期不可用于排序 |
| 自定义称谓 | 覆盖本身授权且底层关系可由授权图证明；不能绕过隐藏路径 |
| 搜索、筛选、排序、结果数 | 仅授权字段、关系和记录；私密值不进 Viewer index |
| 媒体 | 物理对象 ready + 活跃逻辑 media + 至少一个授权有效关联；读取需要关联 context，详见 §12 |
| 备份、日志、导出 | 完整备份及日志 Admin-only；Viewer 图导出从同一投影生成 |

UI 在 `visibilitychange`、恢复 BFCache `pageshow.persisted`、标签页同步登出/更新事件时重新验证 session 并刷新授权图；私密数据在内存缓存短 TTL（拟定 60 秒），可见页面 periodic revision check（建议 60 秒并暂停后台），状态过期未验证时隐藏私人内容。不能保证已看到/截屏/下载资料被撤回。登出中止请求、终止计算 worker、清 TanStack cache、撤销 Blob URL、停止语音、清表单和旧历史 DOM；BroadcastChannel 仅发 `logout/refresh` 信号，fallback `storage` 事件不含家庭信息。可保存不透明 focus ID 及语言、主题、图谱偏好；重新登录验证 focus ID，不保存人物姓名、token、图、图片至 IndexedDB、LocalStorage、Cache API 或 SW。

## 7. API 契约

### 7.1 通用约定

Base path `/api/v1`。请求/响应 JSON UTF-8；媒体/二进制及 204 除外。日期和业务 schema 共享，未知属性默认拒绝（防 mass assignment）；服务端根据 route 生成 ID/version/timestamps/role，导入另有专用 schema。数字使用安全整数；请求体普通 JSON ≤64 KiB，批量 chunk ≤256 KiB（实施预算，实际根据 Free CPU 下调分块，不减少总体能力）。检查 Content-Length 但不信任它，读取实际流限量；不直接 `req.json()` 读取任意大内容。分页默认 50、最大 100 行；大 DTO 额外限制字节（建议 ≤128 KiB），游标按最后成功行生成。`If-Match: "v7"` 用于单资源修改/删除，缺失返回 428；`Idempotency-Key` UUID 用于非幂等业务写入（包括 POST、PATCH、DELETE、恢复提交），有效期建议 24h、冲突返回 409；超期重试先查询状态。

```ts
type Role = 'viewer' | 'admin';
type Visibility = 'family' | 'admin';
interface ApiSuccess<T> {
  data: T;
  meta: { requestId: string; revision?: string; graphRevision?: string; nextCursor?: string };
}
interface ApiError {
  error: {
    code: string;
    messageKey: string;
    requestId: string;
    fields?: Array<{ path: string; code: string }>; // no input values
  };
}
```

`revision` 为不透明标识；ETag 不用于公共缓存。返回 `201 + Location` 新建，`200` 读取/更新，`204` 登出或无需 body 的操作；400 schema/非法 cursor，401 无会话，403 已认证但权限/CSRF 不足，404 不存在或对该角色不可见，409 版本/快照/幂等冲突，413 请求过大，415 格式不支持，422 业务约束，423 维护锁，428 缺少前置条件，429 限流，503 quota/依赖不可用；请求体格式错误不回显原值。`X-Request-Id` CSPRNG，日志仅允许 route template、status、耗时、D1 rows_read/written、异常类别、requestId，不包含实际 ID/URL query、姓名或输入值。

### 7.2 路由清单

下表均相对于 `/api/v1`；A=Admin，V=Viewer 或 Admin，P=Public，A*=Admin + 5min re-confirm，W=写入（同源 CSRF、幂等、适用版本条件）。每个 GET 私有路由必须在测试中验证未认证、Viewer 可见性及软删除。

| Method / route | Access | Contract |
| --- | --- | --- |
| GET `/health` | P | `{status:'ok',version}`，不暴露 binding、配置、家庭数据 |
| POST `/auth/login` | P | `{passcode,rememberMe}` → role, expiresAt, csrfToken, cookie |
| GET `/auth/session` | P | 已登录 role/expiry/csrfToken；否则 401 |
| POST `/auth/logout` | V W | 吊销当前 token、清 cookie；已失效仍可清本地 cookie，返回 401/204 由实现统一 |
| POST `/auth/reconfirm` | A W | `{passcode}` → reconfirmedUntil |
| GET `/settings` | V | 按角色过滤；未初始化仅 Admin 引导 |
| PATCH `/settings` | A W | settings patch + If-Match；敏感默认策略不隐式批量公开 |
| GET `/people` | V | q、lifeStatus、birthYearMin/Max、branchId、cursor、limit |
| GET `/people/:id` | V | PersonDto + visible aliases/media/relations summaries；关联大列表另分页 |
| POST `/people` | A W | PersonCreate；可带 `attachTo` 新增一条关系，原子写入 |
| PATCH `/people/:id` | A W | PersonPatch/visibility patch；版本冲突 |
| DELETE `/people/:id` | A W | 软删，先由 impact API 确认影响 |
| GET `/people/:id/impact` | A | 关联人数、事件、媒体和版本，分页明细 |
| GET `/tree` | V | focusId、ancestors、descendants、cursor；局部节点/边；不得伪装成完整图 |
| GET `/graph` | V | section=people/parent/partner/sibling/order/overrides，revision、cursor；授权图快照 |
| GET `/relationships/:id` | V | 类型化关系记录（权限过滤） |
| POST `/relationships` | A W | discriminated union CreateRelation |
| PATCH `/relationships/:id` | A W | 变更状态、类型、日期、可见性；不允许无确认改端点 |
| DELETE `/relationships/:id` | A W | 软删关系，保留人物 |
| GET `/kinship-overrides` | V | 分页授权覆盖 |
| POST `/kinship-overrides` | A W | pair/type 独立规则 |
| PATCH/DELETE `/kinship-overrides/:id` | A W | version / 软删 |
| GET `/media/:id?linkId=...` | V | 同源 stream / HEAD，必要 Range；必须验证有效关联及权限 |
| POST `/media` | A W | 创建上传预留 `{bytes,sha256,mime,purpose,...}` → uploadId |
| PUT `/media/uploads/:id/content` | A W | binary body；绑定 reservation；不可覆盖 ready |
| POST `/media/uploads/:id/finalise` | A W | 确认 R2，写逻辑 media/关联及审计 |
| GET `/media/uploads/:id` | A | 上传状态；可重试 |
| DELETE `/media/uploads/:id` | A W | 取消、清理待上传对象 |
| PATCH/DELETE `/media/:id` | A W | 元数据/软删及影响确认 |
| POST `/media-links` | A W | 关联已有授权 media；不改变对象隐私 |
| PATCH/DELETE `/media-links/:id` | A W | caption、日期、排序、可见性、软删 |
| GET `/events`、`/events/:id` | V | 分页、日期、人物、类型、授权 |
| GET `/events/upcoming` | V | days=7/30/90；实例时区、派生规则 |
| POST `/events`、PATCH/DELETE `/events/:id` | A W | 事件 + 关联人物、可见性 |
| GET `/stories`、`/stories/:id` | V | 标题/关联人物/日期筛选及安全正文 |
| POST `/stories`、PATCH/DELETE `/stories/:id` | A W | 双语 Markdown、附件、关联人物 |
| GET `/admin/audit` | A | cursor、timeRange、type、resource、action；过滤敏感认证值 |
| POST `/admin/audit/:id/revert` | A W* | 预览差异、当前版本、重新校验图与引用；生成新审计 |
| GET `/admin/trash` | A | 软删列表、保留期、恢复障碍 |
| POST `/admin/trash/:id/restore` | A W | preview token/expected version；依赖、cycle guard |
| POST `/admin/trash/:id/purge` | A* W | 明确确认，分批清理/状态反馈 |
| POST `/admin/imports` | A W | kind、mode、manifest、baseRevision → jobId |
| PUT `/admin/imports/:id/chunks/:chunkId` | A W | section、序号、hash、rows；幂等暂存 |
| POST `/admin/imports/:id/seal` | A W | 禁止继续写，开始验证 |
| POST `/admin/imports/:id/validate` | A W | bounded step，服务端 checkpoint |
| GET `/admin/imports/:id` | A | 进度、错误码、loss/conflict report、下一步 |
| POST `/admin/imports/:id/commit` | A* W | 已验证、revision guard、原子切换 |
| DELETE `/admin/imports/:id` | A W | 取消未提交 job；分批清理 |
| POST `/admin/imports/:id/cleanup` | A W | 处理遗留 generation/对象，幂等 |
| GET `/admin/exports/manifest` | A* | 固定 revision、范围、格式、数量、schema version |
| GET `/admin/exports/data` | A* | section/cursor/revision；不返回 token/物理 key |
| GET `/admin/exports/media/:id` | A* | 备份范围授权；允许备份保留的软删媒体，普通媒体 API 不可 |
| POST `/admin/exports/verify` | A* W | 最终 revision 校验，生成完成记录；不自动保存备份 |
| GET `/admin/usage` | A | 应用估计额度、清理提示、上次核对时间 |
| POST `/admin/maintenance/reconcile` | A* W | 分批核对配额、孤儿、过期会话/job；不自动备份 |

静态路由 `/events/upcoming` 先于 `/:id` 注册；ID schema UUID；所有 route 经过统一 error handler。批量导入 media upload reservation 绑定 jobId/staging generation，普通 finalise 不可把暂存数据写入 active。重新验证 TTL 过期时导出/导入继续前提示重新认证，不丢失已提交 checkpoint。日志回退中的 `W*` 即 A*。

### 7.3 典型 payload

```json
{
  "nameZh": "林小树",
  "nameEn": "Robin Lin",
  "gender": "unknown",
  "birthDate": {"kind":"year","year":2015},
  "lifeStatus": "living",
  "visibility": {"birthDate":"admin"}
}
```

```json
{
  "type":"parent",
  "parentId":"10000000-0000-4000-8000-000000000001",
  "childId":"10000000-0000-4000-8000-000000000002",
  "kind":"adoptive",
  "status":"current",
  "certainty":"confirmed",
  "visibility":"family"
}
```

```json
{"error":{"code":"ANCESTOR_CYCLE","messageKey":"errors.ancestorCycle","requestId":"example-request-id","fields":[{"path":"parentId","code":"cycle"}]}}
```

### 7.4 错误码及客户端处理

| Code | 行为 |
| --- | --- |
| INVALID_CREDENTIALS / AUTH_REQUIRED / SESSION_EXPIRED | 通用提示，登录跳转，不保存私人 response |
| FORBIDDEN / CSRF_INVALID / NOT_FOUND | 不重试；隐藏资源统一 404 |
| VERSION_CONFLICT / SNAPSHOT_CHANGED | 保留当前用户表单内存，加载新版本差异；图快照全量重置 |
| IDEMPOTENCY_CONFLICT / RESULT_UNKNOWN | 查询原 key 或任务状态；不重复创建 |
| ANCESTOR_CYCLE / DUPLICATE_RELATION / DEPENDENCY_CONFLICT | 高亮字段、解释修正路径（仅 Admin） |
| INVALID_DATE / UNSUPPORTED_FORMAT / IMPORT_INVALID | 错误位置/行号/字段，Admin 可下载本地报告 |
| STORAGE_BUDGET_EXCEEDED / PLATFORM_QUOTA / RATE_LIMITED | 提示清理或稍后重试；respect Retry-After |
| MAINTENANCE_LOCKED / JOB_STALE / JOB_NOT_READY | 保持旧资料可读，提示 Admin 查看 job |
| RECONFIRM_REQUIRED | 在内存保留操作意图，重新认证后再次确认 |
| INTERNAL_ERROR | requestId，无堆栈、SQL 或秘密；不宣称保存成功 |

## 8. 人物、亲属关系、日期及搜索

### 8.1 Domain types

```ts
type PartialDate =
  | {kind:'exact'; date:string}
  | {kind:'month'; year:number; month:number}
  | {kind:'year'; year:number}
  | {kind:'month_day'; month:number; day:number}
  | {kind:'approximate'; from:string; to:string; original?:string}
  | {kind:'range'; from:string; to:string; original?:string}
  | {kind:'unknown'; original?:string};
type Gender = 'male'|'female'|'other'|'unknown';
type LifeStatus = 'living'|'deceased'|'unknown';
interface PersonRecord {
  id:string; version:number;
  nameZh?:string; nameEn?:string; surname?:string; pinyin?:string;
  gender:Gender; genderLabel?:string; lifeStatus:LifeStatus;
  birthDate?:PartialDate; deathDate?:PartialDate; birthPlace?:string;
  country?:string; city?:string; ancestralPlace?:string;
  bioZh?:string; bioEn?:string;
}
interface ParentEdge {
  id:string; parentId:string; childId:string;
  kind:'biological'|'adoptive'|'step'|'guardian'|'unknown';
  status:'current'|'historical'|'unknown';
  certainty:'confirmed'|'reported'|'uncertain';
  visibility:Visibility; version:number;
  startDate?:PartialDate; endDate?:PartialDate;
}
```

`PersonRecord` 是共享领域模型而非直接 Viewer DTO；Viewer DTO 的 gender/lifeStatus 等受限时也可省略。17 项确认字段映射：中文/英文姓名、姓氏、拼音、性别、在世状态、出生日期/地点、去世日期、现居国家/城市、祖籍、个人简介存 people；昵称 person_names；头像/照片集 media_links；家族称谓 kinship_overrides；生肖派生。姓名为空允许显式“未知人物”，不自动生成假名。姓名、昵称建议 200 Unicode code points，地点 300，简介每语 8 KiB；多值昵称建议分页；字段限制是资源防护并在 UI 展示。存原文本，搜索用 Unicode NFKC、大小写折叠、拼音去声调（保留 ü/替代 v 搜索别名）、去首尾空格；不自动简繁转换用户姓名。

### 8.2 日期、年龄、生肖

- 日期 exact 为 `YYYY-MM-DD`，支持公历 0001–9999；超出可保存原始 unknown 文本，不伪造 ISO。逐项校验年/月/日和闰年，不用 JS Date 自动归一化（如 2 月 30 日）；实现纯 LocalDate 比较、addDays、yearsBetween，UTC timestamp 仅用于系统事件。`month_day` 用闰年验证 02-29；范围 from/to 是明确下界/上界，approximate 不隐式规定 ±N 年，用户可提供区间或保留原始未知。
- `dateBounds` 将 exact 映射同日，month 映射月初/月末，year 映射年初/末；这些边界仅为不确定性计算，不显示成实际日期。`month_day`/unknown 不提供年份边界。年龄：以实例 IANA timezone 的当前 LocalDate 或死亡日期为终点，比较生日是否已过；不完整日期组合求 min/max，无法确定返回 unknown；已故不按今天算年龄；状态 unknown 不武断给出在世年龄（可显示出生年或“若在世”限定）。
- 生肖采用农历春节（不是立春）切换。优先使用经校验、可再分发的有限春节日期表（拟定 1900–2100，具体覆盖经许可和对照测试锁定）；按范围跨过春节返回候选，超范围/年份未知返回 unknown；不直接用公历年 `%12`。农历历史边界用已核实 fixtures，避免依赖各浏览器 `Intl` 农历实现一致性。拼音库只为建议，姓名多音字手工确认；称谓规则使用人工校对 tone-marked pinyin。
- 日期缺少长幼证据时返回 unknown；仅当 A 最晚生日早于 B 最早生日才能确定 A older；同生日不等于已知同龄顺序。直接独立 `relative_order` 与日期矛盾时提示 Admin，计算标 ambiguity；不得使用 ID、创建顺序推断长幼。

### 8.3 关系管理与图完整性

Parent edge 保留类型、时间和 certainty；生物亲子不会因父母离婚自动消失，历史收养/继亲保留标签；监护不自动当亲子血缘。Partner edge canonical a/b 按 ID 排序，多个伴侣、再婚与同性伴侣合法；同 pair/kind 同一有效关系不重复，历史期间重叠需提示确认（完全重复拒绝）。不以 gender 判断哪位是父/母，称谓路径采用已授权性别及语义。不强制最多两名亲生父母：异常事实显示冲突提示，经人工修正，计算不得臆造完整双亲。

Sibling assertion 是独立证据，不生成未知父母作为已确认血缘。共享亲生父母可证明 sibling；仅一共同父母且其他父母未知则 `sibling_degree_unknown`；双方各有完整、不同的另一生物父母才确认 half；双方两个共同且无冲突证据为 full。收养共同父母属于 adoptive/societal sibling。明确人工 full/half 与图冲突时显示争议并降低确定性。创建未知父母时 `kind=unknown` 或 uncertainty 保留；用户确认后可升级关系。父母去世不自动断开关系；伴侣 widow 属历史伴侣（显示逝者/丧偶语境）。添加关系表单从人物开始选择现有或创建新人物，添加人物与边用一个 batch；关系预览在前端局部计算、保存后服务端重新校验。

### 8.4 搜索和分页

1,000 人内优先在已授权 graph DTO 上建立内存 search index（名字/昵称/姓氏/拼音，支持子串、前缀、无声调），排序 exact > prefix > contains > 稳定 locale compare/id；不依赖远程搜索。输入 debounce 120–180 ms，任务可取消，显示同名区分信息仅来自可见字段。较大数据从 `/people` keyset 分页按授权 field filter 查询；API 查询不能截断多字节搜索词为错误字符，也不能将 hidden name 放入 FTS；搜索结果 total 仅可见集合，或省略 total。branch filter 基于授权边的可达集合，超预算提示缩小范围。

## 9. 双语亲属称谓引擎

### 9.1 设计边界

`packages/kinship` 是纯确定性计算库；输入仅为已授权图快照、A/B ID、规则版本和家庭覆盖，输出双向标准关系、日常称谓、拼音、解释和证据路径。Graph DTO 仅包含已授权字段及边，不将原始数据库对象交给算法。英文谱系和中文称谓分别从同一语义关系生成，而非翻译彼此。浏览器 Web Worker 负责计算，不占用 Cloudflare Worker CPU；不调用 LLM、远程中文词典或翻译服务。整个算法与视图布局解耦。

```mermaid
flowchart TD
  A[Authorised graph snapshot] --> N[Normalise and index]
  N --> B[Direct relations]
  N --> C[Biological ancestor index]
  N --> D[Adoptive / step / partner path search]
  B --> E[Evidence candidates]
  C --> E
  D --> E
  E --> F[Deduplicate and rank evidence]
  F --> G[Semantic relation descriptors]
  G --> ZH[Chinese rules and pinyin]
  G --> EN[English genealogy rules]
  ZH --> H[Apply family address overrides]
  EN --> H
  H --> I[Forward and reverse results]
```

### 9.2 图模型和接口

```ts
type RelationKind = 'biological'|'adoptive'|'step'|'guardian'|'unknown'|
  'partner'|'sibling_assertion';
type StepDirection = 'up'|'down'|'across';
interface GraphPerson {
  id:string;
  displayName:string;
  gender?:Gender;
  birthDate?:PartialDate;
  lifeStatus?:LifeStatus;
}
interface GraphArc {
  edgeId:string;
  from:string;
  to:string;
  kind:RelationKind;
  direction:StepDirection;
  status:string;
  certainty:'confirmed'|'reported'|'uncertain';
}
interface EvidencePath {
  personIds:readonly string[];
  steps:readonly GraphArc[];
  commonAncestorIds?:readonly string[];
  kind:'direct'|'blood'|'adoptive'|'step'|'affinal'|'historical'|'asserted'|'unknown';
}
type Certainty = 'confirmed'|'ambiguous'|'insufficient'|'unrelated_in_visible_graph'|'budget_exceeded';
interface Term { text:string; pinyin?:string; ruleId:string }
interface KinshipCandidate {
  relationKey:string; // versioned semantic key, not translated label
  standardZh:readonly Term[];
  standardEn:readonly Term[];
  everydayZh:readonly Term[];
  everydayEn:readonly Term[];
  customAddress?:{zh?:string;pinyin?:string;en?:string};
  explanation:{zh:string;en:string};
  evidence:readonly EvidencePath[];
  certainty:Certainty;
  notices:readonly string[];
}
interface KinshipDirection {
  candidates:readonly KinshipCandidate[];
  certainty:Certainty;
  complete:boolean;
  notices:readonly string[];
}
interface KinshipResult {
  forward:KinshipDirection;
  reverse:KinshipDirection;
  graphRevision:string;
  ruleVersion:string;
}
```

`GraphSnapshot` 含 people、parentEdges、partnerEdges、siblingAssertions、relativeOrder、overrides，及不透明 graph revision。编译后建 `Map<PersonId, GraphPerson>`、`parentsByChild`、`childrenByParent`、`partnersByPerson`、`assertionsByPerson`。每条 parent edge 形成 up/down 两个方向，partner/sibling 形成 across；不把两条方向边当两个事实。所有邻接项按类型、稳定 ID 排序，结果不依赖输入数组顺序。反向查询重新走规则引擎，不能简单使用 `reverse:true` 代替关系计算；可复用无方向证据，仍需重新计算称谓主体的性别、长幼、代数和家庭覆盖。

### 9.3 证据搜索算法（可执行设计）

#### A. 直系与同辈

A=B 返回 Self/自己；未找到 A/B 返回 `insufficient`（不透露私密 ID）。扫描直接 parent/partner/assertion 边，生成各类型候选，包括历史关系。兄弟姐妹由共同父母与断言计算，区别 full/half/unknown，见 §8.3；不能因为最近邻边是配偶就忽略血缘，亦不能把婚姻后的姻亲转成祖先。

#### B. 血缘祖先搜索

只沿 biological up 边计算血缘（historical biological 仍是生物关系，保留其证据状态）；从 A/B 各做祖先 BFS，记录节点最短深度和少量不同前驱证据，根节点深度为 0。对每一共同祖先 C，重建 A→C→B 证据，要求两分支除 C 外无共同节点；否则优先使用更近交会节点，防止自绕回。不能只保存单一 predecessor：双系共同祖先可能形成不同堂/表路径。按同一亲属语义和第一分支祖先对去重（同父母两位祖先支持同一个兄弟关系而非两个独立关系）；对不同分支、不同代数、不同血缘或姻亲类型保留有意义的候选。若祖先证据依赖 reported/uncertain，标注限制，不提升为 confirmed。对祖先深度 0/1 的分类优先于 cousin 公式。

```text
classifyBlood(m, n):            # m=A to C; n=B to C
  if m==0 and n==0: self
  if m==0: descendant(n)        # B is A's descendant
  if n==0: ancestor(m)          # B is A's ancestor
  if m==1 and n==1: sibling
  if m>=2 and n==1: aunt_or_uncle(great=m-2)
  if m==1 and n>=2: niece_or_nephew(great=n-2)
  otherwise: cousin(degree=min(m,n)-1, removal=abs(m-n),
                    generationOffset=m-n)
```

`generationOffset` 正值表示 B 相对 A 属更长辈一代（同共同祖先距离更短），负值为晚辈；英文 cousin removal 本身无方向，但中文和解释需方向。直系 `m=1` parent、`m=2` grandparent、`m>=3` great-*；反向对应 child/grandchild。中文远祖词不保证全覆盖，优先使用确切关系链及代数说明。

#### C. 社会亲属、姻亲和历史

分别计算 adoptive-only / biological+adoptive 合法亲子链，遇 adoptive 记录限定；不得归到纯 blood。step edge 或“父母的当前伴侣”可支持 step-parent（如该对象同时为已知亲生/养父母则不重复派生为 step）；反向 step-child 同理。当前/历史伴侣语义决定 in-law/former，widowed 不能机械标注 divorce。sibling assertion 可形成可信兄弟及其后续子女/伴侣关系；未知共同父母的断言不能推出不存在的祖先。对复杂路径采用有限状态 BFS（状态含类型、方向模式、是否历史、配偶桥数、是否不确定、是否已跨 assertion）；每路径维护 visited 防循环。只接受语义规则可证明的模式（例如 up→across sibling→down、partner→up、sibling→partner 等），不把任意跨多段配偶路径当有标准亲属称谓；不能映射时保留“可见关系路径”与限定说明。历史和非血缘路径不覆盖血缘候选。

#### D. 排序、确定性与预算

优先级按直接关系、可确认血缘/收养、当前继亲/姻亲、历史、未知路径；同类按 evidence confidence、语义长度、relationKey、路径 ID 排序，结果不代表家庭亲密程度。候选按 `relationKey + lineageSignature + qualifiers` 去重。默认每次查询累计展开 50,000 状态、每人每类别最多 4 条可代表路径、显示最多 8 个关系候选（工程初始预算）；达到限制标 `complete:false`/`budget_exceeded`，已有证据仍可展示，并允许用户继续以更大时间片计算。预算不是固定家谱深度上限；祖先索引遍历可持续分片，禁止将预算耗尽断言为无关系。普通情况目标 ≤500 ms；复杂查询 ≤2 s 或显示进度/取消。worker 按步骤 yield，主线程通过 taskId 忽略过期结果，取消时可 terminate worker。使用确定性工作量预算决定结果；wall clock 仅用于切片及取消，避免机器速度改变同一完整计算输出。

```text
resolvePair(snapshot, a, b, policy):
  graph = compileOrReuse(snapshot)
  forward = resolveDirection(graph, a, b, policy)
  reverse = resolveDirection(graph, b, a, policy)
  return {forward, reverse, ruleVersion, graphRevision}
```

复杂度：建索引 O(V+E)，一次普通祖先 BFS O(V+E)；路径重建、多前驱与语义状态空间有上界，最坏简单路径数指数增长，不能宣称所有路径 O(V+E)。缓存祖先索引（LRU，建议 64 个中心/查询人物或 16 MiB 上限），用 graphRevision + policyVersion + ruleVersion + role + from/to 为 key。图更新、角色变化、权限撤销、日期/自定义称谓改变时失效。

### 9.4 中文规则设计

先将证据规范化为 semantic descriptors（generation、lineage、gender、relativeAge、blood/adoptive/step、partnerStatus、siblingDegree）。父系/母系是已授权语义，不按父母节点排列或姓名猜测。`relationship.js` 只作为候选规则 adapter，锁定经 MIT 审查的版本，输入由本地证据转换为该库支持的规范关系链。不能把用户故事、任意自由文本或完整人物资料传入该库；性别未知不能被默认 male，若 adapter 只支持二值就分别枚举合法输入并合并候选或直接回退中性说明。库输出以可验证规则/人工词典检查，不直接当权威真值；尤其婚姻、收养、同性伴侣、半血缘、历史关系由自有 qualifiers 处理。

| 关系链（A→B） | 需要的证据 | 标准/常用结果 |
| --- | --- | --- |
| father | B 男且父子关系成立 | 父亲 / 爸爸（fù qīn / bà ba） |
| mother | B 女且亲子关系成立 | 母亲 / 妈妈（mǔ qīn / mā ma） |
| father→father | 父系、男性祖父 | 祖父 / 爷爷（zǔ fù / yé ye） |
| mother→father | 母系、男性外祖父 | 外祖父 / 外公（wài zǔ fù / wài gōng） |
| father→older brother | 已证长幼 | 伯父 / 伯伯（bó fù / bó bo） |
| father→younger brother | 已证长幼 | 叔父 / 叔叔（shū fù / shū shu） |
| father→brother（unknown age） | 无法确定年龄 | 伯父或叔父；给原因 |
| father→sister | 已证父系 | 姑母 / 姑姑（gū mǔ / gū gu） |
| mother→brother | 已证母系 | 舅父 / 舅舅（jiù fù / jiù jiu） |
| mother→sister | 已证母系 | 姨母 / 阿姨（yí mǔ / ā yí） |
| father→brother→older daughter | 长幼、堂亲链成立 | 堂姐（táng jiě） |
| father→sister→younger son | 长幼、表亲链成立 | 表弟（biǎo dì） |
| father→female biao cousin | 父亲的表亲链 | 表姑 / 表姑妈（biǎo gū / biǎo gū mā） |
| spouse→mother | 婚姻及称呼者语义 | 岳母/婆婆等；证据不足时配偶的母亲 |
| unknown gender parent | 性别不可用 | 父母 / 家长（依已知关系说明） |

词典按 `ruleId`（例如 `zh.paternal.uncle.elder`）维护标准词、常见别称、口语建议、带声调拼音、适用条件及来源/文化审核状态。中文规则不宣称所有地方称谓一致。英文以独立关系 key 生成，例如 `Paternal uncle (father's elder brother)`、`First cousin once removed`，日常称呼可能为 Uncle/Auntie + Name，但不自动朗读真实名字。中文/英文称谓模板中可选的 Name 只在本地可见 UI 展示。

### 9.5 覆盖优先级、路径及发音

`kinship_overrides.scope=pair` 的 A→B 优先于 `scope=type` relationKey；两个方向分别设置。覆盖不改变 `standardZh/En`、evidence 或 certainty，显示“我们家这样叫 / In our family”。type scope 使用版本稳定语义 key，规则升级需迁移或保留 deprecated key。若只知道别称而不知关系，允许 Admin 编辑保存但 Viewer 不将其作为隐藏关系证据。解释用 i18n 模板和授权姓名/节点，未知信息不硬编码称谓。Web Speech API 详见 §11.4。

### 9.6 Golden fixtures 与算法验收

`fixtures/kinship/cases/*.json` 每个 fixture 含 graph、query、expected semantic keys、标准词、可接受别称、反向、certainty、path ids 与规则版本。至少 200 个有方向案例，单测分别验证 A→B 和 B→A；以下为最小类目（扩展用例交付于 Phase 2）：

| Case | 正向 | 反向/额外断言 |
| --- | --- | --- |
| K01 | 女儿→爸爸 Father | 女儿 Daughter |
| K02 | 儿子→妈妈 Mum/Mother | 儿子 Son |
| K03 | 孙辈→爷爷 Paternal grandfather | 孙子/孙女或孙辈 |
| K04 | 孩子→外婆 Maternal grandmother | 外孙/外孙女 |
| K05 | 父亲哥哥→伯父（以孩子为主体） | 侄子/侄女；英语 Uncle/Nephew/Niece |
| K06 | 父亲弟弟→叔叔 | 长幼反向验证 |
| K07 | 父亲兄弟年龄缺失 | 伯/叔候选，非确定 |
| K08 | 母亲弟弟→舅舅 | 外甥女等 |
| K09 | 父亲姐妹→姑姑 | 侄女等 |
| K10 | 母亲姐妹→姨妈 | 外甥/外甥女 |
| K11 | 父亲兄弟年长女儿→堂姐 | 堂弟/堂妹（依性别） |
| K12 | 母亲姐妹年幼儿子→表弟 | 表哥/表姐（依性别） |
| K13 | 女儿→父亲表姐：表姑 | 英文双方 first cousin once removed；中文反向按路径/习惯 |
| K14 | m=3,n=3 | second cousin，不是 first cousin |
| K15 | m=3,n=2 | first cousin once removed；方向说明 |
| K16 | 一位共同生父母，另一位未知 | sibling degree unknown |
| K17 | 另一父母明确不同 | half-sibling |
| K18 | adoptive parent | 养父母/养子女，不是 genetic |
| K19 | 继母 | 继子女；若同时为亲生父母不重复 |
| K20 | 同性伴侣/未知性别 | partner / spouse，不猜 husband/wife |
| K21 | 前配偶 | former spouse，非 current |
| K22 | 同人 | 自己 / Self |
| K23 | 无路径 / 隐藏路径 | 相同外部语义，不泄露隐藏边 |
| K24 | 有血缘和婚姻两条路径 | 保留不同证据，不混为一类 |
| K25 | 预算耗尽、取消 | incomplete 或 cancelled，非 unrelated |
| K26 | 不完整日期重叠 | 不猜长幼 |
| K27 | 定向自定义称呼 | 只影响指定方向；标准词不变 |
| K28 | 同一图输入边随机排序 | 完整结果稳定 |
| K29 | 祖先共同两父母/谱系坍缩 | 不重复虚假关系；独立谱系可区分 |
| K30 | viewer 私密日期/收养关系 | 输出与完全删除该信息后的图等价 |

属性测试：随机 DAG + partner cycles 不挂死；任何 evidence path 边均存在且方向正确；路径无重复节点；英文 cousin degree/removal 对称（方向 offset 相反）；输入 permutation invariant；所有 hidden fields/edges 进行变形对比；任何 confirmed 结果至少有一条符合语义的证据路径（Self 除外）。规则变更需更新 version、golden diff、文化审查与 regression，不通过删除 fixture 提升覆盖率。

## 10. 前端架构及家谱可视化

### 10.1 App Shell、路由与状态

React SPA 路由与 PRD §6 一致。`AuthProvider` 启动先验证 `/auth/session`；状态 `checking/anonymous/authenticated/expired/error`，checking 不渲染家庭内容。`RequireRole` 只控制体验，API 仍权威。页面模块 lazy import；登录 bundle 不加载图谱、GEDCOM、ZIP 等大库。默认路径 `/` 概览、`/tree` 家谱、`/people` 列表、`/people/:id` 详情、`/relationships` 称谓查询、`/stories`/详情、`/events`、`/admin/*`。登录后 `returnTo` 只允许本站合法相对路径，拒绝 `//`、反斜线、外部 URL、控制字符和开放重定向。生产 HTML title 登录前只显示 FamilyRoots。

| 状态域 | 存放 | 更新规则 |
| --- | --- | --- |
| Session/role/CSRF | Auth context 内存 | login/logout/expiry/revalidation；不持久化 |
| server DTO | TanStack Query memory | key 绑定 session epoch/role/revision；写入成功后 invalidate；401 全清 |
| graph snapshot/search index | 专用 GraphStore + Web Worker | 按 revision 加载、合并前校验完整性；失效取消旧计算 |
| focus/layout/selected A/B | 组件或 context | A/B 选择与 focus 独立；focus ID 可本地保存，A/B 不持久化 |
| locale/theme/density | preferences | localStorage 仅非敏感值/不透明 focus ID，键名前缀版本化 |
| admin forms | 局部状态 | 保存前校验、未保存导航提示；冲突展示 diff |
| import/export job | 服务端 job + 内存状态 | 重载后重新选择文件/验证 manifest 恢复，不在浏览器持久化私人数据 |

前端 `ApiClient` 统一处理 401、CSRF、限流、AbortSignal、错误 i18n，默认 `credentials:'same-origin'`、no-store。普通 GET 有限重试，写入只用原 idempotency key，失败不乐观显示已保存；媒体请求使用带同源 Cookie 的 `fetch`/img（授权 link context）。避免请求 waterfall：首屏 session 后并行 settings、首页摘要或局部 tree；完整图后台分批加载，未完成时明确“加载关系中”，不可误报无关系。

### 10.2 视图数据模型

领域图与显示图分离：`LayoutNode { displayId, personId?, type:'person'|'union'|'group'|'reference', x,y,width,height }`，`LayoutEdge { id, sourceDisplayId,targetDisplayId, semanticKind, labels, relationIds }`。同一人物可以因不同家族分支多次显示，但共享稳定 personId；重复节点有跳转/定位标志，union 是布局辅助节点不是实际人物/婚姻事实。不能因为布局把配偶放在同一行就自动创建血缘。

垂直图以 focus 为起点，向祖先和后代各默认两代展开（可调整），保留配偶和近亲；按 family union 建辅助节点，父母与子女分层，ELK layered 方向 DOWN，排序稳定（明确长幼优先，未知按名称/ID仅布局，不表达年龄）。父母不完整的单亲边直接连接；多婚姻、收养、跨分支关系使用不同线型和图例；复杂交叉无法平面化时允许重复引用节点。不要强制把整个 connected component 一次渲染。断开家族从列表或搜索切换，不自动补边。

人物中心图以 focus 为中心，先呈现父母、伴侣、子女、兄弟姐妹分组，按需展开。可使用同一 React Flow canvas 的分组布局或独立 radial adapter；移动端默认提供完整人物列表，可切换图谱；键盘和屏幕阅读器的结构化列表提供等价关系查询及添加入口。图谱控件：fit view、reset、zoom +/-、pan、展开折叠、切换视图、Compact/Detailed、focus selector、选择 A/B、详情 drawer。避免只用 hover；触控不要求精确拖拽，按钮可替代手势。

### 10.3 Layout adapter

```ts
interface LayoutRequest {
  taskId:string;
  graphRevision:string;
  focusId:string;
  mode:'vertical'|'person-centred';
  density:'compact'|'detailed';
  expanded:readonly string[];
  ancestorDepth:number;
  descendantDepth:number;
}
interface LayoutResult {
  taskId:string; graphRevision:string;
  nodes:readonly LayoutNode[]; edges:readonly LayoutEdge[];
  omittedBranches:readonly string[];
  width:number; height:number;
}
```

图谱布局在 Web Worker 中执行（ELK 是否支持所需 bundling/Worker 方式 Phase 1 验证），主线程保留交互，任务 id + revision 丢弃 stale 结果；在 branch expand 时尽量保持 focus 位置。初始渲染预算建议 ≤150 个 DOM 人物节点，扩大按视口裁剪和分组逐步呈现；不是家谱总人数/代数限制。卡片头像使用懒加载、固定尺寸、中性 placeholder，Compact 显示姓名/头像/简短称谓；Detailed 显示授权出生年、年龄、相对称谓、状态。中心人物自身显示自己；称谓计算异步，未完成显示 skeleton，不阻塞布局。对高密度标签设可访问完整文本、避免截断关键关系。

### 10.4 家谱 PNG、SVG、打印及 PDF

从已授权 LayoutSnapshot 生成独立 ExportScene（节点、边、字号、可见媒体），不直接抓取整页 DOM/浏览器屏幕；SVG 用 DOM/安全 serializer 创建白名单元素，文本使用 textContent 转义，头像仅授权 JPEG/PNG/WebP data URI，无外链、script、foreignObject、事件属性或私密 metadata。导出预览说明范围/角色；下载文件名使用 `familyroots-tree-YYYY-MM-DD`，不含真实姓名默认。PNG 使用同源 SVG rasterise/canvas，检测 canvas 像素上限（建议 ≤16 megapixels，按浏览器实际能力），过大时提供局部或分区导出；不能默默省略节点。Safari 若 SVG rasterise 或 WebP 支持有差异，转 PNG 或采用独立 Canvas 绘制 adapter，真机验收。

打印使用独立 print view 和 `@media print`，浅色背景、图例、可分页分支及授权快照；调用 `window.print()`，PDF 由浏览器/系统打印流程保存，不构建服务端 PDF 功能。图导出前重新验证 session/revision；长导出完成前再次核对，失败取消保存并提示刷新。已下载文件不受服务器后续授权控制。

## 11. 国际化、主题及可访问性

### 11.1 i18n

`packages/i18n/{zh-CN,en-GB}/` 按 namespace 分 auth、common、people、tree、kinship、events、stories、admin、errors。界面单语言；称谓查询并列中文、拼音、英文和双语解释。所有正式字符串（aria-label、toast、空/错误、图例、打印、备份预览）以稳定 key 管理；CI-free 本地 `pnpm verify` 检查 key 集合、插值变量和 plural forms 一致。用户输入不自动翻译，缺某语言时显示原文及标签；中文优先中文姓名，否则英文姓名，英文反之。`Intl.DateTimeFormat`/`Intl.NumberFormat`/`Intl.Collator` 格式化；日期不完整按精度模板而非制造 Date；语言偏好顺序显式设备设置 > 浏览器匹配 zh/en > en-GB。`document.documentElement.lang` 与界面同步，双语局部 `lang` 标注。

### 11.2 Design system（拟定）

儿童教育风但不游戏化：树叶/根系插画、友好 rounded cards、可辨识 icon+文字、轻量动效。Tailwind semantic tokens 如 `--surface`、`--text`、`--muted`、`--primary`、`--focus`、`--edge-biological`、`--edge-social`、`--danger`，Light/Dark 两套主题；不以性别绑定颜色。默认 System 跟随 `prefers-color-scheme`，用户可切换；入口脚本读取非敏感偏好并与 CSP 一致（本地外部 JS 或 hash），减少主题闪烁。字体使用系统 CJK fallback/经许可随包字体，不加载外部字体 CDN。正式品牌色和插画另行确认。

### 11.3 响应式与可访问性

| Width（CSS px） | 行为 |
| --- | --- |
| 320–639 | 单列，底部少量导航，列表优先，详情全页或 sheet，称谓双语上下排列 |
| 640–1023 | 平板单双列自适应，图谱独立 viewport，横竖屏切换 |
| ≥1024 | 导航及图谱/详情并列，宽屏正文限宽 |

WCAG 2.2 AA 为目标：普通文字对比至少 4.5:1、大字 3:1，非文本可操作组件对比 3:1；关键触控按钮建议 44×44 CSS px；可见 focus、Tab 顺序、dialog focus trap/归还、错误 `aria-describedby`、异步提示 live region，键盘完成登录、搜索、选择 A/B、查看详情、保存与取消；支持 200% zoom、320 px reflow，二维图独立滚动不使整页溢出。动画 `prefers-reduced-motion`，不自动播放声音。测试 NVDA/VoiceOver 等真实辅助技术的核心流程，axe 不能替代人工检查。[T12]

### 11.4 Web Speech API

检测 `window.speechSynthesis`、`SpeechSynthesisUtterance`、`getVoices()`/`voiceschanged`，只选 `localService===true` 且语言匹配 zh-CN 或 en-GB（可退到同语言本地语音并标明口音）；无本地声音则显示不可用提示、保留拼音和文字。只在显式点击后朗读称谓词或短的通用关系解释（不包含真实姓名、故事、私密字段），`utterance.lang` 与 `voice` 一致；重复播放先 cancel，切页/登出/隐藏时停止。不能假设设备均安装中文/英式语音；不默认发送到远程 TTS。[T11] 单测 mock voice list，真机测试 iOS Safari、Android Chrome、桌面 Firefox/Chrome/Safari；语音不可用的降级也必须通过。

## 12. 家庭媒体与对象存储

### 12.1 存储结构与处理

R2 bucket 私有，关闭 public r2.dev / public custom domain；不发长期可公开 presigned URL。物理 key `objects/<random-uuid>`（无姓名、原文件名、族名）；D1 `physical_objects` 为物理真值索引，逻辑 media 按 generation 隔离。文件不可原位改写：更新图片创建新对象，旧对象仍可被历史或回收站引用，清理由引用检查决定。复制 generation 时可以复用同一不可变物理对象并计量一次；新导入不信任原 key，按文件 hash 校验后生成新 object_id；跨 generation 不公开访问路径。缩略图同样为独立物理对象，权限及删除策略与原文件一致。

格式：JPEG/PNG/WebP/PDF（最低支持），HEIC 提示转换，不上传 SVG/HTML/视频/音频。前端使用 createImageBitmap 或 HTMLImageElement + canvas（特性检测）重编码、旋转方向、预览：头像 512px，照片 2048px，目标平均 ≤1 MB；图片输入 ≤15 MB、PDF ≤25 MB（PRD 拟定），限制解码像素（默认 40MP）和处理并发。浏览器重编码清 EXIF/GPS；保留原始扫描件时明确 metadata 风险、默认 Admin-only，不向 Viewer 暴露原件 metadata。不能声称仅重编码即可证明任意上传都无 metadata，服务端独立校验：文件签名及图片尺寸/容器结构、允许 MIME、禁止 SVG/HTML/polyglot 风险；Viewer 只允许经过验证的安全派生图像，PDF 仅显式授权下载附件。对 PNG/JPEG/WebP 的 metadata chunk/segment 实施可验证白名单策略（拒绝或剥离 EXIF、XMP、文本等非必要 metadata），不依赖客户端声明；分块处理 CPU 超标必须调整实现并验证，不允许未验证即公开。

### 12.2 上传状态机及配额

```mermaid
stateDiagram-v2
  [*] --> reserved
  reserved --> uploading
  uploading --> stored: R2 put succeeded + checksum verified
  uploading --> failed: interrupted or invalid
  stored --> ready: D1 finalise + audit
  reserved --> cancelled
  failed --> uploading: retry with same reservation
  stored --> deleting: cancelled / expired without reference
  cancelled --> deleting
  ready --> soft_deleted: logical delete
  soft_deleted --> ready: restore
  soft_deleted --> deleting: authorised purge, no references
  deleting --> deleted: R2 delete confirmed
```

上图是跨物理对象、逻辑媒体和 reservation 的工作流；各表只保存自己的合法状态，不将 soft_deleted 写入 physical state。

1. Admin 提交元数据（size、mime、expected SHA-256、purpose、关联及 visibility）。API 校验权限、目标版本、文件限额和应用预算，D1 原子 reservation：`reserved+committed+expectedBytes<=effectiveQuota`（在 SQL guard 中中止，而非仅读后检查）。创建随机 object_id、uploadId、TTL（建议 24h）。
2. 客户端按 reservation `PUT` binary，同源 CSRF。Worker 确认 owner generation/job、状态、auth epoch、大小、签名；限制流实际读取字节；使用 R2 `put` with conditional create（不存在才写），禁止覆盖同 key；Hash 使用平台原生摘要/可验证 R2 checksum，分块或流式验证 SHA-256。Cloudflare `DigestStream` 可计算流式哈希，但不代表大文件能在 10ms CPU 内处理，必须实测。[T5][T7] 只有大小、hash 和内容验证通过才标为 stored。若 R2 put 已成但 Worker 崩溃，retry HEAD 核对对象、验证状态及 checksum；无法可信恢复验证时隔离并清理重传。
3. Finalise 再次验证权限、对象 metadata 和关联；普通 upload 用 §5 guard，job upload 用 staging guard。D1 原子创建 logical media、link、审计，将 reserved 转 committed。若 R2 已成功但 D1 失败，保持 stored/pending 并提供 retry；不重复计费/增加配额。finalise 幂等。
4. 取消/失败不直接释放可能仍存在的物理对象预算；清理确认 R2 对象已删除或确实不存在后才释放 reserved/committed。避免重复 cleanup：物理 state CAS 到 deleting，确认所有 generation、回收站、允许保留的历史均无引用且没有上传正在进行，再 R2 delete；最后 D1 标记 deleted。崩溃可安全重试。

```mermaid
sequenceDiagram
  participant UI as Admin browser
  participant API as Worker
  participant DB as D1
  participant R2 as R2
  UI->>API: POST /media (metadata + hash)
  API->>DB: Reserve bytes atomically
  API-->>UI: uploadId
  UI->>API: PUT /media/uploads/:id/content
  API->>R2: Conditional immutable put
  R2-->>API: Stored object metadata
  API->>DB: Mark stored after validation
  UI->>API: POST /finalise
  API->>DB: Guard, media/link/audit, commit quota
  API-->>UI: ready MediaDto
```

单文件上限低于平台请求体上限时优先单次流式 PUT；如 Free CPU 或网络稳定性不满足，以 ≤5–8 MiB 等经测试分片处理，R2 multipart 除末片最小 5 MiB（具体约束见 [T7]），multipart 每片、uploadId、etag 受服务端 reservation 约束，完成后核对完整文件哈希。不能把 multipart ETag 当 SHA-256。PDF/图片完整 hash 如不能在 Free CPU 内验证，需要验证可行的分段摘要协议或平台校验能力，Phase 1 阻断项，不悄悄改成只信任客户端 hash。

### 12.3 文件访问及删除

`GET /media/:id?linkId=...` 在同一授权上下文校验 media ready、physical stored、link active、关联资源未删、media 和 link visibility、字段授权（如 avatar）及父资源可见性。Viewer 必须提供或由服务端解析有效可见 link，禁止仅凭已知物理 key 或 media ID 取文件；Admin 可通过单独管理/备份路由访问允许保留的孤立或软删对象。R2 从不直接公开。安全响应 `Content-Type` 固定为已验证 MIME，`X-Content-Type-Options: nosniff`，图片 inline，PDF `Content-Disposition: attachment`（安全 UTF-8 文件名，剥离 CR/LF/路径及控制字符），`Cache-Control: private, no-store`。支持 HEAD/单 Range（验证 206/416，拒绝多 range，不必为图片启用），流式返回 `object.body`，不整体 buffer。未授权统一 404。文件替换使用新逻辑链接/版本；删除 link 不删除其他引用，软删除 media 使其不出现在普通浏览；历史媒体恢复必须确认物理对象仍存在。审计记录对象 ID/hash 和元数据，不内嵌文件内容。手动 reconcile 分页核查 R2 list/HEAD 与 D1，先报告再显式清理，不自动删除无法识别的对象；私密删除另见 §14。

## 13. 事件、时间轴及家庭故事

### 13.1 Event service

事件类型 `birth/death/marriage/separation/migration/graduation/achievement/gathering/custom`，可有多人物、双语标题描述、日期精度、文本地点和 visibility。事件与人物事实的关系用 `source_kind/source_ref` 标识。出生/死亡事件由 person 字段动态派生，婚姻事件由 partner start date 等派生；用户手工事件不自动覆盖事实字段，若标注为同一事实，提供同步更新确认并在同一 batch 写入。禁止通过重复添加制造两个相同提醒。事件列表按 dateBounds 可比较的日期排序（同日期按 stable id），unknown 单独展示；删除人物时关联保持但不展示无有效参与者的依赖项（允许独立故事/事件的规则须明确），恢复重新检查。

Upcoming 以家庭时区的 `todayLocal` 为输入，默认 30 天，可选 7/30/90；包含当前日至 today+days-1 的未来事件及年度重复生日、婚姻、死亡纪念。生日 `exact/month_day` 可提醒；只有 year/month 不提醒；非闰年 2/29 归 2/28 并显示说明；跨年比较用 LocalDate，不用 UTC 毫秒加天数（DST）。未知/私密出生日期不生成提醒，未知年份不展示年龄；已故人物不生成普通在世生日提醒（可选择死亡纪念，拟定规则）。只做应用内展示，无邮件、短信、Push 或定时任务。

```text
for each authorised recurrence:
  for y in years intersecting [today, end]:
    day = localAnniversary(y, month, day, leapPolicy)
    if today <= day <= end:
      emit with stable source key, visible label and optional authorised age
sort by local day, source priority, id; deduplicate same source fact
```

### 13.2 Story service

故事支持中英文标题/Markdown、日期、封面、照片及附件，关联零到多个家庭成员。保存原始 Markdown（禁止自动翻译），使用 `react-markdown` + 明确允许的 AST 节点（拟定）而非 `dangerouslySetInnerHTML`，不启用 raw HTML；链接仅 http/https 或已验证本站路由，`rel=noopener noreferrer`、`Referrer-Policy: no-referrer`；内部图片使用 `media:<uuid>` 语法，例如 `![说明](media:...)`，renderer 查授权 media/link，不把原始 URL 直接赋给 src。拒绝 `javascript:`、`data:`、`file:`、iframe、HTML、外部图片加载；Markdown 预览与阅读共用 sanitizer。服务器验证文档 AST 中内部引用可见性/同 generation，限制字符/节点深度，渲染时再次核对。Viewer 看不到私密故事或无权限媒体引用的 caption/alt（输出通用占位或省略）。关联人物已删或不可见不生成链接。编辑用 version guard + audit；恢复按 §14。故事全文搜索不属于必须范围，已确认标题、日期及关联人物筛选足够。

## 14. 审计、回收站及永久删除

### 14.1 Audit design

每次业务 mutation 生成 `audit_log`（before/after 结构化快照或可逆 diff、resource、actor_role=admin、timestamp、batch_id、origin=local），与 D1 业务修改在同一个 batch。操作人不声称是真实个人。大批导入记录汇总和导入来源，按资源或分批可追溯；防止整库 before/after 进入一个 2 MB 行。审计快照严格按业务字段白名单，不含秘密、Cookie、IP、Cloudflare 资源 key；可能含私密字段，仅 Admin 可读。结构化 `audit_subjects` 索引关联人物和涉及的边，便于隐私清理。历史的媒体引用也必须显式记录（`audit_media_refs` 可作为 §4 的附加关联表，FK audit/physical object），避免 purge 删除仍可回退的文件。业务变更不能直接修改 audit；保留期清理和隐私删除走受控维护流程并留下最小元数据。

回退旧版本不是直接覆盖：生成 preview（当前 vs 历史）、显示依赖、要求 If-Match 与 A*，恢复前重新运行 schema、图循环、媒体 ready、可见性及版本校验，写新的审计。若历史已 redacted、依赖永久删除或版本冲突，拒绝并提示可人工修正；不得还原已被隐私删除的内容。

### 14.2 软删除及恢复

`deleted_at`、`trash_entries`、`delete_batch_id` 在同一 mutation。删除人物前 impact 显示关联，保留其 parent/partner/sibling/event/story/media 引用但普通 API 排除失效端点；不级联软删其他人物。关联对象的独立删除状态不因人物恢复而复活；恢复时只恢复指定对象及由同 delete_batch 受控失活的附属项。关系恢复需检查端点、重复、DAG；事件/故事/media restore 检查引用和可见性。回收站默认 30 天、日志默认 90 天，过期表示可清理，不代表自动删除。Admin 手工清理，分批可取消；无 Cron 自动备份。

### 14.3 永久删除及隐私删除

永久删除要求 Admin re-confirm、二次确认影响、在维护 job 下分批处理，先断开可见数据再清物理。检查其他 generation、retired/staging、日志引用、附件引用、override、nickname、事件/故事关联等；只删除指定对象及合法依赖，不删除其他亲属。对 audit_subjects 命中的快照执行结构化 redaction，保留 action/timestamp 等最低元数据；自由文本可能包含同一人的信息（故事、caption 等），自动匹配不能保证找到所有，提供管理员审查提示，必要时整条历史快照删除。物理对象无任何合法引用后删除，失败记 pending purge，不显示已永久清除。退役 generation 不得被永久当备份存放；正常恢复成功后提供清理，隐私删除必须覆盖其可安全访问的历史 generation。已下载备份/截图、平台 D1 Time Travel（免费 7 天）、Cloudflare 自有保留窗口不受应用完全控制，文档明确不可承诺立即无痕删除。D1 资源保留说明见 [T4]。

## 15. 数据交换及完整备份

### 15.1 统一业务交换模型

`packages/exchange` 定义独立 `backupFormatVersion=1`，与 `dbSchemaVersion` 和 `appVersion` 区分。导出 logical ID、业务内容及当前可恢复历史，不导出 generation 内部 UUID、物理 R2 key、session、Secrets、auth epoch、限流、idempotency、upload reservations、import job、quota 实时计数和安全日志。软删对象、回收站、可保留业务审计、可恢复媒体、visibility、设置完整纳入；历史引用的媒体也需包含，否则预览必须报告无法恢复且不能标 full backup。用户可下载数据-only JSON/CSV，但 UI 明确无媒体内容。完整备份无自动任务，管理员显式触发。

推荐 manifest：

```json
{
  "format":"familyroots-backup",
  "formatVersion":1,
  "appVersion":"1.0.0",
  "dataSchemaVersion":1,
  "backupId":"10000000-0000-4000-8000-000000000099",
  "createdAt":"2026-12-14T10:00:00Z",
  "encoding":"json",
  "scope":"full",
  "sections":[{"name":"people","rows":1000}],
  "entries":[{"path":"data.json","bytes":1234,"sha256":"<64 lowercase hex characters>"}],
  "media":[{"id":"<uuid>","path":"media/<uuid>.jpg","bytes":1234,"sha256":"<64 lowercase hex characters>"}],
  "archive":{"kind":"single-zip","parts":1}
}
```

此 JSON 为字段示例（占位 hash/ID 非有效文件）。正式 manifest 记录每一个必要 entry、大小、SHA-256、实体数量、逻辑 media→文件映射（允许多个 media 引用同一文件）、所有分卷编号及全局 backupId；manifest 本身不包含自己的 hash 以免循环，导入验证每项与外部文件匹配。checksum 检测损坏，不证明来源可信，所有导入仍按不可信数据校验。归档禁止放真实域名、账户 ID、访问密钥。下载前提示备份含私人信息、需要自行安全保存/加密；不把备份自动上传到外部服务。

### 15.2 JSON 与 CSV 格式

JSON `data.json` 对象按 section 分组：settings、people、person_names、parent_edges、partner_edges、sibling_assertions、relative_order、field_visibility、events、event_people、stories、story_people、media、media_links、kinship_overrides、audit_log、audit_subjects、audit_media_refs、trash_entries。完整数据 schema 由 Zod/JSON Schema 描述、版本化；稳定 ID、日期结构保留、JSON UTF-8。大数据以流式生成数组或分片（manifest sections 支持 `data/people-0001.json` 等），避免一次全内存，禁止把巨大 D1 原始 SQL dump 当业务备份。

CSV 使用相同 section 多表 `tables/<section>.csv`，每表明确列和顺序、UTF-8、RFC 4180 引号/CRLF 规则（接受 LF），无损 Unicode。ID 与关联关系不变，日期对象和多值字段按 canonical JSON 编码。机器备份定义可逆的 typed-cell 编码：NULL 使用 `N:`，所有非 NULL 文本/标量/JSON 使用 `V:` + 对应 schema 的原始值（字符串原样，数值十进制，布尔 `true/false`，JSON canonical）。空字符串是 `V:`，不是 NULL；用户原始 `N:`、`V:`、单引号等仍无损。所有数据 cell 以 N/V 字母开头，避免 spreadsheet 公式执行及日期/数字自动转换。用户可读批量模板另提供普通表头和文本数据格式，公式风险值用独立 escape marker/规则（如 `T:` 前缀且 schema 标注），导入 UI 明确模式，不擅自剥离单引号。CSV manifest 指定 `cellCodec=fr-v1`，不混用第三方 CSV。提供单表 people/relations 模板及字段字典，批量导入支持用户编辑后的普通 CSV（解析为纯文字，禁止公式执行；导出再次安全编码）。

| 表例 | 字段示例 | 原始值及编码 |
| --- | --- | --- |
| people.csv | id,name_zh,birth_date_json | UUID→V:uuid；空姓名→V:；缺姓名→N:；日期 JSON→V:{...} |
| parent_edges.csv | id,parent_id,child_id,kind,visibility | 同 ID 关系；kind=V:adoptive |
| field_visibility.csv | resource_type,resource_id,field_key,visibility | 明确原字段与可见性 |
| media.csv / media_links.csv | id,archive_path,sha256,resource_id,... | 逻辑 ID、哈希，不含 R2 key |

JSON/CSV 完整备份目标语义等价；测试包含 `=SUM(...)`、`+`、`-`、`@`、tab、CR/LF、emoji、中文、空值、真实引号及超长文本往返。可直接在 Excel/LibreOffice 打开机器 CSV（显示 V:/N: 前缀），无需安装 Excel 或依赖 XLSX；易编辑模板单独提供，完整性以机器格式为准。

### 15.3 GEDCOM 5.5.1 / 7.0

按标准版本分别解析，UTF-8 必须支持；5.5.1 的 ANSEL 等其他编码无法可靠支持时给出编码转换说明，不猜测乱码。文本解析按 level/tag/xref/value 建 record tree，处理多行 `CONC/CONT`、版本特定 escaping、非法层级、重复 xref、引用先后顺序；限制深度、记录长度、数量和工作时间（分批而非固定家谱人数上限）。HEAD/GEDC/VERS 校验，TRLR 完整性检查；不执行嵌入内容或访问远程 OBJE/FILE。使用 [T9] 正式规格，版本行为不共用未经验证的映射。

| GEDCOM | FamilyRoots | 边界 |
| --- | --- | --- |
| INDI / NAME / GIVN / SURN | people、surname、可用名字 | 保留 Unicode；多个名字不无声丢弃，报告映射 |
| SEX | gender 映射/unknown | GEDCOM 7 SEX 表示出生时生理性别，不等同用户 gender identity；未知/其他或不适合映射时保留损失报告，不伪造性别 |
| BIRT / DEAT DATE/PLAC | PartialDate、出生/去世状态 | ABT/BEF/AFT/BET/FROM/TO 等支持可表达区间；无法可靠归一化保留 original，报告限制；不自动将无 DEAT 认定在世 |
| FAM HUSB/WIFE / FAMS | partner/family evidence | 角色不是可靠性别证据；不能凭 FAM 断言婚姻，依据 MARR 等证据和版本语义 |
| FAMC / CHIL / PEDI / ADOP | parent_edges biological/adoptive/unknown | 分清单方收养和共同收养；无法确认亲子类型时 unknown，不默认生物血缘 |
| MARR / DIV / related dates | partner status/date/event | 保留历史与多段关系；无法表达部分报告 |
| OBJE/NOTE/其他扩展 | 支持明确的核心映射或损失报告 | 不拉取外部文件；完整故事/自定义称谓/私密字段/审计通过 JSON/CSV 备份 |

导出生成稳定 XREF 映射表，FAM 合成只为交换结构，不更改内部 graph。5.5.1 及 7.0 分别序列化，检查目标标准对家庭组合、性别和 PEDI/ADOP 的表达能力。7.0 不能由 HUSB/WIFE 推断性别；5.5.1 对一些家庭表示有局限，无法无歧义表达时跳过并在 loss report 逐条列出，禁止为了通过导出而伪造传统婚姻或父母身份。核心往返比较实际可表达的人物、日期、关系与状态，不要求自定义字段无损。新导入 GEDCOM 默认敏感字段 Admin-only，导入预览允许调整；导出仅 Admin，提醒私密字段可能进入外部软件。

### 15.4 归档及大文件下载设计

浏览器 Web Worker 使用经审查支持流式 ZIP 的库（如 zip.js，待 Phase 1 验证），不在 Cloudflare Worker 内压缩完整 ZIP。Export coordinator 读取 `/manifest` 固定 generation/data_revision，分批获取每 section 及媒体，逐条/流式写 archive；每页/文件读取都检查 revision，媒体不可变且再次核对 hash，最后 `/exports/verify` 核对同一 revision 和覆盖清单才标记有效完成。若编辑发生，立即停止并提示重试，绝不将混合快照称成功；输出的残缺文件不含最终有效 manifest 或明确标 incomplete。无需长时间锁定家庭普通浏览；大备份用户可主动选择暂停编辑（同一受控维护锁）减少重试。

单 ZIP 优先：支持 File System Access API 的浏览器经用户授权写文件流；Firefox/Safari 等不依赖该 API，使用有界 Blob 归档并下载。大于安全内存预算时提供多卷独立 ZIP（拟定扩展）：同一 backupId、`manifest.json` 主清单与各 `part-0001.zip` 等独立压缩包；每卷包含 part manifest、文件列表及 hash，最终主 manifest 记录全部分卷及条目；只有全部分卷通过校验才是完整备份。建议默认每卷 32–64 MiB，经设备测试调节，媒体不得被静默丢弃；浏览器要求用户显式保存每卷。若用户设备无法处理，明确引导桌面浏览器；普通兼容浏览器仍应支持完整小/中规模备份。分卷是运输容器技术补充，不改变 JSON/CSV 数据语义；GA 前验证 Safari/Firefox 的千人结构化及含媒体备份实际恢复能力。

导入读取 ZIP 中央目录及实际流，拒绝路径穿越、绝对路径、反斜线、symlink、重复 normalized path、未知/缺失 entry、过高膨胀比、过大总解压大小、嵌套 ZIP 及未知格式版本；先检查声明 size，再检查实际解码字节，不能信任文件名或 manifest。解析/哈希在浏览器 worker；服务端不信任客户端已校验声明，逐 chunk 重新校验字段、实体、哈希、引用、拓扑证书，媒体按 §12 验证。对 ZIP 解析库和解压内存限制做安全负例。

## 16. 批量导入及恢复状态机

### 16.1 为什么采用 generation staging

D1 无跨多次 HTTP 请求持有的长事务，R2 与 D1 不存在跨服务事务。逐条向 active dataset 导入会让 Viewer 看到半成品，失败难以回滚。设计采用非活动 generation、服务器可验证 checkpoint、原子切换；普通 CRUD 只读写 active generation；暂存不可被普通 API 查询。代价是 D1 临时空间、行写入及复制成本；在 Free 预算不足时要求在全新实例恢复或分批安排，不能破坏现存数据。

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> staging: manifest accepted
  staging --> sealed: all chunks and objects uploaded
  sealed --> validating
  validating --> ready: all validation checkpoints passed
  validating --> failed: invalid data
  ready --> committing: reconfirm + base revision match
  committing --> committed: atomic D1 switch
  committing --> ready: pre-commit failure / retry
  ready --> stale: active revision changed
  stale --> abandoned
  draft --> cancelled
  staging --> cancelled
  failed --> abandoned
  cancelled --> abandoned
  abandoned --> cleaned: explicit cleanup
  committed --> cleaned: retired generation cleanup
```

### 16.2 导入协议

**Preview:** 客户端解析本地 JSON/CSV/GEDCOM/ZIP，统计行、重复候选、缺失引用、日期、loss report、媒体数量、隐私标记、预计 D1/R2 用量。用户选择 append/merge/full restore；merge 必须明确 ID 映射和冲突处理，不按姓名自动合并。用户选择“确认”后服务端创建 job（baseGeneration、baseRevision、stagingGeneration、manifestHash、jobVersion、TTL 建议 7 天）。没有写入 active。

**Staging:** full restore 从空 generation 开始；merge/append 先由服务端按 cursor 分批复制 active rows（包括业务历史和软删，物理对象不可变引用可复用），每次检查 baseRevision，任何变化标 stale；客户端不能代替服务端伪造原 active 数据。上传按依赖顺序 settings 暂存→people→关系/事件/故事→关联/visibility→媒体→覆盖/审计/回收站；对设置中的 focus/logo 这类后向引用延迟到最终校验。chunk 由 jobId、section、chunkNo、sha256 唯一约束；相同 id/hash 直接返回已有结果，不同 hash 返回 409。每次 batch 同时写入 staged rows 和 checkpoint，限制绑定参数、行数、字节与 CPU（初始 25–50 行/chunk，实际下调）。服务端以已验证 manifest/plan 的 expected sections/counts 及 chunk 顺序判断完整；无信任客户端 `done:true`。所有 staged writes 检查 job state/version 及当前 Admin session；stage mutable 时 validation 结果不得复用。媒体 reservation 归 job，引用到同 staging generation。

**Seal & validation:** `seal` 在原子 job guard 中检查所有预期 chunk/section/对象完成，状态从 staging→sealed，阻止任何迟到的 PUT、finalise 或内容改写；进行 bounded `validate` steps：

- 所有实体 schema、版本、ID、unique keys、同 generation FK、多态链接、settings、软删、visibility、audit refs、媒体 metadata/哈希与状态；导入者不能写 session、guard、global state 或真实物理 key。
- 亲子 DAG 使用客户端可提出的拓扑 rank 证书（不信任）：每个有效人物有且仅有一个非负安全整数 rank；每条有效 parent edge 均满足 `rank(parent)<rank(child)`，覆盖所有有效边、包含恢复启用的边；服务端按 keyset 逐批验证，证书缺失/不等式失败则拒绝。严格递增证明无有向环，不要求 rank 唯一，不信任客户端声称已排序。孤儿和重复边由 SQL 及 service 验证。伴侣、sibling 不作为祖先 DAG。
- 校验阶段只读 sealed stage，checkpoint 记录实际覆盖 cursor/checkedCount、server stage version，失败记录错误并停止。修正需要新 job 或明确 unseal 后清全部 validation checkpoints，避免用旧证明提交。最终确认全部检查 completed、R2 对象 ready/stored、有无损报告、应用配额和 D1 空间足够。

**Commit:** 提交前 Admin re-confirm；要求 baseRevision 仍相同，job ready、未过期、stage 版本不变、所有 validation 完成、媒体无未确认状态。`DB.batch()` 以专用 `commit_guard`（与 §5 等价、增加 job、reconfirmed_until、expected auth epoch、stage 状态检查）开头；把旧 active 标 retired（先于新 active，满足唯一索引），staging 标 active；更新 instance_state active_generation、data_revision+1、graph_revision+1、auth_epoch+1（恢复/替换；此方案 merge 也统一使旧会话失效，UI 事先提示）、清 maintenance_job；写新 generation 审计（origin local，导入历史 origin imported）、job committed/结果引用；全部一起提交。R2 文件在 commit 前已准备好；commit 不再进行 R2 写。SQL abort 时旧 active 完整可读。收到网络超时以 job 状态查结果；旧会话失效后 Admin 重新登录查询，禁止重做 commit。

```mermaid
sequenceDiagram
  participant UI as Admin
  participant API as Worker
  participant DB as D1
  participant R2 as R2
  UI->>API: Create import job / base revision
  API->>DB: Create inactive generation
  loop chunks and media
    UI->>API: PUT chunk / upload media
    API->>DB: Stage rows and checkpoint
    API->>R2: Store immutable media where needed
  end
  UI->>API: Seal and validate in bounded steps
  API->>DB: Verify all references, topology and media
  UI->>API: Reconfirm and commit
  API->>DB: Atomic guard + active generation switch + epoch++
  DB-->>API: committed
  API-->>UI: Re-login required
```

**Cleanup:** retired、abandoned、cancelled generation 不可普通读；显式维护任务按依赖逆序删除逻辑行，物理对象只在所有保留引用消失后 purge。短期 retired 用于故障诊断，但不是自动可用的历史备份；在管理员确认成功并有完整备份后及时清理。清理中断可恢复，记录 cursor、已删除对象、配额 reconciliation。导入期间普通编辑可继续，导致 base revision stale；也可由 Admin 选择维护锁暂停业务写入、继续读取旧数据。锁需 job 绑定及受控取消/超时恢复，不能因浏览器关闭永久锁死；维护锁不允许绕过权限或强制提交 stale stage。

### 16.3 恢复、并发与错误验收

- 失败在第 N 个 chunk、媒体已上传但 finalise 失败、客户端断线、重复 chunk、相同 ID 不同 hash、seal/late upload race、validate 后 stale、commit 响应丢失、旧 session 重放均有测试。
- 恢复后按 canonical business export（不含本地技术元数据）比较实体、ID、关系、visibility、日期精度、历史/回收站、媒体 bytes/SHA-256；导入 origin 等允许的差异列在规范中。
- 暂存空间不足、R2 quota 不够、D1 rows write 限制时不触碰 active；提示在新实例恢复或待额度恢复，不能通过禁用审计/完整性来降低成本。
- 完整恢复只对可信格式及实际验证的 full manifest 成功；data-only 导入使用明确的追加/数据恢复模式，不声称已还原媒体。未知 schemaVersion 拒绝写入，提供升级版本指引。

## 17. Demo、配置及初始化

### 17.1 构建级隔离

Demo 采用独立入口 `apps/web/src/demo-entry.tsx`（或独立 Vite build mode），通过 `FamilyDataPort` 注入 `DemoRepository` 内存实现；生产入口只注入 HTTP adapter。不根据 query string、LocalStorage、Cookie 或运行时 `isDemo` 切换到真实 API。Demo 产物只含合成 fixtures，配置无 production D1/R2 binding、Secrets、私人域名/API URL。Demo Worker 可只提供 Static Assets，所有 `/api` 请求返回明确不可用/404（可用极小 Worker stub 保证非 SPA fallback），不向生产发起 fetch。CSP `connect-src 'self'`，禁止跨域 API；生产也不接受 Demo origin 写请求。

```ts
interface FamilyDataPort {
  getGraph(): Promise<GraphSnapshot>;
  getPerson(id:string): Promise<unknown>; // concrete DTO defined in domain
  createPerson(input:unknown): Promise<unknown>;
  updatePerson(id:string, version:number, input:unknown): Promise<unknown>;
  // additional typed operations by feature
}
```

生产实现与 Demo 共享前端领域规则、图谱渲染、称谓、事件和样式，不共享持久化。Demo 无需 Passcode，固定虚构人物和示例照片（自制/可再分发许可），允许临时编辑、删除/恢复模拟、图导出及示例备份；刷新/重置恢复 fixtures。不允许用户上传真实私人文件或导入真实备份，使用内置模拟输入演示流程。显著 Demo banner、无真实家庭信息。测试对构建产物扫描生产域名、真实资源绑定及私人数据，Playwright 拦截外部请求并确认无生产连接；环境隔离为 GA 阻断项。

### 17.2 首次启动和设置

Migration 创建空 active generation、`instance_state`、默认 `family_settings`（initialized=0，locale 由客户端决定，timezone 建议 UTC 或管理员明确选择），不 seed 作者家人。Admin 首次登录进入 `/admin/setup`，设置中英文家庭名/简介（至少一个名称）、时区、默认中心人物（可空）、可选 Logo、隐私默认策略和容量说明；可先添加首位人物再选中心。初始化完成前 Viewer 只见通用“家庭尚未完成设置”，不返回家名。设置版本冲突处理；logo/media 权限同 §12，default focus 必须指向有效人物；删中心时回退首个可见人物或列表。

部署配置与业务设置分离：

| 类型 | 配置 | 读取端 |
| --- | --- | --- |
| Secret | VIEWER_PASSCODE_VERIFIER, ADMIN_PASSCODE_VERIFIER, CSRF_SECRET, RATE_KEY_SECRET | Worker only |
| 环境变量 | INSTANCE_ID, AUTH_VERSION, APP_ENV, ALLOWED_ORIGIN, MAX_MEDIA_BYTES, MAX_DB_EST_BYTES | Worker；不得用 VITE_* 暴露秘密 |
| Bindings | DB, MEDIA, AUTH_RATE_LIMIT（及可选 WRITE_RATE_LIMIT） | Worker only |
| 业务设置 | family title, timezone, logo, focus, visibility defaults, per-instance quota | D1，按角色投影 |
| 设备偏好 | locale, theme, density, focus ID | 浏览器 localStorage，最小信息 |

`APP_ENV` 生产不能使用 demo/test bypass；配置校验在每个 Worker isolate 首次处理业务请求时检查格式/存在性（只缓存非私人配置，不能缓存授权结果），失败返回通用 503；health 不披露具体错误，部署者通过受控诊断查看非秘密错误类型。环境变量允许的 origin 必须为实际 HTTPS 站点；作者目标 `https://familyroots.example.invalid`，不在通用源码默认填入。

## 18. 免费额度、性能及可靠性

### 18.1 平台预算（文档快照 2026-12-14）

| 平台能力 | Free 约束 | 设计措施 |
| --- | --- | --- |
| Workers | 100,000 动态请求/日；10 ms CPU/HTTP invocation；50 subrequests/次 | 静态资源 asset-first；动态 API 短小、计算移至浏览器；每次动态请求内部目标 ≤5 ms CPU，常规 ≤10 个 subrequests，实测确认 |
| D1 | 500 MB/DB，5 GB/账户；500 万行读、10 万行写/日；最多 10 DB | 单家庭一 DB；prepared statements、索引、分页；记录 rows_read/written；批量恢复计入审计和索引开销 |
| D1 statement | 100 bound parameters、100 KB SQL、单行/string/BLOB 2 MB、LIKE/GLOB pattern 50 bytes、结果最大 50 MB、单查询执行限时 | 控制行/字节、短 batch；不发送巨大 IN/UNION；不存图片；避免长 LIKE |
| R2 Standard | 10 GB-month/月；Class A 100 万次/月；Class B 1,000 万次/月；Internet egress 免费 | 私有对象、压缩、配额、避免重复 HEAD、按需懒加载 |
| D1 Time Travel | Free 7 天 | 平台故障辅助恢复，不代替应用完整手动备份 |

平台限制依据 [T2][T3][T4][T8]，部署时重新核对；R2 需开通订阅，超额可能计费，2027 年 Standard 超额存储价格已公告变化（不将固定价格写业务逻辑）；域名、其他项目和账户共享用量不在本应用零成本承诺内。自 2026-09-01 起 D1 Free 日行读写额度耗尽会导致查询失败 [T8]，不能假定超额仍可浏览。Workers 10 ms 是 CPU 而非 HTTP wall time；D1 调用、JSON 序列化、hash/验证均须真实 Free 环境观察，不能仅依据本地模拟。`DB.batch()` 计费/子请求规则参照官方文档，每个 statement 仍受自身限制；不要利用 batch 人为放大单次工作量。

### 18.2 应用配额与监控

- R2 默认单实例 5 GB（十进制字节，部署者可调整但受硬配置上限），70% warning、90% strong warning、100% 拒绝新媒体/暂存；所有 ready、软删、未提交、缩略图、历史及 reserved 计入。并发写用原子 reservation；无法核对对象存在状态时保守计费；手动 reconciliation。R2 GB-month 与当前存储量不同，应用数字是估计而非 Cloudflare 账单上限。
- D1 估算 350 MB 提醒、450 MB 阻止非必要新增；采集 D1 write `meta.size_after` 等可信指标（是否可用和含义实测确认），不可用时展示估算/unknown 并由部署者 Dashboard 核对。不依赖未支持的 PRAGMA；数据库页回收不一定立即缩小磁盘。保留导出、必要删除/清理的余量；若平台已完全耗尽，显示维护指引，不承诺所有操作仍可执行。
- 每个账户其他 Worker/D1/R2 消耗由部署者管理，Cloudflare 可用告警是提醒，不保证硬封顶。登录和匿名 API 优先限流且不写失败日志 DB；上传、读取、导出和 batch 有每 session/每 location 预算；避免客户端轮询风暴（backoff+jitter、后台暂停）。对高流量访问不自动升级 Paid。
- 估算正常家庭：1000×100KB 头像=100MB，3000×500KB 照片=1.5GB，100×5MB PDF=500MB，共约2.1GB（不含历史/临时）；20 个日会话×30 API=600 动态请求/日，再加图片懒加载和 periodic check。实际读取行、R2 class operations、图数据加载、导入 job 数量必须测量；重建完整 generation 可能使 DB 和行写放大近 2 倍甚至更高。

### 18.3 性能验收矩阵

| 维度 | 目标（来自 PRD） | 方法 |
| --- | --- | --- |
| 数据规模 | 1,000 人，约1,500–2,500 边，20代以上，复杂关系、多路径、断开分支 | seed deterministic RNG，保存 fixture seed/sha256 |
| 登录后可操作首屏 | 桌面 p95 ≤3s，移动 p95 ≤5s | cold cache，10Mbps、100ms RTT，真实同级部署，首屏 ready 标记 |
| 搜索 | 已加载授权图 p95 ≤300ms | 从输入到结果渲染，混合中文/拼音/英文 |
| 称谓 | 普通 p95 ≤500ms；复杂 ≤2s 或可取消进度 | worker task 端到端时间，覆盖多路径/预算 |
| 图谱交互 | 目标≥30fps，不持续主线程阻塞 | 真实设备 pan/zoom，长任务、帧时间记录 |
| 普通 API | p95 ≤800ms（不含媒体/批量）；Free CPU 限制满足 | 真实测试 Worker，5 concurrent viewers + 2 admins；记录 CPU/wall/errors |
| 初始 JS | 建议 gzip ≤500KB | build bundle report；lazy route/worker chunks |
| 完整备份 | 千人 JSON/CSV + 媒体往返 | 分卷/单卷、至少一种真实移动降级、桌面完整恢复 |

每个可量化 p95 至少 30 样本，记录浏览器/硬件、网络模拟、测试时间、部署版本、冷/热缓存、dataset seed、实际结果和失败率，不将不同设备混为一个百分位。用 synthetic fixtures，不在公开 trace 记录真实资料。Phase 1 需验证：静态资源 routing、D1 batch guard、Free CPU 下 graph page/关系 CTE、上传最大尺寸验证、ZIP 内存/兼容、图布局/导出、rate limiter；不通过即改设计或走 ADR，不能悄悄把功能推迟到 v1.1。

### 18.4 可靠性与日志

网络中断时 UI 显示 offline/error 和 retry，不离线持久化私人数据。GET 可指数退避最多 2 次，429/503 尊重 Retry-After；写入/导入用 idempotency key + server checkpoint，结果未知不显示成功。Worker 不依赖 `waitUntil` 执行关键业务提交/清理；用户触发的有界步骤在确认完成后返回，失败可恢复。没有自动备份、自动邮件或 Cron；人工维护指导和 Cloudflare Dashboard 观察错误率、CPU、请求、D1/R2。运行日志禁用原始 request body、Cookie、URL query 及 PII，平台 observability 可能记录访问 metadata，部署者需检查实际日志设置与保留期；不上传第三方遥测。健康检查只返回非敏感 liveness，Admin maintenance 显示版本、格式、估算用量与最后核对时间。免费计划不承诺 SLA。

## 19. 安全威胁建模

### 19.1 主要威胁与控制

| 威胁 | 攻击面 | 防护 / 测试 |
| --- | --- | --- |
| 暴力破解/凭证泄漏 | login/reconfirm、公开 repo | 128bit 高熵口令、独立 verifier、恒时比较、限流、Secrets、轮换、secret scan |
| 会话窃取/固定/重放 | Cookie、跨实例、退出 | 256bit 随机 token、hash-only DB、host-only Secure HttpOnly、epoch/auth version、撤销及过期；login 新 token |
| CSRF/CORS | 同源写入 | Origin allowlist、CSRF HMAC、SameSite、no CORS wildcard、GET no mutation |
| IDOR/越权 | media ID、API body、generation、viewer | 每 route/resource role check、授权投影、同 generation、无隐式 admin flag、404 不泄露存在性 |
| 私密字段推导 | 年龄/生肖/搜索/称谓/事件/导出 | 投影先于计算、变形测试、隐藏与不存在对外相同、无私密 count |
| XSS/Markdown | 名字、故事、caption、SVG 导出 | React escape、AST allowlist、CSP、禁止 raw HTML/外链图片、SVG safe serializer |
| SQL injection | 搜索/排序/import | prepared statements、allowlist column/section、禁止用户 SQL |
| ZIP/CSV/文件攻击 | archive、PDF、图片 | 路径和膨胀限制、typed cell、防公式、签名/metadata/hash/size 校验、PDF attachment |
| 数据破坏/竞态 | 两 Admin、导入、清理 | guard + batch、乐观锁、幂等、stage seal/topology proof、跨 R2 补偿 |
| Demo/preview 泄漏 | mode flag/Cloudflare bindings | 独立产物和配置、禁止 production bindings、网络负例 |
| 资源耗尽 | 大图/深路径/大上传/滥用 | CPU/字节/状态预算、分批、取消、配额、限流、真实 Free 压测 |
| 公共代码泄密 | Git 历史、fixtures、traces | 虚构数据、gitignore、secret scanning、真实生产配置外置、漏洞披露渠道 |

### 19.2 响应安全头

Worker 和静态 assets 的安全头均要配置并验收（静态 `_headers` 或当期官方支持方式，API middleware 单独添加，不假设静态规则覆盖 Worker 响应）：`Strict-Transport-Security: max-age=31536000`（部署者确认子域管理策略后再加 includeSubDomains）、`X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`、`X-Robots-Tag: noindex, nofollow`（生产私人站点；Demo 可单独决定索引）、`Permissions-Policy` 禁用不需要的 camera/microphone/geolocation 等能力。CSP 拟定：

```text
Content-Security-Policy:
  default-src 'self'; script-src 'self'; object-src 'none';
  base-uri 'none'; frame-ancestors 'none'; form-action 'self';
  connect-src 'self'; img-src 'self' blob: data:;
  font-src 'self'; worker-src 'self' blob:;
  style-src 'self' 'unsafe-inline'; frame-src 'none';
```

以上为单行 HTTP header 展开示例；React Flow 动态 inline styles 可能需要 style-src unsafe-inline，禁止因此开放 script-src unsafe-inline/unsafe-eval；Phase 1 实测并尽可能收紧 style/worker blob/data 范围。CSP 不替代 sanitizer/ACL。robots.txt 仅降低索引风险，不是访问控制。生产不允许嵌入 iframe，不提供公开真实家谱分享链接。

### 19.3 隐私和安全事件响应

SECURITY.md 提供负责任披露方式（联系方式由 repo owner 配置，不虚构邮箱）；公开 issue 禁止附真实家谱/截图/日志。若 Passcode 泄漏，轮换 verifier + auth version，撤销旧会话，检查操作日志并告知家庭；若真实数据提交公开 Git，立即停止发布、轮换秘密、清理历史、评估 fork/cache 仍可能保留。使用 GitHub secret scanning（如账户可用）和本地 secret scan，不引入 GitHub Actions。应用不收集身份证/护照/详细地址等，管理员录入自由文本须自行保护；不声称完成 GDPR 合规认证或 EU 数据驻留，实际部署者核实 Cloudflare 合同、区域及适用要求。

## 20. 测试设计及需求追踪

### 20.1 测试分层与工程规则

| 层 | 工具 | 测试范围 |
| --- | --- | --- |
| Unit | Vitest | date bounds、生肖、规则、graph invariants、visibility projection、schema、CSV codec、GEDCOM parser、job state |
| Component | React Testing Library | 登录、焦点、语言/主题、A/B、编辑冲突、空/错误/加载、语音降级、隐私渲染 |
| Integration | Cloudflare 官方 Workers/Vitest 集成、真实独立测试实例 | D1 migrations、batch rollback、R2、Auth/ACL、API schema、import/restore、quota |
| E2E | Playwright | 三引擎、桌面/移动 viewport、真实跨页旅程和负例 |
| Security | Vitest/Playwright + 手工 review | threat matrix、fuzz parser、隔离、CSP、credential/secret checks |
| Performance | Playwright + Worker dashboard | §18 指标；千人、多路径、Free CPU、真实设备 |
| Accessibility/UAT | axe-core + 手工 | WCAG 2.2 AA 目标、键盘/读屏、儿童友好、亲属文化审核 |

全局自有业务代码行覆盖率 ≥85%，kinship 核心行及分支均 ≥95%；报告 include/exclude 显式配置，排除 generated/types/fixtures 并说明理由，禁止把难测逻辑迁出 coverage 来达标。每个核心 API 正常、无认证、越权、非法输入、并发冲突、幂等及数据完整性均有测试。使用 fake clock/固定 seed，测试不得依赖实际当前时间、系统 locale 或网络第三方服务；真实浏览器语音/字体单独验证。Workers testing integration 的测试存储隔离和版本兼容以 [T10] 为准；本地 SQLite 不是唯一 D1 兼容证明。测试库使用虚构 fixtures，严禁默认 remote production binding。

### 20.2 Fixture 与数据验证

- `fixtures/demo`：虚构多代家庭，覆盖父/母系、姓名双语、同名、收养、继亲、历史伴侣、缺失日期、不同可见性（Demo 内容仍虚构）。照片/PDF 自制或许可允许再分发。
- `fixtures/kinship`：≥200 directed golden cases，按 §9.6 分类，包含反向和证据路径；文化审核标注规则版本、预期依据。
- `fixtures/performance`：1,000 人、20+代、1,500–2,500 边，谱系坍缩、多重伴侣、断开分支；生成器稳定 seed，DAG 校验后导入。
- `fixtures/exchange`：GEDCOM 5.5.1/7.0 双版本（单亲/多婚姻/收养/缺失日期/多语言），JSON/CSV 全量业务包、media 哈希、分卷、损坏包和攻击样例。
- `fixtures/security`：私密字段及相关派生数据的差分样例、恶意 Markdown、CSV 公式、ZIP 路径/膨胀、错误 MIME/超额文件；不使用真实恶意可执行文件。

### 20.3 E2E 场景

| ID | 流程 | 核心断言 |
| --- | --- | --- |
| E2E-01 | 登录/退出/Remember me/轮换 | 角色、24h/30d、无账号、过期/撤销、旧会话失败 |
| E2E-02 | Viewer 访问控制 | 无编辑、构造 API 403、媒体/字段 404 或过滤 |
| E2E-03 | Admin 初始化 | 空家谱、家庭设置、首位人物，Viewer 未初始化提示 |
| E2E-04 | 人物 CRUD/搜索 | 17 字段、unknown/partial date、同名、拼音、生肖 |
| E2E-05 | 复杂关系 | 收养、继亲、half sibling、再婚、同性伴侣、循环拒绝 |
| E2E-06 | 图谱 | 垂直/人物中心/移动列表，展开、缩放、focus 记忆，重复节点 |
| E2E-07 | 双向称谓 | A/B、交换、中文拼音英文、路径、ambiguous、家庭覆盖 |
| E2E-08 | 主题/i18n/语音 | 两语言、三主题、local voice 播放/停止/降级 |
| E2E-09 | 图片/PDF | 上传、压缩、错误文件、授权、删除及恢复、附件下载 |
| E2E-10 | 事件/故事 | 时间轴、Upcoming、闰日、Markdown、附件和私密过滤 |
| E2E-11 | 审计/回收站 | before/after、回退、恢复依赖、永久删除 re-confirm |
| E2E-12 | 家谱导出 | PNG/SVG/打印预览，权限过滤，安全 SVG、大图提示 |
| E2E-13 | GEDCOM 双版本 | preview、导入/导出、loss report、未知字段/编码 |
| E2E-14 | JSON/CSV 完整备份 | 单卷/分卷、media hash、全新实例无损恢复、旧 session 失效 |
| E2E-15 | 并发/错误恢复 | 两 Admin 409，retry idempotent，stage stale、断线 checkpoint |
| E2E-16 | Demo | 独立、虚构、临时编辑/重置、无真实 API |
| E2E-17 | 资源与性能 | 千人图、quota/429/503、取消、无虚假成功 |
| E2E-18 | 部署/升级 | 从公开 repo 配置新实例、migrations、域名/路由、备份恢复、无 workflow |

每个核心流程至少运行 Chromium、Firefox、WebKit；响应式覆盖 320×568、390×844、768×1024、1024×768、1366×768、1920×1080，含 portrait/landscape。Playwright WebKit 不等于真实 Safari；真实 macOS Safari、Chrome、Firefox、Edge、iOS/iPadOS Safari、Android Chrome 手工 smoke，当前稳定版及可获取的上一主要版本，记录实际版本与风险。[T13] 测试 screenshot/trace 只含虚构资料；禁止公开生产私人截图。

### 20.4 关键集成及负例矩阵

| ID | 验证项 | 必须结果 |
| --- | --- | --- |
| INT-01 | guard INSERT 失败且 batch 后有 audit | 全部 rollback，无业务行/日志变化 |
| INT-02 | 两个相反亲子边并发 | 最多一个提交，DAG 不出现环 |
| INT-03 | mutation 先读后 token revoked | guard 拒绝，不能写入 |
| INT-04 | role/epoch 在 graph 分页中变化 | 丢弃旧快照，重新认证 |
| INT-05 | R2 put 成功 / D1 finalise 失败 | pending 可重试，不重复对象或 quota |
| INT-06 | R2 delete 失败/重试 | 保留预算/状态，不声称已永久删除 |
| INT-07 | seal 与 late chunk/upload 竞态 | 已 seal 不可变，旧 validation 不可复用 |
| INT-08 | stage 拓扑 rank 缺失/伪造/逆序 | 拒绝 commit，active 不变 |
| INT-09 | commit 响应丢失 | job 状态可恢复，未重复切换 |
| INT-10 | export 中途业务修改 | snapshot_changed，不生成有效完整 manifest |
| SEC-01 | 直接访问 `/api/v1/media/...` navigation | API 权限状态，不返回 SPA shell |
| SEC-02 | hidden field/edge 差分 | 与删除该信息后的 Viewer DTO/称谓/事件等价 |
| SEC-03 | Origin/CSRF、IDOR、mass assignment | 拒绝修改，未泄露原始秘密 |
| SEC-04 | malformed MIME、metadata、SVG/PDF、XSS | 拒绝不合规文件/内容，PDF 安全附件 |
| SEC-05 | ZIP bomb/穿越、CSV formula/NULL | 有界拒绝、无执行、可逆安全编码 |
| SEC-06 | Demo 绑定/URL 注入 | 无生产 API/Secrets/D1/R2 访问 |

### 20.5 PRD → TDD 追踪矩阵

每个范围内 FR/NFR 归属以下技术章节和验收场景。实现阶段在 `tests/traceability.json` 或 `docs/testing.md` 将每个单独 ID 映射实际测试文件/用例；当前文档仅为设计映射，不冒称测试已编写。

| PRD ID | 技术设计章节 | 验收 |
| --- | --- | --- |
| FR-AUTH-001–006 | §5–7, §19 | E2E-01/02, INT-03, SEC-03 |
| FR-PRIV-001–003 | §6.3, §8–15, §19 | E2E-02/07/09/10/12, SEC-02 |
| FR-SET-001–003 | §4, §7, §17–18 | E2E-03/17/18 |
| FR-DEMO-001–003 | §2, §17 | E2E-16, SEC-06 |
| FR-PER-001–006 | §4, §5, §7–8 | E2E-04/11/15, INT-01 |
| FR-REL-001–005 | §4–5, §8–9, §16 | E2E-05/07/15, INT-02/08 |
| FR-SRCH-001–002 | §6.3, §8.4, §10 | E2E-04/06, SEC-02 |
| FR-TREE-001–006 | §9–11 | E2E-06/07/17, accessibility |
| FR-TREE-007 | §10.4 | E2E-12, SEC-02/04 |
| FR-KIN-001–006,008 | §8–10 | E2E-07, K01–K30 扩展、200 directed fixtures |
| FR-KIN-007 | §11.4 | E2E-08, real device |
| FR-MED-001–005 | §12, §19 | E2E-09/11, INT-05/06, SEC-01/04 |
| FR-EVT-001–004 | §13.1 | E2E-10, date units, SEC-02 |
| FR-STORY-001–003 | §13.2 | E2E-10/11, SEC-04 |
| FR-AUD-001–004 | §5, §14 | E2E-11/15, INT-01/06 |
| FR-DATA-001–002 | §15.3, §16 | E2E-13, GEDCOM fixtures |
| FR-DATA-003–008 | §15–16, §19 | E2E-14/15, INT-07–10, SEC-05 |
| FR-UX-001–005 | §10–11 | E2E-06/08, browser and a11y |
| NFR-PERF-001–005 | §9–10, §15–16, §18 | E2E-17, performance matrix |
| NFR-SEC-001–002 | §6, §12, §17, §19 | security matrix, E2E-02/16 |
| NFR-DATA-001 | §4–5, §12, §14–16 | INT-01/02/05–10, E2E-14 |
| NFR-REL-001 | §5, §16, §18 | E2E-15/17 |
| NFR-PRIV-001 | §6.3, §10.1 | E2E-01/02, storage/cache checks |
| NFR-A11Y-001 / NFR-I18N-001 | §11 | axe/manual, locale completeness |
| NFR-COMP-001 | §10–11, §20.3 | three engines + real devices |
| NFR-MAINT-001 | §3, §21–23 | verify, migrations, docs |
| NFR-COST-001 | §12, §16, §18 | quota and actual Free tests |

## 21. 部署、迁移及维护

### 21.1 Wrangler 配置示例

以下为使用 Wrangler JSONC + root Vite 构建的拟定模板。实际官方 Cloudflare Vite plugin 与 Wrangler 集成形式、生成 build config 路径在 Phase 1 确认；禁止同时部署两套冲突配置。[T1] 将资源 ID、域名配置外置，部署者填写；示例不可直接用于生产。

```jsonc
{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "familyroots-production",
  "main": "./apps/worker/src/index.ts",
  "compatibility_date": "2026-12-14",
  "workers_dev": false,
  "preview_urls": false,
  "assets": {
    "directory": "./apps/web/dist",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api", "/api/*"]
  },
  "d1_databases": [{
    "binding": "DB",
    "database_name": "<YOUR_D1_NAME>",
    "database_id": "<YOUR_D1_UUID>",
    "migrations_dir": "migrations"
  }],
  "r2_buckets": [{"binding":"MEDIA","bucket_name":"<YOUR_PRIVATE_BUCKET>"}],
  "ratelimits": [{
    "name":"AUTH_RATE_LIMIT",
    "namespace_id":"<YOUR_UNIQUE_NUMERIC_NAMESPACE_ID>",
    "simple":{"limit":5,"period":60}
  }],
  "vars": {
    "APP_ENV":"production",
    "INSTANCE_ID":"<YOUR_RANDOM_INSTANCE_UUID>",
    "AUTH_VERSION":"1",
    "ALLOWED_ORIGIN":"https://<YOUR_DOMAIN>",
    "MAX_MEDIA_BYTES":"5000000000",
    "MAX_DB_EST_BYTES":"450000000"
  },
  "routes": [{"pattern":"<YOUR_DOMAIN>","custom_domain":true}]
}
```

作者部署时填写 `<YOUR_DOMAIN>` 为 `familyroots.example.invalid`；不是通用源码默认值。`ratelimits` namespace 在同账户内唯一/有意共享；实际 Wrangler schema 以锁定版本验证。若使用 Cloudflare Vite plugin 自动设置 assets.directory/main，请以插件生成配置为权威，不重复指向错误产物。Demo 配置独立，不包含 d1_databases、r2_buckets、Secrets；静态 assets 也需安全头。`compatibility_date` 是拟定基线日期，升级必须回归，不自动滚动。

### 21.2 部署步骤（执行前确认）

1. Fork/clone public repo，选 release tag/production branch，安装锁定 Node/pnpm，`pnpm install --frozen-lockfile`。不修改业务源码。
2. 创建独立 D1 和 R2 Standard bucket，确认 R2 订阅与预算、关闭公开访问；local/test/prod 分开；Demo 无生产资源。填写 gitignored 部署配置或由部署者自己的安全配置机制提供 bindings。Cloudflare Builds 的 checkout 必须能取得生成配置的非秘密参数（例如部署者自己的 fork 配置或受控 build env 模板）；不假定本地 gitignored 文件自动存在于云构建。
3. 用本地 `pnpm secret:generate` 生成两种高熵 Passcode 及 verifier、CSRF/RATE secrets；通过 Dashboard 或 Wrangler secret put 设置，凭证不写 shell history、repo 或 build 日志。更新 `AUTH_VERSION`。例如 `pnpm exec wrangler secret put VIEWER_PASSCODE_VERIFIER --config <deployment-config>`（交互输入）；其他 Secret 同理。实际 CLI 名称/参数以锁定版本文档校验。
4. 本地执行迁移和 `pnpm verify`；在独立测试 D1/R2 部署真实 Free 测试，执行安全/性能/兼容/恢复验收。首次生产迁移显式选择 DB binding/名称和 config：`pnpm exec wrangler d1 migrations apply DB --local --config <local-config>` 与 `... --remote --config <production-config>` 必须区分，生产命令人工确认目标 ID 和备份状态；命令是模板，不能直接复制占位符运行。
5. Cloudflare Workers Builds 连接 GitHub repo，设定 production branch，build `pnpm install --frozen-lockfile && pnpm build`（实际平台安装步骤可复用），deploy 运行经验证的 Wrangler/Vite deploy wrapper；不添加 `.github/workflows` 或 GitHub Actions。构建仅编译静态/Worker，不读取家谱数据，不自动执行生产破坏性 migrations。预览关闭或仅测试资源；Cloudflare Builds 环境的非秘密配置及 Secrets 作用域分别验证。
6. 添加自定义域名（私人目标 familyroots.example.invalid），完成 DNS/HTTPS；验证 `ALLOWED_ORIGIN`、Cookie、API direct navigation、static shell、workers.dev/preview 关闭、CSP/no-store。实际域名绑定、证书及 DNS 由部署者操作，本文不声称已生效。
7. Admin 初始化、Viewer smoke；单独部署 Demo 并验证无真实数据绑定。完成备份恢复演练、UAT 后发布 GA。

### 21.3 Migration 与升级

版本化 SQL `0001_core.sql`、`0002_content.sql`、`0003_exchange.sql` 等按实现顺序追加，不重写已应用 migration。空库初始化和旧版本升级均测试；每次 migration 检查 FK、unique、active state、数据格式版本、索引及预期 row counts，禁止生产直接运行本地 seed/reset。大变更采用 expand→migrate→contract（先增加兼容字段/索引，再分批回填，最后经发布验证移除旧结构），Worker 新旧版本需兼容部署窗口；不可逆步骤必须在手动完整备份与测试恢复后执行。

回滚区分 Worker bundle 和 D1 schema：回滚代码不会自动回滚数据库；若 migration 不向后兼容，优先修复前滚或在新实例从完整备份恢复。D1 Time Travel 仅平台 DB 状态，不同时恢复 R2，因此不能直接认为家谱已恢复；必须核对媒体与 auth/session（恢复旧 D1 后强制轮换 AUTH_VERSION/CSRF secret、撤销会话），必要时使用应用备份。维护手册涵盖容量、Passcode 轮换、域名迁移、R2 清理、日志审查及事故处理。

## 22. Phase 实施计划

各 Phase 是研发实施阶段，均指向同一 v1.0 GA；不发布被称为 MVP 或 POC 的缩减产品。没有确认人力与工期，不虚构日期；可按依赖拆成 issue/任务。每项任务 Definition of Done：代码+单测/集成/E2E（适用）、文档/ADR、隐私安全 review、错误路径、可重复命令及验收证据。

| Phase | 工作包（按依赖） | 退出门槛 |
| --- | --- | --- |
| 1 Foundations & Architecture | F1-01 workspace/build/配置；F1-02 D1 generation、核心 schema/guard；F1-03 auth/CSRF/ACL；F1-04 UI shell/i18n/theme；F1-05 技术验证：Free CPU、图谱、规则库、语音、ZIP/媒体；F1-06 test harness | ADR 锁定候选技术；核心事务/鉴权/隔离通过真实 Free 技术验证；无未解决架构阻断项 |
| 2 Family Graph & Kinship | F2-01 people/partial dates/visibility；F2-02 relationships/DAG/审计基础；F2-03 graph DTO/search；F2-04 vertical/person-centred/list；F2-05 deterministic bilingual rules/golden fixtures；F2-06 overrides/路径 | 核心 P0 全部通过；称谓核心行+分支≥95%；一千人图性能初验及隐私差分 |
| 3 Family Memories & Presentation | F3-01 R2 reservation/流/校验；F3-02 events/timeline/upcoming；F3-03 stories/safe markdown；F3-04 voice/export/print；F3-05 audit/trash/revert/purge 完整闭环 | 媒体与内容授权、真机交互、图导出、安全删除和恢复通过 |
| 4 Portability & Deployment | F4-01 GEDCOM dual；F4-02 JSON/CSV schemas/codec/archive；F4-03 stage/seal/topology/commit；F4-04 demo build；F4-05 deployment/upgrade/backup docs/quota | 新实例完整恢复哈希一致；GEDCOM loss report；独立 Demo 和公开部署可复现 |
| 5 Quality & GA Release | F5-01 全量 regression/coverage；F5-02 real Free performance；F5-03 browser/real device/a11y/security；F5-04 UAT/文化审核；F5-05 release/迁移/恢复演练 | 所有 P0/P1 通过 GA gate，负责人批准，tag v1.0.0 |

不将安全/测试推迟至 Phase 5；Phase 1 验证应包含真实最小架构技术测试而非对外 POC 产品。Phase 2 起所有业务 mutation 带 audit，Phase 3 补齐历史及回收站 UI。Phase 4 的完整数据交换不得用单纯 GEDCOM 或 data-only export 替代。Phase 5 若有未通过的承诺需求，修复后再 GA，不降级发布。

## 23. GA 发布门槛及交付

- [ ] PRD 所有 P0/P1 逐项完成并有可追溯测试证据；明确非目标仍排除（游戏、AI runtime、多账号、多租户、自动备份、GitHub workflows 等）。
- [ ] lint/format/typecheck/build/unit/component/integration/E2E/security 全通过；全局行覆盖率≥85%，称谓引擎行/分支≥95%，至少 200 directed golden cases 全通过。
- [ ] 1,000 人真实 Free 性能测试和资源预算通过；三引擎及真实 Safari/移动设备矩阵、WCAG 2.2 AA 目标验收、中英翻译和称谓文化审核完成。
- [ ] 无未处置高危/严重安全及数据完整性问题；生产/Demo 隔离、auth rotation、私密字段派生、媒体和导出验证。
- [ ] JSON/CSV 完整备份（含可恢复媒体、日志及回收站）在全新实例往返；GEDCOM 5.5.1/7.0 核心交换；回滚/故障恢复演练。
- [ ] 公开 repo 无私人数据、Secrets、真实资源配置或 GitHub Actions/Workflows；MIT 及第三方许可、中文/英文 README、部署/维护文档完成。
- [ ] 产品负责人 UAT 确认，tag/release `v1.0.0`、CHANGELOG、Release Notes、已知限制与迁移指引。

交付代码、migrations、workspace lockfile、示例配置、虚构 fixtures、完整测试和验收报告。文档建议：`docs/PRD.md`、`docs/TDD.md`、`docs/adr/`、`docs/api.md`（最终 OpenAPI）、`docs/data-model.md`（实际 SQL/ER）、`docs/kinship-engine.md`（规则数据与测试说明）、`docs/testing.md`、`docs/deployment.md`、`docs/backup-restore.md`。本文已覆盖其技术设计基线，后续拆分文档必须与实际实现同步，不复制形成相互冲突的真值。真实私人站点部署和数据录入由部署者执行。

## 24. ADR、待验证事项及技术风险

### 24.1 决策清单

| ADR | 拟定决策 | 状态 / 重新评审条件 |
| --- | --- | --- |
| ADR-001 | Workers + Static Assets + Hono，同源 API | 用户已确认平台；实际 routing/build 需验证 |
| ADR-002 | D1 native SQL/repository + generation staging | 拟定；D1 batch/容量/并发真实验证 |
| ADR-003 | global revision guard + D1 session hash | 拟定；并发 rollback/轮换/CPU 验证 |
| ADR-004 | 高熵 Passcode verifier + HMAC CSRF | 拟定；安全 review，不支持弱口令默认 |
| ADR-005 | React Flow + ELK.js layout adapter | 候选；复杂图、触控、导出及 a11y 不通过则换 adapter |
| ADR-006 | Local graph + relationship.js adapter/English own rules | 拟定；许可、文化准确性、未知性别/复杂关系验证 |
| ADR-007 | R2 immutable object + reservation + media ACL | 拟定；大文件 hash/metadata、CPU、补偿验证 |
| ADR-008 | JSON/CSV typed codec + ZIP/分卷、GEDCOM lossy | 拟定；全浏览器完整往返、容量与安全验证 |
| ADR-009 | Separate static Demo build + in-memory edits | 拟定；配置、网络、产物隔离验收 |
| ADR-010 | pnpm workspace + 本地 verify，无 GitHub workflow | 用户已确认；锁定工具版本 |
| ADR-011 | Web Speech local-only | PRD 隐私默认；真实设备可用性/降级测试 |
| ADR-012 | 本地可验证农历春节表与拼音词典 | 候选；授权来源、范围与边界测试 |

### 24.2 技术验证与风险登记

| 风险/未验证点 | 影响 | Phase/验证方式及失败处理 |
| --- | --- | --- |
| Workers Free 10ms CPU，尤其 D1 结果 JSON、schema、SHA-256、metadata 验证 | 高 | P1 实际 Free trace；分片/原生校验；若不能满足，重新设计及产品评审，不偷偷付费或取消验证 |
| D1 guard/trigger、recursive CTE、复合 FK、批量事务 | 高 | P1 workerd + 真实 D1 race/rollback/limit；不假设本地 SQLite 完全一致 |
| Generation staging 双倍数据、写入额度、retired cleanup | 高 | P1/P4 千人+审计测试，容量预检、分批或新实例恢复 |
| R2 跨服务一致性、并发上传及删除 | 高 | P1/P3 failure injection/条件 put/hash/预留补偿；不能跨服务假装 ACID |
| 复杂称谓规则/地域差异/多路径 | 高 | P2≥200 golden + 家庭文化审查；明确不确定结果，不编造 |
| 图谱 layout/PNG/SVG 在 Safari 和低端移动设备 | 高 | P1 选型 spike，P3 真机导出；独立 adapter/分区方案 |
| 本地 voice zh-CN/en-GB 安装情况 | 中 | P1/P3 真机；无声音保留文字拼音，不使用付费远程服务 |
| ZIP 大文件/分卷下载在 Safari/Firefox、CSV codec 易用性 | 高 | P1/P4 真实浏览器往返；分卷设计是工程补充，不能遗漏媒体 |
| 共享口令转发、隐私撤回及自由文本识别 | 高 | 轮换、权限、明确告知无法撤回下载；管理员审查、差分测试 |
| Cloudflare 配额/价格/配置 API 变化 | 中高 | 每次发布重查官方文档；锁定兼容版本；账单风险不承诺绝对免费 |
| 开源第三方依赖/规则数据/字体许可 | 中 | P1 审查 MIT/其他 notices；未知许可不直接再分发 |

### 24.3 补充决策及限制说明

本文在已确认 PRD 外细化了以下默认工程决定：generation 原子切换、全局 revision guard、D1 opaque session、128 bit 高熵 Passcode、5 分钟再认证、短 TTL 私密缓存/定期重新授权、typed-cell CSV、多卷 ZIP、immutable R2 物理对象、拓扑 rank 证书、React Flow/ELK、TanStack Query、Zod 等候选依赖、日期/媒体/批量预算及清理规则。它们是待评审的设计，不表示用户已逐条确认或已经验证。PRD 的安全默认（敏感字段 Admin-only）在 TDD 中被进一步明确，性别默认已确认为家庭可见且可逐人隐藏。已故生日提醒、完整导出再认证和 merge 后撤销会话均需在 Phase 1/4 评审。具体库版本、完整 D1 migrations、OpenAPI schema、视觉资产、200 条 golden fixtures、实际代码和测试报告尚未创建；本文提供核心 schema 示例、算法和验收契约，不是最终可运行代码库。

文档编制时执行了静态检查：全部 26 个编号章节、Markdown fenced code block 配对、旧域名零出现；与 PRD 的已列需求编号核对，追踪矩阵无缺失。提取 §4.4 SQL 在本地 SQLite 内存数据库中执行，成功建表并验证 revision guard 拒绝 stale 写入且事务未留下新增人物；§5.2 CTE 验证三节点祖先链上有环/无环候选分别返回正确结果。这些是文档级示例检查，不是 D1、Worker 或应用的集成测试。

已确认域名 `familyroots.example.invalid` 仅用于私人部署示例，实际 DNS/证书/Cloudflare 绑定、R2 订阅、真实 Free CPU/跨浏览器性能均未验证。若技术验证无法满足免费额度或兼容性，应记录证据、修改实现设计并由负责人批准，不能擅自删减 GA 功能或升级付费。

## 25. 参考文档

以下为技术设计核实所用及实施阶段参考的官方/项目资料；文档 URL 可随平台更新，部署前重新核对。业务设计与建议阈值为 FamilyRoots 工程方案，不是外部平台原文要求。

- [T1] Cloudflare Workers — [Static Assets](https://developers.cloudflare.com/workers/static-assets/)、[SPA routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/)、[Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/)、[Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/)。
- [T2] Cloudflare Workers — [Limits](https://developers.cloudflare.com/workers/platform/limits/)、[Pricing](https://developers.cloudflare.com/workers/platform/pricing/)。
- [T3] Cloudflare D1 — [Limits](https://developers.cloudflare.com/d1/platform/limits/)、[D1 Database API and batch](https://developers.cloudflare.com/d1/worker-api/d1-database/)。
- [T4] Cloudflare D1 — [Foreign keys](https://developers.cloudflare.com/d1/sql-api/foreign-keys/)、[Pricing](https://developers.cloudflare.com/d1/platform/pricing/)、[Time Travel and backups](https://developers.cloudflare.com/d1/reference/time-travel/)。
- [T5] Cloudflare Workers — [Web Crypto](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/)、[timingSafeEqual](https://developers.cloudflare.com/workers/examples/protect-against-timing-attacks/)。
- [T6] Cloudflare Workers — [Rate Limiting API](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)。
- [T7] Cloudflare R2 — [Workers API reference](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)、[Upload objects](https://developers.cloudflare.com/r2/objects/upload-objects/)。
- [T8] Cloudflare — [R2 pricing](https://developers.cloudflare.com/r2/pricing/)、[2027 R2 pricing update](https://developers.cloudflare.com/changelog/post/2026-12-08-r2-pricing-update/)、[D1 Free daily limits enforcement](https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/)。
- [T9] FamilySearch — [GEDCOM specifications (5.5.1 and 7.0)](https://gedcom.io/specs/)、[GEDCOM 7 HTML](https://gedcom.io/specifications/FamilySearchGEDCOMv7.html)、[Changelog](https://gedcom.io/changelog/)；mumuy — [relationship.js](https://github.com/mumuy/relationship)。
- [T10] Cloudflare — [Workers testing](https://developers.cloudflare.com/workers/testing/)、[Vitest integration](https://developers.cloudflare.com/workers/testing/vitest-integration/)。
- [T11] MDN — [SpeechSynthesis](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis)、[SpeechSynthesisVoice.localService](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService)、[showSaveFilePicker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker)。
- [T12] W3C — [WCAG 2.2](https://www.w3.org/TR/WCAG22/)。
- [T13] Playwright — [Browsers](https://playwright.dev/docs/browsers)、[Emulation](https://playwright.dev/docs/emulation)。
- [T14] Cloudflare — [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/)；Hono — [Documentation](https://hono.dev/docs/)；React Flow — [Documentation](https://reactflow.dev/learn)；Eclipse ELK — [Documentation](https://eclipse.dev/elk/)。

---

**文档结束 — FamilyRoots TDD v1.0 / Target v1.0.0 GA**
