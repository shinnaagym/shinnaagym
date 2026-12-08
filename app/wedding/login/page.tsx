import { redirect } from "next/navigation";
import { getCurrentMember } from "@/lib/wedding/auth";
import { countMembers } from "@/lib/wedding/store";
import { AuthForm } from "./auth-form";

export const dynamic = "force-dynamic";

export default async function WeddingLoginPage() {
  if (await getCurrentMember()) redirect("/wedding/calendar");
  const hasMembers = (await countMembers()) > 0;
  return <AuthForm mode={hasMembers ? "login" : "setup"} />;
}
