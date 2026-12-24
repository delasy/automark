import type { Tool } from "./define-tool.js";

type ToolLoader = () => Promise<Tool>;

export const toolLoaders: ReadonlyArray<ToolLoader> = [
  async () => (await import("./set-product.tool.js")).setProductTool,
  async () => (await import("./get-product.tool.js")).getProductTool,
  async () => (await import("./update-product.tool.js")).updateProductTool,
  async () => (await import("./update-tracking.tool.js")).updateTrackingTool,
];

export async function loadTools(loaders: ReadonlyArray<ToolLoader> = toolLoaders): Promise<Tool[]> {
  const tools = await Promise.all(loaders.map((load) => load()));
  const names = new Set<string>();

  for (const { name } of tools) {
    if (names.has(name)) {
      throw new Error(`Two tools are named "${name}"`);
    }

    names.add(name);
  }

  return tools;
}
