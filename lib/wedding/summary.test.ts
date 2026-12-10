import { test } from "node:test";
import assert from "node:assert/strict";
import { buildYear, dateAccountBalance, monthSummary } from "./summary.ts";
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
  assert.deepEqual(s.total, { income: 1000, fixed: 100, spent: 200, invest: 300, saving: 150, transfer: 0, left: 250 });
  assert.equal(s.perMember[0].bucket.left, 600);
});

test("buildYear adds fixed from start month through current month, plus future months with data", () => {
  const rows = ["2026-10", "2026-11", "2026-12", "2027-01", "2027-02"].map((month) => ({
    month, income: 0, spent: 0, invest: 0, saving: 0, hasData: month === "2027-02",
  }));
  const { months, total } = buildYear(rows, [fx(100, "2026-11")], "2026-12");
  assert.deepEqual(months.map((m) => m.fixed), [0, 100, 100, 0, 100]);
  assert.deepEqual(months.map((m) => m.hasData), [false, true, true, false, true]);
  assert.equal(total.fixed, 300);
});

test("date account deposits are transfers: counted per person and for 우리, not in combined totals", () => {
  const members = [
    { id: 1, name: "a", color: "#000000", isOwner: true },
    { id: 2, name: "b", color: "#000000", isOwner: false },
  ];
  const dep = (ownerId: number): WeddingFixedCost => ({ ...fx(500000, "2026-11", ownerId), category: "데이트 통장" });
  const s = monthSummary(
    "2026-12",
    members,
    [
      { id: 1, memberId: 1, month: "2026-12", label: "월급", amount: 3000000 },
      { id: 2, memberId: 2, month: "2026-12", label: "월급", amount: 3000000 },
    ],
    [dep(1), dep(2)],
    [{ id: 1, spentOn: "2026-12-01", ownerId: null, category: "데이트", amount: 300000, memo: "" }],
    [{ id: 1, spentOn: "2026-12-05", startOn: "2026-12-05", repeat: "none", repeatEnd: null, ownerId: null, kind: "saving", name: "결혼자금", amount: 500000, memo: "" }],
  );
  assert.equal(s.perMember[0].bucket.left, 2500000);
  assert.equal(s.shared.transfer, 1000000);
  assert.equal(s.shared.left, 200000);
  assert.equal(s.total.fixed, 0);
  assert.equal(s.total.left, 6000000 - 300000 - 500000);
  const acc = dateAccountBalance([dep(1), dep(2), fx(650000, "2026-11")], 800000, "2026-12", s.shared);
  assert.deepEqual(acc, { deposited: 2000000, spent: 800000, balance: 1200000, monthLeft: 200000 });
});
