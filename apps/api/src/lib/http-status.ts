import { httpStatus } from "@automark/shared/constants";

export function isRedirect(status: number): boolean {
  return (
    status === httpStatus.MOVED_PERMANENTLY ||
    status === httpStatus.FOUND ||
    status === httpStatus.SEE_OTHER ||
    status === httpStatus.TEMPORARY_REDIRECT ||
    status === httpStatus.PERMANENT_REDIRECT
  );
}
