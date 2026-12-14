import { query } from "./db";
import type { MeasurementCadenceType, MeasurementReminderRow } from "./db";
import { addDaysToKey, addMonthsToDateKey } from "./date";

export async function listMeasurementReminders(memberId: number): Promise<MeasurementReminderRow[]> {
  const { rows } = await query<MeasurementReminderRow>(
    `SELECT * FROM member_measurement_reminders WHERE member_id = $1 ORDER BY created_at ASC`,
    [memberId],
  );
  return rows;
}

export async function getMeasurementReminderById(id: number): Promise<MeasurementReminderRow | null> {
  const { rows } = await query<MeasurementReminderRow>(
    `SELECT * FROM member_measurement_reminders WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function createMeasurementReminder(
  memberId: number,
  input: { cadenceType: MeasurementCadenceType; intervalCount: number; message: string },
): Promise<MeasurementReminderRow> {
  const { rows } = await query<MeasurementReminderRow>(
    `INSERT INTO member_measurement_reminders (member_id, cadence_type, interval_count, message)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [memberId, input.cadenceType, input.intervalCount, input.message],
  );
  return rows[0];
}

export async function updateMeasurementReminder(
  id: number,
  input: { cadenceType: MeasurementCadenceType; intervalCount: number; message: string },
): Promise<MeasurementReminderRow | null> {
  const { rows } = await query<MeasurementReminderRow>(
    `UPDATE member_measurement_reminders
     SET cadence_type = $2, interval_count = $3, message = $4, updated_at = now()
     WHERE id = $1 RETURNING *`,
    [id, input.cadenceType, input.intervalCount, input.message],
  );
  return rows[0] ?? null;
}

export async function deleteMeasurementReminder(id: number): Promise<MeasurementReminderRow | null> {
  const { rows } = await query<MeasurementReminderRow>(
    `DELETE FROM member_measurement_reminders WHERE id = $1 RETURNING *`,
    [id],
  );
  return rows[0] ?? null;
}

/** PT 일지에 "오늘 측정함"을 체크하고 저장하면 호출 — 다음 주기 계산의
    기준점을 이 날짜로 옮긴다. */
export async function markMeasured(id: number, dateKey: string): Promise<void> {
  await query(
    `UPDATE member_measurement_reminders SET last_measured_at = $2, updated_at = now() WHERE id = $1`,
    [id, dateKey],
  );
}

async function isReminderDue(
  reminder: MeasurementReminderRow,
  logDateKey: string,
  memberCreatedAtKey: string,
): Promise<boolean> {
  const anchor = reminder.last_measured_at ?? memberCreatedAtKey;
  if (reminder.cadence_type === "session") {
    const { rows } = await query<{ count: string }>(
      `SELECT COUNT(*) FROM class_sessions
       WHERE member_id = $1 AND status <> 'cancelled' AND entry_type = 'session'
         AND session_date > $2 AND session_date <= $3`,
      [reminder.member_id, anchor, logDateKey],
    );
    return Number(rows[0]?.count ?? 0) >= reminder.interval_count;
  }
  if (reminder.cadence_type === "week") {
    return logDateKey >= addDaysToKey(anchor, reminder.interval_count * 7);
  }
  return logDateKey >= addMonthsToDateKey(anchor, reminder.interval_count);
}

/** 새 PT 일지를 작성하려는 날짜(logDateKey) 기준으로, 이 회원에게 설정된
    측정 알림 중 때가 된 것만 모두 돌려준다(회원 하나당 여러 개 둘 수 있어서
    — 예: 매주 운동기록 + 매달 인바디). "주"·"달" 기준은 마지막 측정일(없으면
    회원 등록일)부터 다음 주기가 된 날짜를 지났으면 그대로 due로 본다 —
    중간에 수업이 없던 날이 있어도 그다음 실제 PT 일지에서 자동으로 알림이
    뜨므로, 별도로 "한 주 미루기" 상태를 따로 저장할 필요가 없다. "회차"
    기준은 마지막 측정 이후 실제로 진행한(취소되지 않은) 수업 수를 센다. */
export async function computeDueMeasurementReminders(
  memberId: number,
  logDateKey: string,
  memberCreatedAtKey: string,
): Promise<{ id: number; message: string }[]> {
  const reminders = await listMeasurementReminders(memberId);
  const due: { id: number; message: string }[] = [];
  for (const reminder of reminders) {
    if (await isReminderDue(reminder, logDateKey, memberCreatedAtKey)) {
      due.push({ id: reminder.id, message: reminder.message });
    }
  }
  return due;
}
