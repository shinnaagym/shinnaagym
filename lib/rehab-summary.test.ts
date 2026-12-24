// 실행: node --experimental-strip-types --test lib/rehab-summary.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { buildBlogContentPrompt, buildContentSummary, buildRehabSummary, buildReelsContentPrompt, SUMMARY_LIMITS } from "./rehab-summary.ts";
import type { AssessmentRow, GoalMemoRow, IntakeQuestionnaireRow, PtLogRow } from "./db.ts";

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

function goalMemo(createdAt: string, content: string): GoalMemoRow {
  return { id: Number(createdAt.replace(/-/g, "")), member_id: 7, content, created_at: createdAt };
}

test("콘텐츠용 요약은 이름·나이·직장 등 개인 식별·민감 정보를 빼고 연령대로만 적는다", () => {
  const intake = {
    intake_name: "홍길동", phone: "010-1234-5678", age: 37, exercise_purposes: ["체형 교정"], exercise_purpose_other: "",
  } as unknown as IntakeQuestionnaireRow;
  const s = buildContentSummary({
    memberCreatedAt: "2026-09-01T00:00:00Z", intake, assessments: [], ptLogs: [], today: "2026-12-04",
  });
  assert.doesNotMatch(s, /홍길동/);
  assert.doesNotMatch(s, /010-1234-5678/);
  assert.doesNotMatch(s, /37세/);
  assert.match(s, /연령대: 30대/);
  assert.match(s, /운동 목적: 체형 교정/);
});

test("콘텐츠용 요약은 수업 시작일을 PT 일지 중 가장 이른 날짜로 잡고 경과 기간을 적는다", () => {
  const logs = [ptLog("2026-10-15"), ptLog("2026-11-01")];
  const s = buildContentSummary({
    memberCreatedAt: "2026-01-01T00:00:00Z", intake: null, assessments: [], ptLogs: logs, today: "2026-12-04",
  });
  assert.match(s, /수업 시작일: 2026-10-15 \(1개월 2주째\)/);
});

test("콘텐츠용 요약은 평가 각각을 평가일 헤더로 날짜순 나열하고 통증 유발 동작·운동 수행 기록을 적는다", () => {
  const assessments = [
    assessment({
      id: 1, evaluated_at: "2026-10-01",
      pain_triggers: [{ note: "스쿼트 시 무릎 통증", painScale: 6 }],
      exercise_performance: [{ exercise: "레그프레스", weight: 40, reps: 10, rpe: 6, note: "" }],
    }),
    assessment({
      id: 2, evaluated_at: "2026-11-15",
      pain_triggers: [{ note: "스쿼트 시 무릎 통증", painScale: 2 }],
      exercise_performance: [{ exercise: "레그프레스", weight: 60, reps: 10, rpe: 7, note: "" }],
    }),
  ];
  const s = buildContentSummary({ memberCreatedAt: "2026-09-01T00:00:00Z", intake: null, assessments, ptLogs: [], today: "2026-12-04" });
  assert.ok(s.indexOf("[평가 2026-10-01]") < s.indexOf("[평가 2026-11-15]"));
  assert.match(s, /통증 유발 동작: 스쿼트 시 무릎 통증 6\/10/);
  assert.match(s, /통증 유발 동작: 스쿼트 시 무릎 통증 2\/10/);
  assert.match(s, /레그프레스 40kg × 10회 × RPE 6/);
  assert.match(s, /레그프레스 60kg × 10회 × RPE 7/);
});

test("콘텐츠용 요약은 요약 복사처럼 초진 문진·평가의 자유 텍스트까지 담되, 타 병원 이름이 나오기 쉬운 과거 치료만 뺀다", () => {
  const intake = {
    intake_name: "홍길동", phone: "010-1234-5678", age: 32, exercise_purposes: ["체형 교정"], exercise_purpose_other: "",
    major_complaint: "허리 통증", minor_complaint: "", pain_onset_period: "", pain_onset_type: "", pain_moi: "",
    pain_movements: [], pain_characteristics: [], pain_characteristics_other: "", pain_cycle_situation: "",
    pain_cycle_morning: "", pain_cycle_noon: "", pain_cycle_evening: "", pain_cycle_night: "",
    improve_factors: "", worsen_factors: "", perceived_cause: "", past_same_pain_history: "",
    past_treatment: "서울정형외과에서 물리치료 받음", post_pain_action: "", frequent_movement: "",
    stance_leg: "", leg_cross: "", sleep_hours: null, sleep_quality: "", stress_level: "", drinking: false,
    smoking: false, other_notes: "", odi_answers: {}, ndi_answers: {}, quickdash_answers: {}, koos12_answers: {},
    faam_adl_answers: {}, faam_sports_answers: {}, startback_answers: {},
    created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z",
  } as unknown as IntakeQuestionnaireRow;
  const a = assessment({ core_note: "코어 불안정" });
  const s = buildContentSummary({ memberCreatedAt: "2026-09-01T00:00:00Z", intake, assessments: [a], ptLogs: [], today: "2026-12-04" });
  assert.match(s, /주 호소: 허리 통증/);
  assert.match(s, /코어 불안정/);
  assert.doesNotMatch(s, /서울정형외과/);
  assert.doesNotMatch(s, /과거 치료/);
});

test("콘텐츠용 요약은 목표 메모 전체를 날짜순으로 적어 바뀐 이력을 보여준다", () => {
  const goalMemos = [goalMemo("2026-11-20T00:00:00Z", "스쿼트 자세 교정"), goalMemo("2026-10-01T00:00:00Z", "통증 없이 걷기")];
  const s = buildContentSummary({ memberCreatedAt: "2026-09-01T00:00:00Z", intake: null, assessments: [], ptLogs: [], goalMemos, today: "2026-12-04" });
  assert.ok(s.indexOf("2026-10-01: 통증 없이 걷기") < s.indexOf("2026-11-20: 스쿼트 자세 교정"));
});

test("블로그·릴스 프롬프트는 각자의 프리앰블과 콘텐츠 요약을 합친다", () => {
  const input = { memberCreatedAt: "2026-09-01T00:00:00Z", intake: null, assessments: [], ptLogs: [], today: "2026-12-04" };
  const blog = buildBlogContentPrompt(input);
  const reels = buildReelsContentPrompt(input);
  assert.match(blog, /\[네이버 블로그 초안 작성 요청\]/);
  assert.match(blog, /서면 동의를 받은 범위 안에서만/);
  assert.match(reels, /\[인스타그램 릴스 제작 요청\]/);
  assert.match(reels, /나도 그런데/);
});
