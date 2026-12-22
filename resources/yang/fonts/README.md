# 杨氏楼中文字体

标题和正文均为本地 WOFF2，遵循 SIL Open Font License 1.1。分发时请保留本目录中两份 OFL 原文及 `Fusion-LICENSES` 下的原始授权。应用代码沿用项目自身许可。

## 楼名、短招牌和时钟

[缝合像素字体 2026.11.10](https://github.com/TakWolf/fusion-pixel-font/releases/tag/2026.11.10) 由 TakWolf 及项目贡献者制作。取比例字宽、10 像素、简体中文的 `fusion-pixel-10px-proportional-zh_hans.ttf.woff2`，仅将文件改名为 `FusionPixel10.woff2`，二进制保持上游原样。SHA-256 为 `b96d447630569bd3f8a895b6e9b40871a0882745e4fa76db654ebac15704e796`。

`OFL-FusionPixel.txt` 为主字体授权。其余三个来源 Ark Pixel、Boutique Bitmap 9×9 和 Galmuri 的随包授权保留在 `Fusion-LICENSES`。CSS 使用 `--yo-sign`，默认 20 像素，字重 400，保持原字宽。长地名、姓名、导航和功能键使用下方文字字体。

## 界面和阅读

[Google Fonts 的 Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc) 来自 Adobe 的开源字体项目，原始文件 `NotoSansSC[wght].ttf` 的 SHA-256 为 `a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da`。授权见 `OFL-NotoSansSC.txt`。这两个文件是经 FontTools 子集化、去除 hinting、重命名并转成 WOFF2 的衍生版本，均保留可变字重 100 至 900，未手工修改字形。

- `YangSansUI.woff2` 为 Yang Sans UI，含本楼界面源码的常用汉字、全角标点及预设门牌、操作标签，共 996 个编码。
- `YangSansReading.woff2` 为 Yang Sans Reading，含 GB 2312 汉字中第一包未包含的 5782 个编码。出现相应汉字时由浏览器加载。其他字符由系统字体补齐。
- 字体栈、回退顺序和字号见 `src/renderer/src/components/yang/skin/type.css`。聊天正文和输入框使用原生设置，代码与终端保留等宽字体。
