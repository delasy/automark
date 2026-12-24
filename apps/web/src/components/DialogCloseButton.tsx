import { ActionHint, CloseButton } from "@huglead/ui";

interface DialogCloseButtonProps {
  disabled: boolean;
  onClick: () => void;
}

export function DialogCloseButton({ disabled, onClick }: Readonly<DialogCloseButtonProps>) {
  return (
    <ActionHint className="-mt-0.5 -mr-1.5 shrink-0" hint="Close">
      <CloseButton disabled={disabled} onClick={onClick} />
    </ActionHint>
  );
}
