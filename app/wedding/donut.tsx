import { FLOW_COLORS, FLOW_LABELS } from "@/lib/wedding/types";

type FlowKey = keyof typeof FLOW_COLORS;
const KEYS: FlowKey[] = ["fixed", "spent", "invest", "saving", "repay"];

function man(n: number): string {
  if (Math.abs(n) < 10000) return `${n.toLocaleString("ko-KR")}원`;
  return `${(Math.round(n / 1000) / 10).toLocaleString("ko-KR")}만`;
}

/** 고정비·지출·투자·적금·상환 비율 도넛 + 범례. income을 주면 "수입 대비" 비율도 보여준다. */
export function FlowDonut({
  values,
  income,
  size = 148,
}: {
  values: Record<FlowKey, number>;
  income?: number;
  size?: number;
}) {
  const total = KEYS.reduce((s, k) => s + Math.max(0, values[k]), 0);
  const stroke = 22;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const gap = total > 0 && KEYS.filter((k) => values[k] > 0).length > 1 ? 2 : 0;
  let offset = 0;

  return (
    <div className="flex items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f1f2f4" strokeWidth={stroke} />
          {total > 0 &&
            KEYS.map((k) => {
              const len = (Math.max(0, values[k]) / total) * c;
              if (len <= 0) return null;
              const seg = (
                <circle
                  key={k}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={FLOW_COLORS[k]}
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
            <div className="text-[11px] text-[#999]">나간 돈 합계</div>
            <div className="text-[15px] font-bold">{man(total)}</div>
          </div>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-2" aria-label="항목별 비율">
        {KEYS.map((k) => {
          const pct = total > 0 ? Math.round((values[k] / total) * 1000) / 10 : 0;
          return (
            <li key={k} className="text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: FLOW_COLORS[k] }} />
                  {FLOW_LABELS[k]}
                </span>
                <span className="font-semibold">{pct}%</span>
              </div>
              <div className="text-right text-[12px] text-[#999]">
                {man(values[k])}
                {income ? ` · 수입의 ${Math.round((values[k] / income) * 100)}%` : ""}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
