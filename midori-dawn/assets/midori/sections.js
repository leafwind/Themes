/*
 * 碎念、書摘、語錄的網頁行為，照 midori-ios 做：相對時間（Core/Post.swift 的 relativeLabel）、
 * 時間線每則最多 6 行加「顯示更多」、照片移到內文下面排成格子、點整則打開那一篇、分享；
 * 書摘、語錄的列表沒有特色圖片時用內文第一張圖。沒有 JS 的時候頁面照樣能看（全文、照片在原位）。
 */
(function () {
    'use strict';

    // 剛剛、5 分鐘、3 小時、2 天，一週以上是日期（今年的不寫年）。和 app 一樣用讀者手機的時區
    function relative(date, now) {
        var seconds = (now - date) / 1000;
        if (seconds < 60) return '剛剛';
        if (seconds < 3600) return Math.floor(seconds / 60) + ' 分鐘';
        if (seconds < 86400) return Math.floor(seconds / 3600) + ' 小時';
        if (seconds < 7 * 86400) return Math.floor(seconds / 86400) + ' 天';
        var day = (date.getMonth() + 1) + '月' + date.getDate() + '日';
        return date.getFullYear() === now.getFullYear() ? day : date.getFullYear() + '年' + day;
    }

    // 2026/4/17 13:04（app 的 timeLabel）
    function absolute(date) {
        var minutes = ('0' + date.getMinutes()).slice(-2);
        return date.getFullYear() + '/' + (date.getMonth() + 1) + '/' + date.getDate() + ' ' +
            date.getHours() + ':' + minutes;
    }

    document.querySelectorAll('time[data-mi-time]').forEach(function (time) {
        var date = new Date(time.getAttribute('datetime'));
        if (isNaN(date)) return;
        time.textContent = time.dataset.miTime === 'relative' ? relative(date, new Date()) : absolute(date);
    });

    // 照片：圖片卡、圖庫卡裡的圖拿出來，最多四格。用 src（原圖），不用 srcset：中文檔名的縮圖有問題
    function moveImages(note) {
        var text = note.querySelector('.mi-note-text');
        var box = note.querySelector('.mi-note-images');
        var urls = [];
        text.querySelectorAll('figure.kg-image-card, figure.kg-gallery-card').forEach(function (figure) {
            figure.querySelectorAll('img').forEach(function (img) { urls.push(img.getAttribute('src')); });
            figure.remove();
        });
        if (!urls.length) return;
        var shown = urls.slice(0, 4);
        box.dataset.count = shown.length;
        shown.forEach(function (url, index) {
            var cell = document.createElement('div');
            var img = document.createElement('img');
            img.src = url;
            img.alt = '';
            img.loading = 'lazy';
            cell.appendChild(img);
            if (index === 3 && urls.length > 4) {
                var more = document.createElement('span');
                more.className = 'mi-more-images';
                more.textContent = '+' + (urls.length - 4);
                cell.appendChild(more);
            }
            box.appendChild(cell);
        });
        box.hidden = false;
        if (!text.textContent.trim()) text.hidden = true;
    }

    document.querySelectorAll('.mi-note').forEach(function (note) {
        moveImages(note);
        var text = note.querySelector('.mi-note-text');
        var more = note.querySelector('.mi-note-more');
        text.classList.add('mi-clamp');
        // 圖、字型載入完高度會變，量兩次
        function measure() { more.hidden = text.hidden || text.scrollHeight <= text.clientHeight + 1; }
        requestAnimationFrame(measure);
        window.addEventListener('load', measure);
        // 點整則打開那一篇；點連結、按鈕、選字的時候不算
        note.addEventListener('click', function (event) {
            if (event.target.closest('a, button, video, audio, iframe, input')) return;
            if (String(window.getSelection())) return;
            location.href = note.dataset.url;
        });
    });

    document.querySelectorAll('.mi-share').forEach(function (button) {
        button.addEventListener('click', function () {
            var url = button.dataset.url;
            if (navigator.share) {
                navigator.share({url: url}).catch(function () {});
                return;
            }
            if (!navigator.clipboard) { location.href = url; return; }
            navigator.clipboard.writeText(url).then(function () {
                button.dataset.copied = '';
                setTimeout(function () { delete button.dataset.copied; }, 2000);
            });
        });
    });

    // 書摘、語錄的列表：沒有特色圖片就用內文第一張圖。<template> 裡的圖不會被瀏覽器載入
    document.querySelectorAll('template.mi-row-content').forEach(function (template) {
        var img = template.content.querySelector('img');
        if (!img) { template.remove(); return; }
        var thumb = document.createElement('img');
        thumb.className = 'mi-row-thumb';
        thumb.src = img.getAttribute('src');
        thumb.alt = '';
        thumb.loading = 'lazy';
        template.replaceWith(thumb);
    });
})();
