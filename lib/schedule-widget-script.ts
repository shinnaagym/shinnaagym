// 아이폰 홈 화면 위젯(Scriptable) 스크립트 생성 — 순수 함수(테스트 가능).

/**
 * 코치별 주간(월~토) PT 스케줄을 보여주는 홈 화면 위젯용 Scriptable 스크립트.
 * 위젯 편집 화면의 Parameter에 코치 이름을 넣으면 그 코치 것만 보인다.
 * 위젯을 누르면 그 코치로 필터링된 앱의 스케줄표가 열린다(위젯 자체에서는
 * 수정할 수 없고, 탭해서 앱으로 들어가 수정한다).
 */
export function scheduleWidgetScript(origin: string, token: string): string {
  const apiBase = JSON.stringify(`${origin}/api/admin/schedule-widget?t=${token}`);
  const appBase = JSON.stringify(`${origin}/admin/schedule`);
  return `// 신나아짐 코치별 주간 스케줄 위젯 (Scriptable)
// 위젯 편집 > Parameter에 코치 이름(예: 신종수)을 입력하세요.
// 위젯을 여러 개 만들어 겹쳐 쌓으면(위젯 스택) 다른 주를 보여주는 위젯끼리
// 좌우 스와이프로 넘길 수 있어요 — Parameter 끝에 "+1"(다음 주)이나
// "-1"(지난 주)을 띄어쓰고 붙이면 됩니다. 예: "신종수 +1".
const API_BASE = ${apiBase};
const APP_BASE = ${appBase};
const rawParam = String(args.widgetParameter || "").trim();
const paramMatch = rawParam.match(/^(.+?)\\s+([+-]\\d+)$/);
const coachName = paramMatch ? paramMatch[1].trim() : rawParam;
const weekOffsetParam = paramMatch ? parseInt(paramMatch[2], 10) : 0;

function weekOffsetLabel(offset) {
  if (offset === 0) return "";
  if (offset === 1) return "다음주 ";
  if (offset === -1) return "지난주 ";
  return offset > 0 ? \`\${offset}주 뒤 \` : \`\${-offset}주 전 \`;
}

let data = null;
let errorMsg = "";
if (!coachName) {
  errorMsg = "위젯 Parameter에 코치 이름을 입력해주세요";
} else {
  try {
    const req = new Request(\`\${API_BASE}&coach=\${encodeURIComponent(coachName)}&weekOffset=\${weekOffsetParam}\`);
    req.timeoutInterval = 10;
    data = await req.loadJSON();
    if (data && data.error) errorMsg = data.error;
  } catch (e) {
    errorMsg = "불러오지 못했어요";
  }
}

// Scriptable의 config.widgetFamily 값은 "small"/"medium"/"large"/"extraLarge"다
// ("systemSmall"처럼 WidgetKit 내부 이름이 아니다 — 예전 버전은 이 문자열이
// 틀려서 위젯 크기를 못 알아보고 항상 "오늘 치만" 보여주는 버그가 있었다).
const family = config.runsInWidget ? config.widgetFamily || "large" : "large";
const isGrid = family === "large" || family === "extraLarge";
const isWide = family === "medium";
const BUSINESS_START_HOUR = 9;
const BUSINESS_END_HOUR = 22; // 미포함 — 마지막 타임은 21시

function timeLabel(hour, minute) {
  return minute ? \`\${hour}:\${String(minute).padStart(2, "0")}\` : \`\${hour}시\`;
}

// 앱 브랜드 색(globals.css)과 맞춤.
const ink = new Color("#16241f");
const coral = new Color("#e2734f");
const sage = new Color("#7fa694");
const bone = new Color("#f3ecdd");
const line = new Color("#d9cfb8");
const dim = new Color("#16241f", 0.45);
const emerald = new Color("#2f855a");
const CELL_RADIUS = 4; // 격자가 너무 각져 보이지 않게 색칠된 칸 모서리를 둥글린다.
// 달력 앱 느낌의 둥근(Rounded design) 시스템 폰트. 손글씨체 대신 이걸로
// 통일해 참고 이미지(아이폰 기본 캘린더 위젯)와 같은 글자 느낌을 낸다.
const nameFont = Font.boldRoundedSystemFont(8.5);

// 종류별 글자색 — 실제 스케줄표의 PT 수업/상담/개인 일정/수업 불가 구분과 맞춘다.
// "오늘" 강조에도 같은 팔레트의 sage를 쓰므로, 코랄은 "수업 불가"·제목
// 하나만 가리키게 남겨둔다(한 색이 두 가지 뜻을 가지면 한눈에 헷갈린다).
function kindColor(kind) {
  if (kind === "consultation") return sage;
  if (kind === "trial") return emerald;
  if (kind === "blocked") return coral;
  if (kind === "memo") return dim;
  return ink;
}

// 상담·체험은 색만으로는 옅어서 눈에 잘 안 띄어 기호를 하나 더 붙인다.
// "상담 - "처럼 글자를 붙이면 좁은 칸에서 정작 이름이 잘리므로 기호 하나로 줄였다.
function kindIcon(kind) {
  if (kind === "consultation") return "💬";
  if (kind === "trial") return "🎫";
  return "";
}
function itemLabel(item) {
  const minutePrefix = item.minute ? \`(\${item.minute})\` : "";
  return \`\${minutePrefix}\${kindIcon(item.kind)}\${item.name}\`;
}

// toISOString()은 UTC 기준이라 자정 전후 7~9시간은 날짜가 하루 밀리므로,
// 기기(한국) 로컬 날짜 구성요소로 직접 조합한다.
const now = new Date();
const pad = (n) => String(n).padStart(2, "0");
const todayKey = \`\${now.getFullYear()}-\${pad(now.getMonth() + 1)}-\${pad(now.getDate())}\`;
const nowHour = now.getHours();

const w = new ListWidget();
w.url = coachName ? \`\${APP_BASE}?coach=\${encodeURIComponent(coachName)}\` : APP_BASE;
w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
w.backgroundColor = Color.white();
w.setPadding(10, 10, 8, 10);

const head = w.addStack();
head.centerAlignContent();
const title = head.addText(data ? \`\${data.coachName} · \${weekOffsetLabel(data.weekOffset)}\${data.weekLabel}\` : coachName || "코치 스케줄");
title.font = Font.boldRoundedSystemFont(family === "small" ? 10 : 12);
title.textColor = coral;
title.lineLimit = 1;
w.addSpacer(5);

if (errorMsg || !data) {
  const t = w.addText(errorMsg || "불러오지 못했어요");
  t.font = Font.regularRoundedSystemFont(12);
  t.textColor = dim;
  w.addSpacer();
} else if (isGrid) {
  // 큰 위젯: 실제 스케줄표처럼 맨 왼쪽에 시간(9~21시) 축, 오른쪽에 월~토 6일
  // 칸을 나란히 둔 달력 그리드. 칸 사이에 실선을 긋고, 오늘 요일 칸은
  // sage색으로, 그중 지금 시간대는 한 번 더 진하게, 한 줄씩은 옅은
  // 줄무늬로 구분해 표가 한눈에 들어오게 한다.
  const timeColW = 20;
  const dayColW = 50;
  const headerCellH = 13;
  const rowCellH = 19;
  const gridWidth = timeColW + dayColW * 6 + 6;

  function vLine(parent, h) {
    const d = parent.addStack();
    d.size = new Size(1, h);
    d.backgroundColor = line;
  }
  function hLine() {
    const d = w.addStack();
    d.size = new Size(gridWidth, 1);
    d.backgroundColor = line;
  }

  const headerRow = w.addStack();
  headerRow.addSpacer(timeColW);
  vLine(headerRow, headerCellH);
  for (const day of data.days) {
    const isToday = day.date === todayKey;
    const cell = headerRow.addStack();
    cell.size = new Size(dayColW, headerCellH);
    if (isToday) {
      cell.backgroundColor = new Color("#7fa694", 0.18);
      cell.cornerRadius = CELL_RADIUS;
    }
    const t = cell.addText(\`\${day.weekday}\${Number(day.date.slice(8, 10))}\`);
    t.font = Font.boldRoundedSystemFont(8);
    t.textColor = isToday ? sage : ink;
    t.lineLimit = 1;
    t.centerAlignText();
    vLine(headerRow, headerCellH);
  }
  w.addSpacer(2);
  hLine();
  w.addSpacer(2);

  // 체크리스트(날짜 칸 머리의 할일 목록, 코치와 무관하게 날짜 하나당 하나)를
  // 시간표 위에 먼저 보여준다. 요일마다 개수가 달라서, 가장 많은 요일 기준
  // 줄 수만큼 행을 만들고 없는 요일은 빈 칸으로 둔다.
  const checklistRows = Math.max(0, ...data.days.map((d) => d.checklist.length));
  for (let i = 0; i < checklistRows; i++) {
    const rowStack = w.addStack();
    // 체크리스트는 수업 시간표와 다른 종류의 내용이라는 걸 알 수 있게,
    // 아래 시간표의 홀짝 줄무늬와 구분되는 고정 배경을 둔다(섹션 구분).
    rowStack.backgroundColor = bone;
    rowStack.cornerRadius = CELL_RADIUS;
    rowStack.addSpacer(timeColW);
    vLine(rowStack, rowCellH);
    for (const day of data.days) {
      const cell = rowStack.addStack();
      cell.centerAlignContent();
      cell.size = new Size(dayColW, rowCellH);
      const it = day.checklist[i];
      if (it) {
        const t = cell.addText(\`\${it.done ? "☑" : "☐"} \${it.text}\`);
        t.font = Font.regularRoundedSystemFont(7);
        t.textColor = it.done ? dim : ink;
        t.lineLimit = 2;
        t.centerAlignText();
      }
      vLine(rowStack, rowCellH);
    }
  }
  if (checklistRows > 0) {
    hLine();
    w.addSpacer(2);
  }

  for (let hour = BUSINESS_START_HOUR; hour < BUSINESS_END_HOUR; hour++) {
    const rowStack = w.addStack();
    const even = (hour - BUSINESS_START_HOUR) % 2 === 0;
    rowStack.backgroundColor = even ? Color.clear() : bone;
    rowStack.cornerRadius = CELL_RADIUS;
    const timeCell = rowStack.addStack();
    timeCell.size = new Size(timeColW, rowCellH);
    const tt = timeCell.addText(\`\${hour}\`);
    tt.font = Font.regularRoundedSystemFont(7.5);
    tt.textColor = dim;
    tt.centerAlignText();
    vLine(rowStack, rowCellH);
    for (const day of data.days) {
      const isToday = day.date === todayKey;
      const isNow = isToday && hour === nowHour;
      const cell = rowStack.addStack();
      cell.layoutVertically();
      cell.centerAlignContent();
      cell.size = new Size(dayColW, rowCellH);
      // "오늘" 칸 전체는 옅게, 그중 "지금" 시간대만 한 번 더 진하게 눈에
      // 띄게 해서 코치가 뭘 먼저 봐야 할지 바로 알 수 있게 한다.
      if (isNow) {
        cell.backgroundColor = new Color("#7fa694", 0.3);
        cell.cornerRadius = CELL_RADIUS;
      } else if (isToday) {
        cell.backgroundColor = new Color("#7fa694", 0.1);
        cell.cornerRadius = CELL_RADIUS;
      }
      const item = day.items.find((it) => it.hour === hour);
      if (item) {
        const name = cell.addText(itemLabel(item));
        name.font = nameFont;
        name.textColor = kindColor(item.kind);
        name.lineLimit = 1;
        name.centerAlignText();
        if (item.total > 0) {
          const prog = cell.addText(\`\${item.ordinal}/\${item.total}\`);
          prog.font = Font.regularRoundedSystemFont(7);
          prog.textColor = dim;
          prog.centerAlignText();
        }
      }
      vLine(rowStack, rowCellH);
    }
  }
  hLine();
} else if (isWide) {
  // 중간 위젯: 그리드로는 공간이 부족해, 요일별로 몇 명씩만 세로 목록으로.
  const row = w.addStack();
  row.spacing = 3;
  const perDayMax = 3;
  for (const day of data.days) {
    const col = row.addStack();
    col.layoutVertically();
    col.size = new Size(0, 0);
    const dayHead = col.addText(\`\${day.weekday} \${Number(day.date.slice(5, 7))}/\${Number(day.date.slice(8, 10))}\`);
    dayHead.font = Font.boldRoundedSystemFont(9);
    dayHead.textColor = ink;
    col.addSpacer(2);
    const shown = day.items.slice(0, perDayMax);
    for (const it of shown) {
      const line1 = col.addText(\`\${timeLabel(it.hour, it.minute)} \${kindIcon(it.kind)}\${it.name}\`);
      line1.font = Font.boldRoundedSystemFont(8);
      line1.textColor = kindColor(it.kind);
      line1.lineLimit = 1;
      if (it.total > 0) {
        const prog = col.addText(\`\${it.ordinal}/\${it.total}\`);
        prog.font = Font.regularRoundedSystemFont(7);
        prog.textColor = dim;
      }
      col.addSpacer(2);
    }
    if (day.items.length === 0) {
      const none = col.addText("-");
      none.font = Font.regularRoundedSystemFont(8);
      none.textColor = dim;
    } else if (day.items.length > shown.length) {
      const more = col.addText(\`+\${day.items.length - shown.length}\`);
      more.font = Font.regularRoundedSystemFont(7);
      more.textColor = dim;
    }
    col.addSpacer();
  }
} else {
  // 작은 위젯: 공간이 부족해 오늘 치만 세로 목록으로 보여준다.
  const today = data.days.find((d) => d.date === todayKey);
  const items = today ? today.items : [];
  const max = 5;
  if (items.length === 0) {
    const t = w.addText("오늘 수업 없음");
    t.font = Font.regularRoundedSystemFont(12);
    t.textColor = dim;
  } else {
    const shown = items.slice(0, max);
    for (const it of shown) {
      const prefix = \`\${timeLabel(it.hour, it.minute)} \${kindIcon(it.kind)}\${it.name}\`;
      const line = w.addText(it.total > 0 ? \`\${prefix} \${it.ordinal}/\${it.total}\` : prefix);
      line.font = Font.boldRoundedSystemFont(10.5);
      line.textColor = kindColor(it.kind);
      line.lineLimit = 1;
      w.addSpacer(2);
    }
    if (items.length > shown.length) {
      const more = w.addText(\`+ \${items.length - shown.length}명 더\`);
      more.font = Font.regularRoundedSystemFont(10);
      more.textColor = dim;
    }
  }
  w.addSpacer();
}

if (config.runsInWidget) {
  // 위젯으로 쓸 때: 애플이 정한 가장 큰 홈 화면 위젯 크기(큰·4×4)까지만 가능하다.
  Script.setWidget(w);
} else {
  // Scriptable 안에서 직접 실행했을 때(또는 공유 시트의 "홈 화면에 추가"로
  // 만든 아이콘을 탭했을 때): 위젯 크기 제한이 없는 화면 꽉 찬 목록으로 보여준다.
  const table = new UITable();
  table.showSeparators = true;
  if (errorMsg || !data) {
    const row = new UITableRow();
    row.addText(errorMsg || "불러오지 못했어요");
    table.addRow(row);
  } else {
    const headRow = new UITableRow();
    headRow.isHeader = true;
    const headCell = headRow.addText(\`\${data.coachName} · \${weekOffsetLabel(data.weekOffset)}\${data.weekLabel}\`);
    headCell.titleColor = coral;
    table.addRow(headRow);
    for (const day of data.days) {
      const dayRow = new UITableRow();
      dayRow.isHeader = true;
      const dayLabel = \`\${day.weekday} \${Number(day.date.slice(5, 7))}/\${Number(day.date.slice(8, 10))}\`;
      dayRow.addText(day.items.length ? \`\${dayLabel} · \${day.items.length}명\` : dayLabel);
      table.addRow(dayRow);
      if (day.checklist.length > 0) {
        const clRow = new UITableRow();
        const clCell = clRow.addText(day.checklist.map((it) => \`\${it.done ? "☑" : "☐"} \${it.text}\`).join("  ·  "));
        clCell.titleColor = dim;
        clCell.titleFont = Font.regularRoundedSystemFont(13);
        table.addRow(clRow);
      }
      if (day.items.length === 0) {
        const row = new UITableRow();
        const cell = row.addText("-");
        cell.titleColor = dim;
        table.addRow(row);
      } else {
        for (const it of day.items) {
          const row = new UITableRow();
          const nameCell = row.addText(\`\${timeLabel(it.hour, it.minute)}  \${kindIcon(it.kind)}\${it.name}\`, it.total > 0 ? \`\${it.ordinal}/\${it.total}\` : "");
          nameCell.titleColor = kindColor(it.kind);
          table.addRow(row);
        }
      }
    }
  }
  await table.present(true);
}
Script.complete();
`;
}
