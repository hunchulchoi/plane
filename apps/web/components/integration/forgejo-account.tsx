/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import useSWR from "swr";
import { Button } from "@makeplane/propel/components/button";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { useTranslation } from "@plane/i18n";
import { ForgejoService } from "@/services/integrations/forgejo.service";
import type { TForgejoAccount } from "@/services/integrations/forgejo.service";
import { ForgejoConnection, ForgejoWebhookSecret } from "./forgejo-connection";

const service = new ForgejoService();

/** One webhook for every repository of a Forgejo user or organization. */
export function ForgejoAccounts({ workspaceSlug }: { workspaceSlug: string }) {
  const { t } = useTranslation();
  const {
    data: accounts,
    error: loadError,
    mutate,
  } = useSWR(["forgejo-accounts", workspaceSlug], () => service.listAccounts(workspaceSlug), {
    refreshInterval: 15000,
  });
  const [url, setUrl] = useState("");
  const [created, setCreated] = useState<TForgejoAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      setCreated(await service.connectAccount(workspaceSlug, url.trim()));
      setUrl("");
      await mutate();
    } catch {
      setError(t("forgejo_integration.connect_account_error"));
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async (id: string) => {
    if (!window.confirm(t("forgejo_integration.confirm_disconnect_account"))) return;
    setBusy(true);
    setError(null);
    try {
      await service.disconnectAccount(workspaceSlug, id);
      if (created?.id === id) setCreated(null);
      await mutate();
    } catch {
      setError(t("forgejo_integration.error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h5 className="text-14 font-medium">{t("forgejo_integration.account_heading")}</h5>
        <p className="text-13 text-secondary">{t("forgejo_integration.account_description")}</p>
      </div>
      {(error || loadError) && (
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
        <div className="min-w-64 flex-1">
          <InputGroup size="md">
            <Input
              size="md"
              type="url"
              aria-label={t("forgejo_integration.account_url")}
              placeholder="https://forgejo.example.com/owner"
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
          label={t("forgejo_integration.connect_account")}
          disabled={busy || !url.trim() || !!created}
          loading={busy}
        />
      </form>
      {created?.secret && (
        <ForgejoWebhookSecret
          instructions={t("forgejo_integration.setup_account")}
          webhookUrl={created.webhook_url}
          secret={created.secret}
          onDone={() => setCreated(null)}
        />
      )}
      {!!accounts?.length && (
        <ul className="flex flex-col gap-3">
          {accounts.map((account) => (
            <ForgejoConnection
              key={account.id}
              url={account.account_url}
              webhookUrl={account.webhook_url}
              lastReceivedAt={account.last_received_at}
              disabled={busy}
              onDisconnect={() => void disconnect(account.id)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
