/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useState } from "react";
import useSWR from "swr";
import { Button } from "@makeplane/propel/components/button";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { useTranslation } from "@plane/i18n";
import { ForgejoService } from "@/services/integrations/forgejo.service";
import type { TForgejoRepository } from "@/services/integrations/forgejo.service";
import { ProjectService } from "@/services/project";
import { ForgejoAccounts } from "./forgejo-account";
import { ForgejoConnection, ForgejoWebhookSecret } from "./forgejo-connection";

const service = new ForgejoService();
const projectService = new ProjectService();

export function ForgejoIntegration({ workspaceSlug }: { workspaceSlug: string }) {
  const { t } = useTranslation();
  const {
    data: repositories,
    error: loadError,
    mutate,
  } = useSWR(["forgejo-repositories", workspaceSlug], () => service.list(workspaceSlug), { refreshInterval: 15000 });
  const { data: projects, error: projectError } = useSWR(["forgejo-projects", workspaceSlug], () =>
    projectService.getProjectsLite(workspaceSlug)
  );
  const [projectId, setProjectId] = useState("");
  const [url, setUrl] = useState("");
  const [created, setCreated] = useState<TForgejoRepository | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await service.connect(workspaceSlug, projectId, url.trim());
      setCreated(result);
      setUrl("");
      await mutate();
    } catch {
      setError(t("forgejo_integration.connect_error"));
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async (id: string) => {
    if (!window.confirm(t("forgejo_integration.confirm_disconnect"))) return;
    setBusy(true);
    setError(null);
    try {
      await service.disconnect(workspaceSlug, id);
      if (created?.id === id) setCreated(null);
      await mutate();
    } catch {
      setError(t("forgejo_integration.error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-4 border-b border-subtle py-6" aria-labelledby="forgejo-heading">
      <h4 id="forgejo-heading" className="text-16 font-semibold">
        {/* i18n-ignore: product name */}
        Forgejo
      </h4>
      <ForgejoAccounts workspaceSlug={workspaceSlug} />
      <div className="flex flex-col gap-1 pt-2">
        <h5 className="text-14 font-medium">{t("forgejo_integration.repository_heading")}</h5>
        <p className="text-13 text-secondary">{t("forgejo_integration.description")}</p>
      </div>
      {(error || loadError || projectError) && (
        <p role="alert" className="text-13 text-danger-primary">
          {error ?? t("forgejo_integration.error")}
        </p>
      )}
      <form
        className="flex max-w-2xl flex-wrap items-center gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void connect();
        }}
      >
        <select
          aria-label={t("forgejo_integration.project")}
          className="rounded-md border border-subtle bg-surface-1 px-3 py-2 text-13"
          value={projectId}
          disabled={busy || !projects}
          required
          onChange={(event) => setProjectId(event.target.value)}
        >
          <option value="">{t("forgejo_integration.project")}</option>
          {projects
            ?.filter((project) => project.member_role != null && !project.archived_at)
            .map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
        </select>
        <div className="min-w-64 flex-1">
          <InputGroup size="md">
            <Input
              size="md"
              type="url"
              aria-label={t("forgejo_integration.repository")}
              placeholder="https://forgejo.example.com/owner/repo"
              value={url}
              required
              disabled={busy}
              maxLength={500}
              onChange={(event) => setUrl(event.target.value)}
            />
          </InputGroup>
        </div>
        <Button
          type="submit"
          size="md"
          stretch="auto"
          variant="primary"
          label={t("forgejo_integration.connect")}
          disabled={busy || !projectId || !url.trim() || !!created}
          loading={busy}
        />
      </form>
      {created?.secret && (
        <ForgejoWebhookSecret
          instructions={t("forgejo_integration.setup")}
          webhookUrl={created.webhook_url}
          secret={created.secret}
          onDone={() => setCreated(null)}
        />
      )}
      {!repositories && !loadError && <p className="text-13">{t("integrations.loading")}</p>}
      {repositories?.length === 0 && <p className="text-13 text-secondary">{t("forgejo_integration.empty")}</p>}
      <ul className="flex flex-col gap-3">
        {repositories?.map((repo) => (
          <ForgejoConnection
            key={repo.id}
            title={repo.project_name}
            url={repo.repository_url}
            webhookUrl={repo.webhook_url}
            lastReceivedAt={repo.last_received_at}
            disabled={busy}
            onDisconnect={() => void disconnect(repo.id)}
          />
        ))}
      </ul>
    </section>
  );
}
