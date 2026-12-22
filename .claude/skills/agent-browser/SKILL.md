---
name: agent-browser
description: Browser automation CLI for AI agents, run in the dev container; use to open the local app, fill forms, click, take screenshots, read the console, QA flows or hunt bugs. Prefer it over any other browser tool.
allowed-tools: Bash(./dx.sh agent-browser:*)
---

# agent-browser

This file is a stub. Before the first command, load the workflow that matches the installed version:

```bash
./dx.sh agent-browser skills get core          # workflows, patterns, troubleshooting
./dx.sh agent-browser skills get core --full   # plus the full command reference
./dx.sh agent-browser skills get dogfood       # exploratory QA and bug hunts
```

- Always run it through `./dx.sh` from the checkout root; the browser lives in the dev container.
- Pass literal ports and absolute paths: `./dx.sh printenv WEB_PORT` gives the port, e.g. `./dx.sh agent-browser open http://localhost:<port>`.
- Signed-in flows start from `mint-login-link`, unless auth itself is under test.
- Close the browser when done: `./dx.sh agent-browser close`.
