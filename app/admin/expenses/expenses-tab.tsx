"use client";

import { useState } from "react";
import type { ExpenseRow } from "@/lib/db";

function formatWon(n: number): string {
  return `₩${n.toLocaleString("ko-KR")}`;
}

const AMOUNT_QUICK_ADD = [
  { label: "+1천", value: 1000 },
  { label: "+1만", value: 10000 },
  { label: "+10만", value: 100000 },
  { label: "+100만", value: 1000000 },
];

/** 지출 탭 — 지출 추가 폼 + 이번 달 지출 목록. */
export function ExpensesTab({
  monthKey,
  expenses,
  loading,
  onChanged,
}: {
  monthKey: string;
  expenses: ExpenseRow[];
  loading: boolean;
  onChanged: () => void;
}) {
  const [item, setItem] = useState("");
  const [amount, setAmount] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editItem, setEditItem] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editQuantity, setEditQuantity] = useState("1");
  const [editNote, setEditNote] = useState("");
  const [savingId, setSavingId] = useState<number | null>(null);

  const total = expenses.reduce((sum, e) => sum + e.amount * e.quantity, 0);

  function startEdit(e: ExpenseRow) {
    setError(null);
    setEditingId(e.id);
    setEditItem(e.item);
    setEditAmount(String(e.amount));
    setEditQuantity(String(e.quantity));
    setEditNote(e.note);
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function saveEdit(id: number) {
    const trimmedItem = editItem.trim();
    const amountNum = Number(editAmount);
    const quantityNum = Number(editQuantity) || 1;
    if (!trimmedItem) {
      setError("지출 내역을 입력해주세요.");
      return;
    }
    if (!editAmount || !Number.isFinite(amountNum) || amountNum < 0) {
      setError("금액을 입력해주세요.");
      return;
    }
    setSavingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/expenses/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item: trimmedItem,
          amount: amountNum,
          quantity: quantityNum,
          note: editNote.trim(),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "수정에 실패했어요.");
        return;
      }
      setEditingId(null);
      onChanged();
    } finally {
      setSavingId(null);
    }
  }

  async function handleAdd() {
    const trimmedItem = item.trim();
    const amountNum = Number(amount);
    const quantityNum = Number(quantity) || 1;
    if (!trimmedItem) {
      setError("지출 내역을 입력해주세요.");
      return;
    }
    if (!amount || Number.isNaN(amountNum)) {
      setError("금액을 입력해주세요.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          yearMonth: monthKey,
          item: trimmedItem,
          amount: amountNum,
          quantity: quantityNum,
          note: note.trim(),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "추가에 실패했어요.");
        return;
      }
      setItem("");
      setAmount("");
      setQuantity("1");
      setNote("");
      onChanged();
    } catch {
      setError("네트워크 오류가 발생했어요.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: number) {
    if (!window.confirm("이 지출 항목을 삭제할까요?")) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/admin/expenses/${id}`, { method: "DELETE" });
      if (!res.ok) {
        window.alert("삭제에 실패했어요.");
        return;
      }
      onChanged();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div>
      <div className="rounded-2xl border border-coral/30 bg-coral/5 px-5 py-4 mb-6">
        <h2 className="font-display text-base mb-3">+ 지출 추가</h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[2fr_1.2fr_72px_1fr]">
          <input
            value={item}
            onChange={(e) => setItem(e.target.value)}
            placeholder="지출 내역"
            className="w-full min-w-0 rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-coral"
          />
          <div className="min-w-0">
            <input
              type="number"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="금액"
              className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-coral"
            />
            <div className="flex gap-1 mt-1">
              {AMOUNT_QUICK_ADD.map((q) => (
                <button
                  key={q.value}
                  type="button"
                  onClick={() => setAmount(String((Number(amount) || 0) + q.value))}
                  className="flex-1 whitespace-nowrap rounded-md border border-line bg-white px-1 py-1 text-[11px] text-ink/60 hover:bg-bone transition"
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>
          {/* 모바일에서는 수량(좁게)·내용(남는 폭)을 한 줄에 나란히 배치하고,
              sm 이상에서는 sm:contents로 감싸는 div를 없애 원래 4열 그리드의
              독립 칸으로 되돌린다. */}
          <div className="flex gap-2 sm:contents">
            <input
              type="number"
              inputMode="numeric"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="수량"
              className="w-20 shrink-0 sm:w-full rounded-lg border border-line bg-white px-2 py-2 text-sm outline-none focus:border-coral"
            />
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="내용 (선택)"
              className="flex-1 min-w-0 sm:w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-coral"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={handleAdd}
          disabled={submitting}
          className="mt-3 w-full sm:w-auto rounded-lg bg-coral text-white px-4 py-2 text-sm font-medium hover:opacity-90 transition disabled:opacity-50"
        >
          {submitting ? "추가 중..." : "추가"}
        </button>
        {error && <p className="text-xs text-coral mt-2">{error}</p>}
      </div>

      <h2 className="font-display text-base mb-3">이번 달 지출 목록</h2>
      {editingId != null && error && <p className="text-xs text-coral mb-2">{error}</p>}
      {loading ? (
        <div className="rounded-2xl bg-white border border-line/60 px-5 py-8 text-center text-ink/40 text-sm">
          불러오는 중...
        </div>
      ) : expenses.length === 0 ? (
        <div className="rounded-2xl bg-white border border-line/60 px-5 py-8 text-center text-ink/40 text-sm">
          이번 달 지출 내역이 없어요.
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-line/60 shadow-sm overflow-x-auto">
          <table className="w-full text-sm min-w-[560px]">
            <thead>
              <tr className="text-left text-ink/50 text-xs border-b border-line/60">
                <th className="px-4 py-2.5 font-medium whitespace-nowrap">지출 내역</th>
                <th className="px-4 py-2.5 font-medium text-right whitespace-nowrap">금액</th>
                <th className="px-4 py-2.5 font-medium text-right whitespace-nowrap">수량</th>
                <th className="px-4 py-2.5 font-medium text-right whitespace-nowrap">소계</th>
                <th className="px-4 py-2.5 font-medium whitespace-nowrap">내용</th>
                <th className="px-4 py-2.5 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((e) => {
                const isEditing = editingId === e.id;
                if (isEditing) {
                  return (
                    <tr key={e.id} className="border-b border-line/40 last:border-0 bg-bone/20">
                      <td className="px-4 py-2.5">
                        <input
                          value={editItem}
                          onChange={(ev) => setEditItem(ev.target.value)}
                          className="w-full min-w-[120px] rounded-md border border-line px-2 py-1 text-sm outline-none focus:border-coral"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <input
                          type="number"
                          inputMode="numeric"
                          value={editAmount}
                          onChange={(ev) => setEditAmount(ev.target.value)}
                          className="w-24 rounded-md border border-line px-2 py-1 text-sm text-right outline-none focus:border-coral"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <input
                          type="number"
                          inputMode="numeric"
                          value={editQuantity}
                          onChange={(ev) => setEditQuantity(ev.target.value)}
                          className="w-14 rounded-md border border-line px-2 py-1 text-sm text-right outline-none focus:border-coral"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap font-medium">
                        {formatWon((Number(editAmount) || 0) * (Number(editQuantity) || 1))}
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          value={editNote}
                          onChange={(ev) => setEditNote(ev.target.value)}
                          className="w-full min-w-[100px] rounded-md border border-line px-2 py-1 text-sm outline-none focus:border-coral"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => saveEdit(e.id)}
                          disabled={savingId === e.id}
                          className="text-xs text-coral hover:opacity-70 disabled:opacity-50 mr-2"
                        >
                          {savingId === e.id ? "저장 중..." : "저장"}
                        </button>
                        <button type="button" onClick={cancelEdit} className="text-xs text-ink/40 hover:text-ink">
                          취소
                        </button>
                      </td>
                    </tr>
                  );
                }
                return (
                  <tr key={e.id} className="border-b border-line/40 last:border-0">
                    <td className="px-4 py-2.5">
                      {e.item}
                      {e.fixed_cost_id != null && (
                        <span className="ml-1.5 rounded-full bg-line/40 text-ink/50 px-1.5 py-0.5 text-[10px]">
                          고정비
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">{formatWon(e.amount)}</td>
                    <td className="px-4 py-2.5 text-right">{e.quantity}</td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap font-medium">
                      {formatWon(e.amount * e.quantity)}
                    </td>
                    <td className="px-4 py-2.5 text-ink/60">{e.note}</td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => startEdit(e)}
                        className="text-xs text-ink/40 hover:text-coral mr-2"
                      >
                        수정
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(e.id)}
                        disabled={deletingId === e.id}
                        className="text-xs text-coral hover:opacity-70 disabled:opacity-50"
                      >
                        {deletingId === e.id ? "삭제 중..." : "삭제"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3} className="px-4 py-3 font-medium">
                  합계
                </td>
                <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">{formatWon(total)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
