interface ComboboxMatchProps {
  query: string;
  text: string;
}

export function ComboboxMatch({ query, text }: Readonly<ComboboxMatchProps>) {
  const needle = query.trim().toLowerCase();
  const start = needle === "" ? -1 : text.toLowerCase().indexOf(needle);

  if (start === -1) {
    return text;
  }

  const end = start + needle.length;

  return (
    <>
      {text.slice(0, start)}
      <span className="font-semibold text-fg underline decoration-1 underline-offset-3">
        {text.slice(start, end)}
      </span>
      {text.slice(end)}
    </>
  );
}
