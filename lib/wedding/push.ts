// 휴대폰 푸시 알림(웹 푸시) — 서버 전용.
// VAPID 키는 환경변수 설정 없이 쓰도록 처음 필요할 때 생성해 wedding_settings에 보관한다.
import webpush from "web-push";
import { query } from "../db";

export type NotifyPref = "dday" | "event" | "activity";
export const PREF_COLUMN: Record<NotifyPref, string> = {
  dday: "notify_dday",
  event: "notify_event",
  activity: "notify_activity",
};

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

let cachedKeys: { publicKey: string; privateKey: string } | null = null;

async function vapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  if (cachedKeys) return cachedKeys;
  const read = async () => {
    const { rows } = await query<{ key: string; value: string }>(
      `SELECT key, value FROM wedding_settings WHERE key IN ('vapid_public', 'vapid_private')`,
    );
    const m = new Map(rows.map((r) => [r.key, r.value]));
    const publicKey = m.get("vapid_public");
    const privateKey = m.get("vapid_private");
    return publicKey && privateKey ? { publicKey, privateKey } : null;
  };
  let keys = await read();
  if (!keys) {
    const k = webpush.generateVAPIDKeys();
    // 동시에 두 요청이 만들면 먼저 들어간 쪽만 남는다(ON CONFLICT DO NOTHING 후 다시 읽음).
    await query(
      `INSERT INTO wedding_settings (key, value) VALUES ('vapid_public', $1), ('vapid_private', $2)
       ON CONFLICT (key) DO NOTHING`,
      [k.publicKey, k.privateKey],
    );
    keys = await read();
  }
  cachedKeys = keys!;
  return cachedKeys;
}

export async function getVapidPublicKey(): Promise<string> {
  return (await vapidKeys()).publicKey;
}

export async function saveSubscription(memberId: number, endpoint: string, p256dh: string, auth: string) {
  await query(
    `INSERT INTO wedding_push_subs (endpoint, member_id, p256dh, auth) VALUES ($1, $2, $3, $4)
     ON CONFLICT (endpoint) DO UPDATE SET member_id = EXCLUDED.member_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
    [endpoint, memberId, p256dh, auth],
  );
}

export async function deleteSubscription(endpoint: string, memberId: number) {
  await query(`DELETE FROM wedding_push_subs WHERE endpoint = $1 AND member_id = $2`, [endpoint, memberId]);
}

export interface PushPrefs {
  dday: boolean;
  event: boolean;
  activity: boolean;
}

export async function getPushPrefs(memberId: number): Promise<PushPrefs> {
  const { rows } = await query<{ notify_dday: boolean; notify_event: boolean; notify_activity: boolean }>(
    `SELECT notify_dday, notify_event, notify_activity FROM wedding_members WHERE id = $1`,
    [memberId],
  );
  const r = rows[0];
  return { dday: r?.notify_dday ?? true, event: r?.notify_event ?? true, activity: r?.notify_activity ?? true };
}

export async function setPushPref(memberId: number, pref: NotifyPref, on: boolean) {
  await query(`UPDATE wedding_members SET ${PREF_COLUMN[pref]} = $2 WHERE id = $1`, [memberId, on]);
}

/** 오래된 중복 방지 기록 정리(한 달 지난 것). */
export async function prunePushLog() {
  await query(`DELETE FROM wedding_push_log WHERE sent_at < now() - interval '30 days'`);
}

/** 매일 알림 중복 방지: 처음 기록되는 key면 true. */
export async function claimPushKey(key: string): Promise<boolean> {
  const { rowCount } = await query(`INSERT INTO wedding_push_log (key) VALUES ($1) ON CONFLICT DO NOTHING`, [key]);
  return (rowCount ?? 0) > 0;
}

/** 지정한 구성원들의 모든 기기로 보낸다. pref를 주면 그 알림을 끈 사람은 뺀다. 보낸 기기 수를 돌려준다. */
export async function sendToMembers(memberIds: number[], payload: PushPayload, pref?: NotifyPref): Promise<number> {
  if (memberIds.length === 0) return 0;
  const { rows } = await query<{ endpoint: string; member_id: number; p256dh: string; auth: string }>(
    `SELECT s.endpoint, s.member_id, s.p256dh, s.auth FROM wedding_push_subs s
     JOIN wedding_members m ON m.id = s.member_id
     WHERE s.member_id = ANY($1::int[]) ${pref ? `AND m.${PREF_COLUMN[pref]}` : ""}`,
    [memberIds],
  );
  if (rows.length === 0) return 0;
  const keys = await vapidKeys();
  const body = JSON.stringify(payload);
  const results = await Promise.allSettled(
    rows.map((s) =>
      webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
        TTL: 24 * 60 * 60,
        vapidDetails: { subject: "https://shinnaagym.vercel.app/wedding", ...keys },
      }),
    ),
  );
  let sent = 0;
  await Promise.all(
    results.map(async (r, i) => {
      if (r.status === "fulfilled") {
        sent++;
        return;
      }
      const status = (r.reason as { statusCode?: number })?.statusCode;
      // 404/410: 앱을 지웠거나 알림을 끈 기기 — 구독을 정리한다.
      if (status === 404 || status === 410) {
        await query(`DELETE FROM wedding_push_subs WHERE endpoint = $1`, [rows[i].endpoint]);
      } else {
        console.error("[wedding push] send failed", status, (r.reason as Error)?.message);
      }
    }),
  );
  return sent;
}
