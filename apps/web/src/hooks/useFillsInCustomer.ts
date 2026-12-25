"use client";

import type { ProductDto } from "@huglead/shared/dtos";
import { useState } from "react";
import { isReadingWebsite } from "../lib/onboarding-steps";

interface UseFillsInCustomer {
  fillIn: () => void;
  fillsInCustomer: boolean;
}

export function useFillsInCustomer(product: ProductDto | null): UseFillsInCustomer {
  const [fillsInCustomer, setFillsInCustomer] = useState(false);

  if (fillsInCustomer && isReadingWebsite(product)) {
    setFillsInCustomer(false);
  }

  return { fillIn: () => setFillsInCustomer(true), fillsInCustomer };
}
