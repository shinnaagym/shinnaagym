"use client";

import { useState } from "react";

const PAGE_W = 210; // A4 mm
const PAGE_H = 297;
const MARGIN = 10;

/**
 * 화면에 보이는 식단을 그대로 PDF 파일로 내려받는다. 한글 글꼴을 PDF에 따로
 * 넣지 않아도 되도록, `data-pdf-block` 단위(요약 카드·일차별 카드)로 이미지를
 * 떠서 A4 페이지에 차례로 붙인다 — 카드 하나가 페이지 사이에서 잘리지 않는다.
 */
export function PdfDownloadButton({
  targetId,
  fileName,
  className,
}: {
  targetId: string;
  fileName: string;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);

  async function download() {
    const root = document.getElementById(targetId);
    if (!root) return;
    setBusy(true);
    try {
      const [{ toJpeg }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
      const blocks = Array.from(root.querySelectorAll<HTMLElement>("[data-pdf-block]"));
      const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
      const contentW = PAGE_W - MARGIN * 2;
      const maxH = PAGE_H - MARGIN * 2;
      let y = MARGIN;

      for (const block of blocks) {
        // PNG는 파일이 수십 MB로 커져서 카톡 등으로 보내기 어렵다. JPEG(고화질)로 충분하다.
        const dataUrl = await toJpeg(block, { pixelRatio: 2, quality: 0.88, backgroundColor: "#ffffff", cacheBust: true });
        const ratio = block.offsetHeight / block.offsetWidth;
        let w = contentW;
        let h = w * ratio;
        if (h > maxH) {
          // 한 페이지보다 긴 카드는 비율을 유지한 채 페이지 높이에 맞춘다.
          h = maxH;
          w = h / ratio;
        }
        if (y + h > PAGE_H - MARGIN && y > MARGIN) {
          pdf.addPage();
          y = MARGIN;
        }
        pdf.addImage(dataUrl, "JPEG", MARGIN + (contentW - w) / 2, y, w, h);
        y += h + 4;
      }
      // pdf.save()는 일부 브라우저에서 한글 파일 이름이 "download"로 바뀌어 직접 내려받기 링크를 만든다.
      const url = URL.createObjectURL(pdf.output("blob"));
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      console.error(err);
      alert("PDF를 만들지 못했어요. 대신 '인쇄 → PDF로 저장'을 이용해주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={download}
      disabled={busy}
      className={
        className ??
        "rounded-full bg-[#2f5d4a] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#244a3a] disabled:opacity-50"
      }
    >
      {busy ? "PDF 만드는 중..." : "📄 PDF 파일 저장"}
    </button>
  );
}
