type Listener = () => void;

export interface MisclickGuard {
  isGuarding: () => boolean;
  subscribe: (listener: Listener) => () => void;
}

export const MISCLICK_GUARD_MS = 500;

function mousePress({ button }: MouseEvent): string {
  return `mouse ${button}`;
}

function pointerPress({ pointerId }: PointerEvent): string {
  return `pointer ${pointerId}`;
}

function keyPress({ code }: KeyboardEvent): string {
  return `key ${code}`;
}

// Another page can put this one under a click or a key press meant for something else. The guard
// lasts until this page has been in front for a moment, and a press counts only when all of it
// comes after that: the release of any other press starts the guard over before the browser turns
// it into a click. Only the timer ends the guard, so an event that never comes can't hold it up.
export function createMisclickGuard(): MisclickGuard {
  let guarding = true;

  function subscribe(listener: Listener): () => void {
    const begunAfterGuard = new Set<string>();
    const listening = new AbortController();
    const { signal } = listening;
    // Capturing, because a toast or a menu may keep its presses to itself.
    const everyPress = { capture: true, signal };
    let timer: ReturnType<typeof setTimeout> | undefined;

    function restart(): void {
      clearTimeout(timer);
      timer = setTimeout(() => {
        guarding = false;
        listener();
      }, MISCLICK_GUARD_MS);
      begunAfterGuard.clear();
      guarding = true;
      listener();
    }

    function startPress(press: string): void {
      if (guarding) {
        restart();
      } else {
        begunAfterGuard.add(press);
      }
    }

    function endPress(press: string): void {
      if (!begunAfterGuard.delete(press)) {
        restart();
      }
    }

    function handleKeyDown(event: KeyboardEvent): void {
      const press = keyPress(event);

      if (!event.repeat) {
        startPress(press);
      } else if (!begunAfterGuard.has(press)) {
        restart();
      }
    }

    function handlePageShow(event: PageTransitionEvent): void {
      if (event.persisted) {
        restart();
      }
    }

    window.addEventListener("focus", restart, { signal });
    window.addEventListener("pageshow", handlePageShow, { signal });
    document.addEventListener("visibilitychange", restart, { signal });

    window.addEventListener("keydown", handleKeyDown, everyPress);
    window.addEventListener("keyup", (event) => endPress(keyPress(event)), everyPress);
    window.addEventListener("pointerdown", (event) => startPress(pointerPress(event)), everyPress);
    window.addEventListener("pointerup", (event) => endPress(pointerPress(event)), everyPress);
    // A mouse button pressed while another is held sends no pointer events of its own.
    window.addEventListener("mousedown", (event) => startPress(mousePress(event)), everyPress);
    window.addEventListener("mouseup", (event) => endPress(mousePress(event)), everyPress);
    restart();

    return () => {
      listening.abort();
      clearTimeout(timer);
    };
  }

  return { isGuarding: () => guarding, subscribe };
}
