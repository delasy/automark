import { Text } from "@huglead/ui";
import type { ResendStatus } from "../../hooks/useResendVerification";

interface ResendVerificationStatusProps {
  status: ResendStatus;
}

const MESSAGE_BY_STATUS: Readonly<Record<ResendStatus, string>> = {
  error: "Couldn't resend the verification email",
  idle: "",
  sending: "Sending…",
  sent: "Verification email sent",
};

export function ResendVerificationStatus({ status }: Readonly<ResendVerificationStatusProps>) {
  return (
    <Text className="sr-only" role="status">
      {MESSAGE_BY_STATUS[status]}
    </Text>
  );
}
