# AGENTS.md — `anzu-rewrites` 仓库运行规则与操作手册

本仓库用于维护个人自用的 Clash（[clash.md](https://clash.md/zh/guide/modules)）兼容 Loon / Surge 模块。  
**核心原则：安全可审计、零第三方运行时依赖、完整上游溯源、严格兼容 Clash 运行时。**

---

## 1. 仓库约定与红线

1. **Raw URL 基址**（唯一允许的模块外部资产域名）：
   `https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main`
2. **目录与命名规范**（`<id>` 统一使用小写英文、数字与连字符 `kebab-case`，如 `bilibili-clean`）：
   - Loon 原生模块：`modules/loon/<id>.plugin`
   - Surge 原生模块：`modules/surge/<id>.sgmodule`
   - 自托管 JS 脚本：`assets/scripts/<id>/<name>.js`
   - 自托管规则集：`assets/rules/<id>/<name>.list`
   - 自托管 JQ 文件：`assets/jq/<id>/<name>.jq`
   - 自托管 Mock 文件：`assets/mock/<id>/<name>`
   - 自托管图标：`assets/icons/<id>.<ext>`（同模块有多个图标时用 `assets/icons/<id>/<name>.<ext>`）
3. **按原生家族保留，禁止盲改后缀**：
   - Loon 与 Surge 在 Clash 中存在运行时语义差异（MITM 合并、`$httpClient` 超时单位 ms/s、无参 `$done()` 行为、Surge `max-size` 限制、`$loon`/`$surge` 全局对象）。
   - 具体差异与支持语法必查 [docs/clash-module-syntax.md](docs/clash-module-syntax.md)；仍不确定时直接查阅本地只读源码 `Clash-Client/apple/ClashClient/Sources/ConfigStore/Module*.swift`。
   - 若上游为 Quantumult X（`.conf`/`.snippet`）或 Stash（`.stoverride`），需先征得用户确认是否转写为 Loon/Surge，并逐行完成 API 与语义适配。
4. **全部外部资产强制自托管（零第三方运行时依赖）**：
   - 模块内的 `script-path=`、`img-url=`、`#!icon=`、`jq-path=`、`data-path=`、`mock_file(...)`、`jq_file(...)`、`RULE-SET`、`DOMAIN-SET`、Loon URL 规则集，以及脚本内部拉取的静态远程配置文件，**全部必须审计后下载至 `assets/` 并改写为本仓库 Raw URL**。
   - **例外**：仅允许模块匹配规则/重写正则所针对的目标业务 URL（如 `^https://api.example.com/...`）以及展示性 `#!homepage=` 字段指向外部域名。
5. **编码与换行**：所有文本文件统一 UTF-8（无 BOM）+ LF（`\n`）换行。
6. **严禁提交 `Clash-Client/`**：该目录已在 `.gitignore` 中排除，仅作本地参考源码。

---

## 2. 导入第三方模块标准流程（SOP）

当用户提供一个或多个上游模块链接时，按以下顺序严格执行：

### Step 1：拉取与资产盘点
1. 下载上游模块原文，**立即计算原始未修改字节的 SHA256**（记录为 `upstream.upstream_sha256`）。
2. 解析模块内所有外部引用资产（脚本、规则集、jq、Mock 数据、图标），并下载全部资产，分别计算**原始未修改字节的 SHA256**（记录为对应 asset 的 `upstream_sha256`）。
3. 核对下载内容并非 HTML 报错页（如 404/防盗链页），图片类资产核对文件头（Magic Bytes）。

### Step 2：安全与兼容性审计（必须逐项对照 [docs/audit-checklist.md](docs/audit-checklist.md)）
1. **代码可读性**：若 JS 为压缩版（minified），必须还原可读逻辑逐行审查；若存在混淆壳/加密壳，**立即中止并向用户报告拒绝**。
2. **阻断级红线核查**：
   - 无 `eval` / `new Function` / 动态执行远程代码；
   - 无 `$persistentStore.remove()`；
   - 无隐私/Cookie/Token/设备信息外传、无隐蔽遥测打点；
   - `[MITM] hostname` 最小权限原则，无 `*` 或无关高敏域名，且每条主机名均对应具体规则/脚本；
   - 无恶意重定向/返利劫持/诱导通知/无故写剪贴板。
3. **中风险审查**：列出所有 `$httpClient` 目标域名、`$notification.post` 行为、`$persistentStore` 键名、`$config`/`$surge` 修改、以及 `[Rule]`/`[General]`/`[Host]` 副作用。
4. **Clash 兼容性核查**：
   - 检查是否存在 Clash 会跳过或报错的写法（见 `docs/clash-module-syntax.md`）；
   - 确保 Surge `.sgmodule` 的 `[MITM] hostname` 包含 `%APPEND%`（或 `%INSERT%`）；
   - 如发现任何阻断项、疑似遥测、或需要实质性删改功能，**先向用户汇报审计结论并等待拍板**，再执行导入。

### Step 3：自托管落地与改写
1. 将通过审计的资产存入 `assets/<kind>/<id>/...`：
   - 对 JS 脚本在顶部添加标准溯源注释（不破坏 `'use strict'` 或功能）：
     ```js
     // @module-id: <id>
     // @upstream-url: <raw upstream script url>
     // @upstream-sha256: <raw upstream sha256>
     // @audited-at: YYYY-MM-DD
     // @local-patches: none (或简述本地安全清理改动)
     ```
2. 将模块存入 `modules/loon/<id>.plugin` 或 `modules/surge/<id>.sgmodule`：
   - 保持 `#!name=` 等 `#!` 元数据头位于文件最顶部；
   - 在 `#!` 元数据头之后、第一个 `[Section]` 之前插入标准溯源注释块：
     ```ini
     # =========================================================
     # @id: <id>
     # @origin: upstream
     # @upstream-url: <raw upstream module url>
     # @upstream-author: <author>
     # @fetched-at: YYYY-MM-DD
     # @audited-at: YYYY-MM-DD
     # @local-patches: <简述除自托管 URL 替换外的改动，无则写 none>
     # =========================================================
     ```
   - 将所有外部资产链接改写为 `https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/assets/...`。
   - 清理无关的第三方转换器引流头（如广告性 `#!tg-channel=`、`#!openurl=` 推广链接），保留必要的 `#!name=`、`#!desc=`、`#!author=`、`#!icon=`（已改自托管）、`#!homepage=`、`#!date=`、`#!version=`。

### Step 4：登记与自动化校验
1. 更新 `registry.json`（严格遵守下方第 4 节 Schema）。
2. 更新 `README.md` 中的模块总览表格（包含 Raw 订阅链接与 `clash://install-module?url=...` 一键安装链接）。
3. 运行全仓校验：
   ```bash
   python tools/validate.py
   ```
   必须 **0 error** 才算完成。
4. 向用户输出精炼审计报告（包含：功能摘要、MITM 域名、脚本外发请求域名、应用了哪些安全/兼容补丁、校验结果）。

---

## 3. 上游更新标准流程（供后续维护 Agent 使用）

当用户要求检查或同步上游更新时：

1. 运行上游变更检测：
   ```bash
   python tools/check_updates.py              # 检查全部 upstream 模块及资产
   python tools/check_updates.py --id <id>    # 仅检查指定模块
   ```
2. 脚本会对比上游最新字节的 SHA256 与 `registry.json` 中记录的 `upstream_sha256`。
3. 对每个标记为 `CHANGED` 的模块或资产：
   - 拉取上游最新原文，并与当前本地版本（结合 `patches` 列表）逐行 diff；
   - **完整重跑安全与兼容性审计**（绝不能因为上次通过就盲信上游更新——供应链投毒常发生在后续更新！）；
   - 保留 `registry.json` 中登记的本地安全补丁（`patches`），避免上游覆盖把已移除的遥测/广告重新带回；
   - 若上游新增了新的外部脚本/规则/图标，同样走完整审计与自托管落地流程；
   - 若上游出现可疑变更或重大破坏性变化，**暂停并向用户汇报 diff 与风险**。
4. 更新本地文件、`registry.json` 中的 `upstream_sha256` / `fetched_at` / `audit.audited_at` / `patches`，并运行 `python tools/validate.py` 确认全部通过。

---

## 4. `registry.json` Schema 规范

```json
{
  "$schema_version": 1,
  "repo": {
    "owner": "Akegarasu",
    "name": "anzu-rewrites",
    "branch": "main",
    "raw_base": "https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main"
  },
  "modules": [
    {
      "id": "example-clean",
      "name": "示例模块名称",
      "family": "loon",
      "path": "modules/loon/example-clean.plugin",
      "origin": "upstream",
      "upstream": {
        "url": "https://raw.githubusercontent.com/author/repo/main/example.plugin",
        "author": "author",
        "homepage": "https://github.com/author/repo",
        "fetched_at": "2026-12-12",
        "upstream_sha256": "<64-char lowercase hex of raw upstream bytes>",
        "upstream_ref": "main"
      },
      "assets": [
        {
          "kind": "script",
          "path": "assets/scripts/example-clean/main.js",
          "upstream_url": "https://raw.githubusercontent.com/author/repo/main/main.js",
          "fetched_at": "2026-12-12",
          "upstream_sha256": "<64-char lowercase hex of raw upstream bytes>",
          "patches": []
        }
      ],
      "patches": [],
      "audit": {
        "status": "passed",
        "audited_at": "2026-12-12",
        "mitm_hosts": ["api.example.com"],
        "allow_network_hosts": [],
        "allow_warnings": [],
        "notes": "审计结论简述"
      }
    }
  ]
}
```

- 自研模块将 `origin` 设为 `"original"`，`upstream` 设为 `null`，资产中 `upstream_url` / `upstream_sha256` 设为 `null`。
- `kind` 仅允许：`"script"`、`"rule"`、`"jq"`、`"mock"`、`"icon"`。
- `audit.status` 仅允许：`"passed"`、`"passed_with_patches"`。
