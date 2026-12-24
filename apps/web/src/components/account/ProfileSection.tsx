"use client";

import { AccountSection } from "./AccountSection";
import { AvatarControl } from "./AvatarControl";
import { DisplayNameForm } from "./DisplayNameForm";

interface ProfileSectionProps {
  image: string | null | undefined;
  name: string;
}

export function ProfileSection({ image, name }: Readonly<ProfileSectionProps>) {
  return (
    <AccountSection description="Your name and avatar, as other people see them." title="Identity">
      <AvatarControl image={image} name={name} />
      <DisplayNameForm initialName={name} />
    </AccountSection>
  );
}
