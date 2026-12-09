// 아이폰 위젯(Scriptable) 스크립트 생성 — 순수 함수(테스트 가능).

/**
 * 아이폰 잠금화면/홈 화면 위젯용 Scriptable 스크립트.
 * 웹앱은 직접 위젯을 만들 수 없어서, 무료 앱 Scriptable이 개인 비밀 주소(/api/wedding/widget?t=)
 * 에서 오늘 할일·습관을 읽어와 위젯으로 그린다. 위젯을 누르면 이 앱의 할일 화면이 열린다.
 */
export function widgetScript(origin: string, token: string): string {
  const api = JSON.stringify(`${origin}/api/wedding/widget?t=${token}`);
  const app = JSON.stringify(`${origin}/wedding/calendar`);
  return `// 종수진♥️ 오늘 할일·습관 위젯 (Scriptable)
// 위젯 편집 > Parameter: todo(할일, 기본) / habit(습관) / all(둘 다)
const API = ${api};
const APP = ${app};
const mode = String(args.widgetParameter || "todo").trim();

let data = null;
try {
  const req = new Request(API);
  req.timeoutInterval = 10;
  data = await req.loadJSON();
} catch (e) {}

// Scriptable 앱 안에서 그냥 실행하면 widgetFamily가 비어 있다 → 흰 바탕 미리보기(중간 크기)로 그린다.
const family = config.runsInWidget ? config.widgetFamily || "accessoryRectangular" : "systemMedium";
const lock = family.startsWith("accessory");
const w = new ListWidget();
w.url = APP + (mode === "habit" ? "?v=habit" : "?v=todo");
w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);

const ink = lock ? Color.white() : new Color("#222222");
const dim = lock ? new Color("#ffffff", 0.6) : new Color("#9a9ea6");
if (!lock) {
  w.backgroundColor = Color.white();
  w.setPadding(14, 14, 14, 14);
  const head = w.addText(mode === "habit" ? "오늘 습관" : "오늘 할일");
  head.font = Font.boldSystemFont(13);
  head.textColor = new Color("#ff9f1c");
  w.addSpacer(6);
} else {
  w.setPadding(0, 2, 0, 0);
}

let items = [];
if (data && data.todos) {
  if (mode !== "habit") items = items.concat(data.todos.map((t) => ({ ...t, kind: "todo" })));
  if (mode !== "todo") items = items.concat(data.habits.map((h) => ({ ...h, kind: "habit" })));
  // 아직 안 한 것을 위로
  items.sort((a, b) => Number(a.done) - Number(b.done));
}

const max = lock ? 3 : family === "systemSmall" ? 5 : family === "systemMedium" ? 5 : 12;
const size = lock ? 13 : 14;

if (!data || !data.todos) {
  const t = w.addText(data && data.error ? "위젯 주소를 다시 복사해주세요" : "불러오지 못했어요");
  t.font = Font.systemFont(12);
  t.textColor = dim;
} else if (items.length === 0) {
  const t = w.addText(mode === "habit" ? "오늘 할 습관이 없어요" : "오늘 할일 없음 🎉");
  t.font = Font.systemFont(size);
  t.textColor = dim;
} else {
  const shown = items.length > max ? items.slice(0, max - 1) : items;
  for (const it of shown) {
    const row = w.addStack();
    row.centerAlignContent();
    const name = it.kind === "habit" ? (it.done ? "checkmark.circle.fill" : "circle") : it.done ? "checkmark.square.fill" : "square";
    const img = row.addImage(SFSymbol.named(name).image);
    img.imageSize = new Size(size, size);
    img.tintColor = it.done ? dim : ink;
    row.addSpacer(lock ? 6 : 7);
    const t = row.addText(it.title);
    t.font = Font.systemFont(size);
    t.textColor = it.done ? dim : ink;
    t.lineLimit = 1;
    w.addSpacer(lock ? 1 : 4);
  }
  if (items.length > max) {
    const more = w.addText(\`+ \${items.length - shown.length}개 더\`);
    more.font = Font.systemFont(lock ? 11 : 12);
    more.textColor = dim;
  }
}
if (!lock) w.addSpacer();

if (config.runsInWidget) Script.setWidget(w);
else await w.presentMedium();
Script.complete();
`;
}
