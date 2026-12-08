import { headers } from "next/headers";
import { requireMemberPage } from "@/lib/wedding/auth";
import { todayKST } from "@/lib/wedding/dates";
import { getSettings, listDdays, listMembers, listOpenInvites } from "@/lib/wedding/store";
import { BottomNav } from "../ui";
import { DdaySection } from "./dday-section";
import { SettingsSection } from "./settings-section";

export const dynamic = "force-dynamic";

/** '우리' 탭: 위에는 디데이, 아래에는 날짜·함께하는 사람·알림·내 정보 설정. */
export default async function WeddingUsPage() {
  const me = await requireMemberPage();
  const [settings, ddays, members, invites, h] = await Promise.all([
    getSettings(),
    listDdays(),
    listMembers(),
    listOpenInvites(),
    headers(),
  ]);
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "shinnaagym.vercel.app";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return (
    <>
      <DdaySection me={me} today={todayKST()} settings={settings} ddays={ddays} />
      <SettingsSection me={me} members={members} invites={invites} settings={settings} origin={`${proto}://${host}`} />
      <BottomNav />
    </>
  );
}
