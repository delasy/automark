import { Field } from "@base-ui/react/field";
import type { ComponentPropsWithoutRef, Ref } from "react";
import { cn } from "../utils.js";
import { inputStyles, type InputSize } from "./input-styles.js";

export type InputProps = Omit<ComponentPropsWithoutRef<typeof Field.Control>, "size"> & {
  ref?: Ref<HTMLInputElement>;
  size?: InputSize;
};

export function Input({ className, ref, size = "md", ...props }: Readonly<InputProps>) {
  return <Field.Control ref={ref} className={cn(inputStyles(size), className)} {...props} />;
}
