export type Replacement = readonly [token: string, value: string];

const TOKEN_PATTERN = /\{\{\w+\}\}/g;
const BLOCK_PATTERN = /\{\{#(\w+)\}\}(.*?)\{\{\/\1\}\}/gs;

export function blockStart(name: string): string {
  return `{{#${name}}}`;
}

export function blockEnd(name: string): string {
  return `{{/${name}}}`;
}

export function keepBlocks(template: string, kept: ReadonlySet<string>): string {
  return template.replace(BLOCK_PATTERN, (_block, name: string, content: string) =>
    kept.has(name) ? keepBlocks(content, kept) : "",
  );
}

export function replaceTokens(input: string, replacements: readonly Replacement[]): string {
  const values = new Map<string, string>(replacements);
  return input.replace(TOKEN_PATTERN, (token) => values.get(token) ?? token);
}
