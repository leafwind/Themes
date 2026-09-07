# midori.land 的 dawn 客製化

這個 fork（`leafwind/Themes`）只為了 midori.land 的主題存在。上游是 TryGhost/Themes（remote `upstream`），
站台用的是其中的 dawn，客製化疊在上游之上。部署在 ghost-ops 那個 repo（`bin/deploy-theme.sh`），它把
`packages/dawn` 整個複製到 VPS，不跑 build。`CLAUDE.md`、`AGENTS.md` 是上游的檔案，不要改，改了追上游會衝突，
這邊的說明都寫在這份。

## 結構

- history 是線性的：上游的 commit，上面疊著客製化的 commit，不留 merge commit。
- 每個客製化 commit 自成一個完整的單位：一項客製化（或一組分不開的），加上 `patch-dawn-theme.sh` 裡對應的
  那一段。每個 commit 裡的 `patch-dawn-theme.sh` 只寫到那一步為止。這樣追上游卡衝突時，可以一個 commit
  一個 commit 重做，每一步都看得懂自己在改什麼。
- 動到上游檔案的部分盡量小、獨立成自己的 commit，上游改了那個檔案時最容易衝突。新檔案放 `midori-dawn/`
  （fix 6 整包複製進 `packages/dawn`），新檔案不會和上游衝突。
- 目前有哪些：`git log --oneline $(git merge-base HEAD upstream/main)..HEAD`。每一項做什麼、為什麼，寫在
  `patch-dawn-theme.sh` 各段的註解。
- `deploy-theme.sh` 不跑 build，所以改到 CSS 的客製化要連編譯後的 `assets/built/screen.css` 一起改（fix 5）。
  `midori-dawn/assets/midori/` 是不經過 build 的普通檔案，用 `{{asset}}` 引入。

## 改客製化

1. 新檔案在 `midori-dawn/` 裡改；上游檔案的修改寫成 `patch-dawn-theme.sh` 裡的 sed，要能重複跑
   （已經套過就跳過；判斷「套過了沒」要看那一行本身，不要看別段也會出現的字）。
2. 跑 `./patch-dawn-theme.sh`，讓 `packages/dawn` 跟著變。
3. 決定改動屬於哪個 commit。延伸既有的一項就併進那個 commit，新的一項就新開一個：
   ```bash
   git commit --fixup=<那個 commit>
   GIT_SEQUENCE_EDITOR=true git rebase -i --autosquash $(git merge-base HEAD upstream/main)
   ```
4. 跑 `./verify-dawn-patches.sh`，每個 commit 都要是 ok（見下面）。
5. `git push --force-with-lease origin main`。
6. VPS 上的 `/opt/Themes` 是唯讀的部署 checkout，force push 之後會分岔，部署前先對齊，再部署：
   ```bash
   cd /opt/Themes && git fetch origin && git reset --hard origin/main
   cd /opt/ghost-ops && git pull && ./bin/deploy-theme.sh
   ```

## 追上游

```bash
git fetch upstream
git rebase upstream/main
```

衝突固定在上游常改的檔案（`partials/content.hbs`、`assets/built/screen.css` 這類）。不要手工合併：
取上游的版本，再用這個 commit 自己的 `patch-dawn-theme.sh` 把客製化套回去。rebase 裡的 `--ours` 是上游、
`--theirs` 是正在重放的客製化 commit，和 merge 時相反：

```bash
git checkout --ours <衝突的檔案>
./patch-dawn-theme.sh
git add -A packages/dawn && git rebase --continue
```

腳本只寫到這個 commit 為止，跑它會把這一步和之前的客製化都套上（都能重複跑），不會提早套到後面的。
rebase 完跑 `./verify-dawn-patches.sh`，再照上面的 4 到 6 推上去、部署。sed 對不上上游的新結構時，
腳本會照跑但沒有效果，verify 會抓出來；這時改那一段的 sed，併進那個 commit。

## 檢查：verify-dawn-patches.sh

對每個客製化 commit：在上游的基底上只放那個 commit 的 `patch-dawn-theme.sh` 和 `midori-dawn/`，跑腳本，
`packages/dawn` 要和那個 commit 一模一樣，跑第二次也不變，腳本要是 755。檢查的是 commit，不是工作目錄，
所以 commit 之後才跑。

這個條件成立，追上游時的「取上游版、再跑腳本」才不會默默漏掉客製化。2026-12-14 第一次檢查就抓到兩個：
延伸閱讀的排除被跳過（判斷套過了沒的 grep 被單篇那行誤判），以及 utils.css 的說明註解不是腳本加的。

本機沒有 gscan 的話，模板語法至少用 handlebars 的 parse 看過一次；畫面要部署後在網站上看。
