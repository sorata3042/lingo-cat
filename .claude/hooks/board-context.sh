#!/usr/bin/env bash
# SessionStart (compact) hook: re-inject the in-progress Story (unchecked, with T1:/T2: task lines) from .ai/BOARD.md.
board="${CLAUDE_PROJECT_DIR:-.}/.ai/BOARD.md"
[ -f "$board" ] || exit 0
echo "=== POST-COMPACTION: active Story from .ai/BOARD.md (re-read the file for anything else) ==="
out=$(awk '
    function flush() { if (b ~ /^- \[ \]/ && b ~ /T[0-9]+:/) printf "%s", b; b = "" }
    /^(- \[[ x]\] \*\*Story|## )/ { flush() }
    { b = b $0 "\n" }
    END { flush() }' "$board")
if [ -n "$out" ]; then printf '%s\n' "$out"; else echo "(no Story in progress)"; fi
state="${CLAUDE_PROJECT_DIR:-.}/.ai/.run-state.json"
if [ -f "$state" ]; then
    echo "=== run-story loop state (.ai/.run-state.json): if you are running /run-story for this storyId, resume at"
    echo "    this phase and round (a \"halted\" run waits for the user); for any other Story it is stale, see run-story ==="
    cat "$state"
    echo
fi
queue="${CLAUDE_PROJECT_DIR:-.}/.ai/.run-queue.json"
if [ -f "$queue" ]; then
    echo "=== run-story --merge queue (.ai/.run-queue.json): only if you are running it, finish the first \"remaining\" Story,"
    echo "    merge it, then start the next one (see Unattended merge mode in run-story) ==="
    cat "$queue"
    echo
fi
