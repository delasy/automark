"use client";

import { LinkSlashIcon } from "@heroicons/react/24/outline";
import { Button, cn, GoogleLogo, MenuItem, Text } from "@huglead/ui";
import { useRef } from "react";
import {
  useConnectedAccounts,
  type ConnectedAccountsState,
} from "../../hooks/useConnectedAccounts";
import { useConnectGoogle } from "../../hooks/useConnectGoogle";
import { useDisconnectGoogle } from "../../hooks/useDisconnectGoogle";
import { ListHint, useListHint, type ListHintHandle } from "../ListHint";
import { LoadErrorNote } from "../LoadErrorNote";
import { RowActionsMenu } from "../RowActionsMenu";
import { StatusDot, type StatusDisplay } from "../StatusDot";
import { AccountSection } from "./AccountSection";

const GOOGLE_NAME = "Google";

type GoogleLoadedView = "connected" | "disconnected";

type GoogleView = GoogleLoadedView | "pending";

const STATUS_DISPLAYS: Readonly<Record<GoogleLoadedView, StatusDisplay>> = {
  connected: { label: "Connected", tone: "success" },
  disconnected: { label: "Not connected", tone: "neutral" },
};

function googleView(accounts: ConnectedAccountsState | undefined): GoogleView {
  if (accounts === undefined) {
    return "pending";
  }

  return accounts.googleConnected ? "connected" : "disconnected";
}

interface GoogleStatusProps {
  view: GoogleView;
}

function GoogleStatus({ view }: Readonly<GoogleStatusProps>) {
  switch (view) {
    case "pending":
      return <span aria-hidden="true" className="skeleton h-3 w-20 rounded-chip" />;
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
  const connectRef = useRef<HTMLButtonElement>(null);

  const focusConnect = () => {
    if (document.activeElement === document.body) {
      connectRef.current?.focus({ preventScroll: true });
    }
  };

  switch (view) {
    case "connected":
      return (
        <RowActionsMenu actionHint={actionHint} busy={disconnect.isPending} name={GOOGLE_NAME}>
          {(choose) => (
            <MenuItem
              onClick={choose(() => disconnect.mutate(undefined, { onSuccess: focusConnect }))}
              tone="danger"
            >
              <LinkSlashIcon />
              Disconnect
            </MenuItem>
          )}
        </RowActionsMenu>
      );
    case "pending":
      return <span aria-hidden="true" className="skeleton h-8 w-18 shrink-0 rounded-control-sm" />;
    case "disconnected":
      return (
        <Button
          className="shrink-0"
          color="neutral"
          disabled={isConnecting}
          onClick={() => void connect()}
          ref={connectRef}
          size="sm"
          variant="outline"
        >
          {isConnecting ? "Connecting…" : "Connect"}
        </Button>
      );
  }
}

interface GoogleAccountRowProps {
  view: GoogleView;
}

function GoogleAccountRow({ view }: Readonly<GoogleAccountRowProps>) {
  const actionHint = useListHint();

  return (
    <>
      <ul>
        <li className="flex items-center gap-3 sm:gap-3.25">
          <span
            className={cn(
              "flex size-9.5 shrink-0 items-center justify-center rounded-note inset-ring",
              "inset-ring-border",
            )}
          >
            <GoogleLogo className="size-4.75 text-fg-soft" />
          </span>

          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 sm:gap-x-3.25">
            <Text className="text-row/5 font-medium">{GOOGLE_NAME}</Text>
            <GoogleStatus view={view} />
          </div>

          <GoogleAction actionHint={actionHint} view={view} />
        </li>
      </ul>

      <ListHint handle={actionHint} />
    </>
  );
}

export function ConnectedAccountsSection() {
  const accounts = useConnectedAccounts();

  return (
    <AccountSection description="Other ways to sign in to your account." title="Connected accounts">
      {accounts.isError ? (
        <LoadErrorNote>
          We couldn&apos;t load your connected accounts. Try refreshing the page.
        </LoadErrorNote>
      ) : (
        <GoogleAccountRow view={googleView(accounts.data)} />
      )}
    </AccountSection>
  );
}
