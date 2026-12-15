# 数据交换 / Data transfer

## 导出与还原

只接受 Schema 2 的 JSON/CSV 备份。人物表使用 given_names、surname 和 biography。姓名必须两项齐全或均为空，字段权限随人物备份。旧版 ZIP 将在预览时被拒绝，无法借助追加或合并导入。旧测试家谱按[升级指南](deployment.md)单独处理。


- 在管理中心进入“备份与迁移”，选择 JSON 或 CSV。逐一保存所有 ZIP。文件包含私密资料和历史，未加密，须由家庭安全保存。完整包内的 manifest.json 记录格式版本 2、同一批 ID、分卷总数、表计数及本卷文件的 SHA-256。校验和仅用于检测损坏。
- 每个业务表单独保存。CSV 使用 UTF-8 BOM、表头和 CRLF。空值为 N:，其余单元格为 V: 加 JSON 字面量，保留空串、数字、多行与公式前缀。不要用电子表格覆盖唯一副本。禁止压缩或重命名包内条目。当前阅读器仅接受本应用生成的存储式 ZIP，每卷最大 64 MiB。大表按整行拆为连续编号的文件，单行必须能放入一卷。大备份优先使用桌面浏览器。
- 首次登录的初始化页也有恢复入口。一次选择同一批全部 ZIP，预览数量并核对风险。替换会切换家谱。追加要求 ID 无冲突。合并时逐人选择同 ID 的本地或导入资料，别名与字段可见性随所选人物版本保留。其他同 ID 记录采用导入行，家庭设置保留本地值。媒体哈希冲突会阻止合并。请先备份双方。姓名相同不会自动认作同一人。
- 输入管理员口令批准切换。暂存按顺序上传记录与媒体，提交前检查版本、数量、引用与祖先循环。并发修改会阻止提交。成功后所有现有会话失效。重新登录核对数量、可见性、照片、历史及回收站。确认无误后再删除旧副本。失败时当前数据代仍保留，网络中断时先查看实际状态，再重新选择同一套文件和模式，在同一有效会话用“继续”核对已上传的分块。过期或已不匹配的暂存可通过管理员二次认证清理。
- GEDCOM 仅用于核心交换。支持 UTF-8 的 5.5.1 与 7.0 核心字段。GIVN、SURN 分别对应名和姓氏。无法可靠拆分的姓名作为私密别名保留，并提示核对未知人物。若原名超过昵称长度上限，预览将指出需要修正的行并停止导入。NICK 和 _AKA 可导入为别名。支持婚姻和离婚日期，以及 BET … AND 和 FROM … TO 的起止日期。无法可靠归一化的约略日期保留原文并警告。先初始化一个家庭再追加。请核对警告，尤其是非公历、亲属类型、同名、复杂收养、同性伴侣、变更历史与个人简介等未映射内容。导出可能包含敏感资料。完整还原请使用 ZIP。
- 回收站的 30 天是手工清理提示。勾选同一页上的项目可批量永久删除。核对完整 ID 并再次输入管理员口令后，系统逐条提交，发生冲突立即停止，之前已删除的项目无法撤销。永久删除前要处理依赖和非活跃副本。自由文本中的姓名、平台留存、下载文件与截图需要独立审查和清理。

## English

Only Schema 2 JSON and CSV archives are supported. Person rows use given_names, surname and biography. Both name parts must be present or both empty. Schema 1 archives are rejected during preview, including for append and merge. See [upgrading a test tree](deployment.md). GEDCOM maps GIVN and SURN separately. An ambiguous name becomes a private alias on an unnamed person with a review warning. If it exceeds the nickname limit, preview stops and identifies the line to correct. Biography is omitted from GEDCOM.


Open Administration → Backups & migration. Choose JSON or CSV and save every part of the unencrypted archive privately. The version 2 manifest records the backup ID, parts, counts and SHA-256 file digests. Digests detect corruption, they cannot authenticate the source. Large tables span consecutively numbered files. CSV stores null as N: and all other cells as V: followed by a JSON literal. The reader accepts stored ZIPs up to 64 MiB each. Each row must fit in one part.

Choose every part together, including when restoring through the initial setup screen. Review the counts and back up both sides before import. Replace switches the active tree. Append requires distinct IDs. For matching person IDs choose the local or incoming profile including aliases and visibility. Merge uses incoming rows for other matching IDs, keeps local family settings and rejects conflicting media hashes. Names never trigger automatic merges. Reconfirm with the administrator passcode. Changes to live data abort the switch. Successful restore invalidates all sessions. Verify records, privacy, history, trash and media after signing in again. During the same valid session, reselect the same archive and mode to resume an interrupted job. Remove inactive copies only after verification.

GEDCOM 5.5.1 and 7.0 are partial UTF-8 interchange formats. Start with an initialised family. Check warnings and sensitive data before sharing. Only the complete ZIP is designed for recovery. Select entries on one page of the recycle bin, review the IDs and reconfirm to delete them permanently. A conflict stops the batch. Earlier deletions remain in effect. The 30-day threshold requires manual cleanup. Review downloaded copies, free text, screenshots and provider retention separately.
