import { requireMemberPage } from "@/lib/wedding/auth";
import { isMonthKey, todayKST } from "@/lib/wedding/dates";
import { getSettings, listDdays, listEvents, listMembers } from "@/lib/wedding/store";
import { BottomNav } from "../ui";
import { CalendarView } from "./calendar-view";

export const dynamic = "force-dynamic";

export default async function WeddingCalendarPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const me = await requireMemberPage();
  const today = todayKST();
  const { m } = await searchParams;
  const month = isMonthKey(m) ? m : today.slice(0, 7);
  const [events, members, ddays, settings] = await Promise.all([listEvents(), listMembers(), listDdays(), getSettings()]);
  return (
    <>
      <CalendarView
        key={month}
        me={me}
        members={members}
        events={events}
        ddays={ddays}
        weddingDate={settings.weddingDate}
        startDate={settings.startDate}
        today={today}
        month={month}
      />
      <BottomNav />
    </>
  );
}
