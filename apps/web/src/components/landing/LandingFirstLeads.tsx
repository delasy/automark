import { Chip, cn, Text } from "@huglead/ui";
import {
  LANDING_FIRST_LEADS,
  LANDING_FIRST_LEADS_FOUND,
  type LandingFirstLead,
} from "../../content/marketing-copy";
import { SETUP_PHOTO } from "./landing-photos";
import { LandingChannelIcon } from "./LandingChannelIcon";
import { LandingField } from "./LandingField";
import { LandingHeadline } from "./LandingHeadline";
import { LandingPhoto } from "./LandingPhoto";
import { LandingSignupButton } from "./LandingSignupButton";
import { LandingWindow } from "./LandingWindow";

const HEADING_ID = "first-leads-heading";

function WebsiteHalf() {
  const { buyers, jobTitles, website } = LANDING_FIRST_LEADS;

  return (
    <div className="flex h-full flex-col justify-between gap-5 landing-tile:gap-7">
      <LandingField label={website.label}>
        <Text
          className={cn(
            "mt-2 rounded-landing-control border border-landing-line bg-bg px-4 py-3 text-base/6",
          )}
        >
          {website.text}
        </Text>
      </LandingField>
      <LandingField label={buyers.label}>
        <Text className="mt-1 text-xl/6.75 tracking-landing-quote landing-tile:text-2xl/8.25">
          {buyers.text}
        </Text>
      </LandingField>
      <LandingField label={jobTitles.label}>
        <div className="mt-2 flex flex-wrap gap-2">
          {jobTitles.titles.map((title) => (
            <Chip
              className="h-8 rounded-full bg-bg px-3 text-sm/5 font-normal tracking-normal text-fg"
              key={title}
            >
              {title}
            </Chip>
          ))}
        </div>
      </LandingField>
    </div>
  );
}

function FoundLead({
  lead: { channel, name, reason, role, source },
}: Readonly<{ lead: LandingFirstLead }>) {
  return (
    <div className="border-landing-line py-4 not-last:border-b last:pb-0">
      <Text className="text-lead/5.75 font-medium tracking-snug">{name}</Text>
      <Text className="text-sm/5 text-landing-fg-muted">{role}</Text>
      <Text className="mt-1.5 text-base/6 text-pretty">{reason}</Text>
      <Text className="mt-1.5 flex items-center gap-1.75 text-sm/5 text-landing-fg-muted">
        <LandingChannelIcon channel={channel} className="size-3.75" />
        {source}
      </Text>
    </div>
  );
}

export function LandingFirstLeads() {
  return (
    <section
      aria-labelledby={HEADING_ID}
      className={cn(
        "bg-linear-to-b from-landing-fog from-55% to-landing-mist px-5 py-18 text-center sm:px-6",
        "landing-tile:py-24 xl:px-10",
      )}
      id="first-leads"
    >
      <div className="mx-auto flex max-w-300 flex-col items-center">
        <LandingHeadline
          first={LANDING_FIRST_LEADS.first}
          id={HEADING_ID}
          second={LANDING_FIRST_LEADS.second}
          size="section"
        />
        <Text
          className={cn(
            "mt-4 max-w-155 text-lead/6.25 tracking-landing-copy text-balance text-landing-fg-muted",
            "sm:mt-5 sm:text-lg/6.75",
          )}
        >
          {LANDING_FIRST_LEADS.detail}
        </Text>
        <LandingSignupButton className="mt-6 w-full sm:mt-7 sm:w-auto" location="landing_setup" />

        <div
          className={cn(
            "relative isolate mt-10 flex w-full justify-center overflow-clip px-3 py-5",
            "rounded-landing-panel bg-landing-photo-setup sm:px-5 landing-tile:mt-12",
            "landing-tile:rounded-landing-tile landing-tile:px-10 landing-tile:py-20 xl:px-20",
          )}
        >
          <div className="absolute inset-0 -z-1">
            <LandingPhoto alt="" photo={SETUP_PHOTO} />
          </div>
          <LandingWindow
            label={LANDING_FIRST_LEADS.pictureLabel}
            left={<WebsiteHalf />}
            right={
              <>
                <Text className="text-sm/5 text-landing-fg-muted">
                  {LANDING_FIRST_LEADS.leadsLabel}
                </Text>
                {LANDING_FIRST_LEADS_FOUND.map((lead) => (
                  <FoundLead key={lead.name} lead={lead} />
                ))}
              </>
            }
          />
        </div>

        <Text
          className={cn(
            "mt-7 max-w-125 text-lead/6.25 tracking-landing-copy text-balance",
            "text-landing-fg-muted landing-tile:mt-8",
          )}
        >
          {LANDING_FIRST_LEADS.after}
        </Text>
      </div>
    </section>
  );
}
