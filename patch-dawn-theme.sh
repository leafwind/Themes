#!/bin/bash
# patch-dawn-theme.sh
#
# 把站台對 dawn 的客製化以 sed / printf 重新套到 packages/dawn 上。這支是那幾項
# 客製化的可執行定義,不是拿來手動改主題、也不是部署工具。
#
# 什麼時候跑:
#   - 追上游後 merge / rebase 卡衝突(通常是 content.hbs,上游常重構那塊):
#     對衝突檔 git checkout --theirs 取上游版,再跑這支把客製化套回新結構。
#   - 客製化被改壞:git reset --hard upstream/main 後跑這支回到乾淨狀態。reset 會連這支和
#     midori-dawn/(fix 6 複製進 dawn 的新檔案)一起拿掉,先 git checkout origin/main -- patch-dawn-theme.sh midori-dawn
#
# 跑完 git diff upstream/main --stat 應只剩客製化 + 這支腳本。接著 commit、push,
# 再到 VPS 用 ghost-ops 的 deploy-theme.sh 部署。

set -e

DAWN_DIR=./packages/dawn

echo ">>> 開始 patch"

# ── fix 1: 中文檔名縮圖，直接用原圖
echo ">>> fix 1: srcset 直接用原圖"
printf '{{feature_image}}\n' > "$DAWN_DIR/partials/srcset.hbs"

# ── fix 2: 日期格式改為 YYYY-MM-DD，移除月份欄位
echo ">>> fix 2: 日期格式 YYYY-MM-DD"
sed -i '' 's/{{date published_at format="DD"}}/{{date published_at format="YYYY-MM-DD"}}/' \
    $DAWN_DIR/partials/loop.hbs

sed -i '' '/<div class="feed-calendar-month">/,/<\/div>/d' \
    $DAWN_DIR/partials/loop.hbs

# ── fix 3: 移除 content.hbs 的 feature image 區塊
echo ">>> fix 3: 移除 content.hbs feature image 區塊"
# 先移除內層
sed -i '' '/<figure class="single-media/,/<\/figure>/d' "$DAWN_DIR/partials/content.hbs"
# 這樣移除外層的時候才不會 match 到內層的 if 區塊
sed -i '' '/{{#if feature_image}}/,/{{\/if}}/d' "$DAWN_DIR/partials/content.hbs"

# ── fix 4: 設定每頁文章數
echo ">>> fix 4: 設定 posts_per_page"
sed -i '' 's/"posts_per_page": [0-9]*/"posts_per_page": 20/' \
    "$DAWN_DIR/package.json"

# ── fix 5: 橫式縮圖框比例 2:1 → 3:2（精選文章輪播、標籤頁頭圖共用）
echo ">>> fix 5: 橫式縮圖框改 3:2"
# deploy-theme.sh 不會重跑 build，所以編譯後的 screen.css 也要一起改
if ! grep -q '客製：橫式縮圖框' "$DAWN_DIR/assets/css/misc/utils.css"; then
    sed -i '' '/\.u-placeholder\.horizontal::before {/,/}/s|    padding-bottom: 50%;|    /* 客製：橫式縮圖框固定為 3:2（原 2:1）。精選文章輪播與標籤頁頭圖共用 */\
    padding-bottom: 66.666%;|' "$DAWN_DIR/assets/css/misc/utils.css"
fi
sed -i '' 's/\.u-placeholder\.horizontal:before{padding-bottom:50%}/.u-placeholder.horizontal:before{padding-bottom:66.666%}/' \
    "$DAWN_DIR/assets/built/screen.css"

# ── fix 6: 碎念、書摘、語錄（routes.yaml 在 ghost-ops/config）
# 長相照 midori-ios（2026-12-13 起網站和 app 一致）：碎念是推特樣式的時間線（notes.hbs），書摘、語錄的
# 列表是 app 的列（books.hbs、quotes.hbs，共用 partials/midori-rows.hbs），三頁上方有 app 的 segmented 切換（partials/midori-tabs.hbs，
# 2026-12-14：網址在 /streams/ 底下，header 只放一個「碎念」入口），單篇碎念是大頭貼加時間、不畫標題（partials/midori-note.hbs），單篇書摘、
# 語錄的日期標題、分隔線、引用和出處有自己的樣式。新檔案都在 repo 根目錄的 midori-dawn/，這裡整包複製
# 進 dawn，上游的檔案只動 post.hbs、related-posts.hbs、author.hbs 各一行。樣式和行為在
# midori-dawn/assets/midori/（不經過 build）。三種都不出現在延伸閱讀和作者頁（首頁靠 routes.yaml 排除）。
echo ">>> fix 6: 碎念、書摘、語錄的模板（midori-dawn/），延伸閱讀、作者頁排除"
cp -R ./midori-dawn/. "$DAWN_DIR/"

# 單篇碎念用 midori-note，不用 content；這三種的單篇載入 sections.css／js
if ! grep -q 'midori-note' "$DAWN_DIR/post.hbs"; then
    sed -i '' 's|        {{> "content" width="wide"}}|        {{#has tag="#notes"}}{{> "midori-note"}}{{else}}{{> "content" width="wide"}}{{/has}}\
        {{#has tag="#notes,#books,#quotes"}}<link rel="stylesheet" href="{{asset "midori/sections.css"}}"><script src="{{asset "midori/sections.js"}}" defer></script>{{/has}}|' \
        "$DAWN_DIR/post.hbs"
fi

# 延伸閱讀：一般文章不推碎念／書摘／語錄；這三種自己的頁面不顯示延伸閱讀
sed -i '' 's|filter="tags:\[{{post.tags}}\]+id:-{{post.id}}"|filter="tags:[{{post.tags}}]+id:-{{post.id}}+tag:-[hash-notes,hash-books,hash-quotes]"|' \
    "$DAWN_DIR/partials/related-posts.hbs"
# 判斷有沒有套過要看這一行本身：上面單篇那段也有 #notes,#books，用它判斷會誤以為套過了
if ! grep -q '"related-posts" post=this' "$DAWN_DIR/post.hbs"; then
    sed -i '' 's|        {{> "related-posts"}}|        {{#post}}{{#has tag="#notes,#books,#quotes"}}{{else}}{{> "related-posts" post=this}}{{/has}}{{/post}}|' \
        "$DAWN_DIR/post.hbs"
fi

# 作者頁的列表也不放（分頁數會照全部文章算，差幾篇沒關係）
if ! grep -q '#notes,#books' "$DAWN_DIR/author.hbs"; then
    sed -i '' '/<div class="post-feed gh-feed gh-canvas">/,/<\/div>/s|            {{> "loop"}}|            {{#has tag="#notes,#books,#quotes"}}{{else}}{{> "loop"}}{{/has}}|' \
        "$DAWN_DIR/author.hbs"
fi

# ── fix 7: 一般文章頁的文章結構和引用卡片（2026-12-19，照 midori-ios 的結構膠囊和引用卡片）。文章結構在
# 內文右邊放得下時是小地圖（每行字一條線、圖片是縮圖、可以拖），手機是右下角的按鈕加下面滑出的目錄
# 檔案是 midori-dawn/assets/midori/reader.js、reader.css（fix 6 已經整包複製進來），這裡只在 post.hbs
# 加載入的那一行。碎念、書摘、語錄不載入。標題、網址、是不是付費文章從 data-* 給 JS：卡片上要印標題和
# 網址，付費文章的引用最多 100 字（同 app 的 QuoteText.paidLimit）。
# 卡片的字型在 midori-dawn/assets/midori/card-font/，自己提供，不向 Google Fonts 要（為什麼寫在 card-font.css 開頭）。
echo ">>> fix 7: 文章結構和引用卡片（reader.js）"
if ! grep -q 'midori/reader.js' "$DAWN_DIR/post.hbs"; then
    sed -i '' '/midori\/sections.js/a\
        {{#has tag="#notes,#books,#quotes"}}{{else}}<link rel="stylesheet" href="{{asset "midori/reader.css"}}"><script src="{{asset "midori/reader.js"}}" data-title="{{title}}" data-url="{{url absolute="true"}}" data-paid="{{#match visibility "public"}}{{else}}1{{/match}}" defer></script>{{/has}}
' "$DAWN_DIR/post.hbs"
fi
# 錨點是 fix 6 載入 sections.js 的那一行：那行改了的話 sed 什麼都不插、腳本照樣跑完，所以這裡確認真的有
if ! grep -q 'midori/reader.js' "$DAWN_DIR/post.hbs"; then
    echo "!!! fix 7: post.hbs 找不到 sections.js 那一行，reader.js 沒有插進去。改這一段的錨點" >&2
    exit 1
fi

echo ">>> 完成"
