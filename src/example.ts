import photo from "./assets/alpine.webp?inline";
import {
  createScreen,
  newId,
  syncProjectCompat,
  type CanvasItem,
  type Project,
  type Rect,
} from "./model";

export function exampleProject(): Project {
  const homeId = newId();
  const detailId = newId();

  const homeItems: CanvasItem[] = [];
  const detailItems: CanvasItem[] = [];

  function put(
    target: CanvasItem[],
    kind: CanvasItem["kind"],
    data: Partial<CanvasItem>,
    desktop: Rect,
    mobile: Rect,
  ): string {
    const id = newId();
    target.push({
      id,
      kind,
      ...data,
      frames: { desktop, mobile },
    });
    return id;
  }

  // --- Screen 1: 首页 · 山野影像手记 ---
  put(
    homeItems,
    "text",
    {
      text: "FIELDNOTES",
      fontFamily: "mono",
      fontSize: 18,
      mobileFontSize: 13,
      color: "#282b27",
    },
    { x: 58, y: 39, w: 260, h: 31 },
    { x: 24, y: 28, w: 150, h: 24 },
  );
  put(
    homeItems,
    "text",
    {
      text: "VOL. 01",
      fontFamily: "mono",
      align: "right",
      fontSize: 16,
      mobileFontSize: 12,
      color: "#464a43",
    },
    { x: 820, y: 41, w: 222, h: 30 },
    { x: 266, y: 28, w: 100, h: 24 },
  );
  put(
    homeItems,
    "heading",
    {
      text: "Alpine Studies",
      fontWeight: 400,
      fontFamily: "serif",
      fontSize: 102,
      mobileFontSize: 51,
      color: "#252824",
    },
    { x: 54, y: 100, w: 997, h: 135 },
    { x: 21, y: 81, w: 349, h: 76 },
  );
  put(
    homeItems,
    "text",
    {
      text: "一份关于山野的影像手记。在群峰、林线与牧场之间，记录夏日的光。",
      fontSize: 20,
      mobileFontSize: 15,
      color: "#5d6059",
    },
    { x: 60, y: 248, w: 980, h: 42 },
    { x: 24, y: 167, w: 342, h: 61 },
  );
  put(
    homeItems,
    "image",
    { src: photo },
    { x: 58, y: 318, w: 984, h: 386 },
    { x: 24, y: 245, w: 342, h: 325 },
  );
  put(
    homeItems,
    "text",
    {
      text: "图 01　山谷里的小屋，夏日。",
      fontSize: 15,
      mobileFontSize: 12,
      color: "#5d6059",
    },
    { x: 60, y: 742, w: 390, h: 34 },
    { x: 24, y: 598, w: 260, h: 32 },
  );
  const homeStoryLinkId = put(
    homeItems,
    "button",
    {
      text: "阅读详情 →",
      fontSize: 16,
      mobileFontSize: 14,
      color: "#ffffff",
      align: "center",
    },
    { x: 744, y: 728, w: 148, h: 46 },
    { x: 24, y: 654, w: 128, h: 44 },
  );
  put(
    homeItems,
    "widget",
    { widgetId: "like" },
    { x: 916, y: 720, w: 126, h: 76 },
    { x: 275, y: 650, w: 91, h: 57 },
  );

  // --- Screen 2: 详情页 · 林间木屋 ---
  const detailBackId = put(
    detailItems,
    "button",
    {
      text: "← 返回山野影像手记",
      fontFamily: "sans",
      fontSize: 15,
      mobileFontSize: 13,
      color: "#ffffff",
      align: "center",
    },
    { x: 58, y: 34, w: 186, h: 46 },
    { x: 24, y: 22, w: 154, h: 44 },
  );
  put(
    detailItems,
    "text",
    {
      text: "CHAPTER 01",
      fontFamily: "mono",
      align: "right",
      fontSize: 14,
      mobileFontSize: 12,
      color: "#6b6860",
    },
    { x: 820, y: 42, w: 222, h: 28 },
    { x: 256, y: 28, w: 110, h: 24 },
  );
  put(
    detailItems,
    "heading",
    {
      text: "Timber Shelter",
      fontWeight: 400,
      fontFamily: "serif",
      fontSize: 78,
      mobileFontSize: 44,
      color: "#1f1e1d",
    },
    { x: 56, y: 108, w: 940, h: 102 },
    { x: 24, y: 80, w: 342, h: 64 },
  );
  put(
    detailItems,
    "text",
    {
      text: "清晨六点，雾气沿着针叶林的边缘缓缓退去。海拔两千一百米的牧场木屋迎来第一缕金色侧光，原木屋顶尚带露水，山谷里只有风声与远处的铃铛回响。",
      fontSize: 18,
      mobileFontSize: 14,
      color: "#4e4c46",
    },
    { x: 58, y: 224, w: 960, h: 76 },
    { x: 24, y: 158, w: 342, h: 112 },
  );
  put(
    detailItems,
    "image",
    { src: photo },
    { x: 58, y: 326, w: 620, h: 380 },
    { x: 24, y: 292, w: 342, h: 240 },
  );
  put(
    detailItems,
    "text",
    {
      text: "拍摄参数\n\n机身　Medium Format Digital\n焦段　50mm f/4\n时间　06:18 AM · 七月晴\n海拔　2,140 m",
      fontFamily: "mono",
      fontSize: 14,
      mobileFontSize: 12,
      color: "#5c5951",
    },
    { x: 716, y: 340, w: 326, h: 230 },
    { x: 24, y: 556, w: 342, h: 150 },
  );

  const homeScreen = createScreen({
    id: homeId,
    name: "首页 · 山野影像手记",
    background: "#fffefb",
    pos: { x: 0, y: 0 },
    pages: { desktop: { w: 1100, h: 820 }, mobile: { w: 390, h: 760 } },
    items: homeItems,
  });

  const detailScreen = createScreen({
    id: detailId,
    name: "详情页 · 林间木屋",
    background: "#f5f2e9",
    pos: { x: 1320, y: 40 },
    pages: { desktop: { w: 1100, h: 820 }, mobile: { w: 390, h: 760 } },
    items: detailItems,
  });

  return syncProjectCompat({
    name: "山野影像手记",
    canvasBg: "#f5f4f0",
    screens: [homeScreen, detailScreen],
    links: [
      {
        id: newId(),
        fromPageId: homeId,
        fromItemId: homeStoryLinkId,
        toPageId: detailId,
        label: "进入详情页",
        color: "#c96442",
      },
      {
        id: newId(),
        fromPageId: detailId,
        fromItemId: detailBackId,
        toPageId: homeId,
        label: "返回首页",
        color: "#5d8a66",
      },
    ],
    background: homeScreen.background,
    items: homeScreen.items,
    pages: homeScreen.pages,
  });
}
