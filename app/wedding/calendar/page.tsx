import { requireMemberPage } from "@/lib/wedding/auth";
import { addDays, daysInMonth, isDateKey, isMonthKey, todayKST } from "@/lib/wedding/dates";
import { getSettings, listDdays, listEvents, listHabits, listMembers, listTodos, listTrips } from "@/lib/wedding/store";
import { BottomNav } from "../ui";
import { CalendarView, type CalendarMode } from "./calendar-view";

export const dynamic = "force-dynamic";

const MODES: CalendarMode[] = ["calendar", "todo", "habit"];

export default async function WeddingCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string; v?: string; d?: string }>;
}) {
  const me = await requireMemberPage();
  const today = todayKST();
  const { m, v, d } = await searchParams;
  const day = isDateKey(d) ? d : null;
  const month = day ? day.slice(0, 7) : isMonthKey(m) ? m : today.slice(0, 7);
  const mode = MODES.find((x) => x === v) ?? "calendar";
  // 달력 칸(앞뒤 주 포함)과 주간 띠가 넘나드는 범위까지 넉넉히 불러온다.
  const from = addDays(`${month}-01`, -7);
  const to = addDays(`${month}-${daysInMonth(month)}`, 7);
  // 습관 '연속' 계산용으로 체크 기록은 1년 전부터 가져온다.
  const yearAgo = addDays(today, -370);
  const [events, members, ddays, settings, trips, todos, habits] = await Promise.all([
    listEvents(),
    listMembers(),
    listDdays(),
    getSettings(),
    listTrips(),
    listTodos(from, to, me.id),
    listHabits(yearAgo < from ? yearAgo : from, to > today ? to : today),
  ]);
  return (
    <>
      <CalendarView
        key={month}
        me={me}
        members={members}
        events={events}
        ddays={ddays}
        todos={todos}
        habits={habits}
        trips={trips.map((t) => ({ title: t.title, startDate: t.startDate, endDate: t.endDate }))}
        weddingDate={settings.weddingDate}
        startDate={settings.startDate}
        today={today}
        month={month}
        initialDay={day}
        initialMode={mode}
      />
      <BottomNav />
    </>
  );
}
