import { Button, Text } from "@huglead/ui";
import type { UseResendVerificationResult } from "../../hooks/useResendVerification";
import { ResendVerificationStatus } from "./ResendVerificationStatus";

interface ResendVerificationCaptionProps {
  resendVerification: UseResendVerificationResult;
}

interface CaptionCopy {
  action: string | null;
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
    return { action: null, lead: `Verification email sent. Resend available in ${cooldown}s` };
  }

  return IDLE_COPY;
}

export function ResendVerificationCaption({
  resendVerification,
}: Readonly<ResendVerificationCaptionProps>) {
  const { resend, status } = resendVerification;
  const { action, lead } = captionCopy(resendVerification);

  return (
    <>
      <Text className="mt-5.5 text-center text-fg-muted">
        {lead}
        {action === null ? null : (
          <>
            {" "}
            <Button
              disabled={status === "sending"}
              onClick={resend}
              touchTarget={false}
              variant="inline"
            >
              {action}
            </Button>
          </>
        )}
      </Text>
      <ResendVerificationStatus status={status} />
    </>
  );
}
