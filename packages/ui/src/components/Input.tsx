import { Field } from "@base-ui/react/field";
import { type ComponentPropsWithoutRef, type ReactNode, type Ref } from "react";
import { cn } from "../utils.js";
import { inputStyles, type InputSize } from "./input-styles.js";

export type InputProps = Omit<ComponentPropsWithoutRef<typeof Field.Control>, "size"> & {
  ref?: Ref<HTMLInputElement>;
  size?: InputSize;
};

export function Input({ className, ref, size = "md", ...props }: Readonly<InputProps>) {
  return <Field.Control ref={ref} className={cn(inputStyles(size), className)} {...props} />;
}

export interface InputGroupProps {
  leading?: ReactNode;
  trailing?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function InputGroup({ leading, trailing, className, children }: Readonly<InputGroupProps>) {
  return (
    <div className={cn("relative flex items-center", className)}>
      {leading !== undefined ? (
        <span className="pointer-events-none absolute left-3 flex items-center text-fg-subtle [&_svg]:size-4">
          {leading}
        </span>
      ) : null}
      <span
        className={cn(
          "flex-1",
          leading !== undefined && "[&>*]:pl-9",
          trailing !== undefined && "[&>*]:pr-9",
        )}
      >
        {children}
      </span>
      {trailing !== undefined ? (
        <span className="pointer-events-none absolute right-3 flex items-center text-fg-muted">
          {trailing}
        </span>
      ) : null}
    </div>
  );
}
