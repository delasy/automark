import { Text } from "@automark/ui";
import Link from "next/link";

interface AuthSwitchPromptProps {
  href: string;
  linkLabel: string;
  prompt: string;
}

export function AuthSwitchPrompt({ href, linkLabel, prompt }: Readonly<AuthSwitchPromptProps>) {
  return (
    <Text className="m-0 text-sm text-fg-muted">
      {prompt}{" "}
      <Link
        className="text-fg underline decoration-border-strong underline-offset-3 hover:decoration-current"
        href={href}
      >
        {linkLabel}
      </Link>
    </Text>
  );
}
