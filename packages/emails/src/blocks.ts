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
