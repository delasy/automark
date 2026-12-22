import { cn, Text } from "@automark/ui";

interface AuthErrorProps {
  className?: string;
  message: string | null;
}

export function AuthError({ className, message }: Readonly<AuthErrorProps>) {
  if (message === null) {
    return null;
  }

  return (
    <Text className={cn("m-0 mt-3 text-sm text-danger-ink", className)} role="alert">
      {message}
    </Text>
  );
}
