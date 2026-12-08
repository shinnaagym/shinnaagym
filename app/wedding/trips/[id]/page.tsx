import { notFound } from "next/navigation";
import { requireMemberPage } from "@/lib/wedding/auth";
import { todayKST } from "@/lib/wedding/dates";
import { getTrip, listMembers, listTripItems, listTripPlans } from "@/lib/wedding/store";
import { BottomNav } from "../../ui";
import { TripView } from "./trip-view";

export const dynamic = "force-dynamic";

export default async function WeddingTripPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMemberPage();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [trip, plans, items, members] = await Promise.all([getTrip(id), listTripPlans(id), listTripItems(id), listMembers()]);
  if (!trip) notFound();
  return (
    <>
      <TripView me={me} members={members} trip={trip} plans={plans} items={items} today={todayKST()} />
      <BottomNav />
    </>
  );
}
