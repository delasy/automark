import {
  BanknotesIcon,
  BriefcaseIcon,
  ChatBubbleBottomCenterTextIcon,
  FaceFrownIcon,
  HandThumbUpIcon,
  HeartIcon,
  IdentificationIcon,
  QuestionMarkCircleIcon,
  RocketLaunchIcon,
  UserGroupIcon,
  UserPlusIcon,
} from "@heroicons/react/24/outline";
import type { SignalKind } from "@huglead/shared/dtos";
import type { ComponentType } from "react";
import type { BuyingEvent } from "../../lib/buying-moments";

type SignalIcon = ComponentType<{ className?: string }>;

export const signalKindIcons: Readonly<Record<SignalKind, SignalIcon>> = {
  asking: QuestionMarkCircleIcon,
  complaining: FaceFrownIcon,
  describing: ChatBubbleBottomCenterTextIcon,
  engaging: HandThumbUpIcon,
  engaging_own: HeartIcon,
  funding: BanknotesIcon,
  hiring: BriefcaseIcon,
  job_change: IdentificationIcon,
  launch: RocketLaunchIcon,
};

export const buyingEventIcons: Readonly<Record<BuyingEvent, SignalIcon>> = {
  decision_maker: UserPlusIcon,
  funding: signalKindIcons.funding,
  hiring_surge: UserGroupIcon,
  job_change: signalKindIcons.job_change,
  job_opening: signalKindIcons.hiring,
};
