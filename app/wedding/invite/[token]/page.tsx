import Link from "next/link";
import { getCurrentMember } from "@/lib/wedding/auth";
import { isInviteValid } from "@/lib/wedding/store";
import { AuthForm } from "../../login/auth-form";

export const dynamic = "force-dynamic";

export default async function WeddingInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [valid, me] = await Promise.all([isInviteValid(token), getCurrentMember()]);
  if (!valid) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="text-5xl">🥲</div>
        <h1 className="mt-4 text-xl font-bold">초대 링크를 쓸 수 없어요</h1>
        <p className="mt-2 text-[15px] text-[#777]">만료되었거나 이미 사용된 링크예요. 새 링크를 요청해주세요.</p>
        <Link href="/wedding/login" className="mt-8 text-[15px] font-semibold text-[#ff9f1c]">
          로그인하러 가기
        </Link>
      </div>
    );
  }
  return (
    <>
      {me && (
        <p className="mx-6 mt-6 rounded-xl bg-[#fff4e0] px-4 py-3 text-[14px] text-[#a0661a]">
          지금 {me.name}(으)로 로그인되어 있어요. 새 구성원으로 가입하면 그 계정으로 바뀌어요.
        </p>
      )}
      <AuthForm mode="join" token={token} />
    </>
  );
}
