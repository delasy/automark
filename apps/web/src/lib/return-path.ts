import { authQueryParams } from "@huglead/shared/constants";
import { safeReturnPath } from "@huglead/shared/utils";

export function currentReturnPath(): string | null {
  return safeReturnPath(
    new URLSearchParams(window.location.search).get(authQueryParams.RETURN_PATH),
  );
}
