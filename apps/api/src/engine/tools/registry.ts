import type { Tool } from "./define-tool.js";

type ToolLoader = () => Promise<Tool>;

export const toolLoaders: ReadonlyArray<ToolLoader> = [
  async () => (await import("./get-started.tool.js")).getStarted,
  async () => (await import("./manage-billing.tool.js")).manageBilling,
  async () => (await import("./set-product.tool.js")).setProductTool,
  async () => (await import("./get-product.tool.js")).getProductTool,
  async () => (await import("./update-product.tool.js")).updateProductTool,
  async () => (await import("./confirm-setup.tool.js")).confirmSetupTool,
  async () => (await import("./update-tracking.tool.js")).updateTrackingTool,
  async () => (await import("./list-leads.tool.js")).listLeadsTool,
  async () => (await import("./get-lead.tool.js")).getLeadTool,
  async () => (await import("./get-templates.tool.js")).getTemplatesTool,
  async () => (await import("./update-template.tool.js")).updateTemplateTool,
  async () => (await import("./record-outcomes.tool.js")).recordOutcomesTool,
  async () => (await import("./get-report.tool.js")).getReportTool,
  async () => (await import("./get-playbook.tool.js")).getPlaybookTool,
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
