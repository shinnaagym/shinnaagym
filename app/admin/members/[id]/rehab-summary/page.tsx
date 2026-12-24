import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/auth";
import { getMemberById } from "@/lib/schedule";
import { listPtLogsByMember } from "@/lib/pt-logs";
import { listPersonalExercisesByMember } from "@/lib/personal-exercises";
import { listAssessmentsByMember } from "@/lib/assessments";
import { getIntakeQuestionnaireByMember } from "@/lib/intake";
import { listGoalMemosByMember } from "@/lib/goal-memos";
import { buildBlogContentPrompt, buildRehabSummary, buildReelsContentPrompt } from "@/lib/rehab-summary";
import { koreaTodayKey } from "@/lib/date";
import { SummaryCopyBox } from "./summary-copy-box";

/** 재활 가이드(claude.ai 아티팩트)의 "AI 운동 추천" 탭 — 요약문을 붙여넣는 곳. */
const REHAB_GUIDE_URL = "https://claude.ai/artifact/M89iHDyGss2SpZuRChcQ9J#coach";

export default async function RehabSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthed())) {
    redirect("/admin");
  }
  const { id } = await params;
  const idNum = Number(id);
  if (!Number.isInteger(idNum)) {
    notFound();
  }
  const [member, ptLogs, personalExercises, assessments, intake, goalMemos] = await Promise.all([
    getMemberById(idNum),
    listPtLogsByMember(idNum),
    listPersonalExercisesByMember(idNum),
    listAssessmentsByMember(idNum),
    getIntakeQuestionnaireByMember(idNum),
    listGoalMemosByMember(idNum),
  ]);
  if (!member) {
    notFound();
  }

  const today = koreaTodayKey();
  const summary = buildRehabSummary({
    member: { consultation_note: member.consultation_note, improvement_direction: member.improvement_direction },
    intake,
    assessments,
    ptLogs,
    personalExercises,
    goalMemos,
    today,
  });
  const contentInput = {
    memberCreatedAt: member.created_at,
    intake,
    assessments,
    ptLogs,
    goalMemos,
    today,
  };
  const blogText = buildBlogContentPrompt(contentInput);
  const reelsText = buildReelsContentPrompt(contentInput);

  return (
    <div className="mx-auto max-w-2xl px-6 py-8">
      <div className="mb-6">
        <p className="text-sm tracking-[0.2em] text-coral uppercase mb-1">Rehab Summary</p>
        <h1 className="font-display text-2xl">{member.name}님의 AI 추천용 요약</h1>
        <p className="text-sm text-ink/70 mt-2 leading-relaxed">
          상담·초진 문진·최근 평가 3건·최근 PT 일지 10회·통증/수행 척도 추이를 한 번에 정리했어요. 복사해서
          재활 가이드의 &quot;AI 운동 추천&quot; 탭이나 Claude 채팅에 붙여넣으면 현재 단계와 운동을 추천받을 수 있어요.
        </p>
      </div>

      <SummaryCopyBox summary={summary} blogText={blogText} reelsText={reelsText} guideUrl={REHAB_GUIDE_URL} />

      <p className="text-xs text-ink/60 mt-4 leading-relaxed">
        &quot;요약 복사&quot;·&quot;블로그용 복사&quot;·&quot;릴스용 복사&quot; 모두 이름·연락처·추천인은 빼지만,
        초진 문진·평가·상담 기록 같은 자유 텍스트는 그대로 들어가요 — 붙여넣기 전에 개인을 알아볼 수 있는
        내용이 없는지 한 번 확인해 주세요. &quot;블로그용 복사&quot;·&quot;릴스용 복사&quot;는 외부에 공개될
        콘텐츠용이라 나이는 연령대로만 바꾸고, 타 병원·타 센터 이름이 나오기 쉬운 과거 치료 이력은 아예 뺐어요.
      </p>

      <Link
        href={`/admin/members/${idNum}/pt-log`}
        className="inline-block mt-6 text-sm text-coral hover:underline"
      >
        ← PT 일지로 돌아가기
      </Link>
    </div>
  );
}
