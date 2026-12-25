"use client";

import type { ReactNode } from "react";
import type { TargetingSettings } from "../../../hooks/useTargetingSettings";
import { ProductSettingsForm } from "../product/ProductSettingsForm";
import { TargetingEffects } from "./TargetingEffects";

interface TargetingFormFrameProps {
  canManage: boolean;
  children: ReactNode;
  isLocked?: boolean;
  settings: TargetingSettings;
}

export function TargetingFormFrame({
  canManage,
  children,
  isLocked,
  settings,
}: Readonly<TargetingFormFrameProps>) {
  const { effects, isUnsaved, save, targeting } = settings;

  return (
    <ProductSettingsForm
      canManage={canManage}
      hint={effects.length === 0 ? null : <TargetingEffects effects={effects} />}
      isChanged={isUnsaved}
      isLocked={isLocked}
      isSaving={targeting.isSaving}
      onSave={save}
    >
      {children}
    </ProductSettingsForm>
  );
}
