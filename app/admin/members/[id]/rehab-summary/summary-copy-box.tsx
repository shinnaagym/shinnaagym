"use client";

import { useRef, useState } from "react";

type CopyStatus = "idle" | "copied" | "manual";

export function SummaryCopyBox({ summary, guideUrl }: { summary: string; guideUrl: string }) {
  const [status, setStatus] = useState<CopyStatus>("idle");
  const areaRef = useRef<HTMLTextAreaElement>(null);

  async function handleClick() {
    setStatus("idle");
    try {
      await navigator.clipboard.writeText(summary);
      setStatus("copied");
      setTimeout(() => setStatus("idle"), 2000);
    } catch {
      // 클립보드 접근이 막힌 환경 — 전체 선택해 두고 직접 복사하도록 안내한다.
      areaRef.current?.focus();
      areaRef.current?.select();
      setStatus("manual");
    }
  }

  return (
    <div className="rounded-2xl bg-white border border-ink/10 p-4">
      <div className="flex flex-wrap gap-2 mb-3">
        <button
          type="button"
          onClick={handleClick}
          className="rounded-full bg-coral text-white px-4 py-2 text-sm font-medium hover:opacity-90 transition"
        >
          {status === "copied" ? "복사했어요" : "요약 복사"}
        </button>
        <a
          href={guideUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-full border border-line text-ink/70 px-4 py-2 text-sm font-medium hover:bg-bone transition"
        >
          재활 가이드 AI 추천 열기 ↗
        </a>
      </div>
      {status === "manual" && (
        <p className="text-xs text-ink/70 mb-2">
          이 브라우저에서는 자동 복사가 막혀 있어요. 아래 글이 전체 선택됐으니 길게 눌러 복사해 주세요.
        </p>
      )}
      <textarea
        ref={areaRef}
        readOnly
        value={summary}
        aria-label="AI 추천용 회원 요약"
        className="w-full h-[60vh] min-h-[320px] rounded-xl border border-ink/10 bg-[#f7f8fa] p-3 text-[13px] leading-relaxed font-mono text-ink"
      />
      <p className="text-xs text-ink/60 mt-2">{summary.length.toLocaleString()}자</p>
    </div>
  );
}
