#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 4 ]]; then
  echo "Usage: $0 <tmux-session> <workdir> <prompt-file> <out-dir> [timeout-sec=1800]" >&2
  exit 2
fi

SESSION="$1"
WORKDIR="$2"
PROMPT_FILE="$3"
OUT_DIR="$4"
TIMEOUT_SEC="${5:-1800}"
CHAN="${SESSION}-done-$$"
CODEX_BIN="/opt/homebrew/bin/codex"
if [[ ! -x "$CODEX_BIN" ]]; then
  CODEX_BIN="$(command -v codex)"
fi

MODEL_ARGS=(-m gpt-6.2-sol -c 'model_provider="openai"' -c 'model_reasoning_effort="xhigh"')
MODEL_LABEL="gpt-6.2-sol"
if ! "$CODEX_BIN" login status >/dev/null 2>&1; then
  MODEL_ARGS=(-m deepseek-v4-pro -c 'model_reasoning_effort="high"')
  MODEL_LABEL="deepseek-v4-pro (fallback: codex login status is Not logged in for gpt-6.2-sol)"
fi

mkdir -p "$OUT_DIR/screenshots"
rm -f "$OUT_DIR/exit_code" "$OUT_DIR/final_message.md"
echo "$MODEL_LABEL" > "$OUT_DIR/model_used.txt"

RUNNER="$OUT_DIR/tmux-entry.sh"
cat > "$RUNNER" <<EOF
#!/usr/bin/env bash
set -u
echo \$\$ > "$OUT_DIR/runner.pid"
"$CODEX_BIN" exec \\
  ${MODEL_ARGS[*]} \\
  --dangerously-bypass-approvals-and-sandbox \\
  --skip-git-repo-check \\
  -C "$WORKDIR" \\
  -o "$OUT_DIR/final_message.md" \\
  - < "$PROMPT_FILE" 2>&1 | tee "$OUT_DIR/run.log"
EC=\${PIPESTATUS[0]}
echo "\$EC" > "$OUT_DIR/exit_code"
tmux wait-for -S "$CHAN" 2>/dev/null || true
exit "\$EC"
EOF
chmod +x "$RUNNER"

tmux kill-session -t "$SESSION" 2>/dev/null || true
tmux new-session -d -s "$SESSION" "$RUNNER"

set +e
perl -e 'alarm shift; exec @ARGV' "$TIMEOUT_SEC" tmux wait-for "$CHAN"
WAIT_EC=$?
set -e

if [[ $WAIT_EC -eq 142 ]]; then
  echo "TIMEOUT_${TIMEOUT_SEC}S" > "$OUT_DIR/exit_code"
  tmux send-keys -t "$SESSION" C-c 2>/dev/null || true
  if [[ -f "$OUT_DIR/runner.pid" ]]; then
    RPID="$(cat "$OUT_DIR/runner.pid")"
    pkill -TERM -P "$RPID" 2>/dev/null || true
  fi
  tmux kill-session -t "$SESSION" 2>/dev/null || true
  echo "Stopped $SESSION after ${TIMEOUT_SEC}s limit." >&2
  exit 124
fi

tmux kill-session -t "$SESSION" 2>/dev/null || true
FINAL_EC="$(cat "$OUT_DIR/exit_code" 2>/dev/null || echo 1)"
exit "$FINAL_EC"
