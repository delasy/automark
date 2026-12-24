import {
  ArrowLeftIcon,
  ChevronDownIcon,
  ChevronUpDownIcon,
  Cog6ToothIcon,
  CreditCardIcon,
  EllipsisHorizontalIcon,
  EnvelopeIcon,
  UserPlusIcon,
  UsersIcon,
} from "@heroicons/react/24/outline";
import { Chip, cn } from "@huglead/ui";
import type { ComponentType, ReactNode } from "react";
import { initialsOf } from "../../lib/initials";
import { LogoTile } from "../LogoTile";

interface PreviewNavItem {
  icon: ComponentType<{ className?: string }>;
  label: string;
}

interface PreviewMember {
  email: string;
  name: string;
  role: "Admin" | "Member" | "Owner";
  tint: string;
}

const TEAM_NAME = "Northpeak";
const PAGE_TITLE = "Members";
const INVITED_EMAIL = "tom@northpeak.example";

const SETTINGS_NAV: readonly PreviewNavItem[] = [
  { icon: Cog6ToothIcon, label: "General" },
  { icon: CreditCardIcon, label: "Billing" },
  { icon: UsersIcon, label: PAGE_TITLE },
];

const MEMBERS: readonly PreviewMember[] = [
  {
    email: "leo@northpeak.example",
    name: "Leo Martins",
    role: "Owner",
    tint: cn("bg-accent-tint text-accent-ink"),
  },
  {
    email: "amara@northpeak.example",
    name: "Amara Diallo",
    role: "Admin",
    tint: cn("bg-warning-tint text-warning-ink"),
  },
  {
    email: "daniel@northpeak.example",
    name: "Daniel Frost",
    role: "Member",
    tint: cn("bg-success-tint text-success-ink"),
  },
  {
    email: "sofia@northpeak.example",
    name: "Sofia Marchetti",
    role: "Member",
    tint: cn("bg-danger-tint text-danger-ink"),
  },
];

const TABLE_COLUMNS = cn("md:grid-cols-[2.25rem_10.625rem_minmax(0,1fr)_7.25rem_2rem] md:gap-x-3");

const AVATAR_CLASS = cn(
  "row-span-2 flex size-9 items-center justify-center rounded-full md:row-span-1",
);

interface PreviewNavRowProps {
  item: PreviewNavItem;
  selected?: boolean;
}

function PreviewNavRow({ item, selected = false }: Readonly<PreviewNavRowProps>) {
  const Icon = item.icon;

  return (
    <div
      className={cn(
        "flex h-9 items-center gap-2.5 rounded-control px-2.5 text-sm/5 font-medium",
        selected ? "bg-bg text-fg shadow-nav" : "text-sidebar-ink",
      )}
    >
      <Icon className={cn("size-4.5 shrink-0", selected ? "text-accent" : "text-sidebar-icon")} />
      {item.label}
    </div>
  );
}

function PreviewSidebar() {
  return (
    <div className="flex w-54.5 shrink-0 flex-col pt-3.5 pr-2 pl-3.5 max-lg:hidden">
      <div className="mb-3.5 flex h-11 items-center gap-2.5 pr-2.5 pl-2">
        <LogoTile />
        <span className="flex-1 text-card/5.5 font-semibold">{TEAM_NAME}</span>
        <ChevronUpDownIcon className="size-4.25 shrink-0 text-sidebar-icon" />
      </div>

      <PreviewNavRow item={{ icon: ArrowLeftIcon, label: "Back" }} />

      <span className="px-2.5 pt-4 pb-1.5 text-chip/4.5 text-sidebar-label">Team settings</span>

      <div className="flex flex-col gap-0.5">
        {SETTINGS_NAV.map((item) => (
          <PreviewNavRow item={item} key={item.label} selected={item.label === PAGE_TITLE} />
        ))}
      </div>
    </div>
  );
}

interface PreviewRowProps {
  avatar: ReactNode;
  detail: string;
  removable?: boolean;
  role: ReactNode;
  title: ReactNode;
}

function PreviewRow({ avatar, detail, removable = true, role, title }: Readonly<PreviewRowProps>) {
  return (
    <div
      className={cn(
        "grid h-15.75 grid-cols-[2.25rem_minmax(0,1fr)_auto] content-center items-center gap-x-2.5",
        "border-t border-border px-3.5 md:px-5",
        "max-md:first:h-15.5 max-md:first:border-t-0",
        TABLE_COLUMNS,
      )}
    >
      {avatar}
      <span className="truncate text-row/5.25 font-medium md:text-sm/5">{title}</span>
      <span
        className={cn(
          "col-start-2 truncate text-dense/4.75 text-fg-muted",
          "md:col-start-auto md:text-sm/5",
        )}
      >
        {detail}
      </span>
      <span className="col-start-3 row-span-2 row-start-1 flex md:col-start-auto md:row-span-1">
        {role}
      </span>
      {removable ? (
        <EllipsisHorizontalIcon className="size-4.5 justify-self-center text-fg-muted max-md:hidden" />
      ) : null}
    </div>
  );
}

interface PreviewRoleSelectProps {
  role: string;
}

function PreviewRoleSelect({ role }: Readonly<PreviewRoleSelectProps>) {
  return (
    <span
      className={cn(
        "flex items-center gap-0.75 text-sm/5 font-medium text-fg-soft",
        "md:h-8.5 md:w-full md:justify-between md:rounded-control-sm md:bg-bg-control md:pr-2.5",
        "md:pl-3 md:font-normal md:text-fg md:ring md:ring-border-strong",
      )}
    >
      {role}
      <ChevronDownIcon className="size-3.5 shrink-0 text-fg-muted md:hidden" />
      <ChevronUpDownIcon className="size-4 shrink-0 text-fg-muted max-md:hidden" />
    </span>
  );
}

function PreviewTable() {
  return (
    <div className="overflow-clip rounded-panel bg-bg shadow-panel">
      <div
        className={cn(
          "grid h-10 items-center bg-bg-elevated px-5 text-dense/4.75 font-medium text-fg-muted",
          "max-md:hidden",
          TABLE_COLUMNS,
        )}
      >
        <span className="col-span-2">Name</span>
        <span>Email</span>
        <span>Role</span>
      </div>

      <div>
        {MEMBERS.map(({ email, name, role, tint }) => (
          <PreviewRow
            avatar={
              <span className={cn(AVATAR_CLASS, "text-dense/none font-medium", tint)}>
                {initialsOf(name)}
              </span>
            }
            detail={email}
            key={email}
            removable={role !== "Owner"}
            role={
              role === "Owner" ? (
                <Chip color="accent">{role}</Chip>
              ) : (
                <PreviewRoleSelect role={role} />
              )
            }
            title={
              role === "Owner" ? (
                <>
                  {name} <span className="ml-0.5 font-normal text-fg-muted">(you)</span>
                </>
              ) : (
                name
              )
            }
          />
        ))}

        <PreviewRow
          avatar={
            <span className={cn(AVATAR_CLASS, "bg-accent-wash text-accent")}>
              <EnvelopeIcon className="size-4.5" />
            </span>
          }
          detail="Invited by Leo Martins"
          role={<Chip>Member</Chip>}
          title={INVITED_EMAIL}
        />
      </div>
    </div>
  );
}

export function LandingPreview() {
  return (
    <div
      aria-hidden="true"
      className="relative mt-9 w-full max-w-280 select-none md:mt-13 lg:min-h-118 lg:flex-1"
      inert
    >
      <div
        className={cn(
          "rounded-auth bg-white/42 px-2 pt-4 pb-2 shadow-window-sm",
          "lg:absolute lg:inset-x-0 lg:top-0 lg:flex lg:h-full lg:min-h-150 lg:rounded-b-none",
          "lg:rounded-t-feature lg:p-0 lg:shadow-window",
          "lg:bg-linear-to-b/srgb lg:from-window-top lg:to-window-low lg:to-[420px]",
        )}
      >
        <PreviewSidebar />

        <div className="flex min-w-0 flex-1 flex-col lg:pt-5.5 lg:pr-6 lg:pl-3.5">
          <div className="mr-1 mb-3.5 ml-2 flex items-center justify-between lg:mx-0 lg:mb-4.5">
            <span
              className={cn(
                "text-heading-20 font-semibold tracking-snug",
                "lg:text-heading-24 lg:tracking-heading",
              )}
            >
              {PAGE_TITLE}
            </span>
            <span
              className={cn(
                "flex h-8 items-center gap-1.75 rounded-control-sm bg-accent px-3 text-label/5",
                "font-medium text-accent-fg shadow-solid",
                "lg:h-9 lg:rounded-control lg:px-3.5 lg:text-sm/5",
              )}
            >
              <UserPlusIcon className="size-4.25" />
              Invite member
            </span>
          </div>

          <PreviewTable />
        </div>
      </div>
    </div>
  );
}
