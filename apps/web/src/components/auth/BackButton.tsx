import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { Button } from "@huglead/ui";

interface BackButtonProps {
  label: string;
  onClick: () => void;
}

export function BackButton({ label, onClick }: Readonly<BackButtonProps>) {
  return (
    <Button className="gap-1 self-start" color="neutral" onClick={onClick} size="xs" variant="link">
      <ArrowLeftIcon className="size-3" />
      {label}
    </Button>
  );
}
