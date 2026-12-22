---
name: quick-fix
description: Proves a reported bug's root cause, fixes it with a fail-first regression test and verifies the repro, unattended, in the current checkout; use for error-tracking, PR, log, screenshot or text reports. Leaves the change uncommitted. To ship a bug end to end, use start-feature --bug.
argument-hint: "<report> | cleanup"
allowed-tools: Read Write Bash Glob Grep Agent
---

# Quick Fix

You orchestrate per `.claude/guidance/feature-pipeline.md` § Stance: subagents investigate, edit and run the app; you act on their first lines. `<C>` is its § Subagent contract with `.factory/quick-fix-<stamp>/` as the run folder (`<stamp>` from `date -u +%Y%m%d-%H%M%S`, created first with `mkdir -p`). The argument `cleanup` runs § Cleanup only.

## 1. Intake

Turn the report into a **symptom statement**: what is observed, where, how to reproduce.

- Text or a screenshot: take it at face value (route, visible failure, error text).
- A pasted log or stack trace: write it verbatim to `.factory/quick-fix-<stamp>/report.txt`.
- Anything to fetch (a PR, an error-tracking issue, a report file): spawn `general-purpose` to save it under the run folder (`gh pr view <url> --comments`, `gh pr diff`, `gh pr checks`; error tracking through the session's tools, keeping stack frames, release, tags and first and last seen) and reply `OK: <symptom statement>` plus the paths.
- Several defects in one report: fix the most severe; list the rest in the final reply.

## 2. Investigate

Spawn 2 to 4 investigators in one message, one hypothesis each, split by boundary (request path, data layer, render path, config and env, the recent diff), not by file. `Explore` (`very thorough`) traces code; `general-purpose` runs a live repro (instrumentation, `curl`, a D1 read, a test, agent-browser) with § Instrumentation in its brief. Investigators edit no product code beyond marker-wrapped instrumentation. Each brief has the symptom, the hypothesis, the boundary, the artifact paths, `<C>`, and: "First line `OK: <proven | likely | unclear | ruled out> — <root cause in one line>`. Then: root cause (`file:line` and mechanism), evidence (literal log lines, output or stack frames), what is still missing, a fix sketch, the blast radius."

## 3. Adjudicate

Proven means all four hold:

1. One `file:line` (or config or data value) mechanically explains every symptom.
2. Direct evidence: an instrumented log line, a reproduced failure, a stack frame on it, or a value read from D1 or a response.
3. You can say why the healthy path works, or why it started failing now.
4. One fix removes the cause, with no "and maybe also".

Disagreement or indirect evidence → one more targeted round (instrument the disputed step, reproduce it); at most 2 extra rounds. Still unproven → fix the best-supported hypothesis only behind a regression test that reproduces the reported symptom and fails first; no such test possible → reply `FAIL: unproven — <leading hypothesis> — <what would settle it>` and stop.

## 4. Fix and verify

1. **Fix.** Spawn `implementer`: "Fix this bug. Symptom: <statement>. Root cause: `<file:line>` — <mechanism>. Evidence: <proof>. Fix: <fix>. Blast radius: <areas>. Stage: <`./scripts/stage.sh` line>. Fix the cause only. Write a regression test at the layer closest to the cause and show it fails without the fix; a cause in `scripts/` or `.claude/hooks/` gets a before-and-after run instead. <C>". A reply without the test path and its fail-first proof goes back once.
2. **Verify.** Spawn `general-purpose`: "Re-run this repro: <repro and the before evidence>. Reply `OK: fixed — <what you compared>` or `FAIL: <evidence it still fails>`. <C>". `FAIL:` → back to § 2 once with that evidence.
3. **Cleanup**, right after `OK: fixed`: § Cleanup.

Reply:

```
OK: <root cause file:line> — <fix> — test <path>
Evidence: <one line>; verify: <the verify line>
Uncommitted in this checkout.[ Not fixed: <other defects>]
```

## Instrumentation

Give this to write-capable investigators verbatim:

- Wrap every block in `// #debug-agent-start` … `// #debug-agent-end` and tag its output with the hypothesis it tests.
- Workers (`wrangler dev`) and browser code: `console.log("[debug-agent] [<hypothesis>] …")`; read it from the dev server's output and agent-browser's console. `node:fs` writes from a Worker never reach the checkout.
- Node processes (`next dev` server code, scripts, tests): ``fs.appendFileSync("<checkout root>/debug.log", `${new Date().toISOString()} [<hypothesis>] …\n`)``; clear it with `: > debug.log` before each round.
- agent-browser: `./dx.sh agent-browser skills get core` first, then `http://localhost:<WEB_PORT>` with the literal port from `./dx.sh printenv WEB_PORT`.

## Cleanup

Spawn `general-purpose`: "From the checkout root run `./scripts/strip-debug.sh` (on `FAIL: unstripped #debug-agent-start left in <files>`, delete those blocks by hand and rerun), `rm -f debug.log`, then the feature-pipeline.md § Gates for the workspaces it touched, and fix the fallout (orphaned imports). <C>". Print its first line.
