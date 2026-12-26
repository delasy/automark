---
name: worktree
description: Creates, lists, adopts, or safely removes isolated managed Git worktrees, and moves a Claude Code session into one; use for concurrent Claude Code tasks.
---

# Worktree

`scripts/worktree.sh` manages every worktree; run it from a checkout and read its `usage` for the subcommands. Names: letters, digits and hyphens, starting with a letter or digit, up to 64 characters.

- **Move this session into a worktree**: EnterWorktree, or tell the user to start `claude --worktree <name>`, then check `pwd`. Under `.worktrees/`, the `WorktreeCreate` hook already provisioned it with `scripts/worktree.sh create`. Under `.claude/worktrees/`, Claude Code bypassed the hook: run `./scripts/worktree.sh adopt` in the foreground before any dev server, migration or test.
- **Create for a separate session**: `./scripts/worktree.sh create <name>` prints the absolute path on stdout; print `cd "<path>" && claude` for the user.
- **Adopt**: the SessionStart hook runs `adopt` in the background for a session that starts inside `.claude/worktrees/` and says so; wait for its log to end in the worktree path before dev servers, migrations or tests. `adopt <path>` also provisions a registered `.worktrees/<name>` on branch `worktree-<name>` that has no record. In a worktree outside the main checkout (made by another tool), run `./scripts/worktree.sh adopt` in the foreground once before any `./dx.sh` command; `list`, `remove` and `gc` don't cover it.
- **List / remove**: `./scripts/worktree.sh list`; `./scripts/worktree.sh remove <name>` from the main checkout after the session ends.

Creation branches `worktree-<name>` from a fresh `origin/main` and provisions ports, `.env` files and the dev container, then runs the new worktree's own `scripts/setup-checkout.sh` (install, build, database and Terraform init, each skippable with `HUGLEAD_WT_SKIP_INSTALL`, `HUGLEAD_WT_SKIP_DB` or `HUGLEAD_WT_SKIP_TF`). Only worktrees with a valid `.worktrees/.managed` record can be removed or collected.

Removal refuses dirty worktrees and branches with commits on neither `main` nor `origin/main`. `--force` drops those changes; use it only for a run whose PR merged or when the user asked. `gc` is conservative and runs from the session hooks.
