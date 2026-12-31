import { NextRequest, NextResponse } from "next/server";
import { query, UNIQUE_VIOLATION, type ReservationRow } from "@/lib/db";
import { businessHours, PURPOSE_OPTIONS } from "@/lib/constants";
import { isWithinBookingWindow, koreaCurrentHour, koreaTodayKey } from "@/lib/date";
import { getTakenSlots, isSlotFullyBooked } from "@/lib/reservations";
import { notifyNewReservation } from "@/lib/notify";
import { linkPreReservationToSchedule, listHolidays } from "@/lib/schedule";
import { sendConsultationConfirmationSms } from "@/lib/consultation-confirmation";

const PURPOSE_VALUES = new Set(PURPOSE_OPTIONS.map((option) => option.value));
const PHONE_PATTERN = /^[0-9-+ ]{9,20}$/;

// 신나아짐 링크 페이지(shinnaagym-booking.vercel.app)가 이 API를 직접 호출해
// 예약 폼을 띄운다 — 브라우저에서의 크로스 오리진 호출을 허용해야 한다.
const ALLOWED_ORIGIN = "https://shinnaagym-booking.vercel.app";

function corsHeaders(origin: string | null): HeadersInit {
  if (origin !== ALLOWED_ORIGIN) return {};
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req.headers.get("origin")) });
}

// Public: returns which (date, hour) slots are already taken + which dates are
// holidays(토요일처럼 9~15시로 단축 영업) or closedDates(설날·추석 연휴처럼
// 아예 쉬는 날, 일요일과 동일하게 취급), no personal info.
export async function GET(req: NextRequest) {
  const [taken, holidays] = await Promise.all([getTakenSlots(), listHolidays()]);
  return NextResponse.json(
    {
      taken,
      holidays: holidays.map((h) => h.holiday_date),
      closedDates: holidays.filter((h) => h.closed).map((h) => h.holiday_date),
    },
    { headers: corsHeaders(req.headers.get("origin")) },
  );
}

export async function POST(req: NextRequest) {
  const cors = corsHeaders(req.headers.get("origin"));
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400, headers: cors });
  }

  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400, headers: cors });
  }

  const { name, age, phone, purposes, purposeNote, date, hour } = body as Record<
    string,
    unknown
  >;

  if (typeof name !== "string" || name.trim().length === 0 || name.trim().length > 30) {
    return NextResponse.json({ error: "성함을 올바르게 입력해주세요." }, { status: 400, headers: cors });
  }

  const ageNum = Number(age);
  if (!Number.isInteger(ageNum) || ageNum < 1 || ageNum > 120) {
    return NextResponse.json({ error: "나이를 올바르게 입력해주세요." }, { status: 400, headers: cors });
  }

  if (typeof phone !== "string" || !PHONE_PATTERN.test(phone.trim())) {
    return NextResponse.json({ error: "연락처를 올바르게 입력해주세요." }, { status: 400, headers: cors });
  }

  if (
    !Array.isArray(purposes) ||
    purposes.length === 0 ||
    !purposes.every((p) => typeof p === "string" && PURPOSE_VALUES.has(p as never))
  ) {
    return NextResponse.json(
      { error: "운동 목적을 하나 이상 선택해주세요." },
      { status: 400, headers: cors },
    );
  }

  if (typeof purposeNote !== "string" || purposeNote.length > 200) {
    return NextResponse.json(
      { error: "설명은 200자 이내로 입력해주세요." },
      { status: 400, headers: cors },
    );
  }

  if (typeof date !== "string" || !isWithinBookingWindow(date)) {
    return NextResponse.json(
      { error: "예약 가능한 날짜 범위를 벗어났습니다." },
      { status: 400, headers: cors },
    );
  }

  const hourNum = Number(hour);
  const holiday = (await listHolidays()).find((h) => h.holiday_date === date);
  if (
    !Number.isInteger(hourNum) ||
    !businessHours(date, !!holiday, holiday?.closed ?? false).includes(hourNum)
  ) {
    return NextResponse.json({ error: "예약 시간을 올바르게 선택해주세요." }, { status: 400, headers: cors });
  }

  if (date === koreaTodayKey() && hourNum <= koreaCurrentHour()) {
    return NextResponse.json({ error: "이미 지난 시간은 예약할 수 없어요." }, { status: 400, headers: cors });
  }

  // reservations 테이블의 UNIQUE 제약은 사전예약끼리의 중복만 막아준다.
  // 관리자가 스케줄표에 직접 등록한(또는 다른 시간으로 옮긴) PT수업·상담과
  // 겹치는 것도 막기 위해, 저장 전에 class_sessions도 함께 확인한다 — 재직
  // 코치 중 그 시간에 비어있는 코치가 하나도 없을 때만 막는다(getTakenSlots와
  // 같은 기준).
  if (await isSlotFullyBooked(date, hourNum)) {
    return NextResponse.json(
      { error: "이미 예약된 시간이에요. 다른 시간을 선택해주세요." },
      { status: 409, headers: cors },
    );
  }

  try {
    const result = await query<ReservationRow>(
      `INSERT INTO reservations
         (name, age, phone, purposes, purpose_note, reservation_date, reservation_hour)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, reservation_date, reservation_hour`,
      [name.trim(), ageNum, phone.trim(), purposes, purposeNote.trim(), date, hourNum],
    );
    const row = result.rows[0];

    // 스케줄표(관리자 실사용 캘린더)에도 자동으로 반영해, 담당 코치가 사전예약 건을
    // 별도 화면을 오가지 않고도 바로 볼 수 있게 한다.
    try {
      const link = await linkPreReservationToSchedule({
        name: name.trim(),
        phone: phone.trim(),
        age: ageNum,
        purposes,
        purposeNote: purposeNote.trim(),
        date: row.reservation_date,
        hour: row.reservation_hour,
      });
      if (link) {
        await query(
          `UPDATE reservations SET member_id = $2, class_session_id = $3 WHERE id = $1`,
          [row.id, link.memberId, link.sessionId === -1 ? null : link.sessionId],
        );
      }
    } catch (linkErr) {
      // 스케줄 연동은 부가 기능이므로 실패해도 사전예약 접수 자체는 그대로 성공 처리한다.
      console.error("사전예약 스케줄 연동 실패:", linkErr);
    }

    await notifyNewReservation({
      name: name.trim(),
      age: ageNum,
      phone: phone.trim(),
      purposes,
      purposeNote: purposeNote.trim(),
      date: row.reservation_date,
      hour: row.reservation_hour,
    });
    await sendConsultationConfirmationSms({
      memberName: name.trim(),
      phone: phone.trim(),
      date: row.reservation_date,
      hour: row.reservation_hour,
    });
    return NextResponse.json(
      { ok: true, id: row.id, date: row.reservation_date, hour: row.reservation_hour },
      { status: 201, headers: cors },
    );
  } catch (err: unknown) {
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code: string }).code === UNIQUE_VIOLATION
    ) {
      return NextResponse.json(
        { error: "이미 예약된 시간이에요. 다른 시간을 선택해주세요." },
        { status: 409, headers: cors },
      );
    }
    console.error(err);
    return NextResponse.json({ error: "예약 처리 중 오류가 발생했습니다." }, { status: 500, headers: cors });
  }
}
