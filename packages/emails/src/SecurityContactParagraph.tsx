import { Link, Text } from "react-email";
import { paragraph, textLink } from "./styles.js";

export const SUPPORT_EMAIL_TOKEN = "{{supportEmail}}";

export function SecurityContactParagraph(): React.ReactElement {
  return (
    <Text style={paragraph}>
      If this wasn&apos;t you, please contact us right away at{" "}
      <Link href={`mailto:${SUPPORT_EMAIL_TOKEN}`} style={textLink}>
        {SUPPORT_EMAIL_TOKEN}
      </Link>{" "}
      so we can help secure your account.
    </Text>
  );
}
