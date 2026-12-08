import { requireMemberPage } from "@/lib/wedding/auth";
import { todayKST } from "@/lib/wedding/dates";
import { listTrips } from "@/lib/wedding/store";
import { BottomNav } from "../ui";
import { TripsView } from "./trips-view";

export const dynamic = "force-dynamic";

export default async function WeddingTripsPage() {
  await requireMemberPage();
  return (
    <>
      <TripsView trips={await listTrips()} today={todayKST()} />
      <BottomNav />
    </>
  );
}
