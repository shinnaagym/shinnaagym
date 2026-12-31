// 월별/연간 가계부 요약 계산(순수 함수).
import {
  DATE_ACCOUNT_CATEGORY,
  LIVING_CATEGORY,
  type WeddingExpense,
  type WeddingFixedCost,
  type WeddingIncome,
  type WeddingMember,
  type WeddingSaving,
} from "./types.ts";

export interface Bucket {
  income: number;
  fixed: number;
  spent: number;
  invest: number;
  saving: number;
  /** 갚을 돈(상환 탭)에 보낸 돈 */
  repay: number;
  /** (예전 데이트 통장 이동액 — 지금은 늘 0. 데이트 통장 입금은 각자 고정비로 센다) */
  transfer: number;
  left: number;
}

export interface MonthSummary {
  perMember: Array<{ member: WeddingMember; bucket: Bucket }>;
  shared: Bucket; // "우리"(공동)로 적은 고정비·지출·투자·적금
  total: Bucket;
  byCategory: Array<{ category: string; amount: number }>;
}

export const emptyBucket = (): Bucket => ({ income: 0, fixed: 0, spent: 0, invest: 0, saving: 0, repay: 0, transfer: 0, left: 0 });

/** 각자 → 데이트 통장 매달 입금(각자의 고정비로 센다) */
export function isDateDeposit(f: WeddingFixedCost): boolean {
  return f.category === DATE_ACCOUNT_CATEGORY && f.ownerId !== null;
}

/** 각자의 생활비 금액(고정비 카테고리 "생활비") */
export function isLivingAllowance(f: WeddingFixedCost): boolean {
  return f.category === LIVING_CATEGORY && f.ownerId !== null;
}

/** 생활비에서 쓴 지출: 생활비(고정비)로 이미 나간 돈이라 합계 지출에는 다시 넣지 않는다. */
export function isLivingExpense(e: Pick<WeddingExpense, "category">): boolean {
  return e.category === LIVING_CATEGORY;
}

/** 그 달에 반영되는 고정비인지: 사용 중이고, 시작 월이 없거나 그 달 이전. */
export function fixedApplies(f: WeddingFixedCost, month: string): boolean {
  return f.active && (!f.startMonth || f.startMonth <= month);
}

export function outflow(b: Pick<Bucket, "fixed" | "spent" | "invest" | "saving" | "repay">): number {
  return b.fixed + b.spent + b.invest + b.saving + b.repay;
}

/** 그 달 상환 입금(누가 갚는 돈인지 = 갚을 돈의 owner) */
export interface Repayment {
  ownerId: number | null;
  amount: number;
}

export function monthSummary(
  month: string,
  members: WeddingMember[],
  incomes: WeddingIncome[],
  fixed: WeddingFixedCost[],
  expenses: WeddingExpense[],
  savings: WeddingSaving[],
  repayments: Repayment[] = [],
): MonthSummary {
  const map = new Map<number | null, Bucket>();
  map.set(null, emptyBucket());
  for (const m of members) map.set(m.id, emptyBucket());
  const get = (id: number | null) => map.get(id) ?? map.get(null)!;

  for (const i of incomes) get(i.memberId).income += i.amount;
  for (const f of fixed) {
    if (fixedApplies(f, month)) get(f.ownerId).fixed += f.amount;
  }
  const cats = new Map<string, number>();
  for (const e of expenses) {
    if (isLivingExpense(e)) continue;
    get(e.ownerId).spent += e.amount;
    cats.set(e.category, (cats.get(e.category) ?? 0) + e.amount);
  }
  for (const s of savings) get(s.ownerId)[s.kind] += s.amount;
  for (const p of repayments) get(p.ownerId).repay += p.amount;

  const total = emptyBucket();
  for (const [id, b] of map) {
    b.left = id === null ? -outflow(b) : b.income - outflow(b);
    total.income += b.income;
    total.fixed += b.fixed;
    total.spent += b.spent;
    total.invest += b.invest;
    total.saving += b.saving;
    total.repay += b.repay;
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
  rows: Array<{ month: string; income: number; spent: number; invest: number; saving: number; repay: number; hasData: boolean }>,
  fixed: WeddingFixedCost[],
  currentMonth: string,
): { months: YearMonth[]; total: Bucket } {
  const total = emptyBucket();
  const months = rows.map((r) => {
    // 고정비는 기록이 있는 달, 또는 이번 달까지의 지난 달에만 잡는다(미래 달은 기록이 생기면 반영).
    const counted = r.hasData || r.month <= currentMonth;
    const fixedSum = counted ? fixed.filter((f) => fixedApplies(f, r.month)).reduce((s, f) => s + f.amount, 0) : 0;
    const m: YearMonth = { ...r, fixed: fixedSum, transfer: 0, left: 0, hasData: r.hasData || fixedSum > 0 };
    m.left = m.income - outflow(m);
    total.income += m.income;
    total.fixed += m.fixed;
    total.spent += m.spent;
    total.invest += m.invest;
    total.saving += m.saving;
    total.repay += m.repay;
    return m;
  });
  total.left = total.income - outflow(total);
  return { months, total };
}

export interface LivingAllowance {
  member: WeddingMember;
  fixed: WeddingFixedCost;
  spent: number;
  left: number;
  items: WeddingExpense[];
}

/** 이번 달 각자 생활비: 정해둔 금액 - 그 사람이 '생활비'로 적은 지출. */
export function livingAllowances(
  month: string,
  members: WeddingMember[],
  fixed: WeddingFixedCost[],
  expenses: WeddingExpense[],
): LivingAllowance[] {
  const out: LivingAllowance[] = [];
  for (const m of members) {
    const list = fixed.filter((f) => isLivingAllowance(f) && f.ownerId === m.id && fixedApplies(f, month));
    if (!list.length) continue;
    const items = expenses.filter((e) => isLivingExpense(e) && e.ownerId === m.id);
    const budget = list.reduce((t, f) => t + f.amount, 0);
    const spent = items.reduce((t, e) => t + e.amount, 0);
    out.push({ member: m, fixed: { ...list[0], amount: budget }, spent, left: budget - spent, items });
  }
  return out;
}
