import { test } from "node:test";
import assert from "node:assert/strict";
import { widgetScript } from "./widget-script.ts";

/** Scriptable API를 흉내 내서 스크립트를 실제로 돌려보고, 위젯에 그려진 글자를 모은다. */
async function render(json: unknown, param: string | null, family: string | null = "accessoryRectangular", runsInWidget = true) {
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
    async presentMedium() {
      texts.push("<presentMedium>");
    },
  });
  const made: { url?: string }[] = [];
  class ListWidget {
    url = "";
    constructor() {
      Object.assign(this, node());
      made.push(this);
    }
  }
  const env = {
    args: { widgetParameter: param },
    config: { widgetFamily: family, runsInWidget },
    Request: class {
      timeoutInterval = 0;
      async loadJSON() {
        if (json instanceof Error) throw json;
        return json;
      }
    },
    ListWidget,
    Color: Object.assign(class {}, { white: () => ({}) }),
    Font: { systemFont: () => ({}), boldSystemFont: () => ({}) },
    Size: class {},
    SFSymbol: { named: (n: string) => (symbols.push(n), { image: {} }) },
    Script: { setWidget() {}, complete() {} },
  };
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
  const run = new AsyncFunction(...Object.keys(env), widgetScript("https://x.test", "TOKEN_abc-123"));
  await run(...Object.values(env));
  return { texts, symbols, url: made[0]?.url };
}

const data = {
  date: "2026-12-09",
  todos: [
    { title: "지피티 식단 사진", done: false },
    { title: "수지니 필라이즈", done: true },
    { title: "가다실", done: false },
  ],
  habits: [{ title: "발음 연습", done: false }],
};

test("잠금화면: 할일만, 안 한 것 먼저", async () => {
  const r = await render(data, null);
  assert.deepEqual(r.texts, ["지피티 식단 사진", "가다실", "수지니 필라이즈"]);
  assert.deepEqual(r.symbols, ["square", "square", "checkmark.square.fill"]);
  assert.equal(r.url, "https://x.test/wedding/calendar?v=todo");
});

test("all: 넘치면 '+N개 더'", async () => {
  const r = await render(data, "all");
  assert.deepEqual(r.texts, ["지피티 식단 사진", "가다실", "+ 2개 더"]);
});

test("habit / 빈 목록 / 오류", async () => {
  assert.deepEqual((await render(data, "habit")).texts, ["발음 연습"]);
  assert.deepEqual((await render({ ...data, todos: [] }, "todo")).texts, ["오늘 할일 없음 🎉"]);
  assert.deepEqual((await render({ error: "x" }, null)).texts, ["위젯 주소를 다시 복사해주세요"]);
  assert.deepEqual((await render(new Error("offline"), null)).texts, ["불러오지 못했어요"]);
});

test("홈 화면 위젯에는 제목이 붙는다", async () => {
  const r = await render(data, null, "systemSmall");
  assert.equal(r.texts[0], "오늘 할일");
});

test("Scriptable 앱 안에서 실행: 흰 바탕 미리보기(제목 포함)로 보여준다", async () => {
  const r = await render(data, null, null, false);
  assert.equal(r.texts[0], "오늘 할일");
  assert.equal(r.texts.at(-1), "<presentMedium>");
});
