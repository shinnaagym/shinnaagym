import { headers } from "next/headers";
import { requireMemberPage } from "@/lib/wedding/auth";
import { getSettings, listMembers, listOpenInvites } from "@/lib/wedding/store";
import { BottomNav } from "../ui";
import { MyView } from "./my-view";

export const dynamic = "force-dynamic";

export default async function WeddingMyPage() {
  const me = await requireMemberPage();
  const [members, invites, settings, h] = await Promise.all([
    listMembers(),
    listOpenInvites(),
    getSettings(),
    headers(),
  ]);
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "shinnaagym.vercel.app";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return (
    <>
      <MyView me={me} members={members} invites={invites} settings={settings} origin={`${proto}://${host}`} />
      <BottomNav />
    </>
  );
}
