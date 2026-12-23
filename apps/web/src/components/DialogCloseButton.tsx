import { ActionHint, CloseButton } from "@huglead/ui";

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
