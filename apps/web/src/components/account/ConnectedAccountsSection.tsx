"use client";

import { Button, GoogleLogo, MenuItem, Text } from "@automark/ui";
import { LinkSlashIcon } from "@heroicons/react/24/outline";
import { useConnectedAccounts } from "../../hooks/useConnectedAccounts";
import { useConnectGoogle } from "../../hooks/useConnectGoogle";
import { useDisconnectGoogle } from "../../hooks/useDisconnectGoogle";
import { ListHint, useListHint, type ListHintHandle } from "../ListHint";
import { RowActionsMenu } from "../RowActionsMenu";
import { StatusDot, type StatusDisplay } from "../StatusDot";
import { AccountSection } from "./AccountSection";

const GOOGLE_NAME = "Google";

type GoogleView = "connected" | "disconnected" | "error" | "pending";

type GoogleLoadedView = Extract<GoogleView, "connected" | "disconnected">;

const STATUS_DISPLAYS: Readonly<Record<GoogleLoadedView, StatusDisplay>> = {
  connected: { label: "Connected", tone: "success" },
  disconnected: { label: "Not connected", tone: "neutral" },
};

function googleView(accounts: ReturnType<typeof useConnectedAccounts>): GoogleView {
  if (accounts.isPending) {
    return "pending";
  }

  if (accounts.isError) {
    return "error";
  }

  return accounts.data.googleConnected ? "connected" : "disconnected";
}

interface GoogleStatusProps {
  view: GoogleView;
}

function GoogleStatus({ view }: Readonly<GoogleStatusProps>) {
  switch (view) {
    case "pending":
      return <span aria-hidden="true" className="skeleton size-2 rounded-full" />;
    case "error":
      return null;
    case "connected":
    case "disconnected":
      return <StatusDot display={STATUS_DISPLAYS[view]} />;
  }
}

interface GoogleActionProps {
  actionHint: ListHintHandle;
  view: GoogleView;
}

function GoogleAction({ actionHint, view }: Readonly<GoogleActionProps>) {
  const { connect, isConnecting } = useConnectGoogle();
  const disconnect = useDisconnectGoogle();

  switch (view) {
    case "error":
      return <Text className="m-0 shrink-0 text-sm text-danger-ink">Couldn&apos;t load</Text>;
    case "connected":
      return (
        <RowActionsMenu actionHint={actionHint} busy={disconnect.isPending} name={GOOGLE_NAME}>
          {(choose) => (
            <MenuItem onClick={choose(() => disconnect.mutate())} tone="danger">
              <LinkSlashIcon className="size-4" />
              Disconnect
            </MenuItem>
          )}
        </RowActionsMenu>
      );
    case "pending":
    case "disconnected":
      return (
        <Button
          className="shrink-0"
          color="neutral"
          disabled={view === "pending" || isConnecting}
          onClick={() => void connect()}
          size="sm"
          variant="outline"
        >
          {isConnecting ? "Connecting…" : "Connect"}
        </Button>
      );
  }
}

export function ConnectedAccountsSection() {
  const accounts = useConnectedAccounts();
  const actionHint = useListHint();
  const view = googleView(accounts);

  return (
    <AccountSection description="Other ways to sign in to your account." title="Connected accounts">
      <ul className="flex flex-col divide-y divide-border rounded-xl bg-bg-elevated inset-ring inset-ring-border">
        <li className="flex items-center gap-2.5 px-3 py-2.5">
          <GoogleLogo className="size-5 shrink-0 text-fg" />

          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Text className="m-0 truncate text-sm font-medium text-fg">{GOOGLE_NAME}</Text>
            <GoogleStatus view={view} />
          </div>

          <GoogleAction actionHint={actionHint} view={view} />
        </li>
      </ul>

      <ListHint handle={actionHint} />
    </AccountSection>
  );
}
