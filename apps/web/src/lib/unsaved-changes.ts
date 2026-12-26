import { createStore } from "zustand/vanilla";

type Leave = () => void;

type FinishSave = () => Promise<void>;

interface UnsavedForms {
  forms: number;
  isReleased: boolean;
  leave: Leave | null;
}

interface UnsavedChangesState extends UnsavedForms {
  saves: readonly FinishSave[];
}

const NOTHING_UNSAVED: UnsavedForms = { forms: 0, isReleased: false, leave: null };

export const unsavedChangesStore = createStore<UnsavedChangesState>()(() => ({
  ...NOTHING_UNSAVED,
  saves: [],
}));

const { getState, setState } = unsavedChangesStore;

export function hasUnsavedChanges({ forms, isReleased }: UnsavedChangesState): boolean {
  return forms > 0 && !isReleased;
}

export function hasUnfinishedSaves({ saves }: UnsavedChangesState): boolean {
  return saves.length > 0;
}

export function hasSeveralUnsavedForms({ forms }: UnsavedChangesState): boolean {
  return forms > 1;
}

export function isAskingToLeave({ leave }: UnsavedChangesState): boolean {
  return leave !== null;
}

export function trackUnsavedForm(): () => void {
  setState(({ forms }) => ({ forms: forms + 1 }));

  return () => setState(({ forms }) => (forms === 1 ? NOTHING_UNSAVED : { forms: forms - 1 }));
}

// A change that saves itself, from the edit until the answer. Only closing the tab can lose it.
export function trackSave(finish: FinishSave): () => void {
  setState(({ saves }) => ({ saves: [...saves, finish] }));

  return () => setState(({ saves }) => ({ saves: saves.filter((save) => save !== finish) }));
}

export async function finishSaves(): Promise<void> {
  await Promise.all(getState().saves.map((finish) => finish()));
}

export function stayOnPage(): void {
  setState({ leave: null });
}

export function leaveFreely(): void {
  setState(({ forms }) => ({ isReleased: forms > 0, leave: null }));
}

export function leavePage(): void {
  const { leave } = getState();

  leaveFreely();
  leave?.();
}

export function leaveOnceSure(leave: Leave): void {
  if (hasUnsavedChanges(getState())) {
    setState({ leave });
  } else {
    leave();
  }
}

function askBeforeLeaving(event: Event, leave: Leave): void {
  if (hasUnsavedChanges(getState())) {
    event.preventDefault();
    setState({ leave });
  }
}

type PageAddress = Pick<Location, "pathname" | "search">;

function isCurrentPage({ pathname, search }: PageAddress): boolean {
  return pathname === window.location.pathname && search === window.location.search;
}

function opensElsewhere(event: MouseEvent, link: HTMLAnchorElement): boolean {
  return (
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    link.hasAttribute("download") ||
    (link.target !== "" && link.target !== "_self") ||
    link.origin !== window.location.origin
  );
}

function linkOut(event: MouseEvent): string | null {
  const link =
    event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;

  return link === null || opensElsewhere(event, link) || isCurrentPage(link)
    ? null
    : `${link.pathname}${link.search}${link.hash}`;
}

export function guardClosing(): () => void {
  const listeners = new AbortController();
  window.addEventListener("beforeunload", (event) => event.preventDefault(), {
    signal: listeners.signal,
  });

  return () => listeners.abort();
}

export function guardLeaving(open: (href: string) => void): () => void {
  const listeners = new AbortController();
  const { signal } = listeners;

  document.addEventListener(
    "click",
    (event) => {
      const href = linkOut(event);

      if (href !== null) {
        askBeforeLeaving(event, () => open(href));
      }
    },
    { capture: true, signal },
  );

  window.addEventListener(
    "beforeunload",
    (event) => {
      if (hasUnsavedChanges(getState())) {
        event.preventDefault();
      }
    },
    { signal },
  );

  if ("navigation" in window) {
    const { navigation } = window;

    navigation.addEventListener(
      "navigate",
      (event) => {
        const { key, sameDocument, url } = event.destination;
        const goesBackOrForward = event.navigationType === "traverse" && event.cancelable;

        if (goesBackOrForward && sameDocument && !isCurrentPage(new URL(url))) {
          askBeforeLeaving(event, () => navigation.traverseTo(key));
        }
      },
      { signal },
    );
  }

  return () => listeners.abort();
}
