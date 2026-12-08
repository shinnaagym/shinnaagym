function won(n: number): string {
  return `${Math.round(n).toLocaleString("ko-KR")}원`;
}

export interface DonutSlice {
  key: string;
  label: string;
  color: string;
  value: number;
}

/** 임의의 항목(지출/급여/저수지 적립 등)을 비율 도넛 + 범례로 보여준다.
    wedding/donut.tsx의 FlowDonut과 같은 모양이지만, 고정된 4개 항목이 아니라
    원하는 슬라이스 배열을 그대로 받는다. */
export function LedgerDonut({
  slices,
  centerLabel = "합계",
  size = 148,
}: {
  slices: DonutSlice[];
  centerLabel?: string;
  size?: number;
}) {
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  const stroke = 22;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const visibleCount = slices.filter((x) => x.value > 0).length;
  const gap = total > 0 && visibleCount > 1 ? 2 : 0;
  let offset = 0;

  return (
    <div className="flex items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f1f2f4" strokeWidth={stroke} />
          {total > 0 &&
            slices.map((s) => {
              const len = (Math.max(0, s.value) / total) * c;
              if (len <= 0) return null;
              const seg = (
                <circle
                  key={s.key}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={stroke}
                  strokeDasharray={`${Math.max(0, len - gap)} ${c}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += len;
              return seg;
            })}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="text-[11px] text-ink/50">{centerLabel}</div>
            <div className="text-[15px] font-bold">{won(total)}</div>
          </div>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-2" aria-label="항목별 비율">
        {slices.map((s) => {
          const pct = total > 0 ? Math.round((s.value / total) * 1000) / 10 : 0;
          return (
            <li key={s.key} className="text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
                  {s.label}
                </span>
                <span className="font-semibold">{pct}%</span>
              </div>
              <div className="text-right text-[12px] text-ink/40">{won(s.value)}</div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
