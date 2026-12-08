import { NextRequest, NextResponse } from "next/server";
import { UNAUTHORIZED, apiMember, fail, readBody } from "@/lib/wedding/api";
import {
  PREF_COLUMN,
  type NotifyPref,
  deleteSubscription,
  getPushPrefs,
  getVapidPublicKey,
  saveSubscription,
  sendToMembers,
  setPushPref,
} from "@/lib/wedding/push";

const str = (v: unknown, max: number) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);

/** 공개키 + 내 알림 설정 */
export async function GET() {
  const me = await apiMember();
  if (!me) return UNAUTHORIZED();
  const [publicKey, prefs] = await Promise.all([getVapidPublicKey(), getPushPrefs(me.id)]);
  return NextResponse.json({ publicKey, prefs });
}

/** 이 기기 구독 등록 / 테스트 알림 */
export async function POST(req: NextRequest) {
  const me = await apiMember();
  if (!me) return UNAUTHORIZED();
  const b = await readBody(req);
  if (b.action === "test") {
    const sent = await sendToMembers([me.id], {
      title: "♡ 알림이 잘 도착했어요 ❤️",
      body: "디데이·일정·가계부 소식을 여기로 알려드릴게요",
      url: "/wedding/us",
    });
    if (sent === 0) return fail("이 계정에 알림을 받을 기기가 없어요. 먼저 알림을 켜주세요.");
    return NextResponse.json({ sent });
  }
  const sub = (b.subscription ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const endpoint = str(sub.endpoint, 1000);
  const p256dh = str(sub.keys?.p256dh, 200);
  const auth = str(sub.keys?.auth, 100);
  if (!endpoint || !endpoint.startsWith("https://") || !p256dh || !auth) return fail("알림 등록 정보가 올바르지 않아요.");
  await saveSubscription(me.id, endpoint, p256dh, auth);
  return NextResponse.json({ ok: true }, { status: 201 });
}

/** 알림 종류별 켜기/끄기 */
export async function PUT(req: NextRequest) {
  const me = await apiMember();
  if (!me) return UNAUTHORIZED();
  const b = await readBody(req);
  const pref = b.pref as NotifyPref;
  if (!Object.hasOwn(PREF_COLUMN, pref) || typeof b.on !== "boolean") return fail("잘못된 요청입니다.");
  await setPushPref(me.id, pref, b.on);
  return NextResponse.json({ ok: true });
}

/** 이 기기 구독 해제 */
export async function DELETE(req: NextRequest) {
  const me = await apiMember();
  if (!me) return UNAUTHORIZED();
  const endpoint = str((await readBody(req)).endpoint, 1000);
  if (!endpoint) return fail("잘못된 요청입니다.");
  await deleteSubscription(endpoint, me.id);
  return NextResponse.json({ ok: true });
}
