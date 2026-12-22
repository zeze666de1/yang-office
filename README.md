<p align="center">
  <img src="resources/build/yang-office.svg" width="88" alt="蓝顶的杨氏集团办公楼">
</p>

# Yang Office · 杨氏集团

一栋能走进去上班的像素办公楼。你在群里交代一件事，负责人可以找同事一起做。有人拿不准主意，会带着信封来找你。等文件交回来，你能翻原稿、对版本、记下哪一版真的用上了。

**[下载 Windows x64 版](https://github.com/zeze666de1/yang-office/releases/latest)** · [第一次进楼](docs/readme/yang-office-player.md) · [迁移和构建](docs/readme/yang-office-windows.md) · [上游说明](README.upstream.md)

![观景电梯展示地上四层和地下一层，能看到人在哪个房间，在忙什么](docs/assets/yang-office/elevator.png)

## 先办一件小事

1. 在空办公室点 **选班底开张**。给公司起个名字，请总经理、设计和质审进组。选择电脑上可用的引擎，按提示完成对应账号设置。
2. 在 **组队开工** 选项目群，给一条具体委托。可以试试「做一张茶水间门牌。先给我两个颜色选，定下后请设计出 SVG，找茬部检查缩小时看不看得清，最后把文件发回这里。」
3. 去楼里走走。有人来问，点手里的信封，或从右下角的 **命令方块** 回原帖。临时想改要求，在对话框里看这次能否直接引导。
4. 从 **来拿成品** 打开实际文件，比较版本。用上某版时记下用途。算账房按能核实的范围展示采用和消耗。

| 她来找你拿主意                                                     | 信会带回原帖                                                            |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| ![设计总监走进老板办公室递信](docs/assets/yang-office/visitor.png) | ![命令方块里可以选择门牌颜色或自己写](docs/assets/yang-office/mail.png) |

## 这栋楼怎么工作

- 点地面走路，点人面对面聊，点名字看工牌。电梯能搜人、房间和项目。想直接办事，顶部可以切换完整工作台和原生工作区。
- 部门、正式员工、项目临时席和项目群由本机目录管理。可以改名、换装、调整分工和扩建部门。作品、搭档经历和采用记录会改变员工工牌及部分房间陈设。
- 从机房查看员工使用的引擎、模型和推理选项。附件、技能、计划、目标、绘图、插件、连接器和执行中改口取决于引擎、账号与当前会话。
- 找不到合适的工具时，可以在装备间试用、借给别的项目，或从捡宝台带着来源和限制再试。档案室可空着，也能为员工或项目指定多个知识来源。

![设计部的彩窗、工作台和对稿灯箱](docs/assets/yang-office/design.png)

## 运行范围

Yang Office 是在 [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312) 上改造的独立 Electron 桌面应用。安装后可直接进入公司，无需另外运行 Orca 或网页办公室。当前提供 Windows x64 安装包，尚未签名。升级前请按[安装和冷备说明](docs/readme/yang-office-windows.md)保存资料。

图中使用演示公司。安装包不附带任何人的聊天、项目、知识库、账号或模型额度。逛楼和生活气泡在本地运行。正式工作调用你启用的引擎，模型会根据任务决定是否协作，消耗及费用按所选服务计算。已有定时报告可以接入，首次开张不会替你创建定时任务。

## 继续开发

- [办公楼与工作台](src/renderer/src/components/yang/YangOffice.tsx) · [组织与协作](src/shared/yang-company/dispatch.ts) · [知识源](src/main/yang-knowledge/README.md) · [打包与迁移工具](config/scripts/yang-office/release-check.mjs)
- [Windows 重建、验证和发布](docs/readme/yang-office-windows.md) · [Orca 上游文档](README.upstream.md)
- 保留上游 [MIT 许可](LICENSE)。像素场景、字体、图标和其他依赖的[来源与授权](docs/readme/yang-office-windows.md#归属)随安装包提供。
