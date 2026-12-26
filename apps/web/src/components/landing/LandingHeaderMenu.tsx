"use client";

import { Bars2Icon, XMarkIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import { Button, ButtonIcon, MenuItem, MenuPanel } from "@huglead/ui";
import { useId } from "react";
import { LANDING_COPY } from "../../content/marketing-copy";
import { useMenu } from "../../hooks/useMenu";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import { SITE_PRIMARY_LINKS } from "../layouts/site-nav.constant";
import { VisitorSwitch } from "../layouts/VisitorSwitch";

interface LandingHeaderMenuProps {
  closed: boolean;
}

export function LandingHeaderMenu({ closed }: Readonly<LandingHeaderMenuProps>) {
  const { buttonRef, close, containerRef, open, setOpen } = useMenu<HTMLButtonElement>();
  const panelId = useId();

  if (closed && open) {
    setOpen(false);
  }

  const Icon = open ? XMarkIcon : Bars2Icon;

  return (
    <div ref={containerRef}>
      <ButtonIcon
        aria-controls={panelId}
        aria-expanded={open}
        aria-label="Menu"
        onClick={() => setOpen((current) => !current)}
        ref={buttonRef}
        size="marketing"
        variant="marketing"
      >
        <Icon aria-hidden="true" strokeWidth={1.75} />
      </ButtonIcon>

      <MenuPanel
        className="top-14.5 right-0 w-[min(370px,100vw-20px)] origin-top-right"
        id={panelId}
        open={open}
        variant="marketing"
      >
        <ul>
          {SITE_PRIMARY_LINKS.map(({ href, label }) => (
            <li key={href}>
              <MenuItem
                className="sm:min-h-12 sm:text-base/6"
                href={href}
                onClick={close}
                variant="marketing"
              >
                {label}
              </MenuItem>
            </li>
          ))}
        </ul>

        <div className="mt-2 flex gap-2 border-t border-landing-line px-2 pt-4 pb-2">
          <VisitorSwitch
            signedIn={
              <Button
                className="flex-1"
                href={routes.account}
                onClick={close}
                size="marketing"
                variant="marketing-tint"
              >
                Account
              </Button>
            }
            signedOut={
              <>
                <Button
                  className="flex-1"
                  href={routes.login}
                  onClick={close}
                  size="marketing"
                  variant="marketing-tint"
                >
                  {LANDING_COPY.loginLabel}
                </Button>
                <Button
                  className="flex-1"
                  href={routes.signup}
                  onClick={close}
                  size="marketing"
                  variant="marketing-flat"
                  {...analyticsCtaAttributes({ cta: "sign_up", location: "landing_header" })}
                >
                  {LANDING_COPY.signupLabel}
                </Button>
              </>
            }
          />
        </div>
      </MenuPanel>
    </div>
  );
}
