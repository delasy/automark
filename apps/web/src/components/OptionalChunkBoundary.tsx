"use client";

import { Component, type ReactNode } from "react";
import { reportError } from "../lib/error-reporting";

interface OptionalChunkBoundaryProps {
  children: ReactNode;
  name: string;
}

interface OptionalChunkBoundaryState {
  failed: boolean;
}

export class OptionalChunkBoundary extends Component<
  Readonly<OptionalChunkBoundaryProps>,
  OptionalChunkBoundaryState
> {
  public override state: OptionalChunkBoundaryState = { failed: false };

  public static getDerivedStateFromError(): OptionalChunkBoundaryState {
    return { failed: true };
  }

  public override componentDidCatch(error: Error): void {
    reportError(error, { tags: { optional_widget: this.props.name } });
  }

  public override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}
