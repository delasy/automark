import type { ReactNode } from "react";
import { Link, Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { blockEnd, blockStart } from "../blocks.js";
import {
  ctaLink,
  footerLink,
  footerText,
  leadName,
  leadSource,
  leadWhyNow,
  moreLeads,
  nextStep,
  topLeadName,
} from "../styles.js";

export { CDN_URL_TOKEN } from "../BaseEmailLayout.js";

export const APP_URL_TOKEN = "{{appUrl}}";
export const MORE_COUNT_TOKEN = "{{moreCount}}";
export const UNSUBSCRIBE_URL_TOKEN = "{{unsubscribeUrl}}";

interface OptionalProps {
  block: string;
  children: ReactNode;
}

interface LeadProps {
  slot: string;
  nameStyle: typeof leadName | typeof topLeadName;
}

function Optional({ block, children }: Readonly<OptionalProps>): React.ReactElement {
  return (
    <>
      {blockStart(block)}
      {children}
      {blockEnd(block)}
    </>
  );
}

function Lead({ slot, nameStyle }: Readonly<LeadProps>): React.ReactElement {
  return (
    <Optional block={`lead${slot}`}>
      <Text style={nameStyle}>{`{{name${slot}}}`}</Text>

      <Optional block={`whyNow${slot}`}>
        <Text style={leadWhyNow}>{`{{whyNow${slot}}}`}</Text>
      </Optional>

      <Text style={leadSource}>
        {`{{source${slot}}}`}
        <Optional block={`link${slot}`}>
          {" · "}
          <Link href={`{{url${slot}}}`} style={ctaLink}>
            open the post
          </Link>
        </Optional>
      </Text>
    </Optional>
  );
}

export function NewLeads(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="huglead.example"
      preview="who they are, and why now"
    >
      <Lead nameStyle={topLeadName} slot="1" />
      <Lead nameStyle={leadName} slot="2" />
      <Lead nameStyle={leadName} slot="3" />

      <Optional block="more">
        <Text style={moreLeads}>and {MORE_COUNT_TOKEN} more</Text>
      </Optional>

      <Text style={nextStep}>ask your assistant for today&apos;s leads</Text>

      <Text style={footerText}>
        <Link href={UNSUBSCRIBE_URL_TOKEN} style={footerLink}>
          turn off this email
        </Link>
      </Text>
    </BaseEmailLayout>
  );
}

export default NewLeads;
