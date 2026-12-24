# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Forgejo commits and pull requests become links on the work items they mention."""

import hashlib
import hmac
import json
from datetime import timedelta
from uuid import uuid4

import pytest
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from plane.db.models import (
    ForgejoAccount,
    ForgejoRepository,
    Issue,
    IssueLink,
    Project,
    ProjectMember,
    State,
    User,
    Workspace,
    WorkspaceMember,
)
from plane.license.utils.encryption import encrypt_data

SECRET = "webhook-test-secret"
ACCOUNT = "https://git.example.com/acme"
REPO = f"{ACCOUNT}/widgets"
SHA = "a" * 40


@pytest.fixture(autouse=True)
def _clear_throttle():
    cache.clear()
    yield
    cache.clear()


def make_project(workspace, identifier, member=None):
    project = Project.objects.create(name=identifier, identifier=identifier, workspace=workspace)
    if member:
        ProjectMember.objects.create(project=project, member=member, workspace=workspace, role=20)
    return project


def make_issue(project):
    state = State.objects.create(name="Todo", group="unstarted", project=project, workspace=project.workspace)
    return Issue.objects.create(name="Link me", project=project, workspace=project.workspace, state=state)


@pytest.fixture
def web(db, workspace, create_user):
    return make_issue(make_project(workspace, "WEB", create_user))


@pytest.fixture
def ops(db, workspace, create_user):
    return make_issue(make_project(workspace, "OPS", create_user))


@pytest.fixture
def account(db, workspace, create_user):
    return ForgejoAccount.objects.create(
        workspace=workspace, account_url=ACCOUNT, secret=encrypt_data(SECRET), connected_by=create_user
    )


def key(issue):
    return f"{issue.project.identifier}-{issue.sequence_id}"


def push(*messages, url=REPO):
    commits = [{"id": f"{index:x}" * 40, "message": message} for index, message in enumerate(messages, start=10)]
    return {"ref": "refs/heads/main", "commits": commits, "repository": {"html_url": url}}


def pull_request(title, updated_at="2026-12-01T00:00:00Z", **fields):
    pr = {"number": 7, "title": title, "body": None, "state": "open", "merged": False, "updated_at": updated_at}
    return {"number": 7, "pull_request": {**pr, **fields}, "repository": {"html_url": REPO}}


def deliver(connection, payload, event="push", secret=SECRET, delivery=None):
    body = json.dumps(payload).encode()
    path = "accounts/" if isinstance(connection, ForgejoAccount) else ""
    return APIClient().post(
        f"/api/integrations/forgejo/{path}{connection.id}/webhook/",
        data=body,
        content_type="application/json",
        HTTP_X_FORGEJO_SIGNATURE=hmac.new(secret.encode(), body, hashlib.sha256).hexdigest(),
        HTTP_X_FORGEJO_EVENT=event,
        HTTP_X_FORGEJO_DELIVERY=delivery or uuid4().hex,
    )


@pytest.mark.contract
@pytest.mark.django_db
class TestAccountWebhook:
    def test_the_key_selects_the_project(self, account, web, ops):
        response = deliver(account, push(f"fix: login\n\nRefs: {key(web)}", f"{key(ops).lower()} and {key(web)}"))
        assert response.status_code == 200
        assert response.json() == {"linked": 3}
        assert set(IssueLink.objects.filter(issue=web).values_list("url", flat=True)) == {
            f"{REPO}/commit/{SHA}",
            f"{REPO}/commit/{'b' * 40}",
        }
        link = IssueLink.objects.get(issue=ops)
        assert link.project_id == ops.project_id
        assert link.metadata["provider"] == "forgejo"
        assert link.metadata["forgejo_account_id"] == str(account.id)
        account.refresh_from_db()
        assert account.last_received_at is not None

    def test_every_repository_of_the_account_is_covered(self, account, web):
        for name in ("widgets", "brand-new.repo"):
            assert deliver(account, push(key(web), url=f"{ACCOUNT}/{name}")).json() == {"linked": 1}
        assert deliver(account, push(key(web), url="https://git.example.com/ACME/other")).status_code == 200

    @pytest.mark.parametrize(
        "url",
        [
            "https://git.example.com/other/widgets",
            "https://git.example.com/acme-evil/widgets",
            "https://evil.example.com/acme/widgets",
            "https://git.example.com/acme",
            "https://git.example.com/other/../acme/widgets",
            None,
        ],
    )
    def test_other_accounts_are_rejected(self, account, web, url):
        assert deliver(account, push(key(web), url=url)).status_code == 400
        assert not IssueLink.objects.filter(issue=web).exists()

    def test_unknown_and_partial_keys_are_not_linked(self, account, web):
        text = f"NOPE-1 X{key(web)} {key(web)}9 UTF-8 {key(web)}-rc"
        assert deliver(account, push(text)).json() == {"linked": 0}

    def test_only_projects_of_the_connecting_user(self, account, workspace):
        private = make_issue(make_project(workspace, "PRIV"))
        assert deliver(account, push(key(private))).json() == {"linked": 0}
        assert not IssueLink.objects.filter(issue=private).exists()

    def test_other_workspaces_and_archived_projects_are_untouched(self, account, web, create_user):
        elsewhere = Workspace.objects.create(name="Else", slug="elsewhere", owner=create_user)
        other = make_issue(make_project(elsewhere, "ELSE", create_user))
        Project.objects.filter(id=web.project_id).update(archived_at=timezone.now().date())
        assert deliver(account, push(f"{key(other)} {key(web)}")).json() == {"linked": 0}

    def test_pull_request_status_updates_the_same_link(self, account, web):
        deliver(account, pull_request(key(web)), event="pull_request")
        merged = pull_request("Renamed", updated_at="2026-12-02T00:00:00Z", state="closed", merged=True)
        assert deliver(account, merged, event="pull_request").json() == {"linked": 1}
        deliver(account, pull_request(key(web)), event="pull_request")  # arrives late
        link = IssueLink.objects.get(issue=web)
        assert link.url == f"{REPO}/pulls/7"
        assert link.title == "Forgejo PR #7 [merged]: Renamed"

    def test_redelivery_and_signature(self, account, web):
        assert deliver(account, push(key(web)), secret="wrong").status_code == 403
        assert not IssueLink.objects.filter(issue=web).exists()
        deliver(account, push(key(web)), delivery="same")
        assert deliver(account, push(key(web)), delivery="same").json() == {"duplicate": True}

    def test_old_receipts_are_removed(self, account, web):
        deliver(account, push(key(web)), delivery="old")
        account.deliveries.update(created_at=timezone.now() - timedelta(days=31))
        deliver(account, push(key(web)), delivery="new")
        assert list(account.deliveries.values_list("delivery_id", flat=True)) == ["new"]

    def test_other_events_are_ignored(self, account):
        assert deliver(account, push("x"), event="issues").json() == {"ignored": True}


@pytest.mark.contract
@pytest.mark.django_db
class TestRepositoryWebhook:
    @pytest.fixture
    def repository(self, web):
        return ForgejoRepository.objects.create(project=web.project, repository_url=REPO, secret=encrypt_data(SECRET))

    def test_links_only_the_mapped_project(self, repository, web, ops):
        assert deliver(repository, push(f"{key(web)} {key(ops)}")).json() == {"linked": 1}
        link = IssueLink.objects.get(issue=web)
        assert link.metadata["forgejo_repository_id"] == str(repository.id)
        assert not IssueLink.objects.filter(issue=ops).exists()

    def test_other_repository_and_bad_signature(self, repository, web):
        assert deliver(repository, push(key(web), url=f"{ACCOUNT}/other")).status_code == 400
        assert deliver(repository, push(key(web)), secret="wrong").status_code == 403

    def test_both_connections_share_one_link(self, repository, account, web):
        deliver(repository, push(key(web)))
        deliver(account, push(key(web)))
        assert IssueLink.objects.filter(issue=web).count() == 1

    def test_account_webhook_does_not_accept_a_repository_id(self, repository, web):
        response = APIClient().post(f"/api/integrations/forgejo/accounts/{repository.id}/webhook/", {}, format="json")
        assert response.status_code == 404


@pytest.mark.contract
@pytest.mark.django_db
class TestConnectAccount:
    def url(self, workspace, suffix=""):
        return f"/api/workspaces/{workspace.slug}/forgejo-accounts/{suffix}"

    def test_connect_list_and_disconnect(self, session_client, workspace, create_user):
        response = session_client.post(self.url(workspace), {"account_url": f"{ACCOUNT}/"}, format="json")
        assert response.status_code == 201
        data = response.json()
        assert data["account_url"] == ACCOUNT
        assert data["webhook_url"].endswith(f"/api/integrations/forgejo/accounts/{data['id']}/webhook/")
        account = ForgejoAccount.objects.get()
        assert account.connected_by == create_user
        assert data["secret"] not in account.secret
        assert "secret" not in session_client.get(self.url(workspace)).json()[0]
        again = session_client.post(
            self.url(workspace), {"account_url": ACCOUNT.replace("acme", "Acme")}, format="json"
        )
        assert again.status_code == 409
        assert session_client.delete(self.url(workspace, f"{account.id}/")).status_code == 204
        assert not ForgejoAccount.objects.exists()

    @pytest.mark.parametrize("value", ["http://git.example.com/acme", REPO, "https://git.example.com", "acme", ""])
    def test_invalid_urls(self, session_client, workspace, value):
        assert session_client.post(self.url(workspace), {"account_url": value}, format="json").status_code == 400

    def test_members_cannot_manage(self, workspace, account):
        member = User.objects.create(email="m@plane.so", username="m")
        WorkspaceMember.objects.create(workspace=workspace, member=member, role=15)
        client = APIClient()
        client.force_authenticate(member)
        assert client.get(self.url(workspace)).status_code == 403
        assert client.post(self.url(workspace), {"account_url": ACCOUNT}, format="json").status_code == 403
        assert client.delete(self.url(workspace, f"{account.id}/")).status_code == 403
        assert ForgejoAccount.objects.exists()
