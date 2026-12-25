export type ProgressLineState = "active" | "done" | "waiting";

export interface ProgressLine {
  detail?: string;
  label: string;
  state: ProgressLineState;
}
