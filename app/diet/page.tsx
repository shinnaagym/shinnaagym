import { isAdminAuthed } from "@/lib/auth";
import { getRecaptchaSiteKey } from "@/lib/recaptcha";
import { listDietClients } from "@/lib/diet/store";
import { calcTargets, missingRequiredFields } from "@/lib/diet/calc";
import { LoginForm } from "../admin/login-form";
import { ClientList, type ClientListItem } from "./client-list";

export const dynamic = "force-dynamic";

export default async function DietHomePage() {
  if (!(await isAdminAuthed())) {
    return (
      <div className="flex justify-center py-16">
        <div className="w-full max-w-sm">
          <h1 className="mb-1 text-center text-xl font-semibold">식단 플래너 로그인</h1>
          <p className="mb-6 text-center text-sm text-ink/60">관리자 비밀번호로 로그인하세요.</p>
          <div className="rounded-2xl border border-[#dfe6dc] bg-white px-6 py-7 shadow-sm">
            <LoginForm recaptchaSiteKey={getRecaptchaSiteKey()} redirectTo="/diet" />
          </div>
        </div>
      </div>
    );
  }

  const clients = await listDietClients();
  const items: ClientListItem[] = clients.map((c) => {
    const ready = missingRequiredFields(c.profile).length === 0;
    return {
      id: c.id,
      name: c.name,
      phone: c.profile.phone,
      goal: c.profile.goal,
      weightKg: c.profile.weightKg,
      targetWeightKg: c.profile.targetWeightKg,
      calories: ready ? calcTargets(c.profile).calories : null,
      planCount: c.planCount,
      updatedAt: c.updatedAt,
    };
  });

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">회원 목록</h1>
        <p className="mt-1 text-sm text-ink/60">
          회원님 정보를 저장해두면 언제든 새 식단을 다시 짤 수 있어요.
        </p>
      </div>
      <ClientList clients={items} />
    </div>
  );
}
