import { requireMemberPage } from "@/lib/wedding/auth";
import { isMonthKey, todayKST } from "@/lib/wedding/dates";
import {
  listExpenses,
  listFixedCosts,
  listDebts,
  listIncomes,
  listMembers,
  listSavings,
  savingsTotals,
  usOutflowBetween,
} from "@/lib/wedding/store";
import { dateAccountBalance, isDateDeposit, monthSummary } from "@/lib/wedding/summary";
import { BottomNav } from "../ui";
import { MoneyView, type MoneyTab } from "./money-view";

export const dynamic = "force-dynamic";

const TABS: MoneyTab[] = ["summary", "expenses", "fixed", "savings", "incomes", "debts"];

export default async function WeddingMoneyPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string; tab?: string }>;
}) {
  const me = await requireMemberPage();
  const today = todayKST();
  const sp = await searchParams;
  const month = isMonthKey(sp.m) ? sp.m : today.slice(0, 7);
  const tab = (TABS as string[]).includes(sp.tab ?? "") ? (sp.tab as MoneyTab) : "summary";
  const [members, incomes, fixed, expenses, savings, totals, debts] = await Promise.all([
    listMembers(),
    listIncomes(month),
    listFixedCosts(),
    listExpenses(month),
    listSavings(month),
    savingsTotals(month.slice(0, 4)),
    tab === "debts" ? listDebts() : Promise.resolve([]),
  ]);
  // 데이트 통장 잔액은 처음 입금을 시작한 달부터 센다(그 전의 "우리" 지출은 통장과 무관).
  const depositStarts = fixed.filter((f) => isDateDeposit(f) && f.active && f.startMonth).map((f) => f.startMonth!);
  const accountStart = depositStarts.sort()[0];
  const usOut = accountStart ? await usOutflowBetween(accountStart, month) : 0;
  const summary = monthSummary(month, members, incomes, fixed, expenses, savings);
  return (
    <>
      <MoneyView
        key={month}
        me={me}
        members={members}
        month={month}
        today={today}
        tab={tab}
        incomes={incomes}
        fixed={fixed}
        expenses={expenses}
        savings={savings}
        savingsTotals={totals}
        debts={debts}
        dateAccount={dateAccountBalance(fixed, usOut, month, summary.shared)}
        summary={summary}
      />
      <BottomNav />
    </>
  );
}
