# 知识源接入

在“翻档案”选择本机员工和项目群，点“添加或管理来源”。无需创建配置文件即可进入办公室。不同人员和项目可以单独挂接同类来源。移除仅解除当前组合的关联，不删除原始资料、服务器或凭据。

## 日常使用

- MCP 直接选择员工当前引擎和工作区已启用的服务器。先读取工具清单，再指定检索、回读和可选的写入工具。仅单选可写来源时显示写回操作。收到回执后用同源检索和回读核实文本。未确认时请先核对目标系统，避免重复写入。
- 联邦索引通过系统文件选择器选取可信工程的 federated-vaults.json。核对工程目录后选择库、隐私上限和项目。无项目标签时可切到“仅指定资料编号”，只允许取用列明编号。系统通过独立进程加载原工程模块，勿选不可信目录。原工程的根注册表、索引校验和权限继续生效。
- 员工服务需由主机管理员预置同一标识的 YANG_EMPLOYEE_<标识>_URL、YANG_EMPLOYEE_<标识>_TOKEN。选择相应服务和用途后只读访问，令牌不传入界面。环境变量为主机级，须限定子进程访问。仅可接入已按实际人员和项目限制的服务。
- 选择允许在会话中分享的来源，展开“自动引用”点“使用勾选来源”。话题继承项目设置，单独关闭检索可覆盖继承。固定检索词可留空，收到任务时在本机联邦库中按题名匹配一条现行方法。外部工具只接收明确指定的固定词，不能将交办原文作为检索词。配置了明确编号及 methodVersions 版本摘要的本机来源可默认参与任务匹配，版本变化后不再自动使用。关闭检索不影响单独允许共享的书签。
- 聊天调用 getKnowledgeContext 时传人员、项目、可选任务和 intent。原话只在渲染进程分词，传 previousText 可去除上一条已引用的资料。query 仅用于明确允许交给来源的检索词，传空串强制只用书签。最多取四条，按任务自动匹配的方法最多 300 字符，书签和固定词摘录至多 900 字符，总等待 15 秒。项目群仅对单一收件人且无远端成员的项目取用。单聊须提供明确项目和 audience 为 person。
- 回读后可固定书签。默认只手动查看，勾选自动引用后该范围内的群聊与单聊均可使用。书签保存指向和版本摘要。回读时核对原文，内容有变则重新检索并确认，原库不保留旧版本时无法恢复旧原文。
- 员工个人记忆使用原生 MEMORY.md、主题文件和修改历史，可编辑、遗忘和撤销。与原生员工会话共用，不把个人记忆作为群聊检索源。项目私有信息应保留在有权限的项目来源内。

## 向原工程提交

联邦索引默认只读。仅当选择内部范围、明确列出所有允许的资料编号且另行开启原工程提交时，可选择原工程内已审定的单库普通知识增量。增量需有 transaction_id、目标绑定、进展、决策和事实，所有笔记须为 internal，编号均在清单中。提交前核对原生确认窗口中的文件路径、目标、编号与摘要。保留原格式和事务编号，由原工程 scripts/hub-writer.mjs 校验、写入并安排索引更新。系统核对回执和发布内容哈希，并按编号实际检索。索引异步更新时显示未核实，稍后在原库按编号重查。混合事务、私域数据、批量修订和特殊写入范围继续走原工作流。

## 兼容已有授权

默认本机公司的配置仍在应用用户数据目录。其他公司各用自己的配置档目录，初次打开没有来源，也不继承默认公司的书签和检索偏好。管理员的来源记录保存在 yang-knowledge.json。界面新增、停用和恢复记录写入同目录的 yang-knowledge-managed.json，书签指向保存在 yang-knowledge-bookmarks.json。只有本机可信主窗口能管理授权。实际配置仅存于用户目录，不随产品分发。普通绑定对应一个 Bot.id 和一个 BotGroup.id 的组合，相同组合下 id 必须唯一。

需要跨群共用时，本机管理员可将经过审核的只读联邦方法设置为 localMethods。仅当 personId 和 projectId 同为星号、noteIds 明确列出全部编号、methodVersions 逐条对应原发布的内容哈希且未启用写回时有效。只在默认本机配置和没有远端成员的原生群内，按当前员工与实时群成员关系提供。退出、换人或版本变化即停止取用。不会复制其他来源、书签和项目设置。仍可对当前员工与项目单独移除来源，或为项目和话题关闭自动检索。未配置时默认没有来源。

仅对已明确限定编号和版本的方法，在内存中短暂复用经核验的条目，每份至多 512 KiB，最多四份，两分钟后失效。再次取用时会重查授权、配置、根注册表、发布指针和索引文件状态。查询仍调用原检索模块，不另建索引。

以下为虚构示例。按需保留单项或添加更多条目，不随应用分发实际配置或令牌。

```json
[
  {
    "id": "manual",
    "name": "操作手册",
    "kind": "mcp",
    "personId": "example-person",
    "projectId": "example-group",
    "serverId": "example-server",
    "workspaceKey": "example-repo",
    "agent": "codex",
    "searchTool": "search",
    "readTool": "fetch",
    "readKey": "id"
  },
  {
    "id": "published",
    "name": "已发布培训材料",
    "kind": "employee",
    "personId": "example-person",
    "projectId": "example-group",
    "baseUrl": "https://knowledge.example.invalid",
    "purpose": "employee_training",
    "tokenEnv": "YANG_EMPLOYEE_SAMPLE_TOKEN"
  },
  {
    "id": "archive",
    "name": "项目资料",
    "kind": "federated",
    "personId": "example-person",
    "projectId": "example-group",
    "workspaceRoot": "D:/Example/TrustedService",
    "vaultId": "sample",
    "project": "sample-project",
    "privacy": "public"
  }
]
```

## 接口约束

- MCP 使用本机 MCP 服务器清单中的稳定 id。工作区键取原生仓库或文件夹键，引擎填写实际启用的标识。支持 Streamable HTTP 或经主机共享进程中转的命令服务器。HTTPS 以外仅允许本机回环 HTTP。凭据交给原生中转。服务器需自行限定人员和项目可见内容，避免将同一个全权端点分给不同权限的人员。
- MCP 工具通过 structuredContent 或单个 JSON 文本返回结果。searchTool 收到 `{"query":"关键词"}`，返回 `{"results":[{"id":"x","title":"标题","summary":"可选摘要"}]}`。readTool 收到 `{"id":"x"}`，返回 `{"id":"x","text":"原文"}`。readKey 默认 uri，使用该默认值时把上述 id 字段替换为 uri。可选 writeTool 指向明确授权的写入工具，接收 `{"text":"待提交文字"}` 并返回带 receipt 或目标引用的对象。实际调用前检查服务器工具清单。请勿将有副作用的工具配置为检索或读取。
- 员工入口只读，调用 /v1/knowledge/search 和 /v1/knowledge/get。限定 employee_training 或 hotel_static_service_questions。使用专属员工身份及服务端已限定范围的授权，环境变量名需匹配 YANG_EMPLOYEE_*_TOKEN。确保启动环境中的凭据不被不可信子进程继承。不得配置 Owner 凭据。
- 联邦入口默认只读。workspaceRoot 必须是管理员信任、受保护且包含原有 scripts/lib/federated-vault-index.mjs 的服务工程目录，应用会加载执行该模块。沿用已有发布索引，绝不自动构建或刷新。按原始 vault_id 和 project 精确过滤，配置 noteIds 后改按库和指定编号过滤。每个库各配一条。默认 public，最高 internal，仍受索引上限约束。回读的是索引正文。
- 本机可信主窗口可选择配置中明确授权的组合。人员选择不验证操作者身份。多用户部署须在主进程校验登录、项目成员资格并向 handleKnowledge 传入可信范围，同时在来源端限制授权。不要向远程页面或员工客户端透出主窗口桥。引用绑定人员、项目、来源和配置，15 分钟失效，最多保留 1024 条。员工和联邦入口还会核对内容版本。
