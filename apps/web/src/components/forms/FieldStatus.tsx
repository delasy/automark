import { cn, Text } from "@huglead/ui";
import { limitNotice } from "../../lib/typed-values";

export interface FieldNotice {
  isShown: boolean;
  text: string;
}

export interface FieldProblem {
  text: string;
}

interface FieldStatusProps {
  id: string;
  isFull: boolean;
  limitId: string;
  maxItems: number;
  notice: FieldNotice | null;
  problem: FieldProblem | null;
}

export function FieldStatus({
  id,
  isFull,
  limitId,
  maxItems,
  notice,
  problem,
}: Readonly<FieldStatusProps>) {
  const limit = limitNotice(maxItems);
  const text = problem?.text ?? notice?.text;
  const isRepeated = isFull && text === limit;
  const isShown = !isRepeated && (problem !== null || notice?.isShown === true);
  const tone = problem === null ? "text-fg-muted" : "text-danger";

  return (
    <>
      {isFull ? (
        <Text className={cn("text-dense/4.5", isRepeated ? tone : "text-fg-muted")} id={limitId}>
          {limit}
        </Text>
      ) : null}
      <Text
        className={cn(isShown ? "-mt-1 text-dense/4.5 wrap-anywhere" : "sr-only", tone)}
        id={id}
        role="status"
      >
        {text}
      </Text>
    </>
  );
}
