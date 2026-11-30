#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
DRY_RUN=false

case "${1:-}" in
  "") ;;
  --dry-run) DRY_RUN=true ;;
  --help|-h)
    echo "用法：bash deploy-cloudflare.sh [--dry-run]"
    echo "从 origin/main 获取最新版本，检查后发布到 https://ec.checkriver.com/"
    echo "--dry-run：仅获取、打包和检查，不发布。"
    exit 0
    ;;
  *) echo "未知参数：$1" >&2; exit 1 ;;
esac
if [[ $# -gt 1 ]]; then
  echo "参数过多，请使用 --help 查看用法。" >&2
  exit 1
fi

for dependency in git tar python3 node npx; do
  if ! command -v "$dependency" >/dev/null 2>&1; then
    echo "缺少命令：$dependency，请安装后重试。" >&2
    exit 1
  fi
done

echo "获取 GitHub main 分支的最新版本…"
git -C "$PROJECT_DIR" fetch origin main
DEPLOY_COMMIT="$(git -C "$PROJECT_DIR" rev-parse refs/remotes/origin/main)"
DEPLOY_MESSAGE="$(git -C "$PROJECT_DIR" log -1 --format=%s "$DEPLOY_COMMIT")"
STAGING_DIR="$(mktemp -d "${TMPDIR:-/tmp}/ec-vocab-deploy.XXXXXX")"
trap 'rm -rf -- "$STAGING_DIR"' EXIT

# Publish only files from this exact commit, preserving all local work.
git -C "$PROJECT_DIR" archive "$DEPLOY_COMMIT" docs | tar -x -C "$STAGING_DIR"
echo "检查版本：$DEPLOY_COMMIT"
python3 - "$STAGING_DIR/docs" <<'PY'
import json
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

root = Path(sys.argv[1])

class PageAssets(HTMLParser):
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        url = attrs.get('src') if tag in ('script', 'img', 'video', 'source') else attrs.get('href') if tag == 'link' else None
        if not url:
            return
        parsed = urlsplit(url)
        if parsed.scheme or parsed.netloc or not parsed.path:
            return
        path = root / unquote(parsed.path).lstrip('/')
        if not path.is_file():
            raise SystemExit('页面引用的本地资源不存在：' + url)

PageAssets().feed((root / 'index.html').read_text(encoding='utf-8'))
scripts = sorted(root.rglob('*.js'))
for script in scripts:
    subprocess.run(['node', '--check', str(script)], check=True)
for path in root.rglob('*.json'):
    json.loads(path.read_text(encoding='utf-8'))
print(f'检查通过：{len(scripts)} 个 JavaScript 文件、页面资源引用和 JSON 文件。')
PY

if [[ "$DRY_RUN" == true ]]; then
  echo "预检查完成，未发布。目标：https://ec.checkriver.com/"
  exit 0
fi

echo "发布到 Cloudflare Pages：ec-vocab …"
cd "$STAGING_DIR"
if ! CLOUDFLARE_ACCOUNT_ID=ede0f874b80a6565114ad19a4499fcd0 \
  npx --yes wrangler@4.159.0 pages deploy docs \
    --project-name ec-vocab \
    --branch main \
    --commit-hash "$DEPLOY_COMMIT" \
    --commit-message "$DEPLOY_MESSAGE" \
    --commit-dirty=false; then
  echo "发布未完成。若提示未登录，请运行：npx --yes wrangler@4.159.0 login，然后重新运行本脚本。" >&2
  exit 1
fi

echo "发布成功：https://ec.checkriver.com/"
echo "发布版本：$DEPLOY_COMMIT"
