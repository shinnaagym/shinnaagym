import { test } from "node:test";
import assert from "node:assert/strict";
import { widgetScript } from "./widget-script.ts";

type Item = { id: number; title: string; done: boolean };
type Data = { date: string; todos: Item[]; habits: Item[] } | { error: string } | Error;

/**
 * Scriptable API를 흉내 내서 스크립트를 실제로 돌려본다.
 * 위젯이면 그려진 글자를, 앱 안이면 체크 목록(UITable)의 줄들을 모은다.
 */
async function run(opts: {
  data: Data;
  param?: string | null;
  family?: string | null;
  inWidget?: boolean;
  query?: Record<string, string>;
  /** 앱 안 목록이 뜬 뒤, 이 제목의 줄을 누른다 */
  tap?: string;
}) {
  const { param = null, family = "accessoryRectangular", inWidget = true, query = {} } = opts;
  let server = opts.data;
  const posts: unknown[] = [];
  const texts: string[] = [];
  const symbols: string[] = [];
  const node = () => ({
    addText(t: string) {
      texts.push(t);
      return {};
    },
    addImage() {
      return {};
    },
    addSpacer() {},
    addStack() {
      return node();
    },
    centerAlignContent() {},
    setPadding() {},
  });
  const made: { url?: string }[] = [];
  class ListWidget {
    url = "";
    constructor() {
      Object.assign(this, node());
      made.push(this);
    }
  }
  type Row = { cells: string[]; onSelect?: () => Promise<void> | void; isHeader?: boolean };
  let tableRows: Row[] = [];
  let presented = false;
  class UITableRow {
    cells: string[] = [];
    onSelect?: () => void;
    addText(title: string) {
      this.cells.push(title);
      return {};
    }
    addImage() {
      this.cells.push("[img]");
      return {};
    }
  }
  class UITable {
    rows: Row[] = [];
    addRow(r: Row) {
      this.rows.push(r);
    }
    removeAllRows() {
      this.rows = [];
    }
    reload() {
      tableRows = this.rows;
    }
    async present() {
      presented = true;
      tableRows = this.rows;
    }
  }
  const env = {
    args: { widgetParameter: param, queryParameters: query },
    config: { widgetFamily: family, runsInWidget: inWidget },
    Request: class {
      method = "GET";
      body = "";
      timeoutInterval = 0;
      headers = {};
      async loadJSON() {
        if (this.method === "POST") {
          const b = JSON.parse(this.body);
          posts.push(b);
          if (!(server instanceof Error) && "todos" in server) {
            const list = b.kind === "todo" ? server.todos : server.habits;
            server = { ...server, [b.kind === "todo" ? "todos" : "habits"]: list.map((x) => (x.id === b.id ? { ...x, done: b.done } : x)) };
          }
        }
        if (server instanceof Error) throw server;
        return structuredClone(server);
      }
    },
    ListWidget,
    UITable,
    UITableRow,
    Safari: { open() {} },
    Color: Object.assign(class {}, { white: () => ({}), gray: () => ({}) }),
    Font: { systemFont: () => ({}), boldSystemFont: () => ({}) },
    Size: class {},
    SFSymbol: { named: (n: string) => (symbols.push(n), { image: {} }) },
    Script: { setWidget() {}, complete() {}, name: () => "할일 위젯" },
  };
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
  await new AsyncFunction(...Object.keys(env), widgetScript("https://x.test", "TOKEN_abc-123"))(...Object.values(env));
  if (opts.tap) {
    const row = tableRows.find((r) => r.cells.includes(opts.tap!));
    assert.ok(row?.onSelect, `줄 '${opts.tap}'을 누를 수 없음`);
    await row.onSelect();
  }
  const list = tableRows.filter((r) => !r.isHeader).map((r) => r.cells.join(" "));
  return { texts, symbols, url: made[0]?.url, presented, list, posts };
}

const data = {
  date: "2026-12-09",
  todos: [
    { id: 1, title: "지피티 식단 사진", done: false },
    { id: 2, title: "수지니 필라이즈", done: true },
    { id: 3, title: "가다실", done: false },
  ],
  habits: [{ id: 9, title: "발음 연습", done: false }],
};

test("잠금화면: 할일만, 안 한 것 먼저, 누르면 체크 목록을 여는 주소", async () => {
  const r = await run({ data });
  assert.deepEqual(r.texts, ["지피티 식단 사진", "가다실", "수지니 필라이즈"]);
  assert.deepEqual(r.symbols, ["square", "square", "checkmark.square.fill"]);
  assert.equal(r.url, "scriptable:///run/%ED%95%A0%EC%9D%BC%20%EC%9C%84%EC%A0%AF?mode=todo");
});

test("all: 넘치면 '+N개 더'", async () => {
  const r = await run({ data, param: "all" });
  assert.deepEqual(r.texts, ["지피티 식단 사진", "가다실", "+ 2개 더"]);
  assert.equal(r.url?.endsWith("?mode=all"), true);
});

test("위젯: habit / 빈 목록 / 오류", async () => {
  assert.deepEqual((await run({ data, param: "habit" })).texts, ["발음 연습"]);
  assert.deepEqual((await run({ data: { ...data, todos: [] } })).texts, ["오늘 할일 없음 🎉"]);
  assert.deepEqual((await run({ data: { error: "x" } })).texts, ["위젯 주소를 다시 복사해주세요"]);
  assert.deepEqual((await run({ data: new Error("offline") })).texts, ["불러오지 못했어요"]);
});

test("홈 화면 위젯에는 제목이 붙는다", async () => {
  const r = await run({ data, family: "systemSmall" });
  assert.equal(r.texts[0], "오늘 할일");
});

test("앱 안(위젯을 눌러 열림): 체크 목록을 띄운다", async () => {
  const r = await run({ data, inWidget: false, family: null, query: { mode: "todo" } });
  assert.equal(r.presented, true);
  assert.deepEqual(r.list, ["[img] 지피티 식단 사진", "[img] 수지니 필라이즈", "[img] 가다실", "앱에서 열기 ›"]);
});

test("앱 안: 항목을 누르면 서버에 체크를 보내고 목록이 바뀐다", async () => {
  const r = await run({ data, inWidget: false, family: null, query: { mode: "all" }, tap: "가다실" });
  assert.deepEqual(r.posts, [{ kind: "todo", id: 3, done: true }]);
  // 마지막 줄 모양: 가다실이 체크됨
  assert.equal(r.symbols.slice(-4).join(","), "square,checkmark.square.fill,checkmark.square.fill,circle");
  const undo = await run({ data, inWidget: false, family: null, query: { mode: "todo" }, tap: "수지니 필라이즈" });
  assert.deepEqual(undo.posts, [{ kind: "todo", id: 2, done: false }]);
});

test("앱 안: 습관도 체크된다(위젯 Parameter 대신 주소의 mode를 따른다)", async () => {
  const r = await run({ data, param: null, inWidget: false, family: null, query: { mode: "habit" }, tap: "발음 연습" });
  assert.deepEqual(r.posts, [{ kind: "habit", id: 9, done: true }]);
  assert.equal(r.symbols.at(-1), "checkmark.circle.fill");
});
