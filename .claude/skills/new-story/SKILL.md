---
name: new-story
description: Turns a rough feature idea, bug or tech-debt finding into a groomed Story in .ai/BOARD.md that run-story can execute without further questions.
argument-hint: '<idea>'
---

Turn `$ARGUMENTS` into one Story in `.ai/BOARD.md`. Don't write app code, create a branch or commit.

1. **Check it is new.** Grep the Story headings in `.ai/BOARD.md` (Upcoming, On Hold and Parked Ideas) and `.ai/SHIPPED.md`. If one already covers the idea, STOP and offer to extend it instead.
2. **Ground it.** Grep the `.ai/ARCHITECTURE.md` headings and read only the sections the idea touches, then the source it would change. For a bug, find the cause and name it in the Story. Never list a file, function or behavior you haven't seen.
3. **Walk through it as the learner**, mid-use as well as at the start. For any question or quiz UI, nothing on screen may reveal the answer while it is unanswered.
4. **Settle open choices.** Ask the user, in a single AskUserQuestion call, only about choices that change what gets built. Decide the rest and list those decisions in your reply.
5. **Size it.** It must fit 1-4 `run-story` Tasks. If it doesn't, propose a split and write the Stories the user picks.
6. **Write it** under Upcoming Stories, in ID order, in the format of its neighbours:
    - The next free ID across `.ai/BOARD.md` and `.ai/SHIPPED.md` (IDs are never reused).
    - **Priority**: suggest one, using the owner's focus described at the top of `.ai/BOARD.md`.
    - **User Goal**, **Acceptance Criteria** and **Edge Cases**. Each criterion can be checked by a test, a command or a screenshot, and at least one checks the feature's purpose.
    - Cover what applies: guest-only use, sync and resets, language pairs with no cards, reduced motion, dark mode, touch sizes, keyboard and offline.
    - Mark any criterion that needs the owner's approval, or a migration, so an unattended run is known to stop there.
7. Reply with the Story's number, title and priority, the decisions you made, and `/run-story <n>` (or `/run-story <n> --auto` to stop at an open PR, `/run-story <n> --merge` to also merge it into `dev`).
