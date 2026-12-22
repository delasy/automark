import { authQueryParams } from "@automark/shared/constants";
import { safeReturnPath } from "@automark/shared/utils";

export function currentReturnPath(): string | null {
  return safeReturnPath(
    new URLSearchParams(window.location.search).get(authQueryParams.RETURN_PATH),
  );
}
