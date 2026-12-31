import { requireMemberPage } from "@/lib/wedding/auth";
import { isMonthKey, todayKST } from "@/lib/wedding/dates";
import {
  listExpenses,
  listFixedCosts,
  listDebts,
  listIncomes,
  listMembers,
  listSavings,
  repaymentsInMonth,
  savingsTotals,
} from "@/lib/wedding/store";
import { livingAllowances, monthSummary } from "@/lib/wedding/summary";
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
  const [members, incomes, fixed, expenses, savings, totals, debts, repayments] = await Promise.all([
    listMembers(),
    listIncomes(month),
    listFixedCosts(),
    listExpenses(month),
    listSavings(month),
    savingsTotals(month.slice(0, 4)),
    tab === "debts" ? listDebts() : Promise.resolve([]),
    repaymentsInMonth(month),
  ]);
  const summary = monthSummary(month, members, incomes, fixed, expenses, savings, repayments);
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
        living={livingAllowances(month, members, fixed, expenses)}
        summary={summary}
      />
      <BottomNav />
    </>
  );
}
