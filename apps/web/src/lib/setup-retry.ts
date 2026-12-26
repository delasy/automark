import type { SetupRetryDto } from "@huglead/shared/dtos";

const ANSWERS: Readonly<Record<SetupRetryDto["status"], string | null>> = {
  finished: null,
  limit_reached: "You've used today's tries. We keep trying on our own.",
  running: "Setup is already running. This can take a few minutes.",
  started: "We started setup again. This can take a few minutes.",
};

export function setupRetryAnswer(retry: SetupRetryDto | undefined): string | null {
  return retry === undefined ? null : ANSWERS[retry.status];
}
