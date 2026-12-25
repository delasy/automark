import { emails } from "@huglead/shared/constants";
import { Link } from "@huglead/ui";

export function SupportLink() {
  return (
    <Link className="font-medium" href={`mailto:${emails.support}`}>
      {emails.support}
    </Link>
  );
}
