import { NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/auth";
import { getAdminWidgetToken } from "@/lib/schedule-widget";

/** 홈 화면 위젯 주소용 토큰(없으면 만든다). */
export async function GET() {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  return NextResponse.json({ token: await getAdminWidgetToken() });
}

/** 토큰 새로 만들기 — 예전 위젯 주소는 더 이상 열리지 않는다. */
export async function POST() {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  return NextResponse.json({ token: await getAdminWidgetToken(true) });
}
