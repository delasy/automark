"use client";

import { accountQueryParams, routes } from "@automark/shared/constants";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useSession } from "../../hooks/useSession";

export function EmailChangedToast() {
  const { refetch: refetchSession } = useSession();
  const searchParams = useSearchParams();
  const handled = useRef(false);
  const emailChanged =
    !searchParams.has("error") &&
    searchParams.get(accountQueryParams.EMAIL_CHANGED) === accountQueryParams.EMAIL_CHANGED_VALUE;

  useEffect(() => {
    if (!emailChanged || handled.current) {
      return;
    }

    handled.current = true;
    toast.success("Email updated");
    window.history.replaceState(null, "", routes.account);
    void refetchSession();
  }, [emailChanged, refetchSession]);

  return null;
}
