import { requireMemberPage } from "@/lib/wedding/auth";
import { todayKST } from "@/lib/wedding/dates";
import { getSettings, listBudgetItems } from "@/lib/wedding/store";
import { BottomNav } from "../ui";
import { BudgetView } from "./budget-view";

export const dynamic = "force-dynamic";

export default async function WeddingBudgetPage() {
  await requireMemberPage();
  const [items, settings] = await Promise.all([listBudgetItems(), getSettings()]);
  return (
    <>
      <BudgetView items={items} today={todayKST()} weddingDate={settings.weddingDate} />
      <BottomNav />
    </>
  );
}
