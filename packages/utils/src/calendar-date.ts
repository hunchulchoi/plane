/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

const DAY_IN_MS = 86_400_000;

const toUTC = (date: string): number => Date.parse(`${date}T00:00:00Z`);

/** The locale codes that differ from their BCP 47 tag */
const INTL_LOCALES: Record<string, string> = { ua: "uk" };

/**
 * @description format a `yyyy-MM-dd` calendar day in the given app locale, without shifting it to another timezone
 */
export const formatCalendarDate = (date: string, locale: string, options: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat(INTL_LOCALES[locale] ?? locale, { ...options, timeZone: "UTC" }).format(toUTC(date));

export type THeatmapCell = {
  date: string;
  count: number;
  /** 0 for no activity, up to 4 for the busiest days */
  level: 0 | 1 | 2 | 3 | 4;
};

/**
 * @description lay the days between two dates (inclusive) out as weeks of seven cells
 * @param {number} weekStart - first day of the week, 0 for Sunday
 * @returns weeks; cells outside of the range are null
 */
export const buildHeatmapWeeks = (
  startDate: string,
  endDate: string,
  counts: { date: string; count: number }[],
  weekStart: number = 0
): (THeatmapCell | null)[][] => {
  const start = toUTC(startDate);
  const end = toUTC(endDate);
  const countByDate = new Map(counts.map(({ date, count }) => [date, count]));
  const max = Math.max(1, ...countByDate.values());
  const offset = (new Date(start).getUTCDay() - weekStart + 7) % 7;

  const cells: (THeatmapCell | null)[] = Array.from({ length: offset }, () => null);
  for (let day = start; day <= end; day += DAY_IN_MS) {
    const date = new Date(day).toISOString().slice(0, 10);
    const count = countByDate.get(date) ?? 0;
    cells.push({ date, count, level: Math.ceil((count / max) * 4) as THeatmapCell["level"] });
  }
  while (cells.length % 7 !== 0) cells.push(null);

  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
};
