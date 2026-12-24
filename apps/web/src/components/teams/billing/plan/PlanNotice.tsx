import type { ReactNode } from "react";
import { Note, type NoteTone } from "../../../Note";

interface PlanNoticeProps {
  children: ReactNode;
  tone: Extract<NoteTone, "danger" | "neutral">;
}

export function PlanNotice({ children, tone }: Readonly<PlanNoticeProps>) {
  return (
    <Note aria-label={tone === "danger" ? "Warning" : undefined} tone={tone}>
      {children}
    </Note>
  );
}
