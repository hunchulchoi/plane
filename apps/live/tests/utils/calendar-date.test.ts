/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { buildHeatmapWeeks, formatCalendarDate } from "@plane/utils";

describe("buildHeatmapWeeks", () => {
  it("pads the first and last week to seven cells", () => {
    // 2026-12-23 is a Wednesday
    const weeks = buildHeatmapWeeks("2026-12-16", "2026-12-23", []);
    expect(weeks).toHaveLength(2);
    expect(weeks[0].map((cell) => cell?.date ?? null)).toEqual([
      null,
      null,
      null,
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
    ]);
    expect(weeks[1].slice(3).map((cell) => cell?.date ?? null)).toEqual(["2026-12-23", null, null, null]);
  });

  it("honours a Monday week start", () => {
    const weeks = buildHeatmapWeeks("2026-12-20", "2026-12-21", [], 1);
    expect(weeks[0][6]?.date).toBe("2026-12-20");
    expect(weeks[1][0]?.date).toBe("2026-12-21");
  });

  it("scales levels to the busiest day and keeps any activity visible", () => {
    const counts = [
      { date: "2026-12-20", count: 1 },
      { date: "2026-12-21", count: 50 },
      { date: "2026-12-22", count: 100 },
    ];
    const cells = buildHeatmapWeeks("2026-12-20", "2026-12-23", counts)[0];
    expect(cells.slice(0, 4).map((cell) => cell?.level)).toEqual([1, 2, 4, 0]);
  });
});

describe("formatCalendarDate", () => {
  it("does not shift the day and accepts every app locale", () => {
    expect(formatCalendarDate("2026-12-01", "en", { month: "short", day: "numeric" })).toBe("Dec 1");
    expect(formatCalendarDate("2026-12-01", "ko", { month: "long", day: "numeric" })).toBe("12월 1일");
    expect(formatCalendarDate("2026-12-01", "ua", { month: "long" })).toBe("грудень");
  });
});
