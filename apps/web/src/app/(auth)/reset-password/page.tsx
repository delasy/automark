import { Suspense } from "react";
import { ResetPasswordFlow } from "../../../components/auth/ResetPasswordFlow";

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordFlow />
    </Suspense>
  );
}
