export function withChoice<Choice extends string>(
  options: readonly Choice[],
  chosen: readonly Choice[],
  added: string,
): Choice[] {
  const wanted = new Set<string>([...chosen, added]);
  const next = options.filter((option) => wanted.has(option));
  return next.length === options.length ? [] : next;
}

export function toggledChoice<Choice extends string>(
  options: readonly Choice[],
  chosen: readonly Choice[],
  toggled: Choice,
): Choice[] {
  return chosen.includes(toggled)
    ? chosen.filter((choice) => choice !== toggled)
    : withChoice(options, chosen, toggled);
}
