import { NextRequest, NextResponse } from "next/server";
import { todayKST } from "@/lib/wedding/dates";
import { claimPushKey, prunePushLog, sendToMembers } from "@/lib/wedding/push";
import { dailyReminders } from "@/lib/wedding/reminders";
import { getSettings, listBudgetItems, listDdays, listEvents, listMembers } from "@/lib/wedding/store";

/** Vercel Cron(vercel.json)이 매일 아침 8시(KST)에 호출 — 다가오는 디데이(7·3·1일 전, 당일),
    오늘 일정, 결혼 준비 결제일을 휴대폰 푸시로 알린다. 같은 날 다시 호출돼도 key로 중복을 막는다.
    CRON_SECRET이 설정돼 있으면 Vercel이 붙이는 Authorization 헤더로 외부 호출을 막는다. */
export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const today = todayKST();
  const [members, settings, ddays, events, budget] = await Promise.all([
    listMembers(),
    getSettings(),
    listDdays(),
    listEvents(),
    listBudgetItems(),
  ]);
  const reminders = dailyReminders(today, members.map((m) => m.id), settings, ddays, events, budget);
  let sent = 0;
  let skipped = 0;
  for (const r of reminders) {
    if (!(await claimPushKey(r.key))) {
      skipped++;
      continue;
    }
    sent += await sendToMembers(r.to, { title: r.title, body: r.body, url: r.url, tag: r.key }, r.pref);
  }
  await prunePushLog();
  return NextResponse.json({ today, reminders: reminders.length, skipped, sent });
}
