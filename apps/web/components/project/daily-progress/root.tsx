/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo, useState } from "react";
import useSWR from "swr";
// plane imports
import { PROJECT_DAILY_PROGRESS } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import { Button } from "@makeplane/propel/components/button";
import { BarChart } from "@plane/blocks/charts/bar-chart";
import { Card } from "@plane/blocks/card";
import { Loader } from "@plane/blocks/skeleton";
import { formatCalendarDate } from "@plane/utils";
// services
import { ProjectService } from "@/services/project";
// local imports
import { DailyProgressDayRow } from "./day-row";

const projectService = new ProjectService();

const PERIODS = [7, 30, 90];

type Props = {
  workspaceSlug: string;
  projectId: string;
};

export function DailyProgressRoot({ workspaceSlug, projectId }: Props) {
  const [period, setPeriod] = useState(30);
  const { t, currentLocale } = useTranslation();
  const { data, error } = useSWR(PROJECT_DAILY_PROGRESS(workspaceSlug, projectId, period), () =>
    projectService.getDailyProgress(workspaceSlug, projectId, period)
  );

  const chartData = useMemo(
    () =>
      (data ?? []).map((day) => ({
        name: formatCalendarDate(day.date, currentLocale, { month: "numeric", day: "numeric" }),
        completed: day.completed,
        created: day.created,
      })),
    [data, currentLocale]
  );
  const activeDays = useMemo(
    // oxlint-disable-next-line unicorn/no-array-reverse
    () => [...(data ?? [])].reverse().filter((day) => day.created + day.completed > 0),
    [data]
  );

  return (
    <div className="h-full w-full space-y-5 overflow-y-auto p-page-x">
      <div className="flex flex-wrap gap-2">
        {PERIODS.map((days) => (
          <Button
            key={days}
            variant={days === period ? "secondary" : "ghost"}
            size="sm"
            stretch="auto"
            aria-pressed={days === period}
            label={t("daily_progress.last_days", { count: days })}
            onClick={() => setPeriod(days)}
          />
        ))}
      </div>
      {error ? (
        <p className="text-body-xs-regular text-tertiary">{t("data_refresh.error")}</p>
      ) : !data ? (
        <Loader>
          <Loader.Item height="300px" />
        </Loader>
      ) : (
        <>
          <Card className="rounded-xl border border-subtle-1 bg-layer-2">
            <BarChart
              className="h-[300px] w-full"
              margin={{ top: 20, right: 10, bottom: 5, left: -20 }}
              data={chartData}
              bars={[
                {
                  key: "completed",
                  label: t("daily_progress.completed"),
                  stackId: "completed",
                  fill: "var(--background-color-success-primary)",
                  textClassName: "",
                  showTopBorderRadius: () => true,
                },
                {
                  key: "created",
                  label: t("daily_progress.created"),
                  stackId: "created",
                  fill: "var(--background-color-accent-primary)",
                  textClassName: "",
                  showTopBorderRadius: () => true,
                },
              ]}
              xAxis={{ key: "name" }}
              yAxis={{ key: "completed" }}
              legend={{ align: "center", verticalAlign: "bottom", layout: "horizontal" }}
              barSize={period === 90 ? 3 : 10}
            />
          </Card>
          <Card className="rounded-xl border border-subtle-1 bg-layer-2 p-0">
            {activeDays.length === 0 ? (
              <p className="p-4 text-body-xs-regular text-tertiary">{t("daily_progress.empty")}</p>
            ) : (
              <ul className="divide-y divide-subtle-1">
                {activeDays.map((day) => (
                  <DailyProgressDayRow key={day.date} workspaceSlug={workspaceSlug} projectId={projectId} day={day} />
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
