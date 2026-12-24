import { routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import { Button } from "@huglead/ui";
import { AuthSwitchPrompt } from "./AuthSwitchPrompt";

interface LoginLinkSentLinksProps {
  returnPath: string | null;
}

export function LoginLinkSentLinks({ returnPath }: Readonly<LoginLinkSentLinksProps>) {
  return (
    <>
      <Button
        className="w-full"
        color="neutral"
        href={withReturnPath(routes.login, returnPath)}
        size="lg"
        variant="outline"
      >
        Back to login
      </Button>
      <AuthSwitchPrompt
        href={withReturnPath(routes.signup, returnPath)}
        linkLabel="Sign up"
        prompt="Don't have an account?"
      />
    </>
  );
}
