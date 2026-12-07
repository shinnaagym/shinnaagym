// 월별 가계부 요약 계산(순수 함수).
import type { WeddingExpense, WeddingFixedCost, WeddingIncome, WeddingMember } from "./types";

export interface Bucket {
  income: number;
  fixed: number;
  spent: number;
  left: number;
}

export interface MonthSummary {
  perMember: Array<{ member: WeddingMember; bucket: Bucket }>;
  shared: Bucket; // "우리" 공동 고정비/지출(수입 없음)
  total: Bucket;
  byCategory: Array<{ category: string; amount: number }>;
}

const empty = (): Bucket => ({ income: 0, fixed: 0, spent: 0, left: 0 });

export function monthSummary(
  members: WeddingMember[],
  incomes: WeddingIncome[],
  fixed: WeddingFixedCost[],
  expenses: WeddingExpense[],
): MonthSummary {
  const map = new Map<number | null, Bucket>();
  map.set(null, empty());
  for (const m of members) map.set(m.id, empty());
  const get = (id: number | null) => map.get(id) ?? map.get(null)!;

  for (const i of incomes) get(i.memberId).income += i.amount;
  for (const f of fixed) if (f.active) get(f.ownerId).fixed += f.amount;
  const cats = new Map<string, number>();
  for (const e of expenses) {
    get(e.ownerId).spent += e.amount;
    cats.set(e.category, (cats.get(e.category) ?? 0) + e.amount);
  }

  const total = empty();
  for (const b of map.values()) {
    b.left = b.income - b.fixed - b.spent;
    total.income += b.income;
    total.fixed += b.fixed;
    total.spent += b.spent;
  }
  total.left = total.income - total.fixed - total.spent;

  return {
    perMember: members.map((m) => ({ member: m, bucket: map.get(m.id)! })),
    shared: map.get(null)!,
    total,
    byCategory: [...cats.entries()]
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount),
  };
}
