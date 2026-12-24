# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The profile activity graph and the daily progress of a project."""

from datetime import datetime, timedelta, timezone as dt_timezone
from uuid import uuid4

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import Issue, IssueActivity, Project, ProjectMember, State, User, WorkspaceMember

# 2 days ago at 20:00 UTC is already the next day in Seoul
LATE_UTC = (datetime.now(dt_timezone.utc) - timedelta(days=2)).replace(hour=20, minute=0, second=0, microsecond=0)
UTC_DAY = LATE_UTC.date().isoformat()
SEOUL_DAY = (LATE_UTC.date() + timedelta(days=1)).isoformat()


def client_for(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def make_user(workspace, role, user_timezone="UTC"):
    unique = uuid4().hex[:8]
    user = User.objects.create(email=f"{unique}@plane.so", username=unique, user_timezone=user_timezone)
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
    return user


@pytest.fixture
def project(db, workspace, create_user):
    project = Project.objects.create(name="Daily", identifier="DAY", workspace=workspace, guest_view_all_features=False)
    ProjectMember.objects.create(project=project, member=create_user, workspace=workspace, role=20)
    return project


@pytest.fixture
def issue(project, create_user):
    """A work item created and completed at LATE_UTC, with one activity."""
    state = State.objects.create(name="Done", group="completed", project=project, workspace=project.workspace)
    issue = Issue.objects.create(name="Ship it", project=project, workspace=project.workspace, state=state)
    Issue.objects.filter(id=issue.id).update(created_by=create_user, created_at=LATE_UTC, completed_at=LATE_UTC)
    activity = IssueActivity.objects.create(
        issue=issue, project=project, workspace=project.workspace, actor=create_user, verb="updated", field="state"
    )
    IssueActivity.objects.filter(id=activity.id).update(created_at=LATE_UTC)
    return issue


def progress_url(project, suffix=""):
    return f"/api/workspaces/{project.workspace.slug}/projects/{project.id}/daily-progress/{suffix}"


def activity_url(project, user, suffix=""):
    return f"/api/workspaces/{project.workspace.slug}/user-activity/{user.id}/{suffix}"


@pytest.mark.contract
@pytest.mark.django_db
class TestDailyProgress:
    def test_lists_every_day_with_its_counts(self, project, issue, create_user):
        days = client_for(create_user).get(progress_url(project, "?days=7")).json()
        assert len(days) == 7
        assert days[-1]["date"] == timezone.now().astimezone(dt_timezone.utc).date().isoformat()
        assert [d for d in days if d["created"] or d["completed"]] == [{"date": UTC_DAY, "created": 1, "completed": 1}]

    def test_days_follow_the_timezone_of_the_caller(self, project, issue):
        user = make_user(project.workspace, 15, "Asia/Seoul")
        ProjectMember.objects.create(project=project, member=user, workspace=project.workspace, role=15)
        client = client_for(user)
        days = client.get(progress_url(project)).json()
        assert [d["date"] for d in days if d["completed"]] == [SEOUL_DAY]
        assert len(client.get(progress_url(project, f"{SEOUL_DAY}/")).json()["completed"]) == 1
        assert client.get(progress_url(project, f"{UTC_DAY}/")).json() == {"created": [], "completed": []}

    def test_day_detail_keeps_archived_work_items(self, project, issue, create_user):
        Issue.objects.filter(id=issue.id).update(archived_at=timezone.now().date())
        detail = client_for(create_user).get(progress_url(project, f"{UTC_DAY}/")).json()
        assert [(i["name"], i["project_identifier"]) for i in detail["completed"]] == [("Ship it", "DAY")]
        assert detail["completed"][0]["archived_at"] is not None

    def test_restricted_guest_sees_only_their_own_work_items(self, project, issue):
        guest = make_user(project.workspace, 5)
        ProjectMember.objects.create(project=project, member=guest, workspace=project.workspace, role=5)
        client = client_for(guest)
        assert not any(d["created"] or d["completed"] for d in client.get(progress_url(project)).json())
        assert client.get(progress_url(project, f"{UTC_DAY}/")).json() == {"created": [], "completed": []}

    def test_non_member_is_rejected(self, project, issue):
        client = client_for(make_user(project.workspace, 15))
        assert client.get(progress_url(project)).status_code == status.HTTP_403_FORBIDDEN
        assert client.get(progress_url(project, f"{UTC_DAY}/")).status_code == status.HTTP_403_FORBIDDEN

    @pytest.mark.parametrize("suffix", ["?days=0", "?days=366", "?days=abc", "not-a-date/"])
    def test_invalid_input_is_a_400(self, project, create_user, suffix):
        assert client_for(create_user).get(progress_url(project, suffix)).status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.contract
@pytest.mark.django_db
class TestUserActivityGraph:
    def test_counts_match_the_activities_of_the_day(self, project, issue, create_user):
        client = client_for(create_user)
        graph = client.get(activity_url(project, create_user, "graph/")).json()
        assert graph["counts"] == [{"date": UTC_DAY, "count": 1}]
        assert client.get(activity_url(project, create_user, f"?date={UTC_DAY}")).json()["total_results"] == 1
        assert client.get(activity_url(project, create_user, f"?date={SEOUL_DAY}")).json()["total_results"] == 0

    def test_days_follow_the_timezone_of_the_caller(self, project, issue, create_user):
        viewer = make_user(project.workspace, 15, "Asia/Seoul")
        ProjectMember.objects.create(project=project, member=viewer, workspace=project.workspace, role=15)
        client = client_for(viewer)
        graph = client.get(activity_url(project, create_user, "graph/")).json()
        assert graph["counts"] == [{"date": SEOUL_DAY, "count": 1}]
        assert client.get(activity_url(project, create_user, f"?date={SEOUL_DAY}")).json()["total_results"] == 1

    def test_activity_in_projects_the_caller_cannot_see_is_left_out(self, project, issue, create_user):
        client = client_for(make_user(project.workspace, 15))
        assert client.get(activity_url(project, create_user, "graph/")).json()["counts"] == []

    def test_invalid_date_is_a_400(self, project, create_user):
        response = client_for(create_user).get(activity_url(project, create_user, "?date=nope"))
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_outsiders_are_rejected(self, project, create_user):
        outsider = User.objects.create(email="out@plane.so", username="outsider")
        response = client_for(outsider).get(activity_url(project, create_user, "graph/"))
        assert response.status_code == status.HTTP_403_FORBIDDEN
