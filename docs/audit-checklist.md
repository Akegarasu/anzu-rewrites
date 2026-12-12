# 模块与脚本安全审计清单

本清单适用于所有首次导入、多上游整合以及上游增量更新的模块。**任何未通过审计的内容均不得入库。**

---

## 一、阻断级红线（一票否决，除非彻底清除并经用户确认）

1. **不可审计的黑盒代码**
   - 使用 `javascript-obfuscator`、JSFuck、Packer、控制流平坦化、多层编码自解密壳等手段刻意隐藏逻辑的脚本，**直接拒绝导入**。
   - 若上游仅提供单行压缩（minified）版本，必须先格式化并逐行还原真实语义；无法确认其完整行为的一律视为不可信。
2. **动态远程代码执行（RCE）**
   - 脚本中禁止出现 `eval(...)`、`new Function(...)`、`setTimeout("...", ...)` / `setInterval("...", ...)` 字符串求值。
   - 禁止通过 `$httpClient` 拉取外部 JS 代码或动态规则字符串后解析执行。
3. **敏感信息外传与隐私窃取**
   - 严禁读取 Cookie、Authorization、Token、账号凭据、设备标识、位置、通信内容或任意请求/响应体后，通过 `$httpClient`、重定向 URL 查询参数、或 `$notification.post` 外发至非官方第三方服务器。
   - 严禁静默遥测、统计打点、版本更新上报（如向作者自建域名/Worker 发送设备信息或使用记录）。
4. **破坏性全局存储操作**
   - 严禁调用 `$persistentStore.remove()`——在 Clash（`ModuleScriptStore.swift`）中该方法会**清空全部模块的所有持久化数据**。
5. **MITM 过度授权**
   - `[MITM] hostname` 严禁包含 `*`、`*.*`、泛匹配高敏域名（银行、支付、邮箱、Apple/Google/GitHub 登录态、密码管理器等）或与模块声明功能完全无关的域名。
   - 每一个加入 MITM 的域名都必须能对应到本模块内具体的 `[Rewrite]` / `[URL Rewrite]` / `[Header Rewrite]` / `[Body Rewrite]` / `[Map Local]` / `[Script]` / `URL-REGEX` 规则。
6. **流量劫持与恶意重定向**
   - 检查所有 `302` / `307` / `header` / `transparent` / `url.replace` / `redirect` 以及 `$done({ url: ... })`：禁止劫持到第三方代理、未知域名、返利链接或钓鱼页。
   - 检查 `[Host]`：禁止将正常域名劫持至不明 IP 或不可信 DNS。
7. **第三方运行时依赖残留（零外部依赖原则）**
   - 本仓库实行**全部外部资产强制自托管**：模块内所有 `script-path`、`img-url`、`#!icon`、`jq-path`、`data-path`、`mock_file`、`jq_file`、`RULE-SET`、`DOMAIN-SET`、Loon URL 规则集、以及脚本内部拉取的外部静态资源，**必须全部下载审计并自托管到本仓库 `assets/`**，并改写为本仓库 Raw URL：
     `https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/...`

---

## 二、中风险与行为审查项（必须逐项核对并在审计结论中明确说明）

| 检查类别 | 审查重点 | 处理原则 |
| :--- | :--- | :--- |
| **`$httpClient` 外发请求** | 列出脚本内所有 `$httpClient.*` 请求的目标域名、方法、携带的 Header/Body | 仅允许模块核心功能必需的官方/明确可信接口；非必需的更新检查、作者打点、第三方统计一律剔除，并在 `registry.json` 的 `audit.allow_network_hosts` 与 `patches` 中登记 |
| **`$notification.post`** | 检查标题、内容、`open-url`/`url`、`media-url`、`clipboard`/`update-pasteboard` | 清除广告推广链接、频道引流弹窗与无必要剪贴板写入；保留功能性通知 |
| **`$persistentStore` 键名** | 检查读写的所有 key 名 | 确认有明确前缀避免跨模块冲突；无 key 调用需确认所属家族隔离语义 |
| **`$config` / `$surge` 控制** | 检查 `setSelectPolicy`、`setRunningModel`、`setSelectGroupPolicy` | 除非模块本身就是策略切换工具，否则禁止擅自切换代理模式或策略组 |
| **`[Rule]` / `[General]` 副作用** | 检查是否将敏感流量导向 `DIRECT` 或未知策略组、是否篡改 `dns-server` / `skip-proxy` / `bypass-tun` | 删除无关规则与越权全局设置 |
| **二进制 / 图标 / Mock 文件** | 核对下载文件的真实内容类型（Magic Bytes） | 确认不是 HTML 错误页（防 404/劫持页）、不含伪装可执行载荷 |

---

## 三、Clash 兼容性审查项（对照 `docs/clash-module-syntax.md`）

1. **家族归属正确**：
   - Loon 原生模块放 `modules/loon/<id>.plugin`；Surge 原生模块放 `modules/surge/<id>.sgmodule`。
   - **禁止跨家族盲改后缀**；如源模块为 QX（`.conf`/`.snippet`）或 Stash（`.stoverride`）且决定改写为 Loon/Surge，必须逐项适配 `$httpClient` 超时单位（Loon=ms / Surge=s）、`$done()` 无参语义（Loon=断开 / Surge=放行）、全局对象（`$loon`/`$surge`/`$prefs`/`$task`）及正文上限（`max-size`）。
2. **MITM 安全追加**：
   - Surge `.sgmodule` 的 `[MITM] hostname` **必须**以 `%APPEND%` 或 `%INSERT%` 开头，严禁裸写覆盖其他模块。
3. **无冲突或无效语法**：
   - 清理或适配 Clash 不支持的段/语法：`[Proxy]`、`[Proxy Group]`、`[Replica]`、`[Plugin]`、`MATCH`/`FINAL`、`type=dns`/`type=rule`、`#!type=parser`、`ca-p12`/`ca-passphrase`、`DEVICE-NAME`、`MAC-ADDRESS`、`CELLULAR-*`、`SUBNET,SSID/BSSID/MCCMNC`。
   - 检查是否存在 iOS 规则集堆权重超标风险（总预算 40,000，单条正则权重 20）。
   - 检查 Surge 响应脚本是否处理大正文（超过 1 MB 时在 iOS 需显式加 `max-size=-1`）。
4. **换行与编码**：
   - 所有文本文件必须为 UTF-8（无 BOM）+ LF（`\n`）换行。

---

## 四、多上游整合专项审查项（`origin: "composed"`）

1. **跨家族合入语义检查**：
   - 若将 Surge 来源合入 Loon `.plugin`（或反之），逐脚本检查 `$httpClient` 的 `timeout` 单位换算（ms ↔ s）、无参 `$done()` 显式化、以及全局对象（`$surge`/`$loon`/`$config`）兼容性。
   - 重写段统一转换为目标家族原生写法，避免在 Loon 模块中残留 `[Header Rewrite]`/`[Body Rewrite]`/`[Map Local]` 触发 Clash 提示。
2. **规则与脚本冲突检查**：
   - 核查多上游是否存在命中同一 URL 的正则重叠（如源 A `reject` 掉源 B 需要修改响应体的接口，或两个脚本同时修改同一 JSON 响应导致互相覆盖）。
   - 核查 `[Rule]` 顺序是否合理（精细规则在前、宽泛规则在后）。
3. **参数与存储隔离**：
   - 检查合并后的 `[Argument]` / `#!arguments` 是否存在重名参数或冗余开关，统一命名并同步修改引用与 `$argument`。
   - 检查多源脚本读写的 `$persistentStore` 键名是否意外冲突。
4. **MITM 合并最小化**：
   - 合并后去重，剔除重复项、被删功能遗留的僵尸域名，并检查 `-排除域名` 与包含域名是否互相打架。
5. **区块溯源完整性**：
   - 所有上游来源均须登记在 `registry.json` 的 `upstreams[]`（保留原始 SHA256），并在模块内用 `# --- from: <label> ---` / `# --- local ---` 清晰分隔，确保后续单源更新可精确 diff 合入。
