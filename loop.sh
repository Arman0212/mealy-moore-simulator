#!/usr/bin/env bash
# Runs Claude Code repeatedly on PROMPT.md until it writes a DONE file.
# Usage: put PROMPT.md and loop.sh in an empty folder, then:  bash loop.sh
set -u
MAX_ITERATIONS=${MAX_ITERATIONS:-40}

for i in $(seq 1 "$MAX_ITERATIONS"); do
  if [ -f DONE ] && grep -q COMPLETE DONE; then
    echo "Project complete after $((i-1)) iterations."
    exit 0
  fi
  echo "===== Iteration $i / $MAX_ITERATIONS ====="
  claude -p "$(cat PROMPT.md)" --dangerously-skip-permissions \
    || echo "Iteration $i exited with an error; continuing."
  sleep 2
done

echo "Stopped after $MAX_ITERATIONS iterations without DONE. Check PROGRESS.md."
