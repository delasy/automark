import { Button, Text } from "@automark/ui";
import type { UseResendVerificationResult } from "../../hooks/useResendVerification";

interface ResendVerificationCaptionProps {
  resendVerification: UseResendVerificationResult;
}

interface CaptionCopy {
  action: string;
  lead: string;
}

const IDLE_COPY: CaptionCopy = { action: "send it again", lead: "didn't get it? check spam, or" };

function captionCopy({ cooldown, status }: UseResendVerificationResult): CaptionCopy {
  if (status === "sending") {
    return { ...IDLE_COPY, action: "sending…" };
  }

  if (status === "error") {
    return { action: "try again", lead: "couldn't resend," };
  }

  if (cooldown > 0) {
    return { action: `resend available in ${cooldown}s`, lead: "verification email sent." };
  }

  return IDLE_COPY;
}

export function ResendVerificationCaption({
  resendVerification,
}: Readonly<ResendVerificationCaptionProps>) {
  const { cooldown, resend, status } = resendVerification;
  const copy = captionCopy(resendVerification);

  return (
    <Text aria-live="polite" className="m-0 text-xs text-fg-muted">
      {copy.lead}{" "}
      <Button
        color="strong"
        disabled={cooldown > 0 || status === "sending"}
        onClick={resend}
        touchTarget={false}
        variant="inline"
      >
        {copy.action}
      </Button>
      .
    </Text>
  );
}
