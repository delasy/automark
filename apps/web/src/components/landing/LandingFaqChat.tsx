"use client";

import { Button, cn, Heading, prefersReducedMotion, Text } from "@huglead/ui";
import { type MouseEvent, type ReactNode, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { LandingTyped } from "./LandingTyped";
import { WarmEdge } from "./WarmEdge";

export interface LandingFaqEntry {
  answer: string;
  id: string;
  /** Drawn under the answer. */
  logos: ReactNode;
  question: string;
}

interface LandingFaqChatProps {
  hint: string;
  /** The questions the chat starts with. */
  opening: readonly LandingFaqEntry[];
  /** The questions the reader can ask. */
  waiting: readonly LandingFaqEntry[];
}

interface FaqMessageProps {
  entry: LandingFaqEntry;
  isAsked: boolean;
  isNewest: boolean;
}

const MOVE_TIMING = {
  duration: 350,
  easing: "cubic-bezier(0.45, 0, 0.1, 1)",
} as const satisfies KeyframeAnimationOptions;

function messageId(id: string): string {
  return `question-${id}`;
}

/** Glides an element to where it already is, from `x` and `y` pixels away. */
function glideFrom(element: HTMLElement, x: number, y: number, scale = 1): void {
  element.animate(
    [{ transform: `translate(${x}px, ${y}px) scale(${scale})` }, { transform: "none" }],
    MOVE_TIMING,
  );
}

/** A question on the right and its answer on the left. `data-reveal` makes a new one type itself. */
function FaqMessage({
  entry: { answer, id, logos, question },
  isAsked,
  isNewest,
}: Readonly<FaqMessageProps>) {
  return (
    <li
      className={cn("flex-col gap-4 sm:gap-4.5", isAsked ? "flex" : "hidden noscript:flex")}
      data-reveal={isNewest ? "shown" : undefined}
      id={messageId(id)}
    >
      <div
        className={cn(
          "relative origin-top-left self-end bg-bg px-4.5 py-3 sm:px-5.5 sm:py-3.5",
          "rounded-landing-tile rounded-br-landing-tail shadow-landing-question",
          "focus-visible:outline-3 focus-visible:outline-landing-focus",
        )}
        data-question=""
        tabIndex={-1}
      >
        <Heading className="text-lead/6.25 font-medium tracking-snug sm:text-lg/6.75" level={3}>
          {question}
        </Heading>
        {isNewest ? (
          <WarmEdge className="inset-x-5 noscript:hidden reveal-shown:[animation-delay:350ms]" />
        ) : null}
      </div>

      <div className="max-w-155">
        <Text
          className={cn(
            "text-lg/6.75 tracking-snug max-[24rem]:text-pretty min-[30rem]:text-pretty",
            "sm:text-landing-21/8 sm:tracking-landing-answer",
          )}
        >
          <LandingTyped className="reveal-shown:[animation-delay:350ms] reveal-shown:[animation-duration:600ms]">
            {answer}
          </LandingTyped>
        </Text>
        {logos}
      </div>
    </li>
  );
}

/**
 * Every answer is in the server's HTML, and without JavaScript all of them show. A question the
 * reader taps moves from the row below into the chat, where its answer types itself.
 */
export function LandingFaqChat({ hint, opening, waiting }: Readonly<LandingFaqChatProps>) {
  const [askedIds, setAskedIds] = useState<readonly string[]>([]);
  const chatRef = useRef<HTMLUListElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);

  const shownIds = new Set([...opening.map(({ id }) => id), ...askedIds]);
  const asked = askedIds.flatMap((id) => waiting.filter((entry) => entry.id === id));
  const unasked = waiting.filter(({ id }) => !shownIds.has(id));
  const newestId = askedIds.at(-1) ?? opening.at(-1)?.id;

  const ask = (id: string, event: MouseEvent<HTMLButtonElement>) => {
    const chip = event.currentTarget;
    const chips = Array.from(trayRef.current?.querySelectorAll("button") ?? []);
    const position = chips.indexOf(chip);
    const nextChip = chips[position + 1] ?? chips[position - 1];

    const chipBox = chip.getBoundingClientRect();
    const trayTop = trayRef.current?.getBoundingClientRect().top;
    const others = chips
      .filter((other) => other !== chip)
      .map((element) => ({ element, from: element.getBoundingClientRect() }));

    flushSync(() => setAskedIds([...askedIds, id]));

    const question = chatRef.current?.querySelector<HTMLElement>(
      `#${messageId(id)} [data-question]`,
    );
    /* The tapped chip is gone. A keyboard reader's page follows the focus, a tapped page stays. */
    (nextChip ?? question)?.focus({ preventScroll: event.detail > 0 });

    if (question === null || question === undefined || prefersReducedMotion()) {
      return;
    }

    const tray = trayRef.current;
    const moved = [tray, ...others.map(({ element }) => element)];

    for (const animation of moved.flatMap((element) => element?.getAnimations() ?? [])) {
      animation.cancel();
    }

    const questionBox = question.getBoundingClientRect();
    const trayShift =
      tray === null || trayTop === undefined ? 0 : trayTop - tray.getBoundingClientRect().top;
    const glides = others.map(({ element, from }) => {
      const to = element.getBoundingClientRect();

      return { element, x: from.left - to.left, y: from.top - to.top - trayShift };
    });

    glideFrom(
      question,
      chipBox.left - questionBox.left,
      chipBox.top - questionBox.top,
      chipBox.width / questionBox.width,
    );

    if (tray !== null) {
      glideFrom(tray, 0, trayShift);
    }

    for (const { element, x, y } of glides) {
      glideFrom(element, x, y);
    }
  };

  return (
    <>
      <ul aria-live="polite" className="relative z-1 flex flex-col gap-8 sm:gap-9" ref={chatRef}>
        {[...opening, ...asked, ...unasked].map((entry) => (
          <FaqMessage
            entry={entry}
            isAsked={shownIds.has(entry.id)}
            isNewest={entry.id === newestId}
            key={entry.id}
          />
        ))}
      </ul>

      {unasked.length === 0 ? null : (
        <div
          className="flex flex-col gap-4 border-t border-fg/12 pt-8 max-sm:items-end noscript:hidden"
          ref={trayRef}
        >
          <Text className="text-label/5 text-landing-fg-dusk">{hint}</Text>
          <ul
            className={cn(
              "flex flex-wrap gap-2.5 max-sm:flex-col max-sm:items-end sm:gap-3",
              "landing-panel:flex-nowrap",
              askedIds.length === 0 ? "landing-panel:justify-between" : "landing-panel:gap-x-8.5",
            )}
          >
            {unasked.map(({ id, question }) => (
              <li key={id}>
                <Button
                  aria-controls={messageId(id)}
                  onClick={(event) => ask(id, event)}
                  size="marketing-chip"
                  variant="marketing-chip"
                >
                  {question}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
