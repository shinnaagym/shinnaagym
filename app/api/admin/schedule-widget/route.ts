import { NextRequest, NextResponse } from "next/server";
import { getCoachWeekScheduleByName, isValidAdminWidgetToken } from "@/lib/schedule-widget";

export const dynamic = "force-dynamic";

/**
 * 홈 화면 위젯(Scriptable)이 읽어가는 코치별 이번 주 스케줄.
 * 로그인 쿠키 대신 비밀 토큰(?t=)으로 인증하고, ?coach=코치이름으로 어떤
 * 코치 것을 보여줄지 고른다(위젯 Parameter에서 들어온다).
 */
export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get("t") ?? "";
    if (!(await isValidAdminWidgetToken(token))) {
      return NextResponse.json(
        { error: "위젯 주소가 바뀌었어요. 설정 화면에서 다시 복사해주세요." },
        { status: 401 },
      );
    }
    const coachName = (req.nextUrl.searchParams.get("coach") ?? "").trim();
    if (!coachName) {
      return NextResponse.json(
        { error: "위젯 Parameter에 코치 이름을 입력해주세요." },
        { status: 400 },
      );
    }
    // 위젯을 여러 개 쌓아 스와이프로 다른 주를 보는 용도 — 말도 안 되는
    // 값(비정상 입력)이 들어와도 조회 범위가 과도하게 커지지 않게 막는다.
    const rawOffset = Number(req.nextUrl.searchParams.get("weekOffset") ?? "0");
    const weekOffset = Number.isFinite(rawOffset) ? Math.max(-12, Math.min(12, Math.trunc(rawOffset))) : 0;
    const data = await getCoachWeekScheduleByName(coachName, weekOffset);
    if (!data) {
      return NextResponse.json({ error: `"${coachName}" 코치를 찾을 수 없어요.` }, { status: 404 });
    }
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("schedule-widget GET failed", err);
    return NextResponse.json(
      { error: `조회 실패: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    );
  }
}
