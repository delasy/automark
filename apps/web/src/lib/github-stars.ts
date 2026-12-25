import { GITHUB_REPOSITORY, time } from "@huglead/shared/constants";
import { unstable_cache } from "next/cache";
import * as z from "zod";

const REPOSITORY_API_URL = `https://api.github.com/repos/${GITHUB_REPOSITORY}`;
const REFRESH_SECONDS = time.ONE_HOUR / time.ONE_SECOND;

const repositorySchema = z.object({ stargazers_count: z.int().nonnegative() });

const compactNumber = new Intl.NumberFormat("en-US", {
  notation: "compact",
  roundingMode: "trunc",
});

/** GitHub was unreachable, refused the request or answered something odd: expected of a public API. */
export class StarCountUnavailableError extends Error {
  public override readonly name = "StarCountUnavailableError";
}

async function requestRepository(): Promise<unknown> {
  try {
    const response = await fetch(REPOSITORY_API_URL, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "huglead-web" },
      signal: AbortSignal.timeout(time.FIVE_SECONDS),
    });

    return response.ok ? await response.json() : null;
  } catch (err) {
    throw new StarCountUnavailableError("GitHub did not answer", { cause: err });
  }
}

export async function fetchStarCount(): Promise<number> {
  const repository = repositorySchema.safeParse(await requestRepository());

  if (!repository.success) {
    throw new StarCountUnavailableError("GitHub answered without a star count");
  }

  return repository.data.stargazers_count;
}

/** Throwing on a failed refresh is what makes `unstable_cache` keep serving the last good count. */
const cachedStarCount = unstable_cache(fetchStarCount, ["github-star-count"], {
  revalidate: REFRESH_SECONDS,
});

export async function loadStarCount(): Promise<number | null> {
  try {
    return await cachedStarCount();
  } catch (err) {
    if (err instanceof StarCountUnavailableError) {
      return null;
    }

    throw err;
  }
}

export function formatStarCount(count: number): string {
  return compactNumber.format(count).toLowerCase();
}

export function starButtonLabel(count: number | null): string {
  const action = "Star Huglead on GitHub";

  return count === null
    ? action
    : `${action}, ${formatStarCount(count)} ${count === 1 ? "star" : "stars"}`;
}
