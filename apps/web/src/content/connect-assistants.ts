import { MCP_URL } from "@huglead/shared/constants";
import { setupPrompt } from "../lib/setup-prompt";

export type ConnectAssistantId = "antigravity" | "chatgpt" | "claude" | "gemini" | "grok" | "other";

interface ConnectGuide {
  label: string;
  url: string;
}

export interface ConnectStep {
  showsUrl?: boolean;
  text: string;
}

export interface ConnectAssistant {
  firstPrompt?: string;
  guide?: ConnectGuide;
  id: ConnectAssistantId;
  limits: string;
  name: string;
  note?: string;
  steps: readonly ConnectStep[];
}

export const DEFAULT_CONNECT_ASSISTANT: ConnectAssistantId = "claude";

export const FIRST_PROMPT_REQUEST = "Set up Huglead for";

export const FIRST_PROMPT_WEBSITE = "yourwebsite.com";

export const FIRST_PROMPT = `${FIRST_PROMPT_REQUEST} ${FIRST_PROMPT_WEBSITE}.`;

export const OTHER_AGENT_PROMPT = `Set up Huglead for me. It finds people who ask in public for what I sell.

1. Add this remote MCP server to yourself, named huglead: ${MCP_URL}
   It uses streamable HTTP and signs in with OAuth. No API key is needed.
2. Start its sign-in. If I have to open a link, show it to me and wait.
3. If its tools only show up after a restart, tell me how to restart and what to send you then.
4. Then set up Huglead for ${FIRST_PROMPT_WEBSITE}.`;

export const CONNECT_ASSISTANTS: readonly ConnectAssistant[] = [
  {
    id: "claude",
    name: "Claude",
    limits: "Any plan. Free allows one custom connector.",
    steps: [
      { text: "Open [Connectors](https://claude.ai/customize/connectors)." },
      { text: "Select **Add**, then **Add custom connector**." },
      { text: "Paste this URL and select **Continue**.", showsUrl: true },
      { text: "Name it Huglead, keep options marked **Detected**, and select **Add**." },
      { text: "Select **Connect** and sign in." },
    ],
    note: "On Team or Enterprise, an Owner adds it first under **Organization settings > Connectors**.",
    guide: {
      label: "Claude's guide",
      url: "https://claude.com/docs/connectors/custom/add-unlisted",
    },
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    limits: `On the web. OpenAI lists Business and Enterprise/Edu.

On Plus or Pro? Check that you can see **Add custom MCP server** before you subscribe.`,
    steps: [
      { text: "Open **Plugins**, select the plus button, then **Add custom MCP server**." },
      { text: "Name it Huglead and paste this URL under **Connection**.", showsUrl: true },
      { text: "Choose **OAuth**." },
      {
        text: "Accept **I understand and want to continue**, then select **Create as a plugin**.",
      },
      { text: "Install the plugin, use it in a chat and sign in when asked." },
    ],
    guide: {
      label: "OpenAI's guide",
      url: "https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt",
    },
  },
  {
    id: "gemini",
    name: "Gemini app",
    limits: "Personal Google accounts, 18 or over, US, in English.",
    steps: [
      {
        text: "On a computer, open [gemini.google.com](https://gemini.google.com) and turn on History in settings.",
      },
      { text: "Open **Settings**, then **Connected Apps**." },
      { text: "Under **Custom apps**, paste this URL and select **Next**.", showsUrl: true },
      { text: "Finish the steps on screen and sign in to Huglead." },
      { text: "In a chat, type `@` and pick Huglead." },
    ],
    note: "Gemini confirms with you before changing anything.",
    guide: {
      label: "Google's guide",
      url: "https://support.google.com/gemini/answer/17209137",
    },
  },
  {
    id: "antigravity",
    name: "Antigravity",
    limits: "Desktop app. No plan limit listed.",
    steps: [
      {
        text: "Open **Plugins > Installed**. Under **MCP Servers**, select **Add MCP Server** (+), then **+\u00a0Custom**.",
      },
      { text: "Paste this URL into **Server URL** and select **Continue**.", showsUrl: true },
      { text: "Name it Huglead and select **Add**." },
      { text: "Select **Authenticate** and sign in to Huglead." },
      { text: "Paste the code into **Enter authorization code** and select **Submit**." },
    ],
    note: "If **MCP Servers** is missing, switch **Settings > General > Interface Layout** to **Software Engineering**.",
    guide: {
      label: "Antigravity's guide",
      url: "https://antigravity.google/docs/mcp",
    },
  },
  {
    id: "grok",
    name: "Grok",
    limits: "All Grok users.",
    steps: [
      { text: "Open [grok.com/connectors](https://grok.com/connectors)." },
      { text: "Select **New Connector**, then **Custom**." },
      { text: "Paste this URL and sign in.", showsUrl: true },
    ],
    note: "On Business or Enterprise, a team admin adds it first.",
    guide: {
      label: "Grok's guide",
      url: "https://docs.grok.com/grok/connectors",
    },
  },
  {
    id: "other",
    name: "Other",
    firstPrompt: setupPrompt(),
    limits: "Any assistant that accepts remote MCP servers with OAuth.",
    steps: [
      { text: "Open your assistant's connector or MCP settings." },
      { text: "Add a remote MCP server and paste this URL.", showsUrl: true },
      { text: "Sign in to Huglead when asked." },
    ],
  },
];
