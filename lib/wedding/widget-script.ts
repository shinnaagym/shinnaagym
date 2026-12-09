// 아이폰 위젯(Scriptable) 스크립트 생성 — 순수 함수(테스트 가능).

/**
 * 아이폰 잠금화면/홈 화면 위젯용 Scriptable 스크립트.
 * 웹앱은 직접 위젯을 만들 수 없어서, 무료 앱 Scriptable이 개인 비밀 주소(/api/wedding/widget?t=)
 * 에서 오늘 할일·습관을 읽어와 위젯으로 그린다. 위젯을 누르면 Scriptable에서 같은 스크립트가 실행되며
 * 눌러서 체크하는 목록(UITable)이 열린다.
 */
export function widgetScript(origin: string, token: string): string {
  const api = JSON.stringify(`${origin}/api/wedding/widget?t=${token}`);
  const app = JSON.stringify(`${origin}/wedding/calendar`);
  return `// 종수진♥️ 오늘 할일·습관 위젯 (Scriptable)
// 위젯 편집 > Parameter: todo(할일, 기본) / habit(습관) / all(둘 다)
// 위젯을 누르면 체크 목록이 열려서, 항목을 눌러 바로 체크할 수 있어요.
const API = ${api};
const APP = ${app};
const query = args.queryParameters || {};
const mode = String(query.mode || args.widgetParameter || "todo").trim();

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

  const items = itemsOf(data);
  // 아직 안 한 것을 위로
  items.sort((a, b) => Number(a.done) - Number(b.done));
  const max = lock ? 3 : family === "systemLarge" ? 12 : 5;
  const size = lock ? 13 : 14;

  if (!data || !data.todos) {
    const t = w.addText(errorText(data));
    t.font = Font.systemFont(12);
    t.textColor = dim;
  } else if (items.length === 0) {
    const t = w.addText(emptyText);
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
    const h = head.addText(label, "눌러서 체크해요");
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

if (config.runsInWidget) await buildWidget();
else await showChecklist();
Script.complete();
`;
}
