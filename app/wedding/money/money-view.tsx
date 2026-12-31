"use client";

import Link from "next/link";
import { useState } from "react";
import { addDays, addMonths, formatWon, weekdayLabel } from "@/lib/wedding/dates";
import { fixedApplies, isDateDeposit, type LivingAllowance, type MonthSummary } from "@/lib/wedding/summary";
import type { SavingsTotals } from "@/lib/wedding/store";
import {
  DATE_ACCOUNT_CATEGORY,
  EXPENSE_CATEGORIES,
  LIVING_CATEGORY,
  FIXED_CATEGORIES,
  SAVING_KIND_LABELS,
  SAVING_REPEAT_LABELS,
  US_COLOR,
  type SavingKind,
  type SavingRepeat,
  type WeddingExpense,
  type WeddingFixedCost,
  type WeddingIncome,
  type WeddingMember,
  type WeddingSaving,
  type WeddingDebt,
} from "@/lib/wedding/types";
import { FlowDonut } from "../donut";
import { DebtsTab } from "./debts-tab";
import { YearSheet } from "./year-sheet";
import {
  DeleteButton,
  ErrorText,
  Fab,
  Label,
  MoneyInput,
  OwnerChips,
  PrimaryButton,
  Row,
  SelectChips,
  Sheet,
  Toggle,
  api,
  inputCls,
  ownerColor,
  ownerLabel,
  useMutate,
} from "../ui";

export type MoneyTab = "summary" | "expenses" | "fixed" | "savings" | "incomes" | "debts";

const TAB_LABELS: Record<MoneyTab, string> = {
  summary: "요약",
  expenses: "지출",
  fixed: "고정비",
  savings: "투자·적금",
  incomes: "수입",
  debts: "상환",
};

interface Props {
  me: WeddingMember;
  members: WeddingMember[];
  month: string;
  today: string;
  tab: MoneyTab;
  incomes: WeddingIncome[];
  fixed: WeddingFixedCost[];
  expenses: WeddingExpense[];
  savings: WeddingSaving[];
  savingsTotals: SavingsTotals;
  debts: WeddingDebt[];
  living: LivingAllowance[];
  summary: MonthSummary;
}

type ExpenseDraft = { id?: number; spentOn: string; ownerId: number | null; category: string; amount: string; memo: string };
type FixedDraft = {
  id?: number;
  ownerId: number | null;
  name: string;
  category: string;
  amount: string;
  payDay: string;
  active: boolean;
  startMonth: string;
  memo: string;
};
type SavingDraft = {
  id?: number;
  spentOn: string; // 반복이면 첫 회차 날짜
  ownerId: number | null;
  kind: SavingKind;
  name: string;
  amount: string;
  memo: string;
  repeat: SavingRepeat;
  repeatEnd: string | null;
  /** 반복 기록을 목록에서 눌렀을 때 그 회차 날짜 */
  occurrence?: string;
};
type IncomeDraft = { id?: number; memberId: number; label: string; amount: string };

const man = (n: number) => `${(Math.round(n / 1000) / 10).toLocaleString("ko-KR")}만`;

export function MoneyView(props: Props) {
  const { me, members, month, today, tab, incomes, fixed, expenses, savings, savingsTotals, living, summary } = props;
  const [yearOpen, setYearOpen] = useState(false);
  const [hero, setHero] = useState(0);
  const [saving, setSaving] = useState<SavingDraft | null>(null);
  const [expense, setExpense] = useState<ExpenseDraft | null>(null);
  const [fixedDraft, setFixedDraft] = useState<FixedDraft | null>(null);
  const [income, setIncome] = useState<IncomeDraft | null>(null);
  const { busy, error, setError, run } = useMutate();

  const href = (m: string, t: MoneyTab) => `/wedding/money?m=${m}&tab=${t}`;
  const defaultDate = today.startsWith(month) ? today : `${month}-01`;

  function openAdd() {
    setError("");
    if (tab === "fixed") {
      setFixedDraft({
        ownerId: me.id,
        name: "",
        category: FIXED_CATEGORIES[0],
        amount: "",
        payDay: "",
        active: true,
        startMonth: month,
        memo: "",
      });
    } else if (tab === "savings") {
      setSaving({ spentOn: defaultDate, ownerId: me.id, kind: "saving", name: "", amount: "", memo: "", repeat: "none", repeatEnd: null });
    } else if (tab === "incomes") {
      setIncome({ memberId: me.id, label: "월급", amount: "" });
    } else {
      setExpense({ spentOn: defaultDate, ownerId: me.id, category: EXPENSE_CATEGORIES[0], amount: "", memo: "" });
    }
  }

  const deposits = fixed.filter((f) => isDateDeposit(f) && fixedApplies(f, month));

  function openDeposit(existing?: WeddingFixedCost) {
    setError("");
    setFixedDraft(
      existing
        ? { ...existing, amount: String(existing.amount), payDay: existing.payDay ? String(existing.payDay) : "", startMonth: existing.startMonth ?? month }
        : {
            ownerId: me.id,
            name: "데이트 통장 입금",
            category: DATE_ACCOUNT_CATEGORY,
            amount: "",
            payDay: "",
            active: true,
            startMonth: month,
            memo: "",
          },
    );
  }

  async function saveExpense() {
    if (!expense) return;
    const body = { ...expense, amount: Number(expense.amount) };
    const ok = await run(() => api(expense.id ? "PUT" : "POST", "/api/wedding/expenses", body));
    if (ok) setExpense(null);
  }
  async function saveFixed() {
    if (!fixedDraft) return;
    const body = { ...fixedDraft, amount: Number(fixedDraft.amount), payDay: Number(fixedDraft.payDay) || null };
    const ok = await run(() => api(fixedDraft.id ? "PUT" : "POST", "/api/wedding/fixed", body));
    if (ok) setFixedDraft(null);
  }
  async function saveSaving() {
    if (!saving) return;
    const { occurrence: _occurrence, ...rest } = saving;
    void _occurrence;
    const body = { ...rest, amount: Number(saving.amount) };
    const ok = await run(() => api(saving.id ? "PUT" : "POST", "/api/wedding/savings", body));
    if (ok) setSaving(null);
  }

  /** 반복 기록을 이 회차부터 그만 넣기(이전 회차까지만 남김). */
  async function stopSavingFrom(date: string) {
    if (!saving?.id) return;
    const { occurrence: _occurrence, ...rest } = saving;
    void _occurrence;
    const ok = await run(() =>
      api("PUT", "/api/wedding/savings", { ...rest, amount: Number(saving.amount), repeatEnd: addDays(date, -1) }),
    );
    if (ok) setSaving(null);
  }
  async function saveIncome() {
    if (!income) return;
    const body = { ...income, month, amount: Number(income.amount) };
    const ok = await run(() => api(income.id ? "PUT" : "POST", "/api/wedding/incomes", body));
    if (ok) setIncome(null);
  }

  function openLiving(existing?: WeddingFixedCost) {
    setError("");
    setFixedDraft(
      existing
        ? { ...existing, amount: String(existing.amount), payDay: existing.payDay ? String(existing.payDay) : "", startMonth: existing.startMonth ?? month }
        : { ownerId: me.id, name: "생활비", category: LIVING_CATEGORY, amount: "200000", payDay: "", active: true, startMonth: month, memo: "" },
    );
  }
  function addLivingExpense(ownerId: number) {
    setError("");
    setExpense({ spentOn: defaultDate, ownerId, category: LIVING_CATEGORY, amount: "", memo: "" });
  }

  const livingCard = (
    <div className="rounded-3xl bg-[#eef7f0] p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-[16px] font-bold">👛 생활비</h2>
        <button type="button" onClick={() => openLiving()} className="text-[13px] font-semibold text-[#2f9e65]">
          + 생활비 설정
        </button>
      </div>
      {living.length === 0 ? (
        <p className="mt-2 text-[14px] leading-relaxed text-[#5f8a6d]">
          각자 한 달 생활비를 정해두면, 지출에서 &apos;생활비&apos;로 적은 돈이 그 사람 생활비에서 빠져나가요.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          {living.map((l) => {
            const pct = l.fixed.amount > 0 ? Math.min(100, (l.spent / l.fixed.amount) * 100) : 100;
            return (
              <div key={l.member.id} className="rounded-2xl bg-white p-3.5 text-[13px]">
                <div className="flex items-center justify-between">
                  <button type="button" onClick={() => openLiving(l.fixed)} className="flex items-center gap-1.5 text-[14px] font-semibold">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: l.member.color }} />
                    {l.member.id === me.id ? "나" : l.member.name}
                    <span className="font-normal text-[#999]">· 한 달 {man(l.fixed.amount)}</span>
                  </button>
                  <span className={`text-[15px] font-bold ${l.left < 0 ? "text-[#e2553f]" : "text-[#2f9e65]"}`}>
                    {l.left < 0 ? "초과 " : "남음 "}
                    {formatWon(Math.abs(l.left))}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e3f1e7]">
                  <div className={`h-full rounded-full ${l.left < 0 ? "bg-[#e2553f]" : "bg-[#6cc08b]"}`} style={{ width: `${pct}%` }} />
                </div>
                {l.items.length > 0 && (
                  <ul className="mt-2 divide-y divide-[#f2f2f2]">
                    {l.items.map((e) => (
                      <li key={e.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setError("");
                            setExpense({ ...e, amount: String(e.amount) });
                          }}
                          className="flex w-full items-center justify-between py-2 text-left"
                        >
                          <span className="min-w-0 truncate text-[#666]">
                            {Number(e.spentOn.slice(5, 7))}/{Number(e.spentOn.slice(8))}
                            <span className="ml-2 text-[#333]">{e.memo || "생활비"}</span>
                          </span>
                          <span className="shrink-0 font-medium">-{formatWon(e.amount)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  onClick={() => addLivingExpense(l.member.id)}
                  className="mt-2 w-full rounded-xl bg-[#f3f9f5] py-2 text-[13px] font-medium text-[#2f9e65]"
                >
                  + 쓴 돈 기록
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  // 생활비 카드에 따로 보이는 지출은 지출 목록에서 뺀다(같은 내역이 두 번 보이지 않게).
  const inLiving = new Set(living.flatMap((l) => l.items.map((e) => e.id)));
  const listed = expenses.filter((e) => !inLiving.has(e.id));
  // 요약 맨 위 카드: 둘 합산 → 나 → 상대방
  const heroCards = [
    { key: "total", title: "이번 달 우리가 모을 수 있는 돈", b: summary.total, background: "linear-gradient(135deg, #ffb547, #ff9f1c)" },
    ...[...summary.perMember]
      .sort((a, b) => Number(b.member.id === me.id) - Number(a.member.id === me.id))
      .map((p) => ({
        key: String(p.member.id),
        title: p.member.id === me.id ? "이번 달 내가 모을 수 있는 돈" : `이번 달 ${p.member.name} 님이 모을 수 있는 돈`,
        b: p.bucket,
        background: `linear-gradient(135deg, color-mix(in srgb, ${p.member.color} 85%, #000), color-mix(in srgb, ${p.member.color} 62%, #000))`,
      })),
  ];

  const byDate = new Map<string, WeddingExpense[]>();
  for (const e of listed) byDate.set(e.spentOn, [...(byDate.get(e.spentOn) ?? []), e]);
  const maxCat = Math.max(1, ...summary.byCategory.map((c) => c.amount));

  return (
    <>
      <header className="px-5 pb-2 pt-7">
        <div className="flex items-center gap-1">
          <Link href={href(addMonths(month, -1), tab)} className="px-2 text-2xl text-[#bbb]" aria-label="이전 달">
            ‹
          </Link>
          <button
            type="button"
            onClick={() => setYearOpen(true)}
            className="flex items-center gap-1 text-[24px] font-bold tracking-tight"
            aria-label="한 해 가계부 보기"
          >
            {Number(month.slice(0, 4))}년 {Number(month.slice(5))}월 가계부
            <span className="text-[16px] text-[#bbb]">▾</span>
          </button>
          <Link href={href(addMonths(month, 1), tab)} className="px-2 text-2xl text-[#bbb]" aria-label="다음 달">
            ›
          </Link>
        </div>
      </header>
      <nav className="sticky top-0 z-20 flex gap-1 border-b border-[#f0f0f0] bg-white px-4">
        {(Object.keys(TAB_LABELS) as MoneyTab[]).map((t) => (
          <Link
            key={t}
            href={href(month, t)}
            replace
            className={`flex-1 border-b-2 py-3 text-center text-[15px] ${
              t === tab ? "border-[#ff9f1c] font-semibold text-[#222]" : "border-transparent text-[#999]"
            }`}
          >
            {TAB_LABELS[t]}
          </Link>
        ))}
      </nav>

      <div className="px-5 pb-32 pt-4">
        {tab === "debts" && <DebtsTab debts={props.debts} members={members} me={me} today={today} />}
        {tab === "summary" && (
          <div className="space-y-4">
            {/* 우리(둘 합산) · 나 · 상대방 카드를 옆으로 넘겨 본다 */}
            <div
              onScroll={(e) => {
                const el = e.currentTarget;
                const step = ((el.firstElementChild as HTMLElement | null)?.offsetWidth ?? el.clientWidth) + 12; // 카드 폭 + gap-3
                setHero(Math.round(el.scrollLeft / Math.max(1, step)));
              }}
              className="-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {heroCards.map((c) => (
                <div
                  key={c.key}
                  className="w-full shrink-0 snap-center rounded-3xl p-5 text-white"
                  style={{ background: c.background }}
                >
                  <div className="text-[14px] opacity-90">{c.title}</div>
                  <div className="mt-1 text-[30px] font-bold">{formatWon(c.b.left)}</div>
                  <div className="mt-3 grid grid-cols-6 gap-1 text-[12px]">
                    {(
                      [
                        ["수입", c.b.income],
                        ["고정비", c.b.fixed],
                        ["지출", c.b.spent],
                        ["투자", c.b.invest],
                        ["적금", c.b.saving],
                        ["상환", c.b.repay],
                      ] as const
                    ).map(([l, v]) => (
                      <div key={l}>
                        <div className="opacity-80">{l}</div>
                        <div className="font-semibold">{man(v)}</div>
                      </div>
                    ))}
                  </div>
                  {c.key === "total" ? (
                    <button
                      type="button"
                      onClick={() => setYearOpen(true)}
                      className="mt-4 w-full rounded-xl bg-white/20 py-2 text-[13px] font-medium"
                    >
                      📅 {month.slice(0, 4)}년 전체 보기
                    </button>
                  ) : (
                    <div className="mt-4 rounded-xl bg-white/15 py-2 text-center text-[12px] opacity-90">
                      &apos;우리&apos;로 적은 공동 지출은 둘 합산 카드에만 들어가요
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="-mt-2 flex justify-center gap-1.5" aria-hidden>
              {heroCards.map((c, i) => (
                <span key={c.key} className={`h-1.5 rounded-full transition-all ${i === hero ? "w-4 bg-[#ff9f1c]" : "w-1.5 bg-[#ddd]"}`} />
              ))}
            </div>

            <div className="rounded-2xl border border-[#f0f0f0] p-4">
              <h2 className="mb-3 text-[15px] font-semibold">이번 달 어디로 나갔을까?</h2>
              <FlowDonut values={summary.total} income={summary.total.income} />
            </div>

            <div className="rounded-3xl bg-[#fff1f4] p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-[16px] font-bold">💑 데이트 통장</h2>
                <button type="button" onClick={() => openDeposit()} className="text-[13px] font-semibold text-[#e0587a]">
                  + 입금액 설정
                </button>
              </div>
              {deposits.length === 0 ? (
                <p className="mt-2 text-[14px] leading-relaxed text-[#9a6b77]">
                  매달 각자 얼마씩 넣을지 정해두면 각자의 고정비로 계산돼요.
                </p>
              ) : (
                <>
                  <div className="mt-2 text-[13px] text-[#9a6b77]">매달 둘이 함께 넣는 돈</div>
                  <div className="text-[26px] font-bold text-[#e0587a]">{formatWon(deposits.reduce((t, d) => t + d.amount, 0))}</div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {deposits.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => openDeposit(d)}
                        className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[13px]"
                      >
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: ownerColor(d.ownerId, members) }} />
                        {ownerLabel(d.ownerId, members, me.id)} 매달 {man(d.amount)}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {livingCard}

            <div className="space-y-2">
              {[{ key: "us", label: "우리 (공동)", color: US_COLOR, b: summary.shared, showIncome: false }].map((r) => (
                <div key={r.key} className="rounded-2xl bg-[#f6f7f9] p-4">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-[15px] font-semibold">
                      <span className="h-3 w-3 rounded-full" style={{ background: r.color }} />
                      {r.label}
                    </span>
                    <span className={`text-[16px] font-bold ${r.b.left < 0 ? "text-[#e2553f]" : "text-[#222]"}`}>
                      {formatWon(r.b.left)}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] text-[#888]">
                    {r.showIncome && <span>수입 {man(r.b.income)}</span>}
                    {r.b.transfer > 0 && <span>{r.showIncome ? "통장 입금" : "입금"} {man(r.b.transfer)}</span>}
                    <span>고정비 {man(r.b.fixed)}</span>
                    <span>지출 {man(r.b.spent)}</span>
                    {r.b.invest > 0 && <span>투자 {man(r.b.invest)}</span>}
                    {r.b.saving > 0 && <span>적금 {man(r.b.saving)}</span>}
                    {r.b.repay > 0 && <span>상환 {man(r.b.repay)}</span>}
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-[#f0f0f0] p-4">
              <h2 className="mb-3 text-[15px] font-semibold">카테고리별 지출</h2>
              {summary.byCategory.length === 0 ? (
                <p className="py-3 text-center text-[14px] text-[#aaa]">아직 지출이 없어요</p>
              ) : (
                <ul className="space-y-2.5">
                  {summary.byCategory.map((c) => (
                    <li key={c.category} className="text-[14px]">
                      <div className="flex justify-between">
                        <span>{c.category}</span>
                        <span className="font-medium">{formatWon(c.amount)}</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#f3f4f6]">
                        <div className="h-full rounded-full bg-[#ffb547]" style={{ width: `${(c.amount / maxCat) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {tab === "expenses" && <div className="mb-5">{livingCard}</div>}
        {tab === "expenses" &&
          (listed.length === 0 ? (
            <Empty text="이번 달 지출 내역이 없어요. + 버튼으로 기록해보세요." />
          ) : (
            <div className="space-y-5">
              {[...byDate.entries()].map(([date, list]) => (
                <div key={date}>
                  <div className="mb-2 flex justify-between text-[13px] text-[#888]">
                    <span>
                      {Number(date.slice(5, 7))}월 {Number(date.slice(8))}일 ({weekdayLabel(date)})
                    </span>
                    <span>-{formatWon(list.reduce((s, e) => s + e.amount, 0))}</span>
                  </div>
                  <ul className="space-y-1.5">
                    {list.map((e) => (
                      <li key={e.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setError("");
                            setExpense({ ...e, amount: String(e.amount) });
                          }}
                          className="flex w-full items-center gap-3 rounded-2xl bg-[#f6f7f9] px-4 py-3 text-left"
                        >
                          <OwnerBadge ownerId={e.ownerId} members={members} meId={me.id} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[15px]">{e.memo || e.category}</div>
                            <div className="text-[12px] text-[#999]">{e.category}</div>
                          </div>
                          <span className="text-[15px] font-semibold">-{formatWon(e.amount)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ))}

        {tab === "fixed" && (
          <>
            <p className="mb-3 text-[13px] text-[#999]">매달 자동으로 나가는 돈이에요. 모든 달 가계부에 똑같이 반영돼요.</p>
            {fixed.length === 0 ? (
              <Empty text="월세, 통신비, 보험처럼 매달 나가는 돈을 등록해보세요. 적금은 '투자·적금' 탭에 따로 적어요." />
            ) : (
              <ul className="space-y-1.5">
                {fixed.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setError("");
                        setFixedDraft({
                          ...f,
                          amount: String(f.amount),
                          payDay: f.payDay ? String(f.payDay) : "",
                          startMonth: f.startMonth ?? month,
                        });
                      }}
                      className={`flex w-full items-center gap-3 rounded-2xl bg-[#f6f7f9] px-4 py-3 text-left ${fixedApplies(f, month) ? "" : "opacity-45"}`}
                    >
                      <OwnerBadge ownerId={f.ownerId} members={members} meId={me.id} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[15px]">{f.name}</div>
                        <div className="text-[12px] text-[#999]">
                          {f.category}
                          {f.payDay ? ` · 매달 ${f.payDay}일` : ""}
                          {f.startMonth ? ` · ${Number(f.startMonth.slice(2, 4))}.${Number(f.startMonth.slice(5))}월부터` : ""}
                          {f.active ? "" : " · 일시중지"}
                        </div>
                      </div>
                      <span className="text-[15px] font-semibold">{formatWon(f.amount)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {tab === "savings" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["적금·저축", "saving", savingsTotals.yearSaving, savingsTotals.allSaving, summary.total.saving],
                  ["투자", "invest", savingsTotals.yearInvest, savingsTotals.allInvest, summary.total.invest],
                ] as const
              ).map(([label, k, y, all, cur]) => (
                <div key={k} className="rounded-2xl p-4" style={{ background: k === "saving" ? "#e8f7ef" : "#f1ecfd" }}>
                  <div className="text-[13px] font-semibold" style={{ color: k === "saving" ? "#2f9e65" : "#7a5bd6" }}>
                    {label}
                  </div>
                  <div className="mt-1 text-[18px] font-bold">{formatWon(cur)}</div>
                  <div className="text-[11px] text-[#888]">이번 달</div>
                  <div className="mt-2 text-[12px] text-[#666]">올해 누적 {man(y)}</div>
                  <div className="text-[12px] text-[#666]">전체 누적 {man(all)}</div>
                </div>
              ))}
            </div>
            {savings.length === 0 ? (
              <div className="space-y-3">
                <Empty text="적금 납입, 주식·펀드 매수, 청약처럼 모으고 불린 돈을 기록해보세요." />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => api("POST", "/api/wedding/copy-incomes", { month, what: "savings" }))}
                  className="w-full rounded-2xl border border-[#b9e6cc] py-3 text-[15px] font-medium text-[#2f9e65]"
                >
                  지난달 투자·적금 그대로 가져오기
                </button>
                <ErrorText>{error}</ErrorText>
              </div>
            ) : (
              <ul className="space-y-1.5">
                {savings.map((sv) => (
                  <li key={`${sv.id}-${sv.spentOn}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setError("");
                        setSaving({
                          id: sv.id,
                          spentOn: sv.startOn,
                          ownerId: sv.ownerId,
                          kind: sv.kind,
                          name: sv.name,
                          amount: String(sv.amount),
                          memo: sv.memo,
                          repeat: sv.repeat,
                          repeatEnd: sv.repeatEnd,
                          occurrence: sv.spentOn,
                        });
                      }}
                      className="flex w-full items-center gap-3 rounded-2xl bg-[#f6f7f9] px-4 py-3 text-left"
                    >
                      <OwnerBadge ownerId={sv.ownerId} members={members} meId={me.id} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[15px]">{sv.name}</div>
                        <div className="text-[12px] text-[#999]">
                          <span style={{ color: sv.kind === "invest" ? "#7a5bd6" : "#2f9e65" }}>{SAVING_KIND_LABELS[sv.kind]}</span>
                          {" · "}
                          {Number(sv.spentOn.slice(5, 7))}/{Number(sv.spentOn.slice(8))}
                          {sv.repeat !== "none" && <span className="text-[#ff9f1c]"> · 🔁 {SAVING_REPEAT_LABELS[sv.repeat]}</span>}
                          {sv.memo ? ` · ${sv.memo}` : ""}
                        </div>
                      </div>
                      <span className="text-[15px] font-semibold">{formatWon(sv.amount)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === "incomes" && (
          <>
            {incomes.length === 0 ? (
              <div className="space-y-3">
                <Empty text="이번 달 월급·수입을 등록해보세요." />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => api("POST", "/api/wedding/copy-incomes", { month }))}
                  className="w-full rounded-2xl border border-[#ffd59a] py-3 text-[15px] font-medium text-[#c27b17]"
                >
                  지난달 수입 그대로 가져오기
                </button>
                <ErrorText>{error}</ErrorText>
              </div>
            ) : (
              <div className="space-y-4">
                {members.map((m) => {
                  const list = incomes.filter((i) => i.memberId === m.id);
                  if (list.length === 0) return null;
                  return (
                    <div key={m.id}>
                      <div className="mb-2 flex items-center justify-between text-[14px]">
                        <span className="flex items-center gap-2 font-semibold">
                          <span className="h-3 w-3 rounded-full" style={{ background: m.color }} />
                          {m.id === me.id ? `나 (${m.name})` : m.name}
                        </span>
                        <span className="font-semibold text-[#3a8ee6]">{formatWon(list.reduce((s, i) => s + i.amount, 0))}</span>
                      </div>
                      <ul className="space-y-1.5">
                        {list.map((i) => (
                          <li key={i.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setError("");
                                setIncome({ ...i, amount: String(i.amount) });
                              }}
                              className="flex w-full items-center justify-between rounded-2xl bg-[#f6f7f9] px-4 py-3 text-left text-[15px]"
                            >
                              <span>{i.label}</span>
                              <span className="font-semibold">+{formatWon(i.amount)}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {tab !== "debts" && <Fab label="추가" onClick={openAdd} />}

      <Sheet open={!!expense} title={expense?.id ? "지출 수정하기" : "지출 기록하기"} onClose={() => setExpense(null)}>
        {expense && (
          <>
            <Label>금액</Label>
            <MoneyInput value={expense.amount} onChange={(v) => setExpense({ ...expense, amount: v })} />
            <Label>누가 썼나요?</Label>
            <OwnerChips value={expense.ownerId} onChange={(v) => setExpense({ ...expense, ownerId: v })} members={members} meId={me.id} />
            {expense.ownerId === null && <p className="mt-2 text-[13px] text-[#e0587a]">💑 데이트 통장에서 나간 돈으로 계산돼요</p>}
            <Label>카테고리</Label>
            <SelectChips options={EXPENSE_CATEGORIES} value={expense.category} onChange={(v) => setExpense({ ...expense, category: v })} />
            <Label>날짜</Label>
            <input type="date" className={inputCls} value={expense.spentOn} onChange={(e) => e.target.value && setExpense({ ...expense, spentOn: e.target.value })} />
            <Label>내용</Label>
            <input className={inputCls} placeholder="예: 스튜디오 계약금" value={expense.memo} maxLength={300} onChange={(e) => setExpense({ ...expense, memo: e.target.value })} />
            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !Number(expense.amount)} onClick={saveExpense}>
                {expense.id ? "수정할게요" : "기록할게요"}
              </PrimaryButton>
              {expense.id && (
                <DeleteButton busy={busy} onClick={async () => (await run(() => api("DELETE", `/api/wedding/expenses?id=${expense.id}`))) && setExpense(null)} />
              )}
            </div>
          </>
        )}
      </Sheet>

      <Sheet open={!!fixedDraft} title={fixedDraft?.id ? "고정비 수정하기" : "고정비 등록하기"} onClose={() => setFixedDraft(null)}>
        {fixedDraft && (
          <>
            <Label>항목</Label>
            <input className={inputCls} placeholder="예: 휴대폰 요금" value={fixedDraft.name} maxLength={60} onChange={(e) => setFixedDraft({ ...fixedDraft, name: e.target.value })} />
            <Label>{fixedDraft.category === DATE_ACCOUNT_CATEGORY ? "매달 넣는 금액" : "매달 금액"}</Label>
            <MoneyInput value={fixedDraft.amount} onChange={(v) => setFixedDraft({ ...fixedDraft, amount: v })} />
            <Label>{fixedDraft.category === DATE_ACCOUNT_CATEGORY ? "누가 넣나요?" : "누구의 고정비인가요?"}</Label>
            <OwnerChips
              value={fixedDraft.ownerId}
              onChange={(v) => setFixedDraft({ ...fixedDraft, ownerId: v })}
              members={members}
              meId={me.id}
              allowUs={fixedDraft.category !== DATE_ACCOUNT_CATEGORY}
            />
            <Label>카테고리</Label>
            <SelectChips
              options={FIXED_CATEGORIES}
              value={fixedDraft.category}
              onChange={(v) =>
                setFixedDraft({
                  ...fixedDraft,
                  category: v,
                  ownerId: v === DATE_ACCOUNT_CATEGORY && fixedDraft.ownerId === null ? me.id : fixedDraft.ownerId,
                })
              }
            />
            {fixedDraft.category === DATE_ACCOUNT_CATEGORY && (
              <p className="mt-2 text-[13px] leading-relaxed text-[#e0587a]">
                💑 내 돈에서 빠져 데이트 통장(우리)으로 들어가요. 둘을 합친 가계부에선 이동이라 중복으로 세지 않아요.
              </p>
            )}
            <Label>결제일 (선택)</Label>
            <input
              inputMode="numeric"
              className={inputCls}
              placeholder="예: 25"
              value={fixedDraft.payDay}
              onChange={(e) => setFixedDraft({ ...fixedDraft, payDay: e.target.value.replace(/[^\d]/g, "").slice(0, 2) })}
            />
            <Label>언제부터 나갔나요?</Label>
            <input
              type="month"
              className={inputCls}
              value={fixedDraft.startMonth}
              onChange={(e) => e.target.value && setFixedDraft({ ...fixedDraft, startMonth: e.target.value })}
            />
            <div className="mt-3">
              <Row icon="✅" label="사용 중 (매달 반영)">
                <Toggle label="사용 중" checked={fixedDraft.active} onChange={(v) => setFixedDraft({ ...fixedDraft, active: v })} />
              </Row>
            </div>
            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !fixedDraft.name.trim() || !fixedDraft.amount} onClick={saveFixed}>
                {fixedDraft.id ? "수정할게요" : "등록할게요"}
              </PrimaryButton>
              {fixedDraft.id && (
                <DeleteButton busy={busy} onClick={async () => (await run(() => api("DELETE", `/api/wedding/fixed?id=${fixedDraft.id}`))) && setFixedDraft(null)} />
              )}
            </div>
          </>
        )}
      </Sheet>

      <Sheet open={!!saving} title={saving?.id ? "투자·적금 수정하기" : "투자·적금 기록하기"} onClose={() => setSaving(null)}>
        {saving && (
          <>
            <Label>종류</Label>
            <div className="flex gap-2">
              {(Object.keys(SAVING_KIND_LABELS) as SavingKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSaving({ ...saving, kind: k })}
                  className="flex-1 rounded-2xl py-3 text-[16px] font-medium transition"
                  style={
                    saving.kind === k
                      ? { background: k === "invest" ? "#a98bf0" : "#4cc38a", color: "white" }
                      : { background: "#f1f2f4", color: "#666" }
                  }
                >
                  {k === "invest" ? "📈 " : "🏦 "}
                  {SAVING_KIND_LABELS[k]}
                </button>
              ))}
            </div>
            <Label>{saving.kind === "invest" ? "종목·상품" : "적금·통장 이름"}</Label>
            <input
              className={inputCls}
              placeholder={saving.kind === "invest" ? "예: S&P500 ETF, 삼성전자" : "예: 결혼자금 적금, 청약"}
              value={saving.name}
              maxLength={60}
              onChange={(e) => setSaving({ ...saving, name: e.target.value })}
            />
            <Label>금액</Label>
            <MoneyInput value={saving.amount} onChange={(v) => setSaving({ ...saving, amount: v })} />
            <Label>누구 돈인가요?</Label>
            <OwnerChips value={saving.ownerId} onChange={(v) => setSaving({ ...saving, ownerId: v })} members={members} meId={me.id} />
            {saving.ownerId === null && <p className="mt-2 text-[13px] text-[#e0587a]">💑 데이트 통장에서 넣는 결혼자금으로 계산돼요</p>}
            <Label>반복 (선택)</Label>
            <div className="grid grid-cols-4 gap-2">
              {(Object.keys(SAVING_REPEAT_LABELS) as SavingRepeat[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setSaving({ ...saving, repeat: r, repeatEnd: r === "none" ? null : saving.repeatEnd })}
                  className={`rounded-2xl py-3 text-[15px] font-medium transition ${
                    saving.repeat === r ? "bg-[#ffb547] text-white" : "bg-[#f1f2f4] text-[#666]"
                  }`}
                >
                  {r === "none" ? "안 함" : SAVING_REPEAT_LABELS[r]}
                </button>
              ))}
            </div>
            {saving.repeat !== "none" && (
              <p className="mt-2 text-[13px] text-[#999]">
                {saving.repeat === "weekly" ? "매주 같은 요일" : saving.repeat === "monthly" ? "매달 같은 날(없는 날은 말일)" : "매년 같은 날"}에 자동으로
                기록돼요. 고치면 모든 회차가 함께 바뀌어요.
              </p>
            )}
            <Label>{saving.repeat === "none" ? "날짜" : "시작 날짜"}</Label>
            <input type="date" className={inputCls} value={saving.spentOn} onChange={(e) => e.target.value && setSaving({ ...saving, spentOn: e.target.value })} />
            {saving.repeat !== "none" && (
              <>
                <Label>끝나는 날 (선택 · 비워두면 계속)</Label>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    className={inputCls}
                    min={saving.spentOn}
                    value={saving.repeatEnd ?? ""}
                    onChange={(e) => setSaving({ ...saving, repeatEnd: e.target.value || null })}
                  />
                  {saving.repeatEnd && (
                    <button type="button" onClick={() => setSaving({ ...saving, repeatEnd: null })} className="shrink-0 px-2 text-[14px] text-[#999]">
                      지우기
                    </button>
                  )}
                </div>
              </>
            )}
            <Label>메모</Label>
            <input className={inputCls} placeholder="예: 3회차 납입, 매수 단가" value={saving.memo} maxLength={300} onChange={(e) => setSaving({ ...saving, memo: e.target.value })} />
            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !saving.name.trim() || !Number(saving.amount)} onClick={saveSaving}>
                {saving.id ? "수정할게요" : "기록할게요"}
              </PrimaryButton>
              {saving.id && saving.repeat !== "none" && saving.occurrence && saving.occurrence > saving.spentOn && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const d = saving.occurrence!;
                    if (confirm(`${Number(d.slice(5, 7))}/${Number(d.slice(8))} 회차부터 그만 넣을까요? 지난 회차 기록은 그대로 남아요.`)) stopSavingFrom(d);
                  }}
                  className="mt-3 w-full rounded-2xl bg-[#f3f4f6] py-3 text-[15px] text-[#555]"
                >
                  이 회차부터 그만 넣기
                </button>
              )}
              {saving.id && (
                <DeleteButton busy={busy} onClick={async () => (await run(() => api("DELETE", `/api/wedding/savings?id=${saving.id}`))) && setSaving(null)} />
              )}
            </div>
          </>
        )}
      </Sheet>

      <YearSheet open={yearOpen} onClose={() => setYearOpen(false)} month={month} today={today} />

      <Sheet open={!!income} title={income?.id ? "수입 수정하기" : `${Number(month.slice(5))}월 수입 등록하기`} onClose={() => setIncome(null)}>
        {income && (
          <>
            <Label>누구의 수입인가요?</Label>
            <OwnerChips
              value={income.memberId}
              onChange={(v) => v !== null && setIncome({ ...income, memberId: v })}
              members={members}
              meId={me.id}
              allowUs={false}
            />
            <Label>종류</Label>
            <SelectChips options={["월급", "상여금", "부수입", "용돈", "기타"]} value={income.label} onChange={(v) => setIncome({ ...income, label: v })} />
            <Label>금액 (실수령액)</Label>
            <MoneyInput value={income.amount} onChange={(v) => setIncome({ ...income, amount: v })} />
            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !income.amount} onClick={saveIncome}>
                {income.id ? "수정할게요" : "등록할게요"}
              </PrimaryButton>
              {income.id && (
                <DeleteButton busy={busy} onClick={async () => (await run(() => api("DELETE", `/api/wedding/incomes?id=${income.id}`))) && setIncome(null)} />
              )}
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}

function OwnerBadge({ ownerId, members, meId }: { ownerId: number | null; members: WeddingMember[]; meId: number }) {
  return (
    <span
      className="grid h-9 min-w-9 shrink-0 place-items-center rounded-full px-1.5 text-[12px] font-semibold text-white"
      style={{ background: ownerColor(ownerId, members) }}
    >
      {ownerLabel(ownerId, members, meId).slice(0, 3)}
    </span>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-2xl bg-[#f6f7f9] px-4 py-8 text-center text-[14px] leading-relaxed text-[#999]">{text}</p>;
}
