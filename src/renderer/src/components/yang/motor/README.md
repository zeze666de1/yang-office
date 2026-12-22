# 骑行藏品

[盔顶图案修改前后](./helmet-compare.png) · [近景与按钮实拍](./collection.png) · [老板室与街边试摆](./placement.png) · [工务室与旧场景替换实拍](./inlays.png)

## 调用

```tsx
import { MotorArt, motorArt, seatHelmet } from '../motor'
import { MotorInlay } from '../motor/Inlay'

<MotorArt part="display" width="13.4%" />
<MotorArt part="street" width={60} />
<MotorArt part="helmet" width={20} />
<MotorInlay scene="maintenance" />
```

每行适用于不同位置。道具默认是装饰，不接收指针。独立展示需要读屏名称时传 `title`，可点击的入口由外部按钮提供名称、按下反馈和操作。`className` 与 `style` 作用于最外层 SVG。内部 SVG 保留 `size-` 类名以避开项目 Button 的默认 16 像素图标规则。

| 用处       | part      | 构图                                           |
| ---------- | --------- | ---------------------------------------------- |
| 老板室     | `display` | 后座已经放了全盔，沿用车身比例                 |
| 街边       | `street`  | 俯视车头朝左下                                 |
| 近景       | `bike`    | 红色侧翼、金叉、鹰眼灯眉、短尾                 |
| 近景、图标 | `helmet`  | 红底蚁纹、黑格下巴、深烟镜片、蓝白星章与定风翼 |
| 近景       | `suit`    | 黑色骑行上衣、红色拼片与肩甲                   |

画布端用 `motorArt('bike' | 'street' | 'helmet' | 'suit')` 获取 `{ url, width, height, rect }`。坐标为物理像素，`rect` 对应 `[x,y,w,h]`。原图地址取返回值，头盔有独立高分辨率原画。组合展示先画车，再按车的局部坐标 `seatHelmet` 画盔，两个目标矩形同比缩放。素材与许可见 [NOTICE](../../../../../../resources/yang/motor/NOTICE.txt)。

## 避免出现两辆车

老板室为 `rooms/harbor.png` 左上角单格，原图没有车盔。试摆区域为房间百分比 [65.8,9.6,13.4,15.8]，靠办公桌右侧。街边取自 `scene/hq.png` 的 [0,942,1536,82]，不含工坊旧车。两处各摆一次即可。

旧车和旧盔已画入以下底图。`MotorInlay` 将暖木铆钉背板、金色四角星和新藏品合成到原位置。把它放在和底图同宽高的相对定位层内、人物和交互层之下，不再叠第二次新道具。使用 `cover` 时，要让背板和原图一起缩放和裁剪。只显示街边、柱子、横梁等切片时无需添加。

| scene         | 对齐底图                                      | 原图中旧物范围，约 [x,y,w,h]                                 |
| ------------- | --------------------------------------------- | ------------------------------------------------------------ |
| `maintenance` | `rooms/archive.png` 左下 768 × 512 工务室单格 | 车 [489,569,183,99]，盔 [680,589,43,43]，换算单格时 y 减 512 |
| `hq`          | `scene/hq.png` 全幅 1536 × 1024               | 一楼工坊车 [958,793,190,105]，盔 [866,830,44,34]             |
| `desk`        | `scene/desk.png` 全幅                         | 书柜盔 [1135,396,104,97]                                     |
| `workshop`    | `scene/workshop.png` 全幅                     | 右侧架上盔 [1473,110,63,69]                                  |

保留工务维修台 `repair` 热区、装备间飞行帽和工务角色安全帽。无需改原场景图。

## 复查

在仓库根目录按现有约定设置 `ORCA_BACKGROUND_LAUNCH=1`，用 `node config/scripts/component-fixtures/fixtures-shot.mjs yang/motor/MotorProof --theme light --out <临时目录>` 复拍。三张图是组件场景样例。近景图下方用项目 Button 实测了车盔组合、街边车和 48、32、24、20、16 像素全盔。

[SHOEI 官方多角度展示](https://www.shoei.com/360/x-fifteen_marquez9/)供核对红黑配色和冠部纹样走向。游戏版把原创新绘的双触角、三段身体、六足剪影放在镜片上方，便于从侧前方辨认。修改前后对照按藏品面板的 1.87 倍放大设置渲染。旧图 `helmet.png` 留档，共用入口使用 `helmet-ant.png`。
