import { routes } from "@huglead/shared/constants";
import { Button, Heading, Text } from "@huglead/ui";

export function TeamHomePage() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-6 py-16 text-center">
      <div className="flex flex-col gap-2">
        <Heading className="text-balance" level={1}>
          Huglead works inside your assistant
        </Heading>
        <Text className="text-pretty text-fg-muted">
          Connect it once, then ask for leads in chat.
        </Text>
      </div>
      <Button href={routes.connect}>Connect your assistant</Button>
    </div>
  );
}
