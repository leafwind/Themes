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

# ── fix 8: 付費牆文案（2026-12-29）。講清楚月費讀得到多少篇、可以只訂一個月，降低「又多一個訂閱」的顧慮。
# 篇數和價格是寫死的，改價或篇數差很多時，這裡和 Ghost 後台的方案說明、訂閱視窗要一起改。
# 標題寫「付費會員」不只寫「會員」：登入的免費會員也會看到這段。
# 實踐、隨筆的標題照各自的定位寫（分類說明在 Ghost 後台）。{{#has}} 比對的是標籤名稱，分類改名這裡要跟著改。
# 寫「包含」而不是「接下來是」：公開的部分本來就有一些想法和對話，不是付費後才開始。
# 沒有公開預覽的文章（html 是空的）用一般的標題。
# 說明要留在 section.single-cta 裡面：midori-ios 靠拿掉整個區塊，讓 app 裡不出現價格和購買入口（App Store 3.1.1）。
# text-wrap: balance：手機寬度下，最後一個字會單獨掉到第二行。
# 標題用 keep-all 加 <wbr>：只在「內容」後面換行，不會把「包含」拆成兩行；螢幕太窄放不下才由 anywhere 硬斷。
# 間距用 inline style：為了一行字改編譯後的 screen.css，追上游時會多一個衝突點。
echo ">>> fix 8: 付費牆文案"
sed -i '' 's|^        <h2 class="single-cta-title">{{t "This post is for paying subscribers only"}}</h2>$|        <h2 class="single-cta-title" style="text-wrap: balance; word-break: keep-all; overflow-wrap: anywhere">{{#if html}}{{#has tag="實踐"}}接下來的付費內容<wbr>包含我怎麼想、怎麼做{{else}}{{#has tag="隨筆"}}接下來的付費內容<wbr>包含我跟自己的對話{{else}}接下來的內容<wbr>是付費會員專屬{{/has}}{{/has}}{{else}}接下來的內容<wbr>是付費會員專屬{{/if}}</h2>\
        <p class="midori-cta-text" style="margin: -1.5rem 0 3rem; text-wrap: balance">每月 NT$149 就可以讀全站超過 160 篇文章，只訂一個月再取消也沒關係。</p>|' \
    "$DAWN_DIR/partials/content-cta.hbs"
if ! grep -q 'midori-cta-text' "$DAWN_DIR/partials/content-cta.hbs"; then
    echo "!!! fix 8: content-cta.hbs 找不到付費會員的標題那一行，文案沒有換掉。改這一段的 sed" >&2
    exit 1
fi
# 訂閱按鈕用 header「訂閱」的樣式（綠底）：dawn 原本是 11px 的外框按鈕，比單篇購買的連結還不顯眼。
sed -i '' 's|class="button single-cta-button"|class="gh-btn gh-primary-btn single-cta-button"|' "$DAWN_DIR/partials/content-cta.hbs"
if ! grep -q 'gh-primary-btn single-cta-button' "$DAWN_DIR/partials/content-cta.hbs"; then
    echo "!!! fix 8: content-cta.hbs 找不到 single-cta-button，訂閱按鈕沒有換樣式。改這一段的 sed" >&2
    exit 1
fi
# 單篇那行的字級要 !important：站台的 Code injection 把 .gh-content p 設成 18px !important。
# 單篇購買：Stripe 的 Payment Link，所有付費文章共用同一個價格（50 TWD、250 JPY、1.5 USD，結帳頁依讀者所在地顯示），收到付款後人工寄 PDF。買的是哪篇靠結帳頁的
# 自訂欄位（讀者自己填），client_reference_id 只會送到 webhook，先帶著給以後自動化用。也要留在 section 裡面，理由同上。
if ! grep -q 'midori-cta-single' "$DAWN_DIR/partials/content-cta.hbs"; then
    sed -i '' 's|^</section>$|    {{#has visibility="paid"}}\
        <p class="midori-cta-single" style="margin: 2rem 0 0; font-size: 1.4rem !important; text-wrap: balance">只想讀這篇？<a href="https://buy.stripe.com/28E5kDf3jf5I747goBc3m00?client_reference_id={{slug}}" target="_blank" rel="noopener">NT$50 單篇購買</a>，PDF 會在 24 小時內寄到你的信箱。</p>\
    {{/has}}\
</section>|' "$DAWN_DIR/partials/content-cta.hbs"
fi
if ! grep -q 'midori-cta-single' "$DAWN_DIR/partials/content-cta.hbs"; then
    echo "!!! fix 8: content-cta.hbs 找不到 </section> 那一行，單篇購買沒有插進去。改這一段的 sed" >&2
    exit 1
fi

# ── fix 9: 文章的英文版（2026-12-30）。中英文是兩篇文章，標題下面有切換按鈕，讀起來像同一篇。配對的約定寫在
# midori-dawn/partials/midori-lang.hbs 開頭。試過同一篇裡放兩種語言、用 JS 切換，不採用：付費牆只能有一個，
# 編輯時會變成中英中英交錯。
# 英文版不出現在延伸閱讀、作者頁、標籤頁（首頁和主 RSS 靠 routes.yaml），自己也不推中文的延伸閱讀。
# 上下篇：鄰居是英文版時跳過它再往前（後）一篇，中文讀者才不會被帶到英文版；英文版自己不顯示上下篇。
echo ">>> fix 9: 英文版（midori-lang）"
CONTENT="$DAWN_DIR/partials/content.hbs"
if ! grep -q 'midori-lang' "$CONTENT"; then
    sed -i '' 's|^            <div class="gh-meta-share">$|            {{#is "post"}}{{> "midori-lang"}}{{/is}}\
\
            <div class="gh-meta-share">|' "$CONTENT"
fi
if ! grep -q 'midori-hreflang' "$DAWN_DIR/default.hbs"; then
    sed -i '' 's|^    {{ghost_head}}$|    {{ghost_head}}\
    {{#is "post"}}{{#post}}{{> "midori-hreflang"}}{{/post}}{{/is}}|' "$DAWN_DIR/default.hbs"
fi
sed -i '' 's| lang="{{@site.locale}}">$| lang="{{#post}}{{#has tag="#en"}}en{{else}}{{@site.locale}}{{/has}}{{else}}{{@site.locale}}{{/post}}">|' "$DAWN_DIR/default.hbs"
for dir in prev next; do
    if ! grep -q "{{#has tag=\"#en\"}}{{#${dir}_post}}" "$CONTENT"; then
        # 連結那一段原封不動留著給一般的鄰居用；跳過英文版時用 midori-prev、midori-next 畫一樣的連結
        sed -i '' "s|^        {{#${dir}_post}}\$|        {{#has tag=\"#en\"}}{{else}}{{#${dir}_post}}{{#has tag=\"#en\"}}{{#${dir}_post}}{{> \"midori-${dir}\"}}{{/${dir}_post}}{{else}}|; s|^        {{/${dir}_post}}\$|        {{/has}}{{/${dir}_post}}{{/has}}|" "$CONTENT"
    fi
done
sed -i '' 's|+tag:-\[hash-notes,hash-books,hash-quotes\]"|+tag:-[hash-notes,hash-books,hash-quotes,hash-en]"|' "$DAWN_DIR/partials/related-posts.hbs"
sed -i '' 's|{{#has tag="#notes,#books,#quotes"}}{{else}}{{> "related-posts" post=this}}|{{#has tag="#notes,#books,#quotes,#en"}}{{else}}{{> "related-posts" post=this}}|' "$DAWN_DIR/post.hbs"
sed -i '' 's|{{#has tag="#notes,#books,#quotes"}}{{else}}{{> "loop"}}|{{#has tag="#notes,#books,#quotes,#en"}}{{else}}{{> "loop"}}|' "$DAWN_DIR/author.hbs"
sed -i '' 's|^            {{> "loop"}}$|            {{#has tag="#en"}}{{else}}{{> "loop"}}{{/has}}|' "$DAWN_DIR/tag.hbs"
# 上游改了錨點那一行的話 sed 不會報錯，所以逐項確認
while IFS='|' read -r file text; do
    grep -qF "$text" "$DAWN_DIR/$file" || { echo "!!! fix 9: $file 沒有改到（找不到 $text）。改這一段的 sed" >&2; exit 1; }
done <<'CHECKS'
partials/content.hbs|{{> "midori-lang"}}
partials/content.hbs|{{> "midori-prev"}}
partials/content.hbs|{{> "midori-next"}}
partials/content.hbs|{{/has}}{{/prev_post}}{{/has}}
partials/content.hbs|{{/has}}{{/next_post}}{{/has}}
default.hbs|{{> "midori-hreflang"}}
default.hbs|{{#has tag="#en"}}en{{else}}
partials/related-posts.hbs|hash-quotes,hash-en]
post.hbs|#quotes,#en"}}{{else}}{{> "related-posts"
author.hbs|#quotes,#en"}}{{else}}{{> "loop"
tag.hbs|{{#has tag="#en"}}{{else}}{{> "loop"
CHECKS

echo ">>> 完成"
