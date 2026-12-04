import photo from "./assets/alpine.webp?inline";
import { createProject, newId, type CanvasItem, type Rect } from "./model";

export function exampleProject() {
  const project = createProject();
  project.name = "山野影像手记";
  project.background = "#fffefb";
  project.pages = { desktop: { w: 1100, h: 820 }, mobile: { w: 390, h: 760 } };
  function put(
    kind: CanvasItem["kind"],
    data: Partial<CanvasItem>,
    desktop: Rect,
    mobile: Rect,
  ) {
    project.items.push({
      id: newId(),
      kind,
      ...data,
      frames: { desktop, mobile },
    });
  }
  put(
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
    "image",
    { src: photo },
    { x: 58, y: 320, w: 984, h: 393 },
    { x: 24, y: 249, w: 342, h: 350 },
  );
  put(
    "text",
    {
      text: "图 01　山谷里的小屋，夏日。",
      fontSize: 15,
      mobileFontSize: 12,
      color: "#686a64",
    },
    { x: 60, y: 738, w: 660, h: 34 },
    { x: 24, y: 622, w: 282, h: 30 },
  );
  put(
    "widget",
    { widgetId: "like" },
    { x: 916, y: 720, w: 126, h: 76 },
    { x: 275, y: 658, w: 91, h: 57 },
  );
  return project;
}
