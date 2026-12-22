import { Children, createElement, type ReactElement, type ReactNode } from "react";
import { cn } from "../utils.js";

function capTrimmed(text: string, key: string): ReactElement {
  return createElement("span", { className: cn("[text-box:trim-both_cap_alphabetic]"), key }, text);
}

export function trimToCap(children: ReactNode): ReactNode[] {
  const parts: ReactNode[] = [];
  let run = "";
  let runs = 0;

  const flush = () => {
    if (run.trim() !== "") {
      parts.push(capTrimmed(run, `text-${runs}`));
      runs += 1;
    }

    run = "";
  };

  for (const child of Children.toArray(children)) {
    if (typeof child === "string" || typeof child === "number") {
      run += String(child);
    } else {
      flush();
      parts.push(child);
    }
  }

  flush();

  return parts;
}
