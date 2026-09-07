#!/usr/bin/env bash
set -euo pipefail

# verify-dawn-patches.sh
#
# 檢查疊在上游之上的每個客製化 commit 都是完整的一步：在上游的基底上，只放那個 commit 的
# patch-dawn-theme.sh 和 midori-dawn/，跑腳本得到的 packages/dawn 要和那個 commit 的一模一樣，
# 再跑一次也不變（idempotent），腳本本身要是 755。
#
# 為什麼：追上游卡衝突時，做法是對衝突檔取上游版、再跑 patch-dawn-theme.sh 把客製化套回去
# （見 MIDORI.md）。腳本和 commit 裡的檔案只要有一處對不上，重新套用就會默默少掉那個客製化。
# 2026-12-14 第一次這樣檢查就抓到兩個：延伸閱讀的排除被跳過、utils.css 的註解沒由腳本加。
#
# 用法（commit 之後跑，檢查的是 commit，不是工作目錄）：
#   ./verify-dawn-patches.sh
#   BASE=<sha> ./verify-dawn-patches.sh    # 基底預設是 git merge-base HEAD upstream/main
#
# 會在暫存目錄開一個 git worktree，跑完自動移除，不動目前的工作目錄。

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
    sed -n '4,19p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
fi

cd "$(dirname "$0")"
git rev-parse --verify -q upstream/main >/dev/null || {
    echo "ERROR: 沒有 upstream/main，先 git remote add upstream https://github.com/TryGhost/Themes.git && git fetch upstream" >&2
    exit 1
}
BASE=${BASE:-$(git merge-base HEAD upstream/main)}
COMMITS=$(git rev-list --reverse "$BASE"..HEAD)
[[ -n "$COMMITS" ]] || { echo "ERROR: $BASE..HEAD 之間沒有 commit" >&2; exit 1; }

WT=$(mktemp -d)
git worktree add -q --detach "$WT" "$BASE"
trap 'git worktree remove --force "$WT"' EXIT

echo "基底：$(git log -1 --format='%h %s' "$BASE")"
FAILED=0
for c in $COMMITS; do
    label=$(git log -1 --format='%h %s' "$c")
    problems=""
    if ! git cat-file -e "$c:patch-dawn-theme.sh" 2>/dev/null; then
        problems="沒有 patch-dawn-theme.sh"
    else
        [[ "$(git ls-tree "$c" patch-dawn-theme.sh | cut -c1-6)" == 100755 ]] || problems="patch-dawn-theme.sh 不是 755；"
        (
            cd "$WT"
            git reset -q --hard "$BASE"
            git clean -fdxq
            git show "$c:patch-dawn-theme.sh" > patch-dawn-theme.sh
            # midori-dawn/ 是 fix 6 的新檔案，早期的 commit 沒有
            git checkout -q "$c" -- midori-dawn 2>/dev/null || true
            bash patch-dawn-theme.sh >/dev/null
            git add -A packages/dawn
            git diff --quiet --cached "$c" -- packages/dawn || { echo "跑一次之後和 commit 不同："; git diff --cached --stat "$c" -- packages/dawn; exit 1; }
            bash patch-dawn-theme.sh >/dev/null
            git add -A packages/dawn
            git diff --quiet --cached "$c" -- packages/dawn || { echo "跑第二次之後變了（不是 idempotent）："; git diff --cached --stat "$c" -- packages/dawn; exit 1; }
        ) > "$WT.log" 2>&1 || problems="$problems$(cat "$WT.log")"
    fi
    if [[ -z "$problems" ]]; then
        echo "ok    $label"
    else
        echo "FAIL  $label"
        echo "$problems" | sed 's/^/      /'
        FAILED=1
    fi
done
rm -f "$WT.log"
exit $FAILED
