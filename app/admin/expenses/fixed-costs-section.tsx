"use client";

import { useEffect, useState } from "react";
import type { FixedCostRow } from "@/lib/db";

function formatWon(n: number): string {
  return `₩${n.toLocaleString("ko-KR")}`;
}

/** 자유 입력 고정비 목록 관리 — 이름+금액을 몇 개든 등록해두면 가계부를 열
    때마다 그 달 지출에 자동으로 추가된다(지우면 그 달엔 다시 안 생김). */
export function FixedCostsSection({ onChanged }: { onChanged: () => void }) {
  const [fixedCosts, setFixedCosts] = useState<FixedCostRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [savingId, setSavingId] = useState<number | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/fixed-costs");
      const data = await res.json();
      if (res.ok) setFixedCosts(data.fixedCosts);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, []);

  async function handleAdd() {
    const trimmedName = name.trim();
    const amountNum = Number(amount);
    if (!trimmedName) {
      setError("이름을 입력해주세요.");
      return;
    }
    if (!amount || !Number.isFinite(amountNum) || amountNum < 0) {
      setError("금액을 입력해주세요.");
      return;
    }
    setAdding(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/fixed-costs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmedName, amount: amountNum }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "추가에 실패했어요.");
        return;
      }
      setName("");
      setAmount("");
      await load();
      onChanged();
    } finally {
      setAdding(false);
    }
  }

  async function toggleActive(fc: FixedCostRow) {
    setSavingId(fc.id);
    try {
      await fetch(`/api/admin/fixed-costs/${fc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !fc.active }),
      });
      await load();
      onChanged();
    } finally {
      setSavingId(null);
    }
  }

  function startEdit(fc: FixedCostRow) {
    setError(null);
    setEditingId(fc.id);
    setEditName(fc.name);
    setEditAmount(String(fc.amount));
  }

  async function saveEdit(id: number) {
    const trimmedName = editName.trim();
    const amountNum = Number(editAmount);
    if (!trimmedName) {
      setError("이름을 입력해주세요.");
      return;
    }
    if (!editAmount || !Number.isFinite(amountNum) || amountNum < 0) {
      setError("금액을 입력해주세요.");
      return;
    }
    setSavingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/fixed-costs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmedName, amount: amountNum }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "수정에 실패했어요.");
        return;
      }
      setEditingId(null);
      await load();
      onChanged();
    } finally {
      setSavingId(null);
    }
  }

  async function handleDelete(id: number) {
    if (!window.confirm("이 고정비를 삭제할까요? (이미 생성된 지출 내역은 남아요)")) return;
    setSavingId(id);
    try {
      await fetch(`/api/admin/fixed-costs/${id}`, { method: "DELETE" });
      await load();
      onChanged();
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="rounded-2xl bg-white border border-line/60 shadow-sm px-5 py-4 mb-6">
      <h2 className="font-display text-base mb-1">고정비</h2>
      <p className="text-xs text-ink/50 mb-3">
        여기 등록해두면 매달 지출 목록에 자동으로 추가돼요. 끄면(비활성) 추가가 멈추고, 지출
        목록에서 그 달 항목을 지우면 그 달만 건너뛰어요.
      </p>

      {loading ? (
        <p className="text-sm text-ink/40 py-2">불러오는 중...</p>
      ) : fixedCosts.length === 0 ? (
        <p className="text-sm text-ink/40 py-2">등록된 고정비가 없어요.</p>
      ) : (
        <div className="space-y-1.5 mb-3">
          {fixedCosts.map((fc) => (
            <div
              key={fc.id}
              className={[
                "flex items-center justify-between gap-2 rounded-lg border border-line/50 px-3 py-2 text-sm",
                fc.active ? "" : "opacity-50",
              ].join(" ")}
            >
              {editingId === fc.id ? (
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="min-w-0 flex-1 rounded-md border border-line px-2 py-1 text-xs outline-none focus:border-coral"
                />
              ) : (
                <span className="min-w-0 truncate">{fc.name}</span>
              )}
              <div className="flex items-center gap-1.5 shrink-0">
                {editingId === fc.id ? (
                  <>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={editAmount}
                      onChange={(e) => setEditAmount(e.target.value)}
                      className="w-24 rounded-md border border-line px-2 py-1 text-xs text-right outline-none focus:border-coral"
                    />
                    <button
                      type="button"
                      onClick={() => saveEdit(fc.id)}
                      disabled={savingId === fc.id}
                      className="text-xs text-coral hover:opacity-70 disabled:opacity-50"
                    >
                      저장
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="text-xs text-ink/40 hover:text-ink"
                    >
                      취소
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => startEdit(fc)}
                    className="text-xs font-medium hover:text-coral"
                  >
                    {formatWon(fc.amount)}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => toggleActive(fc)}
                  disabled={savingId === fc.id}
                  className="text-xs text-ink/40 hover:text-ink disabled:opacity-50"
                >
                  {fc.active ? "끄기" : "켜기"}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(fc.id)}
                  disabled={savingId === fc.id}
                  className="text-xs text-coral hover:opacity-70 disabled:opacity-50"
                >
                  삭제
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="이름 (예: 월세)"
          className="flex-1 min-w-0 rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
        />
        <input
          type="number"
          inputMode="numeric"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="금액"
          className="w-32 rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-coral"
        />
        <button
          type="button"
          onClick={handleAdd}
          disabled={adding}
          className="shrink-0 rounded-full bg-coral text-white px-4 py-2 text-sm font-medium hover:opacity-90 transition disabled:opacity-50"
        >
          추가
        </button>
      </div>
      {error && <p className="text-xs text-coral mt-2">{error}</p>}
    </div>
  );
}
