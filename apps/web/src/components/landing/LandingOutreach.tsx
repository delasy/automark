import { cn, Text } from "@huglead/ui";
import {
  LANDING_OFFER,
  LANDING_OUTREACH,
  LANDING_OUTREACH_MESSAGES,
  type LandingOutreachMessage,
} from "../../content/marketing-copy";
import { REACH_PHOTO } from "./landing-photos";
import { LandingCableLink, LandingCables } from "./LandingCables";
import { LandingChannelIcon } from "./LandingChannelIcon";
import { LandingChip } from "./LandingChip";
import { LandingTile } from "./LandingTile";
import { LandingTyped } from "./LandingTyped";
import { LandingValue } from "./LandingValue";
import { WarmEdge } from "./WarmEdge";

interface MessageCardProps {
  className: string;
  iconClassName: string;
  message: LandingOutreachMessage;
}

const cardClassName = cn(
  "relative mx-4 rounded-landing-panel bg-bg shadow-landing-reach max-[24rem]:mx-3",
  "landing-tile:absolute landing-tile:mx-0",
);

const arriveClassName = cn("reveal-waiting:opacity-0 reveal-shown:animate-landing-arrive");

const linkClassName = cn("ml-11 max-[24rem]:ml-10 landing-tile:hidden", arriveClassName);

const LINKEDIN_DELAY = cn("reveal-shown:[animation-delay:1050ms]");
const X_DELAY = cn("reveal-shown:[animation-delay:1200ms]");
const EMAIL_DELAY = cn("reveal-shown:[animation-delay:1350ms]");

function MessageCard({ className, iconClassName, message }: Readonly<MessageCardProps>) {
  const { channel, subject, text, title } = message;

  return (
    <div
      className={cn(
        cardClassName,
        arriveClassName,
        "flex flex-col gap-2 pt-4 pr-4.5 pb-4.5 pl-5 [--landing-arrive-y:-1rem]",
        "max-[24rem]:pr-3.5 max-[24rem]:pl-4 landing-tile:left-78 landing-tile:w-87.5",
        className,
      )}
    >
      <div className="flex items-center gap-2.25 max-[24rem]:gap-1.75">
        <LandingChannelIcon channel={channel} className={iconClassName} />
        <Text className="grow text-row/5.5 font-medium tracking-landing-ui">{title}</Text>
        <LandingChip
          className="h-6 bg-landing-soon-card px-2.25 text-dense/4.5 max-[24rem]:px-1.75"
          kind="soon"
        />
      </div>
      <div className="flex flex-col gap-0.5">
        {subject === undefined ? null : (
          <Text className="text-row/5.25 font-medium tracking-landing-ui">{subject}</Text>
        )}
        <Text className="text-row/5.25 tracking-landing-ui text-landing-fg-muted">{text}</Text>
      </div>
    </div>
  );
}

/** Value 3, not built yet: every card says "Soon" and the cables stay dashed. */
export function LandingOutreach() {
  const [linkedIn, x, email] = LANDING_OUTREACH_MESSAGES;

  return (
    <LandingValue
      badge={<LandingChip className="h-7 px-3" kind="soon" />}
      copy={LANDING_OUTREACH}
      detailClassName="landing-tile:max-w-112 landing-tile:text-wrap"
      headlineClassName="whitespace-nowrap xl:w-123"
      id="outreach"
    >
      <LandingTile
        className="min-h-190 bg-landing-photo-reach pt-5 pb-47 landing-tile:py-0"
        label={LANDING_OUTREACH.pictureLabel}
        photo={REACH_PHOTO}
      >
        <div
          className={cn(
            cardClassName,
            "flex flex-col gap-1.5 pt-4.5 pr-2.5 pb-5 pl-5 max-[24rem]:pl-4",
            "landing-tile:top-31.5 landing-tile:left-7 landing-tile:w-51.5 landing-tile:pr-4",
          )}
        >
          <Text className="text-label/5 text-landing-fg-muted">{LANDING_OFFER.label}</Text>
          <Text
            className={cn("text-base/5.75 font-medium tracking-tight landing-tile:text-lg/6.25")}
          >
            <LandingTyped>{LANDING_OFFER.text}</LandingTyped>
          </Text>
          <WarmEdge className="inset-x-4" />
        </div>
        <LandingChip
          className={cn(
            "absolute top-8.5 right-7.25 landing-tile:top-7 landing-tile:right-auto",
            "landing-tile:left-7 landing-tile:bg-white",
          )}
          kind="example"
        />

        <LandingCableLink className={cn(linkClassName, LINKEDIN_DELAY)} first />
        <MessageCard
          className={cn(
            LINKEDIN_DELAY,
            "landing-tile:top-8.5 landing-tile:[--landing-arrive-x:-1.5rem]",
            "landing-tile:[--landing-arrive-y:1.5rem]",
          )}
          iconClassName="size-4"
          message={linkedIn}
        />
        <LandingCableLink className={cn(linkClassName, X_DELAY)} />
        <MessageCard
          className={cn(
            X_DELAY,
            "landing-tile:top-47 landing-tile:[--landing-arrive-x:-1.5rem]",
            "landing-tile:[--landing-arrive-y:-0.5rem]",
          )}
          iconClassName="size-3.75"
          message={x}
        />
        <LandingCableLink className={cn(linkClassName, EMAIL_DELAY)} />
        <MessageCard
          className={cn(
            EMAIL_DELAY,
            "landing-tile:top-80 landing-tile:[--landing-arrive-x:-1.5rem]",
            "landing-tile:[--landing-arrive-y:-1.5rem]",
          )}
          iconClassName="size-4.5 text-landing-fg-muted"
          message={email}
        />
        <LandingCables className="hidden landing-tile:block" />
      </LandingTile>
    </LandingValue>
  );
}
