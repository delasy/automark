"use client";

import { domAnimation, LazyMotion } from "motion/react";
import type { ReactNode } from "react";

interface AuthMotionProviderProps {
  children: ReactNode;
}

export function AuthMotionProvider({ children }: Readonly<AuthMotionProviderProps>) {
  return (
    <LazyMotion features={domAnimation} strict>
      {children}
    </LazyMotion>
  );
}
