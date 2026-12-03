import { redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/auth";
import { emptyProfile } from "@/lib/diet/profile";
import { ClientForm } from "../client-form";

export default async function NewDietClientPage() {
  if (!(await isAdminAuthed())) redirect("/diet");
  return (
    <div>
      <h1 className="mb-5 text-2xl font-semibold tracking-tight">새 회원 등록</h1>
      <ClientForm initial={emptyProfile()} />
    </div>
  );
}
