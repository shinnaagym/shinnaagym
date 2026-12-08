import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentMember } from "@/lib/wedding/auth";
import { getOpenInvite } from "@/lib/wedding/store";
import { AuthForm } from "../../login/auth-form";

export const dynamic = "force-dynamic";

export default async function WeddingInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [invite, me] = await Promise.all([getOpenInvite(token), getCurrentMember()]);
  // 이미 이 기기로 들어와 있다면 링크를 다시 열어도 그냥 홈으로 보낸다(링크를 아껴둔다).
  if (me && (!invite || invite.member?.id === me.id)) redirect("/wedding/calendar");
  if (!invite) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="text-5xl">🥲</div>
        <h1 className="mt-4 text-xl font-bold">링크를 쓸 수 없어요</h1>
        <p className="mt-2 text-[15px] text-[#777]">만료되었거나 이미 사용된 링크예요. 상대방에게 새 링크를 요청해주세요.</p>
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
          지금 {me.name}(으)로 들어와 있어요. 계속하면 이 기기의 계정이 바뀌어요.
        </p>
      )}
      {invite.member ? (
        <AuthForm mode="relogin" token={token} memberName={invite.member.name} />
      ) : (
        <AuthForm mode="join" token={token} />
      )}
    </>
  );
}
