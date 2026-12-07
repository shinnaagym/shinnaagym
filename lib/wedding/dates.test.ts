import { test } from "node:test";
import assert from "node:assert/strict";
import { ddayLabel, expandEvents, nextYearlyOccurrence } from "./dates.ts";
import type { WeddingEvent } from "./types.ts";

const base: WeddingEvent = {
  id: 1, title: "t", ownerId: null, allDay: true, startDate: "2026-01-31", startTime: null,
  endDate: "2026-01-31", endTime: null, repeat: "none", color: null, memo: "",
};

test("ddayLabel", () => {
  assert.equal(ddayLabel("2026-12-18", "2026-12-07"), "D-11");
  assert.equal(ddayLabel("2026-12-07", "2026-12-07"), "D-DAY");
  assert.equal(ddayLabel("2025-11-07", "2026-12-07", true), "D+396");
});

test("monthly repeat skips months without the day", () => {
  const occ = expandEvents([{ ...base, repeat: "monthly" }], "2026-02-01", "2026-04-30");
  assert.deepEqual(occ.map((o) => o.start), ["2026-03-31"]);
});

test("weekly repeat and multi-day span overlap", () => {
  const ev = { ...base, startDate: "2026-12-01", endDate: "2026-12-02", repeat: "weekly" as const };
  const occ = expandEvents([ev], "2026-12-09", "2026-12-16");
  assert.deepEqual(occ.map((o) => o.start), ["2026-12-08", "2026-12-15"]);
});

test("non-repeating overlap", () => {
  assert.equal(expandEvents([base], "2026-02-01", "2026-02-28").length, 0);
  assert.equal(expandEvents([base], "2026-01-01", "2026-01-31").length, 1);
});

test("nextYearlyOccurrence", () => {
  assert.equal(nextYearlyOccurrence("1995-06-24", "2026-12-07"), "2027-06-24");
  assert.equal(nextYearlyOccurrence("1995-12-18", "2026-12-07"), "2026-12-18");
});
