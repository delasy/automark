---
name: commit-name
description: Suggests one imperative commit name from staged changes or the full working tree when nothing is staged; use for commit-message and PR-title help and never stage or commit.
allowed-tools: Read Bash Glob Grep Agent
---

# Commit Name

Suggest one commit name for the commit scope. Output only: never stage, commit, stash or write.

## Flow

1. **Scope.** `git diff --cached --stat`.
   - Non-empty → **staged**: use `git diff --cached` below and ignore untracked files.
   - Empty → **working tree**: `git diff HEAD` plus `git ls-files --others --exclude-standard`. Both empty → say "no changes" and stop.
2. **Size.** Changed lines (plus `wc -l` of untracked files in working-tree scope):
   - Up to 500 lines and 10 files → read the scoped diff inline.
   - Up to 5,000 lines and 50 files → read it per top-level dir (`-- <area>`); skim, don't quote.
   - Larger → spawn `Explore` (`very thorough`) to summarize the diff by area, name the dominant theme and flag unrelated changes, replying `OK: <theme>` then under 400 words.
3. **Vocabulary.** `git log --oneline -20` for the verbs and subsystem names the repo uses. Borrow wording only.
4. **Subject.** Imperative, capitalized verb first (`Add`, `Fix`, `Update`, `Remove`, `Refactor`, `Rename`, `Bump`, `Move`). No `feat:`-style prefix, no trailing period, no PR number (the squash merge appends it), at most 72 characters (aim for 50). Never filler like "Update stuff".
5. **Description** only when the diff spans distinct concerns, the why isn't obvious from the paths, or the subject is forced vague. Never invent intent.
6. **Output** a fenced block ready to paste (subject, then a blank line and the optional description wrapped at 72), then _Why: <theme>._ and _Split? <yes/no, with a one-line split if yes>._
