"use client";

import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import { createContext, use, useState, type ComponentProps } from "react";
import { cn } from "../utils.js";
import {
  tabFaceStyles,
  tabIndicatorStyles,
  tabListStyles,
  tabStyles,
  type TabsLook,
} from "./tabs-styles.js";

type SlidingTabsVariant = TabsLook | "vertical";
type TabsVariant = SlidingTabsVariant | "tile";

interface TabsContextValue {
  switched: boolean;
  variant: TabsVariant;
}

const TabsContext = createContext<TabsContextValue>({ switched: false, variant: "underline" });

export type TabsProps = ComponentProps<typeof BaseTabs.Root> & {
  variant?: TabsVariant;
};

export function Tabs({ onValueChange, variant = "underline", ...props }: Readonly<TabsProps>) {
  const [switched, setSwitched] = useState(false);

  return (
    <TabsContext.Provider value={{ switched, variant }}>
      <BaseTabs.Root
        onValueChange={(value, details) => {
          if (details.reason === "none") {
            setSwitched(true);
          }
          onValueChange?.(value, details);
        }}
        orientation={variant === "vertical" ? "vertical" : "horizontal"}
        {...props}
      />
    </TabsContext.Provider>
  );
}

const activeTabBox = cn(
  "h-(--active-tab-height) w-(--active-tab-width)",
  "translate-x-(--active-tab-left) translate-y-(--active-tab-top)",
);

const indicatorStyles: Record<SlidingTabsVariant, string> = {
  pill: cn(tabIndicatorStyles.pill, activeTabBox),
  underline: cn(
    tabIndicatorStyles.underline,
    "w-(--active-tab-width) translate-x-(--active-tab-left)",
  ),
  vertical: cn(tabIndicatorStyles.pill, activeTabBox, "duration-240"),
};

function TabsIndicator({ variant }: Readonly<{ variant: SlidingTabsVariant }>) {
  return (
    <BaseTabs.Indicator className={cn("pointer-events-none absolute", indicatorStyles[variant])} />
  );
}

export function TabsList({
  children,
  className,
  ...props
}: Readonly<ComponentProps<typeof BaseTabs.List>>) {
  const { variant } = use(TabsContext);

  if (variant === "underline") {
    return (
      <div
        className={cn(
          "min-w-0 shrink-0 overflow-x-auto overscroll-x-contain pb-px",
          "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        )}
      >
        <BaseTabs.List
          {...props}
          className={cn(tabListStyles.underline, "w-max min-w-full", className)}
        >
          <TabsIndicator variant={variant} />
          {children}
        </BaseTabs.List>
      </div>
    );
  }

  if (variant === "tile") {
    return (
      <BaseTabs.List
        {...props}
        className={cn(
          "grid grid-cols-3 gap-1.5 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none",
          className,
        )}
      >
        {children}
      </BaseTabs.List>
    );
  }

  const styles =
    variant === "vertical"
      ? cn("relative flex w-50 flex-shrink-0 flex-col gap-0.5 border-r border-border p-2")
      : tabListStyles.pill;

  return (
    <BaseTabs.List {...props} className={cn(styles, className)}>
      <TabsIndicator variant={variant} />
      {children}
    </BaseTabs.List>
  );
}

const tabVariantStyles: Record<TabsVariant, string> = {
  ...tabStyles,
  tile: cn(
    "flex min-w-0 flex-col items-center gap-2 rounded-card px-1 pt-3.5 pb-2.5",
    "text-sm/5 font-medium text-fg-soft inset-ring inset-ring-transparent hover:bg-bg-hover",
    "data-active:bg-accent-wash data-active:text-accent-ink data-active:inset-ring-accent",
  ),
  vertical: cn("min-h-8 rounded-control-sm px-3 py-1.5 text-left text-sm font-medium"),
};

export function TabsTab({ className, ...props }: Readonly<ComponentProps<typeof BaseTabs.Tab>>) {
  const { variant } = use(TabsContext);

  return (
    <BaseTabs.Tab
      {...props}
      className={cn(
        tabFaceStyles,
        "cursor-pointer data-active:text-fg",
        "data-disabled:cursor-not-allowed data-disabled:opacity-45",
        tabVariantStyles[variant],
        className,
      )}
    />
  );
}

type TabsPanelProps = Omit<ComponentProps<typeof BaseTabs.Panel>, "render">;

export function TabsPanel({ className, ...props }: Readonly<TabsPanelProps>) {
  const { switched, variant } = use(TabsContext);

  return (
    <BaseTabs.Panel
      {...props}
      className={cn(
        variant === "tile"
          ? cn(
              "rounded-panel focus-visible:outline-2 focus-visible:-outline-offset-6",
              "focus-visible:outline-accent",
            )
          : "",
        switched ? "animate-panel-in" : "",
        className,
      )}
      render={(panelProps) => (
        <div {...panelProps} hidden={Boolean(panelProps.hidden) || Boolean(panelProps.inert)} />
      )}
    />
  );
}
