/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Button } from "@makeplane/propel/components/button";
import { useTranslation } from "@plane/i18n";

type TWebhookSecretProps = {
  instructions: string;
  webhookUrl: string;
  secret: string;
  onDone: () => void;
};

/** The webhook URL and secret of a new connection. The secret cannot be shown again. */
export function ForgejoWebhookSecret({ instructions, webhookUrl, secret, onDone }: TWebhookSecretProps) {
  const { t } = useTranslation();
  const values = [
    { label: t("forgejo_integration.webhook_url"), value: webhookUrl },
    { label: t("forgejo_integration.secret"), value: secret },
  ];

  return (
    <div role="status" className="flex max-w-2xl flex-col gap-3 rounded-md border border-subtle p-4">
      <p className="text-13">{instructions}</p>
      {values.map(({ label, value }) => (
        <label key={label} className="text-13">
          {label}
          <input
            className="mt-1 block w-full rounded border border-subtle bg-surface-1 p-2"
            readOnly
            value={value}
            onFocus={(event) => event.target.select()}
          />
        </label>
      ))}
      <p className="text-13 text-secondary">{t("forgejo_integration.secret_notice")}</p>
      <Button size="sm" stretch="auto" variant="secondary" label={t("forgejo_integration.done")} onClick={onDone} />
    </div>
  );
}

type TConnectionProps = {
  title?: string;
  url: string;
  webhookUrl: string;
  lastReceivedAt: string | null;
  disabled: boolean;
  onDisconnect: () => void;
};

export function ForgejoConnection(props: TConnectionProps) {
  const { title, url, webhookUrl, lastReceivedAt, disabled, onDisconnect } = props;
  const { t } = useTranslation();

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-subtle p-3">
      <div className="min-w-0 text-13">
        {title && <p className="font-medium">{title}</p>}
        <a className="break-all text-accent-primary" href={url} target="_blank" rel="noopener noreferrer">
          {url}
        </a>
        <p className="break-all text-secondary">
          {t("forgejo_integration.webhook_url")}: {webhookUrl}
        </p>
        <p className="text-secondary">
          {t("forgejo_integration.last_received")}:{" "}
          {lastReceivedAt ? new Date(lastReceivedAt).toLocaleString() : t("forgejo_integration.waiting")}
        </p>
      </div>
      <Button
        size="sm"
        stretch="auto"
        variant="secondary"
        label={t("forgejo_integration.disconnect")}
        disabled={disabled}
        onClick={onDisconnect}
      />
    </li>
  );
}
