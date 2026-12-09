import { redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/auth";
import { addDaysToKey, koreaTodayKey, mondayOfWeek } from "@/lib/date";
import {
  getAllCoachScheduleStats,
  getCoachLeavesForDates,
  getCoachWorkingHours,
  getDayHoursForRange,
  getDutyOverridesForDates,
  listCoaches,
  listHolidays,
  listMembersWithProgress,
  listSessionsInRange,
} from "@/lib/schedule";
import { getDailyScheduleMemos } from "@/lib/daily-schedule-memos";
import { ensureRecurringEventSessions } from "@/lib/recurring-events";
import { ScheduleGrid } from "./schedule-grid";

export default async function AdminSchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; coach?: string }>;
}) {
  if (!(await isAdminAuthed())) {
    redirect("/admin");
  }

  const { week, coach } = await searchParams;
  const today = koreaTodayKey();
  const weekStart = mondayOfWeek(week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : today);
  // 스튜디오가 항상 휴무인 일요일은 스케줄표에서 완전히 제외 — 월~토 6일만 다룬다.
  const dateKeys = Array.from({ length: 6 }, (_, i) => addDaysToKey(weekStart, i));
  const weekEnd = dateKeys[dateKeys.length - 1];

  // KPI 카드의 "OO월 수업수/상담수/노쇼"는 실제 오늘이 속한 달이 아니라
  // 지금 보고 있는 주(week)가 속한 달 기준으로 보여준다.
  const monthKey = weekStart.slice(0, 7);

  // 스터디/독서 모임 같은 정기 일정의 이번 달·다음 달 발생분이 아직 스케줄표에
  // 없으면 미리 채워 넣는다 — 세션 목록을 읽기 전에 끝나야 그리드에 바로 보인다.
  await ensureRecurringEventSessions();

  const [
    coaches,
    members,
    sessions,
    dayHours,
    holidays,
    coachStats,
    dailyMemos,
    dutyOverrides,
    coachWorkingHours,
    coachLeaves,
  ] = await Promise.all([
    listCoaches(),
    listMembersWithProgress(),
    listSessionsInRange(weekStart, weekEnd),
    getDayHoursForRange(dateKeys),
    listHolidays(),
    getAllCoachScheduleStats(monthKey, weekStart, weekEnd),
    getDailyScheduleMemos(dateKeys),
    getDutyOverridesForDates(dateKeys),
    getCoachWorkingHours(),
    getCoachLeavesForDates(dateKeys),
  ]);

  const holidayMap = Object.fromEntries(
    holidays
      .filter((h) => dateKeys.includes(h.holiday_date))
      .map((h) => [h.holiday_date, h.name]),
  );

  // 홈 화면 위젯을 탭해서 들어올 때(?coach=코치이름) 그 코치로 바로 필터링해 연다.
  const coachFilterId = coach ? coaches.find((c) => c.name.trim() === coach.trim())?.id : undefined;

  return (
    <div className="mx-auto max-w-6xl 2xl:max-w-[1900px] px-6 py-8">
      <p className="text-sm tracking-[0.2em] text-coral uppercase mb-1">Schedule</p>
      <h1 className="font-display text-2xl mb-1">스케줄</h1>
      <p className="text-sm text-ink/50 mb-6">주간 수업표를 확인하고 예약을 관리하세요.</p>
      <ScheduleGrid
        key={weekStart}
        weekStart={weekStart}
        dateKeys={dateKeys}
        today={today}
        coaches={coaches.filter((c) => c.active)}
        members={members.filter((m) => m.status === "active")}
        initialSessions={sessions}
        dayHours={dayHours}
        holidayMap={holidayMap}
        coachStats={Object.fromEntries(coachStats)}
        initialDailyMemos={dailyMemos}
        dutyOverrides={dutyOverrides}
        coachWorkingHours={coachWorkingHours}
        coachLeaves={coachLeaves}
        initialCoachFilter={coachFilterId}
      />
    </div>
  );
}
