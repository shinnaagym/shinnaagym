import { test } from "node:test";
import assert from "node:assert/strict";
import { runWidgetScript as run, type MockNode } from "./scriptable-mock.ts";

const data = {
  date: "2026-12-09",
  todos: [
    { id: 1, title: "지피티 식단 사진", done: false },
    { id: 2, title: "수지니 필라이즈", done: true },
    { id: 3, title: "가다실", done: false },
  ],
  habits: [{ id: 9, title: "발음 연습", done: false }],
};

const app = { inWidget: false, family: null };

test("잠금화면: 할일만, 체크한 항목은 빼고, 누르면 체크 목록을 여는 주소", async () => {
  const r = await run({ data });
  assert.deepEqual(r.texts, ["지피티 식단 사진", "가다실"]);
  assert.deepEqual(r.symbols, ["square", "square"]);
  assert.equal(r.url, "scriptable:///run/%ED%95%A0%EC%9D%BC%20%EC%9C%84%EC%A0%AF?mode=todo");
});

test("all: 넘치면 '+N개 더'(체크한 항목은 세지 않음)", async () => {
  const r = await run({ data, param: "all" });
  assert.deepEqual(r.texts, ["지피티 식단 사진", "가다실", "발음 연습"]);
  const more = await run({ data: { ...data, todos: [...data.todos, { id: 4, title: "택배", done: false }] }, param: "all" });
  assert.deepEqual(more.texts, ["지피티 식단 사진", "가다실", "+ 2개 더"]);
  assert.equal(r.url?.endsWith("?mode=all"), true);
});

test("위젯: habit / 빈 목록 / 오류", async () => {
  assert.deepEqual((await run({ data, param: "habit" })).texts, ["발음 연습"]);
  const allDone = { ...data, todos: data.todos.map((t) => ({ ...t, done: true })) };
  assert.deepEqual((await run({ data: allDone })).texts, ["오늘 할일 다 했어요 🎉"]);
  assert.deepEqual((await run({ data: { ...data, todos: [] } })).texts, ["오늘 할일 없음 🎉"]);
  assert.deepEqual((await run({ data: { error: "x" } })).texts, ["위젯 주소를 다시 복사해주세요"]);
  assert.deepEqual((await run({ data: new Error("offline") })).texts, ["불러오지 못했어요"]);
});

test("홈 화면 할일 위젯에는 제목이 붙는다", async () => {
  const r = await run({ data, param: "todo", family: "systemSmall" });
  assert.equal(r.texts[0], "오늘 할일");
});

test("앱 안(위젯을 눌러 열림): 체크 목록을 띄운다", async () => {
  const r = await run({ data, ...app, query: { mode: "todo" } });
  assert.equal(r.presented, "table");
  assert.deepEqual(r.list, ["[img] 지피티 식단 사진", "[img] 수지니 필라이즈", "[img] 가다실", "앱에서 열기 ›"]);
});

test("앱 안: 항목을 누르면 서버에 체크를 보내고 목록이 바뀐다", async () => {
  const r = await run({ data, ...app, query: { mode: "all" }, tap: "가다실" });
  assert.deepEqual(r.posts, [{ kind: "todo", id: 3, done: true }]);
  assert.equal(r.symbols.slice(-4).join(","), "square,checkmark.square.fill,checkmark.square.fill,circle");
  const undo = await run({ data, ...app, query: { mode: "todo" }, tap: "수지니 필라이즈" });
  assert.deepEqual(undo.posts, [{ kind: "todo", id: 2, done: false }]);
});

test("앱 안: 습관도 체크된다(위젯 Parameter 대신 주소의 mode를 따른다)", async () => {
  const r = await run({ data, ...app, query: { mode: "habit" }, tap: "발음 연습" });
  assert.deepEqual(r.posts, [{ kind: "habit", id: 9, done: true }]);
  assert.equal(r.symbols.at(-1), "checkmark.circle.fill");
});

// ── 홈 화면 달력 ───────────────────────────────────────────────────────────

const cal = {
  today: "2026-12-09",
  month: "2026-12",
  from: "2026-11-29",
  days: {
    "2026-12-11": [{ t: "💕 400일", c: "#ff9f1c", mark: true }],
    "2026-12-13": [{ t: "박지수 결혼식", c: "#7cc8f2" }],
    "2026-12-19": [
      { t: "대구여행", c: "#ffb547" },
      { t: "a", c: "#7cc8f2" },
      { t: "b", c: "#7cc8f2" },
      { t: "c", c: "#7cc8f2" },
      { t: "d", c: "#7cc8f2" },
      { t: "e", c: "#7cc8f2" },
    ],
  },
};

/** 고정 크기(size)가 있는 스택들의 폭·높이 합이 위젯 크기를 넘지 않는지 */
function rows(w: MockNode) {
  return w.children.filter((c) => c.type === "stack" && c.children.some((g) => g.props.size));
}
const sizeOf = (n: MockNode) => n.props.size as { width: number; height: number };

test("달력 큰 위젯: 이번 달 5주, 칸에 일정 표시, 넘치면 +N, 누르면 앱 캘린더", async () => {
  const r = await run({ data, cal, param: "calendar", family: "systemLarge" });
  assert.ok(r.requests.some((u) => u.endsWith("&view=cal")));
  assert.equal(r.url, "webapp://x.test/wedding/calendar");
  assert.equal(r.texts[0], "12월");
  for (const t of ["💕 400일", "박지수 결혼식", "대구여행"]) assert.ok(r.texts.includes(t), t);
  assert.ok(r.texts.some((t) => /^\+\d$/.test(t)), "+N 표시");
  // 12월 2026: 11/29(일)부터 5주 = 35칸(+ 요일 줄 7칸)
  const grid = rows(r.widget);
  assert.equal(grid.length, 1 + 5);
  const totalH = grid.slice(1).reduce((s, row) => s + sizeOf(row.children[0]).height, 0);
  assert.ok(totalH <= 354 - 16, `높이 ${totalH}`);
  for (const row of grid) assert.ok(row.children.reduce((s, c) => s + sizeOf(c).width, 0) <= 338 - 16);
});

test("달력 중간 위젯: 이번 주(일~토)", async () => {
  const r = await run({ data, cal, param: "week", family: "systemMedium" });
  assert.equal(r.texts[0], "12월 6일 ~ 12일");
  assert.ok(r.texts.includes("💕 400일"));
  assert.ok(!r.texts.includes("박지수 결혼식"), "다음 주 일정은 안 보임");
  const week = rows(r.widget).at(-1)!;
  assert.equal(week.children.length, 7);
});

test("달력 작은 위젯: 작은 달력(숫자만)", async () => {
  const r = await run({ data, cal, param: "month", family: "systemSmall" });
  assert.equal(r.texts[0], "12월");
  assert.ok(!r.texts.includes("박지수 결혼식"));
  assert.ok(r.texts.includes("31"));
});

test("달력: 불러오기 실패·주소 오류·잠금화면", async () => {
  assert.deepEqual((await run({ cal: new Error("x"), param: "calendar", family: "systemLarge" })).texts, ["불러오지 못했어요"]);
  assert.deepEqual((await run({ cal: { error: "x" }, param: "calendar", family: "systemLarge" })).texts, [
    "위젯 주소를 다시 복사해주세요",
  ]);
  assert.deepEqual((await run({ cal, param: "calendar" })).texts, ["달력은 홈 화면 위젯으로 써주세요"]);
});

test("▶로 직접 실행: 메뉴(버전 표시)에서 할일 목록·달력 미리보기를 고른다", async () => {
  const menu = await run({ data, cal, ...app });
  assert.equal(menu.alerts.length, 1);
  assert.match(menu.alerts[0].title, /스크립트 v\d+/);
  assert.equal(menu.presented, "");
  const todo = await run({ data, cal, ...app, alertPick: 0 });
  assert.equal(todo.presented, "table");
  assert.ok(todo.list.includes("[img] 가다실"));
  const habit = await run({ data, cal, ...app, alertPick: 1 });
  assert.deepEqual(habit.list, ["[img] 발음 연습", "앱에서 열기 ›"]);
  const month = await run({ data, cal, ...app, alertPick: 2 });
  assert.equal(month.presented, "widget");
  assert.equal(month.texts[0], "12월");
  const week = await run({ data, cal, ...app, alertPick: 3 });
  assert.equal(week.texts[0], "12월 6일 ~ 12일");
});

test("Parameter: 대문자·따옴표·띄어쓰기·한글도 달력으로 알아듣는다", async () => {
  for (const param of ["Calendar", " calendar ", '"calendar"', "CALENDAR", "달력", "캘린더", "Month"]) {
    const r = await run({ data, cal, param, family: "systemLarge" });
    assert.equal(r.texts[0], "12월", param);
  }
  assert.equal((await run({ data, param: "Habit", family: "systemLarge" })).texts[0], "오늘 습관");
  // 비워두면: 홈 화면은 달력, 잠금화면은 할일
  assert.equal((await run({ data, cal, param: "", family: "systemLarge" })).texts[0], "12월");
  assert.equal((await run({ data, cal, family: "systemMedium" })).texts[0], "12월 6일 ~ 12일");
  assert.equal((await run({ data, param: "", family: "accessoryRectangular" })).texts[0], "지피티 식단 사진");
});

test("달력 지난달·다음달: Parameter로 고르고, 서버에 offset을 보낸다", async () => {
  const jan = { ...cal, month: "2027-01", from: "2026-12-27" };
  const next = await run({ data, cal: jan, param: "다음달", family: "systemLarge" });
  assert.ok(next.requests.some((u) => u.endsWith("&view=cal&offset=1")));
  assert.equal(next.texts[0], "2027년 1월");
  const nov = { ...cal, month: "2026-11", from: "2026-11-01" };
  for (const param of ["지난달", "prev", "달력-1", "Calendar -1"]) {
    const r = await run({ data, cal: nov, param, family: "systemLarge" });
    assert.ok(r.requests.some((u) => u.endsWith("&view=cal&offset=-1")), param);
    assert.equal(r.texts[0], "11월", param);
  }
  // 중간 위젯이면 그 달 작은 달력
  const mid = await run({ data, cal: nov, param: "지난달", family: "systemMedium" });
  assert.equal(mid.texts[0], "11월");
  assert.ok(mid.texts.includes("30"));
  // 이번 달은 offset을 붙이지 않는다
  assert.ok((await run({ data, cal, param: "달력", family: "systemLarge" })).requests.some((u) => u.endsWith("&view=cal")));
  // ▶ 메뉴에서 지난달·다음달 미리보기
  const pv = await run({ data, cal: jan, ...app, alertPick: 5 });
  assert.equal(pv.presented, "widget");
  assert.ok(pv.requests.some((u) => u.endsWith("&offset=1")));
});

test("달력: 공휴일 숫자는 빨간색", async () => {
  const r = await run({ data, cal: { ...cal, holidays: { "2026-12-25": "성탄절" } }, param: "calendar", family: "systemLarge" });
  const texts: MockNode[] = [];
  const walk = (n: MockNode) => {
    if (n.type === "text") texts.push(n);
    n.children.forEach(walk);
  };
  walk(r.widget);
  const color = (label: string) => texts.find((t) => (t as unknown as { text: string }).text === label)?.props.textColor;
  assert.notDeepEqual(color("25"), color("24"));
  assert.deepEqual(color("25"), color("27")); // 27일은 일요일
});
