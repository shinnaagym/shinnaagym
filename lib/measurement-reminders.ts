import { query } from "./db";
import type { MeasurementCadenceType, MeasurementReminderRow } from "./db";
import { addDaysToKey, addMonthsToDateKey } from "./date";

export async function getMeasurementReminder(memberId: number): Promise<MeasurementReminderRow | null> {
  const { rows } = await query<MeasurementReminderRow>(
    `SELECT * FROM member_measurement_reminders WHERE member_id = $1`,
    [memberId],
  );
  return rows[0] ?? null;
}

export async function upsertMeasurementReminder(
  memberId: number,
  input: { cadenceType: MeasurementCadenceType; intervalCount: number; message: string },
): Promise<MeasurementReminderRow> {
  const { rows } = await query<MeasurementReminderRow>(
    `INSERT INTO member_measurement_reminders (member_id, cadence_type, interval_count, message)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (member_id) DO UPDATE SET
       cadence_type = EXCLUDED.cadence_type,
       interval_count = EXCLUDED.interval_count,
       message = EXCLUDED.message,
       updated_at = now()
     RETURNING *`,
    [memberId, input.cadenceType, input.intervalCount, input.message],
  );
  return rows[0];
}

export async function deleteMeasurementReminder(memberId: number): Promise<MeasurementReminderRow | null> {
  const { rows } = await query<MeasurementReminderRow>(
    `DELETE FROM member_measurement_reminders WHERE member_id = $1 RETURNING *`,
    [memberId],
  );
  return rows[0] ?? null;
}

/** PT 일지에 "오늘 측정함"을 체크하고 저장하면 호출 — 다음 주기 계산의
    기준점을 이 날짜로 옮긴다. */
export async function markMeasured(memberId: number, dateKey: string): Promise<void> {
  await query(
    `UPDATE member_measurement_reminders SET last_measured_at = $2, updated_at = now() WHERE member_id = $1`,
    [memberId, dateKey],
  );
}

/** 새 PT 일지를 작성하려는 날짜(logDateKey) 기준으로 측정 알림을 띄워야
    하는지 계산한다. "주"·"달" 기준은 마지막 측정일(없으면 회원 등록일)부터
    다음 주기가 된 날짜를 지났으면 그대로 due로 본다 — 중간에 수업이 없던
    날이 있어도 그다음 실제 PT 일지에서 자동으로 알림이 뜨므로, 별도로
    "한 주 미루기" 상태를 따로 저장할 필요가 없다. "회차" 기준은 마지막
    측정 이후 실제로 진행한(취소되지 않은) 수업 수를 세어 비교한다. */
export async function computeMeasurementDue(
  memberId: number,
  logDateKey: string,
  memberCreatedAtKey: string,
): Promise<{ isDue: boolean; message: string } | null> {
  const reminder = await getMeasurementReminder(memberId);
  if (!reminder) return null;
  const anchor = reminder.last_measured_at ?? memberCreatedAtKey;

  let isDue: boolean;
  if (reminder.cadence_type === "session") {
    const { rows } = await query<{ count: string }>(
      `SELECT COUNT(*) FROM class_sessions
       WHERE member_id = $1 AND status <> 'cancelled' AND entry_type = 'session'
         AND session_date > $2 AND session_date <= $3`,
      [memberId, anchor, logDateKey],
    );
    isDue = Number(rows[0]?.count ?? 0) >= reminder.interval_count;
  } else if (reminder.cadence_type === "week") {
    isDue = logDateKey >= addDaysToKey(anchor, reminder.interval_count * 7);
  } else {
    isDue = logDateKey >= addMonthsToDateKey(anchor, reminder.interval_count);
  }

  return { isDue, message: reminder.message };
}
