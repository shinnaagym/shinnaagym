import { requireMemberPage } from "@/lib/wedding/auth";
import { isMonthKey, todayKST } from "@/lib/wedding/dates";
import { listExpenses, listFixedCosts, listIncomes, listMembers, listSavings, savingsTotals } from "@/lib/wedding/store";
import { monthSummary } from "@/lib/wedding/summary";
import { BottomNav } from "../ui";
import { MoneyView, type MoneyTab } from "./money-view";

export const dynamic = "force-dynamic";

const TABS: MoneyTab[] = ["summary", "expenses", "fixed", "savings", "incomes"];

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
  const [members, incomes, fixed, expenses, savings, totals] = await Promise.all([
    listMembers(),
    listIncomes(month),
    listFixedCosts(),
    listExpenses(month),
    listSavings(month),
    savingsTotals(month.slice(0, 4)),
  ]);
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
        summary={monthSummary(month, members, incomes, fixed, expenses, savings)}
      />
      <BottomNav />
    </>
  );
}
