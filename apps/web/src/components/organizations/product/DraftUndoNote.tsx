import { Button } from "@huglead/ui";
import type { ComponentType } from "react";
import { DraftNote } from "./DraftNote";

interface DraftUndoNoteProps {
  icon: ComponentType<{ className?: string }>;
  isSaving: boolean;
  onUndo: () => void;
  text: string;
}

export function DraftUndoNote({ icon, isSaving, onUndo, text }: Readonly<DraftUndoNoteProps>) {
  return (
    <DraftNote
      action={
        <Button
          className="max-sm:w-full"
          color="neutral"
          disabled={isSaving}
          onClick={onUndo}
          size="sm"
          variant="outline"
        >
          Undo
        </Button>
      }
      icon={icon}
      text={text}
    />
  );
}
