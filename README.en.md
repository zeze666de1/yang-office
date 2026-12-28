<p align="center">
  <img src="resources/build/yang-office.svg" width="88" alt="The blue-roofed Yang Office building">
</p>

# Yang Office

Walk through a pixel office, give a project team a brief and follow the work back to the original conversation. Compare the files people return and record which version you actually used.

**[Download for Windows x64](https://github.com/zeze666de1/yang-office/releases/latest)** · [中文](README.md) · [Player guide in Chinese](docs/readme/yang-office-player.md) · [Windows setup and source builds in Chinese](docs/readme/yang-office-windows.md)

![The elevator shows four floors and a basement in a sample company](docs/assets/yang-office/elevator.png)

## Enter the office

Open **Yang Office** from the Windows shortcut. The office uses Chinese labels, so this guide includes the words to look for on screen.

- **No engine ready yet?** In the development build, open **选班底开张 → 单独招人** and enter one employee’s name, department and responsibilities. If **先建本地工牌** appears, choose it to save a local badge. Follow the setup link on the receipt before assigning work.
- **Starting a company?** Choose **选班底开张** and then **请班底**. Start with a manager and a designer. Under **换引擎**, choose a locally available engine and sign in with your own account if required.
- **Returning to work?** Use the same Windows account and profile as before. If the building looks empty, check how you launched it before creating a new team. A company imported into a separate profile uses its own launcher. In **组队开工**, open the existing group and check the last reply, the assignee and any pending questions.
- **Bringing work over from Orca?** Keep the old app closed. Use an offline copy and a new destination as described in the [migration guide](docs/readme/yang-office-windows.md#迁移和冷备). Employees start paused. **翻档案 → 旧日来信** lets you read imported private messages locally. Returning to the employee's chat leaves that text behind.

## Try a small job

In **组队开工**, ask for a break room sign. Ask the designer to offer two colors, wait for your choice and send the finished file back to the same thread. Click the visitor's envelope or open **命令方块 → 来信**. Some questions send your choice immediately. A reply that appears in the composer is still a draft.

Use the original thread to refine the sign. To explore a different direction, open another topic and specify the source version, owner and destination. Check the original post when two topics have the same title. Find the returned files in **来拿成品**. Choose **这版用上了** only for a version you used and describe where it went.

## Features in the development branch

Check the [release notes](https://github.com/zeze666de1/yang-office/releases/latest) for the features in your download. The steps below describe the source under development.

### Change one person or object

In **工牌册 → 换装**, select the employee and a slot. Use **保存穿搭** to save a regular outfit. For a new part, choose **试穿新件**, select a `.yang.json` file and confirm with **穿上新件**. Undo an imported part with **撤回新件**.

At a supported desk or chair, choose **改这里**. You can also right-click or press and hold the object. Check the room and the item, then select **改一点** for a small edit or **重做这件** for a remake. Try a part in place and choose **只换这件** to keep it. **撤回替换** returns to the previous version. Other copies of the same furniture stay as they were.

New private parts belong to the selected employee or object in this company. **加入共用** lets compatible targets try this part and version. **撤销共用** ends access for pending trials while preserving confirmed changes. A new version needs its own sharing decision. Existing general-purpose packs remain available. Check the creator's license before redistributing artwork.

### Revise the original or open a work order

1. For a retained PNG, open the exact version in **来拿成品**. Select **改这里**, mark the area and explain the change. **带回原群草稿** puts the original image first and addresses the original author. Check the topic, images and recipient before sending. If the author or version cannot be verified, return to the original post.
2. For a physical change in the office, choose **都不对，我来说** to describe what should stay and what should change. Add a reference if useful. **存单并去交办** saves a work order. Review its contents and audience before selecting **交总经理** or **交经办人**. On an existing order, check **核对原群回执** before retrying.
3. A trial approval covers a trial. To connect a shortcut, check the manager's approval for this revision and the engineering handoff, then confirm the original desk and action. For a software repair, distinguish a source revision from an installed release. Compare the retained file and running build, then retest the original problem after restarting.
4. A teaching request stays in the composer until you send it. **查待发带教草稿** finds drafts that still match their original employee, topic and file. If you edited the draft, review it in that topic.

### Understand charges and stop optional model use

In **算账房**, select a project or topic and expand **返工、探索与生活用量**. The app infers revisions and experiments from messages. Several attempts can share a single session total. Count it once. **费用与数据来源** shows the scope of local estimates. Missing amounts are unknown. Check the provider's invoice for actual charges.

In **电梯 → 管理和气氛**, turn off **允许全楼员工用模型玩乐** to stop new leisure requests. An already submitted request can finish and incur charges. Walking and local animations continue. Check **娱乐用量** outside the project filter.

## Install, update and recover

Use the x64 installer and `SHA256SUMS` from the same trusted release. In PowerShell, compare `Get-FileHash -Algorithm SHA256 -LiteralPath $installer` with the line for that exact file. The current installer is unsigned. A matching hash verifies the bytes only.

Before updating, stop all writers and make a cold backup of the full profile. Save external projects, attachments and engine data separately. Retain the old installer. Install a higher Yang Office version under the same Windows account in the original location. Use the same shortcut or profile launcher and check your team, files and pending work before resuming. The developer installation test includes an uninstall and belongs on a disposable machine.

If an update fails, preserve the changed profile and logs. Restore the verified earlier application and its matching pre-update backup at the original path before starting it. Never open upgraded data in the old application. See the [backup and restore commands](docs/readme/yang-office-windows.md#迁移和冷备).

## Source and credits

Yang Office is a standalone Electron application based on [Orca v1.4.312](https://github.com/stablyai/orca/tree/v1.4.312). It uses its own profile, protocol and installer. No separate Orca process is needed. The screenshots show a sample company. Personal projects, accounts and model credits are supplied by each user.

[MIT license](LICENSE) · [Artwork, fonts and dependency notices](docs/readme/yang-office-windows.md#归属) · [Upstream README](README.upstream.md)
