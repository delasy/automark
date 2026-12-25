"use client";

import { ChevronDownIcon, ClipboardDocumentIcon } from "@heroicons/react/24/outline";
import { routes, time } from "@huglead/shared/constants";
import {
  Button,
  cn,
  MenuItem,
  MenuPanel,
  type MenuPanelSide,
  prefersReducedMotion,
  Text,
} from "@huglead/ui";
import {
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { type CopyOutcome, useCopyText } from "../../hooks/useCopyText";
import { useIsHydrated } from "../../hooks/useIsHydrated";
import { useMenu } from "../../hooks/useMenu";
import { menuPlacement, menuRowAfterKey } from "../../lib/menu-placement";

interface ConnectMenuRow {
  href: string;
  logo: ReactNode;
  name: string;
}

/** What the button lies on. At night its shadow is darker and its focus ring white. */
export type ConnectMenuSurface = "light" | "night";

interface ConnectMenuButtonProps {
  children: ReactNode;
  className?: string;
  prompt: string;
  rows: readonly ConnectMenuRow[];
  surface?: ConnectMenuSurface;
}

const COPIED_FOR_MS = 2 * time.ONE_SECOND;
const PHONE_QUERY = "(width < 40rem)";

const outcomeMessages: Record<CopyOutcome, string> = {
  copied: "Copied",
  idle: "",
  refused: "Your browser blocked copying. The prompt is selected, so copy it by hand.",
};

/** How much of the bottom of a phone's screen the cookie banner covers (see `CookieConsentPopup`). */
function cookieBannerHeight(): number {
  const height = getComputedStyle(document.documentElement).getPropertyValue("--consent-height");

  return Number.parseFloat(height) || 0;
}

function opensNewTab(event: MouseEvent): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}

/** A link to the connect page until React answers it, then the button of a menu. */
export function ConnectMenuButton({
  children,
  className,
  prompt,
  rows,
  surface = "light",
}: Readonly<ConnectMenuButtonProps>) {
  const hydrated = useIsHydrated();
  const { buttonRef, close, containerRef, open, setOpen } = useMenu<HTMLAnchorElement>();
  const [side, setSide] = useState<MenuPanelSide>("bottom");
  const { copy, outcome, textRef } = useCopyText<HTMLDivElement>({
    copiedForMs: COPIED_FOR_MS,
  });
  const panelRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (outcome === "refused") {
      panelRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [outcome]);

  const menuRows = () =>
    Array.from(panelRef.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? []);

  const openMenu = () => {
    flushSync(() => setOpen(true));

    const button = buttonRef.current;
    const panel = panelRef.current;

    if (button === null || panel === null) {
      return;
    }

    const isPhone = window.matchMedia(PHONE_QUERY).matches;
    const { bottom, top } = button.getBoundingClientRect();
    const placement = menuPlacement({
      buttonBottom: bottom,
      buttonTop: top,
      menuHeight: panel.offsetHeight,
      opensUpwards: !isPhone,
      viewportHeight: window.innerHeight - (isPhone ? cookieBannerHeight() : 0),
    });

    setSide(placement.side);
    menuRows()[0]?.focus({ preventScroll: true });

    if (placement.scrollBy > 0) {
      window.scrollBy({
        behavior: prefersReducedMotion() ? "instant" : "smooth",
        top: placement.scrollBy,
      });
    }
  };

  const handleButtonClick = (event: MouseEvent) => {
    if (opensNewTab(event)) {
      return;
    }

    event.preventDefault();

    if (open) {
      close();
    } else {
      openMenu();
    }
  };

  const handleButtonKeyDown = (event: KeyboardEvent) => {
    if (event.key === " " || event.key === "ArrowDown") {
      event.preventDefault();
      openMenu();
    }
  };

  const handleMenuKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Tab") {
      close();
      return;
    }

    const items = menuRows();
    const current = items.findIndex((item) => item === document.activeElement);

    if (event.key === " " && items[current] instanceof HTMLAnchorElement) {
      event.preventDefault();
      items[current].click();
      return;
    }

    const next = menuRowAfterKey(event.key, current, items.length);

    if (next !== null) {
      event.preventDefault();
      items[next]?.focus();
    }
  };

  const focusRow = (event: MouseEvent<HTMLElement>) => {
    event.currentTarget.focus({ preventScroll: true });
  };

  return (
    <div className={cn("relative text-left", className)} ref={containerRef}>
      <Button
        className="group w-full gap-3 max-[22.5rem]:gap-2 max-[22.5rem]:px-2 sm:pr-4 sm:pl-3.5"
        color="neutral"
        href={routes.connect}
        onClick={handleButtonClick}
        onKeyDown={handleButtonKeyDown}
        ref={buttonRef}
        size="marketing"
        variant={surface === "night" ? "marketing-night" : "marketing"}
        {...(hydrated
          ? {
              "aria-controls": menuId,
              "aria-expanded": open,
              "aria-haspopup": "menu",
              role: "button",
            }
          : {})}
      >
        {children}
        <ChevronDownIcon
          aria-hidden="true"
          className={cn(
            "text-landing-fg-muted transition-transform duration-150 ease-quick",
            "group-aria-expanded:rotate-180",
          )}
          strokeWidth={2.2}
        />
      </Button>

      <MenuPanel
        className={cn(
          "left-0 w-full sm:w-85",
          side === "bottom" ? "top-full mt-2" : "bottom-full mb-2",
        )}
        open={open}
        ref={panelRef}
        side={side}
        variant="marketing"
      >
        <div aria-label="Connect Huglead" id={menuId} onKeyDown={handleMenuKeyDown} role="menu">
          {rows.map(({ href, logo, name }) => (
            <MenuItem
              href={href}
              key={href}
              onClick={close}
              onMouseEnter={focusRow}
              role="menuitem"
              tabIndex={-1}
              variant="marketing"
            >
              {logo}
              <span className="flex-1">{name}</span>
              <span className="text-accent">Connect</span>
            </MenuItem>
          ))}

          <div className="mt-2 border-t border-landing-line pt-2" role="none">
            <MenuItem
              className="min-h-11.75 sm:min-h-10.75"
              onClick={() => void copy(prompt)}
              onMouseEnter={focusRow}
              role="menuitem"
              tabIndex={-1}
              variant="marketing"
            >
              <ClipboardDocumentIcon aria-hidden="true" />
              {outcome === "copied" ? outcomeMessages.copied : "Copy prompt for another agent"}
            </MenuItem>
          </div>
        </div>

        <div
          aria-hidden={outcome !== "refused"}
          className={cn(outcome === "refused" ? "px-3 pt-1 pb-3" : "sr-only")}
        >
          <Text className="text-label/5 text-landing-fg-muted">{outcomeMessages.refused}</Text>
          <div
            className={cn(
              "mt-2 max-h-40 overflow-y-auto rounded-landing-control bg-landing-tint px-3 py-2.5",
              "text-label/5 wrap-anywhere whitespace-pre-wrap",
            )}
            ref={textRef}
          >
            {prompt}
          </div>
        </div>
      </MenuPanel>

      <span className="sr-only" role="status">
        {outcomeMessages[outcome]}
      </span>
    </div>
  );
}
