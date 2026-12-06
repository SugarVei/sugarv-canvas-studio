# SugarV Canvas

SugarV Canvas 是一个网页设计工作台。把交互组件、文字和自己的图片拖进画布，自由摆放、叠放，分别调整桌面和手机布局，再导出可独立打开的 HTML。

[打开在线工作台](https://works.sugarv.mom/sugarv-canvas/) · [下载源码 ZIP](https://github.com/SugarVei/sugarv-canvas-studio/archive/refs/heads/main.zip) · [浏览 SugarV 组件库](https://sugarvei.github.io/sugarv-library/)

## 使用

首次打开工作台会进入邮箱登录页面。首次注册时，输入邮箱收到的六位验证码并设置密码。登录后可编辑和导出作品。每个账号都有独立的云端草稿和导入组件库，在另一台设备登录同一账号即可继续编辑。退出后会回到登录页。

在工作台右上角点自己的头像，进入「我的账户」→「更换头像」。可以从简历站的 35 款预设中选择，也可以上传自己的图片，预览后点「使用此头像」。头像随账号保存。

忘记密码时，点击「忘记密码？」并填写注册邮箱。输入邮件中的验证码和新密码即可重置。原来用用户名注册的用户，请从「旧用户名账户绑定邮箱」进入，用原密码登录并验证邮箱，之后即可用邮箱登录和找回密码，原有草稿和组件会随账号保留。

- 从左侧拖入组件，也可以点击添加。选中元素后，拖动边框控制点缩放，在右侧编辑文字、图片、背景色与位置。重叠元素可以从「图层」中选取。
- 要让访客点击按钮打开另一页，从「基础元素」添加「按钮」，选中它，在属性面板修改按钮文字，并在「点击后打开」选择目标页面。也可以直接新建目标页面并绑定。如果使用带多个按钮的组件，先在属性面板指定触发跳转的那个按钮。点击「预览」即可试用，导出的 HTML 也会保留这些跳转。
- 桌面和手机共享页面内容，两套布局可以分别调整位置、尺寸和文字字号。
- 点击「预览」即可操作组件。草稿在联网时自动同步到当前账号。两个窗口同时编辑同一版草稿发生冲突时，可先下载当前草稿备份，再刷新以载入云端版本。
- 在组件库点「Agent 加载动效」，可单独添加 20 种状态卡片，也可添加「加载动效总览」。在总览内点开卡片后可以重播、轮播，或用方向键和横向滑动切换状态。
- 「导出 HTML」会把图片、字体和交互代码一同写入单个网页文件，可以离线打开。继续编辑时请打开工作台里的草稿。

## UI 组件库与导入

在左侧组件库选择「UI 组件」，即可浏览 Lucian UX/UI Prompt 的 480 个交互组件。可按中文名称、英文原名、三位编号或标签搜索，也可以按类别筛选。点卡片上的预览按钮试用交互，点卡片或拖动即可添加到画布。搜索 `436` 可找到删除确认弹窗。

点击左侧的「导入」，选择一个或多个独立 HTML 文件或 SugarV 组件包 JSON。组件包按编号识别组件，再次导入同一编号会更新当前工作空间中的版本。已经放到画布上的实例保留插入时的版本，可以移动、缩放、预览，并随导出的网页离线运行。选中实例后，可在属性面板修改它的 HTML。

[下载完整的 480 项组件包](https://works.sugarv.mom/sugarv-canvas/component-library.json)。自制 JSON 包可参考以下最小示例。宽度和高度的单位为像素。组件 HTML 可以内嵌样式、脚本和图片数据，在独立的沙箱中运行。

```json
{
  "format": "sugarv-components",
  "version": 1,
  "components": [
    {
      "id": "event-registration",
      "name": "活动报名",
      "category": "按钮",
      "width": 240,
      "height": 80,
      "html": "<!doctype html><html lang=\"zh-CN\"><meta charset=\"utf-8\"><button onclick=\"this.textContent='已报名'\">报名参加</button></html>"
    }
  ]
}
```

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

内置的 480 个 UI 组件按需读取。使用本机地址可加载 `dist` 中配套的组件与缩略图。直接打开 `index.html` 时，也可以通过「导入」选择下载好的组件包。

## 自建账号服务

使用自己的 Supabase 项目时，请先按顺序应用 `supabase/migrations` 中的 SQL。为 `canvas-email` 设置 Edge Function Secrets：`CANVAS_RESEND_API_KEY` 使用 Resend 已验证域名的发送密钥，`CANVAS_EMAIL_FROM` 使用同一域名的发件地址，例如 `Canvas <canvas@example.com>`。按 `supabase/config.toml` 部署 `canvas-email`，再用自己控制的收件箱实测注册邮件和重置邮件。构建前将 `VITE_CANVAS_SUPABASE_URL` 和 `VITE_CANVAS_SUPABASE_KEY` 设为项目 URL 和 publishable key。发信密钥仅供服务端使用。

## 组件与许可

原有 47 个交互组件来自 SugarV 组件库采用的 [Bencho](https://github.com/cabralorenzo/bencho) 项目。Agent 加载动效沿用 SugarV 对 Ben Louis 动效的 Canvas 2D 绘制。动效出处、组件许可、音效与依赖声明、Inter 字体许可收录在 [library](./library) 中，并随工作台和导出的网页一起分发。

新增的 480 个 UI 组件基于 [Lucian UX/UI Prompt](https://lucianlabs.dev/en/uxui-prompt/) 英文站 OpenAI 图标下的 Codex 提示词，采用原作者 Seokwoooo 发布的 [MIT 许可](https://github.com/Seokwoooo/lucian-uxui-prompt/blob/main/LICENSE)。每个组件内都保留来源编号、版权声明和完整许可。
