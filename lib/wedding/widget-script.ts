// 아이폰 위젯(Scriptable) 스크립트 생성 — 순수 함수(테스트 가능).

/**
 * 아이폰 잠금화면/홈 화면 위젯용 Scriptable 스크립트.
 * 웹앱은 직접 위젯을 만들 수 없어서, 무료 앱 Scriptable이 개인 비밀 주소(/api/wedding/widget?t=)
 * 에서 오늘 할일·습관을 읽어와 위젯으로 그린다. 위젯을 누르면 Scriptable에서 같은 스크립트가 실행되며
 * 눌러서 체크하는 목록(UITable)이 열린다.
 */
/** 스크립트가 바뀔 때마다 올린다 — 체크 목록·▶ 메뉴에 표시돼서 새 스크립트를 붙였는지 확인할 수 있다. */
export const WIDGET_SCRIPT_VERSION = "v11";

export function widgetScript(origin: string, token: string): string {
  const api = JSON.stringify(`${origin}/api/wedding/widget?t=${token}`);
  // webapp:// 은 홈 화면에 추가한 웹앱(종수진♥️)을 사파리 대신 바로 연다(iOS 16.4+).
  // 경로는 무시되고 시작 화면(/wedding/calendar)으로 열릴 수 있다.
  const app = JSON.stringify(`${origin.replace(/^https?:\/\//, "webapp://")}/wedding/calendar`);
  return `// 종수진♥️ 오늘 할일·습관 위젯 (Scriptable)
// 위젯 편집 > Parameter: todo(할일, 기본) / habit(습관) / all(둘 다) / calendar(달력)
//   지난달 / 다음달: 그 달 달력 (큰 위젯 3개를 겹쳐 '스마트 스택'으로 만들면 위아래로 넘겨 볼 수 있어요)
// 할일 위젯을 누르면 체크 목록이 열려서, 항목을 눌러 바로 체크할 수 있어요.
// 달력(calendar)은 홈 화면 위젯 크기에 따라 큰 위젯=한 달, 중간=한 주, 작은=작은 달력으로 그려요.
// Scriptable에서 ▶로 실행하면 할일·습관 체크 목록이나 달력 미리보기를 골라 볼 수 있어요.
const VERSION = "${WIDGET_SCRIPT_VERSION}";
const API = ${api};
const APP = ${app};
const query = args.queryParameters || {};
// Parameter는 대소문자·띄어쓰기·따옴표를 무시하고, 한글로 적어도 알아듣는다(아이폰은 첫 글자를 대문자로 바꾸곤 한다).
const MODES = {
  todo: "todo", 할일: "todo",
  habit: "habit", habits: "habit", 습관: "habit",
  all: "all", 전체: "all", 둘다: "all",
  calendar: "calendar", cal: "calendar", month: "calendar", week: "calendar",
  달력: "calendar", 캘린더: "calendar", 한달: "calendar", 이번주: "calendar", 주간: "calendar",
};
const rawMode = String(query.mode || args.widgetParameter || "").toLowerCase().replace(/[^a-z가-힣]/g, "");
// Parameter를 비워두면 홈 화면 위젯은 달력, 잠금화면 위젯은 할일이 기본이다.
const homeWidget = config.runsInWidget && String(config.widgetFamily || "").startsWith("system");
let mode = MODES[rawMode] || (homeWidget ? "calendar" : "todo");
// 달력에서 이번 달 대신 볼 달: 지난달/다음달(prev/next), 또는 숫자(달력-1, 달력+2).
const OFFSETS = { 지난달: -1, 저번달: -1, 전달: -1, 이전달: -1, prev: -1, last: -1, 다음달: 1, 담달: 1, next: 1 };
const rawOffset = String(query.mode || args.widgetParameter || "").match(/[+-]\\s*\\d+/);
let offset = OFFSETS[rawMode] !== undefined ? OFFSETS[rawMode] : rawOffset ? Number(rawOffset[0].replace(/\\s/g, "")) : 0;
offset = Math.max(-12, Math.min(12, offset)) || 0;
if (OFFSETS[rawMode] !== undefined || (rawOffset && !MODES[rawMode])) mode = "calendar";

async function load() {
  try {
    const req = new Request(API);
    req.timeoutInterval = 10;
    return await req.loadJSON();
  } catch (e) {
    return null;
  }
}

async function toggle(it) {
  const req = new Request(API);
  req.method = "POST";
  req.timeoutInterval = 10;
  req.headers = { "Content-Type": "application/json" };
  req.body = JSON.stringify({ kind: it.kind, id: it.id, done: !it.done });
  return await req.loadJSON();
}

function itemsOf(data) {
  if (!data || !data.todos) return [];
  let items = [];
  if (mode !== "habit") items = items.concat(data.todos.map((t) => ({ ...t, kind: "todo" })));
  if (mode !== "todo") items = items.concat(data.habits.map((h) => ({ ...h, kind: "habit" })));
  return items;
}

function symbolName(it) {
  if (it.kind === "habit") return it.done ? "checkmark.circle.fill" : "circle";
  return it.done ? "checkmark.square.fill" : "square";
}

const emptyText = mode === "habit" ? "오늘 할 습관이 없어요" : "오늘 할일 없음 🎉";
const allDoneText = mode === "habit" ? "오늘 습관 다 했어요 🎉" : "오늘 할일 다 했어요 🎉";
const errorText = (data) => (data && data.error ? "위젯 주소를 다시 복사해주세요" : "불러오지 못했어요");

// ── 위젯 ────────────────────────────────────────────────────────────────
async function buildWidget() {
  const data = await load();
  const family = config.widgetFamily || "accessoryRectangular";
  const lock = family.startsWith("accessory");
  const w = new ListWidget();
  // 누르면 이 스크립트가 앱에서 다시 실행되면서 체크 목록이 열린다.
  w.url = "scriptable:///run/" + encodeURIComponent(Script.name()) + "?mode=" + encodeURIComponent(mode);
  w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);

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

  // 체크한 항목은 위젯에서 빼고 아직 안 한 것만 보여준다(체크 목록에서는 그대로 보여서 되돌릴 수 있다).
  const all = itemsOf(data);
  const items = all.filter((it) => !it.done);
  const max = lock ? 3 : family === "systemLarge" ? 12 : 5;
  const size = lock ? 13 : 14;

  if (!data || !data.todos) {
    const t = w.addText(errorText(data));
    t.font = Font.systemFont(12);
    t.textColor = dim;
  } else if (items.length === 0) {
    const t = w.addText(all.length ? allDoneText : emptyText);
    t.font = Font.systemFont(size);
    t.textColor = dim;
  } else {
    const shown = items.length > max ? items.slice(0, max - 1) : items;
    for (const it of shown) {
      const row = w.addStack();
      row.centerAlignContent();
      const img = row.addImage(SFSymbol.named(symbolName(it)).image);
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
  Script.setWidget(w);
}

// ── 앱 안: 눌러서 체크하는 목록 ─────────────────────────────────────────────
async function showChecklist() {
  let data = await load();
  const table = new UITable();
  table.showSeparators = true;

  function textRow(title, sub, onSelect) {
    const row = new UITableRow();
    row.height = 56;
    const c = row.addText(title, sub);
    c.subtitleColor = Color.gray();
    if (onSelect) {
      row.dismissOnSelect = false;
      row.onSelect = onSelect;
    }
    table.addRow(row);
    return c;
  }

  function render() {
    table.removeAllRows();
    const head = new UITableRow();
    head.isHeader = true;
    head.height = 64;
    const label = mode === "habit" ? "오늘 습관" : mode === "all" ? "오늘 할일·습관" : "오늘 할일";
    const h = head.addText(label, "눌러서 체크해요 · 스크립트 " + VERSION);
    h.titleFont = Font.boldSystemFont(20);
    h.subtitleColor = Color.gray();
    table.addRow(head);

    const items = itemsOf(data);
    if (!data || !data.todos) textRow(errorText(data), "", null);
    else if (items.length === 0) textRow(emptyText, "", null);
    for (const it of items) {
      const row = new UITableRow();
      row.height = 52;
      row.dismissOnSelect = false;
      const icon = row.addImage(SFSymbol.named(symbolName(it)).image);
      icon.widthWeight = 12;
      const t = row.addText(it.title);
      t.widthWeight = 88;
      t.titleFont = Font.systemFont(17);
      if (it.done) t.titleColor = Color.gray();
      row.onSelect = async () => {
        // 누르는 즉시 바꿔 보여주고, 저장 결과로 다시 그린다.
        const before = it.done;
        it.done = !before;
        render();
        try {
          const next = await toggle({ ...it, done: before });
          if (next && next.todos) data = next;
          else it.done = before;
        } catch (e) {
          it.done = before;
        }
        render();
      };
      table.addRow(row);
    }
    textRow("앱에서 열기 ›", "", () => Safari.open(APP + (mode === "habit" ? "?v=habit" : "?v=todo")));
    table.reload();
  }

  render();
  await table.present(false);
}

// ── 홈 화면 달력 위젯 ──────────────────────────────────────────────────────
const isCalendar = mode === "calendar";

function addDays(k, n) {
  const d = new Date(k + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function dow(k) {
  return new Date(k + "T00:00:00Z").getUTCDay();
}

// 위젯 크기(pt)는 기기 화면 폭으로 정해진다(애플 기준 크기).
function widgetSize(family) {
  const sw = Device.screenSize().width;
  const t = sw >= 428 ? [170, 364, 382] : sw >= 390 ? [158, 338, 354] : sw >= 375 ? [155, 329, 345] : [141, 292, 311];
  if (family === "systemSmall") return new Size(t[0], t[0]);
  if (family === "systemMedium") return new Size(t[1], t[0]);
  return new Size(t[1], t[2]);
}

const BG = Color.dynamic(Color.white(), new Color("#1c1c1e"));
const INK = Color.dynamic(new Color("#222222"), Color.white());
const DIM = new Color("#9a9ea6");
const ORANGE = new Color("#ff9f1c");
const dayColor = (k) => (dow(k) === 0 ? new Color("#e2553f") : dow(k) === 6 ? new Color("#3a8ee6") : INK);
const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

// 날짜 숫자. 고정 크기 칸 안에 여백(spacer)을 넣으면 아이폰에서 숫자가 잘려서,
// 오늘(동그라미)만 고정 크기로 두고 나머지는 글자만 놓는다. 좁아도 줄여서라도 다 보이게 한다.
function dayNumber(parent, k, cal, fontSize, circle) {
  const line = parent.addStack();
  line.addSpacer();
  const label = String(Number(k.slice(8)));
  let t;
  if (k === cal.today) {
    const n = line.addStack();
    n.size = new Size(circle, circle);
    n.backgroundColor = ORANGE;
    n.cornerRadius = circle / 2;
    n.centerAlignContent();
    t = n.addText(label);
    t.font = Font.boldSystemFont(fontSize);
    t.textColor = Color.white();
  } else {
    t = line.addText(label);
    t.font = Font.systemFont(fontSize);
    // 공휴일은 일요일처럼 빨간 숫자
    t.textColor = cal.holidays && cal.holidays[k] ? new Color("#e2553f") : dayColor(k);
    if (!k.startsWith(cal.month)) t.textOpacity = 0.35;
  }
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.5;
  line.addSpacer();
}

const LINE = Color.dynamic(new Color("#e5e5ea"), new Color("#3a3a3c"));
/** 주 사이 구분선 */
function hline(parent, width) {
  const l = parent.addStack();
  l.size = new Size(width, 0.5);
  l.backgroundColor = LINE;
}

function bars(cell, items, width, maxBars, fontSize, barH) {
  const shown = items.length > maxBars ? items.slice(0, Math.max(0, maxBars - 1)) : items;
  for (const it of shown) {
    const bar = cell.addStack();
    bar.size = new Size(width, barH);
    bar.setPadding(0, 2, 0, 1);
    bar.centerAlignContent();
    const t = bar.addText(it.t);
    t.font = Font.systemFont(fontSize);
    t.lineLimit = 1;
    if (it.mark) {
      t.textColor = new Color(it.c);
    } else {
      bar.backgroundColor = new Color(it.c);
      bar.cornerRadius = 2;
      t.textColor = Color.white();
    }
    bar.addSpacer();
    cell.addSpacer(1);
  }
  if (items.length > shown.length) {
    const more = cell.addText("+" + (items.length - shown.length));
    more.font = Font.systemFont(fontSize - 1);
    more.textColor = DIM;
  }
}

function weekdayRow(w, cw, fontSize) {
  const row = w.addStack();
  for (let i = 0; i < 7; i++) {
    const c = row.addStack();
    c.size = new Size(cw, fontSize + 4);
    c.addSpacer();
    const t = c.addText(WEEK[i]);
    t.font = Font.mediumSystemFont(fontSize);
    t.textColor = i === 0 ? new Color("#e2553f") : i === 6 ? new Color("#3a8ee6") : DIM;
    c.addSpacer();
  }
}

/** "12월", 올해가 아니면 "2027년 1월" */
function monthTitle(cal) {
  const m = Number(cal.month.slice(5)) + "월";
  return cal.month.slice(0, 4) === cal.today.slice(0, 4) ? m : Number(cal.month.slice(0, 4)) + "년 " + m;
}

function title(w, text, fontSize) {
  const t = w.addText(text);
  t.font = Font.boldSystemFont(fontSize);
  t.textColor = INK;
}

/** 큰 위젯: 한 달 */
function drawMonth(w, cal, size) {
  const pad = 8;
  w.setPadding(pad + 2, pad, pad, pad);
  const cw = Math.floor((size.width - pad * 2) / 7);
  const first = cal.month + "-01";
  const last = new Date(Date.UTC(Number(cal.month.slice(0, 4)), Number(cal.month.slice(5)), 0)).getUTCDate();
  const rows = Math.ceil((dow(first) + last) / 7);
  title(w, monthTitle(cal), 15);
  w.addSpacer(4);
  weekdayRow(w, cw, 9);
  const rowH = Math.floor((size.height - pad * 2 - 2 - 22 - 13 - rows) / rows);
  const maxBars = Math.max(0, Math.floor((rowH - 22) / 11));
  for (let r = 0; r < rows; r++) {
    hline(w, cw * 7);
    const row = w.addStack();
    for (let c = 0; c < 7; c++) {
      const k = addDays(cal.from, r * 7 + c);
      const cell = row.addStack();
      cell.layoutVertically();
      cell.size = new Size(cw, rowH);
      cell.setPadding(2, 1, 0, 1);
      dayNumber(cell, k, cal, 11, 19);
      cell.addSpacer(1);
      bars(cell, cal.days[k] || [], cw - 2, maxBars, 8, 10);
      cell.addSpacer();
    }
  }
}

/** 중간 위젯: 이번 주 */
function drawWeek(w, cal, size) {
  const pad = 10;
  w.setPadding(pad, pad - 2, pad, pad - 2);
  const cw = Math.floor((size.width - (pad - 2) * 2) / 7);
  const start = addDays(cal.today, -dow(cal.today));
  const end = addDays(start, 6);
  title(w, Number(start.slice(5, 7)) + "월 " + Number(start.slice(8)) + "일 ~ " + (start.slice(5, 7) === end.slice(5, 7) ? "" : Number(end.slice(5, 7)) + "월 ") + Number(end.slice(8)) + "일", 13);
  w.addSpacer(4);
  weekdayRow(w, cw, 9);
  hline(w, cw * 7);
  w.addSpacer(3);
  const colH = size.height - pad * 2 - 18 - 13 - 8;
  const maxBars = Math.max(0, Math.floor((colH - 28) / 13));
  const row = w.addStack();
  for (let i = 0; i < 7; i++) {
    const k = addDays(start, i);
    const cell = row.addStack();
    cell.layoutVertically();
    cell.size = new Size(cw, colH);
    cell.setPadding(1, 1, 0, 1);
    dayNumber(cell, k, cal, 14, 24);
    cell.addSpacer(2);
    bars(cell, cal.days[k] || [], cw - 2, maxBars, 9, 12);
    cell.addSpacer();
  }
}

/** 작은 위젯: 작은 달력(일정이 있는 날은 점) */
function drawMini(w, cal, size) {
  const pad = 10;
  w.setPadding(pad, pad - 2, pad - 2, pad - 2);
  const cw = Math.floor((size.width - (pad - 2) * 2) / 7);
  const first = cal.month + "-01";
  const last = new Date(Date.UTC(Number(cal.month.slice(0, 4)), Number(cal.month.slice(5)), 0)).getUTCDate();
  const rows = Math.ceil((dow(first) + last) / 7);
  const head = w.addText(monthTitle(cal));
  head.font = Font.boldSystemFont(12);
  head.textColor = ORANGE;
  w.addSpacer(2);
  weekdayRow(w, cw, 7);
  const rowH = Math.floor((size.height - pad * 2 - 16 - 11) / rows);
  for (let r = 0; r < rows; r++) {
    const row = w.addStack();
    for (let c = 0; c < 7; c++) {
      const k = addDays(cal.from, r * 7 + c);
      const cell = row.addStack();
      cell.layoutVertically();
      cell.size = new Size(cw, rowH);
      dayNumber(cell, k, cal, 8, 14);
      const dotLine = cell.addStack();
      dotLine.addSpacer();
      const dot = dotLine.addStack();
      dot.size = new Size(3, 3);
      dot.cornerRadius = 1.5;
      if ((cal.days[k] || []).length && k.startsWith(cal.month)) dot.backgroundColor = ORANGE;
      dotLine.addSpacer();
    }
  }
}

async function buildCalendarWidget(familyOverride) {
  let cal = null;
  try {
    const req = new Request(API + "&view=cal" + (offset ? "&offset=" + offset : ""));
    req.timeoutInterval = 10;
    cal = await req.loadJSON();
  } catch (e) {}
  const family = familyOverride || config.widgetFamily || "systemLarge";
  const w = new ListWidget();
  w.url = APP;
  w.backgroundColor = BG;
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);
  if (!cal || !cal.days) {
    const t = w.addText(cal && cal.error ? "위젯 주소를 다시 복사해주세요" : "불러오지 못했어요");
    t.font = Font.systemFont(12);
    t.textColor = DIM;
  } else if (family.startsWith("accessory")) {
    const t = w.addText("달력은 홈 화면 위젯으로 써주세요");
    t.font = Font.systemFont(12);
  } else {
    const size = widgetSize(family);
    // 중간 위젯은 '이번 주'라서, 지난달·다음달이면 그 달 작은 달력으로 그린다.
    if (family === "systemSmall" || (family === "systemMedium" && offset)) drawMini(w, cal, size);
    else if (family === "systemMedium") drawWeek(w, cal, size);
    else drawMonth(w, cal, size);
  }
  return w;
}

// ▶로 직접 실행했을 때: 무엇을 볼지 고른다(위젯에 보이는 내용은 위젯 편집의 Parameter가 정한다).
async function pickInApp() {
  const a = new Alert();
  a.title = "종수진♥️ 위젯 · 스크립트 " + VERSION;
  a.message = "홈 화면·잠금화면 위젯에 무엇이 보일지는 위젯을 길게 눌러 '위젯 편집'의 Parameter로 정해요. (달력: calendar 또는 달력)";
  a.addAction("☑️ 할일 체크 목록");
  a.addAction("◎ 습관 체크 목록");
  a.addAction("📅 달력 미리보기 · 큰 위젯(한 달)");
  a.addAction("📅 달력 미리보기 · 중간 위젯(이번 주)");
  a.addAction("📅 달력 미리보기 · 지난달");
  a.addAction("📅 달력 미리보기 · 다음달");
  a.addCancelAction("닫기");
  return await a.presentSheet();
}

if (config.runsInWidget) {
  if (isCalendar) Script.setWidget(await buildCalendarWidget());
  else await buildWidget();
} else if (query.mode) {
  // 할일·습관 위젯을 눌러서 열렸을 때
  if (isCalendar) await (await buildCalendarWidget("systemLarge")).presentLarge();
  else await showChecklist();
} else {
  const pick = await pickInApp();
  if (pick === 0 || pick === 1) {
    mode = pick === 0 ? "todo" : "habit";
    await showChecklist();
  } else if (pick === 2) await (await buildCalendarWidget("systemLarge")).presentLarge();
  else if (pick === 3) await (await buildCalendarWidget("systemMedium")).presentMedium();
  else if (pick === 4 || pick === 5) {
    offset = pick === 4 ? -1 : 1;
    await (await buildCalendarWidget("systemLarge")).presentLarge();
  }
}
Script.complete();
`;
}
