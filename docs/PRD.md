# FamilyRoots — 产品需求说明书（PRD）

> 公开版本已将私人站点地址替换为示例域名。部署时使用自己的 HTTPS 来源。

> 面向普通家庭和跨文化家庭的开源、中英双语、儿童友好型数字家谱。
>
> Know your family. Discover your roots.（暂定宣传语）

| 文档属性 | 内容 |
| --- | --- |
| 产品名称 | FamilyRoots |
| 目标产品版本 | v1.0.0 GA（General Availability，正式可用版本） |
| 文档版本 | 1.0 |
| 日期 | 2026-12-14 |
| 状态 | 需求基线已确认；本文所列工程细则为拟定实施基线，待技术验证及产品负责人评审 |
| 产品负责人 | Victor Xu |
| 产品语言 | 简体中文（zh-CN）、英式英语（en-GB） |
| 许可 | MIT Licence |
| 代码仓库 | GitHub Public Repository；建议仓库名 `familyroots` |
| 部署形态 | Cloudflare Workers + Static Assets + D1 + R2；每个实例一个家谱 |
| 私人站点域名 | `familyroots.example.invalid`（已确认目标域名，实际 DNS 及部署状态尚未验证） |
| 文档建议路径 | `docs/PRD.md` |

## 0. 阅读指南与版本管理

本文将已确认的 Q01–Q36 作为范围基线，所有必选功能均须在 v1.0 GA 之前实现。Phase 是内部实施与验收阶段，不是缩减交付范围的 MVP、POC 或对外版本承诺。技术验证可以在早期进行，但不构成产品交付。文中的默认容量、交互细节、数据结构、API 命名及量化性能指标属于可评审的设计决策，不是已经验证的事实。对这些细节的调整不得隐式删减已确认功能；若影响范围、安全或成本目标，须更新本文及验收用例并经负责人批准。

优先级定义：**P0**＝核心功能或安全、数据完整性等阻断条件；**P1**＝已承诺的 GA 完整功能，允许在后续开发 Phase 实现，但同样是 GA 发布门槛；**P2**＝明确不属于 v1.0，未来可评估。每条 FR（功能需求）和 NFR（非功能需求）均应在测试或验收记录中可追溯。文档变更采用 Git 记录，不在 PRD 中保存真实家谱数据。

| 文档版本 | 日期 | 变更 |
| --- | --- | --- |
| 1.0 | 2026-12-14 | 整合 36 项已确认需求，建立 GA 范围、验收规则、架构及实施计划 |

## 1. 背景与问题陈述

跨国生活使家庭成员分散在不同国家，儿童可能以英语为母语，对中文亲属称谓、家族结构和祖辈故事缺乏熟悉感。传统纸质家谱不易更新，且可能不完整；专业家谱软件往往强调历史研究、证据管理或复杂表单。家庭希望拥有一个无需维护传统服务器、能够持续记录家族并让孩子自主探索的私人站点。公开代码与私人家谱数据必须分离，使其他家庭也能配置并部署自己的实例。

核心使用情境：孩子问家庭是否有 family tree；父母从已知亲人开始建立关系，逐渐补全历史；回国探亲前，孩子可以查询父亲的表姐该如何称呼，看到路径、中文拼音、英文关系以及双向解释；祖辈和其他亲友可浏览照片与家庭故事。

## 2. 产品愿景、定位及目标

### 2.1 愿景

帮助家庭成员认识彼此、了解家族根源、理解跨语言的亲属关系，并以可持续、可迁移、由家庭掌控的方式保存家庭记忆。

### 2.2 产品原则

- 家庭优先：不要求用户学习专业谱系术语才可开始录入。
- 儿童友好：轻松、明快、可探索；不设计积分、排行、儿童账号或学习小游戏。
- 双语原生：界面可完整切换语言，称谓学习内容始终支持中英文对照。
- 隐私默认：真实家谱不公开、不被索引，不进行广告、追踪或 AI 推断。
- 自主部署：每个家庭拥有独立数据、域名及认证配置；开源代码不依赖作者的私人站点。
- 数据可持续：支持标准交换及完整手动备份；允许资料缺失，不用虚构信息填补空白。
- 免费额度优先：正常家庭使用以无新增云服务费用为目标，不保证任意流量下零账单。

### 2.3 成功标准

| 目标 | GA 验收指标（拟定） |
| --- | --- |
| 易用 | 新部署实例无需改业务代码即可初始化；管理员可通过引导新增首位人物并建立父母/子女/伴侣关系；5 名试用者（包含儿童及成年人，在监护人许可下）中至少 4 名无需协助完成指定浏览和称谓查询任务 |
| 称谓准确 | 已定义的标准及复杂关系 golden fixtures 全部通过；信息不足时无错误确定性结论；双向结果分别计算 |
| 双语与可访问性 | 所有正式界面字符串完成 zh-CN 与 en-GB 翻译；以 WCAG 2.2 AA 为验收目标；手工覆盖关键键盘及屏幕阅读器路径 |
| 数据安全 | 未认证、Viewer 越权、Demo 跨环境访问和私密字段泄漏用例全部通过；无已知未处置的高危、严重安全问题 |
| 数据所有权 | JSON/CSV 完整备份包含媒体的可恢复包；在全新实例进行往返恢复测试，核心实体、关系、文件哈希及隐私标记一致 |
| 性能 | 1,000 人家谱通过第 18 章定义的性能矩阵；不设置固定家谱人数或代数上限 |
| 部署 | 独立 Cloudflare 测试实例从公开仓库按 README 完成部署；Workers Free 环境关键流程实测通过；无需 GitHub Actions |

## 3. 市场与竞品调研

| 产品/项目 | 可参考能力 | FamilyRoots 的取舍 |
| --- | --- | --- |
| [Family Echo](https://www.familyecho.com/?lang=en&page=about) | 交互式录入、轻量家谱、导入、打印 | 采用从人物开始添加亲人的简洁操作，不调用第三方家谱渲染服务 |
| [FamilySearch Relationship Viewer](https://articles.familysearch.org/hc/en-us/articles/41738940279067-How-do-I-view-my-relationship-to-a-person-in-Family-Tree) | 关系路径和图示解释 | 直接选择实例内任意两人，以双向称谓和解释为核心 |
| [Gramps Web](https://www.grampsweb.org/features/) | 自主部署、人物/家庭/事件/媒体数据及多种视图 | 借鉴结构化数据与可迁移性，不复制专业研究和复杂协作工作流 |
| [relationship.js](https://github.com/mumuy/relationship) | 中文称谓规则及关系链计算 | 作为候选规则库，经 MIT 许可审查、语义映射、边界及准确性测试后接入；不直接依赖其网页或远程服务 |
| [FamilySearch GEDCOM](https://gedcom.io/specs/) | 家谱行业数据交换规范 | 支持 5.5.1 和 7.0 的核心人物与关系，扩展字段使用本产品备份格式无损保存 |

差异化并非宣称市场上没有同类功能，而是将儿童友好设计、中文称谓深度、中英文并列解释、家庭私有化和低运维成本整合在同一产品。产品不依赖商业竞品 API，不采集第三方家谱数据，不接入公开历史记录数据库。

## 4. 用户角色与使用情景

| 角色 | 能力/目标 | 典型场景 |
| --- | --- | --- |
| 部署者（Cloudflare/GitHub 管理者） | 创建实例、配置 Secrets、维护域名和备份、升级 | 为自己的家庭部署；轮换 Passcode；灾难恢复 |
| Admin（管理者） | 通过 Admin Passcode 使用管理功能 | 录入祖辈、修正关系、上传照片、审核导入、恢复误删 |
| Viewer（家庭浏览者） | 通过 Viewer Passcode 浏览允许公开给本家庭的内容 | 儿童探索家谱、查询称谓、祖辈阅读家庭故事 |
| Demo Visitor（演示访客） | 浏览并体验完全虚构的家谱 | 其他家庭在部署前评估交互与功能 |
| 未认证访客 | 仅登录页和非敏感产品信息 | 打开私人站点，输入 Passcode |

部署者不是额外的 App 账号角色；Admin 和 Viewer 均没有个人账号。共享 Passcode 只能证明持有某个权限级别的凭证，不能确认真实身份、年龄或家庭成员本人。选定中心人物也不改变权限或代表身份认证。

主要旅程：

1. 部署者部署 → 配置两个 Passcode → 初始化家庭名称和首位人物 → 录入家族 → 分享 Viewer Passcode。
2. Viewer 登录 → 切换语言 → 选择自己作为中心 → 查看近亲 → 选择另一人 → 阅读中文、拼音、英文和关系路径 → 朗读称谓。
3. Admin 打开人物 → 添加关系或修改字段 → 预览图谱变化 → 保存 → 查看操作日志 → 必要时撤销或回收站恢复。
4. Admin 导出完整备份 → 安全保存到本地 → 新实例导入 → 校验数量、关系、媒体及隐私标记。
5. Demo 访客打开独立部署 → 直接体验虚构家谱 → 临时编辑（仅本地，关闭/重置后清除） → 查看部署指南。

## 5. GA 范围与功能地图

| 模块 | P0 / P1 | 需求编号 |
| --- | --- | --- |
| 身份认证、角色与私密字段 | P0 | FR-AUTH-001–006, FR-PRIV-001–003 |
| 初始化、实例配置、Demo | P0 / P1 | FR-SET-001–003, FR-DEMO-001–003 |
| 人物档案、亲属关系、搜索 | P0 | FR-PER-001–006, FR-REL-001–005, FR-SRCH-001–002 |
| 交互式家谱、中心人物及移动列表 | P0 | FR-TREE-001–006 |
| 家谱 PNG、SVG、打印 | P1 | FR-TREE-007 |
| 双向亲属称谓、学习解释、发音、自定义 | P0 / P1 | FR-KIN-001–008 |
| 人物照片及 PDF/扫描件 | P1 | FR-MED-001–005 |
| 事件、时间轴及近期纪念日 | P1 | FR-EVT-001–004 |
| 家庭故事及 Markdown | P1 | FR-STORY-001–003 |
| 操作日志、回收站、恢复 | P0 | FR-AUD-001–004 |
| GEDCOM 5.5.1/7.0、JSON、CSV 批量交换及手动备份 | P1 | FR-DATA-001–008 |
| 国际化、主题及儿童友好交互 | P0 | FR-UX-001–005 |

明确非目标（P2，不纳入 v1.0）：多租户/多家谱实例、个人注册账号、SSO/OAuth、公开真实家谱分享链接、社交网络、在线协作光标、学习小游戏或积分、AI Runtime/LLM/Workers AI、视频与音频文件上传、邮件/短信/推送通知、自动计划备份、原生移动 App、离线持久化私人数据/PWA 离线模式、DNA、历史数据库检索、复杂地图与迁徙可视化、水平树和扇形图、原生 XLSX 数据交换。浏览器打印为 PDF 不等于服务端 PDF 生成。个人家谱可包含父系、母系、伴侣及姻亲，不因姓氏拆分多个租户。

## 6. 信息架构与页面规范

| 页面 | 建议路由 | 访问 | 主要元素 |
| --- | --- | --- | --- |
| 登录 | `/login` | 未认证 | 产品名、语言/主题切换、Passcode、Remember me、错误与限流提示 |
| 首页/概览 | `/` | Viewer/Admin | 家庭标题、继续探索、近期事件、家族故事入口 |
| 家谱 | `/tree` | Viewer/Admin | 垂直图、人物中心图、中心人物、代数展开、缩放、选择关系、导出（权限过滤） |
| 人物列表 | `/people` | Viewer/Admin | 搜索、过滤、排序、移动友好列表；Admin 新增 |
| 人物详情 | `/people/:id` | Viewer/Admin | 基本信息、亲属、相册、时间轴、称谓入口、可见性过滤 |
| 称谓查询 | `/relationships` | Viewer/Admin | A/B 搜索选择、交换、双向结果、拼音、解释、路径、语音 |
| 家庭故事 | `/stories`、`/stories/:id` | Viewer/Admin | 故事列表、文章、关联人物和图片 |
| 家庭事件 | `/events` | Viewer/Admin | Upcoming Events、日期、类型、关联人物；编辑入口仅 Admin |
| 管理中心 | `/admin/*` | Admin | 人物/关系编辑、媒体、字段隐私、自定义称谓、数据导入导出、日志、回收站、设置 |
| Demo | 独立域名或独立 Worker | Public | 虚构示例、显著 Demo 标签、重置、部署文档链接 |

全局导航：家谱 / 人物 / 称谓 / 故事 / 事件，桌面采用顶部或侧边导航，手机采用少量底部入口与 More 菜单。登录页不显示真实家庭名称、头像或实例数据。私人内容加载前不闪现旧会话数据。所有页面必须提供 Loading、Empty、Error、No permission、Not found、Offline（仅提示、非离线缓存）状态。Viewer 看不到编辑操作和后台导航，同时服务端仍执行授权。未经认证的直接链接登录后仅允许返回本站安全相对路径。

## 7. 认证、授权、隐私与 Demo

### 7.1 权限矩阵

| 操作 | 未认证 | Viewer | Admin | Demo |
| --- | --- | --- | --- | --- |
| 私人站点读取家谱与非私密字段 | 否 | 是 | 是 | 否 |
| 查看 Private Fields / 私密媒体、事件和故事 | 否 | 否 | 是 | 否 |
| 查看双语称谓、切换视角和主题 | 否 | 是（授权数据） | 是 | 虚构数据 |
| 导出当前可见家谱图片/打印 | 否 | 是（过滤） | 是 | 虚构数据 |
| 编辑人物、关系、事件、故事及媒体 | 否 | 否 | 是 | 本地虚构副本 |
| 批量导入、完整备份、日志、恢复、实例设置 | 否 | 否 | 是 | 仅虚构体验，不接真实 API |
| 修改认证凭证/Secrets | 否 | 否 | 否（需平台权限） | 否 |

### 7.2 身份认证需求

| ID | 优先级 | 规格 | 验收标准 |
| --- | --- | --- | --- |
| FR-AUTH-001 | P0 | 单一 Passcode 输入框，服务端识别 Viewer 或 Admin；无需用户名或账户注册 | 两种不同凭证获得各自角色，错误输入不披露有效凭证或角色 |
| FR-AUTH-002 | P0 | 两个凭证通过 Cloudflare Secrets 配置；推荐保存带盐派生验证值（或高熵 Secret 的安全验证形式），另设独立会话轮换配置（若采用签名则使用独立签名密钥）；禁止写入 Git、前端或日志 | 秘密缺失、两者相同或配置非法时实例拒绝认证；凭证轮换后旧会话按轮换策略失效 |
| FR-AUTH-003 | P0 | Remember me 默认不勾选，普通会话最长 24 小时；勾选最长 30 天。时间由服务端校验，不无限滑动续期 | 模拟过期、篡改 Cookie、退出、轮换及跨实例重放均失败 |
| FR-AUTH-004 | P0 | 退出当前会话，清除 Cookie、内存私人数据、临时 URL；Admin 可通过平台撤销全部会话 | 退出后后退或直接访问 API 不显示私人信息；服务端吊销有效 |
| FR-AUTH-005 | P0 | 防暴力破解：登录限流、通用错误、逐步冷却；建议每 IP 5 次失败/分钟并实施多层滥用防护，避免永久锁定；部署者可额外配置 Cloudflare 防护 | 触发 429 和 Retry-After，正常凭证在冷却后可用；未认证请求不能造成无限数据库写入 |
| FR-AUTH-006 | P0 | 权限在 Worker API 和每个数据资源级校验，Admin 的破坏性操作需确认，恢复/清空等高风险操作重新验证 Admin Passcode | Viewer 构造写请求或下载 URL 得到 403/404，Admin 的二次验证过期后不能执行高风险操作 |

会话采用不透明随机 token、D1 仅存 token 哈希及过期/角色/撤销信息；Cookie 推荐 `__Host-familyroots_session`、Secure、HttpOnly、SameSite=Lax、Path=/、无 Domain；开发环境仅本地允许差异。所有修改请求验证同源 Origin 和 CSRF 防护；同源 API 默认无跨域授权。Passcode 建议随机生成至少 16 位高熵字符或多词随机口令，不使用生日、短数字 PIN、家庭姓名。Web Crypto 与凭证验证算法须在 Workers Free CPU 限制下压测；不得为通过压测而降低弱口令防护。可使用本地工具生成高熵 Passcode 并保存其固定长度验证值，使用恒定时间比较及速率限制；若采用 KDF，需测量参数与安全性。认证限流绑定在不同 Cloudflare location 间并非严格全局计数，不能单独当作强一致防线，须配合账户级防护和资源预算。[R9][R10]

### 7.3 隐私

| ID | 优先级 | 规格及验收 |
| --- | --- | --- |
| FR-PRIV-001 | P0 | Admin 按字段设置 Family-visible / Admin-only；完整生日、精确地点、简介、照片等敏感字段默认 Admin-only（拟定安全默认），允许显式开放。Viewer 的 API、列表、图谱、搜索、计数、时间轴、导出和计算结果不得泄漏隐私字段。 |
| FR-PRIV-002 | P0 | 关系本身默认对已认证家庭成员可见；若敏感收养、继亲或亲生关系需隐藏其类型/路径，可设关系 Admin-only；Viewer 不推断隐藏路径，返回“可见资料不足”，不披露存在何种私密关系。 |
| FR-PRIV-003 | P0 | 不采集身份证、护照、详细住址、个人联系方式、定位坐标等非必要数据；允许未知/空值；家庭简介、故事、自由文本提醒避免填入这些信息。提供 Admin 删除、更正与备份能力。 |

注：为了使人物基本图谱可用，姓名（或未知人物占位符）、最少关系连接属于基本可见字段；头像是否可见由 Admin 管理。若年龄/出生年份由私密日期推导，默认不显示，或通过独立明确授权的年份字段策略展示；禁止用年龄、生日提醒、生肖、搜索排序、称谓长幼分支反向泄漏私密生日。删除后的照片须考虑关联对象与历史保留期。产品不承诺特定法律合规认证；部署者应尊重在世亲属及儿童的隐私、征求适当同意、限制共享凭证传播。对部署者的数据所在地、Cloudflare 处理条款与适用法律应提供说明，不默认保证爱尔兰或 EU 数据驻留。

### 7.4 Demo 与实例配置

| ID | 优先级 | 规格及验收 |
| --- | --- | --- |
| FR-DEMO-001 | P0 | 独立 Demo Worker/域名，仅虚构 fixtures；无生产 D1/R2 绑定、生产 Secrets 或跨域生产 API；网络和配置测试确认隔离 |
| FR-DEMO-002 | P1 | 无需登录的 Demo 浏览与临时模拟编辑；所有写入仅在当前浏览器内存中的虚构数据副本，不落共享数据库；刷新/重置恢复；不允许导入真实私人文件，上传模拟采用内置示例 |
| FR-DEMO-003 | P1 | 展示醒目标识、说明虚构数据、重置及部署入口；演示导出仅虚构资料；禁止通过改变模式参数访问生产资源 |
| FR-SET-001 | P0 | 每实例一个家谱；首次 Admin 登录引导配置家庭名称（中/英文可选）、简介、家庭时区、默认中心人物（可为空）、可选 Logo；以空库初始化，不包含作者个人资料 |
| FR-SET-002 | P1 | Admin 修改非秘密实例配置、默认显示、隐私默认和存储预算（安全上限可由部署者约束）；Viewer 仅可修改本设备偏好 |
| FR-SET-003 | P1 | 维护页面显示应用版本、数据格式版本、存储使用估计、备份提示；错误或未初始化时给出不泄密的引导 |

## 8. 人物档案、家庭关系与搜索

### 8.1 人物字段（已确认 17 项）

除 ID 等技术字段外，以下为 GA 人物档案范围。姓名至少可用一个显示名，未知人物允许全部姓名为空，由 UI 显示“未知亲人 / Unknown relative”。无需强制出生或性别字段。技术字段不作为用户必须填写的资料。

| 字段 | 规格 |
| --- | --- |
| 中文姓名 | Unicode 简体中文或原始姓名字符；不强制自动繁简转换 |
| 英文姓名 | 英文或原始 Latin 名称；保留用户大小写和拼写 |
| 昵称/小名 | 可多值，支持中英文 |
| 性别 | 男、女、其他/自定义（拟定包容性选项）、未知；默认家庭可见，管理员可逐人隐藏；不根据姓名猜测 |
| 人物头像 | 可选，关联媒体对象；无头像使用中性插画/首字母 |
| 出生日期 | 精确、年月、年份、约略/范围、未知；保留原始文本和精度 |
| 出生地点 | 文字地点，可为空；不收集详细地址 |
| 在世/已故/未知 | 枚举；不依据年龄自动判定已故 |
| 去世日期 | 可不完整；状态与日期冲突时提示修正，不自动抹去数据 |
| 现居国家及城市 | 国家、城市可分别填写，不保存经纬度或街道 |
| 祖籍 | 文字，可按需要填写中英文 |
| 个人简介 | 中英文可独立录入，普通文字，保留原始内容 |
| 人物照片集 | 多个媒体关联，可含说明、日期、排序 |
| 姓氏 | 独立可选文本；不从姓名自动截取作为唯一真值 |
| 家族自定义称谓 | 通过称谓规则或 A→B 定向覆盖记录，可由人物详情维护，非全局无方向字符串 |
| 生肖 | 由可用出生日期推导，中文生肖按农历新年分界规则；日期不足或超出验证日历范围时返回未知/候选，不按公历年份盲算；不引入额外农历出生字段 |
| 姓名拼音 | 支持手工输入/更正；可选本地拼音建议，复姓、多音字须由用户确认，不强制生成 |

日期建议统一结构：`kind=exact|month|year|month_day|approximate|range|unknown`，起止 ISO 日期或年/月精度、无年份的月日、原始文本；不得把 1930 年自动填作 1930-01-01 或用于精确年龄。年龄显示为精确值、约值/范围或未知；已故显示享年（可计算时）；按实例时区计算当天，不因时区偏移改变生日。支持日期历史边界、闰年校验和不确定性；生日/去世日期明显逆序时拒绝精确冲突，约略日期只提示。

### 8.2 人物管理

| ID | 优先级 | 需求及验收 |
| --- | --- | --- |
| FR-PER-001 | P0 | Admin 新增人物，可从空白或现有人物的“添加亲人”入口创建；只需姓名或确认未知人物，占位 ID 稳定；成功后图谱出现新节点。 |
| FR-PER-002 | P0 | 详情展示全部授权字段，Admin 可编辑；中英文姓名缺失时回退到另一语言，不显示虚构翻译。 |
| FR-PER-003 | P0 | 人物软删除前展示受影响关系、事件、照片；删除后从浏览图谱移除，恢复前保留关联；不能因删除一个人级联永久删除其他人物。 |
| FR-PER-004 | P0 | 编辑前检查版本号；同时编辑同一人物时后提交者收到 409 并查看差异/重载，不静默覆盖。 |
| FR-PER-005 | P0 | 重复姓名合法；新增/导入时提示潜在重复（姓名、生日、亲属等），禁止自动合并；合并可采用显式人工修正或经确认的合并流程，不丢失关系。 |
| FR-PER-006 | P0 | 支持不完整资料、生肖/年龄计算及姓名拼音编辑；测试年界、农历新年、闰日、未知值、同名人物。 |

### 8.3 关系管理

家谱底层是有类型的属性图（typed property graph），不是每人只能有一个父亲/母亲的树。关系分别记录亲子边和伴侣边；兄弟姐妹、祖孙、堂表亲优先由关系推导，避免冗余矛盾。知道存在兄弟姐妹但不知道父母时，可选择创建未知共同父母（明确标为未知、不得把未知人假设为确定血亲），或建立显式 sibling assertion（可声明 full/half/unknown），在后续补全时提示协调。亲生/收养/继亲/监护/未知不互相覆盖；继亲可从伴侣关系推导，但不得将继父母当生父母。监护作为拟定补充关系类型，不强制普通用户使用。

| ID | 优先级 | 需求及验收 |
| --- | --- | --- |
| FR-REL-001 | P0 | 支持亲生父母、养父母、继父母、未知亲子关系；可记录开始/结束或不确定状态；同父异母、同母异父由共享亲生父母推导，资料不足时标注。 |
| FR-REL-002 | P0 | 伴侣关系支持已婚、未婚伴侣、分居、离婚、再婚、丧偶、未知；支持同性伴侣、多段关系；当前与历史明确区分，可保留多段历史，不默认判定所有同时存在的伴侣关系为错误。 |
| FR-REL-003 | P0 | 从人物卡添加现有人物或新人物作为父母、子女、伴侣、兄弟姐妹；支持更正关系类型，预览受影响称谓与布局。 |
| FR-REL-004 | P0 | 拒绝自指亲子、自我伴侣、完全重复边、祖先有向循环；检查直接和间接亲子循环。祖先与后代间的亲子循环禁止，但多个共同祖先、跨支婚姻等合法家族图结构不能被全局无环规则错误阻止。年龄异常及异常关系提示人工确认，不因历史数据不完整一律拒绝。 |
| FR-REL-005 | P0 | 关系具有独立 ID、可见性、版本、软删除与审计；新增/删除/恢复后关系查询和图谱同步更新；删除关系不删除人物。 |

### 8.4 搜索

FR-SRCH-001（P0）：按授权可见的中文/英文姓名、姓氏、昵称、拼音搜索，Unicode 规范化、大小写不敏感、支持拼音无声调形式；结果按相关性排序，分页/虚拟列表，不因同名自动选择。Viewer 不索引私密值。

FR-SRCH-002（P0）：提供在世状态、可见出生年份范围、已知分支等过滤（不可泄露隐藏字段）；从结果定位图谱人物、打开档案或填入称谓 A/B。空结果有清除筛选入口。

## 9. 家谱展示与交互

| ID | 优先级 | 规格及验收 |
| --- | --- | --- |
| FR-TREE-001 | P0 | 垂直家谱：祖辈在上、后辈在下，同代/伴侣布局可读；区分亲子、伴侣、收养/继亲及历史关系（图例+线型+文本，不仅颜色）；支持局部多次出现的同一人物，标识为同 ID，点击可定位原节点。 |
| FR-TREE-002 | P0 | 人物中心视图：选定任意人物，优先展示父母、伴侣、子女、兄弟姐妹及可展开亲属；支持断开的家族分支，不要求所有人物有共同祖先。 |
| FR-TREE-003 | P0 | 手机友好人物列表作为完整浏览方式，非仅图谱缩小；人物详情和称谓查询可在列表完成。 |
| FR-TREE-004 | P0 | 拖动、缩放、适应视口、重置、展开/折叠分支、可控代数；触屏双指缩放、键盘按钮可用；初始建议展示上下各两代，可调且不限制实际家谱深度。 |
| FR-TREE-005 | P0 | 中心人物可在任意视图改变，并在当前设备记忆；本地只记不透明 ID 和偏好，注销时清私人内容，重新认证后验证该 ID 权限，失效回退默认人物或列表。 |
| FR-TREE-006 | P0 | Compact 与 Detailed 两种节点密度；显示姓名、头像、出生年、年龄及相对中心人物的称谓（授权且可计算时）；选中节点进入详情或添加 A/B，未知状态使用易懂占位文本。 |
| FR-TREE-007 | P1 | 当前视图/明确选定分支可导出 PNG、SVG、打印友好页面；通过浏览器打印保存 PDF。导出预览包含范围及隐私说明；SVG 自包含或安全嵌入授权媒体，无外链、脚本或私密 metadata。大图分区/提示，失败可重试，不要求一次导出任意规模。 |

布局不是唯一真实数据结构；渲染算法可选择 React Flow + ELK/Dagre、D3 或其他兼容库，经 Phase 1 验证复杂图、触控、导出和无障碍后确定。界面不得因一千节点全部强制展开而卡死，采用按需展开、可见节点裁剪/虚拟化、分批加载，布局和称谓计算可使用本地 Web Worker；前端接收的图数据始终经过权限过滤。图谱不能依赖颜色表达性别或关系类别；键盘/屏幕阅读器可通过结构化人物列表获得等价信息。

## 10. 中英文亲属称谓引擎（核心特色）

### 10.1 功能需求

| ID | 优先级 | 规格及验收 |
| --- | --- | --- |
| FR-KIN-001 | P0 | 在图谱上依次选择 A/B，或独立页面搜索两人；明确 A 是称呼者、B 是被称呼者；可取消、交换、修改；A=B 显示自己 / Self。 |
| FR-KIN-002 | P0 | 同时独立计算 A→B 与 B→A，显示标准中文称谓、拼音、英式英语谱系关系；不得简单交换字符串。 |
| FR-KIN-003 | P0 | 显示简洁日常称呼建议（含家庭自定义），与正式亲属关系分区，例如 Father / Dad；英文 Auntie 作为社交称呼时明确不是严格谱系标签。 |
| FR-KIN-004 | P0 | 提供有序关系路径（人物及边标签）、双语自然语言解释，支持点击路径人物；关系无路径、隐藏关系、未知长幼、未知性别、多条路径或历史关系时，给出准确的限定说明。 |
| FR-KIN-005 | P0 | 中文支持常见普通话标准称谓、常用别称及堂/表、父/母系、长/幼、婚姻、姻亲区分；规则不足时显示可验证关系链，不编造罕见称谓。 |
| FR-KIN-006 | P1 | Admin 自定义家族称谓：支持定向 A→B 覆盖及按关系类型的家庭级别称；显示标准结果与家庭习惯，用户可恢复默认；自定义词可维护中文、拼音、英文。 |
| FR-KIN-007 | P1 | Web Speech API 朗读中文称谓与英文关系，播放/停止，自动选择已安装的 zh-CN/en-GB 或同语言可用声音；无可用声音时保留文字与拼音并提示。隐私默认仅本地语音（`localService` 可验证时），不朗读真实人物姓名或私密内容，不接付费 TTS；无法确认本地能力则降级。 |
| FR-KIN-008 | P0 | 规则引擎纯确定性，不调用 LLM；规则版本化、可重复测试；同一授权图、策略及规则版本产生稳定排序和结果，任何图更新后缓存失效。 |

### 10.2 计算语义和规则

1. 构建授权图快照（边方向为 parent→child、partner 无向语义、sibling assertion 双向；状态、来源类型和可见性参与计算）。浏览端不得访问 Admin-only 字段或关系。计算可在浏览器本地执行，服务端导出或未来其他消费者应复用共享纯函数。
2. 先识别直接关系与同一人物，再以共同祖先计算血缘（亲生）和其他合法社会亲属关系（收养、继亲、伴侣、姻亲）。采用有类型的 BFS/祖先集合交集等算法，对每条路径维护访问集合以防循环；避免只按最短路径将婚姻捷径误判为血亲。设置每次计算工作量、候选路径数与可取消机制；预算耗尽时返回“分析未完成/可展开更多”，而非断言无亲属关系。支持不限制保存的代数，查询可受计算预算保护。
3. 同一父母的完整/部分共享情况必须区分；若只能证明一位共同父母、另一位未知，则不能自动判定 full 或 half。识别收养关系并标注，不将其计作基因血缘；继亲和前姻亲按状态和文化规则分别解释。历史伴侣产生的亲属称谓标注“曾经/历史关系”，不冒充现任。
4. 对中文规则需要性别、父/母系、同辈长幼时，只用已授权且可信资料。长幼可由不重叠日期区间或独立明确记录的相对顺序确定（相对顺序建议作为关系元数据，不增加强制个人字段）；日期相同或重叠时不武断排序。未知性别时提供中性关系描述、合理候选或路径，避免默认男/女。多路径返回主要关系与其他独立的有意义路径，不枚举所有简单路径；采用公开规则排序（直接关系、可确认血缘/收养关系、当前姻亲、历史关系；同类按长度及稳定 ID），不把排序当作家庭亲密程度。
5. 英文谱系：直系用 parent/child、grandparent/grandchild、great-grandparent 等；旁系用 sibling、aunt/uncle、niece/nephew、cousin 等，并注明 half、adoptive、step、in-law、former 等适用限定。对两个均非共同祖先直系、且至同一共同祖先距离分别为 m、n（m,n≥2），cousin degree=min(m,n)-1，removal=abs(m-n)。若存在多共同祖先先按有意义的最接近路径去重；其他路径保留。m 或 n 为 0/1 时使用直系/叔舅姑姨或甥侄规则，不套 cousin 公式。英语日常称呼可为 Mum、Dad、Grandad、Auntie + Name，但不要求用英文名直译中文父母系差异。
6. 中文映射建议以本地规则库 relationship.js 作为 adapter 输入标准化关系链；验证其性别、年龄限定、复杂婚姻和收养等覆盖，不支持的部分用自有规则或明确解释。保留 MIT 版权声明及第三方许可。拼音词典和生肖算法同样须验证及许可审查，不发送数据到翻译 API。[R4]
7. 输出标准关系、自定义称呼、别称、拼音、解释、路径、确定性与限制；标准结果永不被别称覆盖。家庭自定义优先级：定向人物对覆盖 > 家庭关系类型别称 > 标准日常建议。规则不能创建或改变实际图关系。

建议共享接口：

```ts
interface KinshipQuery {
  fromPersonId: string;
  toPersonId: string;
  graphRevision: string;
}
interface KinshipDirection {
  standardZh: string[];
  pinyin: string[];
  standardEn: string[];
  everydayZh: string[];
  everydayEn: string[];
  customAddress?: { zh?: string; pinyin?: string; en?: string };
  explanation: { zh: string; en: string };
  paths: Array<{ personIds: string[]; relationIds: string[]; kind: string }>;
  certainty: 'confirmed' | 'ambiguous' | 'insufficient' | 'unrelated_in_visible_graph' | 'budget_exceeded';
  notices: string[]; // i18n keys, not raw sensitive values
}
interface KinshipResult {
  forward: KinshipDirection;
  reverse: KinshipDirection;
  ruleVersion: string;
}
```

### 10.3 标准验收样例（全为虚构人物关系）

| A 与 B 的已知关系（A 称呼 B） | 中文标准/常用 | 英文关系 | 反向结果或边界 |
| --- | --- | --- | --- |
| 女儿 → 父亲 | 爸爸/父亲，bà ba | Father / Dad | 女儿 Daughter |
| 儿子 → 母亲 | 妈妈/母亲，mā ma | Mother / Mum | 儿子 Son |
| 孩子 → 父亲的父亲 | 爷爷，yé ye | Paternal grandfather | 孙子/孙女或孙辈（依资料） |
| 孩子 → 母亲的母亲 | 外婆/姥姥，wài pó / lǎo lao | Maternal grandmother | 外孙/外孙女或外孙辈 |
| 男孩 → 父亲的哥哥 | 伯父/伯伯，bó fù / bó bo | Paternal uncle (father's elder brother) | 侄子 Nephew |
| 男孩 → 父亲的弟弟 | 叔叔，shū shu | Paternal uncle (father's younger brother) | 侄子 Nephew |
| 女孩 → 母亲的弟弟 | 舅舅，jiù jiu | Maternal uncle | 外甥女 Niece |
| 女孩 → 父亲的姐妹 | 姑姑，gū gu | Paternal aunt | 侄女 Niece |
| 女孩 → 母亲的姐妹 | 姨妈/阿姨，yí mā / ā yí | Maternal aunt | 外甥女 Niece |
| A → 父亲兄弟的年长女儿 | 堂姐，táng jiě | Older female first cousin (paternal line) | 按 A 性别、长幼得堂弟/堂妹等 |
| A → 母亲姐妹的年幼儿子 | 表弟，biǎo dì | Younger male first cousin | 按 A 性别及长幼得表哥/表姐等 |
| 女孩 → 父亲的表姐 | 表姑/表姑妈，biǎo gū | First cousin once removed | 反向为表侄女等常用称谓，视家族习惯及具体路径注明；英文同为 first cousin once removed |
| A → 父亲兄弟（长幼未知） | 伯父或叔父；解释缺少长幼 | Paternal uncle | 不猜长幼 |
| A → 共享一个亲生父母且另一父母明确不同的兄弟姐妹 | 同父异母/同母异父的兄弟姐妹 | Half-sibling | 双向验证；性别/长幼缺失不猜 |
| A → 养父母 | 养父/养母或养父母 | Adoptive parent | 养子女；非生物血缘推断 |
| A → 继母 | 继母 | Stepmother | 继子女；与亲生母亲区分 |
| A → 前配偶 | 前配偶/前夫/前妻（资料允许时） | Former spouse / Ex-spouse | 历史关系，不显示为现任 |
| A → 性别未知亲子 | 父母/子女等中性表达 | Parent / Child | 不生成特定 Dad/Mum |
| A → A | 自己 | Self | 自己 |
| 断开分支或私密路径不可见 | 当前可见资料无法建立关系 | No relationship found in available data | 不声称现实无亲属关系，不透露隐藏路径 |
| A、B 存在两个有效关系路径 | 分别显示标准称谓与路径 | Multiple relationships | 不合并成虚假唯一结果 |

验收样例不仅是词典字符串匹配，还须验证图构造、路径方向、亲属代数、隐私过滤、关系状态、拼音及反向计算。扩展 golden dataset（建议至少 200 个有方向案例，含上述类目、不同性别和多路径组合）。罕见地域称谓可通过别称配置补充，不能承诺覆盖所有中国方言、宗族排行或世界文化称谓。

## 11. 家庭媒体与文件

| ID | 优先级 | 规格及验收 |
| --- | --- | --- |
| FR-MED-001 | P1 | 支持头像、人物照片集、家庭图片、PDF 和老家谱扫描件；JPEG/PNG/WebP 及 PDF 为最低支持格式，HEIC/HEIF 不保证原生解码，给出转换提示。无视频/音频文件上传。 |
| FR-MED-002 | P1 | 客户端预览、旋转、缩放和压缩；拟定头像最长边 512 px、照片最长边 2048 px，目标平均 ≤1 MB；管理员可保留原始扫描件。上传上限拟定图片原始 15 MB、PDF 25 MB，可在安全配置范围内调整。 |
| FR-MED-003 | P0 | R2 私有 bucket，无 public r2.dev、自定义公开媒体域名或长期公开签名链接；Worker 验证权限及关联后流式返回，`Cache-Control: private, no-store`；禁止通过猜测 key 访问；私密媒体不进入 Viewer 图谱及导出。 |
| FR-MED-004 | P1 | 说明、顺序、关联人物/故事、拍摄日期可不完整、可见性；头像与照片可复用同一对象；删除关联不直接永久删除仍被引用文件。 |
| FR-MED-005 | P0 | 允许类型与文件签名校验、文件大小限制、随机对象键；客户端重编码照片去除 EXIF/GPS，服务器验证可接受格式及风险，说明保留原件可能含 metadata；拒绝上传 SVG/HTML/可执行文件；PDF 默认安全附件下载，禁止执行嵌入脚本，提示本地安全查看。文件状态 pending/ready/deleting/failed；上传失败可重试，孤儿对象由 Admin 手动维护清理。 |

照片处理不依赖外部图片服务。缩略图与压缩后的照片应计入同一容量预算。媒体可见性采用对象与关联权限的交集：私密对象即使被非私密故事引用也不公开。若需要不同可见性，应复制为独立授权对象。不得以原图的隐藏 EXIF、文件名、PDF 标题或导出 SVG metadata 泄漏个人隐私。

## 12. 家庭事件、时间轴与近期纪念日

| ID | 优先级 | 规格及验收 |
| --- | --- | --- |
| FR-EVT-001 | P1 | Admin 新增、编辑、删除家庭事件：出生、去世、结婚/分开、移居、毕业、重要成就、家庭聚会、自定义。事件具中/英文可选标题、类型、日期精度、地点文字、描述、可见性及一到多位关联人物。 |
| FR-EVT-002 | P1 | 人物详情显示按日期排序的时间轴；日期未知的事件单独列出；出生/去世等档案派生事件避免重复记录，编辑同步或注明独立来源。 |
| FR-EVT-003 | P1 | 首页 Upcoming Events 按实例时区展示未来 30 天（拟定，可选 7/30/90 天）的生日、结婚纪念日、已故亲人纪念日和未来事件。年/月日不足不构造假日期；只有月日而无年份时可提醒但不算年龄；闰日重复规则拟定为非闰年 2 月 28 日并注明。 |
| FR-EVT-004 | P1 | 事件及其派生提醒遵循字段/关联隐私；生日仅在允许共享必要日期时展示；仅应用内显示，不发电子邮件、短信、Push 或后台定时提醒。 |

## 13. 家庭故事

FR-STORY-001（P1）：Admin 创建、编辑和软删除家庭故事，包含中英文可选标题/正文、日期、封面、照片及附件，关联零到多个家谱人物；支持家族起源、祖辈故事、移民经历、家庭传统等自由内容。单语言缺失时显示原文与语言标签，不调用 AI 翻译。

FR-STORY-002（P1）：支持基础 Markdown：标题、段落、加粗/斜体、列表、引用、链接、由内部媒体 ID 引用的图片；预览与阅读模式使用安全渲染和 HTML sanitisation。禁止原始 HTML、脚本、iframe、危险协议与自动加载外部图片；外部普通链接需清楚标记、避免 referrer 泄漏。

FR-STORY-003（P1）：Viewer 仅浏览可见故事，支持按标题、可见关联人物及日期筛选；私密媒体、私密链接目标、删除对象不渲染；Admin 编辑保存具版本冲突保护和日志。

## 14. 操作日志、回收站与恢复

| ID | 优先级 | 规格及验收 |
| --- | --- | --- |
| FR-AUD-001 | P0 | 对 Admin 业务写入记录 UTC 时间、角色、操作类型、资源 ID、变更前后结构化数据/差异、事务/导入批次 ID；不声称知道真实操作者，不记录 Passcode、原始 Cookie 或认证密钥。 |
| FR-AUD-002 | P0 | Admin 查看分页日志、按日期/操作/资源筛选；Viewer 无权访问；业务操作与日志应在同一 D1 原子批次成功/回滚；R2 采用补偿和状态机，不能虚称 D1/R2 跨服务原子事务。 |
| FR-AUD-003 | P0 | 人物、关系、故事、事件、媒体关联等软删除进入回收站；拟定默认保留 30 天，标示过期时间；不运行自动备份任务，过期对象在 Admin 手动清理时可永久删除；数据保留不能被误认为自动消失。恢复前检查冲突、依赖与祖先循环。 |
| FR-AUD-004 | P0 | 通过历史版本进行恢复或回退，保留新的审计记录；如果依赖已永久删除或当前版本冲突则预览并拒绝盲目覆盖。永久删除、批量清理需 Admin 再验证及确认；清理相关历史快照中的个人数据（保留最少操作元数据），并说明已下载备份需由家庭自行删除。 |

拟定审计保留 90 天、回收站 30 天，可配置并受 D1 容量控制。默认不自动擦除，提供维护提示、分页手动清理；如果选择隐私删除，应立即清除本产品中可安全移除的历史与文件，而非等待保留期。D1 Time Travel（免费计划短期恢复）不受 App 级删除完全控制，文档说明云端历史保留窗口，不保证即时不可恢复。生产审计不可由普通编辑 API 随意改写；但它不是防 Cloudflare 账户管理员篡改的外部不可变审计系统。

## 15. 数据交换、手动备份和恢复

### 15.1 范围及格式约定

| 形式 | 用途 | 保障范围 |
| --- | --- | --- |
| GEDCOM 5.5.1 / 7.0（`.ged`） | 与其他家谱软件交换核心人物与关系 | 标准可表示的姓名、性别、日期/地点、在世状态（可表达时）、家庭、亲子和伴侣关系；不可表达的自定义称谓、隐私、故事、日志等明确报告，不保证无损 |
| JSON（`.json` / ZIP 容器） | 完整结构化备份、批量导入导出 | 全部业务实体、可见性、关系、事件、故事、媒体元数据及可恢复媒体、设置、回收站和允许保留的历史 |
| CSV（UTF-8，多表 ZIP 容器） | 电子表格批量编辑、导入导出及完整备份 | 通过多表主外键、版本清单和媒体目录实现与完整 JSON 同等业务数据范围；单表 CSV 仅用于特定实体的批量导入，不宣称完整备份 |

JSON 和 CSV 的完整备份均建议使用 ZIP 作为运输容器：JSON 备份包含 `manifest.json`、`data.json`、`media/`；CSV 备份包含 `manifest.json`、`tables/*.csv`、`media/`。单独的 JSON 或 CSV 可以导出纯结构化数据，但缺少媒体二进制时必须标记为 data-only，而非完整备份。ZIP 不改变底层 JSON/CSV 格式。完整备份不包含 Passcode、验证值、会话 token、签名密钥、Cloudflare 账户标识、访问凭证或不必要的安全日志。用户本地备份可能包含儿童照片及私密字段；下载前提示安全保存和自行加密，不自动上传至第三方。无需自动备份或 Cron Trigger。

### 15.2 详细需求

| ID | 优先级 | 规格及验收 |
| --- | --- | --- |
| FR-DATA-001 | P1 | 双版本 GEDCOM 核心导入和导出；自动识别版本、字符编码（UTF-8 必须支持，5.5.1 的其他编码不支持时明确提示）、个体及家庭记录、亲子关系；处理引用先后顺序、未知日期和常见扩展；不得抓取 GEDCOM 中外部媒体 URL。 |
| FR-DATA-002 | P1 | GEDCOM 导入前生成预览：人物/家庭/边数量、重复候选、无法映射字段、非法引用及日期；错误逐项定位，不默默丢弃。导出可选择 5.5.1 或 7.0，包含明确损失报告，对目标格式无法表达的同性伴侣、多段关系、收养/继亲、自定义字段使用明确映射或跳过警告，不伪造 HUSB/WIFE 性别。 |
| FR-DATA-003 | P1 | JSON 完整备份包含 schemaVersion、应用版本、生成时间、实体数据、媒体索引、校验和、数量；导出及导入均支持 Admin；空实例恢复后核心数据、私密标记、关系和媒体哈希一致。 |
| FR-DATA-004 | P1 | CSV 完整备份具有对应的多表结构，UTF-8、明确表头、日期规范、NULL 与空字符串区分、引号/换行转义、多值字段 JSON 编码或关联表；稳定 ID 保持关系；提供 Excel/LibreOffice 友好模板及 CSV 注入安全机制，确保往返时能够恢复原始文本。 |
| FR-DATA-005 | P1 | 批量导入支持 JSON 和 CSV，预览、校验、人工解决冲突；提供追加/合并和完整恢复模式；合并仅按明确 ID 映射或人工确认，不根据同名自动合并；导入阶段对循环、缺失引用、格式版本、非法权限与文件大小进行检查。 |
| FR-DATA-006 | P1 | 手动恢复完整备份需要 Admin 二次认证；可先下载当前备份；在新空实例完整恢复或在原实例显式替换；替换采用暂存、验证、提交和失败回滚/补偿流程，任何部分失败不得被显示为成功；恢复后撤销旧会话并重新登录。 |
| FR-DATA-007 | P1 | 大批量文件使用客户端解析/分块、可恢复导入任务和流式媒体上传/下载，不在单次免费 Worker 调用内处理整包；支持进度、错误明细、重试、取消及未完成批次清理。导出使用一致性数据快照或版本校验，导出期间变化时重试或停止，不能生成看似有效的混合版本。 |
| FR-DATA-008 | P0 | 完整备份、导入及恢复仅 Admin；解析外部输入不得执行代码，不提取路径穿越文件，防 ZIP bomb、超大解压尺寸、重复 entry、公式注入、越权和 ID 注入。未知 schemaVersion 拒绝写入并说明升级方式。 |

CSV 设计：每表使用明确唯一键、引用 ID 与 `schemaVersion`；建议 `people.csv`、`person_names.csv`、`parent_edges.csv`、`partner_edges.csv`、`sibling_assertions.csv`、`visibility.csv`、`events.csv`、`event_people.csv`、`stories.csv`、`story_people.csv`、`media.csv`、`media_links.csv`、`kinship_overrides.csv`、`settings.csv`、`audit_log.csv` 等。针对以 `=`, `+`, `-`, `@` 或可疑控制字符开头的文本，采用可逆的、文档化的安全编码（例如显式标记并在展示用 CSV 中前置单引号，原始数据仅由标记或编码字段恢复）；不能未经识别就去掉用户真实单引号。对系统生成的备份与外部导入使用不同信任级别，所有数据仍须服务端验证。

导入暂存原则：生成 `job_id`、预览结果、基础 revision 与校验和；将待提交数据分块写入非活动 staging revision，媒体对象使用独立临时 key；提交时校验图完整性及版本，原子切换 active revision 或采用满足等价原子可见性的机制；失败前现有数据仍可读，已上传对象可清理。正常编辑与导入不得互相静默覆盖，替换期间暂停写入或检测版本冲突；不要把跨 D1 和 R2 的工作假装成 SQL 单事务。恢复的审计记录保留来源标记，不能冒充当前实例真实操作。

## 16. UI/UX、国际化和可访问性

| ID | 优先级 | 规格及验收 |
| --- | --- | --- |
| FR-UX-001 | P0 | 儿童教育风（不是小游戏风）：活泼插画、友好的树/叶/根视觉隐喻、圆角卡片、明快柔和色彩、清晰大按钮；成年人也能阅读密集家谱；管理表单保持简洁专业。品牌 Logo、最终配色和插画风格另行设计。 |
| FR-UX-002 | P0 | Light / Dark / System 三种主题（System 为拟定默认），无刷新切换，保存设备偏好，所有页面和图谱支持；图例、连接线、选中态、导出预览在两种主题下均清晰。 |
| FR-UX-003 | P0 | UI 完整支持简体中文和英式英语；i18next/react-i18next 候选；语言可在登录前切换，优先使用设备已选偏好，其次浏览器语言，最终回退 en-GB；不硬编码业务界面字符串。 |
| FR-UX-004 | P0 | 称谓及学习解释同时显示中英文与带声调拼音；界面其余部分单语，不强制每个按钮双语；用户输入保持原文，不自动翻译姓名/故事；日期、复数、数字及排序按语言本地化。 |
| FR-UX-005 | P0 | 响应式布局覆盖 Desktop、Laptop、Tablet、Mobile；320 CSS px 起关键页面可用，图谱作为二维内容允许独立滚动/缩放，不能导致整页横向溢出；触控、键盘和鼠标均可操作。 |

设计细则（拟定）：页面主体采用可读的系统字体及本地/随包 CJK fallback，不从外部字体 CDN 拉取私人访问上下文；正文建议不低于 16 CSS px，儿童主要触控目标至少 44×44 CSS px；符合 WCAG 2.2 AA 的文本/非文本对比、焦点、键盘、标签、错误反馈与可重排要求；动画遵守 `prefers-reduced-motion`，不使用自动语音或闪烁。图谱颜色不绑定性别；在世/已故状态以温和文字及符号呈现，不使用令人不适的图像。避免深层专业菜单，管理功能和儿童浏览路径分离。关键操作使用图标加文本，不依赖图标猜测；在手机上通过 bottom sheet 或完整详情页展示人物信息。

| Viewport 验收样例 | 主要体验 |
| --- | --- |
| 320×568 / 390×844 | 单列，人物列表、可触控搜索，称谓卡上下布局 |
| 768×1024 / 1024×768 | 平板横竖屏，图谱与可展开详情 |
| 1366×768 | 笔记本，图谱及侧栏并排，控制项不遮挡 |
| 1920×1080 | 桌面，充分利用空间，正文保持合理行宽 |

## 17. 技术架构、数据模型与 API 契约

### 17.1 架构与技术栈

```mermaid
flowchart TD
  G[Public GitHub Repository] --> B[Cloudflare Workers Builds]
  B --> W[Production Worker + Static Assets]
  U[Family Browser] -->|HTTPS same origin| W
  W --> A[Hono API: Auth / ACL / CRUD / Jobs]
  A --> D[(Private D1)]
  A --> R[(Private R2 Standard)]
  S[Cloudflare Secrets] --> A
  G --> DM[Independent Demo Worker + fictional fixtures]
  V[Demo Visitor] --> DM
```

生产环境是前端 SPA + 同源 Worker API，非纯静态网页，也无需自建常驻服务器。所有私人读写经过 Worker，D1/R2 binding 仅服务端可用。Demo 与生产不共享数据面。前端静态 JS/CSS 可以公开，但不得包含真实家谱；`/api/*` 及媒体路由必须先进入 Worker 认证，不允许 SPA fallback 返回伪成功或绕过权限。错误路由返回正确 HTTP 状态；SPA history fallback 只用于前端页面。建议使用 Vite 官方 Cloudflare 集成或经验证的等价构建方式。

| 层 | 技术与约束 |
| --- | --- |
| 语言 | TypeScript Strict Mode，明确类型、共享 schema；禁止随意 `any` 或忽略编译错误 |
| 前端 | React + Vite + Tailwind CSS，组件库候选 shadcn/ui 或轻量自有组件，图标候选 Lucide |
| 图谱/布局 | 候选 React Flow + ELK/Dagre、D3；Phase 1 验证后锁定版本，不预设未经测试的选型 |
| 国际化 | i18next/react-i18next 候选，zh-CN / en-GB |
| API | Hono + Cloudflare Workers；运行环境使用 Web APIs，不依赖不兼容的 Node 原生模块 |
| DB | D1 SQLite；版本化 SQL migrations、外键、索引、prepared statements；D1 为主数据源 |
| 对象存储 | R2 Standard 私有 bucket；对象存储 key 与业务实体 ID 分离 |
| 鉴权 | Cloudflare Secrets + D1 session；Cloudflare 速率限制能力及必要防护 |
| 数据验证 | 候选 Zod 或等价 schema，浏览端与 Worker 共用校验规则，服务端权威验证 |
| 称谓 | 自有 graph engine + 候选 relationship.js adapter + English kinship rules；本地确定性运行 |
| 包与构建 | pnpm + lockfile，固定受支持 Node/pnpm 版本，Vite、Wrangler 或当期官方支持 CLI |
| 测试 | Vitest、React Testing Library、Cloudflare Workers 测试集成/测试服务、Playwright、axe-core（候选） |
| 工程规范 | ESLint、Prettier、TypeScript、SemVer、MIT、公开 GitHub；无 GitHub Actions/Workflows |

不强制引入 KV、Durable Objects、Queues、Cron、Workers AI 或其他有额外成本/运维的服务。需要新增服务时先记录 ADR、免费额度影响及替代方案，经评审后实施。无运行时 AI、远程翻译、分析 SDK、第三方登录或广告。

### 17.2 逻辑数据模型（实施基线）

```mermaid
erDiagram
  PERSON ||--o{ PARENT_EDGE : parent
  PERSON ||--o{ PARENT_EDGE : child
  PERSON ||--o{ PARTNER_EDGE : member_a
  PERSON ||--o{ PARTNER_EDGE : member_b
  PERSON ||--o{ SIBLING_ASSERTION : member_a
  PERSON ||--o{ SIBLING_ASSERTION : member_b
  PERSON ||--o{ EVENT_PERSON : participates
  EVENT ||--o{ EVENT_PERSON : has
  PERSON ||--o{ STORY_PERSON : mentioned
  STORY ||--o{ STORY_PERSON : has
  MEDIA ||--o{ MEDIA_LINK : referenced_by
  PERSON ||--o{ KINSHIP_OVERRIDE : from_person
  PERSON ||--o{ KINSHIP_OVERRIDE : to_person
```

| 表 / 实体 | 建议字段（非最终 SQL） | 约束 |
| --- | --- | --- |
| `instance_settings` | id, family_name_zh/en, description, timezone, logo_media_id, default_focus_id, schema_version, active_revision, quota_config | 单例，非秘密设置；生产模式由部署配置决定 |
| `people` | id, name_zh, name_en, surname, pinyin, gender, birth_date_struct, birth_place, life_status, death_date_struct, country, city, ancestral_place, bio_zh/en, avatar_media_id, revision, created_at, updated_at, deleted_at | UUID/ULID 或等价稳定 ID；字段可空；生肖/年龄派生，不存为永久真值 |
| `person_names` | id, person_id, kind, value, locale, revision | 昵称多值、可见性和搜索过滤 |
| `parent_edges` | id, parent_id, child_id, kind, status, date_start/end, certainty, visibility, revision, deleted_at | 有向，禁止自指/祖先循环；索引 parent_id、child_id；同一有效边不重复 |
| `partner_edges` | id, person_a_id, person_b_id, kind/status, start/end_date, visibility, revision, deleted_at | 无向语义、规范排序；多段历史合法，禁止重复有效记录 |
| `sibling_assertions` | id, a_id, b_id, full_half_unknown, relative_order, certainty, visibility, revision | 无向，明确人工断言和推导区别；一致性校验 |
| `field_visibility` | resource_type, resource_id, field_key, visibility | Admin-only 或 Family-visible；新字段安全默认；不得仅靠 CSS 隐藏 |
| `events` / `event_people` | id, event_type, title_zh/en, date_struct, place, description, visibility, revision / event_id, person_id | 多对多；日期精度、事件过滤 |
| `stories` / `story_people` | id, title_zh/en, markdown_zh/en, date_struct, visibility, revision / story_id, person_id | 多对多、软删除；正文 sanitize 后显示 |
| `media` | id, r2_key, mime, bytes, sha256, filename_safe, width, height, status, visibility, revision, created_at, deleted_at | 仅 ready 可读；key 不包含真实姓名；容量预留/核对 |
| `media_links` | id, media_id, resource_type, resource_id, purpose, caption_zh/en, date_struct, sort_order, visibility | 逻辑多态关联需服务端引用完整性校验；对象、关联权限交集 |
| `kinship_overrides` | id, from_person_id, to_person_id, relation_key, zh, pinyin, en, visibility, revision | 定向与家庭级别称互斥或明确类型；不改图边 |
| `sessions` | token_hash, role, created_at, expires_at, revoked_at, auth_version | 不含明文 token；不参与备份 |
| `audit_log` | id, actor_role, resource_type/id, action, before_json, after_json, batch_id, timestamp, origin | Admin-only；保留与清理策略 |
| `import_jobs` | id, kind, status, base_revision, staging_revision, progress, checksum, expires_at, error_summary | Admin-only；幂等分块、阶段状态及清理 |
| `quota_usage` | scope, bytes_reserved, bytes_committed, operation_counters, updated_at | 预算是应用级估算；以 Cloudflare 账户真实用量为准 |

主键、外键及索引必须按实际查询路径设计；事件关联、媒体关联、称谓覆盖和日志资源查询建索引，日期字符串保留精度结构。D1 有单语句、绑定参数、查询次数和行大小等平台限制，批量操作不得假设无限事务容量。所有业务写入更新资源 revision 与图 revision（关系/可见性/称谓变化时），并使用乐观锁和原子批次。必要时采用独立数据集 generation 以实现恢复切换，最终 SQL/ERD 在 Phase 1 架构记录中锁定。

### 17.3 API 接口（建议 `/api/v1`）

| Method / 路径 | 权限 | 用途 |
| --- | --- | --- |
| `POST /auth/login` | Public | Passcode、rememberMe；建立服务端会话 |
| `GET /auth/session` | Public（无敏感数据） | 当前认证状态及角色；未认证返回 401 或明确匿名状态 |
| `POST /auth/logout` | Authenticated | 退出及吊销会话 |
| `POST /auth/reconfirm` | Admin | 高风险操作短期重新验证 |
| `GET /settings` | Authenticated | 按角色过滤的家庭设置 |
| `PATCH /settings` | Admin | 实例非秘密配置 |
| `GET /people`, `GET /people/:id` | Authenticated | 分页搜索、详情及隐私过滤 |
| `POST /people`, `PATCH /people/:id`, `DELETE /people/:id` | Admin | CRUD 与乐观锁 |
| `GET /tree?focusId=...` | Authenticated | 受授权、带 revision 的图谱分片 |
| `GET /graph` | Authenticated | 分页、带 revision 的关系图快照；称谓计算所需可见信息 |
| `POST /relationships`, `PATCH /relationships/:id`, `DELETE /relationships/:id` | Admin | 类型化关系维护及校验 |
| `GET /kinship-overrides` | Authenticated | 角色过滤后的称谓覆盖 |
| `POST/PATCH/DELETE /kinship-overrides[/id]` | Admin | 自定义称谓维护 |
| `GET /media/:id` | Authenticated | 授权后的媒体流/附件下载 |
| `POST /media`, `PATCH /media/:id`, `DELETE /media/:id` | Admin | 上传、元数据及删除/状态管理 |
| `GET /events`, `GET /stories`, `GET /stories/:id` | Authenticated | 授权浏览与筛选 |
| `POST/PATCH/DELETE /events[/id]`, `/stories[/id]` | Admin | 编辑及软删除 |
| `GET /admin/audit`, `GET /admin/trash` | Admin | 日志及回收站 |
| `POST /admin/trash/:id/restore`, `POST /admin/trash/:id/purge` | Admin | 恢复、永久删除 |
| `POST /admin/imports`, `PUT /admin/imports/:id/chunks/:chunkId` | Admin | 创建任务、幂等暂存 |
| `GET /admin/imports/:id`, `POST /admin/imports/:id/commit`, `DELETE /admin/imports/:id` | Admin | 状态、提交、取消 |
| `GET /admin/exports/manifest`, `GET /admin/exports/data` | Admin | 版本清单、分页/流式导出；媒体经授权路由 |
| `GET /admin/usage` | Admin | 应用估计容量和预算状态 |
| `GET /health` | Public 或部署保护 | 仅非敏感 liveness，不暴露绑定/配置/家庭数据 |

API 不强制服务端执行称谓计算，客户端共享规则可读取授权图快照后完成任意两人计算；如需服务端计算则使用同一共享 engine。接口采用统一 JSON 响应（媒体流除外），错误包含稳定 `code`、本地化 message key、可公开校验详情、requestId，不包含 SQL、Secrets 或私人原始值；HTTP 400/401/403/404/409/413/422/429/503 按实际语义使用。私有响应 `no-store`，使用分页 cursor 和 ETag/revision（不得公共缓存）；请求 JSON schema、body size、内容类型均验证；所有 SQL 参数化；重试写入采用 idempotency key 或明确幂等语义。API 文档可用 OpenAPI 或 Markdown，在实施阶段完善，接口名是建议而非锁死内部实现。

## 18. 非功能性需求与性能预算

| ID | 需求 | GA 目标（拟定，除用户确认的覆盖率及规模外均需实测验证） |
| --- | --- | --- |
| NFR-PERF-001 | 规模 | 无固定人数/代数上限；使用 1,000 人、约 1,500–2,500 条边（包括复杂家庭、断开分支、多路径、至少 20 代测试数据）的虚构家谱验收 |
| NFR-PERF-002 | 首次加载 | 生产同级环境、缓存冷启动、10 Mbps 下行/100 ms RTT 模拟下，从登录成功至可操作首屏：桌面 p95 ≤3 秒，中档移动设备 p95 ≤5 秒，不以下载全量媒体为前提 |
| NFR-PERF-003 | 交互 | 本地已有图数据时，人物搜索 p95 ≤300 ms，普通称谓查询 p95 ≤500 ms；预算内复杂查询 ≤2 秒或呈现可取消进度；图谱拖动/缩放目标 30 fps 以上，不持续阻塞主线程 |
| NFR-PERF-004 | API | 常规读写 p95 ≤800 ms（测试客户端至 Worker 往返；不含媒体传输/批量导入）；每次动态 Worker 处理须满足 Free CPU 上限；压测确认 5 个并发家庭浏览者及 2 名 Admin 的正常使用 |
| NFR-PERF-005 | 大批量 | 千人结构化备份可往返；含媒体包分段/流式处理，移动端资源不足可明确提示使用桌面；任务可恢复/重试，不因浏览器刷新损坏生产数据 |
| NFR-SEC-001 | 访问 | HTTPS、服务端认证/ACL、CSRF、限流、私密文件隔离、生产与 Demo 隔离，无真实数据进入静态 bundle/公开仓库/遥测 |
| NFR-SEC-002 | 输入与输出 | CSP（同源脚本/连接，按需限制 blob 等）、HSTS、Referrer-Policy、X-Content-Type-Options、frame-ancestors 防嵌入；XSS/SQLi/ZIP/CSV 注入、越权和资源滥用测试通过 |
| NFR-DATA-001 | 完整性 | 禁止不合法关系、孤儿引用和静默丢失；事务/批次审计、幂等、乐观并发控制、媒体补偿；恢复演练通过 |
| NFR-REL-001 | 可靠性 | 服务降级时保留现有资料；写入/导入失败显示明确状态，网络重连可重试；不显示虚假保存成功；免费计划无自定义可用性 SLA 承诺 |
| NFR-PRIV-001 | 私密浏览 | 不将人物、媒体或 session token 写入 LocalStorage/IndexedDB/Service Worker 缓存；允许保存不透明 focus ID、语言、主题、图谱偏好等最小设备状态，登出清除私人内存及临时文件引用 |
| NFR-A11Y-001 | 可访问性 | 以 WCAG 2.2 AA 为目标；自动检查及人工键盘、屏幕阅读器、触屏、对比度、200% 缩放和 reduced motion 测试 |
| NFR-I18N-001 | 国际化 | 所有正式界面字符串双语齐全，格式化遵循 locale；支持中文 CJK、拼音、多字节文件名及无损 Unicode 往返 |
| NFR-COMP-001 | 兼容性 | Chromium、Firefox、WebKit E2E；真实 Chrome/Firefox/Safari 及 Edge 桌面、iOS/iPadOS Safari、Android Chrome 手工 smoke test；不支持 IE |
| NFR-MAINT-001 | 维护 | TypeScript strict、Lint/Format、共享 schema、固定依赖版本、版本化迁移与数据格式；公开文档及可重复本地测试 |
| NFR-COST-001 | 费用 | Workers Free + D1 Free + R2 Standard 免费额度优先，预警、容量控制、有限请求预算，不自动升级付费或订阅额外产品 |

性能测量记录设备、浏览器版本、网络、数据集、运行环境、至少 30 次样本的 p95 计算口径（持续动画另测帧率）；本地模拟结果不得代替真实 Cloudflare Free 实测。图谱尽可能减少初始 bundle（建议首屏 JS gzip ≤500 KB，按需加载图谱/导入/导出依赖）；具体阈值在 Phase 1 用实测审查。免费 Worker 10 ms CPU 预算不等于请求往返 10 ms；大型布局、拼音、ZIP、GEDCOM 解析优先在浏览器 Web Worker 分批执行。服务端仍负责授权和数据完整性校验。

## 19. Cloudflare 资源规划、成本与部署

### 19.1 免费额度核实（2026-12-14 文档快照）

| 服务 | 免费计划关键额度 | 设计影响 |
| --- | --- | --- |
| Workers Static Assets | 纯静态资源请求免费且不限次数（仍有资产大小/数量等限制） | SPA 及随包字体/插画；动态 API 独立计量 |
| Workers | 100,000 动态请求/日，10 ms CPU/次调用 | 轻量 API；避免大量逐节点请求；按需查询、客户端计算 |
| D1 | 每日 500 万行读、10 万行写；账户总存储 5 GB；最多 10 个 DB；免费单 DB 500 MB | 不是一个数据库可用 5 GB；索引、审计清理、分页、容量预警；不存图片 BLOB |
| D1 Time Travel | 免费计划 7 天恢复窗口 | 平台应急能力，不是应用的定期自动备份功能 |
| R2 Standard | 10 GB-month/月；Class A 100 万次/月；Class B 1,000 万次/月；Internet egress 免费 | 私有图片、扫描件、PDF；超额可能计费；不同实例共享账户免费用量 |

来源：[R5]–[R10]。R2 需开通订阅（checkout），即使计划只使用免费额度；可能要求有效账单资料。免费额度不是预付硬性账单上限，尤其 R2 用量超出后可能产生费用。Cloudflare 已公布 2027 年 R2 Standard 超额存储价格调整：新开/重新开通订阅自 2027-01-01 起、现有订阅自 2027-03-15 起适用新存储费率（以当期官方文档为准）。本产品不依赖固定的超额单价，不自动开启付费 Workers。域名购买/续费、账户内其他项目及税费不在应用零新增成本承诺内。

### 19.2 成本保护与示例

- 拟定单实例 R2 应用配额默认 5 GB，达到 70% 提醒、90% 强提醒，达到配额拒绝新增媒体而允许浏览及删除；可在部署者设定的范围内调低/调整。已删除但尚保留的文件、缩略图、临时导入均计入预算；并发上传先原子预留空间，失败释放并支持核对。5 GB 是应用软硬结合的写入预算，不是账户账单上限。
- D1 估算容量默认 350 MB 提醒，450 MB 禁止非必要新增操作（仍允许导出、删除和必要清理），低于平台 500 MB 上限预留空间；容量估算及防护能力须技术验证，不能依赖不支持的 SQLite pragma。审计按批次记录、限制保留期；大型恢复暂存可能需双倍空间，预检查不足时要求在新实例恢复。
- 每个账户可能有其他 Worker、D1、R2 用量；部署者应在 Cloudflare Dashboard 检查全账户真实用量、设置可用的预算告警（非硬性封顶），应用内数字标记为估算。超额或限流时显示可操作的错误与稍后重试提示；D1/Workers 免费配额耗尽时可能不可用，不能保证继续浏览。
- 估算例：1,000 人 × 1 张 100 KB 头像 ≈100 MB；每人平均 3 张 500 KB 照片 ≈1.5 GB；100 份平均 5 MB 的 PDF ≈500 MB；共约 2.1 GB（未计缩略图/回收站/暂存）；若每日 20 个会话、每次 30 个动态请求，则约 600 次/日。均仅用于容量规划，实际行扫描、R2 请求、媒体数量及其他应用需独立核算。

### 19.3 配置及部署流程

1. 将 public repo fork 或 clone 到部署者自己的 GitHub 仓库；无需修改业务源码，锁定已发布 tag 或主分支。
2. 在 Cloudflare 创建独立 D1、R2 Standard 私有 bucket；确认 R2 订阅与预算；为开发/测试/生产使用不同 binding 和对象。
3. 按 `wrangler.example.jsonc` 或等价模板配置 Worker name、compatibility date、assets、DB/MEDIA bindings、资源 ID、环境变量和 custom domain；资源 ID 由部署者自行填写，作者生产 ID 不提交公开仓库。
4. 通过 Dashboard 或官方 CLI 设置 `VIEWER_PASSCODE_VERIFIER`、`ADMIN_PASSCODE_VERIFIER`、`SESSION_SECRET`（如采用签名）、`AUTH_VERSION` 等，具体命名以实现为准。生成随机凭证的本地工具不打印至构建日志；Secrets 不使用 `VITE_*`，不写入 `.env.example` 实际值。
5. 在本地执行 `pnpm install --frozen-lockfile`、数据库迁移和完整验证脚本；首次部署在目标 D1 执行版本化 migrations（明确 `--local`/`--remote` 环境，真实库需人工确认）。
6. 使用 Cloudflare Workers Builds 连接 GitHub repo，配置生产分支、构建/部署命令；也提供官方 CLI 手动部署说明。不建立 GitHub Actions 或 `.github/workflows` 文件。Cloudflare Builds 可以执行 Lint/Typecheck/Build 作为可选部署门槛，完整 E2E 在本地/独立测试实例运行。
7. 添加自定义域名 `familyroots.example.invalid`（其他自主部署者使用自己的域名），确认 HTTPS、DNS、同源 API 路由；关闭或同等保护额外的 `workers.dev` 和 preview 入口。未配置 Secrets 时 fail closed。
8. Admin 登录初始化实例；以 Viewer 验证访问范围；使用独立 Demo Worker 的独立配置及虚构数据；发布前运行安全、备份恢复与真实设备验收。
9. 升级：下载手动完整备份 → 在测试库试跑兼容迁移 → 验证 → 对生产执行明确 migrations → 部署新版 → smoke test。前后端兼容及 DB 迁移不可逆风险需记录；仅回滚 Worker bundle 不会回滚 D1 schema，需提供恢复路径。

## 20. 工程化、开源与项目结构

拟定为一个 pnpm workspace，便于共享 schema 和纯函数；不要求多仓库。

```text
familyroots/
├── apps/
│   ├── web/                 # React SPA
│   └── worker/              # Hono API、D1/R2、认证
├── packages/
│   ├── domain/              # Types、schema、日期、关系语义
│   ├── kinship/             # 双语称谓、图遍历、规则和 golden fixtures
│   ├── exchange/            # JSON/CSV/GEDCOM schema、导入导出
│   └── i18n/                # zh-CN、en-GB 资源
├── migrations/              # 版本化 D1 SQL
├── fixtures/                # 完全虚构的 Demo / 1,000 人性能 fixtures
├── tests/
│   ├── integration/
│   ├── e2e/
│   └── security/
├── scripts/                 # 初始化、凭证生成、检查、测试辅助
├── docs/
│   ├── PRD.md
│   ├── architecture.md
│   ├── adr/
│   ├── api.md
│   ├── deployment.md
│   ├── backup-restore.md
│   └── testing.md
├── wrangler.example.jsonc
├── .dev.vars.example
├── .gitignore
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── README.md
├── README.zh-CN.md
├── SECURITY.md
├── CONTRIBUTING.md
├── CHANGELOG.md
└── LICENSE                  # MIT
```

建议命令契约（实现后写入 package.json）：`pnpm dev`、`pnpm build`、`pnpm lint`、`pnpm format:check`、`pnpm typecheck`、`pnpm test:unit`、`pnpm test:component`、`pnpm test:integration`、`pnpm test:e2e`、`pnpm test:coverage`、`pnpm verify`（聚合质量门槛）、`pnpm db:migrate:local`、`pnpm deploy`（生产操作须显式选择环境）。不声称当前已有上述命令或代码实现。

开源治理：MIT Licence，第三方依赖保留原许可及 notices；审查所有规则数据、拼音词典、插画和字体的再分发许可；提交 pnpm lockfile，定期手动审查依赖漏洞；README 中英文提供 Demo、快速开始、架构、部署、配置、升级与备份；SECURITY.md 提供负责任漏洞报告方式。公开 Issue/PR 中禁止提交真实家谱、密码、照片、导入文件或 Cloudflare 日志。Gitignore 覆盖 `.dev.vars`、`.env*`（保留 example）、本地 DB、`.wrangler`、导入导出 ZIP、真实媒体、测试 traces/screenshots 等；提交前执行 secret scan。若误提交真实数据，应立即轮换凭证、清理 Git 历史并评估公开副本仍存在的风险。测试数据均虚构，真实站点测试只使用专门创建的虚构记录或部署者自行控制的测试实例。

## 21. 测试策略、兼容性矩阵与 GA 验收

### 21.1 测试层级

| 类型 | 工具/方法 | 覆盖范围及门槛 |
| --- | --- | --- |
| Unit | Vitest | 全局行覆盖率 ≥85%；覆盖日期、schema、权限投影、业务规则、导入校验及错误路径 |
| Kinship Unit | Vitest + golden fixtures + 属性测试（候选） | 核心称谓逻辑行与分支覆盖率均 ≥95%；黄金用例全部通过；随机图验证无循环死锁、路径有效性、反向与代数语义 |
| Component | React Testing Library | 登录、A/B 选择、搜索、隐私渲染、主题、国际化、表单、状态、键盘焦点 |
| Integration | Vitest + Cloudflare 官方 Workers 测试集成/测试服务 | 每个核心 API 正常、无权限、无效参数、冲突、数据一致性；D1 migrations、R2 流/权限、回收站、导入恢复；本地 workerd 与独立 Cloudflare 测试实例各有覆盖 |
| E2E | Playwright | 所有核心用户旅程；Chromium、Firefox、WebKit；真实浏览器和触屏交互；使用独立虚构 DB/R2 |
| Accessibility | axe-core + 手工 | WCAG 2.2 AA 目标；自动化不能替代读屏和键盘人工验收 |
| Security | 自动化负例、手工威胁建模、依赖检查 | 认证暴力破解、IDOR、XSS、CSRF、SQLi、CSV/ZIP、Demo 跨环境、导出和媒体访问；无未解决高危/严重缺陷 |
| Performance | Playwright/浏览器性能记录、Worker Dashboard、测试 fixtures | 第 18 章指标；1,000 人数据、复杂图、导入导出、真实 Free CPU 测试 |
| UAT | 产品负责人及家庭试用者 | 真实 Safari/移动设备、儿童探索、亲属称谓文化准确性、部署指南和数据恢复；不得公开试用者数据 |

覆盖率统计纳入自有业务代码，排除生成文件、类型声明和纯测试 fixtures（记录排除理由），不能通过忽略低覆盖业务模块达标。浏览器测试必须有真实输入、断言和持久化检查，不能仅截图。Cloudflare 的官方 Vitest 集成版本可能演进，锁定与项目依赖兼容的版本并明确测试数据隔离策略，不假设每个测试自动回滚所有本地数据。[R11]

### 21.2 E2E 用例清单（最低）

| Case ID | 关键需求 | 流程/预期 |
| --- | --- | --- |
| E2E-01 | AUTH-001–004 | 正确/错误 Passcode、Viewer/Admin、Remember me、过期、退出、直接访问链接、Secrets 轮换 |
| E2E-02 | AUTH-005–006, PRIV | 限流、无认证请求、Viewer 直调写 API、猜媒体 ID、CSRF、私密搜索/年龄/生日/称谓无泄漏 |
| E2E-03 | SET, DEMO | 全新实例初始化；独立 Demo 无真实数据和生产 API；本地虚构编辑重置 |
| E2E-04 | PER, REL | 新增三代家庭、添加现有人物、编辑、删除/恢复、未知人物、同名人物、阻止祖先循环 |
| E2E-05 | REL | 收养、继亲、半血缘、离婚/再婚、同性伴侣、多路径以及并发编辑冲突 |
| E2E-06 | TREE, SRCH | 垂直图、人物中心、移动列表、切换中心及设备记忆、搜索定位、触控/键盘缩放、折叠 |
| E2E-07 | KIN | 从图谱 A/B 选择与独立搜索；双向称谓、标准/自定义、拼音、路径、未知及无路径、交换 |
| E2E-08 | KIN-007 | 语音 API mock 验证语言选择、播放/停止及不可用降级；真实设备手工听辨 |
| E2E-09 | TREE-007 | PNG/SVG 导出，图片正确、无私密字段、打印布局，真实浏览器保存 PDF 手工验收 |
| E2E-10 | MED | 上传头像/照片/PDF、压缩、失败重试、超额、私密文件、删除及恢复 |
| E2E-11 | EVT, STORY | 事件及时间轴、Upcoming Events、隐私、Markdown 渲染/恶意输入、人物及媒体关联 |
| E2E-12 | DATA-001–002 | GEDCOM 5.5.1/7.0 导入/导出，核心关系及损失报告，错误引用不写入 |
| E2E-13 | DATA-003–008 | JSON/多表 CSV + 媒体完整往返；导入预览、重复冲突、失败/取消、版本校验、备份恢复与旧 session 撤销 |
| E2E-14 | AUD | 业务变更前后日志、恢复、回收站、永久删除二次认证、媒体关联不误删 |
| E2E-15 | UX, COMP | 双语切换、Light/Dark/System、不同设备、刷新及焦点、错误/空/加载状态 |
| E2E-16 | NFR-PERF | 千人家谱、不同分支、交互、普通/复杂称谓、导出及批量操作；记录性能基线 |
| E2E-17 | NFR-COST | R2 预算阈值、D1 资源异常、限流与错误恢复（模拟和小规模真实 Free 验证，不故意产生费用） |
| E2E-18 | Deploy | 按公开 README 从新环境部署、迁移、设置 Passcode、验证 Demo 隔离和回滚流程 |

### 21.3 浏览器与设备矩阵

| 平台 | 自动化 | 手工 GA 验收 |
| --- | --- | --- |
| Desktop Chrome / Edge | Playwright Chromium（必要时真实 Chrome/Edge channel） | 当前稳定版，上一主要版本尽可能验证 |
| Desktop Firefox | Playwright Firefox | 当前稳定版，上一主要版本尽可能验证 |
| macOS Safari | Playwright WebKit 作为引擎覆盖 | 实际 Safari 当前及上一主要版本（可获取设备/版本） |
| iPhone / iPad | Playwright WebKit mobile emulation | 真实 iOS/iPadOS Safari，横竖屏、触控、文件、语音、打印 |
| Android | Playwright Chromium mobile emulation | 真实 Android Chrome，触控、图片上传、语音、下载 |

Playwright WebKit 不等于真实 Safari；设备模拟不等于真实硬件。当前/上一主要版本以 GA 测试时实际发布版本记录，不在 PRD 中固定未来版本号。每个核心用例至少在三种引擎运行；响应式关键路径至少桌面/平板/手机分别覆盖；真实设备 smoke test 是 GA 发布条件。未能获得指定旧版本设备时应记录实际矩阵与风险，不能冒称测试过。

## 22. 分阶段开发实施路线图（全部指向同一 v1.0 GA）

| Phase | 内容及依赖 | 阶段退出条件 |
| --- | --- | --- |
| 1 — Foundations & Architecture | 仓库、技术栈、Cloudflare bindings、数据模型、迁移、虚构 fixtures、UI design system、i18n、主题、认证与权限；技术验证图谱库、规则库、语音、Free CPU、CSV/ZIP | ADR 确认，核心架构和安全模型通过集成测试；确定性能/容量基线，不对外宣称正式可用 |
| 2 — Family Graph & Kinship | 人物、复杂关系、搜索、垂直/人物中心/移动列表、中心选择、双向称谓、路径、拼音、家庭自定义、隐私投影 | 所有 P0 家谱功能通过单元及 E2E；golden fixtures 核心覆盖达标；不同角色无泄漏 |
| 3 — Family Memories & Presentation | 头像/照片/PDF、故事、Markdown、时间轴、近期事件、Web Speech、PNG/SVG/打印、审计及回收站完整闭环（审计基础从 Phase 1/2 即启用） | 所有内容模块、安全媒体、真实设备交互、导出和恢复用例通过 |
| 4 — Portability & Deployment | GEDCOM 双版本、完整 JSON/CSV、媒体包、批量导入、手动备份恢复、Demo 独立部署、开源文档及成本保护 | 新实例无损恢复及 GEDCOM 核心交换验证；公开部署指南可复现；Demo 隔离审查 |
| 5 — Quality & GA Release | 全量回归、浏览器矩阵、性能、安全、可访问性、文化称谓审查、UAT、发布说明、迁移及恢复演练 | 所有 P0/P1 需求通过最终 GA gate，负责人批准；发布 `v1.0.0` tag 与 release |

每个 Phase 都需要代码审查、测试、文档更新和验收记录，不把测试全部推迟至 Phase 5。可在内部使用 feature flags 或预发布分支，但最终 GA 默认提供已承诺功能；不发布名为 MVP/POC 的产品交付。开发时间与人力尚未确认，因此不虚构工期、Sprint 数或完成日期；实施任务可根据 ADR 和容量验证再估算。

## 23. 风险与缓解措施

| 风险 | 影响 | 缓解/验收责任 |
| --- | --- | --- |
| 中文亲属称谓复杂、地方差异及反向语义 | 高 | 标准/别称/日常分离，规则版本化，文化审查与 golden fixtures；缺资料不猜测 |
| 家族不是严格树 | 高 | 类型图、亲子循环校验、多个有效路径及合法重复布局；Phase 1 验证复杂图 |
| 两个共享凭证传播 | 高 | 高熵 Passcode、双角色、轮换撤销、限流、私密字段、无个人身份假设 |
| 隐私由推导数据泄漏 | 高 | 统一服务端投影，测试年龄、生肖、称谓、搜索、事件、导出、媒体 metadata |
| Demo 或 preview 绑定误指生产 | 高 | 独立 Worker 和配置、无真实 binding/Secrets、部署前负例验证 |
| Workers Free CPU / D1 单库 500 MB | 高 | 客户端算法、分页、短批次、索引、限量和清理；真实 Free 实测；不隐式升级付费 |
| R2 费用或账户其他用量 | 中高 | Standard、压缩、配额、预留、监控及告警；明确非绝对零费用 |
| 大备份/导入跨 D1-R2 不原子 | 高 | staging revision、幂等任务、补偿、校验、版本切换及灾难恢复演练 |
| GEDCOM 无法表示所有现代家庭/自定义字段 | 中高 | 明确核心兼容范围、损失报告、完整 JSON/CSV 原生备份 |
| Safari 文件、导出、语音差异 | 中高 | Phase 1 spike、功能检测、下载/打印 fallback、真实设备验收 |
| 第三方语音可能调用远程服务 | 中 | 默认本地 voice only，朗读仅称谓词，缺失时文字/拼音降级 |
| 媒体及 Markdown 注入、ZIP bomb | 高 | 文件白名单、签名/大小校验、sanitize、流式解析、路径及膨胀限制 |
| 公共仓库泄漏真实资料 | 高 | 虚构 fixtures、gitignore、secret scan、公开贡献指引及事件处理 |
| 误删除及恢复冲突 | 高 | 审计、软删除、二次认证、手动备份和恢复前校验 |

## 24. GA 发布门槛与交付物

GA 发布必须同时满足：

1. 第 5 章列出的所有 P0 与 P1 功能完整交付，每项 FR/NFR 具可追溯验收记录；不存在用后续版本代替已确认 GA 功能的情况。
2. Lint、Format Check、Typecheck、Build、Unit、Component、Integration、E2E 全部通过；全局行覆盖率 ≥85%，称谓引擎行/分支覆盖率 ≥95%；无隐藏未执行的核心用例。
3. 1,000 人真实 Free 同级环境性能验收通过；三种浏览器引擎、响应式矩阵、真实 Safari/移动设备验收完成，记录实际测试版本及结果。
4. 认证、权限、Demo 隔离、文件保护、隐私投影、外部输入及依赖安全检查通过，无未解决严重/高危安全或数据完整性缺陷；其他缺陷需记录严重度、影响和负责人接受情况，不得影响承诺功能。
5. 中英 UI 完整；称谓文化审查、拼音和朗读降级通过；以 WCAG 2.2 AA 为目标完成自动与人工评估，记录偏差并处理影响核心流程的障碍。
6. 完整 JSON/CSV + 媒体备份在新实例恢复验证通过；GEDCOM 核心双版本往返及损失报告正确；回收站、日志和高风险操作二次验证通过。
7. 从公开仓库在独立 Cloudflare 账户/实例按部署指南可复现，真实 Secrets 和个人数据不在 GitHub；Demo 使用独立资源；不包含 GitHub Actions/Workflows。
8. 产品负责人 UAT 签字/书面确认；发布 Git tag `v1.0.0`，提供 Release Notes、CHANGELOG、迁移/恢复说明及已知限制。

交付物：完整源码及 pnpm lockfile；MIT LICENSE 和第三方许可清单；双语 README；PRD、架构/ADR、数据模型、API 文档、部署与维护指南、备份/恢复指南、安全与贡献指南；版本化 SQL migrations、示例配置及虚构 Demo/测试 fixtures；单元/集成/E2E 测试源码、覆盖率与验收报告、性能/浏览器/安全测试结果；独立 Demo 部署配置与 GA release。实际私人站点配置、Cloudflare 资源创建、真实家谱录入和域名生效由部署者操作，不是本文已完成事项。

## 25. 需求确认追踪矩阵（Q01–Q36）

| 原问题 | 已确认决策 | 对应章节/需求 |
| --- | --- | --- |
| Q01 | FamilyRoots | 文档信息、§2 |
| Q02 | 通用开源产品，配置即可部署 | FR-SET-001–003，§19–20 |
| Q03 | 单实例单家谱 | FR-SET-001 |
| Q04 | 独立 Demo，不能查看/修改真实数据 | FR-DEMO-001–003 |
| Q05 | Viewer + Admin 两个 Passcode | FR-AUTH-001，权限矩阵 |
| Q06 | 仅 Cloudflare Secrets 配置凭证 | FR-AUTH-002，§19 |
| Q07 | Remember me | FR-AUTH-003；24 小时/30 天默认建议沿用 |
| Q08 | Private Fields；不收集非必要敏感字段 | FR-PRIV-001–003 |
| Q09 | 操作日志、前后记录、回收站，无真实操作人识别要求 | FR-AUD-001–004 |
| Q10 | 17 项指定人物字段 | §8.1；FR-PER-001–006 |
| Q11 | 支持不完整与不确定资料 | FR-PER-006，§8.1、§10 |
| Q12 | 从第一版支持复杂家庭关系数据模型 | FR-REL-001–005，§17.2 |
| Q13 | 无人为人数/代数上限，1,000 人性能验收 | NFR-PERF-001，§18 |
| Q14 | 基础事件管理及时间轴 | FR-EVT-001–002 |
| Q15 | 垂直家谱、人物中心、移动列表 | FR-TREE-001–003 |
| Q16 | 可切换中心人物并设备记忆 | FR-TREE-005 |
| Q17 | 姓名、照片、出生年份、年龄及相对称谓 | FR-TREE-006（隐私允许时） |
| Q18 | PNG、SVG、打印；浏览器打印 PDF | FR-TREE-007 |
| Q19 | 儿童教育风 | FR-UX-001 |
| Q20 | UI 单语切换，称谓内容双语并列 | FR-UX-003–004 |
| Q21 | 拼音 | FR-KIN-002，FR-PER-006 |
| Q22 | Web Speech API | FR-KIN-007 |
| Q23 | 标准、常见别称、家庭自定义 | FR-KIN-005–006 |
| Q24 | 标准关系、日常称呼、双向、路径、不确定性 | FR-KIN-001–005、008 |
| Q25 | 不需要小游戏/儿童学习模式 | §5 非目标；称谓探索仍保留 |
| Q26 | 头像、照片、PDF、老家谱扫描件 | FR-MED-001–005 |
| Q27 | 文字、图片及 Markdown 家庭故事 | FR-STORY-001–003 |
| Q28 | 应用内 Upcoming Events | FR-EVT-003–004 |
| Q29 | GEDCOM 5.5.1 和 7.0 核心人物与关系 | FR-DATA-001–002 |
| Q30 | JSON 和 CSV 完整备份、批量导入导出 | FR-DATA-003–008；媒体包及多表 CSV 设计 |
| Q31 | 手动备份恢复 | FR-DATA-003–008；不做自动备份 |
| Q32 | Workers + Static Assets + D1 + R2 | §17、§19 |
| Q33 | TS Strict、React、Vite、Tailwind、Hono、pnpm | §17、§20 |
| Q34 | MIT Licence | §20、§24 |
| Q35 | 同意测试覆盖率/验收指标 | §21、§24 |
| Q36 | 无 AI Runtime，仅 AI 辅助开发 | §5、FR-KIN-008、§17 |
| 补充 | 目标 v1.0 GA，Phase 仅为实施阶段 | §0、§22、§24 |

## 26. 设计假设、待验证事项与决策边界

以下不构成对已确认功能的删减，而是作者基于安全、可维护性和实现可行性提出的拟定细节，尚未经过真实代码、设备或 Cloudflare 实测：

| 决策 / 待验证项 | 当前 PRD 假设 | 处理方式 |
| --- | --- | --- |
| 品牌、域名 | 暂定宣传语、已确认私人站点目标域名 `familyroots.example.invalid`、建议 repo `familyroots`；未检查商标、名称冲突或 DNS | 品牌及实际 DNS 配置在部署时验证，不在代码硬编码作者域名 |
| Demo | 独立公开部署 + 仅浏览器内存中的虚构数据临时编辑 | Phase 1/4 评审；任何方案都不允许真实数据接入 |
| 私密字段 | 敏感日期/地点/照片/简介默认 Admin-only；关系可见性支持保护收养等敏感关系 | 初次设置中明确说明，产品负责人评审默认字段策略 |
| 会话及安全 | 24 小时/30 天、D1 session、凭证生成器、轮换及限流策略 | 安全 review 与 Free CPU 实测；不降低安全标准 |
| 保留和容量 | 30 天回收站、90 天日志、R2 默认 5 GB、D1 安全阈值、媒体大小与压缩参数 | 技术验证及设置评审；应用预算不是云账单上限 |
| 完整备份 | JSON/CSV + ZIP 媒体容器，多表 CSV；审计及回收站纳入可恢复范围，不含 Secrets/session | Phase 4 定义 schema、原子切换、可逆 CSV 安全格式及真实往返 |
| 关系语义 | 类型图、相对长幼、未知共同父母、关系级隐私、多路径及历史关系策略 | Golden dataset 与家庭文化审查；必要时调整规则而非猜测称谓 |
| 视觉与组件 | 儿童教育风、System theme、局部插画；图谱/UI 库、字体、品牌待选型 | Phase 1 ADR、原型交互评估、触控和许可审查 |
| 语音及文件 | 默认只用本地语音；不支持时文字降级；PDF 安全附件，HEIC 提示转换 | 真机验证；不使用付费第三方服务填补缺口 |
| 性能/可用性 | 第 18 章拟定量化指标、试用人数、事件窗口、闰日规则 | Phase 1 验证后由负责人确认；不得降低已确认的 1,000 人规模、覆盖率和核心 E2E 要求 |
| 法律及地域 | 不承诺特定合规认证或 EU 数据驻留；部署者负责家庭授权、账单及平台配置 | 按使用地和实际 Cloudflare 合同/资源配置评估 |
| 排期 | 未约定开发人力或发布日期 | 后续实施规划估算；不影响完整 GA 范围 |

本 PRD 是产品与实施基线，不是已完成的技术设计、部署证明、安全审计或测试报告。最终选择的库及版本、实际 SQL、API schema、构建配置、视觉资产、域名及资源绑定必须在实施阶段明确记录；所有阻断性技术问题须在 GA 前解决。

## 27. 术语表

| 术语 | 释义 |
| --- | --- |
| GA | General Availability，面向正式使用的完整产品发布 |
| Family Tree / Genealogy | 家谱 / 谱系记录与研究 |
| Kinship | 亲属关系；Address term 为实际称谓 |
| Viewer / Admin | 无个人账号的浏览/管理权限角色 |
| Private Fields | 仅 Admin 可查看的字段，含派生和相关数据保护 |
| D1 / R2 | Cloudflare SQLite 数据库服务 / 对象存储 |
| GEDCOM | 家谱数据交换规范，本文支持 5.5.1 与 7.0 的核心范围 |
| First cousin once removed | 第一代表亲或堂亲关系相差一代，不是严格等于 Aunt/Uncle |
| E2E / UAT | 端到端测试 / 用户验收测试 |
| ADR | Architecture Decision Record，架构决策记录 |
| i18n / l10n | 国际化 / 本地化 |
| Golden fixtures | 经确认的输入图与预期输出，供规则回归测试 |
| Revision | 资源或数据集版本，用于并发控制、缓存失效与一致性导出 |

## 28. 参考资料

以下为调研使用的主要官方文档及项目资料，查阅日期 2026-12-14。云服务额度、依赖版本及平台能力在正式部署前应重新核实。本文的业务细节和建议指标并非这些外部文档的原文要求。

- [R1] Family Echo — [About](https://www.familyecho.com/?lang=en&page=about)、[FAQs](https://www.familyecho.com/?lang=en&page=faqs)
- [R2] FamilySearch — [Relationship Viewer](https://articles.familysearch.org/hc/en-us/articles/41738940279067-How-do-I-view-my-relationship-to-a-person-in-Family-Tree)、[计算原理](https://articles.familysearch.org/hc/en-us/articles/41794656847131-How-does-the-relationship-viewer-determine-how-I-am-related-to-someone)
- [R3] Gramps Web — [Features](https://www.grampsweb.org/features/)、[Data Model](https://www.grampsweb.org/user-guide/data-model/)
- [R4] mumuy — [relationship.js](https://github.com/mumuy/relationship)；FamilySearch — [GEDCOM Specifications](https://gedcom.io/specs/)、[7.0 Specification](https://gedcom.io/specifications/FamilySearchGEDCOMv7.html)
- [R5] Cloudflare — [Workers Pricing](https://developers.cloudflare.com/workers/platform/pricing/)、[Workers Limits](https://developers.cloudflare.com/workers/platform/limits/)、[Static Assets Billing and Limitations](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)
- [R6] Cloudflare — [D1 Pricing](https://developers.cloudflare.com/d1/platform/pricing/)、[D1 Limits](https://developers.cloudflare.com/d1/platform/limits/)、[Time Travel and Backups](https://developers.cloudflare.com/d1/reference/time-travel/)
- [R7] Cloudflare — [R2 Pricing](https://developers.cloudflare.com/r2/pricing/)、[R2 Get Started](https://developers.cloudflare.com/r2/get-started/)
- [R8] Cloudflare — [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/)
- [R9] Cloudflare — [Web Crypto](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/)
- [R10] Cloudflare — [Rate Limiting API](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- [R11] Cloudflare — [Workers Testing](https://developers.cloudflare.com/workers/testing/)、[Vitest Integration](https://developers.cloudflare.com/workers/testing/vitest-integration/)、[Isolation and Concurrency](https://developers.cloudflare.com/workers/testing/vitest-integration/isolation-and-concurrency/)
- [R12] Playwright — [Browsers](https://playwright.dev/docs/browsers)
- [R13] MDN — [SpeechSynthesis](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis)、[Voice localService](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService)
- [R14] W3C — [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

---

**文档结束 — FamilyRoots PRD v1.0 / Target v1.0.0 GA**
