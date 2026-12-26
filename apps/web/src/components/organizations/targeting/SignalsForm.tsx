"use client";

import { useKeywordIdeas } from "../../../hooks/useKeywordIdeas";
import { useKeywordsWithoutRoom } from "../../../hooks/useKeywordsWithoutRoom";
import { useTargetingSettings } from "../../../hooks/useTargetingSettings";
import { keywordRoomNotes } from "../../../lib/keyword-room";
import type { ProductSection } from "../product/ProductSettingsPage";
import { KeywordRoom } from "./KeywordRoom";
import { KeywordsField } from "./KeywordsField";
import { SignalsField } from "./SignalsField";
import { SingleFieldSection } from "./SingleFieldSection";
import { TargetingFormFrame } from "./TargetingFormFrame";

const FIELDS = ["trackedEvents", "keywords"] as const;

export function SignalsForm(section: Readonly<ProductSection>) {
  const { canManage, isLapsed, organizationId, product } = section;
  const ideas = useKeywordIdeas(organizationId);
  const settings = useTargetingSettings({ ...section, fields: FIELDS });
  const { targeting } = settings;
  const waiting = useKeywordsWithoutRoom({ isLapsed, organizationId, product });
  const roomNotes = keywordRoomNotes(waiting, targeting.values.keywords);

  return (
    <TargetingFormFrame canManage={canManage} settings={settings}>
      <SingleFieldSection
        description="Huglead always looks for posts from people who need what you sell. These add to that. Switching one off stops its searches."
        title="Buying moments"
      >
        <SignalsField targeting={targeting} />
      </SingleFieldSection>
      <SingleFieldSection
        description="Huglead searches Reddit, X and LinkedIn for these, from the top, as long as there is room."
        title="Keywords"
      >
        <KeywordsField ideas={isLapsed ? null : ideas} product={product} targeting={targeting}>
          {roomNotes.length === 0 ? null : <KeywordRoom notes={roomNotes} />}
        </KeywordsField>
      </SingleFieldSection>
    </TargetingFormFrame>
  );
}
