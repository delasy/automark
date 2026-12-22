"use client";

import { createContext, use, useMemo, type ReactNode } from "react";

export interface UiScope {
  linkPrefetch: boolean;
  portalContainer: HTMLElement | null;
}

const DEFAULT_UI_SCOPE: UiScope = { linkPrefetch: true, portalContainer: null };

const UiScopeContext = createContext<UiScope>(DEFAULT_UI_SCOPE);

interface UiScopeProviderProps {
  children: ReactNode;
  linkPrefetch?: boolean;
  portalContainer?: HTMLElement | null;
}

export function UiScopeProvider({
  children,
  linkPrefetch = DEFAULT_UI_SCOPE.linkPrefetch,
  portalContainer = DEFAULT_UI_SCOPE.portalContainer,
}: Readonly<UiScopeProviderProps>) {
  const scope = useMemo(() => ({ linkPrefetch, portalContainer }), [linkPrefetch, portalContainer]);

  return <UiScopeContext.Provider value={scope}>{children}</UiScopeContext.Provider>;
}

export function useUiScope(): UiScope {
  return use(UiScopeContext);
}
