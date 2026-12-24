# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Python imports
from datetime import date, timedelta

# Django imports
from django.db.models import Count, F, Q
from django.db.models.functions import TruncDate
from django.utils import timezone

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.app.views.workspace.user import _visible_issues_q
from plane.db.models import Issue, StateGroup

DEFAULT_DAYS = 30
MAX_DAYS = 365
DAY_WORK_ITEMS_LIMIT = 100


def _work_items(user, slug, project_id):
    """
    Work items of the project that ``user`` can see. Archived ones are included, unlike in
    ``Issue.issue_objects``: archiving completed work must not rewrite the progress of past days.
    """
    return Issue.objects.filter(
        ~Q(state__group=StateGroup.TRIAGE.value),
        _visible_issues_q(user),
        workspace__slug=slug,
        project_id=project_id,
        is_draft=False,
    )


class ProjectDailyProgressEndpoint(BaseAPIView):
    """Work items created and completed per day, in the timezone of the caller. Oldest day first."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def get(self, request, slug, project_id):
        try:
            days = int(request.query_params.get("days", DEFAULT_DAYS))
        except ValueError:
            days = 0
        if not 1 <= days <= MAX_DAYS:
            return Response(
                {"error": f"days must be a number between 1 and {MAX_DAYS}"}, status=status.HTTP_400_BAD_REQUEST
            )

        end_date = timezone.localdate()
        start_date = end_date - timedelta(days=days - 1)

        def count_by_day(field):
            return dict(
                _work_items(request.user, slug, project_id)
                .filter(**{f"{field}__date__gte": start_date, f"{field}__date__lte": end_date})
                .annotate(day=TruncDate(field))
                .order_by("day")
                .values("day")
                .annotate(count=Count("id"))
                .values_list("day", "count")
            )

        created = count_by_day("created_at")
        completed = count_by_day("completed_at")

        return Response(
            [
                {"date": day, "created": created.get(day, 0), "completed": completed.get(day, 0)}
                for day in (start_date + timedelta(days=offset) for offset in range(days))
            ],
            status=status.HTTP_200_OK,
        )


class ProjectDailyProgressDayEndpoint(BaseAPIView):
    """The work items created and completed on one day, most recent first."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def get(self, request, slug, project_id, day):
        try:
            day = date.fromisoformat(day)
        except ValueError:
            return Response({"error": "date must be in YYYY-MM-DD format"}, status=status.HTTP_400_BAD_REQUEST)

        def work_items_on_day(field):
            return list(
                _work_items(request.user, slug, project_id)
                .filter(**{f"{field}__date": day})
                .order_by(f"-{field}")
                .values("id", "name", "sequence_id", "archived_at", project_identifier=F("project__identifier"))[
                    :DAY_WORK_ITEMS_LIMIT
                ]
            )

        return Response(
            {"created": work_items_on_day("created_at"), "completed": work_items_on_day("completed_at")},
            status=status.HTTP_200_OK,
        )
