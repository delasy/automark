import { Button } from "@automark/ui";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";

interface BackButtonProps {
  label: string;
  onClick: () => void;
}

export function BackButton({ label, onClick }: Readonly<BackButtonProps>) {
  return (
    <Button
      className="gap-1 self-start font-mono tracking-[0.08em] uppercase"
      color="neutral"
      onClick={onClick}
      size="xs"
      variant="link"
    >
      <ArrowLeftIcon className="size-3" />
      {label}
    </Button>
  );
}
