import { Link, Text } from "react-email";
import { ctaLink, paragraph } from "./styles.js";

export const SUPPORT_EMAIL_TOKEN = "{{supportEmail}}";

export function SecurityContactParagraph(): React.ReactElement {
  return (
    <Text style={paragraph}>
      if this wasn&apos;t you, please contact us right away at{" "}
      <Link href={`mailto:${SUPPORT_EMAIL_TOKEN}`} style={ctaLink}>
        {SUPPORT_EMAIL_TOKEN}
      </Link>{" "}
      so we can help secure your account.
    </Text>
  );
}
