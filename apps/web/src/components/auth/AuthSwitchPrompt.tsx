import { Link, Text } from "@huglead/ui";

interface AuthSwitchPromptProps {
  href: string;
  linkLabel: string;
  prompt: string;
}

export function AuthSwitchPrompt({ href, linkLabel, prompt }: Readonly<AuthSwitchPromptProps>) {
  return (
    <Text className="m-0 text-sm text-fg-muted">
      {prompt}{" "}
      <Link className="font-medium" href={href}>
        {linkLabel}
      </Link>
    </Text>
  );
}
