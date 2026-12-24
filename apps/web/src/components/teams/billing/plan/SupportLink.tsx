import { emails } from "@huglead/shared/constants";
import { Link } from "@huglead/ui";

export function SupportLink() {
  return (
    <Link className="underline underline-offset-2 hover:text-fg" href={`mailto:${emails.support}`}>
      {emails.support}
    </Link>
  );
}
