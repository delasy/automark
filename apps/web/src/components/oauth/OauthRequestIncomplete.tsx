import { Heading, Text } from "@huglead/ui";
import { OauthShell } from "./OauthShell";

export function OauthRequestIncomplete() {
  return (
    <OauthShell>
      <div className="flex flex-col gap-1.5">
        <Heading level={3}>This link isn&apos;t complete</Heading>
        <Text className="text-fg-muted">Start again from your assistant.</Text>
      </div>
    </OauthShell>
  );
}
