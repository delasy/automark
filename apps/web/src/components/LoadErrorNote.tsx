import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import type { ReactNode } from "react";
import { Note } from "./Note";

interface LoadErrorNoteProps {
  action?: ReactNode;
  children: ReactNode;
}

export function LoadErrorNote({ action, children }: Readonly<LoadErrorNoteProps>) {
  return (
    <Note action={action} icon={ExclamationTriangleIcon} role="alert" tone="neutral">
      {children}
    </Note>
  );
}
