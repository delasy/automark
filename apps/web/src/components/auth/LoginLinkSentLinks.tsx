import { routes } from "@automark/shared/constants";
import { withReturnPath } from "@automark/shared/utils";
import { Button } from "@automark/ui";
import Link from "next/link";

interface LoginLinkSentLinksProps {
  returnPath: string | null;
}

export function LoginLinkSentLinks({ returnPath }: Readonly<LoginLinkSentLinksProps>) {
  return (
    <div className="mt-6 flex flex-col gap-2.5">
      <Button
        className="w-full"
        color="neutral"
        href={withReturnPath(routes.login, returnPath)}
        size="lg"
        variant="outline"
      >
        back to login
      </Button>
      <Link
        className="text-center text-sm text-fg-muted underline-offset-2 hover:text-fg hover:underline"
        href={withReturnPath(routes.signup, returnPath)}
      >
        don&apos;t have an account? sign up
      </Link>
    </div>
  );
}
