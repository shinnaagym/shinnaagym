// 실행: node --experimental-strip-types --test lib/rehab-summary.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { buildRehabSummary, SUMMARY_LIMITS } from "./rehab-summary.ts";
import type { AssessmentRow, IntakeQuestionnaireRow, PtLogRow } from "./db.ts";

function assessment(over: Partial<AssessmentRow> = {}): AssessmentRow {
  return {
    id: 1, member_id: 7, evaluator_name: "코치", evaluated_at: "2026-11-01", movements: {},
    core_note: "", squat_note: "", overhead_squat_note: "", pushup_note: "", hip_hinge_note: "",
    balance_note: "", ybt_note: "", custom_functional_tests: [], pain_trigger_note: "", pain_scale: null,
    pain_triggers: [], exercise_performance: [], odi_answers: {}, ndi_answers: {}, quickdash_answers: {},
    koos12_answers: {}, faam_adl_answers: {}, faam_sports_answers: {}, nprs_rest: null, nprs_activity: null,
    functional_test_pain_free: {}, hop_test_lsi: null, cmj_lsi: null, hamstring_lsi: null,
    asymptomatic_loading_weeks: null, startback_answers: {}, created_at: "2026-11-01T03:00:00Z",
    ...over,
  };
}

function ptLog(date: string, over: Partial<PtLogRow> = {}): PtLogRow {
  return {
    id: Number(date.replace(/-/g, "")), member_id: 7, log_date: date, memo: "", pain_scale: null,
    performance_scale: null, exercises: [], inbody_weight: null, inbody_skeletal_muscle_mass: null,
    inbody_body_fat_mass: null, inbody_body_fat_percentage: null, created_at: `${date}T10:00:00Z`,
    ...over,
  };
}

const baseMember = { consultation_note: "", improvement_direction: "" };

test("기록이 없으면 안내 문구와 프로토콜·요청만 남는다", () => {
  const s = buildRehabSummary({ member: baseMember, intake: null, assessments: [], ptLogs: [], today: "2026-12-04" });
  assert.match(s, /아직 상담·평가·PT 일지 기록이 없습니다/);
  assert.match(s, /10단계 재활 프로토콜/);
  assert.match(s, /\[요청\]/);
});

test("문진의 이름·연락처는 요약에 들어가지 않는다", () => {
  const intake = {
    intake_name: "홍길동", phone: "010-1234-5678", age: 45, exercise_purposes: ["재활"], exercise_purpose_other: "",
    major_complaint: "왼쪽 무릎 앞쪽 통증", minor_complaint: "", pain_onset_period: "3개월", pain_onset_type: "",
    pain_moi: "", pain_movements: [{ movement: "계단 내려가기", nrsBest: 1, nrsWorst: 6, nrsCurrent: 3 }],
    pain_characteristics: [], pain_characteristics_other: "", pain_cycle_situation: "", pain_cycle_morning: "",
    pain_cycle_noon: "", pain_cycle_evening: "", pain_cycle_night: "", improve_factors: "", worsen_factors: "",
    perceived_cause: "", past_same_pain_history: "", past_treatment: "", post_pain_action: "", frequent_movement: "",
    stance_leg: "", leg_cross: "", sleep_hours: null, sleep_quality: "", stress_level: "", drinking: false,
    smoking: false, other_notes: "", odi_answers: {}, ndi_answers: {}, quickdash_answers: {}, koos12_answers: {},
    faam_adl_answers: {}, faam_sports_answers: {}, startback_answers: {},
    created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z",
  } as unknown as IntakeQuestionnaireRow;
  const s = buildRehabSummary({ member: baseMember, intake, assessments: [], ptLogs: [], today: "2026-12-04" });
  assert.doesNotMatch(s, /홍길동/);
  assert.doesNotMatch(s, /010-1234-5678/);
  assert.match(s, /나이: 45세/);
  assert.match(s, /계단 내려가기: 1\/6\/3/);
});

test("평가는 최근 순으로 제한 개수만 넣고 통증 유발 동작·LSI를 적는다", () => {
  const list = [1, 2, 3, 4, 5].map((i) =>
    assessment({ id: i, evaluated_at: `2026-0${i}-10`, pain_triggers: [{ note: `동작${i}`, painScale: i }], hop_test_lsi: 80 + i }),
  );
  const s = buildRehabSummary({ member: baseMember, intake: null, assessments: list, ptLogs: [], today: "2026-12-04" });
  assert.match(s, new RegExp(`최근 ${SUMMARY_LIMITS.assessments}건 / 전체 5건`));
  assert.ok(s.indexOf("[평가 2026-05-10]") < s.indexOf("[평가 2026-04-10]"));
  assert.doesNotMatch(s, /\[평가 2026-01-10\]/);
  assert.match(s, /통증 유발 동작: 동작5 5\/10/);
  assert.match(s, /홉 테스트 LSI 85%/);
});

test("레거시 단일 통증 유발 필드도 읽는다", () => {
  const s = buildRehabSummary({
    member: baseMember, intake: null, ptLogs: [], today: "2026-12-04",
    assessments: [assessment({ pain_trigger_note: "스쿼트 바닥", pain_scale: 4 })],
  });
  assert.match(s, /통증 유발 동작: 스쿼트 바닥 4\/10/);
});

test("PT 일지 통증·수행 추이와 세트 기록을 정리한다", () => {
  const logs = [
    ptLog("2026-11-01", { pain_scale: 6, performance_scale: 3 }),
    ptLog("2026-11-15", { pain_scale: 4, performance_scale: 5 }),
    ptLog("2026-11-29", {
      pain_scale: 2, performance_scale: 7, memo: "착지 때 무릎 안쪽 쏠림",
      exercises: [{ name: "박스 드롭", equipment: "박스", note: "소리 남", groups: [{ weight: "20cm", reps: "5", sets: 3 }] }],
    }),
  ];
  const s = buildRehabSummary({ member: baseMember, intake: null, assessments: [], ptLogs: logs, today: "2026-12-04" });
  assert.match(s, /통증 척도 추이.*처음 6\(2026-11-01\) → 최근 2\(2026-11-29\).*좋아지는 중/);
  assert.match(s, /수행 척도 추이.*처음 3.*최근 7.*좋아지는 중/);
  assert.match(s, /박스 드롭\(박스\) 20cm × 5회 × 3세트 — 소리 남/);
  assert.ok(s.indexOf("[2026-11-29]") < s.indexOf("[2026-11-01]"));
});

test("PT 일지는 최근 제한 개수만 상세히 넣는다", () => {
  const logs = Array.from({ length: 15 }, (_, i) => ptLog(`2026-10-${String(i + 1).padStart(2, "0")}`, { memo: `m${i + 1}` }));
  const s = buildRehabSummary({ member: baseMember, intake: null, assessments: [], ptLogs: logs, today: "2026-12-04" });
  assert.match(s, new RegExp(`최근 PT 일지 ${SUMMARY_LIMITS.ptLogs}회`));
  assert.match(s, /메모: m15/);
  assert.doesNotMatch(s, /메모: m1\n/);
});
