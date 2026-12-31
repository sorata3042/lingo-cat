---
name: review-comments
description: Pre-commit pass over the comments a diff adds. Deletes narration, keeps notes on outside constraints, and flags code that needs a comment to be understood. Use before committing code changes.
argument-hint: '[files]'
---

Review only the comments this change adds, in `$ARGUMENTS` if given, otherwise in every uncommitted code file.

1. Collect them: `git diff HEAD -U3` for tracked files (or for `$ARGUMENTS`), plus any untracked code file from `git status --short`. If no comment was added, say so and stop.
2. Judge each one by reading the code next to it:
    - **Keep** a note the code can't express: a browser, framework or vendor quirk, an upstream bug, a protocol or security rule, a non-obvious regex, a license header, JSDoc on a public API, or why the obvious approach fails. Check that it is true; trim it to the constraint.
    - **Delete** narration (lint already blocks commented-out code, TODOs and `eslint-disable`): what the code does, section banners, history ("changed from…", "new"), Story or Task numbers, and restated names or types.
    - **Fix the code** when the comment explains something surprising in our own code: rename, extract or tighten a type, then delete the comment. If that needs more than a small local edit, keep the comment and report it.
    - Unsure whether a warning is still true? Keep it and report it. Losing a real warning costs more than one extra line.
3. Leave comments the change didn't add alone, and never change behavior.
4. If you changed code, not only comments, run `npx tsc --noEmit` and the affected tests.
5. Report the counts (kept, deleted, code fixed) and anything left for the user. Don't commit.
