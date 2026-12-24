import { ChevronLeftIcon } from "@heroicons/react/24/outline";
import { Button } from "@huglead/ui";

interface BackButtonProps {
  label: string;
  onClick: () => void;
}

export function BackButton({ label, onClick }: Readonly<BackButtonProps>) {
  return (
    <Button
      className="mb-4.5 flex self-start"
      color="neutral"
      onClick={onClick}
      size="sm"
      variant="link"
    >
      <ChevronLeftIcon />
      {label}
    </Button>
  );
}
