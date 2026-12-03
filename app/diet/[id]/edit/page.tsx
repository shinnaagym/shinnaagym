import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/auth";
import { getDietClient } from "@/lib/diet/store";
import { ClientForm } from "../../client-form";

export default async function EditDietClientPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthed())) redirect("/diet");
  const id = Number((await params).id);
  const client = Number.isInteger(id) ? await getDietClient(id) : null;
  if (!client) notFound();
  return (
    <div>
      <Link href={`/diet/${id}`} className="text-sm text-ink/50 hover:text-ink">
        ← {client.name} 회원님
      </Link>
      <h1 className="mb-5 mt-1 text-2xl font-semibold tracking-tight">회원 정보 수정</h1>
      <ClientForm initial={client.profile} clientId={id} />
    </div>
  );
}
