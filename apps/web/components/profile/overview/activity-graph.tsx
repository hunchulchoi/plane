/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import useSWR from "swr";
// plane imports
import { USER_PROFILE_ACTIVITY_GRAPH, USER_PROFILE_DAY_ACTIVITY } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import { Card } from "@plane/blocks/card";
import { Loader } from "@plane/blocks/skeleton";
import type { THeatmapCell } from "@plane/utils";
import { buildHeatmapWeeks, cn, formatCalendarDate } from "@plane/utils";
// hooks
import { useUser, useUserProfile } from "@/hooks/store/user";
// services
import { UserService } from "@/services/user.service";
// local imports
import { ProfileActivityRow } from "./activity-row";

const userService = new UserService();

const DAY_ACTIVITY_LIMIT = 50;

const LEVEL_CLASSNAMES: Record<THeatmapCell["level"], string> = {
  0: "bg-layer-3",
  1: "bg-success-primary/30",
  2: "bg-success-primary/55",
  3: "bg-success-primary/75",
  4: "bg-success-primary",
};
const LEVELS = [0, 1, 2, 3, 4] as const;

const KEY_OFFSETS: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };

type DayActivityProps = {
  workspaceSlug: string;
  userId: string;
  cell: THeatmapCell;
};

const DayActivity = observer(function DayActivity({ workspaceSlug, userId, cell }: DayActivityProps) {
  const { data: currentUser } = useUser();
  const { t, currentLocale } = useTranslation();
  const { data, error } = useSWR(
    cell.count > 0 ? USER_PROFILE_DAY_ACTIVITY(workspaceSlug, userId, cell.date) : null,
    () => userService.getUserProfileActivity(workspaceSlug, userId, { per_page: DAY_ACTIVITY_LIMIT, date: cell.date })
  );
  const hiddenCount = data ? data.total_results - data.results.length : 0;

  return (
    <div className="space-y-4 border-t border-subtle-1 pt-4" aria-live="polite">
      <h4 className="text-body-xs-medium text-primary">
        {formatCalendarDate(cell.date, currentLocale, { dateStyle: "full" })}
      </h4>
      {cell.count === 0 ? (
        <p className="text-body-xs-regular text-tertiary">{t("profile.stats.activity_graph.empty_day")}</p>
      ) : error ? (
        <p className="text-body-xs-regular text-tertiary">{t("data_refresh.error")}</p>
      ) : !data ? (
        <Loader className="space-y-3">
          <Loader.Item height="24px" />
          <Loader.Item height="24px" />
        </Loader>
      ) : (
        <>
          {data.results.map((activity) => (
            <ProfileActivityRow
              key={activity.id}
              activity={activity}
              isCurrentUser={currentUser?.id === activity.actor_detail?.id}
            />
          ))}
          {hiddenCount > 0 && <p className="text-body-xs-regular text-tertiary">+{hiddenCount}</p>}
        </>
      )}
    </div>
  );
});

export const ProfileActivityGraph = observer(function ProfileActivityGraph() {
  const params = useParams();
  const workspaceSlug = params.workspaceSlug?.toString() ?? "";
  const userId = params.userId?.toString() ?? "";
  // states
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  // store hooks
  const { data: profile } = useUserProfile();
  const { t, currentLocale } = useTranslation();
  const { data, error } = useSWR(
    workspaceSlug && userId ? USER_PROFILE_ACTIVITY_GRAPH(workspaceSlug, userId) : null,
    () => userService.getUserActivityGraph(workspaceSlug, userId)
  );
  // derived values
  const weekStart = profile?.start_of_the_week ?? 0;
  const weeks = useMemo(
    () => (data ? buildHeatmapWeeks(data.start_date, data.end_date, data.counts, weekStart) : []),
    [data, weekStart]
  );
  const days = useMemo(() => weeks.flat().filter((cell): cell is THeatmapCell => cell !== null), [weeks]);
  const total = days.reduce((sum, day) => sum + day.count, 0);
  const selectedCell = days.find((day) => day.date === selectedDate);
  // one tab stop for the whole grid; the arrow keys move between days
  const tabStop = selectedCell?.date ?? data?.end_date;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, date: string) => {
    const offset = KEY_OFFSETS[event.key];
    if (!offset) return;
    event.preventDefault();
    const target = days[days.findIndex((day) => day.date === date) + offset];
    if (!target) return;
    event.currentTarget
      .closest("[data-heatmap]")
      ?.querySelector<HTMLButtonElement>(`[data-date="${target.date}"]`)
      ?.focus();
  };

  return (
    <div className="space-y-2">
      <h3 className="text-h6-medium">{t("profile.stats.activity_graph.title")}</h3>
      <Card className="rounded-xl border border-subtle-1 bg-layer-2">
        {error ? (
          <p className="text-body-xs-regular text-tertiary">{t("data_refresh.error")}</p>
        ) : !data ? (
          <Loader>
            <Loader.Item height="130px" />
          </Loader>
        ) : (
          <div className="space-y-4">
            {/* row-reverse keeps the most recent weeks in view when the grid overflows */}
            <div className="flex flex-row-reverse overflow-x-auto p-1">
              <div className="mr-auto flex w-max shrink-0 gap-1" data-heatmap>
                {weeks.map((week) => {
                  const firstOfMonth = week.find((cell) => cell?.date.endsWith("-01"));
                  return (
                    <div key={week.find((cell) => cell)?.date} className="flex w-3 flex-col gap-1">
                      <span className="h-4 text-11 whitespace-nowrap text-tertiary" aria-hidden="true">
                        {firstOfMonth && formatCalendarDate(firstOfMonth.date, currentLocale, { month: "short" })}
                      </span>
                      {week.map((cell, weekday) =>
                        cell ? (
                          <button
                            key={cell.date}
                            type="button"
                            data-date={cell.date}
                            tabIndex={cell.date === tabStop ? 0 : -1}
                            aria-pressed={cell.date === selectedDate}
                            aria-label={`${formatCalendarDate(cell.date, currentLocale, { dateStyle: "medium" })}: ${cell.count}`}
                            title={`${formatCalendarDate(cell.date, currentLocale, { dateStyle: "medium" })}: ${cell.count}`}
                            className={cn(
                              "size-3 rounded-xs outline-offset-1 hover:outline hover:outline-strong focus-visible:outline-2 focus-visible:outline-accent-strong",
                              LEVEL_CLASSNAMES[cell.level],
                              { "outline-2 outline-accent-strong": cell.date === selectedDate }
                            )}
                            onClick={() => setSelectedDate(cell.date === selectedDate ? null : cell.date)}
                            onKeyDown={(event) => handleKeyDown(event, cell.date)}
                          />
                        ) : (
                          // oxlint-disable-next-line react/no-array-index-key
                          <span key={`empty-${weekday}`} className="size-3" />
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-caption-sm-regular text-tertiary">
              <span>{t("profile.stats.activity_graph.total", { count: total })}</span>
              <div className="flex items-center gap-1">
                <span>{t("profile.stats.activity_graph.less")}</span>
                {LEVELS.map((level) => (
                  <span key={level} className={cn("size-3 rounded-xs", LEVEL_CLASSNAMES[level])} />
                ))}
                <span>{t("profile.stats.activity_graph.more")}</span>
              </div>
            </div>
            {selectedCell && <DayActivity workspaceSlug={workspaceSlug} userId={userId} cell={selectedCell} />}
          </div>
        )}
      </Card>
    </div>
  );
});
