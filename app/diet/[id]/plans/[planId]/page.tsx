import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/auth";
import { getDietClient, getDietPlan } from "@/lib/diet/store";
import { PrintButton } from "@/app/components/PrintButton";
import { PlanView } from "../../../plan-view";
import { DeletePlanButton } from "./delete-plan-button";
import { PdfDownloadButton } from "../../../pdf-download-button";

export default async function SavedDietPlanPage({
  params,
}: {
  params: Promise<{ id: string; planId: string }>;
}) {
  if (!(await isAdminAuthed())) redirect("/diet");
  const { id: idStr, planId: planIdStr } = await params;
  const id = Number(idStr);
  const planId = Number(planIdStr);
  if (!Number.isInteger(id) || !Number.isInteger(planId)) notFound();
  const [client, saved] = await Promise.all([getDietClient(id), getDietPlan(planId)]);
  if (!client || !saved || saved.clientId !== id) notFound();
  const d = new Date(saved.createdAt);

  return (
    <div>
      <div className="no-print mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/diet/${id}`} className="text-sm text-ink/50 hover:text-ink">
            ← {client.name} 회원님
          </Link>
          <p className="mt-1 text-sm text-ink/60">
            {d.getFullYear()}.{d.getMonth() + 1}.{d.getDate()} 저장{saved.note ? ` · ${saved.note}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <PdfDownloadButton
            targetId="diet-plan-pdf"
            fileName={`${client.name}_식단_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}.pdf`}
          />
          <PrintButton className="rounded-full border border-[#c9d6c4] bg-white px-4 py-1.5 text-sm hover:border-[#2f5d4a]" />
          <DeletePlanButton planId={planId} clientId={id} />
        </div>
      </div>
      <div id="diet-plan-pdf">
        <PlanView plan={saved.plan} clientName={client.name} />
      </div>
    </div>
  );
}
