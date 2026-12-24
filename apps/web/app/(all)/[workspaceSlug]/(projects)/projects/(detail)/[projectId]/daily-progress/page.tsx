/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { useTranslation } from "@plane/i18n";
// components
import { PageHead } from "@/components/core/page-title";
import { DailyProgressRoot } from "@/components/project/daily-progress/root";
// hooks
import { useProject } from "@/hooks/store/use-project";
import type { Route } from "./+types/page";

function ProjectDailyProgressPage({ params }: Route.ComponentProps) {
  const { workspaceSlug, projectId } = params;
  const { getPartialProjectById } = useProject();
  const { t } = useTranslation();
  const project = getPartialProjectById(projectId);

  return (
    <>
      <PageHead title={project?.name ? `${project.name} - ${t("sidebar.daily_progress")}` : undefined} />
      <DailyProgressRoot key={projectId} workspaceSlug={workspaceSlug} projectId={projectId} />
    </>
  );
}

export default observer(ProjectDailyProgressPage);
