# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only

import hashlib
import hmac
import json
import re
import secrets
from datetime import timedelta
from urllib.parse import urlsplit

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.throttling import SimpleRateThrottle

from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import ForgejoAccount, ForgejoRepository, Issue, IssueLink, Project, Workspace
from plane.license.utils.encryption import decrypt_data, encrypt_data


# Forgejo retries are manual and recent, older receipts are not needed
ACCOUNT_DELIVERY_RETENTION = timedelta(days=30)


def canonical_url(value, segments, message):
    """HTTPS URL with exactly this many path segments. No outbound requests or API tokens."""
    if not isinstance(value, str) or len(value) > 500:
        raise serializers.ValidationError(message)
    try:
        parts = urlsplit(value.strip().rstrip("/"))
        if (
            parts.scheme != "https"
            or not parts.hostname
            or parts.username
            or parts.password
            or parts.query
            or parts.fragment
            or not re.fullmatch(rf"(?:/[A-Za-z0-9_.-]+){{{segments}}}", parts.path)
            or any(segment in (".", "..") for segment in parts.path.split("/")[1:])
        ):
            raise ValueError
        # Accessing port validates malformed/non-numeric ports, too.
        port = parts.port
    except ValueError as exc:
        raise serializers.ValidationError(message) from exc
    host = parts.hostname.lower()
    if ":" in host:
        host = f"[{host}]"
    return f"https://{host}{f':{port}' if port and port != 443 else ''}{parts.path}"


def repository_url(value):
    url = canonical_url(value, 2, "Enter an HTTPS repository URL (https://host/owner/repo).").removesuffix(".git")
    if url.endswith("/"):
        raise serializers.ValidationError("Enter a repository name.")
    return url


def account_url(value):
    return canonical_url(value, 1, "Enter an HTTPS account URL (https://host/owner).")


class RepositoryInput(serializers.Serializer):
    project_id = serializers.UUIDField()
    repository_url = serializers.CharField(max_length=500)

    def validate_repository_url(self, value):
        return repository_url(value)


class AccountInput(serializers.Serializer):
    account_url = serializers.CharField(max_length=500)

    def validate_account_url(self, value):
        return account_url(value)


def representation(repo, secret=None):
    result = {
        "id": str(repo.id),
        "project_id": str(repo.project_id),
        "project_name": repo.project.name,
        "repository_url": repo.repository_url,
        "webhook_url": f"{settings.WEB_URL.rstrip('/')}/api/integrations/forgejo/{repo.id}/webhook/",
        "last_received_at": repo.last_received_at,
    }
    if secret:
        result["secret"] = secret
    return result


class ForgejoRepositoryEndpoint(BaseAPIView):
    http_method_names = ["get", "post", "head", "options"]

    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def get(self, request, slug):
        repos = (
            ForgejoRepository.objects.filter(
                project__workspace__slug=slug,
                project__deleted_at__isnull=True,
                project__project_projectmember__member=request.user,
                project__project_projectmember__is_active=True,
                project__project_projectmember__deleted_at__isnull=True,
            )
            .select_related("project")
            .distinct()
        )
        return Response([representation(repo) for repo in repos])

    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def post(self, request, slug):
        serializer = RepositoryInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        project = get_object_or_404(
            Project.objects.filter(
                workspace__slug=slug,
                archived_at__isnull=True,
                project_projectmember__member=request.user,
                project_projectmember__is_active=True,
                project_projectmember__deleted_at__isnull=True,
            ).distinct(),
            id=serializer.validated_data["project_id"],
        )
        secret = secrets.token_hex(32)
        encrypted = encrypt_data(secret)
        if not encrypted:
            return Response({"error": "Could not secure webhook secret."}, status=503)
        try:
            with transaction.atomic():
                repo = ForgejoRepository.objects.create(
                    project=project, repository_url=serializer.validated_data["repository_url"], secret=encrypted
                )
        except IntegrityError:
            return Response({"error": "This repository is already connected to the project."}, status=409)
        return Response(representation(repo, secret), status=201, headers={"Cache-Control": "no-store"})


class ForgejoRepositoryDetailEndpoint(BaseAPIView):
    http_method_names = ["delete", "options"]

    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def delete(self, request, slug, pk):
        repo = get_object_or_404(
            ForgejoRepository,
            pk=pk,
            project__workspace__slug=slug,
            project__deleted_at__isnull=True,
            project__project_projectmember__member=request.user,
            project__project_projectmember__is_active=True,
            project__project_projectmember__deleted_at__isnull=True,
        )
        repo.delete()
        return Response(status=204)


def account_representation(account, secret=None):
    result = {
        "id": str(account.id),
        "account_url": account.account_url,
        "webhook_url": f"{settings.WEB_URL.rstrip('/')}/api/integrations/forgejo/accounts/{account.id}/webhook/",
        "last_received_at": account.last_received_at,
    }
    if secret:
        result["secret"] = secret
    return result


class ForgejoAccountEndpoint(BaseAPIView):
    http_method_names = ["get", "post", "head", "options"]

    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def get(self, request, slug):
        accounts = ForgejoAccount.objects.filter(workspace__slug=slug)
        return Response([account_representation(account) for account in accounts])

    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def post(self, request, slug):
        serializer = AccountInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        url = serializer.validated_data["account_url"]
        workspace = get_object_or_404(Workspace, slug=slug)
        duplicate = Response({"error": "This account is already connected to the workspace."}, status=409)
        # Forgejo account names are case insensitive, the unique constraint is not
        if workspace.forgejo_accounts.filter(account_url__iexact=url).exists():
            return duplicate
        secret = secrets.token_hex(32)
        encrypted = encrypt_data(secret)
        if not encrypted:
            return Response({"error": "Could not secure webhook secret."}, status=503)
        try:
            with transaction.atomic():
                account = ForgejoAccount.objects.create(
                    workspace=workspace, account_url=url, secret=encrypted, connected_by=request.user
                )
        except IntegrityError:
            return duplicate
        return Response(account_representation(account, secret), status=201, headers={"Cache-Control": "no-store"})


class ForgejoAccountDetailEndpoint(BaseAPIView):
    http_method_names = ["delete", "options"]

    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def delete(self, request, slug, pk):
        get_object_or_404(ForgejoAccount, pk=pk, workspace__slug=slug).delete()
        return Response(status=204)


def source_timestamp(value):
    if not isinstance(value, str):
        return None
    try:
        timestamp = parse_datetime(value)
    except ValueError:
        return None
    return timestamp if timestamp is not None and timezone.is_aware(timestamp) else None


def event_links(payload, event, base_url):
    """Derive link URLs from the verified repository URL, never from other payload URLs."""
    if event == "push":
        commits = payload.get("commits", [])
        if not isinstance(commits, list) or len(commits) > 2000:
            raise serializers.ValidationError("Invalid commits list (maximum 2000).")
        for commit in commits:
            if not isinstance(commit, dict):
                raise serializers.ValidationError("Invalid commit.")
            sha, message = commit.get("id"), commit.get("message", "")
            if not isinstance(sha, str) or not re.fullmatch(r"(?:[a-fA-F0-9]{40}|[a-fA-F0-9]{64})", sha):
                raise serializers.ValidationError("Invalid commit ID.")
            if not isinstance(message, str):
                raise serializers.ValidationError("Invalid commit message.")
            title = f"Forgejo commit {sha[:8]}: {message.splitlines()[0] if message else ''}"
            yield message, f"{base_url}/commit/{sha}", title, {"kind": "commit", "sha": sha}
    elif event == "pull_request":
        pr = payload.get("pull_request")
        if not isinstance(pr, dict):
            raise serializers.ValidationError("Invalid pull request.")
        number = pr.get("number") or payload.get("number")
        title, body = pr.get("title", ""), pr.get("body") or ""
        if type(number) is not int or number < 1 or not isinstance(title, str) or not isinstance(body, str):
            raise serializers.ValidationError("Invalid pull request fields.")
        state = "merged" if pr.get("merged") is True else pr.get("state", "open")
        if state not in ("open", "closed", "merged"):
            raise serializers.ValidationError("Invalid pull request state.")
        updated_at = pr.get("updated_at")
        if updated_at is not None and source_timestamp(updated_at) is None:
            raise serializers.ValidationError("Invalid pull request update timestamp.")
        yield (
            f"{title}\n{body}",
            f"{base_url}/pulls/{number}",
            f"Forgejo PR #{number} [{state}]: {title}",
            {"kind": "pull_request", "number": number, "state": state, "source_updated_at": updated_at},
        )


class ForgejoWebhookThrottle(SimpleRateThrottle):
    scope = "forgejo_webhook"
    rate = "120/minute"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": f"{view.kwargs['pk']}:{self.get_ident(request)}"}


def link_work_items(items, projects, source):
    """Add or update a link on every work item of these projects that an item mentions."""
    by_identifier = {project.identifier.upper(): project.id for project in projects}
    if not by_identifier:
        return 0
    identifiers = "|".join(re.escape(identifier) for identifier in by_identifier)
    pattern = re.compile(rf"(?<![\w-])({identifiers})-([1-9][0-9]{{0,17}})(?![\w-])", re.IGNORECASE)
    linked = 0
    for text, url, title, metadata in items:
        mentioned = {(by_identifier[key.upper()], int(sequence)) for key, sequence in pattern.findall(text)}
        # Existing PR links also receive close/merge updates if its text changed.
        wanted = Q(
            id__in=IssueLink.objects.filter(
                project_id__in=by_identifier.values(), url=url, metadata__provider="forgejo"
            ).values("issue_id")
        )
        for project_id, sequence_id in mentioned:
            wanted |= Q(project_id=project_id, sequence_id=sequence_id)
        # Locked, as a repository and an account connection can receive the same event at once
        issues = Issue.issue_objects.select_for_update(of=("self",)).filter(
            wanted, project_id__in=by_identifier.values()
        )
        for issue in issues.order_by("id"):
            link = IssueLink.objects.filter(issue=issue, url=url).first()
            fields = {"title": title[:255], "metadata": {"provider": "forgejo", **source, **metadata}}
            if link is None:
                IssueLink.objects.create(project_id=issue.project_id, issue=issue, url=url, **fields)
            elif isinstance(link.metadata, dict) and link.metadata.get("provider") == "forgejo":
                previous_time = source_timestamp(link.metadata.get("source_updated_at"))
                next_time = source_timestamp(metadata.get("source_updated_at"))
                if previous_time and (not next_time or previous_time > next_time):
                    continue
                for key, value in fields.items():
                    setattr(link, key, value)
                link.save(update_fields=["title", "metadata", "updated_at"])
            else:
                continue
            linked += 1
    return linked


class ForgejoWebhookBase(APIView):
    """Verifies a signed event once, then links it. Subclasses decide what the connection covers."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ForgejoWebhookThrottle]

    def get_connection(self, pk):
        """The connection, locked to serialize retries and link updates."""
        raise NotImplementedError

    def covers(self, connection, url):
        raise NotImplementedError

    def get_projects(self, connection):
        raise NotImplementedError

    def get_source(self, connection):
        raise NotImplementedError

    def post(self, request, pk):
        # Read raw bytes before DRF parsing: signatures cover the exact body.
        if len(request.body) > 2 * 1024 * 1024:
            return Response({"error": "Payload too large."}, status=413)
        with transaction.atomic():
            connection = self.get_connection(pk)
            secret = decrypt_data(connection.secret)
            signature = request.headers.get("X-Forgejo-Signature") or request.headers.get("X-Gitea-Signature", "")
            expected = hmac.new(secret.encode(), request.body, hashlib.sha256).hexdigest()
            if (
                not secret
                or not re.fullmatch(r"[a-fA-F0-9]{64}", signature)
                or not hmac.compare_digest(expected, signature.lower())
            ):
                return Response({"error": "Invalid webhook signature."}, status=403)
            try:
                payload = json.loads(request.body)
            except (ValueError, UnicodeDecodeError):
                return Response({"error": "Invalid JSON."}, status=400)
            if not isinstance(payload, dict):
                return Response({"error": "Expected a JSON object."}, status=400)
            event = request.headers.get("X-Forgejo-Event") or request.headers.get("X-Gitea-Event")
            repository = payload.get("repository")
            url = repository_url(repository.get("html_url")) if isinstance(repository, dict) else None
            if url is None or not self.covers(connection, url):
                return Response({"error": "Repository does not match this connection."}, status=400)
            if event not in ("push", "pull_request", "ping"):
                return Response({"ignored": True})
            delivery = request.headers.get("X-Forgejo-Delivery") or request.headers.get("X-Gitea-Delivery")
            delivery = delivery or hashlib.sha256(request.body).hexdigest()
            if len(delivery) > 128:
                return Response({"error": "Invalid delivery ID."}, status=400)
            if connection.deliveries.filter(delivery_id=delivery).exists():
                return Response({"duplicate": True})
            # Validate all items before creating any links.
            items = list(event_links(payload, event, url))
            linked = link_work_items(items, self.get_projects(connection), self.get_source(connection))
            connection.deliveries.create(delivery_id=delivery)
            connection.last_received_at = timezone.now()
            connection.save(update_fields=["last_received_at"])
            return Response({"linked": linked})


class ForgejoWebhookEndpoint(ForgejoWebhookBase):
    def get_connection(self, pk):
        return get_object_or_404(
            ForgejoRepository.objects.select_for_update(of=("self",)).select_related("project"),
            pk=pk,
            project__deleted_at__isnull=True,
            project__archived_at__isnull=True,
            project__workspace__deleted_at__isnull=True,
        )

    def covers(self, connection, url):
        return url == connection.repository_url

    def get_projects(self, connection):
        return [connection.project]

    def get_source(self, connection):
        return {"forgejo_repository_id": str(connection.id)}


class ForgejoAccountWebhookEndpoint(ForgejoWebhookBase):
    def get_connection(self, pk):
        account = get_object_or_404(
            ForgejoAccount.objects.select_for_update(of=("self",)), pk=pk, workspace__deleted_at__isnull=True
        )
        account.deliveries.filter(created_at__lt=timezone.now() - ACCOUNT_DELIVERY_RETENTION).delete()
        return account

    def covers(self, connection, url):
        return url.rsplit("/", 1)[0].lower() == connection.account_url.lower()

    def get_projects(self, connection):
        return Project.objects.filter(
            workspace_id=connection.workspace_id,
            archived_at__isnull=True,
            project_projectmember__member_id=connection.connected_by_id,
            project_projectmember__is_active=True,
            project_projectmember__deleted_at__isnull=True,
        ).distinct()

    def get_source(self, connection):
        return {"forgejo_account_id": str(connection.id)}
