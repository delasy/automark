"use client";

import { Bars3Icon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import { ButtonIcon, MenuItem, MenuPanel, useDismissable } from "@huglead/ui";
import { usePathname } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { LOGIN_CTA_LABEL } from "../../content/marketing-copy";
import { SITE_PRIMARY_LINKS } from "./site-nav.constant";

export function SiteHeaderMenu() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [openPath, setOpenPath] = useState(pathname);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  if (openPath !== pathname) {
    setOpenPath(pathname);
    setOpen(false);
  }

  const close = useCallback(() => {
    if (containerRef.current?.contains(document.activeElement) === true) {
      buttonRef.current?.focus();
    }

    setOpen(false);
  }, []);

  useDismissable(open, close, containerRef);

  return (
    <div className="relative sm:hidden" ref={containerRef}>
      <ButtonIcon
        active={open}
        aria-expanded={open}
        aria-label="Open menu"
        className="size-10"
        onClick={() => setOpen((current) => !current)}
        ref={buttonRef}
        size="md"
        variant="sky"
      >
        <Bars3Icon aria-hidden="true" />
      </ButtonIcon>

      <MenuPanel className="top-full right-0 mt-1 w-56 origin-top-right" open={open}>
        {SITE_PRIMARY_LINKS.map((link) => (
          <MenuItem
            aria-current={link.href === pathname ? "page" : undefined}
            className="aria-[current=page]:bg-accent-wash aria-[current=page]:font-medium"
            href={link.href}
            key={link.href}
            onClick={close}
          >
            {link.label}
          </MenuItem>
        ))}
        <span aria-hidden="true" className="my-1 h-px shrink-0 bg-border" />
        <MenuItem href={routes.login} onClick={close}>
          {LOGIN_CTA_LABEL}
        </MenuItem>
      </MenuPanel>
    </div>
  );
}
