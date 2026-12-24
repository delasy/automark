import { Link, Text } from "@huglead/ui";

interface AuthSwitchPromptProps {
  href: string;
  linkLabel: string;
  prompt: string;
}

export function AuthSwitchPrompt({ href, linkLabel, prompt }: Readonly<AuthSwitchPromptProps>) {
  return (
    <Text className="mt-5.5 text-center text-fg-muted">
      {prompt}{" "}
      <Link className="font-medium" href={href}>
        {linkLabel}
      </Link>
    </Text>
  );
}
