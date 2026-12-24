"use client";

import { useRef, useState } from "react";

type ViewKey = "summary" | "blog" | "reels";
type CopyStatus = "idle" | "copied" | "manual";

const BUTTON_LABEL: Record<ViewKey, string> = {
  summary: "요약 복사",
  blog: "블로그용 복사",
  reels: "릴스용 복사",
};

const TEXTAREA_LABEL: Record<ViewKey, string> = {
  summary: "AI 추천용 회원 요약",
  blog: "블로그 초안 작성 요청",
  reels: "릴스 제작 요청",
};

/** 요약 복사(AI 운동 추천용)·블로그용 복사·릴스용 복사 세 버튼을 한 상자에 둔다.
    셋 다 같은 미리보기 textarea를 공유해서, 어느 버튼을 눌렀는지에 따라
    그 내용을 보여준다 — 붙여넣기 전 확인도 되고, 클립보드 접근이 막힌
    브라우저에서는 그 textarea를 그대로 길게 눌러 복사하는 대안도 된다. */
export function SummaryCopyBox({
  summary,
  blogText,
  reelsText,
  guideUrl,
}: {
  summary: string;
  blogText: string;
  reelsText: string;
  guideUrl: string;
}) {
  const [view, setView] = useState<ViewKey>("summary");
  const [status, setStatus] = useState<CopyStatus>("idle");
  const areaRef = useRef<HTMLTextAreaElement>(null);

  const textFor: Record<ViewKey, string> = { summary, blog: blogText, reels: reelsText };

  async function handleClick(key: ViewKey) {
    setView(key);
    setStatus("idle");
    try {
      await navigator.clipboard.writeText(textFor[key]);
      setStatus("copied");
      setTimeout(() => setStatus("idle"), 2000);
    } catch {
      // 클립보드 접근이 막힌 환경 — 전체 선택해 두고 직접 복사하도록 안내한다.
      areaRef.current?.focus();
      areaRef.current?.select();
      setStatus("manual");
    }
  }

  const activeText = textFor[view];

  return (
    <div className="rounded-2xl bg-white border border-ink/10 p-4">
      <div className="flex flex-wrap gap-2 mb-3">
        <button
          type="button"
          onClick={() => handleClick("summary")}
          className="rounded-full bg-coral text-white px-4 py-2 text-sm font-medium hover:opacity-90 transition"
        >
          {view === "summary" && status === "copied" ? "복사했어요" : BUTTON_LABEL.summary}
        </button>
        <button
          type="button"
          onClick={() => handleClick("blog")}
          className="rounded-full border border-coral text-coral px-4 py-2 text-sm font-medium hover:bg-coral/5 transition"
        >
          {view === "blog" && status === "copied" ? "복사했어요" : BUTTON_LABEL.blog}
        </button>
        <button
          type="button"
          onClick={() => handleClick("reels")}
          className="rounded-full border border-coral text-coral px-4 py-2 text-sm font-medium hover:bg-coral/5 transition"
        >
          {view === "reels" && status === "copied" ? "복사했어요" : BUTTON_LABEL.reels}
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
        value={activeText}
        aria-label={TEXTAREA_LABEL[view]}
        className="w-full h-[60vh] min-h-[320px] rounded-xl border border-ink/10 bg-[#f7f8fa] p-3 text-[13px] leading-relaxed font-mono text-ink"
      />
      <p className="text-xs text-ink/60 mt-2">{activeText.length.toLocaleString()}자</p>
    </div>
  );
}
