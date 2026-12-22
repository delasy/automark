import { ActionHint, CloseButton } from "@automark/ui";

interface DialogCloseButtonProps {
  onClick: () => void;
}

export function DialogCloseButton({ onClick }: Readonly<DialogCloseButtonProps>) {
  return (
    <ActionHint className="shrink-0" hint="Close">
      <CloseButton onClick={onClick} />
    </ActionHint>
  );
}
