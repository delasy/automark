import { Button, Text } from "@huglead/ui";
import type { UseResendVerificationResult } from "../../hooks/useResendVerification";

interface ResendVerificationCaptionProps {
  resendVerification: UseResendVerificationResult;
}

interface CaptionCopy {
  action: string;
  lead: string;
}

const IDLE_COPY: CaptionCopy = { action: "send it again", lead: "Didn't get it? Check spam, or" };

function captionCopy({ cooldown, status }: UseResendVerificationResult): CaptionCopy {
  if (status === "sending") {
    return { ...IDLE_COPY, action: "sending…" };
  }

  if (status === "error") {
    return { action: "try again", lead: "Couldn't resend," };
  }

  if (cooldown > 0) {
    return { action: `Resend available in ${cooldown}s`, lead: "Verification email sent." };
  }

  return IDLE_COPY;
}

export function ResendVerificationCaption({
  resendVerification,
}: Readonly<ResendVerificationCaptionProps>) {
  const { cooldown, resend, status } = resendVerification;
  const copy = captionCopy(resendVerification);

  return (
    <Text aria-live="polite" className="mt-5.5 text-center text-fg-muted">
      {copy.lead}{" "}
      <Button
        disabled={cooldown > 0 || status === "sending"}
        onClick={resend}
        touchTarget={false}
        variant="inline"
      >
        {copy.action}
      </Button>
    </Text>
  );
}
