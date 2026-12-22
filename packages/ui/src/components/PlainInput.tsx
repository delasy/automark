import { type ComponentPropsWithoutRef, type Ref } from "react";
import { cn } from "../utils.js";
import { inputStyles, type InputSize } from "./input-styles.js";

export interface PlainInputProps extends Omit<ComponentPropsWithoutRef<"input">, "size"> {
  ref?: Ref<HTMLInputElement>;
  size?: InputSize;
}

export function PlainInput({ className, ref, size = "md", ...props }: Readonly<PlainInputProps>) {
  return <input className={cn(inputStyles(size), className)} ref={ref} {...props} />;
}
