# Yang Office for Windows x64

Yang Office 从 Orca v1.4.312 的桌面源码构建，采用自己的 Windows 安装标识、快捷方式、协议和资料目录。打开 Yang Office 即可进楼，旧应用可以保持关闭。引擎、工作区、知识来源和员工资料由使用者在本地选择。

从[正式发布页](https://github.com/zeze666de1/yang-office/releases/latest)核对版本。本文也介绍开发中的功能。下载版请按对应发布说明使用。随安装包附的这份指南位于 `resources/licenses/yang-office/README.md`，下文中的脚本和样例来自同一版源码，普通安装无需开发工具。

## 安装和升级

1. 在同一条发布记录下下载 x64 安装包和 `SHA256SUMS`。在 PowerShell 中把 `$installer` 设为该文件的路径，运行 `Get-FileHash -Algorithm SHA256 -LiteralPath $installer`，与清单中同名文件的摘要逐字核对。当前安装包未签名，摘要只能核对文件内容。来源不明或摘要不符时不要运行。
2. **第一次安装**，在要使用的 Windows 账号下运行安装包。从 **Yang Office** 快捷方式打开，在老板办公室选 **逛一圈** 或 **选班底开张**。默认资料在 `%APPDATA%\Yang Office`。单独迁入的公司仍用指定资料目录的启动脚本，默认快捷方式不会自动切换。
   在开发版上，如果暂时没有可用引擎，在 **选班底开张 → 单独招人** 填好岗位信息。看到 **先建本地工牌** 就能先保存员工。需要员工开工时再配置引擎和账号。有关巡视、记忆维护和模型用量，请看[玩家指南](./yang-office-player.md)。
3. **从旧版 Yang Office 就地升级**，先留好旧安装包及其校验材料。退出桌面、终端及所有写入原档的工具，完成下方冷备。用同一 Windows 用户把更高版本装到原安装目录。无需先卸载，也无需重做 Orca 迁移。重复安装同版无法验证跨版升级。应用不会替你下载或安装上游更新。
4. **升级后第一次打开**，沿用原快捷方式或原启动脚本。核对运行版本、员工和原项目，再看最近一条群消息、旧信附件、工单进度、未发草稿和图样。发现空楼先退出，核对账号和资料目录。遇到待办，先看原帖的交办与回复记录。

**试用候选版。** 例如 `1.5.9-rc.1` 是第一份 1.5.9 候选包。它与正式版共用安装登记、快捷方式和默认资料目录，另选安装目录也可能替换原入口。要保留日常环境，请在独立 Windows 试用环境中安装并使用练习资料。

**只想在本机试走。** 从 `1.5.9-rc.5` 开始，若已拿到完整的 Windows 解包目录和配套的试用快捷方式，双击试用快捷方式即可。下次继续走这个入口。直接双击程序会按普通方式启动，可能打开日常公司。

没有试用快捷方式时，在解包目录中打开 PowerShell，确认当前目录里有 `Yang Office.exe`，并把练习资料放在与程序目录并排的独立文件夹中。下面的命令会沿用同名练习资料，第一次请选一个空目录。

```powershell
$trialFolder = Join-Path (Split-Path -Parent $PWD.Path) '练习公司'
& '.\Yang Office.exe' '--yang-office-no-registration' "--user-data-dir=$trialFolder"
```

`--user-data-dir` 指定公司资料目录。`--yang-office-no-registration` 让本次 Windows 试用跳过链接注册和系统通知，楼内仍可以用手机看消息。两项一起用。练习资料独立保存，电脑上的账号、网络和文件仍可用。试走时请用练习项目，先别把日常公司迁入。系统安装、升级和回退请另用独立 Windows 环境验证。

核对候选版时，请看安装包的完整产品版本、程序内的运行版本和对应文件的 SHA-256。Windows 的文件版本可能只显示 `1.5.9.0`，多个候选及正式版都可能显示相同数字。修复件登记为候选包后，仍需等正式修复版本安装完成，再按原路径复试。

### 升级后需要回退

先停写，保留失败版本的完整资料、日志和升级后新增的交件。确认有原安装包与升级前的同版冷备，再用 Windows 的 **已安装的应用** 卸载 Yang Office。卸载保留资料。装回已核验的旧版，暂时不要打开。将升级后的资料目录另存到同卷安全位置，保留原件，等原路径空出后，用旧版对应的工具恢复冷备。核对文件和资料入口再启动。请勿用旧版继续写入升级后的资料，以免破坏新版增加的交件复用关系。没有完整冷备时先保留现场。

**普通安装和就地升级请勿运行 `install-check.ps1`。** 这是开发者在一次性客户机上验证安装、重装和卸载的脚本。只有 `-Preflight` 模式停在输入核对。

| 项目               | 固定值                                                                    |
| ------------------ | ------------------------------------------------------------------------- |
| 包名、主进程       | yang-office、Yang Office.exe                                              |
| App ID             | com.yanggroup.office                                                      |
| NSIS 安装 GUID     | 121f45ad-9c6a-55c9-a32e-64a4cb673b7b                                      |
| 协议、文档打开方式 | yang-office、YangOffice.Markdown、YangOffice.Tabular                      |
| 开发目录           | yang-office-dev、yang-office-dev-wt                                       |
| CLI                | 安装目录下 resources\cli\yang-office.exe，兼容入口 resources\bin\orca.exe |

## 迁移和冷备

备份和恢复只需 Node.js 24 和对应版本的源码包。解压后保留 `config/scripts/yang-office` 目录结构，在源码根目录打开 PowerShell 即可，无需安装项目依赖。首次迁入 Orca 资料需要先安装同版项目依赖。

命令中的目录变量先设为本机绝对路径，并创建父目录。每步确认成功再继续。停写副本和备份可能含私人对话、路径和凭据，应保存在源码树外、仅本人可访问的目录。

### 备份已有公司

`$companyPath` 指向你实际使用并已停写的完整资料目录。资料目录是联接点时使用它指向的物理目录。`$beforeUpgrade` 是一个尚不存在的目录。项目原件、外部附件、独立引擎账号、共享资源和系统钥匙串要另行保留。只复制安装目录无法备份公司。

以下示例备份默认公司。使用独立公司目录时将第一行改为自己的资料路径。把第二行改为实际的备份位置，确认父目录已存在，并记下这两个路径供恢复时使用。

```powershell
$companyPath = Join-Path $env:APPDATA 'Yang Office'
$beforeUpgrade = 'D:\公司备份\升级前 1.5.7'
$tool = 'config/scripts/yang-office/profile.cjs'
node $tool backup --source $companyPath --target $beforeUpgrade
```

确认命令返回 `verified: true`，再核对备份中的 `backup.json` 和 `profile` 目录。

### 从 1.5.8 或更新版回到 1.5.7

从 1.5.8 开始，应用会记录交件的复用关系。1.5.7 直接写入新版资料时，撤销采用可能留下失效的复用关系。请恢复升级前的整份冷备。

1. 完全退出新版，在新版源码根目录用同一条备份命令把目标换成另一个新目录，单独保留升级后的资料。升级后新增的工作不会自动并入旧备份。
2. 按上面的回退步骤装回 1.5.7，先别启动。把新版资料目录完整另存，确认原位置已空出，且升级前的备份仍在。
3. 在 1.5.7 源码根目录设置原资料路径 `$companyPath` 和升级前备份路径 `$beforeUpgrade`，执行下面的命令。

```powershell
$tool = 'config/scripts/yang-office/profile.cjs'
node $tool restore --source $beforeUpgrade --target $companyPath
```

恢复工具会核对清单和 SHA-256。目标必须是原路径且尚不存在。确认返回 `verified: true` 后再开旧版核对员工和交件。路径不符、目标已存在或校验失败时保留两份备份，先查清原因。

### 首次从 Orca 接手

`$offline` 是已停写的旧应用资料副本，`$homes` 是对应的本机员工目录副本。`$newProfile` 指向尚不存在的新公司目录，`$desktopExe` 是已安装的 Yang Office 主程序。

就地升级 Yang Office 或恢复冷备时跳过本节。从 Orca 选择性迁入前，先保留完整冷备和外部交件，另存不会随迁的私聊、群聊待发草稿和本机工务草单。迁入后仍能查到原群帖子和员工工号，但旧的执行会话不会随迁。要接着办未开工的事，请看[如何带到新话题草稿](./yang-office-player.md#在群里交一件事)。

**要保留原公司的交件，请先做整档冷备。** 默认迁入只保留原帖里的文件路径。另有需要时，可在同一次迁入中指定一份留版和它的工作稿。群帖里能看到文件名，也可能打不开原件。请另存原项目文件夹和图片等关联文件，在新位置核对作者、版次和附件。

以下示例选择把员工旧信作为本机只读档案一起迁入。**不需要旧信时去掉 `--history`**。需要项目映射、员工记忆或附件核对时，先看下方选项，将所需参数加在同一次 `migrate` 上。

```powershell
$tool = 'config/scripts/yang-office/profile.cjs'
node $tool inspect --source $offline --homes $homes
node $tool migrate --source $offline --homes $homes --target $newProfile --history
node $tool verify --target $newProfile
& ./config/scripts/yang-office/launch.ps1 -Exe $desktopExe -Profile $newProfile -Preflight
```

- 支持原生 local-default 配置、匹配的本地员工目录、群成员、既有群消息与操作编号。员工目录已在副本的 bots 下时可省略 --homes。员工保持暂停，周期任务、连接器、活跃私聊、令牌及旧执行队列不迁入。员工记忆默认不迁入。遇到待执行、远端调度、身份冲突、不可移植的序号或敏感群消息，停止迁入并保留原件。角色说明复用已有脱敏器，文本仍需人工审阅。
- inspect 给出本地文件夹仓库 ID。默认每个项目使用独立空目录。只有迁移时传 --projects $mapping 才重连明确指定的现存目录。JSON 是仓库 ID 到本机绝对目录的对象。可传 --directory $directory 导入与员工、群 ID 匹配的私有岗位映射。迁移生成 yang-office-import/directory.json 和 receipt.json。核对后再首次打开。verify 对照初始快照，开始工作后请改用冷备校验。
- `deliveryLinks` 只统计群回复中去重后的文件路径。未指定留版时，迁入和 `verify` 均不涉及交件文件和柜内记录。使用 `--history --files` 时，`history.readable` 表示导出时能读取的文件引用数。校验会核对旧信清单的摘要，不会重新打开原件。
- history 生成私有 history.json。群历史排除被撤销的回复。对提供 agent-session-domain.db 且员工仍指向该会话的副本，使用原生阅读器导出当前可见私聊文本。隐藏、清空范围以前、已遗忘和工具内容不导出。未识别的会话仍保留在原离线资料中。历史链接默认不访问。
- `launch.ps1 -Preflight` 只核对版本和资料参数。确认路径后去掉此开关，从同一脚本打开和重开迁移后的公司。已有其他公司运行时先正常退出。首次接续前核对员工、岗位、群历史、项目和引擎权限，按需手动恢复员工。

### 换目录时带走一份留版和工作稿

先用第一条命令从停机副本查看柜中编号。按原群、工号、操作号和留版时间选定一份，给 `$edition` 填完整的留版 ID。核对清单中的项目编号和相对路径。`$workRoot` 是对应项目文件夹的离线副本，内部相对位置保持不变。第二条命令替代上面的迁入命令，目标仍须是新目录。

```powershell
node $tool inspect --source $offline --homes $homes --editions
node $tool migrate --source $offline --homes $homes --target $newProfile --edition $edition --work-root $workRoot
node $tool verify --target $newProfile
```

柜里保留该版原作者、登记时间、同群同稿转交和已有采用记录。新项目目录只放这份工作稿和 Markdown 正文中相对链接指向的本地位图。原帖文字和原链接保持不变。工作稿与留版一致时，迁入工具会在 `edition.imageSources` 中记录能核实的群回复、图片相对路径和摘要。原群预览会按发帖人和操作编号查找这些图片，转交人引用的图片归在自己的回帖下。遇到同名图片时，核对相对路径和摘要。要查看工作稿当前的配图，点原回执中的 **打开工作稿**。核对 `edition` 里的转交数、图片数以及留版和工作稿各自的摘要。其他留版、跨版复用、网页和其他附件不随迁，员工与群史仍按常规范围迁入。

只支持有校验值的本地文件留版。若原始完整路径落在多个登记项目内，须提供已有的 `--directory` 岗位映射确定该群的项目。未提供映射时，不推断原岗位或更改群的项目绑定。不要同时用 `--projects` 重连该项目。若换了源目录，工作稿须与所选留版内容一致。缺图、路径越界、转交另指其他文件或原帖归属不符时不会发布目标。保留原档，核对所选版本和项目副本后再迁入。

### 冷备的外部依赖

- 冷备会跳过指向本机 `.codex` 的技能、插件、全局说明等资源链接，以及与系统 Codex 或当前 `CODEX_HOME` 中同路径、同文件身份的会话硬链接。`externalCodexLinks` 是跳过的总数。外部资源和这些共享会话仍由原生引擎接回，**请另行保留原来的 Codex 目录**。本地副本、独立会话和同名但不同内容的独立文件照常备份。默认资料目录本身是目录联接时，冷备和恢复均使用联接对应的实际路径。
- 员工自己写的技能保存在员工目录下的 `skills`，备份会保留。员工的 `.agents`、`.claude` 指向本人同一份技能的链接计入 `botSkillLinks`，下次执行时由原生会话重建。

### 可选迁入员工本人的记忆

如要保留本机员工的私人记忆，在私有离线副本中按原目录保留员工的 `bot.json`、`SOUL.md` 和所需记忆。用下面的命令替代上方对应步骤。已有的 `--directory` 和 `--projects` 可照常追加。目标必须是新目录，无法对已启用的公司直接补写。

```powershell
node $tool inspect --source $offline --homes $homes --memory
node $tool migrate --source $offline --homes $homes --target $newProfile --memory
node $tool verify --target $newProfile
```

脚本核对本机员工 ID、名称、引擎和目录归属，单独写入各自的 `bots/<员工目录>`。只读取 `MEMORY.md`、`memory/*.md` 和 `memory/journal/YYYY-MM.md`，不复制员工指令、凭据文件、其他子目录或记忆操作数据库。记忆文件须是无链接的普通 UTF-8 Markdown。缺少索引时使用原生种子，缺少主题和月志时无需补齐。首次启动保留已有索引，月志按原生日志规则追加。不会将记忆写入群消息或公开源码。

命令的 `memory` 汇总仅提供数量。`employees` 是有来源文件的员工数，`indexes` 是索引文件数，`nonSeedIndexes` 是非空且区别于默认种子的索引数，`topics` 和 `journals` 分别是主题和月志文件数，`filtered` 是脱敏后内容有变动的文件数。原生扫描器会遮盖疑似凭据、危险命令和网址查询参数，无法识别所有敏感信息。请在离线副本中核对需要保留的内容，妥善保存原件。员工启用后，原生引擎会读取本人记忆作为会话上下文。

### 核对历史交件

如需在旧信中定位交件，给 `migrate --history` 增加一次 `--files`。单目录可传 `--files "$approvedFolder"`。多目录按系统路径分隔符连接，Windows 用分号。每项都必须是存在的本机绝对目录，不能包含空项。请只列出交件所在目录，无需授权它们的共同父目录。

```powershell
$roots = @($folderA, $folderB) -join [IO.Path]::PathSeparator
node $tool migrate --source $offline --homes $homes --target $newProfile --history --files "$roots"
```

脚本只核对群回复和可见私聊助手回复中的文件引用，不遍历目录、不复制交件、不启动原任务。拒绝网络路径、链接、源与目标资料、受保护配置目录，以及员工身份、指令和记忆文件名 `bot.json`、`SOUL.md`、`AGENTS.md`、`CLAUDE.md`、`MEMORY.md`、`USER.md`、`IDENTITY.md`、`TOOLS.md`、`HEARTBEAT.md`。

`history.json` 沿用 `yang-office-history-v1`。按原消息解析得到的 `link.path` 精确匹配 `files[].file`，保留原有写法。仅 `status` 为 `readable` 的记录增加本机绝对路径 `resolvedPath`，同时保留 `bytes` 和 `sha256`。原写法不同的两条记录可能指向同一文件。定位前仍须核对原消息、当前路径和文件摘要。旧版缺少 `resolvedPath` 时可从离线副本重新导出到新目录。

### 让新公司读到本人旧信

`migrate --history` 从同一离线副本读取旧信，一并生成 `yang-office-import/history.json`。核对 `verify` 返回的 `history.visiblePrivateMessages`（旧信条数）与 `history.readable`（导出时可读的文件引用数）。首次启动前，校验会检查旧信摘要。进入 **翻档案 → 旧日来信**，选择员工。用 **找交付链接 → 回群取件** 回到原群。旧信不会自动发送，也不会重新启动旧会话。

只需单独导出时，可用 `node $tool history --source $offline --target $readingCopy`，按需附加 `--files "$roots"`。`$readingCopy` 指向新的独立目录。

**仅旧版脚本或已迁入但尚未首次启动、未带旧信的新档需要以下手动步骤。** 已用 `--history` 的用户请跳过。先核对单独导出和新档来自同一公司，确认新档 `verify` 通过，只在全新、无链接的导入目录操作。

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $from = Join-Path $readingCopy 'history.json'
    $to = Join-Path $newProfile 'yang-office-import/history.json'
    $expected = (Get-FileHash -LiteralPath $from -Algorithm SHA256).Hash
    [System.IO.File]::Copy($from, $to, $false)
    if ((Get-FileHash -LiteralPath $to -Algorithm SHA256).Hash -ne $expected) {
        throw 'History copy mismatch'
    }
}
```

目标存在时复制会停止，勿覆盖已有档案。核对通过后，沿用上方 `launch.ps1` 命令，去掉 `-Preflight` 打开指定公司。在 **翻档案 → 旧日来信** 选本人，核对旧信和文件。回到本人会话时，旧信正文不会自动发送。核对项目和权限后再逐人恢复工作。

## 导入家具和员工图样

支持图样包的版本中，选中原桌椅后点 **改这里 → 导入图样包**，或在 **工牌册 → 换装** 选本人和部位，再点 **试穿新件**。选 `.yang.json` 后先在原位看效果。用 **只换这件** 或 **穿上新件** 确认。取消试用会恢复原样。已确认的部件可用 **撤回替换** 或 **撤回新件** 逐版撤回。同款桌椅和同名员工各自独立。移动同一件家具时按原实例识别。

新登记按当前公司、包、版本、部件和目标分别保存。同包内的桌子和台灯可以分别指定对象。默认仅本人或所选物件可用。**加入共用** 只开放这一版的这个部件。**撤销共用** 后，其他目标未确认的试用失效，已换上的保留。新版不继承旧版的共用选择。旧通用包仍可使用。公司内共用不改变作者的分发条件。

源码的 `docs/readme/office-parts.yang.json` 包含书桌、短发、台灯、地面和三帧示例。`docs/readme/office-chair.yang.json` 是配套椅子。两份小图均为项目自制，适用仓库根目录的 MIT 许可。它们用于验证导入，不预装到任何公司的图样库。

制作者可取样例中的 `format`、`packId`、`version`、`author`、`license` 和 `parts` 做清单。每个部件指定 `partId`、`label`、`kind`、`slot` 和 `frames`。每帧 `rect` 依次表示左上角横纵坐标、宽和高，单位为像素。`durationMs` 默认为 150。用 `furniture/desk`、`furniture/chair`、`hair/hair` 或 `accessory/prop` 对应已有部位。在源码根目录用下列命令将清单和透明 PNG 合并为一个文件。

```powershell
node config/scripts/yang-office/asset-pack.cjs $manifest $sheet $output
```

`$output` 指向工程目录以外、尚不存在的 `.yang.json`。一包一张图集，PNG 每边最多 4096 像素、最大 8 MiB，含编码和清单的整包不超过 10 MiB。图集与部件坐标须相符。作者和许可填实际来源与分发条件。可选 `source` 记录作品或授权出处，仅作文字留存。采用记录保留作者、来源、许可和图像摘要。摘要用于核对内容，不能证明授权。改动内容应换版本号，原版本保留到替换结果确认完毕。

图样与采用记录保存在本机当前公司档案的 IndexedDB。更换安装目录时沿用原资料目录，冷备须含整个资料档。图样损坏时优先显示仍可读取的上一版，否则使用内置件。重新导入同版原件可修复损坏。个人素材、留版和备份均放在源码目录之外，勿随公开源码或安装器发布。

## 从公开源码重建

仓库为 [zeze666de1/yang-office](https://github.com/zeze666de1/yang-office)，开发分支为 `office`。以下示例重建已发布的 `yang-office-v1.5.7`，只包含该标签里的功能。要核对另一正式版本，用那一版发布记录中的标签和文件名。以下 PowerShell 示例使用 Windows x64，选一个短路径作为工作目录。各命令按顺序执行，遇到非零退出码先处理对应错误。

```powershell
$tag = 'yang-office-v1.5.7'
git clone --filter=blob:none --single-branch --branch $tag https://github.com/zeze666de1/yang-office.git
Set-Location -LiteralPath .\yang-office
git rev-parse HEAD
```

最后一行应与该版 `release.json` 的 `commit` 相同。`--filter=blob:none` 保留提交历史，按需获取历史文件内容。检查基线无需单独推送或下载 Orca 的原标签。

也可从同版 Release 下载 `yang-office-v1.5.7-source.zip`，核对 SHA256SUMS，解压时保留根目录的 `.yang-source-commit`。该标记由维护者归档时写入。GitHub 自动提供的 Source code 压缩包没有此标记。使用发行 ZIP 或浅克隆时仍可校验构建出的应用，脚本输出 `sourceChecks: false` 和 `clean: null` 表示没有检查完整 Git 历史与工作树。

### Windows 工具和依赖

- Git、Node.js 24（本版使用 24.24.0）、pnpm 12.18.0、Bun 1.4.5。后续以 `package.json` 的 `engines` 和 `packageManager`、`config/.bun-version` 为准。
- Python 3、Visual Studio Build Tools 的 C++ 桌面开发工作负载、Windows SDK，以及带 `x86_64-pc-windows-msvc` 目标的 Rust 工具链。建议使用 x64 开发者 PowerShell。原生模块准备见 `docs/development.md`。
- 根工程和 mobile 分别使用自己的锁文件。首次安装需能下载依赖、Electron 运行时及编译所需的头文件。常规安装会执行原生模块和资源准备脚本。预制依赖缓存、原作者的签名密钥和已安装的 Orca 均无需提供。

下列环境变量只用于本次构建会话。新检出沿用 CI 的项目内虚拟依赖目录，仍可复用 pnpm 下载缓存。已有开发环境无需为此重装。

```powershell
$env:ORCA_BACKGROUND_LAUNCH = '1'
$env:ORCA_PNPM_GLOBAL_VIRTUAL_STORE = '0'
pnpm install --frozen-lockfile
pnpm -C mobile install --frozen-lockfile
pnpm exec vitest run --config config/vitest.config.ts config/scripts/yang-office config/scripts/windows-package-architecture.test.mjs --maxWorkers=2
pnpm run build:win
node config/scripts/yang-office/release-check.mjs --unpacked dist/win-unpacked
```

`build:win` 依次调用 `build:desktop`、`build:native` 和 `package:win`。它负责类型检查、桌面与移动资源、Windows 启动器和原生组件、NSIS x64 打包。打包参数固定为 `--publish never`。新检出请走完整命令，单独重跑 `package:win` 会复用本地已有产物。

此例的安装包为 `dist/yang-office-1.5.7-x64-setup.exe`。校验脚本核对版本、内嵌提交、素材、许可及更新配置。重新构建的安装包可能因工具链和时间戳而产生不同散列。下载件与发布清单逐字节对照，独立重建时另核对提交和实际运行。`ORCA_BACKGROUND_LAUNCH` 只用于隔离检查。日常进楼请从正常的 Windows 入口打开，避免继承构建会话的后台启动设置。

### Windows 分发构建

在包含 `YANG_OFFICE_WINDOWS_DISTRIBUTION` 的新版源码中，向他人分发前用下列命令替换上方最后两步。它们复用相同的构建入口和已安装依赖。请在独立构建目录操作，运行前关闭该目录中的程序。历史 1.5.7 标签没有此选项。

```powershell
$previous = $env:YANG_OFFICE_WINDOWS_DISTRIBUTION
try {
    $env:YANG_OFFICE_WINDOWS_DISTRIBUTION = '1'
    pnpm run build:win
    if ($LASTEXITCODE -ne 0) { throw 'Windows build failed' }
    node config/scripts/yang-office/release-check.mjs --unpacked dist/win-unpacked
    if ($LASTEXITCODE -ne 0) { throw 'Package verification failed' }
    if (Test-Path -LiteralPath 'dist/win-unpacked/resources/node-compile-cache') {
        throw 'Unexpected build-machine cache'
    }
} finally {
    $env:YANG_OFFICE_WINDOWS_DISTRIBUTION = $previous
}
```

开关只影响 Windows 目标。构建两个 Rust 辅助程序时，工程根和 Cargo 缓存根分别映射为 `/build` 和 `/cargo`，并单独计算编译指纹。分发包省去含绝对脚本名的 Node 预编译缓存，启动时使用正常编译，首次打开可能稍慢。普通开发构建不用设置此变量。

在启动程序之前保留原始包和校验值。检查实际分发包的两个 Rust 程序、应用归档及解包目录，确认未包含构建机用户名、工程目录和私有缓存路径。换一个本地目录并使用全新测试档做冷启动与重开。该开关不改变安装身份，不能用安装器的 `/D` 参数在已有正式安装的系统上隔离测试。

### 同机打包时重复编译原生模块

如果桌面构建通过，到了 `package:win` 却报 `Could not find any Visual Studio installation to use`，先检查 C++ 工具链和 Windows SDK。打包器可能已经移除了某个模块。用当前提交重新编译缺件，再从仓库根目录检查构建目录中的原生模块。`--check-only` 在当前进程中实际加载模块，不会重编译。分别用 Node 和项目的 Electron 执行，单改 `--runtime` 不会切换进程。

```powershell
$check = 'config/scripts/native-build/node-addons/ensure-native-runtime.mjs'
node $check --runtime=node --check-only
if ($LASTEXITCODE -ne 0) { throw 'Node native check failed' }
$previous = $env:ELECTRON_RUN_AS_NODE
try {
    $env:ELECTRON_RUN_AS_NODE = '1'
    $probe = Start-Process -FilePath '.\node_modules\electron\dist\electron.exe' -WindowStyle Hidden -Wait -PassThru -ArgumentList $check,'--runtime=electron','--check-only'
    if ($probe.ExitCode -ne 0) { throw 'Electron native check failed' }
} finally {
    $env:ELECTRON_RUN_AS_NODE = $previous
}
```

仅在同一份桌面与原生构建输出、同为 Windows x64 的情况下，可在保留上述分发环境的 PowerShell 中临时设置 `$env:ORCA_REUSE_PREPARED_NATIVE_RUNTIME = '1'`，再运行 `pnpm run package:win`。完成后恢复该变量的原值。此选项省去打包器强制发起的重复编译，模块加载检查仍会执行。更换提交、架构或依赖后，重新执行完整构建。

### 隔离验证

开发分支增加了 `--renderer-assets`。源码中支持该参数且已有同版渲染输出时，可用 `node config/scripts/yang-office/release-check.mjs --renderer-assets out/renderer/assets` 先核对 PNG 和 WOFF2 的实际内容。命令只读并列出全部缺件。重建上面的 1.5.7 标签时跳过这一步。

**解包目录和安装器归档**分别检查。`--unpacked` 对照源码静态核对解包目录中的程序文件、版本、提交标记、资源和许可，返回 `app.asar` 的 SHA256。它不读取安装器，也不加载原生模块。

```powershell
node config/scripts/yang-office/release-check.mjs --unpacked dist/win-unpacked
$version = (Get-Content -LiteralPath package.json -Raw | ConvertFrom-Json).version
$installer = "dist/yang-office-$version-x64-setup.exe"
node config/scripts/desktop-distribution/windows/verify-windows-installer-archive.cjs $installer
```

第二个脚本检查安装器内层 7z 文件条目、NSIS 解码兼容性和适用的模板路径。它不逐件比对解包目录。下文发布命令会另行解出安装器内容，复核包内版本、提交标记、资源和许可。

**包内运行检查**包括 CLI 的技能安装与更新预演，以及用解包版 Electron 实际加载原生 PTY。其他原生模块的包内加载路径需单独验证。

```powershell
node config/scripts/desktop-distribution/runtime-verification/smoke-packaged-cli.mjs --app-dir=dist/win-unpacked
node tests/tools/windows-pty-native-capability-smoke/run.mjs "--exe=dist/win-unpacked/Yang Office.exe"
```

**系统安装检查**使用上面的 `$installer`。从可信的构建或发布清单中取得该安装器的 SHA256。

```powershell
$hash = Read-Host 'Installer SHA256'
$probe = 'config/scripts/yang-office/install-check.ps1'
& $probe -Installer $installer -Sha256 $hash -Preflight
```

`-Preflight` 只检查文件名、版本信息和摘要，返回 `Executed = False`。仅在全新的 Windows Sandbox 或 GitHub 托管的 Windows 运行器中，用 64 位 PowerShell 移去该参数。脚本会实际安装、检查 CLI、桌面快捷方式、协议和文档打开方式，再重装、卸载并核对模拟旧资料。要测跨版升级，同时传入 `-PreviousInstaller` 和 `-PreviousSha256`，以旧版作为首次安装。测试结束丢弃客户机。图形界面首次启动、冷重开、项目取件、旧版恢复和原版并存需另验。

## 维护和发布

保留 `stablyai/orca` 的提交历史、原授权和 `upstream` 远端。独立分支 `office` 及 `yang-office-vX.Y.Z` 标签只推送到自己的仓库。首次建立公开仓库时按 [GitHub 仓库 Actions 设置](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository) 关闭继承工作流。上游 `dev-channel-win-build.yml` 有专用仓库、凭据和上传步骤，部分缓存和运行器工作流还有定时触发。后续按需启用经审阅的自有工作流。

1. 在保留历史的检出中运行 `node config/scripts/yang-office/release-check.mjs`。它核对原始基线、授权、版本和代码增量中的常见私有文件及本机路径。另行审阅待公开提交中的截图、演示资料和配置。依赖升级后核对变更，再用 `node config/scripts/yang-office/renderer-notices.mjs --write` 同步许可。
2. 确定发布提交和对应标签，在该提交的干净检出上执行上方完整构建与验证。打包前后保持源码不变。准备支持 `git archive --add-virtual-file` 的 Git 和包含 NSIS 解包能力的完整 7-Zip。可用 `7z.exe i | Select-String Nsis` 检查。electron-builder 的精简版 `7za.exe` 缺少该格式。以下命令在项目根执行，输出到仓库外尚不存在的同级目录。

```powershell
$version = (Get-Content -LiteralPath package.json -Raw | ConvertFrom-Json).version
$tag = "yang-office-v$version"
$installer = (Resolve-Path -LiteralPath ".\dist\yang-office-$version-x64-setup.exe").Path
$sevenZip = (Get-Command 7z.exe -CommandType Application).Source
$releaseDir = Join-Path (Split-Path -Parent $PWD.Path) "$tag-release"
node config/scripts/yang-office/release-check.mjs --tag $tag --installer $installer --seven-zip $sevenZip --target $releaseDir
```

3. 上一步解出 NSIS 内的应用并检查，生成安装包、带提交标记的源码 ZIP、`release.json` 和 `SHA256SUMS`，仅写本地目录。核实远端标签与 `release.json` 指向同一提交。维护者可在 [GitHub Release](https://cli.github.com/manual/gh_release_create) 草稿里附上这四个文件，使用 CLI 时加 `--verify-tag --draft`，复核说明和附件后再发布。
4. 公开后将这四项下载到空目录，在该目录运行下列命令。这里仍以 1.5.7 为例。校验通过后，按照上方标签检出步骤独立重建。

```powershell
$tag = 'yang-office-v1.5.7'
$sums = Get-Content -LiteralPath .\SHA256SUMS
foreach ($name in 'yang-office-1.5.7-x64-setup.exe', "$tag-source.zip", 'release.json') {
    $hash = (Get-FileHash -LiteralPath $name -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($sums -cnotcontains "$hash  $name") { throw "Checksum mismatch for $name" }
}
Get-Content -LiteralPath .\release.json -Raw | ConvertFrom-Json
```

## 归属

- 上游为 [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312)，基线提交为 `9e391d93703592dabfb638e4a057bd48c2c52d3e`。保留根 LICENSE 的 MIT License 和 Copyright (c) 2026 Lovecast Inc.。Yang Office 采用独立的发行身份和升级标识。
- 蓝顶建筑与金色星星图标的 SVG 源文件为 `resources/build/yang-office.svg`，制作说明在随包的 `icon/NOTICE.txt`。首页截图取自项目演示公司。原作图集的制作说明见 `motor`、`expressions`、`interface`、`rooms` 和 `scene` 各目录的 `NOTICE.txt`。
- 场景逻辑参考 Claw-Empire，保留 Apache-2.0 授权及改动说明。PixiJS 的 MIT 授权和渲染依赖声明见 `scene`。行走逻辑参考 Pixel Agents 和 Pixel Office，两项的来源、作者和 MIT 许可见 `play/NOTICE.txt`。
- `fonts/README.md` 记录 Fusion Pixel 和 Noto Sans SC 的来源与加工说明。字体授权包括两份 OFL 原文和 `fonts/Fusion-LICENSES` 下 Ark Pixel、Boutique Bitmap 9×9、Galmuri 的授权。
- 以上材料及 `renderer-licenses.txt` 随 Windows 安装包放在 `resources/licenses/yang-office`。渲染依赖清单由源码的 `docs/readme/yang-office-renderer-licenses.txt` 提供。其他上游组件保留各自随附的声明。
