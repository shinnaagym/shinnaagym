import Link from "next/link";
import { requireMemberPage } from "@/lib/wedding/auth";
import { addDays, expandEvents, todayKST } from "@/lib/wedding/dates";
import { monthSummary } from "@/lib/wedding/summary";
import {
  getSettings,
  listDdays,
  listEvents,
  listExpenses,
  listFixedCosts,
  listIncomes,
  listMembers,
  listSavings,
} from "@/lib/wedding/store";
import { BottomNav } from "./ui";
import { HomeView } from "./home-view";

export const dynamic = "force-dynamic";

export default async function WeddingHomePage() {
  const me = await requireMemberPage();
  const today = todayKST();
  const month = today.slice(0, 7);
  const [settings, ddays, events, members, incomes, fixed, expenses, savings] = await Promise.all([
    getSettings(),
    listDdays(),
    listEvents(),
    listMembers(),
    listIncomes(month),
    listFixedCosts(),
    listExpenses(month),
    listSavings(month),
  ]);
  // 반복 일정은 가장 가까운 한 번만 보여준다(매주 일정이 목록을 다 채우지 않도록).
  const seen = new Set<number>();
  const upcoming = expandEvents(events, today, addDays(today, 30))
    .filter((o) => !seen.has(o.event.id) && seen.add(o.event.id))
    .slice(0, 6);
  const summary = monthSummary(month, members, incomes, fixed, expenses, savings);

  return (
    <>
      <HomeView
        me={me}
        members={members}
        today={today}
        settings={settings}
        ddays={ddays}
        upcoming={upcoming}
      />
      <section className="px-5 pb-28">
        <Link href="/wedding/money" className="block rounded-3xl bg-[#f6f7f9] p-5">
          <div className="flex items-center justify-between text-[15px] font-semibold">
            <span>이번 달 우리 가계부</span>
            <span className="text-[#aaa]">›</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-center">
            {[
              ["수입", summary.total.income, "#3a8ee6"],
              ["나간 돈", summary.total.fixed + summary.total.spent, "#e2553f"],
              ["투자·적금", summary.total.invest + summary.total.saving, "#4cc38a"],
              ["남은 돈", summary.total.left, "#ff9f1c"],
            ].map(([label, value, color]) => (
              <div key={label as string} className="rounded-2xl bg-white py-3">
                <div className="text-[12px] text-[#888]">{label}</div>
                <div className="mt-0.5 text-[15px] font-bold" style={{ color: color as string }}>
                  {Math.round((value as number) / 10000).toLocaleString("ko-KR")}만
                </div>
              </div>
            ))}
          </div>
        </Link>
      </section>
      <BottomNav />
    </>
  );
}
