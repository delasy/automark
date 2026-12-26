"use client";

import { time } from "@huglead/shared/constants";
import { Button } from "@huglead/ui";
import { toast } from "sonner";
import { toastActionClassName } from "../toast-styles.constant";

const VISIBLE_MS = 10 * time.ONE_SECOND;

export interface SettingsPage {
  href: string;
  name: string;
}

interface OpenPageLinkProps {
  href: string;
}

function OpenPageLink({ href }: Readonly<OpenPageLinkProps>) {
  return (
    <Button
      className={toastActionClassName}
      color="neutral"
      data-action=""
      href={href}
      onClick={() => toast.dismiss(href)}
      size="sm"
      variant="outline"
    >
      Open page
    </Button>
  );
}

export function toastSaveFailed({ href, name }: Readonly<SettingsPage>): void {
  toast.error(`Your last change on ${name} wasn't saved.`, {
    action: <OpenPageLink href={href} />,
    duration: VISIBLE_MS,
    id: href,
  });
}
