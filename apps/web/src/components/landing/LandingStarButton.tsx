import { StarIcon } from "@heroicons/react/24/solid";
import { GITHUB_REPOSITORY_URL } from "@huglead/shared/constants";
import { Button, GitHubLogo } from "@huglead/ui";
import { formatStarCount, starButtonLabel } from "../../lib/github-stars";

interface LandingStarButtonProps {
  starCount: number | null;
}

export function LandingStarButton({ starCount }: Readonly<LandingStarButtonProps>) {
  return (
    <Button
      aria-label={starButtonLabel(starCount)}
      color="neutral"
      href={GITHUB_REPOSITORY_URL}
      rel="noopener"
      size="marketing-sm"
      target="_blank"
      variant="marketing-flat"
    >
      <GitHubLogo className="size-4.5" />
      <StarIcon aria-hidden="true" className="size-4" />
      {starCount === null ? null : formatStarCount(starCount)}
    </Button>
  );
}
