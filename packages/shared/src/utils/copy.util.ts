interface CountLabelOptions {
  plural?: string;
  shown?: string;
}

export function countLabel(
  count: number,
  singular: string,
  { plural = `${singular}s`, shown = String(count) }: CountLabelOptions = {},
): string {
  return `${shown} ${count === 1 ? singular : plural}`;
}
