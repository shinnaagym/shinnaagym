import { requireMemberPage } from "@/lib/wedding/auth";
import { isMonthKey, todayKST } from "@/lib/wedding/dates";
import { listExpenses, listFixedCosts, listIncomes, listMembers } from "@/lib/wedding/store";
import { monthSummary } from "@/lib/wedding/summary";
import { BottomNav } from "../ui";
import { MoneyView, type MoneyTab } from "./money-view";

export const dynamic = "force-dynamic";

const TABS: MoneyTab[] = ["summary", "expenses", "fixed", "incomes"];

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
  const [members, incomes, fixed, expenses] = await Promise.all([
    listMembers(),
    listIncomes(month),
    listFixedCosts(),
    listExpenses(month),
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
        summary={monthSummary(members, incomes, fixed, expenses)}
      />
      <BottomNav />
    </>
  );
}
