---
name: next-story
description: Grooms and executes the next unchecked Story in .ai/BOARD.md using scoped tasks and subagents.
---

Execute the following workflow for the top unchecked (`- [ ]`) Story in `.ai/BOARD.md`:

1. **Context Load:** Read `.ai/ARCHITECTURE.md`, `.ai/BOARD.md`, and any referenced files in `.ai/mockups/`.
2. **Task Breakdown:** Decompose the Story into atomic Tasks directly under that Story in `.ai/BOARD.md`. Each Task must specify:
   - Owner (`Main Agent`, `test-runner`, or `code-reviewer`)
   - Exact file scope
   - Concrete "Done when" verification test
3. **Implementation:** Implement the Tasks cleanly. Keep changes strictly within the Story's scope.
4. **Verification:** Spawn the `test-runner` subagent to verify all tests pass, then spawn the `code-reviewer` subagent to audit `git diff`. Fix any flagged issues.
5. **Close Out:** Update `.ai/ARCHITECTURE.md` if schema/routes changed, mark the Story `- [x]` in `.ai/BOARD.md`, and summarize changes so the user can commit and `/clear`.
