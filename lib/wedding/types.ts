// 결혼 준비 공유 사이트(/wedding) 공용 타입 — 클라이언트/서버 양쪽에서 쓴다.

export interface WeddingMember {
  id: number;
  name: string;
  color: string;
  isOwner: boolean;
}

export type RepeatRule = "none" | "daily" | "weekly" | "monthly" | "yearly";

export const REPEAT_LABELS: Record<RepeatRule, string> = {
  none: "반복 없음",
  daily: "매일",
  weekly: "매주",
  monthly: "매월",
  yearly: "매년",
};

/** ownerId가 null이면 "우리"(공동) 일정/지출이다. */
export interface WeddingEvent {
  id: number;
  title: string;
  ownerId: number | null;
  allDay: boolean;
  startDate: string; // YYYY-MM-DD
  startTime: string | null; // HH:MM
  endDate: string;
  endTime: string | null;
  repeat: RepeatRule;
  /** 음력 일정: 매년 반복이면 해마다 같은 음력 날짜에 표시 */
  lunar: boolean;
  color: string | null;
  memo: string;
}

export interface WeddingDday {
  id: number;
  title: string;
  date: string;
  emoji: string;
  color: string;
  pinned: boolean;
  yearly: boolean;
}

export interface WeddingIncome {
  id: number;
  memberId: number;
  month: string; // YYYY-MM
  label: string;
  amount: number;
}

export interface WeddingFixedCost {
  id: number;
  ownerId: number | null;
  name: string;
  category: string;
  amount: number;
  payDay: number | null;
  active: boolean;
  startMonth: string | null; // YYYY-MM, null이면 처음부터
  memo: string;
}

export type SavingKind = "invest" | "saving";
export type SavingRepeat = "none" | "weekly" | "monthly" | "yearly";
export const SAVING_REPEAT_LABELS: Record<SavingRepeat, string> = {
  none: "반복 안 함",
  weekly: "매주",
  monthly: "매달",
  yearly: "매년",
};
export const SAVING_KIND_LABELS: Record<SavingKind, string> = { saving: "적금·저축", invest: "투자" };

export interface WeddingSaving {
  id: number;
  /** 이 회차의 날짜(반복이면 펼친 날짜) */
  spentOn: string;
  /** 첫 회차 날짜(반복이 아니면 spentOn과 같음) */
  startOn: string;
  repeat: SavingRepeat;
  repeatEnd: string | null;
  ownerId: number | null;
  kind: SavingKind;
  name: string;
  amount: number;
  memo: string;
}

export interface WeddingExpense {
  id: number;
  spentOn: string; // YYYY-MM-DD
  ownerId: number | null;
  category: string;
  amount: number;
  memo: string;
}

export interface WeddingBudgetItem {
  id: number;
  category: string;
  item: string;
  budget: number;
  actual: number;
  paid: boolean;
  dueDate: string | null;
  memo: string;
}

export interface WeddingTrip {
  id: number;
  title: string;
  destination: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  memo: string;
  itemCount: number;
  checkedCount: number;
}

export interface WeddingTripPlan {
  id: number;
  tripId: number;
  day: string; // YYYY-MM-DD
  time: string | null; // HH:MM
  title: string;
  place: string;
  memo: string;
}

export interface WeddingTripItem {
  id: number;
  tripId: number;
  name: string;
  ownerId: number | null; // null = 우리
  checked: boolean;
}

export interface WeddingDebtPayment {
  id: number;
  debtId: number;
  paidOn: string; // YYYY-MM-DD
  amount: number;
  memo: string;
}

/** 갚을 돈: 원금과 입금 기록(최근 것부터). */
export interface WeddingDebt {
  id: number;
  title: string;
  lender: string;
  ownerId: number | null;
  principal: number;
  memo: string;
  payments: WeddingDebtPayment[];
}

export interface WeddingInvite {
  token: string;
  memberName: string | null; // 있으면 그 사람의 로그인 링크, 없으면 새 가입 초대
  expiresAt: string;
  createdAt: string;
}

export interface WeddingSettings {
  weddingDate: string | null;
  startDate: string | null; // 처음 만난 날(D+)
  title: string;
}

/** 각자 매달 쓰는 생활비: 고정비(생활비)로 정한 금액에서, 이 카테고리 지출이 빠져나간다. */
export const LIVING_CATEGORY = "생활비";

export const EXPENSE_CATEGORIES = [
  LIVING_CATEGORY,
  "식비",
  "카페·간식",
  "데이트",
  "교통",
  "쇼핑",
  "생활",
  "의료",
  "경조사",
  "결혼준비",
  "기타",
];

/** 이 카테고리의 고정비는 각자 데이트 통장에 매달 넣는 돈이다(각자의 고정비로 센다). */
export const DATE_ACCOUNT_CATEGORY = "데이트 통장";

export const FIXED_CATEGORIES = [
  DATE_ACCOUNT_CATEGORY,
  LIVING_CATEGORY,
  "주거",
  "통신",
  "보험",
  "구독",
  "교통",
  "대출",
  "용돈",
  "기타",
];

export const BUDGET_CATEGORIES = [
  "예식장",
  "스드메",
  "예물·예단",
  "신혼여행",
  "신혼집",
  "혼수·가전",
  "청첩장·답례",
  "한복·예복",
  "기타",
];

/** 비율 그래프 색 — 고정비/지출/투자/적금 */
export const FLOW_COLORS = { fixed: "#7cc8f2", spent: "#ff9f1c", invest: "#a98bf0", saving: "#4cc38a", repay: "#5b6fd6" } as const;
export const FLOW_LABELS = { fixed: "고정비", spent: "지출", invest: "투자", saving: "적금·저축", repay: "상환" } as const;

export const MEMBER_COLORS = ["#7cc8f2", "#f6a5b9", "#9bd6a4", "#c6a8f0", "#f5c77a"];
export const US_COLOR = "#ffb547";
export const EVENT_COLORS = ["#ffb547", "#7cc8f2", "#f6a5b9", "#9bd6a4", "#c6a8f0", "#f28b6b", "#a0a8b5"];

/** 할일: 날짜 하루에 붙는 체크 항목. ownerId null = 우리 */
export interface WeddingTodo {
  id: number;
  ownerId: number | null;
  title: string;
  date: string; // YYYY-MM-DD
  done: boolean;
  color: string | null;
  memo: string;
  /** 처음 정했던 날짜 — 못 해서 오늘로 미뤄진 할일만 값이 있다 */
  firstDate: string | null;
  /** 비밀 할일: 만든 사람(ownerId)에게만 보인다 */
  secret: boolean;
}

/** 습관: weekdays에 든 요일(0=일 … 6=토)마다 반복. 체크 기록은 날짜 목록. */
export interface WeddingHabit {
  id: number;
  ownerId: number | null;
  title: string;
  weekdays: string; // 예: "0123456", "135"
  startDate: string;
  endDate: string | null;
  color: string | null;
  checks: string[]; // 체크한 날짜들
}
