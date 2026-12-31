import { test } from "node:test";
import assert from "node:assert/strict";
import { buildYear, livingAllowances, monthSummary } from "./summary.ts";
import type { WeddingFixedCost } from "./types.ts";

const fx = (amount: number, startMonth: string | null, ownerId: number | null = null): WeddingFixedCost => ({
  id: 1, ownerId, name: "f", category: "기타", amount, payDay: null, active: true, startMonth, memo: "",
});

test("monthSummary counts invest/saving and respects fixed start month", () => {
  const members = [{ id: 1, name: "a", color: "#000000", isOwner: true }];
  const s = monthSummary(
    "2026-12",
    members,
    [{ id: 1, memberId: 1, month: "2026-12", label: "월급", amount: 1000 }],
    [fx(100, "2026-12", 1), fx(50, "2027-01")],
    [{ id: 1, spentOn: "2026-12-01", ownerId: null, category: "식비", amount: 200, memo: "" }],
    [
      { id: 1, spentOn: "2026-12-05", startOn: "2026-12-05", repeat: "none", repeatEnd: null, ownerId: 1, kind: "invest", name: "주식", amount: 300, memo: "" },
      { id: 2, spentOn: "2026-12-05", startOn: "2026-12-05", repeat: "none", repeatEnd: null, ownerId: null, kind: "saving", name: "적금", amount: 150, memo: "" },
    ],
  );
  assert.deepEqual(s.total, { income: 1000, fixed: 100, spent: 200, invest: 300, saving: 150, repay: 0, transfer: 0, left: 250 });
  assert.equal(s.perMember[0].bucket.left, 600);
});

test("buildYear adds fixed from start month through current month, plus future months with data", () => {
  const rows = ["2026-10", "2026-11", "2026-12", "2027-01", "2027-02"].map((month) => ({
    month, income: 0, spent: 0, invest: 0, saving: 0, repay: 0, hasData: month === "2027-02",
  }));
  const { months, total } = buildYear(rows, [fx(100, "2026-11")], "2026-12");
  assert.deepEqual(months.map((m) => m.fixed), [0, 100, 100, 0, 100]);
  assert.deepEqual(months.map((m) => m.hasData), [false, true, true, false, true]);
  assert.equal(total.fixed, 300);
});

test("데이트 통장 입금은 각자의 고정비, 생활비 지출은 합계에 다시 넣지 않는다", () => {
  const members = [
    { id: 1, name: "a", color: "#000000", isOwner: true },
    { id: 2, name: "b", color: "#000000", isOwner: false },
  ];
  const dep = (ownerId: number, amount: number): WeddingFixedCost => ({ ...fx(amount, "2026-11", ownerId), category: "데이트 통장" });
  const liv = (ownerId: number): WeddingFixedCost => ({ ...fx(200000, "2026-12", ownerId), category: "생활비" });
  const ex = (id: number, ownerId: number, category: string, amount: number) => ({ id, spentOn: "2026-12-03", ownerId, category, amount, memo: "" });
  const fixed = [dep(1, 450000), dep(2, 250000), liv(1), liv(2)];
  const expenses = [ex(1, 1, "생활비", 30000), ex(2, 1, "생활비", 12000), ex(3, 2, "식비", 9000)];
  const s = monthSummary(
    "2026-12",
    members,
    [{ id: 1, memberId: 1, month: "2026-12", label: "월급", amount: 3000000 }],
    fixed,
    expenses,
    [],
  );
  assert.equal(s.perMember[0].bucket.fixed, 650000);
  assert.equal(s.perMember[0].bucket.spent, 0);
  assert.equal(s.perMember[0].bucket.left, 3000000 - 650000);
  assert.equal(s.total.fixed, 1100000);
  assert.equal(s.total.spent, 9000);
  assert.deepEqual(s.byCategory, [{ category: "식비", amount: 9000 }]);
  const l = livingAllowances("2026-12", members, fixed, expenses);
  assert.deepEqual(l.map((x) => [x.member.id, x.fixed.amount, x.spent, x.left, x.items.length]), [
    [1, 200000, 42000, 158000, 2],
    [2, 200000, 0, 200000, 0],
  ]);
  // 생활비를 정하기 전 달에는 카드가 없다
  assert.equal(livingAllowances("2026-11", members, fixed, expenses).length, 0);
});

test("상환 입금은 갚는 사람의 나간 돈(상환)으로 센다", () => {
  const members = [{ id: 1, name: "a", color: "#000000", isOwner: true }];
  const s = monthSummary(
    "2027-01",
    members,
    [{ id: 1, memberId: 1, month: "2027-01", label: "월급", amount: 5000000 }],
    [],
    [],
    [],
    [{ ownerId: 1, amount: 3000000 }],
  );
  assert.equal(s.perMember[0].bucket.repay, 3000000);
  assert.equal(s.perMember[0].bucket.left, 2000000);
  assert.equal(s.total.repay, 3000000);
  assert.equal(s.total.left, 2000000);
});
