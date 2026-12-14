// 푸시 알림 문구 만들기(순수 함수 — 테스트 가능).
import { addDays, anniversaries, diffDays, expandEvents, formatTime, formatWon, nextYearlyOccurrence } from "./dates.ts";
import type { WeddingBudgetItem, WeddingDday, WeddingEvent, WeddingSettings } from "./types.ts";

export type ReminderPref = "dday" | "event" | "activity";

export interface Reminder {
  /** 받을 구성원 id. */
  to: number[];
  pref: ReminderPref;
  /** 같은 날 두 번 보내지 않도록 쓰는 고유 키. */
  key: string;
  title: string;
  body: string;
  url: string;
}

/** 디데이 몇 일 전에 알려줄지. */
export const DDAY_NOTICE_DAYS = [7, 3, 1, 0];

interface DayTarget {
  id: string;
  title: string;
  date: string;
  emoji: string;
  together: boolean; // 만난 날 기준 기념일이면 "함께한 시간" 문구
}

function ddayBody(t: DayTarget, left: number): { title: string; body: string } {
  const e = t.emoji || "♡";
  if (left === 0) {
    return {
      title: `${e} 오늘은 ${t.title}이에요 🎉`,
      body: t.together ? "함께한 시간이 쌓여가고 있어요 ❤️" : "오늘 하루도 행복하게 보내요 ❤️",
    };
  }
  return {
    title: `${e} ${t.title}까지 ${left}일 남았어요 ❤️`,
    body: t.together ? "함께한 시간이 쌓여가고 있어요" : "잊지 말고 준비해요 😊",
  };
}

export function dailyReminders(
  today: string,
  memberIds: number[],
  settings: WeddingSettings,
  ddays: WeddingDday[],
  events: WeddingEvent[],
  budget: WeddingBudgetItem[],
): Reminder[] {
  const out: Reminder[] = [];
  const horizon = addDays(today, Math.max(...DDAY_NOTICE_DAYS));

  // 1) 디데이: 직접 만든 것 + 결혼식 + 만난 날 기준 100일/N주년
  const targets: DayTarget[] = [];
  for (const d of ddays) {
    const date = d.yearly ? nextYearlyOccurrence(d.date, today) : d.date;
    targets.push({ id: `d${d.id}`, title: d.title, date, emoji: d.emoji, together: false });
  }
  if (settings.weddingDate) {
    targets.push({ id: "wedding", title: "결혼식", date: settings.weddingDate, emoji: "💒", together: false });
  }
  if (settings.startDate) {
    for (const a of anniversaries(settings.startDate, today, horizon)) {
      targets.push({ id: `a${a.title}`, title: a.title, date: a.date, emoji: "♡", together: true });
    }
  }
  const seen = new Set<string>();
  for (const t of targets) {
    const left = diffDays(today, t.date);
    if (!DDAY_NOTICE_DAYS.includes(left)) continue;
    // 같은 날 같은 이름(직접 만든 100일 + 자동 100일 등)은 한 번만
    const dupKey = `${t.date}|${t.title}`;
    if (seen.has(dupKey)) continue;
    seen.add(dupKey);
    out.push({ to: memberIds, pref: "dday", key: `dday:${today}:${t.id}`, url: "/wedding/us", ...ddayBody(t, left) });
  }

  // 2) 오늘 일정: 개인 일정은 본인에게, 우리 일정은 모두에게
  const todays = expandEvents(events, today, today).filter((o) => o.start === today);
  const byMember = new Map<number, string[]>();
  for (const id of memberIds) byMember.set(id, []);
  for (const o of todays) {
    const label = o.event.allDay || !o.event.startTime ? o.event.title : `${formatTime(o.event.startTime)} ${o.event.title}`;
    const to = o.event.ownerId === null ? memberIds : memberIds.filter((id) => id === o.event.ownerId);
    for (const id of to) byMember.get(id)!.push(label);
  }
  for (const [id, labels] of byMember) {
    if (labels.length === 0) continue;
    out.push({
      to: [id],
      pref: "event",
      key: `event:${today}:${id}`,
      title: labels.length === 1 ? "📅 오늘 일정이 있어요" : `📅 오늘 일정 ${labels.length}개가 있어요`,
      body: labels.slice(0, 4).join(" · ") + (labels.length > 4 ? ` 외 ${labels.length - 4}개` : ""),
      url: "/wedding/calendar",
    });
  }

  // 3) 결혼 준비 결제 예정일(아직 안 낸 것): 3일 전·당일
  for (const b of budget) {
    if (b.paid || !b.dueDate) continue;
    const left = diffDays(today, b.dueDate);
    if (left !== 3 && left !== 0) continue;
    const amount = b.budget > 0 ? ` · ${formatWon(b.budget)}` : "";
    out.push({
      to: memberIds,
      pref: "event",
      key: `budget:${today}:${b.id}`,
      title: left === 0 ? `💳 오늘 ${b.item} 결제일이에요` : `💳 ${b.item} 결제일이 3일 남았어요`,
      body: `${b.category}${amount}`,
      url: "/wedding/budget",
    });
  }
  return out;
}

/** 상대방이 무언가 등록했을 때 보낼 알림. 알릴 필요 없는 항목이면 null. */
export function activityMessage(
  resource: string,
  v: Record<string, unknown>,
  actor: string,
): { title: string; body: string; url: string } | null {
  const won = (n: unknown) => formatWon(Number(n) || 0);
  switch (resource) {
    case "expenses":
      return {
        title: `💸 ${actor}님이 지출을 기록했어요`,
        body: `${v.category} ${won(v.amount)}${v.memo ? ` · ${v.memo}` : ""}`,
        url: "/wedding/money",
      };
    case "savings":
      return {
        title: `🌱 ${actor}님이 ${v.kind === "invest" ? "투자" : "적금"}을 기록했어요`,
        body: `${v.name} ${won(v.amount)}${v.repeat === "weekly" ? " · 매주" : v.repeat === "monthly" ? " · 매달" : v.repeat === "yearly" ? " · 매년" : ""}`,
        url: "/wedding/money",
      };
    case "fixed":
      return { title: `📌 ${actor}님이 고정비를 추가했어요`, body: `${v.name} ${won(v.amount)}`, url: "/wedding/money" };
    case "incomes":
      return { title: `💰 ${actor}님이 수입을 기록했어요`, body: `${v.label} · ${v.month}`, url: "/wedding/money" };
    case "events": {
      const date = String(v.start_date ?? "").slice(5).replace("-", "/");
      return { title: `📅 ${actor}님이 일정을 추가했어요`, body: `${date} ${v.title}`, url: "/wedding/calendar" };
    }
    case "ddays":
      return { title: `💕 ${actor}님이 디데이를 추가했어요`, body: `${v.emoji ?? ""} ${v.title}`.trim(), url: "/wedding/us" };
    case "trips":
      return {
        title: `✈️ ${actor}님이 여행 계획을 만들었어요`,
        body: `${v.title}${v.destination ? ` · ${v.destination}` : ""}`,
        url: "/wedding/trips",
      };
    case "todos":
      // '우리' 할일만 상대에게 알린다(개인 할일까지 알리면 너무 잦다). 비밀 할일은 절대 알리지 않는다.
      if (v.owner_id !== null || v.secret === true) return null;
      return {
        title: `✅ ${actor}님이 우리 할일을 추가했어요`,
        body: `${String(v.date ?? "").slice(5).replace("-", "/")} ${v.title}`,
        url: "/wedding/calendar",
      };
    case "debt-payments":
      return { title: `💸 ${actor}님이 상환 입금을 기록했어요`, body: won(v.amount), url: "/wedding/money?tab=debts" };
    case "budget":
      return { title: `💍 ${actor}님이 결혼 준비 항목을 추가했어요`, body: String(v.item), url: "/wedding/budget" };
    default:
      return null;
  }
}
