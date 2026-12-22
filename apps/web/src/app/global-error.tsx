"use client";

import NextError from "next/error";
import { useEffect } from "react";
import { reportError } from "../lib/error-reporting";
import { claimStaleBuildReload } from "../lib/stale-build-reload";

interface GlobalErrorProps {
  error: Error & { digest?: string };
}

export default function GlobalError({ error }: Readonly<GlobalErrorProps>) {
  useEffect(() => {
    reportError(error, { extra: { digest: error.digest } });

    if (claimStaleBuildReload(error)) {
      window.location.reload();
    }
  }, [error]);

  return (
    <html lang="en">
      <body>
        <NextError statusCode={0} />
      </body>
    </html>
  );
}
