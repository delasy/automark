import type { ReactNode } from "react";
import { Link, Section, Text } from "react-email";
import { BaseEmailLayout } from "../BaseEmailLayout.js";
import { blockEnd, blockStart } from "../blocks.js";
import {
  footerLink,
  footerText,
  leadName,
  leadSource,
  leadWhyNow,
  moreLeads,
  nextRow,
  nextStep,
  textLink,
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
  nameStyle: typeof leadName | typeof topLeadName;
  slot: string;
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

function Lead({ nameStyle, slot }: Readonly<LeadProps>): React.ReactElement {
  return (
    <>
      <Text style={nameStyle}>{`{{name${slot}}}`}</Text>

      <Optional block={`whyNow${slot}`}>
        <Text style={leadWhyNow}>{`{{whyNow${slot}}}`}</Text>
      </Optional>

      <Text style={leadSource}>
        {`On {{source${slot}}}`}
        <Optional block={`link${slot}`}>
          {" · "}
          <Link href={`{{url${slot}}}`} style={textLink}>
            Open the post
          </Link>
        </Optional>
      </Text>
    </>
  );
}

function NextLead({ slot }: Readonly<Pick<LeadProps, "slot">>): React.ReactElement {
  return (
    <Optional block={`lead${slot}`}>
      <Section style={nextRow}>
        <Lead nameStyle={leadName} slot={slot} />
      </Section>
    </Optional>
  );
}

export function NewLeads(): React.ReactElement {
  return (
    <BaseEmailLayout
      footerLinkHref={APP_URL_TOKEN}
      footerLinkLabel="huglead.example"
      preview="Who they are, and why now"
    >
      <Optional block="lead1">
        <Lead nameStyle={topLeadName} slot="1" />
      </Optional>
      <NextLead slot="2" />
      <NextLead slot="3" />

      <Section style={nextRow}>
        <Optional block="more">
          <Text style={moreLeads}>And {MORE_COUNT_TOKEN} more</Text>
        </Optional>

        <Text style={nextStep}>Ask your assistant for today&apos;s leads.</Text>

        <Text style={footerText}>
          <Link href={UNSUBSCRIBE_URL_TOKEN} style={footerLink}>
            Turn off this email
          </Link>
        </Text>
      </Section>
    </BaseEmailLayout>
  );
}

export default NewLeads;
