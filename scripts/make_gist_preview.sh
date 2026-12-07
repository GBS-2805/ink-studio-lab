#!/usr/bin/env bash
# Rebuild + ship the self-contained Ink Studio gist preview (preview-dark.html).
# One command after any lab build: builds single-file, inlines everything,
# pushes to the gist, then verifies the pinned revision byte-for-byte.
set -euo pipefail
cd "$(dirname "$0")/.."
GIST_ID="50928324571d46499eca930fe65ffa54"
GIST_USER="GBS-2805"
GIST_FILE="preview-dark.html"
LAB="https://gbs-2805.github.io/ink-studio-lab/"

echo "[1/4] single-file build (one chunk, everything inlined, absolute lab paths)"
npx vite build --config vite.config.singlefile.mjs >/dev/null

echo "[2/4] assembling self-contained $GIST_FILE"
GIST_FILE="$GIST_FILE" LAB="$LAB" python3 - <<'PY'
import glob, json, os, re, hashlib
lab = os.environ['LAB']
js = open(sorted(glob.glob('dist-sf/assets/main-*.js'))[0], encoding='utf-8').read()
css = open(sorted(glob.glob('dist-sf/assets/style-*.css'))[0], encoding='utf-8').read()
html = open('dist-sf/index.html', encoding='utf-8').read()
js = re.sub(r'(["\'`])/(ink-studio-lab/)', lambda m: m.group(1) + lab + m.group(2), js)
js = js.replace('</script', '<\\/script')
html = re.sub(r'\s*<link rel="modulepreload"[^>]*>', lambda m: '', html)
html = re.sub(r'\s*<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*>', lambda m: '', html)
pat_css = r'<link rel="stylesheet" crossorigin href="' + re.escape(lab) + r'assets/[^"]*\.css">'
pat_js = r'<script type="module" crossorigin src="' + re.escape(lab) + r'assets/[^"]*\.js"></script>'
assert len(re.findall(pat_css, html)) == 1 and len(re.findall(pat_js, html)) == 1, 'inline anchors missing'
html = re.sub(pat_css, lambda m: '<style>\n' + css.replace('</style', '<\\/style') + '\n</style>', html)
html = re.sub(pat_js, lambda m: '<script type="module">\n' + js + '\n</script>', html)
assert 'src="' + lab + 'assets' not in html and 'href="' + lab + 'assets' not in html, 'external asset refs remain'
out = '/tmp/' + os.environ['GIST_FILE']
open(out, 'w', encoding='utf-8').write(html)
data = open(out, 'rb').read()
print('assembled bytes:', len(data), 'md5:', hashlib.md5(data).hexdigest())
json.dump({'description': 'ink-studio live (dark)', 'files': {os.environ['GIST_FILE']: {'content': html}}}, open('/tmp/gist_payload.json', 'w'))
PY

echo "[3/4] pushing to gist $GIST_ID"
REV=$(gh api -X PATCH "gists/$GIST_ID" --input /tmp/gist_payload.json --jq '.history[0].version')
echo "revision: $REV"

echo "[4/4] verifying pinned revision bytes"
curl -sL "https://gist.githubusercontent.com/$GIST_USER/$GIST_ID/raw/$REV/$GIST_FILE" -o /tmp/gist_verify.html
A=$(md5sum /tmp/gist_verify.html | cut -d' ' -f1)
B=$(md5sum "/tmp/$GIST_FILE" | cut -d' ' -f1)
echo "pinned md5: $A  local md5: $B"
if [ "$A" = "$B" ]; then
  echo "PASS: pinned revision is byte-identical to the ship"
  echo "pinned URL: https://gist.githubusercontent.com/$GIST_USER/$GIST_ID/raw/$REV/$GIST_FILE"
else
  echo "FAIL: pinned revision does not match"; exit 1
fi
