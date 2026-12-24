/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Avatar } from "@makeplane/propel/components/avatar";
import type { IIssueActivity } from "@plane/types";
import { calculateTimeAgo, getFileURL } from "@plane/utils";
// components
import { ActivityMessage, IssueLink } from "@/components/core/activity";

type Props = {
  activity: IIssueActivity;
  isCurrentUser: boolean;
};

export function ProfileActivityRow({ activity, isCurrentUser }: Props) {
  return (
    <div className="flex gap-3">
      <Avatar
        alt={activity.actor_detail?.display_name}
        tooltip={activity.actor_detail?.display_name}
        src={getFileURL(activity.actor_detail?.avatar_url)}
        size="sm"
      />
      <div className="flex min-h-6 min-w-0 flex-1 items-center break-words">
        <p className="text-body-xs-regular text-secondary">
          <span className="font-medium text-primary">
            {isCurrentUser ? "You" : activity.actor_detail?.display_name}{" "}
          </span>
          {activity.field ? (
            <ActivityMessage activity={activity} showIssue />
          ) : (
            <span>
              created <IssueLink activity={activity} />
            </span>
          )}{" "}
          <span className="text-caption-sm-regular whitespace-nowrap text-secondary">
            {calculateTimeAgo(activity.created_at)}
          </span>
        </p>
      </div>
    </div>
  );
}
