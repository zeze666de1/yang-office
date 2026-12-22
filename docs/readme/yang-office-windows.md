# Yang Office for Windows x64

Yang Office 从 Orca v1.4.312 的桌面源码构建，采用自己的 Windows 安装标识、快捷方式、协议和资料目录。保留终端、工作区、引擎和命令行的兼容入口。首次打开可以使用空白公司。引擎、工作区、知识来源和私有员工资料由使用者在本地选择。请勿将私有资料放入源码或安装包。

## 安装和升级

1. 从同一 Yang Office 发布取得 x64 安装包和 SHA256SUMS。用 PowerShell 的 Get-FileHash -Algorithm SHA256 比对可信渠道提供的摘要。当前包未签名，校验值无法证明发布人身份。
2. 关闭 Yang Office，在当前 Windows 用户下运行安装包。完成后从 Yang Office 快捷方式打开。默认资料在 %APPDATA%\Yang Office。需要独立迁移目录时使用下方启动脚本。快捷方式默认仍打开默认资料。
3. 升级前关闭桌面、终端、服务与写入该目录的工具，做好完整冷备。使用更高版本的同一产品安装包，再从原入口启动。没有自动下载或安装上游更新。不要将重复安装同一版本记为跨版升级。
4. 回退时先退出，保存失败版本目录。通过 Windows 已安装应用卸载 Yang Office，安装已核验的旧版。旧资料目录移至同卷安全位置并保留，再将与旧版对应的备份恢复到原路径。禁止以旧版程序直接打开升级过的数据库。卸载保留用户资料。

| 项目               | 固定值                                                                    |
| ------------------ | ------------------------------------------------------------------------- |
| 包名、主进程       | yang-office、Yang Office.exe                                              |
| App ID             | com.yanggroup.office                                                      |
| NSIS 安装 GUID     | 121f45ad-9c6a-55c9-a32e-64a4cb673b7b                                      |
| 协议、文档打开方式 | yang-office、YangOffice.Markdown、YangOffice.Tabular                      |
| 开发目录           | yang-office-dev、yang-office-dev-wt                                       |
| CLI                | 安装目录下 resources\cli\yang-office.exe，兼容入口 resources\bin\orca.exe |

## 迁移和冷备

在下方已安装依赖的源码根运行。将变量指向本机**已停止写入的离线副本**和全新输出目录，所有父目录先建好。仅支持本地绝对路径。不要将迁移脚本指向原应用活动目录。备份含私有文本、路径和潜在凭据，放在同一 Windows 账号控制的受保护目录。外部工作项目、独立引擎账号和系统钥匙串应各自备份。

```powershell
$tool = 'config/scripts/yang-office/profile.cjs'
node $tool inspect --source $offline --homes $homes
node $tool history --source $offline --target $readingCopy
node $tool migrate --source $offline --homes $homes --target $newProfile
node $tool verify --target $newProfile
& ./config/scripts/yang-office/launch.ps1 -Exe $desktopExe -Profile $newProfile -Preflight
```

- 支持原生 local-default 配置、匹配的本地员工目录、群成员、既有群消息与操作编号。员工目录已在副本的 bots 下时可省略 --homes。员工保持暂停，周期任务、连接器、活跃私聊、令牌及旧执行队列不迁入。员工记忆默认不迁入。遇到待执行、远端调度、身份冲突、不可移植的序号或敏感群消息，停止迁入并保留原件。角色说明复用已有脱敏器，文本仍需人工审阅。
- inspect 给出本地文件夹仓库 ID。默认每个项目使用独立空目录。只有迁移时传 --projects $mapping 才重连明确指定的现存目录。JSON 是仓库 ID 到本机绝对目录的对象。可传 --directory $directory 导入与员工、群 ID 匹配的私有岗位映射。迁移生成 yang-office-import/directory.json 和 receipt.json。核对后再首次打开。verify 对照初始快照，开始工作后请改用冷备校验。
- history 生成私有 history.json。群历史排除被撤销的回复。对提供 agent-session-domain.db 且员工仍指向该会话的副本，使用原生阅读器导出当前可见私聊文本。隐藏、清空范围以前、已遗忘和工具内容不导出。未识别的会话仍保留在原离线资料中。历史链接默认不访问。
- -Preflight 仅回显版本和资料参数。确认路径后去掉此开关，从同一脚本打开和重开迁移后的公司。已有其他公司运行时先正常退出。首次接续前核对员工、岗位、群历史、项目和引擎权限，按需手动恢复员工。
- 冷备使用 node $tool backup --source $newProfile --target $newBackup。恢复使用 node $tool restore --source $newBackup --target $newProfile。仅允许恢复到原路径且该路径尚不存在。对照备份清单逐文件校验 SHA256 后才交付恢复目录。备份不随安装和源码分发。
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

如需核对交件，给 `history` 增加一次 `--files` 并指定新的输出目录。单目录仍可传 `--files "$approvedFolder"`。多目录按系统路径分隔符连接，Windows 用分号。每项都必须是存在的本机绝对目录，不能包含空项。请只列出交件所在目录，无需授权它们的共同父目录。

```powershell
$roots = @($folderA, $folderB) -join [IO.Path]::PathSeparator
node $tool history --source $offline --target $newReadingCopy --files "$roots"
```

脚本只核对群回复和可见私聊助手回复中的文件引用，不遍历目录、不复制交件、不启动原任务。拒绝网络路径、链接、源与目标资料、受保护配置目录，以及员工身份、指令和记忆文件名 `bot.json`、`SOUL.md`、`AGENTS.md`、`CLAUDE.md`、`MEMORY.md`、`USER.md`、`IDENTITY.md`、`TOOLS.md`、`HEARTBEAT.md`。

`history.json` 沿用 `yang-office-history-v1`。按原消息解析得到的 `link.path` 精确匹配 `files[].file`，包括 `/F:/…` 这类原写法。仅 `status` 为 `readable` 的记录增加本机绝对路径 `resolvedPath`，同时保留 `bytes` 和 `sha256`。原写法不同的两条记录可能指向同一文件。定位前仍须核对原消息、当前路径和文件摘要。旧版缺少 `resolvedPath` 时可从离线副本重新导出到新目录。

## 从公开源码重建

本版对应仓库 [zeze666de1/yang-office](https://github.com/zeze666de1/yang-office)，开发分支为 `office`，版本标签为 `yang-office-v1.5.6`。发布后，按标签检出可复核同一提交。以下 PowerShell 示例使用 Windows x64，选一个短路径作为工作目录。各命令按顺序执行，遇到非零退出码先处理对应错误。

```powershell
$tag = 'yang-office-v1.5.6'
git clone --filter=blob:none --single-branch --branch $tag https://github.com/zeze666de1/yang-office.git
Set-Location -LiteralPath .\yang-office
git rev-parse HEAD
```

最后一行应与该版 `release.json` 的 `commit` 相同。`--filter=blob:none` 保留提交历史，按需获取历史文件内容。检查基线无需单独推送或下载 Orca 的原标签。

也可从同版 Release 下载 `yang-office-v1.5.6-source.zip`，核对 SHA256SUMS，解压时保留根目录的 `.yang-source-commit`。该标记由维护者归档时写入。GitHub 自动提供的 Source code 压缩包没有此标记。使用发行 ZIP 或浅克隆时仍可校验构建出的应用，脚本输出 `sourceChecks: false` 和 `clean: null` 表示没有检查完整 Git 历史与工作树。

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

本版安装包为 `dist/yang-office-1.5.6-x64-setup.exe`。校验脚本核对版本、内嵌提交、素材、许可及更新配置。重新构建的安装包可能因工具链和时间戳而产生不同散列。下载件与发布清单逐字节对照，独立重建时另核对提交和实际运行。

### 隔离验证

先在构建机运行仓库已有的打包后 CLI 和终端检查。CLI 检查包含技能安装及更新的 dry run，终端检查使用包内 Electron 加载原生 PTY。

```powershell
node config/scripts/desktop-distribution/runtime-verification/smoke-packaged-cli.mjs --app-dir=dist/win-unpacked
node tests/tools/windows-pty-native-capability-smoke/run.mjs "--exe=dist/win-unpacked/Yang Office.exe"
```

安装检查使用预先核对的安装包路径 `$installer` 和 SHA256 摘要 `$hash`。

```powershell
$probe = 'config/scripts/yang-office/install-check.ps1'
& $probe -Installer $installer -Sha256 $hash -Preflight
```

`-Preflight` 只核对输入。实装使用一次性的 64 位 Windows Sandbox 或托管 Windows CI 客户机，仅映射脚本和已核验的安装包。移去 `-Preflight` 可在客户机内测空白安装、CLI、快捷方式、协议、文档打开方式、同版重装、卸载和模拟旧资料保护。提供 `-PreviousInstaller` 和 `-PreviousSha256` 以验证跨版升级。测试结束丢弃客户机。图形界面首次启动、重开、项目取件和真实原版并存需另外验证。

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
4. 公开后将这四项下载到空目录，在该目录运行下列命令。校验通过后，按照上方标签检出步骤独立重建。

```powershell
$tag = 'yang-office-v1.5.6'
$sums = Get-Content -LiteralPath .\SHA256SUMS
foreach ($name in 'yang-office-1.5.6-x64-setup.exe', "$tag-source.zip", 'release.json') {
    $hash = (Get-FileHash -LiteralPath $name -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($sums -cnotcontains "$hash  $name") { throw "Checksum mismatch for $name" }
}
Get-Content -LiteralPath .\release.json -Raw | ConvertFrom-Json
```

## 归属

- 上游为 [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312)，基线提交为 `9e391d93703592dabfb638e4a057bd48c2c52d3e`。保留根 LICENSE 的 MIT License 和 Copyright (c) 2026 Lovecast Inc.。Yang Office 采用独立的发行身份和升级标识。
- 蓝顶建筑与金色星星图标的 SVG 源文件为 `resources/build/yang-office.svg`，制作说明在随包的 `icon/NOTICE.txt`。车辆图集见 `motor/NOTICE.txt`。表情、界面、房间、场景及行走逻辑的声明分别位于 `expressions`、`interface`、`rooms`、`scene` 和 `play`。保留场景中的 Claw-Empire 与 PixiJS 授权。
- `fonts/README.md` 记录 Fusion Pixel 和 Noto Sans SC 的来源与加工说明。字体授权包括两份 OFL 原文和 `fonts/Fusion-LICENSES` 下 Ark Pixel、Boutique Bitmap 9×9、Galmuri 的授权。
- 以上材料及 `renderer-licenses.txt` 随 Windows 安装包放在 `resources/licenses/yang-office`。渲染依赖清单由源码的 `docs/readme/yang-office-renderer-licenses.txt` 提供。其他上游组件保留各自随附的声明。
