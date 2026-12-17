// 회원의 상담·평가·PT 일지·통증/수행 추이를 한 덩어리 텍스트로 정리한다.
// 트레이너가 이 텍스트를 복사해 재활 가이드의 "AI 운동 추천"이나 Claude 채팅에
// 붙여넣으면, 10단계 재활 프로토콜 기준으로 현재 단계와 운동을 추천받을 수 있다.
// 외부로 붙여넣는 용도이므로 이름·연락처·추천인 같은 식별 정보는 넣지 않는다.
import type {
  AssessmentRow,
  GoalMemoRow,
  IntakeQuestionnaireRow,
  PersonalExerciseRow,
  PtLogExercise,
  PtLogRow,
} from "./db.ts";
import { flaggedMovementSummaries, FUNCTIONAL_TESTS } from "./assessment-movements.ts";
import {
  computeFaamScore,
  computeKoos12Score,
  computeOdiNdiScore,
  computeQuickDashScore,
  computeStartBackScore,
} from "./prom-instruments.ts";

export interface RehabSummaryInput {
  /** 회원 정보 중 상담 기록 성격의 자유 텍스트만 받는다(이름·연락처는 받지 않음). */
  member: { consultation_note: string; improvement_direction: string };
  intake: IntakeQuestionnaireRow | null;
  assessments: AssessmentRow[];
  ptLogs: PtLogRow[];
  personalExercises?: PersonalExerciseRow[];
  goalMemos?: GoalMemoRow[];
  /** 요약을 만든 날짜(YYYY-MM-DD). 테스트에서 고정하려고 받는다. */
  today: string;
}

export const SUMMARY_LIMITS = { assessments: 3, ptLogs: 10, personalExercises: 3 } as const;

const clean = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();
const has = (s: string | null | undefined): boolean => clean(s).length > 0;

function dateOf(isoOrDate: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
  const d = new Date(isoOrDate);
  return Number.isNaN(d.getTime()) ? clean(isoOrDate) : d.toISOString().slice(0, 10);
}

function assessmentDate(a: AssessmentRow): string {
  return has(a.evaluated_at) ? clean(a.evaluated_at) : dateOf(a.created_at);
}

function promLines(src: {
  odi_answers: Record<string, number>;
  ndi_answers: Record<string, number>;
  quickdash_answers: Record<string, number>;
  koos12_answers: Record<string, number>;
  faam_adl_answers: Record<string, number>;
  faam_sports_answers: Record<string, number>;
  startback_answers: Record<string, number>;
}): string[] {
  const out: string[] = [];
  const odi = computeOdiNdiScore(src.odi_answers ?? {});
  if (odi != null) out.push(`ODI(요통 기능장애) ${odi}% (낮을수록 좋음)`);
  const ndi = computeOdiNdiScore(src.ndi_answers ?? {});
  if (ndi != null) out.push(`NDI(목 기능장애) ${ndi}% (낮을수록 좋음)`);
  const qd = computeQuickDashScore(src.quickdash_answers ?? {});
  if (qd != null) out.push(`QuickDASH(상지) ${qd}점 (낮을수록 좋음)`);
  const koos = computeKoos12Score(src.koos12_answers ?? {});
  if (koos != null) out.push(`KOOS-12(무릎) ${koos}점 (높을수록 좋음)`);
  const faamAdl = computeFaamScore(src.faam_adl_answers ?? {});
  if (faamAdl != null) out.push(`FAAM-ADL(발목 일상) ${faamAdl}% (높을수록 좋음)`);
  const faamSp = computeFaamScore(src.faam_sports_answers ?? {});
  if (faamSp != null) out.push(`FAAM-스포츠(발목) ${faamSp}% (높을수록 좋음)`);
  const sb = computeStartBackScore(src.startback_answers ?? {});
  if (sb) out.push(`STarT Back ${sb.riskLabel} (총점 ${sb.total}/9, 심리사회 ${sb.subscale}/5)`);
  return out;
}

function intakeSection(intake: IntakeQuestionnaireRow): string[] {
  const L: string[] = [];
  if (intake.age != null) L.push(`- 나이: ${intake.age}세`);
  const purposes = [...(intake.exercise_purposes ?? []), clean(intake.exercise_purpose_other)].filter(has);
  if (purposes.length) L.push(`- 운동 목적: ${purposes.join(", ")}`);
  if (has(intake.major_complaint)) L.push(`- 주 호소: ${clean(intake.major_complaint)}`);
  if (has(intake.minor_complaint)) L.push(`- 부 호소: ${clean(intake.minor_complaint)}`);
  const onset = [
    has(intake.pain_onset_period) ? `시작 시기 ${clean(intake.pain_onset_period)}` : "",
    has(intake.pain_onset_type) ? `양상 ${clean(intake.pain_onset_type)}` : "",
    has(intake.pain_moi) ? `손상 기전 ${clean(intake.pain_moi)}` : "",
  ].filter(has);
  if (onset.length) L.push(`- 통증 발생: ${onset.join(" / ")}`);
  const pm = (intake.pain_movements ?? []).filter((p) => has(p.movement));
  if (pm.length) {
    L.push("- 아픈 동작(NRS 최저/최고/현재):");
    for (const p of pm) {
      const v = (n: number | null) => (n == null ? "-" : String(n));
      L.push(`  · ${clean(p.movement)}: ${v(p.nrsBest)}/${v(p.nrsWorst)}/${v(p.nrsCurrent)}`);
    }
  }
  const chars = [...(intake.pain_characteristics ?? []), clean(intake.pain_characteristics_other)].filter(has);
  if (chars.length) L.push(`- 통증 성격: ${chars.join(", ")}`);
  const cycle = [
    has(intake.pain_cycle_situation) ? `상황 ${clean(intake.pain_cycle_situation)}` : "",
    has(intake.pain_cycle_morning) ? `아침 ${clean(intake.pain_cycle_morning)}` : "",
    has(intake.pain_cycle_noon) ? `낮 ${clean(intake.pain_cycle_noon)}` : "",
    has(intake.pain_cycle_evening) ? `저녁 ${clean(intake.pain_cycle_evening)}` : "",
    has(intake.pain_cycle_night) ? `밤 ${clean(intake.pain_cycle_night)}` : "",
  ].filter(has);
  if (cycle.length) L.push(`- 하루 중 통증 변화: ${cycle.join(" / ")}`);
  if (has(intake.improve_factors)) L.push(`- 좋아지는 요인: ${clean(intake.improve_factors)}`);
  if (has(intake.worsen_factors)) L.push(`- 나빠지는 요인: ${clean(intake.worsen_factors)}`);
  if (has(intake.perceived_cause)) L.push(`- 본인이 생각하는 원인: ${clean(intake.perceived_cause)}`);
  if (has(intake.past_same_pain_history)) L.push(`- 과거 같은 통증: ${clean(intake.past_same_pain_history)}`);
  if (has(intake.past_treatment)) L.push(`- 과거 치료: ${clean(intake.past_treatment)}`);
  if (has(intake.post_pain_action)) L.push(`- 통증 후 대처: ${clean(intake.post_pain_action)}`);
  const life = [
    has(intake.frequent_movement) ? `자주 하는 동작 ${clean(intake.frequent_movement)}` : "",
    has(intake.stance_leg) ? `디딤발 ${clean(intake.stance_leg)}` : "",
    has(intake.leg_cross) ? `다리 꼬기 ${clean(intake.leg_cross)}` : "",
    intake.sleep_hours != null ? `수면 ${intake.sleep_hours}시간` : "",
    has(intake.sleep_quality) ? `수면 질 ${clean(intake.sleep_quality)}` : "",
    has(intake.stress_level) ? `스트레스 ${clean(intake.stress_level)}` : "",
    intake.drinking ? "음주함" : "",
    intake.smoking ? "흡연함" : "",
  ].filter(has);
  if (life.length) L.push(`- 생활 습관: ${life.join(" / ")}`);
  if (has(intake.other_notes)) L.push(`- 기타: ${clean(intake.other_notes)}`);
  const prom = promLines(intake);
  if (prom.length) L.push(`- 초진 설문: ${prom.join(" / ")}`);
  return L;
}

function assessmentSection(a: AssessmentRow, opts: { includeExercisePerformance?: boolean } = {}): string[] {
  const includeExercisePerformance = opts.includeExercisePerformance ?? true;
  const L: string[] = [`[평가 ${assessmentDate(a)}]`];
  const nprs = [
    a.nprs_rest != null ? `휴식 ${a.nprs_rest}/10` : "",
    a.nprs_activity != null ? `활동 ${a.nprs_activity}/10` : "",
  ].filter(has);
  if (nprs.length) L.push(`- 통증(NPRS): ${nprs.join(", ")}`);
  const flagged = flaggedMovementSummaries(a.movements ?? {});
  if (flagged.length) {
    L.push("- 관절 움직임 평가(통증·보상·근력):");
    for (const f of flagged) L.push(`  · ${f}`);
  }
  const notes: Record<string, string> = {
    core: a.core_note,
    squat: a.squat_note,
    overheadSquat: a.overhead_squat_note,
    pushup: a.pushup_note,
    hipHinge: a.hip_hinge_note,
    balance: a.balance_note,
    ybt: a.ybt_note,
  };
  const pf = a.functional_test_pain_free ?? {};
  const fn = FUNCTIONAL_TESTS.filter((t) => has(notes[t.key]) || typeof pf[t.key] === "boolean");
  if (fn.length || (a.custom_functional_tests ?? []).some((c) => has(c.title) || has(c.note))) {
    L.push("- 기능적 움직임 검사:");
    for (const t of fn) {
      const painFree = pf[t.key] === true ? " (통증 없음)" : pf[t.key] === false ? " (통증 있음)" : "";
      L.push(`  · ${t.label}${painFree}${has(notes[t.key]) ? `: ${clean(notes[t.key])}` : ""}`);
    }
    for (const c of a.custom_functional_tests ?? []) {
      if (has(c.title) || has(c.note)) L.push(`  · ${clean(c.title) || "추가 검사"}: ${clean(c.note)}`);
    }
  }
  const triggers = (a.pain_triggers ?? []).length
    ? a.pain_triggers
    : has(a.pain_trigger_note)
      ? [{ note: a.pain_trigger_note, painScale: a.pain_scale }]
      : [];
  const tl = triggers.filter((t) => has(t.note));
  if (tl.length) {
    L.push(`- 통증 유발 동작: ${tl.map((t) => `${clean(t.note)}${t.painScale != null ? ` ${t.painScale}/10` : ""}`).join(", ")}`);
  }
  if (includeExercisePerformance) {
    const perf = (a.exercise_performance ?? []).filter((e) => has(e.exercise));
    if (perf.length) {
      L.push("- 운동 수행능력:");
      for (const e of perf) {
        const load = [
          e.weight != null ? `${e.weight}kg` : "",
          e.reps != null ? `${e.reps}회` : "",
          e.rpe != null ? `RPE ${e.rpe}` : "",
        ].filter(has);
        L.push(`  · ${clean(e.exercise)}${load.length ? ` ${load.join(" × ")}` : ""}${has(e.note) ? ` — ${clean(e.note)}` : ""}`);
      }
    }
  }
  const lsi = [
    a.hop_test_lsi != null ? `홉 테스트 LSI ${a.hop_test_lsi}%` : "",
    a.cmj_lsi != null ? `CMJ LSI ${a.cmj_lsi}%` : "",
    a.hamstring_lsi != null ? `햄스트링 LSI ${a.hamstring_lsi}%` : "",
    a.asymptomatic_loading_weeks != null ? `무증상 부하 ${a.asymptomatic_loading_weeks}주` : "",
  ].filter(has);
  if (lsi.length) L.push(`- 복귀 지표: ${lsi.join(", ")}`);
  const prom = promLines(a);
  if (prom.length) L.push(`- 설문: ${prom.join(" / ")}`);
  return L.length > 1 ? L : [...L, "- (기록된 항목 없음)"];
}

function exerciseLine(ex: PtLogExercise): string {
  const name = clean(ex.name) || "운동";
  if (ex.circuit) {
    const c = ex.circuit;
    const parts = [clean(c.type), c.minutes != null ? `${c.minutes}분` : "", c.rounds != null ? `${c.rounds}라운드` : "", clean(c.workout)].filter(has);
    return `${name}(서킷 ${parts.join(" · ")})${has(ex.note) ? ` — ${clean(ex.note)}` : ""}`;
  }
  const groups = (ex.groups ?? [])
    .map((g) => {
      const w = clean(g.weight);
      const r = clean(g.reps);
      const load = [w ? (/^\d+(\.\d+)?$/.test(w) ? `${w}kg` : w) : "", r ? (/^\d+$/.test(r) ? `${r}회` : r) : ""].filter(has).join(" × ");
      return g.sets != null && load ? `${load} × ${g.sets}세트` : load;
    })
    .filter(has);
  const eq = clean(ex.equipment);
  return `${name}${eq && eq !== "circuit" ? `(${eq})` : ""}${groups.length ? ` ${groups.join(", ")}` : ""}${has(ex.note) ? ` — ${clean(ex.note)}` : ""}`;
}

function trend(label: string, points: { date: string; v: number }[], better: "low" | "high"): string | null {
  if (points.length === 0) return null;
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const recent = sorted.slice(-3);
  const avg = Math.round((recent.reduce((s, p) => s + p.v, 0) / recent.length) * 10) / 10;
  let dir = "";
  if (sorted.length >= 2) {
    const diff = last.v - first.v;
    if (diff === 0) dir = "변화 없음";
    else if ((diff < 0) === (better === "low")) dir = "좋아지는 중";
    else dir = "나빠지는 중";
  }
  return `- ${label}: 처음 ${first.v}(${first.date}) → 최근 ${last.v}(${last.date}), 최근 ${recent.length}회 평균 ${avg}, 기록 ${sorted.length}회${dir ? ` · ${dir}` : ""}`;
}

function ptLogSection(logs: PtLogRow[]): string[] {
  const L: string[] = [];
  const pain = logs.filter((l) => l.pain_scale != null).map((l) => ({ date: dateOf(l.log_date), v: l.pain_scale as number }));
  const perf = logs.filter((l) => l.performance_scale != null).map((l) => ({ date: dateOf(l.log_date), v: l.performance_scale as number }));
  const t1 = trend("PT 일지 통증 척도 추이(0~10, 낮을수록 좋음)", pain, "low");
  const t2 = trend("PT 일지 수행 척도 추이(높을수록 좋음)", perf, "high");
  if (t1) L.push(t1);
  if (t2) L.push(t2);
  const sessions = logs
    .filter((l) => (l.exercises ?? []).length > 0 || has(l.memo) || l.pain_scale != null || l.performance_scale != null)
    .slice(0, SUMMARY_LIMITS.ptLogs);
  if (sessions.length) {
    L.push(`- 최근 PT 일지 ${sessions.length}회 (최신순):`);
    for (const l of sessions) {
      const scales = [
        l.pain_scale != null ? `통증 ${l.pain_scale}/10` : "",
        l.performance_scale != null ? `수행 ${l.performance_scale}` : "",
      ].filter(has);
      L.push(`  [${dateOf(l.log_date)}]${scales.length ? ` ${scales.join(", ")}` : ""}`);
      for (const ex of l.exercises ?? []) L.push(`    · ${exerciseLine(ex)}`);
      if (has(l.memo)) L.push(`    메모: ${clean(l.memo)}`);
    }
  }
  return L;
}

const FRAMEWORK = `[참고: 10단계 재활 프로토콜]
1 보호·가동성·활성화 / 2 등척성 / 3 편심·동심 근력과 정렬 / 4 고유수용성·단측 안정성 / 5 기초 충격 흡수(착지) / 6 양발 플라이오 / 7 선형 가속 / 8 선형 감속 / 9 단측 플라이오·방향 전환 / 10 반응성 민첩성·실전 복귀.
기준 기반 진행: 현재 단계 동작을 통증·부종·정렬 보상 없이 수행할 때 다음 단계로 진급. 5단계 진입 기준은 부종·통증 없음, 완전 가동범위, 근력 대칭성(LSI) 70~80% 이상, 한 발 스쿼트 10회 정렬 유지. 척추(목·허리)는 7~8단계를 건너뛰고, 일반인·고령자 일상 복귀는 5단계까지로 충분.`;

const REQUEST = `[요청]
위 데이터를 바탕으로 (1) 재활 부위와 현재 단계(1~10)를 근거와 함께 추정하고, (2) 그 단계에 맞으면서 다음 단계 기준을 통과하도록 돕는 운동을 다양하게 추천해 주세요. 운동마다 이 회원에게 필요한 이유, 방법, 세트·반복, 큐잉, 더 쉬운/어려운 버전을 적고, (3) 지금 피해야 할 동작과 (4) 다음 단계로 넘어갔는지 확인할 방법도 알려 주세요. 데이터만으로 판단하기 어려운 부분은 추가로 확인할 항목으로 적어 주세요. 야간통·저림·원인 모를 부종 같은 위험 신호가 보이면 의료진 확인을 먼저 권해 주세요.`;

/** PT 일지의 '상담 내용' 초기값으로 쓰는, 초진 문진·평가만 간추린 요약문.
    상담 기록·PT 일지·AI 프롬프트(10단계 프로토콜 등)는 넣지 않는다 — 그건
    코치가 직접 적는 자유 메모 자리이거나 PT 일지 화면에 이미 따로 보이므로.
    운동 수행능력도 뺀다 — 같은 화면의 "운동 수행능력 그래프"에 이미 나오므로
    (붙여넣기용 전체 요약인 buildRehabSummary에는 그대로 남겨둔다). */
export function buildIntakeAssessmentSummary(input: {
  intake: IntakeQuestionnaireRow | null;
  assessments: AssessmentRow[];
}): string {
  const out: string[] = [];
  if (input.intake) {
    const lines = intakeSection(input.intake);
    if (lines.length) {
      out.push(`■ 초진 문진 (${dateOf(input.intake.updated_at || input.intake.created_at)})`, ...lines);
    }
  }
  const assessments = [...input.assessments]
    .sort((a, b) => assessmentDate(b).localeCompare(assessmentDate(a)))
    .slice(0, SUMMARY_LIMITS.assessments);
  if (assessments.length) {
    if (out.length) out.push("");
    out.push(
      `■ 평가 (최근 ${assessments.length}건${input.assessments.length > assessments.length ? ` / 전체 ${input.assessments.length}건` : ""}, 최신순)`,
    );
    for (const a of assessments) out.push(...assessmentSection(a, { includeExercisePerformance: false }));
  }
  return out.join("\n");
}

/** 붙여넣기용 회원 요약문을 만든다. 데이터가 없는 섹션은 생략한다. */
export function buildRehabSummary(input: RehabSummaryInput): string {
  const out: string[] = [
    "[회원 재활 데이터 요약]",
    `요약일 ${input.today} · 신나아짐 관리자 기록 기준 · 이름·연락처는 제외함`,
  ];

  const consult: string[] = [];
  if (has(input.member.consultation_note)) consult.push(`- 상담 기록: ${clean(input.member.consultation_note)}`);
  if (has(input.member.improvement_direction)) consult.push(`- 개선 방향: ${clean(input.member.improvement_direction)}`);
  for (const g of (input.goalMemos ?? []).slice(0, 5)) {
    if (has(g.content)) consult.push(`- 목표 메모(${dateOf(g.created_at)}): ${clean(g.content)}`);
  }
  if (consult.length) out.push("", "■ 상담·목표", ...consult);

  if (input.intake) {
    const intake = intakeSection(input.intake);
    if (intake.length) out.push("", `■ 초진 문진 (${dateOf(input.intake.updated_at || input.intake.created_at)})`, ...intake);
  }

  const assessments = [...input.assessments]
    .sort((a, b) => assessmentDate(b).localeCompare(assessmentDate(a)))
    .slice(0, SUMMARY_LIMITS.assessments);
  if (assessments.length) {
    out.push("", `■ 평가 (최근 ${assessments.length}건${input.assessments.length > assessments.length ? ` / 전체 ${input.assessments.length}건` : ""}, 최신순)`);
    for (const a of assessments) out.push(...assessmentSection(a));
  }

  const logs = [...input.ptLogs].sort((a, b) => dateOf(b.log_date).localeCompare(dateOf(a.log_date)));
  const pt = ptLogSection(logs);
  if (pt.length) out.push("", "■ PT 일지", ...pt);

  const pe = (input.personalExercises ?? [])
    .filter((p) => (p.exercises ?? []).length > 0)
    .sort((a, b) => dateOf(b.log_date).localeCompare(dateOf(a.log_date)))
    .slice(0, SUMMARY_LIMITS.personalExercises);
  if (pe.length) {
    out.push("", `■ 개인 운동 (최근 ${pe.length}회)`);
    for (const p of pe) {
      const done = p.exercises.filter((e) => e.done).length;
      out.push(`  [${dateOf(p.log_date)}] 완료 ${done}/${p.exercises.length}: ${p.exercises.map((e) => clean(e.name)).filter(has).join(", ")}`);
    }
  }

  if (out.length === 2) out.push("", "(아직 상담·평가·PT 일지 기록이 없습니다.)");
  out.push("", FRAMEWORK, "", REQUEST);
  return out.join("\n");
}
