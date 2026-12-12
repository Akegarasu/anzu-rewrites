# AGENTS.md — `anzu-rewrites` 仓库运行规则与操作手册

本仓库用于维护个人自用的 Clash（[clash.md](https://clash.md/zh/guide/modules)）兼容 Loon / Surge 模块。  
支持三种模块形态：
- **`upstream`**：单上游模块审计镜像（保留原功能、全量自托管、按需施加安全补丁）；
- **`composed`**：多上游整合模块（汇总同一 App 的多个上游插件/脚本并结合本地定制，整合为我们自己的统一模块，同时逐源保留上游溯源）；
- **`original`**：纯自研模块。

**核心原则：安全可审计、零第三方运行时依赖、完整上游溯源、严格兼容 Clash 运行时。**

---

## 1. 仓库约定与红线

1. **Raw URL 基址**（唯一允许的模块外部资产域名）：
   `https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main`
2. **目录与命名规范**（`<id>` 统一使用小写英文、数字与连字符 `kebab-case`，如 `bilibili-suite`）：
   - Loon 原生模块：`modules/loon/<id>.plugin`
   - Surge 原生模块：`modules/surge/<id>.sgmodule`
   - 自托管 JS 脚本：`assets/scripts/<id>/<name>.js`（多上游整合防撞名优先使用 `<label>-<name>.js`）
   - 自托管规则集：`assets/rules/<id>/<name>.list`
   - 自托管 JQ 文件：`assets/jq/<id>/<name>.jq`
   - 自托管 Mock 文件：`assets/mock/<id>/<name>`
   - 自托管图标：`assets/icons/<id>.<ext>`（同模块有多个图标时用 `assets/icons/<id>/<name>.<ext>`）
3. **按原生家族保留，禁止盲改后缀**：
   - Loon 与 Surge 在 Clash 中存在运行时语义差异（MITM 合并、`$httpClient` 超时单位 ms/s、无参 `$done()` 行为、Surge `max-size` 限制、`$loon`/`$surge` 全局对象）。
   - 具体差异与支持语法必查 [docs/clash-module-syntax.md](docs/clash-module-syntax.md)；仍不确定时直接查阅本地只读源码 `Clash-Client/apple/ClashClient/Sources/ConfigStore/Module*.swift`。
   - 若上游为 Quantumult X（`.conf`/`.snippet`）或 Stash（`.stoverride`），或需要跨家族整合（如把 Surge 插件合入 Loon 整合包），必须逐项完成 API 与语义适配（见第 3 节）。
4. **全部外部资产强制自托管（零第三方运行时依赖）**：
   - 模块内的 `script-path=`、`img-url=`、`#!icon=`、`jq-path=`、`data-path=`、`mock_file(...)`、`jq_file(...)`、`RULE-SET`、`DOMAIN-SET`、Loon URL 规则集，以及脚本内部拉取的静态远程配置文件，**全部必须审计后下载至 `assets/` 并改写为本仓库 Raw URL**。
   - **例外**：仅允许模块匹配规则/重写正则所针对的目标业务 URL（如 `^https://api.example.com/...`）以及展示性 `#!homepage=` 字段指向外部域名。
5. **编码与换行**：所有文本文件统一 UTF-8（无 BOM）+ LF（`\n`）换行。
6. **严禁提交 `Clash-Client/`**：该目录已在 `.gitignore` 中排除，仅作本地参考源码。

---

## 2. 导入单上游模块标准流程（`origin: "upstream"`）

当用户提供一个上游模块链接直接导入时，按以下顺序严格执行：

### Step 1：拉取与资产盘点
1. 下载上游模块原文，**立即计算原始未修改字节的 SHA256**（记录到 `upstreams[0].upstream_sha256`）。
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
     // @from-upstream: <label>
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
     # @upstream[main]: <raw upstream module url> | author=<author> | role=<简述>
     # @fetched-at: YYYY-MM-DD
     # @audited-at: YYYY-MM-DD
     # @local-patches: <简述除自托管 URL 替换外的改动，无则写 none>
     # =========================================================
     ```
   - 将所有外部资产链接改写为 `https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/assets/...`。
   - 清理无关的第三方转换器引流头（如广告性 `#!tg-channel=`、`#!openurl=` 推广链接），保留必要的 `#!name=`、`#!desc=`、`#!author=`、`#!icon=`（已改自托管）、`#!homepage=`、`#!date=`、`#!version=`。

### Step 4：登记与自动化校验
1. 更新 `registry.json`（严格遵守第 5 节 Schema）。
2. 更新 `README.md` 中的模块总览表格（包含 Raw 订阅链接与 `clash://install-module?url=...` 一键安装链接）。
3. 运行全仓校验：
   ```bash
   python tools/validate.py
   ```
   必须 **0 error** 才算完成。
4. 向用户输出精炼审计报告（功能摘要、MITM 域名、脚本外发请求域名、安全/兼容补丁、校验结果）。

---

## 3. 多上游整合模块标准流程（`origin: "composed"`）

当需要将同一 App 的多个上游插件/脚本（可选叠加我们自己的规则）整合为一个统一的自有模块时，在完整执行第 2 节各上游独立审计的基础上，**额外严格执行以下整合规范**：

1. **逐源建档与唯一标签（`label`）**：
   - 为每个参与整合的上游分配简短可读的 `kebab-case` 标签（如 `adblock`、`feed-clean`、`unlock-vip`），全部登记进 `registry.json` 的 `upstreams[]`（含各自的 `url`、`author`、`role`、`fetched_at`、`upstream_sha256`）。
   - 如果多个上游的独立脚本无需合并执行，**优先按 `assets/scripts/<id>/<label>-<name>.js` 分文件自托管**，便于后续单源 diff 与增量更新；仅当命中同一 URL 必须合并为单个脚本时，将全部上游脚本来源分别登记在 `upstreams[]`（`kind: "script"`）并在 `patches` 中写明合并逻辑。
2. **跨家族语法与语义适配**：
   - 优先按整合目标的原生家族统一语法（通常以 Loon `.plugin` 为主，因 `[Argument]` 富控件与无默认正文大小上限更适合做综合插件）。
   - 若某个源来自 Surge 并合入 Loon `.plugin`（或反之），必须逐项核对并适配：
     - `[Header Rewrite]` / `[Body Rewrite]` / `[Map Local]` 改写为目标家族原生语法（避免 Clash 弹出跨格式提示）；
     - `$httpClient` 的 `timeout` 单位换算（Surge 秒 ↔ Loon 毫秒）；
     - 请求脚本中无参 `$done()` 显式改为 `$done({})` 或 `$done({ abort: true })`；
     - `$surge` / `$loon` / `$config` / `$environment` 全局对象检查与适配。
3. **冲突消解与去重**：
   - **`[Argument]` / `#!arguments`**：检查多源参数重名，必要时加 `<label>_` 前缀或合并重复开关，并同步更新规则/脚本引用；
   - **正则重叠与顺序**：排查同一 URL 是否同时命中多个上游的 `[Rewrite]` 或 `[Script]`（防止 `reject` 误杀另一脚本的改写目标，或重复修改同一字段）；
   - **`[MITM] hostname`**：去重合并，检查排除项 `-host` 与包含项是否互相冲突，保持最小权限；
   - **`$persistentStore`**：确认多源脚本的键名互不覆盖冲突。
4. **模块内分块溯源注释（强制，供后续 Agent 精准更新）**：
   - 顶部溯源块列出全部上游来源：
     ```ini
     # =========================================================
     # @id: <id>
     # @origin: composed
     # @upstream[adblock]: <url1> | author=<a1> | role=开屏与贴片去广告
     # @upstream[enhance]: <url2> | author=<a2> | role=画质解锁与净化
     # @fetched-at: YYYY-MM-DD
     # @audited-at: YYYY-MM-DD
     # @local-patches: 整合去重、统一开关参数、补齐本地规则
     # =========================================================
     ```
   - 在每个 `[Section]`（如 `[Argument]`、`[Rule]`、`[Rewrite]`、`[Script]`）内部使用清晰的来源分隔注释，便于单源变更时局部替换而不影响其他来源或本地规则：
     ```ini
     [Rewrite]
     # --- from: adblock ---
     ...
     # --- from: enhance ---
     ...
     # --- local ---
     ...
     ```

---

## 4. 上游更新标准流程（供后续维护 Agent 使用）

当用户要求检查或同步上游更新时：

1. 运行上游变更检测：
   ```bash
   python tools/check_updates.py                                    # 检查全部模块及资产
   python tools/check_updates.py --id <id> --save-dir .tmp/updates  # 拉取变更上游原文便于 diff
   ```
2. 脚本会对比 `upstreams[]` 与 `assets[]` 中每个上游 URL 最新字节的 SHA256 与 `registry.json` 中记录的 `upstream_sha256`。
3. 对每个标记为 `CHANGED` 的上游来源或资产：
   - **完整重跑安全与兼容性审计**（绝不能因为上次通过就盲信上游更新——供应链投毒常发生在后续更新！）；
   - 若为 `composed` 模块中的某个子来源（如 `upstream:<label>`）发生变更，**仅对照该来源对应的 `# --- from: <label> ---` 区块与关联资产进行增量合并**，绝不误删其他上游区块与 `# --- local ---` 自定义内容，并重新核查合并后的冲突（MITM、参数、正则顺序）；
   - 保留 `registry.json` 中登记的本地安全补丁（`patches`），避免上游覆盖把已移除的遥测/广告重新带回；
   - 若上游新增了外部脚本/规则/图标，走完整审计与自托管落地流程；
   - 若上游出现可疑变更、删除核心功能或重大破坏性变化，**暂停并向用户汇报 diff 与风险**。
4. 更新本地文件、`registry.json` 中对应来源的 `upstream_sha256` / `fetched_at` / `audit.audited_at` / `patches`，清理 `.tmp/`，运行 `python tools/validate.py` 确认 **0 error**。

---

## 5. `registry.json` Schema 规范

```json
{
  "$schema_version": 2,
  "repo": {
    "owner": "Akegarasu",
    "name": "anzu-rewrites",
    "branch": "main",
    "raw_base": "https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main"
  },
  "modules": [
    {
      "id": "example-suite",
      "name": "示例 App 综合净化",
      "family": "loon",
      "path": "modules/loon/example-suite.plugin",
      "origin": "composed",
      "upstreams": [
        {
          "label": "adblock",
          "kind": "module",
          "url": "https://raw.githubusercontent.com/authorA/repo/main/ad.plugin",
          "author": "authorA",
          "homepage": "https://github.com/authorA/repo",
          "role": "去开屏与信息流广告",
          "fetched_at": "2026-12-12",
          "upstream_sha256": "<64-char lowercase hex of raw upstream bytes>",
          "upstream_ref": "main"
        },
        {
          "label": "enhance",
          "kind": "module",
          "url": "https://raw.githubusercontent.com/authorB/repo/main/enhance.plugin",
          "author": "authorB",
          "homepage": "https://github.com/authorB/repo",
          "role": "界面精简与功能增强",
          "fetched_at": "2026-12-12",
          "upstream_sha256": "<64-char lowercase hex of raw upstream bytes>",
          "upstream_ref": "main"
        }
      ],
      "assets": [
        {
          "kind": "script",
          "path": "assets/scripts/example-suite/adblock-main.js",
          "from_upstream": "adblock",
          "upstream_url": "https://raw.githubusercontent.com/authorA/repo/main/ad.js",
          "fetched_at": "2026-12-12",
          "upstream_sha256": "<64-char lowercase hex of raw upstream bytes>",
          "patches": []
        },
        {
          "kind": "icon",
          "path": "assets/icons/example-suite.png",
          "from_upstream": null,
          "upstream_url": null,
          "fetched_at": null,
          "upstream_sha256": null,
          "patches": []
        }
      ],
      "patches": [
        "整合 adblock 与 enhance，统一 [Argument] 开关并去重 MITM"
      ],
      "audit": {
        "status": "passed_with_patches",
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

- `origin` 允许值与 `upstreams` 约束：
  - `"original"`：`upstreams` 必须为空数组 `[]`；
  - `"upstream"`：`upstreams` 长度必须为 `1`；
  - `"composed"`：`upstreams` 长度必须 `>= 1`（通常汇总 2 个及以上同 App 插件，也适用于基于单上游深度重写整合为自有插件的场景）。
- `upstreams[].kind` 仅允许：`"module"`、`"script"`、`"rule"`、`"jq"`、`"mock"`（默认 `"module"`）；`label` 须为模块内唯一的 `kebab-case`。
- `assets[].kind` 仅允许：`"script"`、`"rule"`、`"jq"`、`"mock"`、`"icon"`；`from_upstream` 为对应的 `upstreams[].label` 或 `null`（纯本地原创资产）。
- `audit.status` 仅允许：`"passed"`、`"passed_with_patches"`。
