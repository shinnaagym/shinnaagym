"use client";

import { useState } from "react";
import { ddayLabel, formatDotDate, formatWon } from "@/lib/wedding/dates";
import { BUDGET_CATEGORIES, type WeddingBudgetItem } from "@/lib/wedding/types";
import {
  DeleteButton,
  ErrorText,
  Fab,
  Label,
  MoneyInput,
  PageHeader,
  PrimaryButton,
  Row,
  SelectChips,
  Sheet,
  Toggle,
  api,
  inputCls,
  useMutate,
} from "../ui";

type Draft = {
  id?: number;
  category: string;
  item: string;
  budget: string;
  actual: string;
  paid: boolean;
  dueDate: string;
  memo: string;
};

export function BudgetView({ items, today, weddingDate }: { items: WeddingBudgetItem[]; today: string; weddingDate: string | null }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const { busy, error, setError, run } = useMutate();

  const totalBudget = items.reduce((s, i) => s + i.budget, 0);
  const totalActual = items.reduce((s, i) => s + i.actual, 0);
  const paid = items.filter((i) => i.paid).reduce((s, i) => s + i.actual, 0);
  const pct = totalBudget > 0 ? Math.min(100, Math.round((totalActual / totalBudget) * 100)) : 0;

  const groups = BUDGET_CATEGORIES.map((c) => ({ category: c, list: items.filter((i) => i.category === c) })).filter(
    (g) => g.list.length > 0,
  );

  async function save() {
    if (!draft) return;
    const body = { ...draft, budget: Number(draft.budget || 0), actual: Number(draft.actual || 0), dueDate: draft.dueDate || null };
    if (await run(() => api(draft.id ? "PUT" : "POST", "/api/wedding/budget", body))) setDraft(null);
  }

  return (
    <>
      <PageHeader
        title="결혼 예산"
        sub={weddingDate ? `결혼식까지 ${ddayLabel(weddingDate, today)} · ${formatDotDate(weddingDate)}` : "예식장부터 신혼여행까지 한눈에"}
      />
      <div className="px-5 pb-32 pt-2">
        <div className="rounded-3xl bg-[#fff1dc] p-5">
          <div className="flex items-end justify-between">
            <div>
              <div className="text-[13px] text-[#a0661a]">예상 비용 합계</div>
              <div className="text-[26px] font-bold text-[#ff9f1c]">{formatWon(totalActual)}</div>
            </div>
            <div className="text-right text-[13px] text-[#a0661a]">
              예산 {formatWon(totalBudget)}
              <div className={totalActual > totalBudget ? "font-semibold text-[#e2553f]" : ""}>
                {totalActual > totalBudget ? `${formatWon(totalActual - totalBudget)} 초과` : `${formatWon(totalBudget - totalActual)} 여유`}
              </div>
            </div>
          </div>
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white">
            <div
              className={`h-full rounded-full ${totalActual > totalBudget ? "bg-[#e2553f]" : "bg-[#ffb547]"}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="mt-2 flex justify-between text-[13px] text-[#a0661a]">
            <span>결제 완료 {formatWon(paid)}</span>
            <span>남은 결제 {formatWon(totalActual - paid)}</span>
          </div>
        </div>

        {groups.length === 0 ? (
          <div className="mt-4 rounded-2xl bg-[#f6f7f9] px-4 py-8 text-center text-[14px] leading-relaxed text-[#999]">
            예식장, 스드메, 신혼여행처럼
            <br />
            준비할 항목과 예산을 적어보세요.
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.category} className="mt-5">
              <div className="mb-2 flex justify-between text-[14px]">
                <span className="font-semibold">{g.category}</span>
                <span className="text-[#888]">
                  {formatWon(g.list.reduce((s, i) => s + i.actual, 0))} / {formatWon(g.list.reduce((s, i) => s + i.budget, 0))}
                </span>
              </div>
              <ul className="space-y-1.5">
                {g.list.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setError("");
                        setDraft({ ...i, budget: String(i.budget), actual: String(i.actual), dueDate: i.dueDate ?? "" });
                      }}
                      className="flex w-full items-center gap-3 rounded-2xl bg-[#f6f7f9] px-4 py-3 text-left"
                    >
                      <span
                        className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[13px] ${
                          i.paid ? "bg-[#4cd070] text-white" : "border-2 border-[#d7d9dd]"
                        }`}
                      >
                        {i.paid ? "✓" : ""}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className={`truncate text-[15px] ${i.paid ? "text-[#999] line-through" : ""}`}>{i.item}</div>
                        <div className="text-[12px] text-[#999]">
                          예산 {formatWon(i.budget)}
                          {i.dueDate && ` · ${formatDotDate(i.dueDate)}까지`}
                          {i.dueDate && !i.paid && i.dueDate >= today && ` (${ddayLabel(i.dueDate, today)})`}
                        </div>
                      </div>
                      <span className={`text-[15px] font-semibold ${i.actual > i.budget && i.budget > 0 ? "text-[#e2553f]" : ""}`}>
                        {formatWon(i.actual)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      <Fab
        label="예산 항목 추가"
        onClick={() => {
          setError("");
          setDraft({ category: BUDGET_CATEGORIES[0], item: "", budget: "", actual: "", paid: false, dueDate: "", memo: "" });
        }}
      />

      <Sheet open={!!draft} title={draft?.id ? "예산 항목 수정하기" : "예산 항목 추가하기"} onClose={() => setDraft(null)}>
        {draft && (
          <>
            <Label>카테고리</Label>
            <SelectChips options={BUDGET_CATEGORIES} value={draft.category} onChange={(v) => setDraft({ ...draft, category: v })} />
            <Label>항목</Label>
            <input className={inputCls} placeholder="예: 웨딩홀 대관료" value={draft.item} maxLength={80} onChange={(e) => setDraft({ ...draft, item: e.target.value })} />
            <Label>예산</Label>
            <MoneyInput value={draft.budget} onChange={(v) => setDraft({ ...draft, budget: v })} />
            <Label>실제(견적) 금액</Label>
            <MoneyInput value={draft.actual} onChange={(v) => setDraft({ ...draft, actual: v })} />
            <Label>결제 기한 (선택)</Label>
            <input type="date" className={inputCls} value={draft.dueDate} onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} />
            <div className="mt-3">
              <Row icon="💳" label="결제 완료">
                <Toggle label="결제 완료" checked={draft.paid} onChange={(v) => setDraft({ ...draft, paid: v })} />
              </Row>
            </div>
            <Label>메모</Label>
            <textarea
              className={`${inputCls} min-h-20 resize-none`}
              placeholder="업체 연락처, 계약 조건 등"
              value={draft.memo}
              maxLength={500}
              onChange={(e) => setDraft({ ...draft, memo: e.target.value })}
            />
            <ErrorText>{error}</ErrorText>
            <div className="mt-auto pt-8">
              <PrimaryButton disabled={busy || !draft.item.trim()} onClick={save}>
                {draft.id ? "수정할게요" : "추가할게요"}
              </PrimaryButton>
              {draft.id && (
                <DeleteButton busy={busy} onClick={async () => (await run(() => api("DELETE", `/api/wedding/budget?id=${draft.id}`))) && setDraft(null)} />
              )}
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}
