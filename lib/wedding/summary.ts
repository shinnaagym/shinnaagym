// 월별/연간 가계부 요약 계산(순수 함수).
import type { WeddingExpense, WeddingFixedCost, WeddingIncome, WeddingMember, WeddingSaving } from "./types";

export interface Bucket {
  income: number;
  fixed: number;
  spent: number;
  invest: number;
  saving: number;
  left: number;
}

export interface MonthSummary {
  perMember: Array<{ member: WeddingMember; bucket: Bucket }>;
  shared: Bucket; // "우리" 공동 고정비/지출/투자(수입 없음)
  total: Bucket;
  byCategory: Array<{ category: string; amount: number }>;
}

export const emptyBucket = (): Bucket => ({ income: 0, fixed: 0, spent: 0, invest: 0, saving: 0, left: 0 });

/** 그 달에 반영되는 고정비인지: 사용 중이고, 시작 월이 없거나 그 달 이전. */
export function fixedApplies(f: WeddingFixedCost, month: string): boolean {
  return f.active && (!f.startMonth || f.startMonth <= month);
}

export function outflow(b: Pick<Bucket, "fixed" | "spent" | "invest" | "saving">): number {
  return b.fixed + b.spent + b.invest + b.saving;
}

export function monthSummary(
  month: string,
  members: WeddingMember[],
  incomes: WeddingIncome[],
  fixed: WeddingFixedCost[],
  expenses: WeddingExpense[],
  savings: WeddingSaving[],
): MonthSummary {
  const map = new Map<number | null, Bucket>();
  map.set(null, emptyBucket());
  for (const m of members) map.set(m.id, emptyBucket());
  const get = (id: number | null) => map.get(id) ?? map.get(null)!;

  for (const i of incomes) get(i.memberId).income += i.amount;
  for (const f of fixed) if (fixedApplies(f, month)) get(f.ownerId).fixed += f.amount;
  const cats = new Map<string, number>();
  for (const e of expenses) {
    get(e.ownerId).spent += e.amount;
    cats.set(e.category, (cats.get(e.category) ?? 0) + e.amount);
  }
  for (const s of savings) get(s.ownerId)[s.kind] += s.amount;

  const total = emptyBucket();
  for (const b of map.values()) {
    b.left = b.income - outflow(b);
    total.income += b.income;
    total.fixed += b.fixed;
    total.spent += b.spent;
    total.invest += b.invest;
    total.saving += b.saving;
  }
  total.left = total.income - outflow(total);

  return {
    perMember: members.map((m) => ({ member: m, bucket: map.get(m.id)! })),
    shared: map.get(null)!,
    total,
    byCategory: [...cats.entries()]
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount),
  };
}

export interface YearMonth extends Bucket {
  month: string;
  hasData: boolean;
}

/** 월별 합계 행에 그 달 고정비를 더해 연간 보기용 데이터로 만든다. */
export function buildYear(
  rows: Array<{ month: string; income: number; spent: number; invest: number; saving: number; hasData: boolean }>,
  fixed: WeddingFixedCost[],
  currentMonth: string,
): { months: YearMonth[]; total: Bucket } {
  const total = emptyBucket();
  const months = rows.map((r) => {
    // 고정비는 기록이 있는 달, 또는 이번 달까지의 지난 달에만 잡는다(미래 달은 기록이 생기면 반영).
    const counted = r.hasData || r.month <= currentMonth;
    const fixedSum = counted ? fixed.filter((f) => fixedApplies(f, r.month)).reduce((s, f) => s + f.amount, 0) : 0;
    const m: YearMonth = { ...r, fixed: fixedSum, left: 0, hasData: r.hasData || fixedSum > 0 };
    m.left = m.income - outflow(m);
    total.income += m.income;
    total.fixed += m.fixed;
    total.spent += m.spent;
    total.invest += m.invest;
    total.saving += m.saving;
    return m;
  });
  total.left = total.income - outflow(total);
  return { months, total };
}
