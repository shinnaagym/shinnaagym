import { NextResponse } from "next/server";
import { UNAUTHORIZED, apiMember } from "@/lib/wedding/api";
import { getWidgetToken } from "@/lib/wedding/store";

/** 내 잠금화면 위젯 주소용 토큰(없으면 만든다). */
export async function GET() {
  const me = await apiMember();
  if (!me) return UNAUTHORIZED();
  return NextResponse.json({ token: await getWidgetToken(me.id) });
}

/** 토큰 새로 만들기 — 예전 위젯 주소는 더 이상 열리지 않는다. */
export async function POST() {
  const me = await apiMember();
  if (!me) return UNAUTHORIZED();
  return NextResponse.json({ token: await getWidgetToken(me.id, true) });
}
