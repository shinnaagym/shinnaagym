// 월별/연간 가계부 요약 계산(순수 함수).
import {
  DATE_ACCOUNT_CATEGORY,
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
  /** 데이트 통장 이동액: 개인은 넣은 돈(나감), 우리는 받은 돈(들어옴). 둘 합산 total에선 0. */
  transfer: number;
  left: number;
}

export interface MonthSummary {
  perMember: Array<{ member: WeddingMember; bucket: Bucket }>;
  shared: Bucket; // "우리" = 데이트 통장: transfer(입금)로 들어와 지출/적금/고정비로 나감
  total: Bucket;
  byCategory: Array<{ category: string; amount: number }>;
}

export const emptyBucket = (): Bucket => ({ income: 0, fixed: 0, spent: 0, invest: 0, saving: 0, transfer: 0, left: 0 });

/** 개인 → 데이트 통장 매달 입금(고정비로 등록하지만 실제론 둘 사이 이동) */
export function isDateDeposit(f: WeddingFixedCost): boolean {
  return f.category === DATE_ACCOUNT_CATEGORY && f.ownerId !== null;
}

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
  for (const f of fixed) {
    if (!fixedApplies(f, month)) continue;
    if (isDateDeposit(f)) {
      get(f.ownerId).transfer += f.amount;
      get(null).transfer += f.amount;
    } else get(f.ownerId).fixed += f.amount;
  }
  const cats = new Map<string, number>();
  for (const e of expenses) {
    get(e.ownerId).spent += e.amount;
    cats.set(e.category, (cats.get(e.category) ?? 0) + e.amount);
  }
  for (const s of savings) get(s.ownerId)[s.kind] += s.amount;

  const total = emptyBucket();
  for (const [id, b] of map) {
    // 개인: 수입 - 통장 입금 - 나간 돈 / 우리(데이트 통장): 입금 - 나간 돈
    b.left = id === null ? b.transfer - outflow(b) : b.income - b.transfer - outflow(b);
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
    const fixedSum = counted ? fixed.filter((f) => fixedApplies(f, r.month) && !isDateDeposit(f)).reduce((s, f) => s + f.amount, 0) : 0;
    const m: YearMonth = { ...r, fixed: fixedSum, transfer: 0, left: 0, hasData: r.hasData || fixedSum > 0 };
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

function monthsFrom(start: string, end: string): number {
  const [ys, ms] = start.split("-").map(Number);
  const [ye, me] = end.split("-").map(Number);
  return Math.max(0, (ye - ys) * 12 + (me - ms) + 1);
}

export interface DateAccount {
  deposited: number;
  spent: number; // "우리" 지출 + 투자·적금
  balance: number;
  /** 이번 달: 입금 - "우리" 지출 - "우리" 투자·적금 (공동 고정비는 데이트 통장과 별개) */
  monthLeft: number;
}

/** 데이트 통장은 데이트 지출과 결혼자금 적금 전용이라, 공동 고정비(월세 등)는 빼고 계산한다. */
export function dateAccountMonthLeft(shared: Bucket): number {
  return shared.transfer - shared.spent - shared.saving - shared.invest;
}

/** 데이트 통장 누적 잔액(그 달 말까지): 매달 입금 합 - "우리"로 나간 지출·투자·적금. */
export function dateAccountBalance(
  fixed: WeddingFixedCost[],
  usOutflowUntil: number, // "우리" 지출 + 투자·적금 합계(그 달 말까지)
  month: string,
  shared: Bucket,
): DateAccount {
  let deposited = 0;
  for (const f of fixed) {
    if (f.active && isDateDeposit(f) && f.startMonth) deposited += f.amount * monthsFrom(f.startMonth, month);
  }
  return { deposited, spent: usOutflowUntil, balance: deposited - usOutflowUntil, monthLeft: dateAccountMonthLeft(shared) };
}
