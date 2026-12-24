import { PlusIcon } from "@heroicons/react/24/outline";
import type { TeamRosterActiveDto } from "@huglead/shared/dtos";
import { AccountAvatar } from "../../account/AccountAvatar";

const MAX_FACES = 4;
const FACE_SKELETONS = Array.from({ length: MAX_FACES }, (_, index) => index);

interface HomeFacesProps {
  canInvite: boolean;
  members: readonly TeamRosterActiveDto[];
}

export function HomeFaces({ canInvite, members }: Readonly<HomeFacesProps>) {
  return (
    <div aria-hidden="true" className="mt-3.5 flex gap-1.5">
      {members.slice(0, MAX_FACES).map((member) => (
        <AccountAvatar
          className="size-8.5"
          decorative
          image={member.image}
          key={member.id}
          name={member.name}
          shape="round"
        />
      ))}

      {canInvite ? (
        <span className="flex size-8.5 items-center justify-center rounded-full border-[1.5px] border-dashed border-control-dashed">
          <PlusIcon className="size-4 text-accent" />
        </span>
      ) : null}
    </div>
  );
}

export function HomeFacesSkeleton() {
  return (
    <div aria-hidden="true" className="mt-3.5 flex gap-1.5">
      {FACE_SKELETONS.map((face) => (
        <div className="skeleton size-8.5 rounded-full" key={face} />
      ))}
    </div>
  );
}
