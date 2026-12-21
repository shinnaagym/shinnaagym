import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/auth";
import {
  createSession,
  findOrCreateMemberByPhone,
  getDayHours,
  getMemberById,
  listSessionsInRange,
} from "@/lib/schedule";
import { isValidDateKey } from "@/lib/date";
import { recordUndo } from "@/lib/undo";
import { sendConsultationConfirmationSms } from "@/lib/consultation-confirmation";
import { sendTrialConfirmationSms } from "@/lib/trial-confirmation";
import type { PtType, SessionEntryType } from "@/lib/db";

const VALID_ENTRY_TYPES: SessionEntryType[] = ["session", "consultation", "trial", "memo", "blocked"];
const VALID_PT_TYPES: PtType[] = ["1:1", "2:1"];

export async function GET(req: NextRequest) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const from = req.nextUrl.searchParams.get("from");
  const to = req.nextUrl.searchParams.get("to");
  if (!from || !to || !isValidDateKey(from) || !isValidDateKey(to)) {
    return NextResponse.json({ error: "잘못된 날짜 범위입니다." }, { status: 400 });
  }
  const sessions = await listSessionsInRange(from, to);
  return NextResponse.json({ sessions });
}

export async function POST(req: NextRequest) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as
    | {
        memberId?: unknown;
        coachId?: unknown;
        date?: unknown;
        hour?: unknown;
        minute?: unknown;
        memo?: unknown;
        entryType?: unknown;
        ptType?: unknown;
        newName?: unknown;
        newPhone?: unknown;
      }
    | null;

  const entryType: SessionEntryType =
    typeof body?.entryType === "string" && VALID_ENTRY_TYPES.includes(body.entryType as SessionEntryType)
      ? (body.entryType as SessionEntryType)
      : "session";
  const ptType: PtType =
    typeof body?.ptType === "string" && VALID_PT_TYPES.includes(body.ptType as PtType)
      ? (body.ptType as PtType)
      : "1:1";
  const coachId = Number(body?.coachId);
  const date = typeof body?.date === "string" ? body.date : "";
  const hour = Number(body?.hour);
  const minute =
    typeof body?.minute === "number" && Number.isInteger(body.minute) && body.minute >= 0 && body.minute <= 59
      ? body.minute
      : 0;
  let memo = typeof body?.memo === "string" ? body.memo : "";

  if (!Number.isInteger(coachId) || !isValidDateKey(date) || !Number.isInteger(hour)) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }

  // 토요일·공휴일은 15시까지만 운영하는데, "새 일정" 모달의 고정 요일(여러 주
  // 반복) 예약은 처음 고른 시간이 그 주엔 영업시간 안이어도 몇 주 뒤의 같은
  // 요일이 공휴일일 수 있어 그때도 그대로 예약돼버리는 문제가 있었다. 실제
  // 수업·상담·체험(PT 일지로 이어지는 진짜 예약)은 항상 그 날짜의 실제 운영
  // 시간을 다시 확인해, 반복 예약이든 단건이든 영업시간 밖이면 막는다.
  if (entryType === "session" || entryType === "consultation" || entryType === "trial") {
    const hours = await getDayHours(date);
    if (hours.closed || hour < hours.start || hour >= hours.end) {
      return NextResponse.json({ error: "영업 시간을 벗어난 시간이에요." }, { status: 400 });
    }
  }

  let memberId: number | null = null;

  if (entryType === "session") {
    memberId = Number(body?.memberId);
    if (!Number.isInteger(memberId)) {
      return NextResponse.json({ error: "회원을 선택해주세요." }, { status: 400 });
    }
  } else if (entryType === "consultation") {
    const existingMemberId = Number(body?.memberId);
    if (Number.isInteger(existingMemberId)) {
      memberId = existingMemberId;
    } else {
      const newName = typeof body?.newName === "string" ? body.newName.trim() : "";
      const newPhone = typeof body?.newPhone === "string" ? body.newPhone.trim() : "";
      if (!newName) {
        return NextResponse.json(
          { error: "상담자를 선택하거나 이름을 입력해주세요." },
          { status: 400 },
        );
      }
      const member = await findOrCreateMemberByPhone({
        name: newName,
        phone: newPhone,
        coachId,
        notes: "관리자가 상담 예약으로 직접 등록함",
      });
      memberId = member.id;
    }
  } else if (entryType === "trial") {
    const existingMemberId = Number(body?.memberId);
    if (Number.isInteger(existingMemberId)) {
      memberId = existingMemberId;
    } else {
      const newName = typeof body?.newName === "string" ? body.newName.trim() : "";
      const newPhone = typeof body?.newPhone === "string" ? body.newPhone.trim() : "";
      if (!newName) {
        return NextResponse.json(
          { error: "체험 회원을 선택하거나 이름을 입력해주세요." },
          { status: 400 },
        );
      }
      // 상담과 마찬가지로 결제(패키지 등록) 전까지는 lead로 등록해 회원 관리
      // 목록에 노출하지 않는다 — 연장(등록)하면 createPackage가 자동으로
      // 승격시켜, 이 체험 기록이 그대로 이어붙은 채 나타난다.
      const member = await findOrCreateMemberByPhone({
        name: newName,
        phone: newPhone,
        coachId,
        notes: "관리자가 체험 수업으로 직접 등록함",
      });
      memberId = member.id;
    }
  } else if (entryType === "memo" && !memo.trim()) {
    return NextResponse.json({ error: "메모 내용을 입력해주세요." }, { status: 400 });
  } else if (entryType === "blocked" && !memo.trim()) {
    memo = "수업 불가";
  }

  try {
    const session = await createSession({ memberId, coachId, date, hour, minute, memo, entryType, ptType });

    const member = memberId != null ? await getMemberById(memberId) : null;
    const who = member ? `${member.name} 회원` : entryType === "memo" ? "메모" : "일정";
    await recordUndo(`${who} ${date} ${hour}시 예약`, [
      { op: "delete", table: "class_sessions", id: session.id },
    ]);

    // 스케줄표에서 관리자가 직접 상담을 등록한 경우도, 사전예약 폼으로 들어온
    // 경우와 마찬가지로 등록 즉시 안내 문자를 보낸다.
    if (entryType === "consultation" && member) {
      await sendConsultationConfirmationSms({
        memberName: member.name,
        phone: member.phone,
        date,
        hour,
        minute,
      });
    }
    // 체험도 상담과 마찬가지로 예약 즉시 전용 확인 문자를 보낸다(문구는
    // 설정 화면의 "체험 등록 문자"에서 따로 고칠 수 있음).
    if (entryType === "trial" && member) {
      await sendTrialConfirmationSms({
        memberName: member.name,
        phone: member.phone,
        date,
        hour,
        minute,
      });
    }

    return NextResponse.json({ session }, { status: 201 });
  } catch (err: unknown) {
    if (typeof err === "object" && err !== null && "code" in err && (err as { code: string }).code === "23505") {
      return NextResponse.json({ error: "이미 예약된 시간이에요." }, { status: 409 });
    }
    console.error(err);
    return NextResponse.json({ error: "예약 생성 중 오류가 발생했습니다." }, { status: 500 });
  }
}
