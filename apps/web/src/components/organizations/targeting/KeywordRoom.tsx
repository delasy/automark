import { Text } from "@huglead/ui";

interface KeywordRoomProps {
  notes: readonly string[];
}

export function KeywordRoom({ notes }: Readonly<KeywordRoomProps>) {
  return (
    <div className="flex flex-col gap-1">
      {notes.map((note) => (
        <Text className="text-dense/4.5 text-pretty wrap-anywhere text-fg-muted" key={note}>
          {note}
        </Text>
      ))}
    </div>
  );
}
