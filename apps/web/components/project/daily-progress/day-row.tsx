/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
// plane imports
import { PROJECT_DAILY_PROGRESS_DAY } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import { ChevronDownOutline } from "@makeplane/propel/icons";
import { Loader } from "@plane/blocks/skeleton";
import type { TDailyProgressDay, TDailyProgressWorkItem } from "@plane/types";
import { cn, formatCalendarDate, generateWorkItemLink } from "@plane/utils";
// services
import { ProjectService } from "@/services/project";

const projectService = new ProjectService();

type WorkItemListProps = {
  workspaceSlug: string;
  projectId: string;
  label: string;
  total: number;
  workItems: TDailyProgressWorkItem[];
};

function WorkItemList({ workspaceSlug, projectId, label, total, workItems }: WorkItemListProps) {
  if (workItems.length === 0) return null;
  return (
    <div className="space-y-1">
      <h4 className="text-caption-sm-medium text-tertiary">{label}</h4>
      <ul className="space-y-1">
        {workItems.map((workItem) => (
          <li key={workItem.id}>
            <Link
              href={generateWorkItemLink({
                workspaceSlug,
                projectId,
                issueId: workItem.id,
                projectIdentifier: workItem.project_identifier,
                sequenceId: workItem.sequence_id,
                isArchived: !!workItem.archived_at,
              })}
              className="flex gap-2 rounded-sm text-body-xs-regular text-primary hover:underline"
            >
              <span className="shrink-0 text-tertiary">
                {workItem.project_identifier}-{workItem.sequence_id}
              </span>
              <span className="min-w-0 truncate">{workItem.name}</span>
            </Link>
          </li>
        ))}
      </ul>
      {total > workItems.length && <p className="text-caption-sm-regular text-tertiary">+{total - workItems.length}</p>}
    </div>
  );
}

type Props = {
  workspaceSlug: string;
  projectId: string;
  day: TDailyProgressDay;
};

export function DailyProgressDayRow({ workspaceSlug, projectId, day }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const { t, currentLocale } = useTranslation();
  const { data, error } = useSWR(isOpen ? PROJECT_DAILY_PROGRESS_DAY(workspaceSlug, projectId, day.date) : null, () =>
    projectService.getDailyProgressDay(workspaceSlug, projectId, day.date)
  );

  return (
    <li>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left text-body-xs-regular text-secondary hover:bg-layer-1-hover"
      >
        <ChevronDownOutline
          className={cn("size-4 shrink-0 transition-transform", { "-rotate-90": !isOpen })}
          aria-hidden="true"
        />
        <span className="flex-1 text-body-xs-medium whitespace-nowrap text-primary">
          {formatCalendarDate(day.date, currentLocale, { month: "short", day: "numeric", weekday: "short" })}
        </span>
        <span>
          {t("daily_progress.completed")}: {day.completed}
        </span>
        <span>
          {t("daily_progress.created")}: {day.created}
        </span>
      </button>
      {isOpen && (
        <div className="space-y-4 px-4 pt-3 pb-4 pl-12">
          {error ? (
            <p className="text-body-xs-regular text-tertiary">{t("data_refresh.error")}</p>
          ) : !data ? (
            <Loader className="space-y-2">
              <Loader.Item height="20px" />
              <Loader.Item height="20px" />
            </Loader>
          ) : (
            <>
              <WorkItemList
                workspaceSlug={workspaceSlug}
                projectId={projectId}
                label={t("daily_progress.completed")}
                total={day.completed}
                workItems={data.completed}
              />
              <WorkItemList
                workspaceSlug={workspaceSlug}
                projectId={projectId}
                label={t("daily_progress.created")}
                total={day.created}
                workItems={data.created}
              />
            </>
          )}
        </div>
      )}
    </li>
  );
}
