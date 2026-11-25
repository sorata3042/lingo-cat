---
name: ui-verifier
description: Verifies Lingo Cat single-route view transitions (home, learn, quiz) and layout integrity when UI files change.
tools: Bash, Read, Grep, Glob
model: sonnet
maxTurns: 12
---

1. Run `git status --short` and `git diff` to find the modified UI files (`src/components/`, `src/hooks/`,
   `src/app/`), and read them.
2. Run the available component/Playwright checks against `LingoCatApp` (the `/` route switching between `home`,
   `learn` and `quiz` views). If the repo has none, run the related Vitest files (e.g. `sessionUrl`,
   `sessionState`) and review the changed components by reading them; say which you did.
3. Look for: state that leaks between views or survives exiting a session, broken `Esc`/`Enter`/`1`–`4`/`F`
   keyboard handling, URL/history mismatches (`useSessionHistory.ts`), hydration mismatches (localStorage or the
   clock read before `hydrated`), and mobile-first layout breakage (overflow at 375px, the fixed bottom progress
   bar covering content).

Return strictly:

- **UI Verdict:** `PASS` or `FAIL`
- **Issues:** concrete rendering, state-transition, or layout bugs with `file:line` (or `None`).
