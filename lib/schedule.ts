import { randomBytes } from "crypto";
import { cache } from "react";
import { revalidateTag, unstable_cache } from "next/cache";
import { query } from "./db";
import type {
  ClassSessionRow,
  ClosedSlotRow,
  CoachRow,
  EmploymentType,
  FixedSlotRow,
  FixedSlotType,
  HolidayRow,
  MemberRow,
  MemberStatus,
  PackageRow,
  PaymentMethod,
  PtType,
  SessionStatus,
} from "./db";
import {
  addDaysToKey,
  addMonthsToKey,
  isMoreThanDaysAgo,
  koreaTodayKey,
  monthKeyRange,
  monthKeysRange,
  weekdayIndexMonFirst,
} from "./date";
import { LEAVE_TYPE_OPTIONS, PURPOSE_LABELS, scheduleHoursForWeekday, type DayHours } from "./constants";

// ---- 코치 ----

// 코치 목록은 거의 바뀌지 않는 참조성 데이터라, 관리자 페이지를 오갈 때마다
// 매번 다시 조회하지 않도록 캐싱한다. 실제로 코치 정보가 바뀌면(추가/재직상태/
// 연락처 변경) 아래 mutate 함수들이 즉시 revalidateTag로 캐시를 무효화한다.
export const listCoaches = unstable_cache(
  async (activeOnly = false): Promise<CoachRow[]> => {
    const result = await query<CoachRow>(
      activeOnly
        ? `SELECT * FROM coaches WHERE active = true ORDER BY id ASC`
        : `SELECT * FROM coaches ORDER BY id ASC`,
    );
    return result.rows;
  },
  ["list-coaches"],
  { tags: ["coaches"], revalidate: 300 },
);

export async function addCoach(name: string, phone = ""): Promise<CoachRow> {
  const result = await query<CoachRow>(
    `INSERT INTO coaches (name, phone) VALUES ($1, $2) RETURNING *`,
    [name, phone],
  );
  revalidateTag("coaches", { expire: 0 });
  return result.rows[0];
}

export async function setCoachActive(id: number, active: boolean): Promise<void> {
  await query(
    `UPDATE coaches SET active = $2, deactivated_at = CASE WHEN $2 THEN NULL ELSE now() END WHERE id = $1`,
    [id, active],
  );
  revalidateTag("coaches", { expire: 0 });
}

export async function setCoachPhone(id: number, phone: string): Promise<void> {
  await query(`UPDATE coaches SET phone = $2 WHERE id = $1`, [id, phone]);
  revalidateTag("coaches", { expire: 0 });
}

export async function setCoachBirthday(id: number, birthday: string): Promise<void> {
  await query(`UPDATE coaches SET birthday = $2 WHERE id = $1`, [id, birthday]);
  revalidateTag("coaches", { expire: 0 });
}

export async function setCoachEmploymentInfo(
  id: number,
  info: { employmentType: EmploymentType; hiredAt: string; isTeamLead: boolean },
): Promise<void> {
  await query(
    `UPDATE coaches SET employment_type = $2, hired_at = $3, is_team_lead = $4 WHERE id = $1`,
    [id, info.employmentType, info.hiredAt, info.isTeamLead],
  );
  revalidateTag("coaches", { expire: 0 });
}

/** 대표가 급여 계산 페이지에서 신고하는 4대보험 산정 기준 보수월액을
    저장한다. null이면 신고 해제(당월 급여 기준 계산으로 되돌림). */
export async function setCoachDeclaredMonthlyCompensation(
  id: number,
  amount: number | null,
): Promise<void> {
  await query(`UPDATE coaches SET declared_monthly_compensation = $2 WHERE id = $1`, [id, amount]);
  revalidateTag("coaches", { expire: 0 });
}

/** 월 의무수업(타임) 횟수를 근속기간과 무관하게 고정한다. null이면 고정
    해제(근속기간 기준 자동 계산으로 되돌림) — lib/payroll/calculate.ts의
    monthlyMandatorySessionsFor 참고. */
export async function setCoachMandatorySessionsOverride(
  id: number,
  sessions: number | null,
): Promise<void> {
  await query(`UPDATE coaches SET mandatory_sessions_override = $2 WHERE id = $1`, [id, sessions]);
  revalidateTag("coaches", { expire: 0 });
}

/** 코치별 담당 활성 회원 수 (퇴사 처리 전 경고용). */
/** 회원 관리 화면의 필터 목록(members-view.tsx의 filtered)과 같은 기준으로
    센다 — 상담 단계(is_lead) 회원, 삭제된 회원은 빼고, 2:1 짝은 한 쌍을
    한 명으로만(먼저 등록된 쪽만) 센다. 코치 관리 화면의 "담당 N명"이 회원
    관리 화면의 실제 활성 인원수와 항상 일치하게 하기 위함. */
export async function getActiveMemberCountsByCoach(): Promise<Record<number, number>> {
  const result = await query<{ coach_id: number; count: string }>(
    `SELECT coach_id, COUNT(*) as count FROM members
     WHERE coach_id IS NOT NULL AND status = 'active' AND is_lead = false AND deleted_at IS NULL
       AND (duo_partner_id IS NULL OR duo_partner_id > id)
     GROUP BY coach_id`,
  );
  return Object.fromEntries(result.rows.map((r) => [r.coach_id, Number(r.count)]));
}

// ---- 토요일 당직 ----

/** setDutyOverride에서 "토요일이 아님" / "월 1회 초과"처럼 요청 자체를 거부해야
    할 때 던지는 에러. API 라우트에서 이 타입만 400으로 변환한다. */
export class DutyAssignmentError extends Error {}

export interface DutyOverride {
  coachId: number | null;
  coachName: string | null;
}

/** 특정 날짜들에 대한 당직 배정을 조회한다. 캐싱하지 않는다 — 스케줄표를 볼
    때마다 실시간으로 반영돼야 한다. */
export async function getDutyOverridesForDates(
  dateKeys: string[],
): Promise<Record<string, DutyOverride>> {
  if (dateKeys.length === 0) return {};
  const result = await query<{ override_date: string; coach_id: number | null; coach_name: string | null }>(
    `SELECT o.override_date, o.coach_id, c.name AS coach_name
     FROM duty_overrides o LEFT JOIN coaches c ON c.id = o.coach_id
     WHERE o.override_date = ANY($1)`,
    [dateKeys],
  );
  return Object.fromEntries(
    result.rows.map((r) => [r.override_date, { coachId: r.coach_id, coachName: r.coach_name }]),
  );
}

/** "YYYY-MM" 한 달 전체의 당직 배정을 조회한다(설정 페이지 캘린더용). */
export async function getDutyOverridesForMonth(
  monthKey: string,
): Promise<Record<string, DutyOverride>> {
  const [from, to] = monthKeyRange(monthKey);
  const result = await query<{ override_date: string; coach_id: number | null; coach_name: string | null }>(
    `SELECT o.override_date, o.coach_id, c.name AS coach_name
     FROM duty_overrides o LEFT JOIN coaches c ON c.id = o.coach_id
     WHERE o.override_date >= $1 AND o.override_date < $2`,
    [from, to],
  );
  return Object.fromEntries(
    result.rows.map((r) => [r.override_date, { coachId: r.coach_id, coachName: r.coach_name }]),
  );
}

/** coachId가 undefined면 이 날짜의 당직 지정을 지운다. null이면 "이 날짜는
    당직자 없음"을 명시적으로 저장한다. 실제 코치를 배정할 때는 토요일 또는
    등록된 공휴일인지만 검증한다 — 같은 코치가 한 달에 몇 번 당직을 서는지는
    막지 않는다(급여 계산에서 월 1회까지는 정직원 역할로, 2회부터는 시간외수당
    대상으로 자동 반영된다. lib/payroll.ts 참고). */
export async function setDutyOverride(
  date: string,
  coachId: number | null | undefined,
): Promise<void> {
  if (coachId === undefined) {
    await query(`DELETE FROM duty_overrides WHERE override_date = $1`, [date]);
    return;
  }
  if (coachId === null) {
    await query(
      `INSERT INTO duty_overrides (override_date, coach_id) VALUES ($1, NULL)
       ON CONFLICT (override_date) DO UPDATE SET coach_id = NULL`,
      [date],
    );
    return;
  }
  const jsWeekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (jsWeekday !== 6) {
    const holidayCheck = await query(`SELECT 1 FROM holidays WHERE holiday_date = $1`, [date]);
    if (holidayCheck.rows.length === 0) {
      throw new DutyAssignmentError("당직은 토요일 또는 공휴일에만 배정할 수 있어요.");
    }
  }
  await query(
    `INSERT INTO duty_overrides (override_date, coach_id) VALUES ($1, $2)
     ON CONFLICT (override_date) DO UPDATE SET coach_id = EXCLUDED.coach_id`,
    [date, coachId],
  );
}

// ---- 코치별 근무시간(평일/토요일) ----

/** weekdayStarts/weekdayEnds는 5개 배열(0=월 ~ 4=금) — 요일별로 다른 근무시간을 쓸 수 있다. */
export interface CoachWorkingHours {
  weekdayStarts: number[];
  weekdayEnds: number[];
  saturdayStart: number;
  saturdayEnd: number;
}

// 코치 목록과 마찬가지로 자주 바뀌지 않는 참조성 데이터라 캐싱한다.
export const getCoachWorkingHours = unstable_cache(
  async (): Promise<Record<number, CoachWorkingHours>> => {
    const result = await query<{
      coach_id: number;
      weekday_starts: number[];
      weekday_ends: number[];
      saturday_start: number;
      saturday_end: number;
    }>(`SELECT * FROM coach_working_hours`);
    return Object.fromEntries(
      result.rows.map((r) => [
        r.coach_id,
        {
          weekdayStarts: r.weekday_starts,
          weekdayEnds: r.weekday_ends,
          saturdayStart: r.saturday_start,
          saturdayEnd: r.saturday_end,
        },
      ]),
    );
  },
  ["coach-working-hours"],
  { tags: ["coach-working-hours"], revalidate: 300 },
);

/** hours가 null이면 그 코치의 근무시간 제한을 지워 "제한 없음"으로 되돌린다. */
export async function setCoachWorkingHours(
  coachId: number,
  hours: CoachWorkingHours | null,
): Promise<void> {
  if (hours === null) {
    await query(`DELETE FROM coach_working_hours WHERE coach_id = $1`, [coachId]);
  } else {
    // weekday_start/weekday_end(옛 단일 값 컬럼)는 더 이상 근무시간 판단에 쓰이지
    // 않지만 NOT NULL이라 월요일 값으로 채워 둔다.
    await query(
      `INSERT INTO coach_working_hours
         (coach_id, weekday_start, weekday_end, weekday_starts, weekday_ends, saturday_start, saturday_end)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (coach_id) DO UPDATE SET
         weekday_start = EXCLUDED.weekday_start, weekday_end = EXCLUDED.weekday_end,
         weekday_starts = EXCLUDED.weekday_starts, weekday_ends = EXCLUDED.weekday_ends,
         saturday_start = EXCLUDED.saturday_start, saturday_end = EXCLUDED.saturday_end`,
      [
        coachId,
        hours.weekdayStarts[0],
        hours.weekdayEnds[0],
        hours.weekdayStarts,
        hours.weekdayEnds,
        hours.saturdayStart,
        hours.saturdayEnd,
      ],
    );
  }
  revalidateTag("coach-working-hours", { expire: 0 });
}

// ---- 공휴일 ----

// 공휴일도 코치 목록과 마찬가지로 자주 바뀌지 않는 참조성 데이터라 캐싱한다.
export const listHolidays = unstable_cache(
  async (): Promise<HolidayRow[]> => {
    const result = await query<HolidayRow>(
      `SELECT * FROM holidays ORDER BY holiday_date ASC`,
    );
    return result.rows;
  },
  ["list-holidays"],
  { tags: ["holidays"], revalidate: 300 },
);

export async function addHoliday(date: string, name: string, closed = false): Promise<void> {
  await query(
    `INSERT INTO holidays (holiday_date, name, closed) VALUES ($1, $2, $3)
     ON CONFLICT (holiday_date) DO UPDATE SET name = EXCLUDED.name, closed = EXCLUDED.closed`,
    [date, name, closed],
  );
  revalidateTag("holidays", { expire: 0 });
}

export async function removeHoliday(date: string): Promise<void> {
  await query(`DELETE FROM holidays WHERE holiday_date = $1`, [date]);
  revalidateTag("holidays", { expire: 0 });
}

/** dateKey(YYYY-MM-DD) 요일 + 공휴일 여부를 반영한 실제 운영시간. */
export async function getDayHours(dateKey: string): Promise<DayHours> {
  const [y, m, d] = dateKey.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const holidayResult = await query<HolidayRow>(
    `SELECT * FROM holidays WHERE holiday_date = $1`,
    [dateKey],
  );
  const holiday = holidayResult.rows[0];
  return scheduleHoursForWeekday(weekday, !!holiday, holiday?.closed ?? false);
}

/** 여러 날짜의 운영시간을 한 번의 공휴일 조회로 계산 (그리드 렌더링용). */
export async function getDayHoursForRange(
  dateKeys: string[],
): Promise<Record<string, DayHours>> {
  const result = await query<HolidayRow>(
    `SELECT * FROM holidays WHERE holiday_date = ANY($1)`,
    [dateKeys],
  );
  const holidayMap = new Map(result.rows.map((r) => [r.holiday_date, r]));
  const map: Record<string, DayHours> = {};
  for (const key of dateKeys) {
    const [y, m, d] = key.split("-").map(Number);
    const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const holiday = holidayMap.get(key);
    map[key] = scheduleHoursForWeekday(weekday, !!holiday, holiday?.closed ?? false);
  }
  return map;
}

// ---- 회원 & 세션권 ----

function generateMemberToken(): string {
  return randomBytes(9).toString("base64url");
}

export interface MemberInput {
  name: string;
  phone: string;
  coachId: number | null;
  notes: string;
  referrer?: string;
  availableTimes?: string;
  /** "가능한 요일·시간" 그리드에서 고른 칸("weekday-hour" 형태). */
  availableSlots?: string[];
  followupStatus?: string;
  followupMemo?: string;
  improvementDirection?: string;
  consultationNote?: string;
  /** true면 결제 전 상담 단계로만 만들어, 회원 관리 목록에는 보이지 않는다. */
  isLead?: boolean;
  /** true면 "대기자 명단"에 표시된다 — 결제로 정식 등록되는 순간 자동으로 꺼진다. */
  isWaitlisted?: boolean;
}

export async function createMember(input: MemberInput): Promise<MemberRow> {
  const result = await query<MemberRow>(
    `INSERT INTO members (name, phone, coach_id, notes, referrer, available_times, available_slots, token, is_lead, is_waitlisted)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [
      input.name,
      input.phone,
      input.coachId,
      input.notes,
      input.referrer ?? "",
      input.availableTimes ?? "",
      input.availableSlots ?? [],
      generateMemberToken(),
      input.isLead ?? false,
      input.isWaitlisted ?? false,
    ],
  );
  return result.rows[0];
}

export async function updateMember(
  id: number,
  input: Partial<MemberInput> & { status?: MemberStatus },
): Promise<void> {
  const fields: string[] = [];
  const values: unknown[] = [];
  let i = 1;

  if (input.name !== undefined) {
    fields.push(`name = $${++i}`);
    values.push(input.name);
  }
  if (input.phone !== undefined) {
    fields.push(`phone = $${++i}`);
    values.push(input.phone);
  }
  if (input.coachId !== undefined) {
    fields.push(`coach_id = $${++i}`);
    values.push(input.coachId);
  }
  if (input.notes !== undefined) {
    fields.push(`notes = $${++i}`);
    values.push(input.notes);
  }
  if (input.referrer !== undefined) {
    fields.push(`referrer = $${++i}`);
    values.push(input.referrer);
  }
  if (input.availableTimes !== undefined) {
    fields.push(`available_times = $${++i}`);
    values.push(input.availableTimes);
  }
  if (input.availableSlots !== undefined) {
    fields.push(`available_slots = $${++i}`);
    values.push(input.availableSlots);
  }
  if (input.followupStatus !== undefined) {
    fields.push(`followup_status = $${++i}`);
    values.push(input.followupStatus);
    fields.push(`followup_updated_at = now()`);
  }
  if (input.followupMemo !== undefined) {
    fields.push(`followup_memo = $${++i}`);
    values.push(input.followupMemo);
  }
  if (input.isLead !== undefined) {
    fields.push(`is_lead = $${++i}`);
    values.push(input.isLead);
  }
  if (input.isWaitlisted !== undefined) {
    fields.push(`is_waitlisted = $${++i}`);
    values.push(input.isWaitlisted);
  }
  if (input.improvementDirection !== undefined) {
    fields.push(`improvement_direction = $${++i}`);
    values.push(input.improvementDirection);
  }
  if (input.consultationNote !== undefined) {
    fields.push(`consultation_note = $${++i}`);
    values.push(input.consultationNote);
  }
  if (input.status !== undefined) {
    fields.push(`status = $${++i}`);
    values.push(input.status);
  }
  if (fields.length === 0) return;

  await query(`UPDATE members SET ${fields.join(", ")} WHERE id = $1`, [id, ...values]);
}

/** 2:1 PT 짝 관계를 맺거나 끊는다. duo_partner_id는 항상 서로를 가리켜야 하므로,
    이 함수를 거치지 않고 한쪽만 직접 UPDATE하면 안 된다. partnerId가 null이면
    현재 짝과의 관계만 끊고, 값이 있으면 memberId·partnerId 각각 기존에 다른
    회원과 짝이었더라도 그 관계를 먼저 끊은 뒤 서로를 새로 짝짓는다. */
export async function setDuoPartner(memberId: number, partnerId: number | null): Promise<void> {
  const current = await getMemberById(memberId);
  if (!current) return;
  const prevPartnerId = current.duo_partner_id;
  if (prevPartnerId === partnerId) return;

  if (prevPartnerId != null) {
    await query(
      `UPDATE members SET duo_partner_id = NULL WHERE id = $1 AND duo_partner_id = $2`,
      [prevPartnerId, memberId],
    );
  }
  if (partnerId != null) {
    // 새 짝이 이미 다른 회원과 짝이었다면 그 관계도 끊어(한 회원이 동시에 두
    // 명과 짝일 수 없으므로) 대칭이 깨지지 않게 한다.
    await query(
      `UPDATE members SET duo_partner_id = NULL WHERE id = (SELECT duo_partner_id FROM members WHERE id = $1) AND duo_partner_id = $1`,
      [partnerId],
    );
    await query(`UPDATE members SET duo_partner_id = $2 WHERE id = $1`, [partnerId, memberId]);
  }
  await query(`UPDATE members SET duo_partner_id = $2 WHERE id = $1`, [memberId, partnerId]);
}

/** 회원을 소프트 삭제한다 — 행 자체는 남기고 deleted_at만 채운다. 이렇게 해야
    packages/class_sessions가 가리키는 member_id가 계속 유효해서 신규·재등록
    월별 통계가 삭제 후에도 그대로 남고, followup_status를 "이탈"로 넘겨 재등록
    관리 화면의 이탈 집계에도 곧바로 반영된다. */
export async function deleteMember(id: number): Promise<void> {
  await query(
    `UPDATE members
     SET deleted_at = now(), status = 'inactive', followup_status = '이탈', followup_updated_at = now()
     WHERE id = $1`,
    [id],
  );
}

/** 오늘(포함) 이후로 예정된 이 회원의 예약을 전부 지우고, 지운 행을 그대로 반환한다
    (회원 삭제 처리의 일부 — 실행취소용 스냅샷). 회원이 없어졌으니 해당 시간대는
    다른 회원이 다시 예약할 수 있도록 비워준다. */
export async function deleteUpcomingSessionsForMember(
  memberId: number,
  todayKey: string,
): Promise<ClassSessionRow[]> {
  const result = await query<ClassSessionRow>(
    `DELETE FROM class_sessions WHERE member_id = $1 AND session_date >= $2 RETURNING *`,
    [memberId, todayKey],
  );
  return result.rows;
}

/** 이 회원의 지난 예약 id 목록(오늘 이전). 회원을 삭제해도 정산 기록으로 남기지만
    (member_id는 NULL로), 실행취소 시 member_id를 되돌리려면 미리 id를 알아둬야 한다. */
export async function listPastSessionIdsForMember(
  memberId: number,
  todayKey: string,
): Promise<number[]> {
  const result = await query<{ id: number }>(
    `SELECT id FROM class_sessions WHERE member_id = $1 AND session_date < $2`,
    [memberId, todayKey],
  );
  return result.rows.map((r) => r.id);
}

export async function listMembers(): Promise<MemberRow[]> {
  const result = await query<MemberRow>(
    `SELECT * FROM members WHERE deleted_at IS NULL ORDER BY name ASC`,
  );
  return result.rows;
}

export interface MemberWithProgress extends MemberRow {
  total_sessions: number;
  done_count: number;
  /** 예약(미래분 포함) + 완료 — 취소만 제외한 전체 회차. "잔여"(done_count 기준)와
      달리 재등록 골든벨처럼 "더 예약할 수 있는 자리가 얼마나 남았는지"를 판단할
      때 쓴다 — done_count만 쓰면 예약은 꽉 찼지만 아직 지나지 않은 회원이
      빠지는 문제가 있다. */
  scheduled_count: number;
  /** 이번 달(KST) 들어 실제로 지난(오늘 포함) 수업 횟수 — 전체 누적인 done_count와
      달리 이번 달치만 센다. 회원 관리 목록의 "지난 달/이번 달 진행횟수" 열에 쓴다. */
  monthly_done_count: number;
  /** 바로 지난 달(KST 기준 통째로 다 지난 달) 진행 횟수. monthly_done_count와
      같은 열에 나란히 보여준다. */
  last_month_done_count: number;
  package_count: number;
  has_next_week_session: boolean;
  latest_pt_type: PtType;
}

export async function listMembersWithProgress(
  nextWeekStart?: string,
  nextWeekEnd?: string,
): Promise<MemberWithProgress[]> {
  const todayKey = koreaTodayKey();
  const monthStart = monthKeyRange(todayKey.slice(0, 7))[0];
  const lastMonthStart = monthKeyRange(addMonthsToKey(todayKey.slice(0, 7), -1))[0];
  const result = await query<MemberWithProgress>(
    `SELECT m.*,
       COALESCE(p.total, 0)::int as total_sessions,
       COALESCE(s.done, 0)::int as done_count,
       COALESCE(s.scheduled, 0)::int as scheduled_count,
       COALESCE(s.monthly_done, 0)::int as monthly_done_count,
       COALESCE(s.last_monthly_done, 0)::int as last_month_done_count,
       COALESCE(p.pkg_count, 0)::int as package_count,
       (nw.member_id IS NOT NULL) as has_next_week_session,
       COALESCE(lp.pt_type, '1:1') as latest_pt_type
     FROM members m
     LEFT JOIN (
       SELECT member_id, SUM(total_sessions) as total, COUNT(*) as pkg_count
       FROM packages GROUP BY member_id
     ) p ON p.member_id = m.id
     LEFT JOIN (
       -- done_count(진행 횟수)·scheduled_count(예약 미래분 포함)·monthly_done_count
       -- (이번 달치만)·last_monthly_done(바로 지난 달치만)는 전부 "취소되지 않은
       -- session" 집계라, class_sessions를 여러 번 훑는 대신 FILTER로 한 번의
       -- 스캔에서 같이 뽑는다. done_count는 오늘(KST) 이전에 실제로 지난 수업만
       -- 센다(미래 예약은 예약 시점에 진행률로 잡히면 안 되므로).
       SELECT member_id,
         COUNT(*) FILTER (WHERE session_date <= $3) as done,
         COUNT(*) as scheduled,
         COUNT(*) FILTER (WHERE session_date >= $4 AND session_date <= $3) as monthly_done,
         COUNT(*) FILTER (WHERE session_date >= $5 AND session_date < $4) as last_monthly_done
       FROM class_sessions
       WHERE entry_type = 'session' AND status <> 'cancelled'
       GROUP BY member_id
     ) s ON s.member_id = m.id
     LEFT JOIN (
       SELECT DISTINCT member_id FROM class_sessions
       WHERE entry_type = 'session' AND status <> 'cancelled'
         AND session_date >= $1 AND session_date <= $2
     ) nw ON nw.member_id = m.id
     LEFT JOIN (
       SELECT DISTINCT ON (member_id) member_id, pt_type
       FROM packages
       ORDER BY member_id, purchased_at DESC
     ) lp ON lp.member_id = m.id
     WHERE m.deleted_at IS NULL
     ORDER BY m.name ASC`,
    [nextWeekStart ?? "9999-12-31", nextWeekEnd ?? "9999-12-31", todayKey, monthStart, lastMonthStart],
  );
  return result.rows;
}

// ---- 고정 시간대 ----

export interface FixedSlotWithMember extends FixedSlotRow {
  member_name: string;
  member_coach_id: number | null;
}

export async function listFixedSlots(): Promise<FixedSlotWithMember[]> {
  const result = await query<FixedSlotWithMember>(
    `SELECT f.*, m.name as member_name, m.coach_id as member_coach_id
     FROM fixed_slots f
     JOIN members m ON m.id = f.member_id
     ORDER BY f.weekday ASC, f.hour ASC, m.name ASC`,
  );
  return result.rows;
}

export async function listFixedSlotsByMember(memberId: number): Promise<FixedSlotRow[]> {
  const result = await query<FixedSlotRow>(
    `SELECT * FROM fixed_slots WHERE member_id = $1 ORDER BY weekday ASC, hour ASC`,
    [memberId],
  );
  return result.rows;
}

export async function addFixedSlot(
  memberId: number,
  weekday: number,
  hour: number,
  slotType: FixedSlotType = "fixed",
): Promise<FixedSlotRow> {
  const result = await query<FixedSlotRow>(
    `INSERT INTO fixed_slots (member_id, weekday, hour, slot_type)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (member_id, weekday, hour) DO UPDATE SET slot_type = EXCLUDED.slot_type
     RETURNING *`,
    [memberId, weekday, hour, slotType],
  );
  return result.rows[0];
}

export async function removeFixedSlot(id: number): Promise<void> {
  await query(`DELETE FROM fixed_slots WHERE id = $1`, [id]);
}

export async function listClosedSlots(): Promise<ClosedSlotRow[]> {
  const result = await query<ClosedSlotRow>(
    `SELECT * FROM closed_slots ORDER BY hour ASC`,
  );
  return result.rows;
}

export async function addClosedSlot(coachId: number, hour: number): Promise<ClosedSlotRow> {
  const result = await query<ClosedSlotRow>(
    `INSERT INTO closed_slots (coach_id, hour)
     VALUES ($1, $2)
     ON CONFLICT (coach_id, hour) DO UPDATE SET coach_id = EXCLUDED.coach_id
     RETURNING *`,
    [coachId, hour],
  );
  return result.rows[0];
}

export async function removeClosedSlot(id: number): Promise<void> {
  await query(`DELETE FROM closed_slots WHERE id = $1`, [id]);
}

/** "고정 회원 시간표"에서 배지를 다른 칸으로 드래그해 놓았을 때, 같은 배정을
    새 요일·시간으로 옮긴다(회원·slotType은 그대로 유지). addFixedSlotWithBackfill과
    같은 충돌 규칙(같은 코치의 "고정" 배정끼리만 막음)을 그대로 적용한다. */
export async function moveFixedSlot(
  id: number,
  weekday: number,
  hour: number,
): Promise<FixedSlotRow> {
  const existing = (await query<FixedSlotRow>(`SELECT * FROM fixed_slots WHERE id = $1`, [id])).rows[0];
  if (!existing) {
    throw new Error("고정 시간대를 찾을 수 없습니다.");
  }
  if (existing.weekday === weekday && existing.hour === hour) {
    return existing;
  }

  // 같은 회원이 이동하려는 칸에 이미 다른 배정(고정이든 다른 가능한 시간이든)을
  // 갖고 있으면 (member_id, weekday, hour) 고유 제약에 걸리므로 미리 막는다.
  const ownConflict = await query<{ id: number }>(
    `SELECT id FROM fixed_slots WHERE member_id = $1 AND weekday = $2 AND hour = $3 AND id <> $4`,
    [existing.member_id, weekday, hour, id],
  );
  if (ownConflict.rows.length > 0) {
    throw new Error("이미 그 시간대에 이 회원의 다른 배정이 있어요.");
  }

  if (existing.slot_type === "fixed") {
    const member = await getMemberById(existing.member_id);
    if (member?.coach_id) {
      const conflict = await query<{ member_name: string }>(
        `SELECT m.name as member_name FROM fixed_slots f
         JOIN members m ON m.id = f.member_id
         WHERE m.coach_id = $1 AND f.weekday = $2 AND f.hour = $3 AND f.member_id <> $4
           AND f.slot_type = 'fixed'`,
        [member.coach_id, weekday, hour, existing.member_id],
      );
      if (conflict.rows.length > 0) {
        throw new Error(`이미 이 시간대에 ${conflict.rows[0].member_name} 회원이 배정되어 있어요.`);
      }
    }
  }

  const result = await query<FixedSlotRow>(
    `UPDATE fixed_slots SET weekday = $1, hour = $2 WHERE id = $3 RETURNING *`,
    [weekday, hour, id],
  );
  return result.rows[0];
}

/** 회원 삭제(소프트 삭제) 시 이 회원의 고정 시간대 배정을 모두 지운다. */
export async function deleteFixedSlotsByMember(memberId: number): Promise<void> {
  await query(`DELETE FROM fixed_slots WHERE member_id = $1`, [memberId]);
}

export interface FixedSlotBackfillResult {
  slot: FixedSlotRow;
  created: number;
  skippedDates: string[];
  createdSessionIds: number[];
}

/**
 * 고정 시간대를 추가하고, 그 요일·시간에 회원의 잔여(미배정) 회차만큼 스케줄표에
 * 실제 주간 반복 예약을 자동 생성한다. 이미 예약이 있는 주는 건너뛰고 계속 다음
 * 주로 넘어가 목표 건수를 채운다(최대 2년치까지만 시도).
 */
export async function addFixedSlotWithBackfill(
  memberId: number,
  weekday: number,
  hour: number,
  slotType: FixedSlotType = "fixed",
): Promise<FixedSlotBackfillResult> {
  const member = await getMemberById(memberId);
  if (!member) {
    throw new Error("회원을 찾을 수 없습니다.");
  }
  if (!member.coach_id) {
    throw new Error("담당 코치를 먼저 지정해주세요.");
  }

  // 한 시간대에는 코치당 "고정"(확정) 배정 회원 한 명만 둘 수 있다. "다른
  // 가능한 시간"(flexible)은 확정 배정이 아니라 후보 표시일 뿐이라 이 충돌
  // 검사에서 제외한다 — 서로 겹쳐도, 심지어 고정 배정과 겹쳐도 상관없다.
  if (slotType === "fixed") {
    const conflict = await query<{ member_name: string }>(
      `SELECT m.name as member_name FROM fixed_slots f
       JOIN members m ON m.id = f.member_id
       WHERE m.coach_id = $1 AND f.weekday = $2 AND f.hour = $3 AND f.member_id <> $4
         AND f.slot_type = 'fixed'`,
      [member.coach_id, weekday, hour, memberId],
    );
    if (conflict.rows.length > 0) {
      throw new Error(`이미 이 시간대에 ${conflict.rows[0].member_name} 회원이 배정되어 있어요.`);
    }
  }

  // 고정 시간대는 "이 요일·시간에는 이 회원이 온다"는 배정 정보만 저장한다.
  // 예전에는 여기서 잔여 회차만큼 스케줄표에 실제 예약을 몇 달치씩 미리
  // 만들어 채워 넣었는데, 그러면 아직 오지 않은 먼 미래 예약들이 회원 상세의
  // "가능한 요일·시간" 목록을 가득 채워 정작 확인해야 할 가까운 예약을
  // 찾기 어렵게 만들었다. 이제는 실제 수업 예약은 스케줄표에서 직접
  // 잡도록 하고, 고정 시간대는 배정 표시 용도로만 쓴다.
  const slot = await addFixedSlot(memberId, weekday, hour, slotType);
  return { slot, created: 0, skippedDates: [], createdSessionIds: [] };
}

export async function getMemberById(id: number): Promise<MemberRow | null> {
  const result = await query<MemberRow>(`SELECT * FROM members WHERE id = $1`, [id]);
  return result.rows[0] ?? null;
}

/** 대기자 명단 — 자리가 없어 아직 등록(결제)하지 못한 사람들. 등록이 되면
    addPackage()에서 자동으로 is_waitlisted가 꺼지므로 여기 보이는 사람은 항상
    "아직 대기 중"이다. */
export async function listWaitlistedMembers(): Promise<MemberRow[]> {
  const result = await query<MemberRow>(
    `SELECT * FROM members WHERE is_waitlisted = true AND deleted_at IS NULL ORDER BY created_at ASC`,
  );
  return result.rows;
}

/** 그 회원이 주어진 날짜 범위(보통 "다음주" 월~일)에 취소되지 않은 수업이
    잡혀있는지. PT 일지 작성 화면에서 "다음주 수업 예약됐는지" 체크 표시에
    쓴다(회원 목록의 "다음주 수업 예약" 표시와 같은 기준). */
export async function hasSessionInRange(
  memberId: number,
  fromKey: string,
  toKey: string,
): Promise<boolean> {
  const result = await query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM class_sessions
       WHERE entry_type = 'session' AND status <> 'cancelled'
         AND member_id = $1 AND session_date >= $2 AND session_date <= $3
     ) as exists`,
    [memberId, fromKey, toKey],
  );
  return result.rows[0]?.exists ?? false;
}

export async function getMemberByToken(token: string): Promise<MemberRow | null> {
  const result = await query<MemberRow>(
    `SELECT * FROM members WHERE token = $1 AND deleted_at IS NULL`,
    [token],
  );
  return result.rows[0] ?? null;
}

export async function addPackage(
  memberId: number,
  totalSessions: number,
  price: number,
  note: string,
  ptType: PtType = "1:1",
  paymentMethod: PaymentMethod = "card",
): Promise<PackageRow> {
  const result = await query<PackageRow>(
    `INSERT INTO packages (member_id, total_sessions, price, note, pt_type, payment_method)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [memberId, totalSessions, price, note, ptType, paymentMethod],
  );
  // 상담 단계(lead)였더라도 실제로 패키지를 결제하면 그 순간 정식 회원이므로
  // 회원 관리 목록에 보이도록 승격한다. 대기자 명단에 있었다면 자리가 생겨
  // 등록된 것이니 명단에서도 자동으로 빠진다.
  await query(
    `UPDATE members SET is_lead = false, is_waitlisted = false WHERE id = $1 AND (is_lead = true OR is_waitlisted = true)`,
    [memberId],
  );
  return result.rows[0];
}

export async function listPackages(memberId: number): Promise<PackageRow[]> {
  const result = await query<PackageRow>(
    `SELECT * FROM packages WHERE member_id = $1 ORDER BY purchased_at ASC`,
    [memberId],
  );
  return result.rows;
}

/**
 * 회원별 최초 결제 시각 — "신규 등록"(패키지를 처음 구매한 시점) 판정에 쓰인다.
 * MIN(purchased_at) GROUP BY member_id는 대상 월과 무관하게 매번 packages
 * 테이블 전체를 훑어야 하는 집계라 인덱스로 줄일 수 없는데, 대시보드 한 번
 * 렌더링에서 이 계산이 필요한 함수(getDashboardOverview/listNewRegistrations/
 * getMonthlyRetentionStats)가 동시에 3곳이라 캐시 없이는 같은 전체 스캔을
 * 3번 반복하게 된다. React의 cache()로 "이번 렌더 한 번" 범위에서만 결과를
 * 공유한다 — unstable_cache(next/cache)는 여러 요청에 걸쳐 결과를 영속화하는
 * 용도라 이런 요청 내부 중복 제거에는 과하고, 실제로 로컬에서 콜드 캐시 상태의
 * 동시 호출이 드물게 빈 값을 돌려주는 경합을 확인해 피했다.
 */
export const getFirstPurchaseDatesByMember = cache(
  async (): Promise<Map<number, Date>> => {
    // 오래된 데이터 중 회원이 이미 없어진(member_id가 NULL인) 패키지가 섞여
    // 있을 수 있다 — 그런 패키지는 누구의 "첫 결제"도 될 수 없으므로 제외한다.
    const result = await query<{ member_id: number; first_at: Date }>(
      `SELECT member_id, MIN(purchased_at) as first_at FROM packages
       WHERE member_id IS NOT NULL GROUP BY member_id`,
    );
    return new Map(result.rows.map((r) => [r.member_id, r.first_at]));
  },
);

export async function updatePackage(
  id: number,
  input: {
    totalSessions?: number;
    price?: number;
    note?: string;
    ptType?: PtType;
    paymentMethod?: PaymentMethod;
  },
): Promise<PackageRow> {
  const fields: string[] = [];
  const values: unknown[] = [];
  let i = 1;

  if (input.totalSessions !== undefined) {
    fields.push(`total_sessions = $${++i}`);
    values.push(input.totalSessions);
  }
  if (input.price !== undefined) {
    fields.push(`price = $${++i}`);
    values.push(input.price);
  }
  if (input.note !== undefined) {
    fields.push(`note = $${++i}`);
    values.push(input.note);
  }
  if (input.ptType !== undefined) {
    fields.push(`pt_type = $${++i}`);
    values.push(input.ptType);
  }
  if (input.paymentMethod !== undefined) {
    fields.push(`payment_method = $${++i}`);
    values.push(input.paymentMethod);
  }

  const result = await query<PackageRow>(
    `UPDATE packages SET ${fields.join(", ")} WHERE id = $1 RETURNING *`,
    [id, ...values],
  );
  return result.rows[0];
}

export async function deletePackage(id: number): Promise<void> {
  await query(`DELETE FROM packages WHERE id = $1`, [id]);
}

export interface MemberProgress {
  totalSessions: number;
  doneCount: number; // 취소 제외, 오늘(KST) 이전까지 실제로 지난 수업 수(미래 예약 제외)
  remaining: number;
}

export async function computeMemberProgress(memberId: number): Promise<MemberProgress> {
  const [packagesResult, doneResult] = await Promise.all([
    query<{ sum: string | null }>(
      `SELECT SUM(total_sessions) as sum FROM packages WHERE member_id = $1`,
      [memberId],
    ),
    query<{ count: string }>(
      `SELECT COUNT(*) as count FROM class_sessions
       WHERE member_id = $1 AND entry_type = 'session' AND status <> 'cancelled'
         AND session_date <= $2`,
      [memberId, koreaTodayKey()],
    ),
  ]);
  const totalSessions = Number(packagesResult.rows[0]?.sum ?? 0);
  const doneCount = Number(doneResult.rows[0]?.count ?? 0);
  return { totalSessions, doneCount, remaining: totalSessions - doneCount };
}

// ---- 수업 세션 ----

export interface SessionWithMember extends ClassSessionRow {
  member_name: string | null;
  coach_name: string;
  // 이 세션이 그 회원의 몇 번째 세션인지(취소 제외, 예약 포함), 그리고 현재까지 구매한 총 회차.
  ordinal: number | null;
  total_sessions: number | null;
}

const SESSION_SELECT_FIELDS = `
  s.*, m.name as member_name, c.name as coach_name,
  (CASE WHEN s.member_id IS NULL THEN NULL ELSE (
    SELECT COUNT(*) FROM class_sessions s2
    WHERE s2.member_id = s.member_id AND s2.status <> 'cancelled' AND s2.entry_type = 'session'
      AND (s2.session_date, s2.session_hour) <= (s.session_date, s.session_hour)
  ) END) as ordinal,
  (CASE WHEN s.member_id IS NULL THEN NULL ELSE (
    SELECT COALESCE(SUM(p.total_sessions), 0) FROM packages p WHERE p.member_id = s.member_id
  ) END) as total_sessions
`;

export interface CoachScheduleStats {
  monthPt: number;
  monthPair: number;
  weekPt: number;
  weekPair: number;
  monthConsultation: number;
  monthNoShowSession: number;
  monthNoShowConsultation: number;
}

/** 스케줄표에서 코치 한 명을 선택했을 때 KPI 카드에 쓰는 코치별 통계(이번 달/이번 주). */
export async function getAllCoachScheduleStats(
  monthKey: string,
  weekStart: string,
  weekEnd: string,
): Promise<Map<number, CoachScheduleStats>> {
  const result = await query<{
    coach_id: number;
    month_pt: string;
    month_pair: string;
    week_pt: string;
    week_pair: string;
    month_consultation: string;
    month_no_show_session: string;
    month_no_show_consultation: string;
  }>(
    // 체험 수업도 코치가 실제로 진행한 수업이라 수업수(및 수업료)에 그대로
    // 센다 — 패키지 회차 소진·재등록율 같은 "결제한 회원" 기준 집계와는 다른
    // 질문(코치가 실제로 몇 타임을 뛰었는지)이라 entry_type에 'trial'을 같이 넣는다.
    `SELECT coach_id,
       COUNT(*) FILTER (WHERE entry_type IN ('session', 'trial') AND pt_type = '1:1' AND status <> 'cancelled' AND LEFT(session_date, 7) = $1) as month_pt,
       COUNT(*) FILTER (WHERE entry_type IN ('session', 'trial') AND pt_type = '2:1' AND status <> 'cancelled' AND LEFT(session_date, 7) = $1) as month_pair,
       COUNT(*) FILTER (WHERE entry_type IN ('session', 'trial') AND pt_type = '1:1' AND status <> 'cancelled' AND session_date >= $2 AND session_date <= $3) as week_pt,
       COUNT(*) FILTER (WHERE entry_type IN ('session', 'trial') AND pt_type = '2:1' AND status <> 'cancelled' AND session_date >= $2 AND session_date <= $3) as week_pair,
       COUNT(*) FILTER (WHERE entry_type = 'consultation' AND status NOT IN ('cancelled', 'no_show') AND LEFT(session_date, 7) = $1) as month_consultation,
       COUNT(*) FILTER (WHERE entry_type IN ('session', 'trial') AND status = 'no_show' AND LEFT(session_date, 7) = $1) as month_no_show_session,
       COUNT(*) FILTER (WHERE entry_type = 'consultation' AND status = 'no_show' AND LEFT(session_date, 7) = $1) as month_no_show_consultation
     FROM class_sessions
     GROUP BY coach_id`,
    [monthKey, weekStart, weekEnd],
  );
  const map = new Map<number, CoachScheduleStats>();
  for (const row of result.rows) {
    map.set(row.coach_id, {
      monthPt: Number(row.month_pt),
      monthPair: Number(row.month_pair),
      weekPt: Number(row.week_pt),
      weekPair: Number(row.week_pair),
      monthConsultation: Number(row.month_consultation),
      monthNoShowSession: Number(row.month_no_show_session),
      monthNoShowConsultation: Number(row.month_no_show_consultation),
    });
  }
  return map;
}

export async function listSessionsInRange(
  fromKey: string,
  toKey: string,
): Promise<SessionWithMember[]> {
  const result = await query<SessionWithMember>(
    `SELECT ${SESSION_SELECT_FIELDS}
     FROM class_sessions s
     LEFT JOIN members m ON m.id = s.member_id
     JOIN coaches c ON c.id = s.coach_id
     WHERE s.session_date >= $1 AND s.session_date <= $2
     ORDER BY s.session_date ASC, s.session_hour ASC`,
    [fromKey, toKey],
  );
  return result.rows;
}

/** 코치 한 명의 특정 기간 일정을 모두 가져온다. PT 일지를 쓰면서 그 회원을
    담당하는 코치의 이번 주 스케줄을 바로 확인할 수 있게 보여주는 용도. */
export async function listCoachSessionsInRange(
  coachId: number,
  fromKey: string,
  toKey: string,
): Promise<SessionWithMember[]> {
  const result = await query<SessionWithMember>(
    `SELECT ${SESSION_SELECT_FIELDS}
     FROM class_sessions s
     LEFT JOIN members m ON m.id = s.member_id
     JOIN coaches c ON c.id = s.coach_id
     WHERE s.coach_id = $1 AND s.session_date >= $2 AND s.session_date <= $3
     ORDER BY s.session_date ASC, s.session_hour ASC, s.session_minute ASC`,
    [coachId, fromKey, toKey],
  );
  return result.rows;
}

export interface BlockedDayEntry {
  coachId: number;
  coachName: string;
  memo: string;
}

/** "YYYY-MM" 한 달 동안 코치별 휴가/병가 등 "수업 불가" 표시(entry_type='blocked')를
    날짜별로 묶어 반환한다(설정 페이지 당직 캘린더에서 휴가 표시용). 같은 날 여러
    시간대에 걸쳐 등록돼도 코치·사유가 같으면 한 번만 나타난다. */
export async function listBlockedDaysForMonth(
  monthKey: string,
): Promise<Record<string, BlockedDayEntry[]>> {
  const [from, to] = monthKeyRange(monthKey);
  const result = await query<{ session_date: string; coach_id: number; coach_name: string; memo: string }>(
    `SELECT DISTINCT s.session_date, s.coach_id, c.name AS coach_name, s.memo
     FROM class_sessions s JOIN coaches c ON c.id = s.coach_id
     WHERE s.entry_type = 'blocked' AND s.session_date >= $1 AND s.session_date < $2
     ORDER BY s.session_date ASC`,
    [from, to],
  );
  const map: Record<string, BlockedDayEntry[]> = {};
  for (const r of result.rows) {
    (map[r.session_date] ??= []).push({ coachId: r.coach_id, coachName: r.coach_name, memo: r.memo });
  }
  return map;
}

// ---- 코치별 휴가 기록 ----

export interface CoachLeaveEntry {
  id: number;
  coachId: number;
  coachName: string;
  leaveType: string;
  /** leaveType이 "shortened"일 때만 값이 있다: "late_start"(출근 지연) | "early_leave"(조기 퇴근). */
  direction: string | null;
  /** leaveType이 "shortened"일 때만 값이 있다(1~2). */
  hours: number | null;
}

const COACH_LEAVE_SELECT_FIELDS = `l.id, l.leave_date, l.coach_id, c.name AS coach_name, l.leave_type, l.direction, l.hours`;

function toCoachLeaveEntry(r: {
  id: number;
  coach_id: number;
  coach_name: string;
  leave_type: string;
  direction: string | null;
  hours: number | null;
}): CoachLeaveEntry {
  return {
    id: r.id,
    coachId: r.coach_id,
    coachName: r.coach_name,
    leaveType: r.leave_type,
    direction: r.direction,
    hours: r.hours,
  };
}

/** "YYYY-MM" 한 달 동안 등록된 코치별 휴가(coach_leaves)를 날짜별로 묶어
    반환한다(당직 캘린더 표시용). */
export async function listCoachLeavesForMonth(
  monthKey: string,
): Promise<Record<string, CoachLeaveEntry[]>> {
  const [from, to] = monthKeyRange(monthKey);
  const result = await query<{
    id: number;
    leave_date: string;
    coach_id: number;
    coach_name: string;
    leave_type: string;
    direction: string | null;
    hours: number | null;
  }>(
    `SELECT ${COACH_LEAVE_SELECT_FIELDS}
     FROM coach_leaves l JOIN coaches c ON c.id = l.coach_id
     WHERE l.leave_date >= $1 AND l.leave_date < $2
     ORDER BY l.leave_date ASC, l.id ASC`,
    [from, to],
  );
  const map: Record<string, CoachLeaveEntry[]> = {};
  for (const r of result.rows) {
    (map[r.leave_date] ??= []).push(toCoachLeaveEntry(r));
  }
  return map;
}

/** "YYYY" 한 해 동안 코치별·휴가유형별 사용 횟수를 집계한다(당직 캘린더 통계용).
    연 단위 한도(연속 휴가·병가·생일휴가 등)는 보고 있는 달만으로는 실제 사용량을
    알 수 없어서 따로 필요하다. */
export async function getCoachLeaveYearCounts(
  year: string,
): Promise<Record<number, Record<string, number>>> {
  const result = await query<{ coach_id: number; leave_type: string; cnt: string }>(
    `SELECT coach_id, leave_type, COUNT(*) AS cnt
     FROM coach_leaves
     WHERE leave_date >= $1 AND leave_date < $2
     GROUP BY coach_id, leave_type`,
    [`${year}-01-01`, `${Number(year) + 1}-01-01`],
  );
  const map: Record<number, Record<string, number>> = {};
  for (const r of result.rows) {
    (map[r.coach_id] ??= {})[r.leave_type] = Number(r.cnt);
  }
  return map;
}

/** 특정 날짜들(스케줄표 한 주)에 대한 코치별 휴가를 조회한다. 캐싱하지 않는다 —
    설정 페이지에서 바로바로 등록/삭제되므로 스케줄표를 볼 때마다 최신 값을
    가져와야 한다. */
export async function getCoachLeavesForDates(
  dateKeys: string[],
): Promise<Record<string, CoachLeaveEntry[]>> {
  if (dateKeys.length === 0) return {};
  const result = await query<{
    id: number;
    leave_date: string;
    coach_id: number;
    coach_name: string;
    leave_type: string;
    direction: string | null;
    hours: number | null;
  }>(
    `SELECT ${COACH_LEAVE_SELECT_FIELDS}
     FROM coach_leaves l JOIN coaches c ON c.id = l.coach_id
     WHERE l.leave_date = ANY($1)
     ORDER BY l.leave_date ASC, l.id ASC`,
    [dateKeys],
  );
  const map: Record<string, CoachLeaveEntry[]> = {};
  for (const r of result.rows) {
    (map[r.leave_date] ??= []).push(toCoachLeaveEntry(r));
  }
  return map;
}

/** checkLeaveRequest가 신청시기·한도 위반을 발견하면 던지는 에러. API
    라우트는 이 에러를 잡아 400 + needsOverride:true로 응답하고, 대표
    승인 비밀번호(checkLedgerPassword)가 함께 오면 addCoachLeave를
    override=true로 다시 호출해 등록을 강행한다. */
export class LeaveValidationError extends Error {}

/** 취업규칙 제6조 기준 신청시기(며칠 전까지 신청해야 하는지)와 한도(월/연
    사용량)를 검증한다. leaveType이 LEAVE_TYPE_OPTIONS에 없는 값이면(방어적
    코드) 검증 없이 통과시킨다. */
export async function checkLeaveRequest(
  coachId: number,
  date: string,
  leaveType: string,
): Promise<void> {
  const option = LEAVE_TYPE_OPTIONS.find((o) => o.value === leaveType);
  if (!option) return;

  const today = koreaTodayKey();
  if (option.noticeDays > 0) {
    const earliest = addDaysToKey(today, option.noticeDays);
    if (date < earliest) {
      throw new LeaveValidationError(
        `${option.label}는 ${option.noticeLabel} 신청해야 해요. 신청 가능한 가장 빠른 날짜는 ${earliest}예요.`,
      );
    }
  }

  const periodKey = option.limitPeriod === "month" ? date.slice(0, 7) : date.slice(0, 4);
  const [rangeStart, rangeEnd] =
    option.limitPeriod === "month"
      ? monthKeyRange(periodKey)
      : [`${periodKey}-01-01`, `${Number(periodKey) + 1}-01-01`];

  const { rows } = await query<{ total_days: string }>(
    `SELECT COUNT(*) AS total_days
     FROM coach_leaves
     WHERE coach_id = $1 AND leave_type = $2 AND leave_date >= $3 AND leave_date < $4`,
    [coachId, leaveType, rangeStart, rangeEnd],
  );
  const currentUsage = Number(rows[0]?.total_days ?? 0);
  const nextUsage = currentUsage + 1;
  if (nextUsage > option.limitAmount) {
    const unitLabel = leaveType === "shortened" ? "회" : "일";
    throw new LeaveValidationError(
      `${option.label} 한도(${option.limitLabel})를 초과해요. 현재 ${currentUsage}${unitLabel} 사용, 추가하면 ${nextUsage}${unitLabel}이 돼요.`,
    );
  }
}

export async function addCoachLeave(
  coachId: number,
  date: string,
  leaveType: string,
  direction: string | null = null,
  hours: number | null = null,
  override = false,
): Promise<CoachLeaveEntry> {
  if (!override) {
    await checkLeaveRequest(coachId, date, leaveType);
  }
  const result = await query<{ id: number; coach_name: string }>(
    `INSERT INTO coach_leaves (coach_id, leave_date, leave_type, direction, hours)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, (SELECT name FROM coaches WHERE id = $1) AS coach_name`,
    [coachId, date, leaveType, direction, hours],
  );
  return {
    id: result.rows[0].id,
    coachId,
    coachName: result.rows[0].coach_name,
    leaveType,
    direction,
    hours,
  };
}

export async function removeCoachLeave(id: number): Promise<void> {
  await query(`DELETE FROM coach_leaves WHERE id = $1`, [id]);
}

// ---- 홍보 콘텐츠 포스팅 기록 ----

export interface PromoPostEntry {
  id: number;
  coachId: number;
  coachName: string;
}

/** "YYYY-MM" 한 달 동안 등록된 홍보 포스팅(promo_posts)을 날짜별로 묶어
    반환한다(당직 캘린더 표시용). */
export async function listPromoPostsForMonth(
  monthKey: string,
): Promise<Record<string, PromoPostEntry[]>> {
  const [from, to] = monthKeyRange(monthKey);
  const result = await query<{ id: number; post_date: string; coach_id: number; coach_name: string }>(
    `SELECT p.id, p.post_date, p.coach_id, c.name AS coach_name
     FROM promo_posts p JOIN coaches c ON c.id = p.coach_id
     WHERE p.post_date >= $1 AND p.post_date < $2
     ORDER BY p.post_date ASC, p.id ASC`,
    [from, to],
  );
  const map: Record<string, PromoPostEntry[]> = {};
  for (const r of result.rows) {
    (map[r.post_date] ??= []).push({ id: r.id, coachId: r.coach_id, coachName: r.coach_name });
  }
  return map;
}

export async function addPromoPost(coachId: number, date: string): Promise<PromoPostEntry> {
  const result = await query<{ id: number; coach_name: string }>(
    `INSERT INTO promo_posts (coach_id, post_date)
     VALUES ($1, $2)
     RETURNING id, (SELECT name FROM coaches WHERE id = $1) AS coach_name`,
    [coachId, date],
  );
  return { id: result.rows[0].id, coachId, coachName: result.rows[0].coach_name };
}

export async function removePromoPost(id: number): Promise<void> {
  await query(`DELETE FROM promo_posts WHERE id = $1`, [id]);
}

export async function listMemberSessions(memberId: number): Promise<SessionWithMember[]> {
  const result = await query<SessionWithMember>(
    `SELECT ${SESSION_SELECT_FIELDS}
     FROM class_sessions s
     LEFT JOIN members m ON m.id = s.member_id
     JOIN coaches c ON c.id = s.coach_id
     WHERE s.member_id = $1
     ORDER BY s.session_date DESC, s.session_hour DESC`,
    [memberId],
  );
  return result.rows;
}

export async function createSession(input: {
  memberId: number | null;
  coachId: number;
  date: string;
  hour: number;
  minute?: number;
  memo?: string;
  entryType?: "session" | "consultation" | "trial" | "memo" | "blocked";
  ptType?: PtType;
}): Promise<ClassSessionRow> {
  const result = await query<ClassSessionRow>(
    `INSERT INTO class_sessions (member_id, coach_id, session_date, session_hour, session_minute, memo, entry_type, pt_type)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [
      input.memberId,
      input.coachId,
      input.date,
      input.hour,
      input.minute ?? 0,
      input.memo ?? "",
      input.entryType ?? "session",
      input.ptType ?? "1:1",
    ],
  );
  return result.rows[0];
}

export async function updateSession(
  id: number,
  input: {
    status?: SessionStatus;
    memo?: string;
    coachId?: number;
    ptType?: PtType;
    sessionDate?: string;
    sessionHour?: number;
    sessionMinute?: number;
  },
): Promise<void> {
  const fields: string[] = [];
  const values: unknown[] = [];
  let i = 1;

  if (input.status !== undefined) {
    fields.push(`status = $${++i}`);
    values.push(input.status);
  }
  if (input.memo !== undefined) {
    fields.push(`memo = $${++i}`);
    values.push(input.memo);
  }
  if (input.coachId !== undefined) {
    fields.push(`coach_id = $${++i}`);
    values.push(input.coachId);
  }
  if (input.ptType !== undefined) {
    fields.push(`pt_type = $${++i}`);
    values.push(input.ptType);
  }
  if (input.sessionDate !== undefined) {
    fields.push(`session_date = $${++i}`);
    values.push(input.sessionDate);
  }
  if (input.sessionHour !== undefined) {
    fields.push(`session_hour = $${++i}`);
    values.push(input.sessionHour);
  }
  if (input.sessionMinute !== undefined) {
    fields.push(`session_minute = $${++i}`);
    values.push(input.sessionMinute);
  }
  // 날짜·시간이 바뀌면, 이미 전날 리마인드 문자를 보내 reminder_sent_at이
  // 찍혀있던 수업이라도 다시 리마인드 대상이 되도록 초기화한다. 안 그러면
  // 크론(sendTomorrowSessionReminders)이 "이미 보냈다"고 판단해 새 날짜·시간
  // 기준 문자를 영영 보내지 않는다(lib/session-reminders.ts의 reminder_sent_at
  // IS NULL 조건 참고).
  if (
    input.sessionDate !== undefined ||
    input.sessionHour !== undefined ||
    input.sessionMinute !== undefined
  ) {
    fields.push(`reminder_sent_at = NULL`);
  }
  if (fields.length === 0) return;

  await query(`UPDATE class_sessions SET ${fields.join(", ")} WHERE id = $1`, [
    id,
    ...values,
  ]);

  // 사전예약으로 자동 연동된 일정(reservations.class_session_id)의 날짜/시간을
  // 여기서 옮기면, 사전예약 랜딩페이지 달력이 새 시간을 막고 옛 시간은 다시
  // 열어주도록 reservations 쪽 기록도 함께 맞춰준다(getTakenSlots 참고).
  if (input.sessionDate !== undefined || input.sessionHour !== undefined) {
    try {
      await query(
        `UPDATE reservations r
           SET reservation_date = cs.session_date, reservation_hour = cs.session_hour
          FROM class_sessions cs
         WHERE cs.id = $1 AND r.class_session_id = cs.id`,
        [id],
      );
    } catch {
      // 옮기려는 시간에 다른 사전예약이 이미 있는 등(reservations의
      // UNIQUE(reservation_date, reservation_hour) 위반) 극히 드문 충돌이면,
      // 일정 이동 자체는 이미 성공했으니 reservations 동기화만 조용히 건너뛴다.
    }
  }
}

export async function deleteSession(id: number): Promise<void> {
  await query(`DELETE FROM class_sessions WHERE id = $1`, [id]);
}

// ---- 사전예약 → 스케줄표 자동 연동 ----

/** 코치가 그 날짜·시간에 설정된 근무시간 안인지 — 평일(월~금)만
    coach_working_hours의 weekday_starts/ends로 제한하고, 토요일·일요일은
    (당직 배정 등은 관리자 스케줄표에서만 다루므로) 이 체크에서 건드리지
    않는다. 근무시간 설정이 없는 코치는 항상 근무 중으로 취급한다(기존
    "제한 없음" 규칙과 동일). */
export function isCoachWithinWeekdayHours(
  coachId: number,
  weekdayIdx: number,
  hour: number,
  workingHoursByCoach: Record<number, CoachWorkingHours>,
): boolean {
  if (weekdayIdx >= 5) return true;
  const wh = workingHoursByCoach[coachId];
  if (!wh) return true;
  const start = wh.weekdayStarts[weekdayIdx];
  const end = wh.weekdayEnds[weekdayIdx];
  if (start == null || end == null) return true;
  return hour >= start && hour < end;
}

/**
 * 사전예약 스케줄 연동 시, 그 날짜·시간에 실제로 비어있고 근무시간(오전조/
 * 오후조 등 코치별 설정) 안인 코치의 시간표 칸을 빌려 쓴다. 신종수 코치가
 * 그 시간에 비어있으면 우선 그 칸을 쓰고(기존 동작 유지), 신종수 코치가
 * 이미 차있거나 근무시간이 아니면 그 시간에 비어있고 근무 중인 다른 재직
 * 코치(예: 장동진)를 대신 쓴다 — 어차피 담당 코치는 관리자가 나중에 직접
 * 지정하므로, 어느 코치 칸을 잠깐 빌리는지는 중요하지 않다. 그런 코치가
 * 아예 없으면 null을 반환해 스케줄 연동을 건너뛴다.
 */
export async function pickAvailableCoachId(date: string, hour: number): Promise<number | null> {
  const [freeResult, workingHours, dutyOverrides, holidays] = await Promise.all([
    query<{ id: number }>(
      // 수업·상담뿐 아니라 "수업불가"(entry_type='blocked')로 막아둔 시간도
      // 그 코치는 비어있지 않은 것으로 쳐야 한다 — 개인 메모(memo)만 빼고 본다
      // (getCoachAvailability와 같은 기준).
      `SELECT c.id
       FROM coaches c
       WHERE c.active = true
         AND NOT EXISTS (
           SELECT 1 FROM class_sessions s
           WHERE s.coach_id = c.id
             AND s.session_date = $1
             AND s.session_hour = $2
             AND s.entry_type <> 'memo'
             AND s.status NOT IN ('cancelled', 'no_show')
         )
       ORDER BY (c.name ILIKE '%신종수%') DESC, c.id ASC`,
      [date, hour],
    ),
    getCoachWorkingHours(),
    getDutyOverridesForDates([date]),
    listHolidays(),
  ]);
  const weekdayIdx = weekdayIndexMonFirst(date);
  // 토요일·공휴일은 평일 근무시간표 대신 당직제로 운영된다 — 그날 공식
  // 당직자로 배정된 코치만 후보가 될 수 있다(getCoachAvailability와 같은 기준).
  const isDutyDay = weekdayIdx >= 5 || holidays.some((h) => h.holiday_date === date);
  const dutyCoachId = dutyOverrides[date]?.coachId ?? null;
  const candidate = freeResult.rows.find((r) =>
    isDutyDay ? r.id === dutyCoachId : isCoachWithinWeekdayHours(r.id, weekdayIdx, hour, workingHours),
  );
  return candidate?.id ?? null;
}

/** 연락처로 기존 회원을 조회한다(빈 연락처는 조회하지 않고 null). */
export async function getMemberByPhone(phone: string): Promise<MemberRow | null> {
  if (!phone.trim()) return null;
  const result = await query<MemberRow>(
    `SELECT * FROM members WHERE phone = $1 AND phone <> '' AND deleted_at IS NULL LIMIT 1`,
    [phone.trim()],
  );
  return result.rows[0] ?? null;
}

/**
 * 연락처로 기존 회원을 찾고, 없으면 새로 만든다. 아직 패키지를 구매하지 않은
 * "상담 대기" 회원을 빠르게 찾거나 등록할 때 쓴다(사전예약 자동 연동, 관리자의
 * 수동 상담 예약, 초진 문진표/평가지 즉석 작성 등).
 */
export async function findOrCreateMemberByPhone(input: {
  name: string;
  phone: string;
  coachId: number | null;
  notes?: string;
}): Promise<MemberRow> {
  const existing = await getMemberByPhone(input.phone);
  if (existing) return existing;
  return createMember({
    name: input.name,
    phone: input.phone,
    coachId: input.coachId,
    notes: input.notes ?? "",
    isLead: true,
  });
}

/**
 * 공개 사전예약 폼에서 예약이 들어오면 회원(연락처로 조회, 없으면 신규 등록)과
 * 스케줄표 세션을 자동으로 만들어 관리자가 스케줄표에서 바로 볼 수 있게 한다.
 */
export async function linkPreReservationToSchedule(input: {
  name: string;
  phone: string;
  age: number;
  purposes: string[];
  purposeNote: string;
  date: string;
  hour: number;
}): Promise<{ memberId: number; sessionId: number } | null> {
  const coachId = await pickAvailableCoachId(input.date, input.hour);
  if (!coachId) return null; // 그 시간에 비어있는 재직 코치가 없으면 연동을 건너뛴다.

  // 회원의 담당 코치는 관리자가 직접 지정하기 전까지 미지정으로 둔다.
  // coachId는 스케줄표에 임시로 잡아둘 칸(그 시간에 비어있는 코치의 시간표)을
  // 고를 때만 쓰고, 회원 레코드 자체에는 저장하지 않는다.
  const member = await findOrCreateMemberByPhone({
    name: input.name,
    phone: input.phone,
    coachId: null,
    notes: "사전예약 폼을 통해 자동 등록됨",
  });

  // 스케줄표 칸에서 바로 누가 왜 예약했는지 알 수 있도록, 나이/번호/운동목적/
  // 설명 순으로 적는다. 설명(자유 입력)은 안 적었을 수 있어 그때만 뺀다.
  const purposeLabel = input.purposes.map((p) => PURPOSE_LABELS[p] ?? p).join(", ");
  const memo = [`${input.age}세`, input.phone, purposeLabel, input.purposeNote.trim()]
    .filter((part) => part.length > 0)
    .join(" / ");

  try {
    const session = await createSession({
      memberId: member.id,
      coachId: member.coach_id ?? coachId,
      date: input.date,
      hour: input.hour,
      memo,
      entryType: "consultation",
    });
    return { memberId: member.id, sessionId: session.id };
  } catch {
    // 같은 코치의 같은 시간대가 이미 차 있는 등 스케줄 연동에 실패해도
    // 사전예약 자체는 이미 접수된 상태이므로 조용히 넘어간다.
    return { memberId: member.id, sessionId: -1 };
  }
}

// ---- 코치별 매출 · 재등록율 리포트 ----

/** 퇴사 처리(active=false) 후 한 달 넘게 재직 전환을 하지 않은 코치는, 과거에
    매출·재등록 실적이 있었더라도 코치별 리포트에서 숨긴다 — 설정 페이지의
    코치 목록과 같은 기준이다(과거 기록 자체는 지우지 않고 그대로 집계에는
    남는다, 화면에만 안 보일 뿐). */
function isCoachReportVisible(coach: { active: boolean; deactivatedAt: string | null }): boolean {
  return coach.active || !coach.deactivatedAt || !isMoreThanDaysAgo(coach.deactivatedAt, 30);
}

export interface CoachMonthlyReport {
  coachId: number;
  coachName: string;
  memberCount: number;
  sessionCount: number;
  sessionCount1on1: number;
  sessionCount2on1: number;
  noShowCount: number;
  revenue: number;
  reRegisteredCount: number;
  churnedCount: number;
  reRegistrationRate: number | null; // 재등록 / (재등록 + 이탈), 분모 0이면 null
  consultationCount: number; // 그 달에 상담한 서로 다른 사람 수
  consultationSuccessCount: number; // 그 중 (기간 제한 없이) 결제까지 이어진 사람 수
  consultationSuccessRate: number | null; // 위 수의 비율, 분모 0이면 null
}

/** yearMonth: "YYYY-MM" */
export async function getCoachMonthlyReports(yearMonth: string): Promise<CoachMonthlyReport[]> {
  const monthStart = `${yearMonth}-01`;
  const [revenueMonthStart, revenueMonthEnd] = monthKeyRange(yearMonth);

  const [
    coachesResult,
    revenueResult,
    sessionsResult,
    memberStatsResult,
    monthReRegisteredResult,
    monthChurnedResult,
    consultationResult,
  ] = await Promise.all([
      query<{ id: number; name: string; active: boolean; deactivated_at: string | null }>(
        `SELECT id, name, active, deactivated_at FROM coaches ORDER BY id ASC`,
      ),
      query<{ coach_id: number; revenue: string }>(
        `SELECT m.coach_id as coach_id, SUM(p.price) as revenue
         FROM packages p
         JOIN members m ON m.id = p.member_id
         WHERE p.purchased_at >= $1 AND p.purchased_at < $2 AND m.coach_id IS NOT NULL
         GROUP BY m.coach_id`,
        [revenueMonthStart, revenueMonthEnd],
      ),
      query<{
        coach_id: number;
        session_count: string;
        session_count_1on1: string;
        session_count_2on1: string;
        no_show: string;
      }>(
        `SELECT coach_id,
           COUNT(*) FILTER (WHERE status <> 'cancelled') as session_count,
           COUNT(*) FILTER (WHERE status <> 'cancelled' AND pt_type = '1:1') as session_count_1on1,
           COUNT(*) FILTER (WHERE status <> 'cancelled' AND pt_type = '2:1') as session_count_2on1,
           COUNT(*) FILTER (WHERE status = 'no_show') as no_show
         FROM class_sessions
         WHERE entry_type = 'session'
           AND session_date >= $1 AND session_date < to_char((to_date($1, 'YYYY-MM-DD') + interval '1 month'), 'YYYY-MM-DD')
         GROUP BY coach_id`,
        [monthStart],
      ),
      query<{ coach_id: number; member_count: string }>(
        `SELECT m.coach_id as coach_id, COUNT(*) as member_count
         FROM members m
         WHERE m.coach_id IS NOT NULL AND m.deleted_at IS NULL AND m.is_lead = false
           AND m.status = 'active'
         GROUP BY m.coach_id`,
      ),
      // 재등록 = 그 달에 "최초 패키지가 아닌" 패키지를 구매한 건수 — 재등록
      // 관리 페이지(getCoachRetentionReports)의 "이번 달 재등록"과 같은 기준.
      query<{ coach_id: number; count: string }>(
        `SELECT m.coach_id as coach_id, COUNT(*) as count
         FROM packages p
         JOIN members m ON m.id = p.member_id
         WHERE p.purchased_at >= $1 AND p.purchased_at < $2
           AND m.coach_id IS NOT NULL
           AND p.purchased_at <> (
             SELECT MIN(p2.purchased_at) FROM packages p2 WHERE p2.member_id = p.member_id
           )
         GROUP BY m.coach_id`,
        [revenueMonthStart, revenueMonthEnd],
      ),
      // 이탈 = 그 달에 팔로업 상태가 "이탈"로 바뀐 회원 수 — 재등록 관리
      // 페이지와 같은 기준.
      query<{ coach_id: number; count: string }>(
        `SELECT coach_id, COUNT(*) as count
         FROM members
         WHERE followup_status = '이탈' AND followup_updated_at >= $1 AND followup_updated_at < $2
           AND coach_id IS NOT NULL
         GROUP BY coach_id`,
        [revenueMonthStart, revenueMonthEnd],
      ),
      query<{ coach_id: number; consultation_count: string; success_count: string }>(
        `SELECT cs.coach_id,
           COUNT(DISTINCT cs.member_id) as consultation_count,
           COUNT(DISTINCT cs.member_id) FILTER (
             WHERE EXISTS (SELECT 1 FROM packages p WHERE p.member_id = cs.member_id)
           ) as success_count
         FROM class_sessions cs
         WHERE cs.entry_type = 'consultation' AND cs.status NOT IN ('cancelled', 'no_show')
           AND cs.member_id IS NOT NULL
           AND LEFT(cs.session_date, 7) = $1
         GROUP BY cs.coach_id`,
        [yearMonth],
      ),
    ]);

  const revenueMap = new Map(revenueResult.rows.map((r) => [r.coach_id, Number(r.revenue ?? 0)]));
  const sessionsMap = new Map(
    sessionsResult.rows.map((r) => [r.coach_id, Number(r.session_count ?? 0)]),
  );
  const sessions1on1Map = new Map(
    sessionsResult.rows.map((r) => [r.coach_id, Number(r.session_count_1on1 ?? 0)]),
  );
  const sessions2on1Map = new Map(
    sessionsResult.rows.map((r) => [r.coach_id, Number(r.session_count_2on1 ?? 0)]),
  );
  const noShowMap = new Map(sessionsResult.rows.map((r) => [r.coach_id, Number(r.no_show ?? 0)]));
  const memberCountMap = new Map(
    memberStatsResult.rows.map((r) => [r.coach_id, Number(r.member_count ?? 0)]),
  );
  const monthReRegisteredMap = new Map(
    monthReRegisteredResult.rows.map((r) => [r.coach_id, Number(r.count ?? 0)]),
  );
  const monthChurnedMap = new Map(
    monthChurnedResult.rows.map((r) => [r.coach_id, Number(r.count ?? 0)]),
  );
  const consultationMap = new Map(consultationResult.rows.map((r) => [r.coach_id, r]));

  return coachesResult.rows
    .map((coach) => {
      const reRegistered = monthReRegisteredMap.get(coach.id) ?? 0;
      const churned = monthChurnedMap.get(coach.id) ?? 0;
      const denom = reRegistered + churned;
      const consultation = consultationMap.get(coach.id);
      const consultationCount = Number(consultation?.consultation_count ?? 0);
      const consultationSuccessCount = Number(consultation?.success_count ?? 0);
      const memberCount = memberCountMap.get(coach.id) ?? 0;
      const sessionCount = sessionsMap.get(coach.id) ?? 0;
      const revenue = revenueMap.get(coach.id) ?? 0;
      return {
        coachId: coach.id,
        coachName: coach.name,
        active: coach.active,
        deactivatedAt: coach.deactivated_at,
        memberCount,
        sessionCount,
        sessionCount1on1: sessions1on1Map.get(coach.id) ?? 0,
        sessionCount2on1: sessions2on1Map.get(coach.id) ?? 0,
        noShowCount: noShowMap.get(coach.id) ?? 0,
        revenue,
        reRegisteredCount: reRegistered,
        churnedCount: churned,
        reRegistrationRate: denom > 0 ? reRegistered / denom : null,
        consultationCount,
        consultationSuccessCount,
        consultationSuccessRate: consultationCount > 0 ? consultationSuccessCount / consultationCount : null,
      };
    })
    // 퇴사 처리 후 한 달 넘은 코치는 설정 페이지의 코치 목록과 같은 기준으로
    // 표에서 뺀다(과거 실적이 있어도 숨김 — isCoachReportVisible 참고).
    .filter(isCoachReportVisible)
    .map(({ active: _active, deactivatedAt: _deactivatedAt, ...rest }) => rest);
}

// ---- 관리자 대시보드 개요 ----

export interface DashboardOverview {
  totalMemberCount: number;
  monthlyRevenueCard: number;
  monthlyRevenueTransfer: number;
  monthlyNoShowCount: number;
  noShowRate: number | null;
  monthlyNewMemberCount: number;
  monthlyReRegisteredMemberCount: number;
  monthlyConsultationCount: number;
}

/** yearMonth: "YYYY-MM" */
export async function getDashboardOverview(yearMonth: string): Promise<DashboardOverview> {
  const [monthStart, monthEnd] = monthKeyRange(yearMonth);
  const [totalMembers, revenue, sessionStats, firstPurchaseByMember, reRegistered, consultations] =
    await Promise.all([
      // 코치별 성과 표의 "담당 회원" 합계, 회원 관리 화면의 필터 목록과 일치하도록,
      // 상담 단계의 리드와 소프트 삭제된 회원은 제외하고, 현재 활성화된(퇴원 처리되지
      // 않은) 회원만 세되, 2:1 짝은 한 쌍을 한 명으로만(먼저 등록된 쪽만) 센다.
      query<{ count: string }>(
        `SELECT COUNT(*) as count FROM members
         WHERE deleted_at IS NULL AND is_lead = false AND status = 'active'
           AND (duo_partner_id IS NULL OR duo_partner_id > id)`,
      ),
      query<{ payment_method: PaymentMethod; revenue: string }>(
        `SELECT payment_method, COALESCE(SUM(price), 0) as revenue FROM packages
         WHERE purchased_at >= $1 AND purchased_at < $2
         GROUP BY payment_method`,
        [monthStart, monthEnd],
      ),
      query<{ total: string; no_show: string }>(
        `SELECT
           COUNT(*) FILTER (WHERE status <> 'cancelled') as total,
           COUNT(*) FILTER (WHERE status = 'no_show') as no_show
         FROM class_sessions
         WHERE entry_type = 'session' AND LEFT(session_date, 7) = $1`,
        [yearMonth],
      ),
      getFirstPurchaseDatesByMember(),
      query<{ count: string }>(
        `SELECT COUNT(DISTINCT p.member_id) as count FROM packages p
         WHERE p.purchased_at >= $1 AND p.purchased_at < $2
           AND p.purchased_at <> (
             SELECT MIN(p2.purchased_at) FROM packages p2 WHERE p2.member_id = p.member_id
           )`,
        [monthStart, monthEnd],
      ),
      query<{ count: string }>(
        `SELECT COUNT(*) as count FROM class_sessions
         WHERE entry_type = 'consultation' AND status NOT IN ('cancelled', 'no_show')
           AND LEFT(session_date, 7) = $1`,
        [yearMonth],
      ),
    ]);

  const noShow = Number(sessionStats.rows[0]?.no_show ?? 0);
  const denom = Number(sessionStats.rows[0]?.total ?? 0);
  const revenueByMethod = new Map(
    revenue.rows.map((r) => [r.payment_method, Number(r.revenue ?? 0)]),
  );
  let monthlyNewMemberCount = 0;
  for (const firstAt of firstPurchaseByMember.values()) {
    if (firstAt.toISOString().slice(0, 7) === yearMonth) monthlyNewMemberCount++;
  }

  return {
    totalMemberCount: Number(totalMembers.rows[0]?.count ?? 0),
    monthlyRevenueCard: revenueByMethod.get("card") ?? 0,
    monthlyRevenueTransfer: revenueByMethod.get("transfer") ?? 0,
    monthlyNoShowCount: noShow,
    noShowRate: denom > 0 ? noShow / denom : null,
    monthlyNewMemberCount,
    monthlyReRegisteredMemberCount: Number(reRegistered.rows[0]?.count ?? 0),
    monthlyConsultationCount: Number(consultations.rows[0]?.count ?? 0),
  };
}

export interface MonthlyTrendPoint {
  month: string; // YYYY-MM
  revenue: number;
  sessionCount: number;
  consultationCount: number;
}

/** endYearMonth 기준 최근 `months`개월 치 매출·수업수·상담수 추이 (차트용). */
export async function getMonthlyTrend(
  endYearMonth: string,
  months: number,
): Promise<MonthlyTrendPoint[]> {
  const monthKeys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    monthKeys.push(addMonthsToKey(endYearMonth, -i));
  }
  const [rangeStart, rangeEnd] = monthKeysRange(monthKeys);

  const [revenueResult, sessionResult, consultationResult] = await Promise.all([
    query<{ month: string; revenue: string }>(
      `SELECT to_char(purchased_at, 'YYYY-MM') as month, SUM(price) as revenue
       FROM packages
       WHERE purchased_at >= $1 AND purchased_at < $2
       GROUP BY month`,
      [rangeStart, rangeEnd],
    ),
    // "수업수"는 스케줄표 KPI와 동일한 정의: 취소되지 않은 수업(완료·노쇼·예정 포함) 건수.
    query<{ month: string; count: string }>(
      `SELECT LEFT(session_date, 7) as month, COUNT(*) as count
       FROM class_sessions
       WHERE entry_type = 'session' AND status <> 'cancelled'
         AND LEFT(session_date, 7) = ANY($1)
       GROUP BY month`,
      [monthKeys],
    ),
    query<{ month: string; count: string }>(
      `SELECT LEFT(session_date, 7) as month, COUNT(*) as count
       FROM class_sessions
       WHERE entry_type = 'consultation' AND status NOT IN ('cancelled', 'no_show')
         AND LEFT(session_date, 7) = ANY($1)
       GROUP BY month`,
      [monthKeys],
    ),
  ]);

  const revenueMap = new Map(revenueResult.rows.map((r) => [r.month, Number(r.revenue ?? 0)]));
  const sessionMap = new Map(sessionResult.rows.map((r) => [r.month, Number(r.count ?? 0)]));
  const consultationMap = new Map(
    consultationResult.rows.map((r) => [r.month, Number(r.count ?? 0)]),
  );

  return monthKeys.map((month) => ({
    month,
    revenue: revenueMap.get(month) ?? 0,
    sessionCount: sessionMap.get(month) ?? 0,
    consultationCount: consultationMap.get(month) ?? 0,
  }));
}

// ---- 재등록 관리 ----

export interface MonthlyRetentionPoint {
  month: string; // YYYY-MM
  newMemberCount: number;
  reRegisteredCount: number;
  churnedCount: number;
  reRegistrationRate: number | null; // 재등록 / (재등록 + 이탈), 분모 0이면 null
}

/**
 * endYearMonth 기준 최근 `months`개월 치 신규 등록·재등록·이탈 추이.
 * 신규/재등록은 패키지 구매 이력(최초 구매=신규, 이후 구매=재등록) 기준이고,
 * 이탈은 관리자가 팔로업 상태를 "이탈"로 직접 처리한 시점(followup_updated_at) 기준이다.
 */
export async function getMonthlyRetentionStats(
  endYearMonth: string,
  months: number,
): Promise<MonthlyRetentionPoint[]> {
  const monthKeys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    monthKeys.push(addMonthsToKey(endYearMonth, -i));
  }
  const [rangeStart, rangeEnd] = monthKeysRange(monthKeys);

  const [firstPurchaseByMember, reRegisteredResult, churnedResult] = await Promise.all([
    getFirstPurchaseDatesByMember(),
    query<{ month: string; count: string }>(
      `SELECT to_char(p.purchased_at, 'YYYY-MM') as month, COUNT(DISTINCT p.member_id) as count
       FROM packages p
       WHERE p.purchased_at >= $1 AND p.purchased_at < $2
         AND p.purchased_at <> (
           SELECT MIN(p2.purchased_at) FROM packages p2 WHERE p2.member_id = p.member_id
         )
       GROUP BY month`,
      [rangeStart, rangeEnd],
    ),
    query<{ month: string; count: string }>(
      `SELECT to_char(followup_updated_at, 'YYYY-MM') as month, COUNT(*) as count
       FROM members
       WHERE followup_status = '이탈' AND followup_updated_at >= $1 AND followup_updated_at < $2
       GROUP BY month`,
      [rangeStart, rangeEnd],
    ),
  ]);

  const newMap = new Map<string, number>();
  for (const firstAt of firstPurchaseByMember.values()) {
    const month = firstAt.toISOString().slice(0, 7);
    if (monthKeys.includes(month)) newMap.set(month, (newMap.get(month) ?? 0) + 1);
  }
  const reRegisteredMap = new Map(
    reRegisteredResult.rows.map((r) => [r.month, Number(r.count ?? 0)]),
  );
  const churnedMap = new Map(churnedResult.rows.map((r) => [r.month, Number(r.count ?? 0)]));

  return monthKeys.map((month) => {
    const reRegisteredCount = reRegisteredMap.get(month) ?? 0;
    const churnedCount = churnedMap.get(month) ?? 0;
    const denom = reRegisteredCount + churnedCount;
    return {
      month,
      newMemberCount: newMap.get(month) ?? 0,
      reRegisteredCount,
      churnedCount,
      reRegistrationRate: denom > 0 ? reRegisteredCount / denom : null,
    };
  });
}

export interface ChurnedMember {
  id: number;
  name: string;
  coachName: string;
  memo: string;
  updatedAt: string;
}

/** yearMonth(YYYY-MM)에 팔로업 상태가 "이탈"로 바뀐 회원 목록(재등록 통계의 이탈 건수 상세). */
export async function getChurnedMembersForMonth(yearMonth: string): Promise<ChurnedMember[]> {
  const [monthStart, monthEnd] = monthKeyRange(yearMonth);
  const result = await query<{
    id: number;
    name: string;
    coach_name: string | null;
    followup_memo: string;
    followup_updated_at: string;
  }>(
    `SELECT m.id, m.name, c.name as coach_name, m.followup_memo, m.followup_updated_at
     FROM members m
     LEFT JOIN coaches c ON c.id = m.coach_id
     WHERE m.followup_status = '이탈'
       AND m.followup_updated_at >= $1 AND m.followup_updated_at < $2
     ORDER BY m.followup_updated_at DESC`,
    [monthStart, monthEnd],
  );
  return result.rows.map((r) => ({
    id: r.id,
    name: r.name,
    coachName: r.coach_name ?? "-",
    memo: r.followup_memo,
    updatedAt: r.followup_updated_at,
  }));
}

export interface CoachRetentionReport {
  coachId: number;
  coachName: string;
  monthReRegisteredCount: number;
  periodReRegisteredCount: number;
  periodChurnedCount: number;
  reRegistrationRate: number | null; // periodReRegisteredCount / (periodReRegisteredCount + periodChurnedCount)
}

/** endYearMonth 기준 최근 `months`개월 치 코치별 재등록·이탈 건수(재등록 관리 페이지용). */
export async function getCoachRetentionReports(
  endYearMonth: string,
  months: number,
): Promise<CoachRetentionReport[]> {
  const monthKeys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    monthKeys.push(addMonthsToKey(endYearMonth, -i));
  }
  const [monthStart, monthEnd] = monthKeyRange(endYearMonth);
  const [rangeStart, rangeEnd] = monthKeysRange(monthKeys);

  const [coachesResult, monthReRegisteredResult, periodReRegisteredResult, periodChurnedResult] =
    await Promise.all([
      query<{ id: number; name: string; active: boolean; deactivated_at: string | null }>(
        `SELECT id, name, active, deactivated_at FROM coaches ORDER BY id ASC`,
      ),
      query<{ coach_id: number; count: string }>(
        `SELECT m.coach_id as coach_id, COUNT(*) as count
         FROM packages p
         JOIN members m ON m.id = p.member_id
         WHERE p.purchased_at >= $1 AND p.purchased_at < $2
           AND m.coach_id IS NOT NULL
           AND p.purchased_at <> (
             SELECT MIN(p2.purchased_at) FROM packages p2 WHERE p2.member_id = p.member_id
           )
         GROUP BY m.coach_id`,
        [monthStart, monthEnd],
      ),
      query<{ coach_id: number; count: string }>(
        `SELECT m.coach_id as coach_id, COUNT(*) as count
         FROM packages p
         JOIN members m ON m.id = p.member_id
         WHERE p.purchased_at >= $1 AND p.purchased_at < $2
           AND m.coach_id IS NOT NULL
           AND p.purchased_at <> (
             SELECT MIN(p2.purchased_at) FROM packages p2 WHERE p2.member_id = p.member_id
           )
         GROUP BY m.coach_id`,
        [rangeStart, rangeEnd],
      ),
      query<{ coach_id: number; count: string }>(
        `SELECT coach_id, COUNT(*) as count
         FROM members
         WHERE followup_status = '이탈' AND followup_updated_at >= $1 AND followup_updated_at < $2
           AND coach_id IS NOT NULL
         GROUP BY coach_id`,
        [rangeStart, rangeEnd],
      ),
    ]);

  const monthReRegisteredMap = new Map(
    monthReRegisteredResult.rows.map((r) => [r.coach_id, Number(r.count ?? 0)]),
  );
  const periodReRegisteredMap = new Map(
    periodReRegisteredResult.rows.map((r) => [r.coach_id, Number(r.count ?? 0)]),
  );
  const periodChurnedMap = new Map(
    periodChurnedResult.rows.map((r) => [r.coach_id, Number(r.count ?? 0)]),
  );

  return coachesResult.rows
    .map((coach) => {
      const periodReRegisteredCount = periodReRegisteredMap.get(coach.id) ?? 0;
      const periodChurnedCount = periodChurnedMap.get(coach.id) ?? 0;
      const denom = periodReRegisteredCount + periodChurnedCount;
      return {
        coachId: coach.id,
        coachName: coach.name,
        active: coach.active,
        deactivatedAt: coach.deactivated_at,
        monthReRegisteredCount: monthReRegisteredMap.get(coach.id) ?? 0,
        periodReRegisteredCount,
        periodChurnedCount,
        reRegistrationRate: denom > 0 ? periodReRegisteredCount / denom : null,
      };
    })
    // 퇴사 처리 후 한 달 넘은 코치는 설정 페이지의 코치 목록과 같은 기준으로
    // 표에서 뺀다(과거 실적이 있어도 숨김 — isCoachReportVisible 참고).
    .filter(isCoachReportVisible)
    .map(({ active: _active, deactivatedAt: _deactivatedAt, ...rest }) => rest);
}

export interface NewRegistration {
  memberId: number;
  memberName: string;
  coachName: string;
  firstPurchasedAt: string;
}

/** 이번 달에 첫 패키지를 구매한(=신규 등록) 회원 목록. */
export async function listNewRegistrations(yearMonth: string): Promise<NewRegistration[]> {
  const firstPurchaseByMember = await getFirstPurchaseDatesByMember();
  const matches = [...firstPurchaseByMember.entries()]
    .filter(([, firstAt]) => firstAt.toISOString().slice(0, 7) === yearMonth)
    .sort((a, b) => a[1].getTime() - b[1].getTime());
  if (matches.length === 0) return [];

  const memberIds = matches.map(([memberId]) => memberId);
  const result = await query<{ id: number; name: string; coach_name: string | null }>(
    `SELECT m.id, m.name, c.name as coach_name
     FROM members m
     LEFT JOIN coaches c ON c.id = m.coach_id
     WHERE m.id = ANY($1)`,
    [memberIds],
  );
  const memberInfoMap = new Map(result.rows.map((r) => [r.id, r]));

  return matches.map(([memberId, firstAt]) => {
    const info = memberInfoMap.get(memberId);
    return {
      memberId,
      memberName: info?.name ?? "",
      coachName: info?.coach_name ?? "미배정",
      firstPurchasedAt: firstAt.toISOString(),
    };
  });
}

export interface PackagePurchaseEntry {
  id: number;
  purchasedAt: string;
  memberName: string;
  coachName: string | null;
  totalSessions: number;
  price: number;
  isFirst: boolean;
}

/** 이번 달 패키지 결제 내역 (신규/재등록 여부 포함). */
export async function listPackagePurchases(yearMonth: string): Promise<PackagePurchaseEntry[]> {
  const [monthStart, monthEnd] = monthKeyRange(yearMonth);
  const result = await query<{
    id: number;
    purchased_at: string;
    member_name: string;
    coach_name: string | null;
    total_sessions: number;
    price: number;
    is_first: boolean;
  }>(
    `SELECT p.id, p.purchased_at, m.name as member_name, c.name as coach_name,
       p.total_sessions, p.price,
       (p.purchased_at = (
         SELECT MIN(p2.purchased_at) FROM packages p2 WHERE p2.member_id = p.member_id
       )) as is_first
     FROM packages p
     JOIN members m ON m.id = p.member_id
     LEFT JOIN coaches c ON c.id = m.coach_id
     WHERE p.purchased_at >= $1 AND p.purchased_at < $2
     ORDER BY p.purchased_at DESC`,
    [monthStart, monthEnd],
  );
  return result.rows.map((r) => ({
    id: r.id,
    purchasedAt: r.purchased_at,
    memberName: r.member_name,
    coachName: r.coach_name,
    totalSessions: Number(r.total_sessions),
    price: Number(r.price),
    isFirst: r.is_first,
  }));
}

export interface RefundEntry {
  id: number;
  refundedAt: string;
  memberName: string;
  amount: number;
}

// 별도의 환불 테이블은 없다 — 환불은 회원 상세의 "환불" 버튼(=완전 삭제를 겸함)을
// 통해서만 일어나, undo_log에 "{이름} 회원 환불 후 삭제 ({금액}원)" 형태의
// 설명으로만 남는다. 여기서 그 문구를 파싱해 이번 달 환불 내역으로 보여준다.
// 실행취소(undone = true)된 건은 환불이 되돌려진 것이므로 제외한다.
export async function listRefundsForMonth(yearMonth: string): Promise<RefundEntry[]> {
  const [monthStart, monthEnd] = monthKeyRange(yearMonth);
  const result = await query<{ id: number; description: string; created_at: string }>(
    `SELECT id, description, created_at FROM undo_log
     WHERE undone = false AND description LIKE '%회원 환불 후 삭제%'
       AND created_at >= $1 AND created_at < $2
     ORDER BY created_at DESC`,
    [monthStart, monthEnd],
  );
  const entries: RefundEntry[] = [];
  for (const r of result.rows) {
    const m = r.description.match(/^(.+) 회원 환불 후 삭제 \(([\d,]+)원\)$/);
    if (!m) continue;
    entries.push({
      id: r.id,
      refundedAt: r.created_at,
      memberName: m[1],
      amount: Number(m[2].replace(/,/g, "")),
    });
  }
  return entries;
}

/** 회원 화면용: 담당 코치의 향후 N일 가능/마감 시간대 (다른 회원 이름은 노출하지 않음). */
export interface AvailabilityDay {
  date: string;
  closed: boolean;
  slots: { hour: number; available: boolean }[];
}

export async function getCoachAvailability(
  coachId: number,
  fromKey: string,
  days: number,
): Promise<AvailabilityDay[]> {
  const dateKeys = Array.from({ length: days }, (_, i) => addDaysToKey(fromKey, i));
  const toKey = dateKeys[dateKeys.length - 1];

  const [hoursMap, sessionsResult, workingHoursByCoach, dutyOverridesByDate, holidays] = await Promise.all([
    getDayHoursForRange(dateKeys),
    query<{ session_date: string; session_hour: number }>(
      // 개인 일정(memo)은 코치의 사적인 메모일 뿐이라 회원에게는 마감으로
      // 보이지 않아야 한다. 실제 예약(session/consultation)과 수업 불가만
      // 마감으로 취급한다.
      `SELECT session_date, session_hour FROM class_sessions
       WHERE coach_id = $1 AND session_date >= $2 AND session_date <= $3
         AND status <> 'cancelled' AND entry_type <> 'memo'`,
      [coachId, fromKey, toKey],
    ),
    getCoachWorkingHours(),
    getDutyOverridesForDates(dateKeys),
    listHolidays(),
  ]);

  const takenSet = new Set(
    sessionsResult.rows.map((r) => `${r.session_date}-${r.session_hour}`),
  );
  const holidaySet = new Set(holidays.map((h) => h.holiday_date));

  return dateKeys.map((date) => {
    const hours = hoursMap[date];
    if (hours.closed) return { date, closed: true, slots: [] };
    // 오전조/오후조처럼 코치별로 지정해둔 근무시간(평일만, coach_working_hours)
    // 밖이면 그 코치 자신의 수업이 없어도 회원이 예약할 수 없게 막는다.
    const weekdayIdx = weekdayIndexMonFirst(date);
    // 토요일·공휴일은 평일 근무시간 대신 당직제로 운영된다(setDutyOverride 참고) —
    // 그날 공식 당직자로 배정된 코치만 예약을 받을 수 있고, 당직이 아직 배정되지
    // 않았거나 다른 코치가 당직이면 이 코치는 그날 수업이 없어도 전부 마감으로
    // 보여야 한다(회원이 실제로는 못 잡을 시간을 예약 가능한 것처럼 보면 안 됨).
    const isDutyDay = weekdayIdx >= 5 || holidaySet.has(date);
    const isOnDutyToday = (dutyOverridesByDate[date]?.coachId ?? null) === coachId;
    const slots = Array.from({ length: hours.end - hours.start }, (_, i) => {
      const hour = hours.start + i;
      const available =
        !takenSet.has(`${date}-${hour}`) &&
        (isDutyDay
          ? isOnDutyToday
          : isCoachWithinWeekdayHours(coachId, weekdayIdx, hour, workingHoursByCoach));
      return { hour, available };
    });
    return { date, closed: false, slots };
  });
}
