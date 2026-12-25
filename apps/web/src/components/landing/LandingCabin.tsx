"use client";

import { cn, prefersReducedMotion } from "@huglead/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { CABIN_SIGN_OFF, CABIN_WINDOW_OFF } from "./landing-photos";
import { LandingReveal } from "./LandingReveal";

interface LandingCabinProps {
  /** The photo with the lights on. */
  children: ReactNode;
  className?: string;
}

/** `lit` is the photo alone. The patches load in `loading` and cover its lights in `dark`. */
type CabinStage = "dark" | "lit" | "loading";

interface LightPatch {
  className: string;
  src: string;
}

/** Two pieces of the same photo with the lights off. Their edges are soft. */
const PATCHES: readonly LightPatch[] = [
  {
    className: cn("left-0 w-[48.958%] reveal-shown:duration-250"),
    src: CABIN_WINDOW_OFF,
  },
  {
    className: cn("left-[46.181%] w-[53.819%] reveal-shown:delay-180 reveal-shown:duration-700"),
    src: CABIN_SIGN_OFF,
  },
];

function savesData(): boolean {
  if (!("connection" in navigator)) {
    return false;
  }

  const { connection } = navigator;

  return (
    typeof connection === "object" &&
    connection !== null &&
    "saveData" in connection &&
    connection.saveData === true
  );
}

function isBelowScreen(element: HTMLElement): boolean {
  return element.getBoundingClientRect().top >= window.innerHeight;
}

/**
 * The cabin whose lights come on, once, when it comes into view: the window, then the sign. They are
 * on in the photo itself, and only a reader who has not reached the section yet gets it dark, so a
 * slow network, reduced motion or no JavaScript simply shows the lit cabin.
 */
export function LandingCabin({ children, className }: Readonly<LandingCabinProps>) {
  const ref = useRef<HTMLDivElement>(null);
  const loadedPatches = useRef(0);
  const [stage, setStage] = useState<CabinStage>("lit");

  useEffect(() => {
    const element = ref.current;
    const photo = element?.querySelector("img");

    if (
      element === null ||
      photo === null ||
      photo === undefined ||
      prefersReducedMotion() ||
      savesData()
    ) {
      return;
    }

    const loadPatches = () => {
      if (isBelowScreen(element)) {
        setStage("loading");
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) {
          return;
        }

        observer.disconnect();

        if (photo.complete) {
          loadPatches();
        } else {
          photo.addEventListener("load", loadPatches, { once: true });
        }
      },
      { rootMargin: "0px 0px 150%" },
    );
    observer.observe(element);

    return () => {
      observer.disconnect();
      photo.removeEventListener("load", loadPatches);
    };
  }, []);

  const handlePatchLoad = () => {
    loadedPatches.current += 1;

    if (
      loadedPatches.current === PATCHES.length &&
      ref.current !== null &&
      isBelowScreen(ref.current)
    ) {
      setStage("dark");
    }
  };

  return (
    <div className={className} ref={ref}>
      {children}
      <LandingReveal className="absolute top-[46.806%] left-[46.5%] h-[39.98%] w-[36%]">
        {stage === "lit"
          ? null
          : PATCHES.map(({ className: patchClassName, src }) => (
              <img
                alt=""
                className={cn(
                  "absolute inset-y-0 h-full max-w-none opacity-0",
                  "reveal-shown:transition-opacity",
                  stage === "dark" ? "reveal-waiting:opacity-100" : "",
                  patchClassName,
                )}
                decoding="sync"
                key={src}
                onLoad={handlePatchLoad}
                src={src}
              />
            ))}
      </LandingReveal>
    </div>
  );
}
