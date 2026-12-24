/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** Days are `yyyy-MM-dd` in the timezone of the requesting user */
export type TActivityGraph = {
  start_date: string;
  end_date: string;
  /** Only days with activity are listed */
  counts: { date: string; count: number }[];
};

export type TDailyProgressDay = {
  date: string;
  created: number;
  completed: number;
};

export type TDailyProgressWorkItem = {
  id: string;
  name: string;
  sequence_id: number;
  project_identifier: string;
  archived_at: string | null;
};

export type TDailyProgressDayDetail = {
  created: TDailyProgressWorkItem[];
  completed: TDailyProgressWorkItem[];
};
