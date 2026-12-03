#!/usr/bin/env bash
# 微信小游戏发布流水线（《猫猫钻纸箱》）
# 提审流程见 docs/release/wechat-launch-kit.md
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CLI="${WX_DEVTOOLS_CLI:-/Applications/wechatwebdevtools.app/Contents/MacOS/cli}"
PROJECT="$REPO_ROOT/dist/wechat-game"
VERSION="${VERSION:-0.2.0}"

die() { printf '\n[FAIL] %s\n' "$1" >&2; exit 1; }
info() { printf '\n[%s] %s\n' "$1" "$2"; }

require_cli() {
  [[ -x "$CLI" ]] || die "未找到微信开发者工具 CLI：$CLI\n可用 WX_DEVTOOLS_CLI 指定路径。"
}

require_login() {
  require_cli
  local out
  if ! out="$("$CLI" islogin </dev/null 2>&1)"; then
    printf '%s\n' "$out" >&2
    die "无法检查登录状态。请确认开发者工具的安全设置已开启服务端口。"
  fi
  [[ "$out" =~ \"login\"[[:space:]]*:[[:space:]]*true ]] \
    || die "开发者工具未登录。请在开发者工具中用手机微信扫码登录后重试。"
}

cmd="${1:-help}"

case "$cmd" in
  doctor)
    info 1 "检查环境"
    require_cli
    printf '  CLI: %s\n' "$CLI"
    if [[ -f "$PROJECT/project.config.json" ]]; then
      grep -o '"appid": *"[^"]*"' "$PROJECT/project.config.json"
    else
      echo "  产物: 未构建"
    fi
    require_login
    echo "  开发者工具已登录"
    ;;

  build)
    info 1 "构建（需 WX_APPID）"
    [[ -n "${WX_APPID:-}" ]] || die "缺少 WX_APPID。示例：WX_APPID=wx1234567890abcdef $0 build"
    WX_APPID="$WX_APPID" pnpm --dir "$REPO_ROOT" build:wechat
    info 2 "产物 appid 校验"
    grep -o '"appid": *"[^"]*"' "$PROJECT/project.config.json"
    ;;

  open)
    require_cli
    info 1 "在 IDE 中打开工程"
    "$CLI" open --project "$PROJECT"
    ;;

  preview)
    require_login
    info 1 "生成体验版预览码"
    "$CLI" preview --project "$PROJECT" \
      --qr-format image --qr-output "$REPO_ROOT/dist/wechat-preview-qr.png"
    echo "  预览码：$REPO_ROOT/dist/wechat-preview-qr.png（微信扫码即可在真机试玩）"
    ;;

  upload)
    require_login
    info 1 "上传体验版 v$VERSION"
    "$CLI" upload --project "$PROJECT" \
      -v "$VERSION" -d "${DESC:-猫猫钻纸箱 $VERSION}" \
      -i "$REPO_ROOT/dist/wechat-upload-info.json"
    info 2 "上传完成"
    cat "$REPO_ROOT/dist/wechat-upload-info.json" 2>/dev/null || true
    echo "  下一步：登录 mp.weixin.qq.com → 版本管理 → 提交审核"
    ;;

  *)
    cat <<'EOF'
用法: scripts/wechat-release.sh <命令>

  doctor    检查 CLI / 登录态 / 产物 appid
  build     构建小游戏包（需 WX_APPID=wx...）
  open      在微信开发者工具中打开工程
  preview   生成真机体验版二维码 → dist/wechat-preview-qr.png
  upload    上传体验版到微信后台（需先 preview/登录）

环境变量:
  WX_APPID           小游戏 AppID（build 必填）
  VERSION            上传版本号，默认 0.2.0
  DESC               上传备注
  WX_DEVTOOLS_CLI    CLI 路径，默认 /Applications/wechatwebdevtools.app/Contents/MacOS/cli
EOF
    ;;
esac
