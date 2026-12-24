import type { Metadata } from "next";
import { ApproveEmailChangeFlow } from "../../../../components/auth/ApproveEmailChangeFlow";

export const metadata: Metadata = {
  title: "Approve email change · Huglead",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default async function ApproveEmailChangePage({
  searchParams,
}: PageProps<"/account/approve-email">) {
  const { token } = await searchParams;

  return <ApproveEmailChangeFlow token={typeof token === "string" ? token : null} />;
}
