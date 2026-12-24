import { Link, Section } from "react-email";
import { button, buttonCell, buttonRow } from "./styles.js";

interface EmailButtonProps {
  href: string;
  label: string;
}

/** The cell carries the color and Outlook's padding; elsewhere the whole button is the link. */
export function EmailButton({ href, label }: Readonly<EmailButtonProps>): React.ReactElement {
  return (
    <Section style={buttonRow}>
      <table border={0} cellPadding="0" cellSpacing="0" role="presentation">
        <tbody>
          <tr>
            <td style={buttonCell}>
              <Link href={href} style={button}>
                {label}
              </Link>
            </td>
          </tr>
        </tbody>
      </table>
    </Section>
  );
}
