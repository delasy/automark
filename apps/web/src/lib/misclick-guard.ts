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

export function createMisclickGuard(): MisclickGuard {
  let guarding = true;

  function subscribe(listener: Listener): () => void {
    const begunAfterGuard = new Set<string>();
    const listening = new AbortController();
    const { signal } = listening;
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
