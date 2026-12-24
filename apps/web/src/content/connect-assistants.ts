interface ConnectGuide {
  label: string;
  url: string;
}

export interface ConnectAssistant {
  guide: ConnectGuide;
  id: string;
  limits: string;
  name: string;
  note?: string;
  steps: string;
}

export const CONNECT_ASSISTANTS: readonly ConnectAssistant[] = [
  {
    id: "claude",
    name: "Claude",
    limits: "Any plan. Free allows one custom connector.",
    steps: `1. Open [Connectors](https://claude.ai/customize/connectors).
2. Select **Add**, then **Add custom connector**.
3. Paste the URL and select **Continue**.
4. Name it Huglead, keep options marked **Detected**, and select **Add**.
5. Select **Connect** and sign in.`,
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
    steps: `1. Open **Plugins**, select the plus button, then **Add custom MCP server**.
2. Name it Huglead and paste the URL under **Connection**.
3. Choose **OAuth**.
4. Accept **I understand and want to continue**, then select **Create as a plugin**.
5. Install the plugin, use it in a chat and sign in when asked.`,
    guide: {
      label: "OpenAI's guide",
      url: "https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt",
    },
  },
  {
    id: "gemini",
    name: "Gemini app",
    limits: "Personal Google accounts, 18 or over, US, in English.",
    steps: `1. On a computer, open [gemini.google.com](https://gemini.google.com) and turn on History in settings.
2. Open **Settings**, then **Connected Apps**.
3. Under **Custom apps**, paste the URL and select **Next**.
4. Finish the steps on screen and sign in to Huglead.
5. In a chat, type \`@\` and pick Huglead.`,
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
    steps: `1. Open **Plugins > Installed**. Under **MCP Servers**, select **Add MCP Server** (+), then **+\u00a0Custom**.
2. Paste the URL into **Server URL** and select **Continue**.
3. Name it Huglead and select **Add**.
4. Select **Authenticate** and sign in to Huglead.
5. Paste the code into **Enter authorization code** and select **Submit**.`,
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
    steps: `1. Open [grok.com/connectors](https://grok.com/connectors).
2. Select **New Connector**, then **Custom**.
3. Paste the URL and sign in.`,
    note: "On Business or Enterprise, a team admin adds it first.",
    guide: {
      label: "Grok's guide",
      url: "https://docs.grok.com/grok/connectors",
    },
  },
];
