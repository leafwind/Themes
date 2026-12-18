/*
 * 一般文章頁的兩個閱讀功能，照 midori-ios 做（2026-12-19 使用者選的，app 有、網站沒有的功能裡挑這兩項）：
 *
 * 1. 文章結構：分段的規則和 app 的 Web/article.js 一樣（最高一級標題分段、太少就連下一級；沒有標題就按
 *    字數分塊、每塊以第一句當標題）。內文右邊放得下時是小地圖（2026-12-19 使用者選的，取代原本有標題的
 *    一欄目錄），放不下（手機）是右下角一顆按鈕，點開從下面
 *    滑出目錄。目前讀到的那段反白，判斷也和 app 一樣：標題已經捲過畫面上方 30% 的最後一段。
 * 2. 引用卡片：在內文選一段字，下面浮出「分享引用」，畫成和 app 的 QuoteCardView 一樣的卡片（米色紙底、
 *    左邊主色線、思源宋體），可以分享或下載。付費文章最多 100 字（app 的 QuoteText.paidLimit），
 *    引用是宣傳，不能變成把付費內文整段貼到站外。
 *
 * 碎念、書摘、語錄不載入這支（post.hbs）。沒有 JS 時文章照常能讀。
 */
(function () {
    'use strict';

    var script = document.currentScript;
    var content = document.querySelector('.single-content.gh-content');
    if (!script || !content) return;
    var post = {
        title: script.dataset.title || document.title,
        url: script.dataset.url || location.href.split('#')[0],
        paid: script.dataset.paid === '1'
    };

    // ── 文章結構 ─────────────────────────────────────────────

    // 和 app 的 measure() 同一套：找出直接含有文字的區塊（行內元素換成所在的區塊），只留最外層
    function blocksOf(root) {
        var inline = /^(A|B|I|EM|STRONG|SPAN|CODE|MARK|U|S|SMALL|SUP|SUB|LABEL)$/;
        var holders = new Set();
        root.querySelectorAll('*').forEach(function (el) {
            // 付費牆的訂閱提示（dawn 的 .single-cta）、卡片的說明文字不算內文
            if (el.closest('figcaption, .single-cta, .kg-signup-card, .kg-cta-card, script, style')) return;
            var heading = /^H[1-6]$/.test(el.tagName);
            var hasText = Array.prototype.some.call(el.childNodes, function (n) {
                return n.nodeType === 3 && n.textContent.trim();
            });
            if (!heading && !hasText) return;
            var block = el;
            while (inline.test(block.tagName) && block.parentElement && block.parentElement !== root) block = block.parentElement;
            holders.add(block);
        });
        return Array.from(holders).filter(function (el) {
            for (var p = el.parentElement; p && p !== root; p = p.parentElement) if (holders.has(p)) return false;
            return true;
        });
    }

    function levelOf(el) {
        var m = /^H([1-6])$/.exec(el.tagName);
        return m ? Number(m[1]) : 0;
    }

    function charsOf(text) { return text.replace(/\s/g, '').length; }

    function buildSections() {
        var blocks = blocksOf(content);
        var texts = new Map(blocks.map(function (el) { return [el, el.innerText || '']; }));
        var levels = blocks.map(levelOf).filter(Boolean);
        var used = Array.from(new Set(levels)).sort();
        var split = new Set(used.slice(0, 1));
        if (used.length > 1 && levels.filter(function (l) { return l === used[0]; }).length <= 2) split.add(used[1]);

        var list = [];
        var cur = {title: '前言', el: null, chars: 0};
        function push() { if (cur.el || cur.chars) list.push(cur); }
        blocks.forEach(function (el) {
            if (split.has(levelOf(el))) {
                push();
                cur = {title: el.textContent.trim(), el: el, chars: 0};
            } else {
                cur.chars += charsOf(texts.get(el));
            }
        });
        push();

        // 沒有標題（或只有一段）：按字數分塊，每塊以第一句當標題
        if (list.length < 2) {
            var paragraphs = blocks.filter(function (el) { return !levelOf(el) && texts.get(el).trim(); });
            var total = paragraphs.reduce(function (n, el) { return n + charsOf(texts.get(el)); }, 0);
            var target = Math.max(400, total / 8);
            list = [];
            var chunk = null;
            paragraphs.forEach(function (el) {
                var text = texts.get(el).trim();
                if (!chunk) chunk = {title: text.split(/(?<=[。！？!?.])/)[0].slice(0, 40), el: el, chars: 0};
                chunk.chars += charsOf(text);
                if (chunk.chars >= target) { list.push(chunk); chunk = null; }
            });
            if (chunk) list.push(chunk);
            if (list[0]) list[0].el = null;
        }
        return list;
    }

    var sections = buildSections();
    // 三段以下看不出結構，不放
    if (sections.length >= 3) buildOutline(sections);

    function buildOutline(sections) {
        var top = function (s) { return s.el ? s.el.getBoundingClientRect().top + scrollY : content.getBoundingClientRect().top + scrollY; };
        var most = Math.max.apply(null, sections.map(function (s) { return s.chars; })) || 1;

        function list(className) {
            var ol = document.createElement('ol');
            ol.className = className;
            sections.forEach(function (s, i) {
                var li = document.createElement('li');
                var a = document.createElement('a');
                a.href = s.el && s.el.id ? '#' + s.el.id : '#';
                a.dataset.index = i;
                // 左邊的細線長度和字數成比例，同 app 結構膠囊上的線
                a.style.setProperty('--mi-share', Math.max(0.15, s.chars / most).toFixed(2));
                var label = document.createElement('span');
                label.textContent = s.title;
                a.appendChild(label);
                li.appendChild(a);
                ol.appendChild(li);
            });
            ol.addEventListener('click', function (event) {
                var a = event.target.closest('a[data-index]');
                if (!a) return;
                event.preventDefault();
                jump(Number(a.dataset.index));
            });
            return ol;
        }

        function jump(index) {
            var y = index === 0 && !sections[0].el ? top(sections[0]) - 120 : top(sections[index]) - 24;
            scrollTo({top: Math.max(0, y), behavior: 'smooth'});
            var s = sections[index];
            if (s.el && s.el.id) history.replaceState(null, '', '#' + s.el.id);
            closeSheet();
        }

        // 右邊放不下小地圖時：右下角的按鈕和下面滑出的目錄
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'mi-outline-button';
        button.setAttribute('aria-label', '文章結構');
        button.setAttribute('aria-expanded', 'false');
        button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h10M5 17h12"/></svg>';
        document.body.appendChild(button);

        var sheet = document.createElement('div');
        sheet.className = 'mi-sheet';
        sheet.hidden = true;
        sheet.innerHTML = '<div class="mi-sheet-backdrop"></div><div class="mi-sheet-panel" role="dialog" aria-label="文章結構"><div class="mi-sheet-title">文章結構</div></div>';
        var panel = sheet.querySelector('.mi-sheet-panel');
        panel.appendChild(list('mi-outline-list'));
        document.body.appendChild(sheet);

        function openSheet() {
            sheet.hidden = false;
            button.setAttribute('aria-expanded', 'true');
            requestAnimationFrame(function () {
                sheet.classList.add('is-open');
                var current = panel.querySelector('[aria-current]');
                if (current) current.scrollIntoView({block: 'center'});
            });
        }
        function closeSheet() {
            if (sheet.hidden) return;
            sheet.classList.remove('is-open');
            button.setAttribute('aria-expanded', 'false');
            setTimeout(function () { sheet.hidden = true; }, 250);
        }
        button.addEventListener('click', openSheet);
        sheet.querySelector('.mi-sheet-backdrop').addEventListener('click', closeSheet);
        addEventListener('keydown', function (event) { if (event.key === 'Escape') closeSheet(); });

        // 內文右邊的小地圖（照 VS Code 的 minimap）：每一行字照實際的寬度畫成一條線、圖片照
        // 實際的位置和大小畫，比例固定（長寬同一個比例，不變形）。文章比畫面長時小地圖自己跟著捲，方框
        // 一直在畫面內。段落標題用 DOM 的小字疊上去，才讀得到
        var map = document.createElement('div');
        map.className = 'mi-minimap';
        map.setAttribute('aria-hidden', 'true');
        var track = document.createElement('div');
        track.className = 'mi-minimap-track';
        var canvas = document.createElement('canvas');
        var frame = document.createElement('div');
        frame.className = 'mi-minimap-frame';
        track.appendChild(canvas);
        map.appendChild(track);
        map.appendChild(frame);
        document.body.appendChild(map);
        var mapScale = 0, mapOrigin = 0, mapHeight = 0, mapWidth = 0, mapLabels = [], mapOffset = 0;

        function textRects(root, out) {
            var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
                acceptNode: function (n) {
                    if (!n.textContent.trim()) return NodeFilter.FILTER_REJECT;
                    if (n.parentElement.closest('.single-cta, script, style')) return NodeFilter.FILTER_REJECT;
                    return NodeFilter.FILTER_ACCEPT;
                }
            });
            var range = document.createRange();
            for (var n = walker.nextNode(); n; n = walker.nextNode()) {
                range.selectNodeContents(n);
                var el = n.parentElement;
                var kind = el.closest('h1, h2, h3, h4, h5, h6') ? 'heading' : el.closest('a') ? 'link' : el.closest('figcaption') ? 'caption' : 'text';
                Array.prototype.forEach.call(range.getClientRects(), function (r) {
                    if (r.width > 1) out.push({r: r, kind: kind});
                });
            }
            return out;
        }

        function drawMap(width) {
            var column = content.querySelector(':scope > p') || content.firstElementChild;
            if (!column) return;
            var col = column.getBoundingClientRect();
            var box = content.getBoundingClientRect();
            mapOrigin = box.top + scrollY;
            var total = content.offsetHeight || 1;
            mapWidth = width;
            mapScale = width / col.width;
            mapHeight = total * mapScale;
            var ratio = window.devicePixelRatio || 1;
            canvas.width = Math.round(width * ratio);
            canvas.height = Math.round(mapHeight * ratio);
            canvas.style.width = width + 'px';
            canvas.style.height = mapHeight + 'px';
            var ctx = canvas.getContext('2d');
            ctx.scale(ratio, ratio);
            var css = getComputedStyle(document.documentElement);
            var colors = {
                text: css.getPropertyValue('--primary-text-color').trim() || '#888',
                heading: css.getPropertyValue('--brand-color').trim() || '#79d08a',
                link: css.getPropertyValue('--brand-color').trim() || '#79d08a',
                caption: css.getPropertyValue('--secondary-text-color').trim() || '#999'
            };
            var x = function (v) { return (v - col.left) * mapScale; };
            var y = function (v) { return (v - box.top) * mapScale; };
            // 字：一行一條，高度是行高的一半，置中
            textRects(content, []).forEach(function (item) {
                var r = item.r;
                var h = Math.max(1, r.height * mapScale * (item.kind === 'heading' ? 0.6 : 0.42));
                ctx.globalAlpha = item.kind === 'text' ? 0.38 : item.kind === 'caption' ? 0.3 : 0.75;
                ctx.fillStyle = colors[item.kind];
                ctx.fillRect(x(r.left), y(r.top) + (r.height * mapScale - h) / 2, Math.max(1, r.width * mapScale), h);
            });
            ctx.globalAlpha = 1;
            // 圖：每張照實際的位置畫；還沒載入的先畫灰底，載入後重畫（不為了小地圖去抓還沒捲到的大圖）
            content.querySelectorAll('img').forEach(function (img) {
                if (img.closest('.single-cta')) return;
                var r = img.getBoundingClientRect();
                if (r.width < 4 || r.height < 4) return;
                if (img.complete && img.naturalWidth) {
                    try { ctx.drawImage(img, x(r.left), y(r.top), r.width * mapScale, r.height * mapScale); return; } catch (e) {}
                } else {
                    img.addEventListener('load', scheduleDraw, {once: true});
                }
                ctx.fillStyle = colors.caption;
                ctx.globalAlpha = 0.25;
                ctx.fillRect(x(r.left), y(r.top), r.width * mapScale, r.height * mapScale);
                ctx.globalAlpha = 1;
            });
            // 段落標題（和目錄同一套分段，沒有標題的文章是每塊的第一句），太擠的跳過
            mapLabels.forEach(function (label) { label.remove(); });
            mapLabels = [];
            var lastY = -99;
            sections.forEach(function (s, i) {
                var ly = (top(s) - mapOrigin) * mapScale;
                if (ly - lastY < 20) return;
                lastY = ly;
                var label = document.createElement('span');
                label.className = 'mi-minimap-label';
                label.textContent = s.title;
                label.style.top = ly + 'px';
                label.dataset.index = i;
                track.appendChild(label);
                mapLabels.push(label);
            });
            reported = -1;
        }

        // 小地圖可以顯示的高度；文章比這長時小地圖跟著捲（同 VS Code：捲到幾成，小地圖就捲到幾成）
        function mapView() { return innerHeight - 140; }
        function progress() {
            var range = content.offsetHeight - innerHeight;
            return range > 0 ? Math.min(1, Math.max(0, (scrollY - mapOrigin) / range)) : 0;
        }
        // 按住小地圖（點或拖）的時候小地圖不跟著捲：點的位置要留在滑鼠下面（2026-12-19 使用者說點了之後
        // 滑鼠底下的東西瞬間跑掉，體感怪）。這時只在方框快跑出可視範圍時捲最少的距離；放開後平滑地回到
        // 照進度捲的位置（不用等滑鼠移開，使用者要的）
        var settling = null;
        function followOffset() {
            var most = Math.max(0, mapHeight - mapView());
            return most ? progress() * most : 0;
        }
        function placeFrame() {
            var view = mapView();
            var most = Math.max(0, mapHeight - view);
            if (grab) {
                var ft = (scrollY - mapOrigin) * mapScale, fh = Math.min(view, innerHeight * mapScale);
                if (ft - mapOffset < 0) mapOffset = ft;
                if (ft + fh - mapOffset > view) mapOffset = ft + fh - view;
                mapOffset = Math.min(most, Math.max(0, mapOffset));
            } else if (!settling) {
                mapOffset = followOffset();
            }
            applyOffset();
        }
        function applyOffset() {
            var view = mapView();
            track.style.transform = 'translateY(' + (-mapOffset) + 'px)';
            map.style.height = Math.min(view, mapHeight) + 'px';
            frame.style.top = ((scrollY - mapOrigin) * mapScale - mapOffset) + 'px';
            frame.style.height = Math.max(8, innerHeight * mapScale) + 'px';
        }
        // 回到照進度捲的位置：用 JS 逐格移（Safari 不一定會套 CSS 的 transition，2026-12-19 使用者看到瞬間跳），
        // 移的途中頁面又捲了也沒關係，每一格都重算目標
        function settle() {
            var from = mapOffset, start = performance.now();
            cancelAnimationFrame(settling);
            function step(now) {
                var k = Math.min(1, (now - start) / 350);
                var eased = 1 - Math.pow(1 - k, 3);
                mapOffset = from + (followOffset() - from) * eased;
                applyOffset();
                settling = k < 1 && !grab ? requestAnimationFrame(step) : null;
            }
            settling = requestAnimationFrame(step);
        }

        // 拖方框：按在方框上就照按下的位置拖；按在別處就把那個位置捲到畫面中間，再接著拖
        var grab = null;
        map.addEventListener('pointerdown', function (event) {
            if (event.button !== 0) return;
            event.preventDefault();
            map.setPointerCapture(event.pointerId);
            var y = event.clientY - map.getBoundingClientRect().top;
            cancelAnimationFrame(settling);
            settling = null;
            var ft = (scrollY - mapOrigin) * mapScale - mapOffset, fh = innerHeight * mapScale;
            grab = {y: y, scroll: scrollY};
            if (y < ft || y > ft + fh) {
                scrollTo(0, mapOrigin + (y + mapOffset) / mapScale - innerHeight / 2);
                grab.scroll = scrollY;
                placeFrame();
            }
            map.classList.add('is-dragging');
        });
        map.addEventListener('pointermove', function (event) {
            if (!grab) return;
            var dy = event.clientY - map.getBoundingClientRect().top - grab.y;
            scrollTo(0, grab.scroll + dy / mapScale);
        });
        function release() {
            if (!grab) return;
            grab = null;
            map.classList.remove('is-dragging');
            settle();
        }

        map.addEventListener('pointerup', release);
        map.addEventListener('pointercancel', release);

        var redraw = null;
        function scheduleDraw() {
            clearTimeout(redraw);
            redraw = setTimeout(function () { mapWidth = 0; update(); }, 200);
        }
        if (window.ResizeObserver) new ResizeObserver(scheduleDraw).observe(content);

        // 目前讀到的段落，和只在內文範圍內才顯示（捲到留言區就收起來）
        var reported = -1;
        var idle = null;
        function update() {
            var line = scrollY + innerHeight * 0.3;
            var index = 0;
            sections.forEach(function (s, i) { if (top(s) <= line) index = i; });
            if (index !== reported) {
                reported = index;
                document.querySelectorAll('.mi-outline-list a').forEach(function (a) {
                    if (Number(a.dataset.index) === index) a.setAttribute('aria-current', 'true');
                    else a.removeAttribute('aria-current');
                });
                // 小地圖上標的是不超過目前這段的最後一個（太擠被跳過的段落算在前一個標題裡）
                var current = null;
                mapLabels.forEach(function (label) { if (Number(label.dataset.index) <= index) current = label; });
                mapLabels.forEach(function (label) { label.classList.toggle('is-current', label === current); });
            }
            var rect = content.getBoundingClientRect();
            var inside = rect.top < innerHeight * 0.6 && rect.bottom > innerHeight * 0.4;
            // 右邊放不放得下：內文欄的寬度是後台設定的（這個站約 900px，不是 dawn 預設的 720px），照實際的右緣算。
            // .gh-content 本身是整個畫面寬的 grid，要量放在內文欄裡的段落
            var column = content.querySelector(':scope > p') || content.firstElementChild || content;
            var left = column.getBoundingClientRect().right + 40;
            var free = document.documentElement.clientWidth - left - 24;
            // 右邊有 80px 就放小地圖，寬度最多 140px
            var room = free >= 80;
            var width = Math.min(140, free);
            document.documentElement.classList.toggle('mi-outline-map', room);
            if (room) {
                map.style.left = left + 'px';
                map.style.width = width + 'px';
                if (Math.round(width) !== Math.round(mapWidth)) drawMap(width);
                placeFrame();
            }
            // 寬版的圖、圖庫和付費牆的訂閱提示會伸進右邊那欄，經過時先收起來
            var box = map.getBoundingClientRect();
            var covered = room && !grab && Array.prototype.some.call(wide, function (el) {
                var r = el.getBoundingClientRect();
                return r.right > left && r.bottom > box.top - 16 && r.top < box.bottom + 16;
            });
            map.classList.toggle('is-visible', room && (inside || !!grab) && !covered);
            button.classList.toggle('is-visible', inside);
        }
        var wide = content.parentElement.querySelectorAll('.kg-width-wide, .kg-width-full, .single-cta');
        // 捲動時按鈕淡出，停下來才回來（同 app 右下角的按鈕）
        addEventListener('scroll', function () {
            button.classList.add('is-scrolling');
            clearTimeout(idle);
            idle = setTimeout(function () { button.classList.remove('is-scrolling'); }, 500);
            update();
        }, {passive: true});
        addEventListener('resize', scheduleDraw);
        addEventListener('load', scheduleDraw);
        update();
    }

    // ── 引用卡片 ─────────────────────────────────────────────

    var PAID_LIMIT = 100;
    var PUBLIC_LIMIT = 200;
    var FONT_SIZES = [26, 23, 20, 18, 16, 15];
    // CardStyle（midori-ios 的 NoteCard.swift）。主色是 app 的 #79d0b8 在淺色主題的版本（Brand.swift 調深到白底 5:1）
    var PAPER = '#fbf8f1';
    var INK = '#292926';
    var BRAND = '#2b7b65';

    function prepare(selection) {
        var text = selection.split(/\n+/).map(function (line) {
            return line.split(/\s+/).filter(Boolean).join(' ');
        }).filter(Boolean).join('\n');
        if (!text) return null;
        var limit = post.paid ? PAID_LIMIT : PUBLIC_LIMIT;
        var chars = Array.from(text);
        if (chars.length <= limit) return {text: text, truncated: false};
        return {text: chars.slice(0, limit).join('').trim() + '…', truncated: true};
    }

    function displayURL(url) {
        var s;
        try { s = decodeURI(url); } catch (e) { s = url; }
        return s.replace(/^https?:\/\//, '').replace(/\/$/, '');
    }

    var shareButton = document.createElement('button');
    shareButton.type = 'button';
    shareButton.className = 'mi-quote-button';
    shareButton.hidden = true;
    shareButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h4v4c0 3-1.5 5-4 6M15 7h4v4c0 3-1.5 5-4 6"/></svg>分享引用';
    document.body.appendChild(shareButton);

    var picked = '';
    function selectionInContent() {
        var sel = getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
        var range = sel.getRangeAt(0);
        if (!content.contains(range.commonAncestorContainer)) return null;
        var text = sel.toString().trim();
        return text ? {range: range, text: text} : null;
    }
    var pending = null;
    document.addEventListener('selectionchange', function () {
        clearTimeout(pending);
        pending = setTimeout(function () {
            var found = selectionInContent();
            if (!found) { shareButton.hidden = true; return; }
            picked = found.text;
            var rects = found.range.getClientRects();
            var last = rects[rects.length - 1] || found.range.getBoundingClientRect();
            var first = rects[0] || last;
            // 放在選取範圍的下面：手機上系統的選單在上面
            shareButton.hidden = false;
            var width = shareButton.offsetWidth;
            var x = Math.min(Math.max(8, (first.left + last.right) / 2 - width / 2), document.documentElement.clientWidth - width - 8);
            shareButton.style.left = (x + scrollX) + 'px';
            shareButton.style.top = (last.bottom + scrollY + 12) + 'px';
        }, 200);
    });
    // 按下去之前先別讓選取消失（桌機上點按鈕會清掉選取）
    shareButton.addEventListener('mousedown', function (event) { event.preventDefault(); });
    shareButton.addEventListener('click', function () {
        var prepared = prepare(picked);
        shareButton.hidden = true;
        if (prepared) showCard(prepared);
    });

    // 思源宋體：字型檔放在主題裡（card-font/card-font.css 開頭說明為什麼不向 Google Fonts 要），切成一百多片，
    // 照 unicode-range 只下載卡片上用到的字所在的那幾片。CSS 到第一次分享才插入，平常讀文章不多一個請求。
    // 載不到就用系統的襯線字
    var FONT = 'MidoriCardSerif';
    var fontSheet = null;
    function loadFont(text) {
        if (!fontSheet) {
            fontSheet = new Promise(function (resolve) {
                var link = document.createElement('link');
                link.rel = 'stylesheet';
                // 跟著 reader.js 的 ?v=，主題更新時 CSS 也會換新
                link.href = script.src.replace(/reader\.js(\?|$)/, 'card-font/card-font.css$1');
                link.onload = function () { resolve(true); };
                link.onerror = function () { fontSheet = null; resolve(false); };
                document.head.appendChild(link);
            });
        }
        var timeout = new Promise(function (resolve) { setTimeout(resolve, 5000, false); });
        var load = fontSheet.then(function (ok) {
            if (!ok) return false;
            return document.fonts.load('600 16px ' + FONT, text).then(function (faces) { return faces.length > 0; });
        }).catch(function () { return false; });
        return Promise.race([load, timeout]);
    }

    function loadImage(src) {
        return new Promise(function (resolve) {
            if (!src) return resolve(null);
            var img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = function () { resolve(img); };
            img.onerror = function () { resolve(null); };
            img.src = src;
        });
    }

    // 斷行：中日文一個字一個字斷，英文單字不拆；行首不放逗號句號這類標點（往上一行擠）
    var NO_START = /^[，。、：；！？）」』】》〉,.!?:;)\]}…—]/;
    function wrap(ctx, text, width) {
        var lines = [];
        text.split('\n').forEach(function (paragraph) {
            var tokens = paragraph.match(/[A-Za-z0-9À-ɏ'’\-]+|\s+|./gu) || [];
            var line = '';
            tokens.forEach(function (token) {
                var next = line + token;
                if (!line || ctx.measureText(next.trimEnd()).width <= width || NO_START.test(token)) {
                    line = next;
                } else {
                    lines.push(line.trimEnd());
                    line = token.trimStart();
                }
            });
            lines.push(line.trimEnd());
        });
        return lines;
    }

    function font(size) { return '600 ' + size + 'px ' + FONT + ', "Noto Serif TC", "Songti TC", serif'; }

    // 和 QuoteCardView 同一個版面：360×450 pt，畫成 3 倍（1080×1350）
    function draw(quote, logo) {
        var S = 3, W = 360, H = 450;
        var canvas = document.createElement('canvas');
        canvas.width = W * S;
        canvas.height = H * S;
        var ctx = canvas.getContext('2d');
        ctx.scale(S, S);
        ctx.fillStyle = PAPER;
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = BRAND;
        ctx.fillRect(24, 34, 4, H - 68);

        var left = 40, right = W - 30, top = 34, bottom = H - 34, width = right - left;
        ctx.textBaseline = 'alphabetic';

        // 上面：「引用」和 logo
        ctx.font = font(12);
        ctx.fillStyle = BRAND;
        ctx.fillText('引用', left, top + 12);
        if (logo) {
            var lh = 15, lw = logo.naturalWidth * lh / logo.naturalHeight;
            ctx.drawImage(logo, right - lw, top + 12 - lh + 2, lw, lh);
        }
        var y = top + 12 + 20 + 4;

        // 下面：主色短線、標題（最多兩行）、網址，從底下往上排
        ctx.font = font(14);
        var titleLines = wrap(ctx, post.title, width);
        if (titleLines.length > 2) {
            var second = titleLines[1];
            while (second && ctx.measureText(second + '…').width > width) second = Array.from(second).slice(0, -1).join('');
            titleLines = [titleLines[0], second + '…'];
        }
        var urlY = bottom - 2;
        var titleBottom = urlY - 11 - 6;
        var titleTop = titleBottom - titleLines.length * 14 - (titleLines.length - 1) * 6;
        var ruleY = titleTop - 12 - 2;

        ctx.font = font(11);
        ctx.fillStyle = '#808080';
        var url = displayURL(post.url);
        while (url && ctx.measureText(url).width > width) url = url.slice(0, -2) + '…';
        ctx.fillText(url, left, urlY);
        ctx.font = font(14);
        ctx.fillStyle = '#404040';
        titleLines.forEach(function (line, i) { ctx.fillText(line, left, titleTop + 14 + i * 20); });
        ctx.fillStyle = BRAND;
        ctx.fillRect(left, ruleY, 28, 2);

        // 中間：引文用放得下的最大字級，上下置中
        var area = ruleY - 20 - y;
        var chosen = null;
        for (var i = 0; i < FONT_SIZES.length; i++) {
            var size = FONT_SIZES[i];
            ctx.font = font(size);
            var lines = wrap(ctx, quote, width);
            var step = size * 1.95;
            var height = lines.length * step - size * 0.5;
            chosen = {size: size, lines: lines, step: step, height: height};
            if (height <= area) break;
        }
        ctx.font = font(chosen.size);
        // 最小的字級也放不下（段落多、空行多）：放得下的行數為止，最後一行加「…」
        var fit = Math.max(1, Math.floor((area + chosen.size * 0.5) / chosen.step));
        if (chosen.lines.length > fit) {
            var lines = chosen.lines.slice(0, fit);
            var last = Array.from(lines[fit - 1].replace(/…$/, ''));
            while (last.length && ctx.measureText(last.join('') + '…').width > width) last.pop();
            lines[fit - 1] = last.join('').replace(/[，、。：；\s]+$/, '') + '…';
            chosen.lines = lines;
            chosen.height = fit * chosen.step - chosen.size * 0.5;
            canvas.clipped = true;
        }
        ctx.fillStyle = INK;
        var start = y + Math.max(0, (area - chosen.height) / 2);
        chosen.lines.forEach(function (line, i) {
            ctx.fillText(line, left, start + i * chosen.step + chosen.size * 1.05);
        });
        return canvas;
    }

    var dialog = null;
    function showCard(prepared) {
        if (!dialog) {
            dialog = document.createElement('div');
            dialog.className = 'mi-sheet mi-quote-dialog';
            dialog.innerHTML =
                '<div class="mi-sheet-backdrop"></div>' +
                '<div class="mi-quote-panel" role="dialog" aria-label="引用卡片">' +
                '<div class="mi-quote-preview"><span class="mi-quote-loading">正在畫卡片…</span></div>' +
                '<p class="mi-quote-note" hidden></p>' +
                '<div class="mi-quote-actions">' +
                '<button type="button" class="mi-quote-close">關閉</button>' +
                '<button type="button" class="mi-quote-download">下載</button>' +
                '<button type="button" class="mi-quote-share" hidden>分享</button>' +
                '</div></div>';
            document.body.appendChild(dialog);
            dialog.querySelector('.mi-sheet-backdrop').addEventListener('click', closeCard);
            dialog.querySelector('.mi-quote-close').addEventListener('click', closeCard);
            addEventListener('keydown', function (event) { if (event.key === 'Escape') closeCard(); });
        }
        var preview = dialog.querySelector('.mi-quote-preview');
        preview.innerHTML = '<span class="mi-quote-loading">正在畫卡片…</span>';
        var note = dialog.querySelector('.mi-quote-note');
        note.hidden = true;
        var shareBtn = dialog.querySelector('.mi-quote-share');
        var downloadBtn = dialog.querySelector('.mi-quote-download');
        shareBtn.hidden = true;
        downloadBtn.disabled = true;
        dialog.hidden = false;
        requestAnimationFrame(function () { dialog.classList.add('is-open'); });

        var logoEl = document.querySelector('.gh-head-logo img');
        Promise.all([
            loadFont(prepared.text + post.title + displayURL(post.url) + '引用…'),
            loadImage(logoEl && logoEl.src)
        ]).then(function (results) {
            var canvas = draw(prepared.text, results[1]);
            // 付費文章的上限要說清楚；其他的（公開文章超過 200 字、或卡片排不下）只說省略了
            if (post.paid && prepared.truncated) {
                note.textContent = '付費文章最多分享 ' + PAID_LIMIT + ' 個字，後面的省略了';
                note.hidden = false;
            } else if (prepared.truncated || canvas.clipped) {
                note.textContent = '卡片放不下的部分省略了';
                note.hidden = false;
            }
            canvas.toBlob(function (blob) {
                if (!blob) return;
                var url = URL.createObjectURL(blob);
                var img = document.createElement('img');
                img.src = url;
                img.alt = prepared.text;
                preview.innerHTML = '';
                preview.appendChild(img);
                var slug = (post.url.split('/').filter(Boolean).pop() || 'quote');
                var name = 'quote-' + decodeURIComponent(slug).slice(0, 40) + '.png';
                var file = new File([blob], name, {type: 'image/png'});
                downloadBtn.disabled = false;
                downloadBtn.onclick = function () {
                    var a = document.createElement('a');
                    a.href = url;
                    a.download = name;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                };
                // 手機上用系統的分享（可以直接存到相簿或貼到社群）。只給圖：網址已經在卡片上，
                // 有些 app 收到圖加網址時只留網址
                if (navigator.canShare && navigator.canShare({files: [file]})) {
                    shareBtn.hidden = false;
                    shareBtn.onclick = function () {
                        navigator.share({files: [file]}).catch(function () {});
                    };
                }
            }, 'image/png');
        });
    }

    function closeCard() {
        if (!dialog || dialog.hidden) return;
        dialog.classList.remove('is-open');
        setTimeout(function () { dialog.hidden = true; }, 250);
    }
})();
