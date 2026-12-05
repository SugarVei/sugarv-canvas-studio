# SugarV Canvas

SugarV Canvas 是一个网页设计工作台。把交互组件、文字和自己的图片拖进画布，自由摆放、叠放，分别调整桌面和手机布局，再导出可独立打开的 HTML。

[打开在线工作台](https://works.sugarv.mom/sugarv-canvas/) · [下载源码 ZIP](https://github.com/SugarVei/sugarv-canvas-studio/archive/refs/heads/main.zip) · [浏览 SugarV 组件库](https://sugarvei.github.io/sugarv-library/)

## 使用

第一次打开会载入可编辑的「山野影像手记」示例。点击项目名称旁的菜单可以新建空白画布。

- 从左侧拖入组件，也可以点击添加。选中元素后，拖动边框控制点缩放，在右侧编辑文字、图片、背景色与位置。重叠元素可以从「图层」中选取。
- 桌面和手机共享页面内容，两套布局可以分别调整位置、尺寸和文字字号。
- 点击「预览」即可操作组件。草稿自动保存在当前浏览器中，使用同一浏览器和网址可以继续编辑。
- 在组件库点「Agent 加载动效」，可单独添加 20 种状态卡片，也可添加「加载动效总览」。在总览内点开卡片后可以重播、轮播，或用方向键和横向滑动切换状态。
- 「导出 HTML」会把图片、字体和交互代码一同写入单个网页文件，可以离线打开。继续编辑时请打开工作台里的草稿。

## 从源码运行

准备 Node.js 22.12 或更高版本及 npm。在项目目录运行以下命令启动开发服务。

```sh
npm ci
npm run dev
```

要生成独立工作台，安装依赖后运行以下命令。

```sh
npm run build
```

构建会先生成导出网页使用的交互运行代码，再生成 `dist/index.html`。可以用现代浏览器直接打开这个文件。Windows 用户也可以在构建后双击「打开工作台.bat」，通过本机地址 `http://127.0.0.1:4788/` 访问。

## 组件与许可

原有 47 个交互组件来自 SugarV 组件库采用的 [Bencho](https://github.com/cabralorenzo/bencho) 项目。Agent 加载动效沿用 SugarV 对 Ben Louis 动效的 Canvas 2D 绘制。动效出处、组件许可、音效与依赖声明、Inter 字体许可收录在 [library](./library) 中，并随工作台和导出的网页一起分发。
