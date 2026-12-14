# Clash（clash.md）模块可用写法与源码级兼容参考

> 本文基于 [clash.md 模块文档](https://clash.md/zh/guide/modules)、[兼容性说明](https://clash.md/zh/guide/compatibility) 以及本地 `Clash-Client` 源码（`Sources/ConfigStore/Module*.swift` 与 `Extension/Module/*.swift`）交叉核对整理。  
> 遇到文档未覆盖的边界行为时，以本地 `Clash-Client/` 源码为准。  
> **支持平台**：iPhone / iPad（1.0.13+）、Mac（1.0.15+）；Apple TV 不支持模块。

---

## 1. 格式识别与 Loon / Surge 模式关键差异

Clash 原生支持四种格式：Loon（`.plugin` / `.lpx`）、Surge / Shadowrocket（`.sgmodule` / `.module` / `.srmodule`）、Stash（`.stoverride`）和 Quantumult X（`.conf` / `.snippet`）。  
本仓库以 **Loon（`modules/loon/*.plugin`）** 与 **Surge（`modules/surge/*.sgmodule`）** 为主，按原生家族分目录保留。

### 1.1 自动判定逻辑（`ModuleParser.swift`）
只要满足以下**任意一条**，INI 模块即按 **Loon 模式**解析；否则按 **Surge 模式**解析：
1. 链接后缀为 `.plugin` 或 `.lpx`；
2. 正文包含 `[Rewrite]` 或 `[Argument]` 段；
3. 正文包含新版 Loon 条件规则（`request if` / `response if` / `cron ... then` / `network-changed then` / `generic then`）；
4. 非 `.sgmodule/.module/.srmodule/.stoverride/.yaml/.yml` 后缀，且 `[Script]` 中含旧版 Loon 脚本行。

> **重要警告**：切忌在不审视脚本语义的情况下跨家族修改后缀或混写区块！Loon 与 Surge 模式在 MITM 合并、超时单位、正文限制与 `$done()` 语义上存在实质差异。

### 1.2 Loon vs Surge 源码级差异对照

| 维度 | Loon 模式（`.plugin` / `.lpx`） | Surge 模式（`.sgmodule`） |
| :--- | :--- | :--- |
| **`[MITM] hostname`** | 自动合并（`.merge`：排除项置前、包含项追加），不写 `%APPEND%` 也不会覆盖其他模块 | 默认 `.replace`！**必须写 `%APPEND%`**（或 `%INSERT%`），否则会清空前面所有模块的解密范围 |
| **`[General]` 列表键** | 默认 `.append` 追加 | 需写 `%APPEND%` / `%INSERT%`，否则替换 |
| **跨格式段兼容** | 写 `[Header Rewrite]` / `[Body Rewrite]` / `[Map Local]` 照常生效，但「已跳过」会提示*“其他 App 的写法”* | `[URL Rewrite]` 中可兼容部分 Loon 操作行 |
| **参数 UI 控件** | `[Argument]` 支持 `switch`（开关）、`select`（下拉）、`input`（文本/数字），支持 `tag`/`desc` | `#!arguments=k:v` 仅支持纯文本输入框（无开关/下拉） |
| **HTTP 脚本默认超时** | **20 秒**（定时/事件/面板脚本 300 秒） | **5 秒** |
| **HTTP 正文大小上限** | **无默认硬上限**（仅受 iOS 剩余内存动态保护） | iOS 默认 **1 MB** / macOS **10 MB**；超限需显式写 `max-size=-1`（请求上限 32 MB） |
| **`$httpClient` 的 `timeout` 单位** | **毫秒（ms）**（源码内 `/ 1000`） | **秒（s）** |
| **请求脚本调用无参 `$done()`** | **断开连接（`closeConnection`）** | **原样放行（`passThrough`）** |
| **专属 JS 全局对象** | `$loon`、`$config`、`$dns`；`$environment` 仅 `generic` 脚本可用（含 `params`） | `$surge`（仅 `setSelectGroupPolicy`/`logbook` 有效，其余为 stub）；`$environment`（`system`、`surge-version`、`device-model` 等） |
| **无 key 调用 `$persistentStore`** | 按脚本名 `name` 读写共享空间 | 按 `scriptPath` 隔离读写 |

---

## 2. 头部元数据与参数系统

### 2.1 支持的 `#!` 元数据头
- 基础展示：`#!name=`、`#!desc=`、`#!author=`、`#!icon=`、`#!homepage=`、`#!category=`、`#!openurl=`、`#!date=`、`#!tag=`、`#!version=`
- 平台与版本约束：
  - `#!system=iOS,macOS`（Surge/Loon 通用；Loon 模式下含 `all` 或匹配平台词即放行）
  - `#!requirement=...`（支持 `SYSTEM`、`SYSTEM_VERSION`、`CORE_VERSION`（当前声明为 `22`）、`DEVICE_MODEL`、`LANGUAGE`；运算符 `== != >= <= > < AND OR NOT && || ! BEGINSWITH CONTAINS ENDSWITH LIKE MATCHES`）
- 转换器常见忽略键（静默忽略不报错）：`raw-url`、`tg-channel`、`basedon`、`surge_version`、`bundleid`、`update-url`、`total`、`mitm`、`reject`、`redirect`、`updatetime`、`edit`、`manual`
- 明确拒绝：`#!type=parser` 会被跳过（不支持解析器模块）

> 注：未知的 `#!key=value` 头会被收到 `manifest.otherKeys`（不会进「已跳过」），但为了兼顾原生 Loon/Surge 客户端，上游溯源信息统一使用普通 `#` 注释配合 `registry.json` 记录。

### 2.2 参数（设置项）的三种写法

1. **Loon `[Argument]` 段（推荐）**
   ```ini
   [Argument]
   enable_ad = switch, true, tag=去广告, desc=开启开屏广告拦截
   mode = select, "fast", "full", tag=模式, desc=选择处理策略
   custom_host = input, "example.com", type=text, tag=自定义域名, desc=填写域名
   limit_num = input, 10, type=number, tag=数量上限, desc=必须为合法数字
   ```
   - 传统段内引用：`{key}` 或 `${key}`（替换后如果变成 `#` / `;` / `//` 开头，该行将被视为注释忽略）。
   - 新版 Loon 条件段引用：`${key}`，严格遵循 `switch=bool`、`type=number`、`type=text` 类型校验。
   - **对象传参**：在 Loon `[Script]` 中写 `argument="[{k1},{k2}]"`（经典写法）或 `script("url", {${k1}, ${k2}})`（新版写法），JS 中 `$argument` 将直接收到带类型的对象 `{ k1: true, k2: 10 }`。

2. **Surge `#!arguments` 头**
   ```ini
   #!arguments=域名:example.com,开关:true
   #!arguments-desc=填写需要直连的域名
   ```
   - 正文用 `{{{域名}}}` 替换；未声明的占位符会导致该行进「已跳过」（但脚本的 `argument=` 参数例外，会原样传给脚本）。

3. **存储型设置（直连 `$persistentStore`）**
   - `#!select=key,选项1,选项2` / `#!input=key`：显示在模块“设置”中并直接读写共享存储。

---

## 3. 各 `[Section]` 可用语法速查

### 3.1 `[Rule]`（分流规则）
排在用户配置自身规则之前；**不允许 `MATCH` / `FINAL`**。策略支持 `DIRECT`、`REJECT`、`REJECT-DROP`、`REJECT-200/IMG/TINYGIF/DICT/ARRAY/VIDEO`、`PROXY`（或配置里的策略组名，不存在时回退至默认匹配目标）。

- **内核规则（无需 HTTPS 解密）**：
  - 域名：`DOMAIN`、`DOMAIN-SUFFIX`（自动去前导点）、`DOMAIN-KEYWORD`、`DOMAIN-WILDCARD`、`DOMAIN-REGEX`
  - IP / 地理：`IP-CIDR`、`IP-CIDR6`（自动补 `/32` 或 `/128`）、`IP-SUFFIX`、`IP-ASN`（自动去 `AS` 前缀）、`GEOIP`（不支持 `UNKNOWN`）、`GEOSITE`
  - 端口与网络：`SRC-IP-CIDR`/`SRC-IP`、`DST-PORT`/`DEST-PORT`（支持 `>=`/`<=`/`>`/`<` 范围转换）、`SRC-PORT`、`IN-PORT`、`NETWORK`、`PROTOCOL`（`TCP`/`UDP`/`QUIC`/`HTTP`/`HTTPS`/`TLS`/`STUN`/`MTPROTO`）、`HOSTNAME-TYPE`（`IPV4`/`IPV6`/`SIMPLE`/`DOMAIN`）
  - 子网：`SUBNET,TYPE:WIFI|WIRED|CELLULAR,<policy>` 或 `SUBNET,ROUTER:<ip>,<policy>`（**不支持** `SSID`/`BSSID`/`MCCMNC`）
  - 进程（**仅 macOS**）：`PROCESS-NAME`、`PROCESS-PATH`、`PROCESS-NAME-REGEX`、`PROCESS-PATH-REGEX`、`PROCESS-NAME-WILDCARD`、`PROCESS-PATH-WILDCARD`
  - 逻辑组合：`AND`、`OR`、`NOT`（最深 10 层）
  - 可用选项：`no-resolve`、`src`（其余选项如 `extended-matching`、`pre-matching`、`force-remote-dns` 等会被安全忽略或标记）
- **请求层规则（遇 HTTPS 需解密）**：`URL-REGEX`、`USER-AGENT`（可与逻辑规则组合）
- **规则集**：
  - `RULE-SET,https://...,<policy>[,update-interval=86400][,no-resolve]`
  - `RULE-SET,LAN,DIRECT` / `RULE-SET,SYSTEM,DIRECT`（内置列表）
  - `DOMAIN-SET,https://...,<policy>`
  - Loon 简写：`https://example.com/rules.list,<policy>`
  - 内联规则集：先定义 `[RuleSet MyList]`，再在 `[Rule]` 中引用 `RULE-SET,MyList,<policy>`
  - **iOS 内存预算**：所有模块规则集总堆权重上限 `40,000`（普通域/IP 权重 0，正则权重 20，单列表正则上限 1,000、关键词 20,000、其他 20,000，单文件上限 16 MB）。
- **不支持的规则**：`DEVICE-NAME`、`MAC-ADDRESS`、`CELLULAR-CARRIER`、`CELLULAR-RADIO`、本地/相对路径规则集、规则脚本。

### 3.2 `[Rewrite]`（Loon 经典 + 新版条件语法）

#### A. Loon 经典写法
- **拦截 / 重定向 / 透明重写**：
  ```ini
  ^https?:\/\/ad\.example\.com\/ reject          # 注意：Loon 2段式 reject 映射为 rejectDrop
  ^https?:\/\/ad\.example\.com\/ reject-200      # 也支持 reject-img / reject-tinygif / reject-dict / reject-array / reject-video / reject-drop / reject-no-drop
  ^https?:\/\/old\.example\.com\/(.*)$ 302 https://new.example.com/$1
  ^https?:\/\/old\.example\.com\/(.*)$ 307 https://new.example.com/$1
  ^https?:\/\/old\.example\.com\/(.*)$ header https://new.example.com/$1
  ```
- **请求/响应头重写**（支持同行多组参数）：
  - `<regex> header-add|request-header-add|response-header-add <Name> <Value> ...`
  - `<regex> header-del|request-header-del|response-header-del <Name> ...`
  - `<regex> header-replace|request-header-replace|response-header-replace <Name> <Value> ...`
  - `<regex> header-replace-regex|request-header-replace-regex|response-header-replace-regex <Name> <SearchRegex> <Replacement> ...`
- **正文正则替换**：
  - `<regex> request-body-replace-regex <SearchRegex> <Replacement> ...`
  - `<regex> response-body-replace-regex <SearchRegex> <Replacement> ...`
- **JSON 字段修改 / jq**（支持多组路径值；**不支持** `[*]` 通配数组下标）：
  - `<regex> request-body-json-del|response-body-json-del <path1> <path2>`
  - `<regex> request-body-json-replace|response-body-json-replace <path1> <val1> ...`
  - `<regex> request-body-json-add|response-body-json-add <path1> <val1> ...`
  - `<regex> request-body-json-jq|response-body-json-jq '<jq表达式>'` 或 `jq-path=https://...`
- **本地 Mock**：
  - `<regex> mock-response-body data-type=<json|text|html|css|javascript|png|gif|jpeg|svg|mp4|...> data="..." [status-code=200] [mock-data-is-base64=true]`（或用 `data-path=https://...`）
  - `<regex> mock-request-body data-type=... data="..."`

#### B. Loon 新版条件写法
格式：`<request|response> if <条件表达式> then <动作1> | <动作2> ...`
- **条件变量**：`${url}`、`${request.method}`、`${request.header['Name']}`；响应阶段额外支持 `${response.status}`、`${response.header['Name']}`；也支持 `[Argument]` 变量 `${arg}`。
- **运算符与组合**：`~=`（正则，支持 `/pattern/ims` 与 `as cap` 命名捕获组，后续动作通过 `${cap.1}` 引用）、`==`（支持 `== null` 判空头）、`&&`、`||`、`(...)`（最深 16 层）。
- **Request 动作**：
  - `url.replace("...")`、`redirect(302|307, "...")`
  - `reject`（裸写为 `rejectDrop`）、`reject(code[, "text"])`、`reject_img(code)`、`reject_dict(code)`、`reject_array(code)`、`reject_video(code)`
  - `request.header.add/set(k, v)`、`request.header.del(k)`、`request.header.replace(k, /re/, "rep")`（均支持数组批处理 `([k1, k2], [v1, v2])`）
  - `request.body.replace(/re/, "rep")`
  - `request.json.add/replace(path, val)`、`request.json.delete(path)`、`request.json.jq("expr")`、`request.json.jq_file("url")`
  - `request.body.mock(type, body[, base64])`、`request.body.mock_file(type, url[, base64])`
- **Response 动作**：
  - `response.header.add/set/del/replace(...)`
  - `response.body.replace(/re/, "rep")`
  - `response.json.add/replace/delete(...)`、`response.json.jq("expr")`、`response.json.jq_file("url")`
  - `response.body.mock(type, body[, status[, base64]])`、`response.body.mock_file(type, url[, status[, base64]])`（使用 mock 时条件不可引用 response 状态/头，仅可搭配 `response.header.*`）

### 3.3 Surge 风格重写段（`[URL Rewrite]` / `[Header Rewrite]` / `[Body Rewrite]` / `[Map Local]`）
- `[URL Rewrite]`：`<regex> <target> 302|307|header|transparent`、`<regex> - reject[-200|-img|-tinygif|-dict|-array|-video|-drop]`
- `[Header Rewrite]`：`http-request|http-response <regex> header-add|header-del|header-replace|header-replace-regex ...`
- `[Body Rewrite]`：
  - `http-request|http-response <regex> <search> <replace> [...]`
  - `http-request-jq|http-response-jq <regex> '<jq>'`（或 `jq-path=https://...`）
  - `<regex> request-json-del|replace|add` / `response-json-del|replace|add`（truthy / missingOrNull 语义）
- `[Map Local]`：`<regex> data-type=text|json|tiny-gif|base64|file data="..." [status-code=200] [header="K:V|K2:V2"]`（`data-type=file` 时 `data=` 须为完整 `http(s)://` URL）

### 3.4 `[Script]`（脚本定义）
三种语法均支持：

1. **Loon 经典写法**（URL 正则会自动加 `(?i)`；`script-path=` 必须为完整 `http(s)://` URL）：
   ```ini
   http-response ^https?:\/\/api\.example\.com\/ script-path=https://..., requires-body=true, timeout=10, tag=脚本名, img-url=https://..., argument="[{k1},{k2}]"
   cron "0 9 * * *" script-path=https://..., timeout=30, tag=每日任务
   network-changed script-path=https://..., tag=网络切换
   generic script-path=https://..., tag=面板或节点脚本
   ```
   - 经典 Loon 格式中，多个 `network-changed` 仅**第一个生效**。

2. **Loon 新版条件脚本**：
   ```ini
   response if ${url} ~= /^https:\/\/api\.example\.com\// && ${response.status} == 200 then script("https://...", {${k1}, ${k2}}) with requires_body=true, timeout=10, tag="脚本名", enable=${enable_flag}
   cron "0 9 * * *" then script("https://...") with timeout=30, tag="每日任务"
   network-changed then script("https://...") with tag="网络切换"
   generic then script("https://...") with tag="通用脚本"
   ```
   - 新版 `response if ... then script(...)` 条件必须包含 `${url}` 守卫；且条件中不可使用 `as` 捕获组。

3. **Surge 写法**：
   ```ini
   脚本名 = type=http-response, pattern=^https://api\.example\.com/, requires-body=true, max-size=-1, timeout=10, script-path=https://..., argument={{{arg}}}
   定时名 = type=cron, cronexp="0 9 * * *", timeout=30, script-path=https://...
   事件名 = type=event, event-name=network-changed, script-path=https://...   # 还支持 notification / engine-started / profile-reloaded
   面板名 = type=generic, timeout=10, script-path=https://...
   ```

- **不支持的脚本能力**：`type=dns`、`type=rule`、`jq-path=`、本机文件路径、INI 内联脚本体。
- **Cron 表达式**：支持 5/6/7 段及 `@yearly`/`@annually`/`@monthly`/`@weekly`/`@daily`/`@midnight`/`@hourly`；不支持 Quartz 特殊字符（`L`/`W`/`#`）。

### 3.5 `[MITM]`、`[Panel]`、`[Host]`、`[General]`、`[IP Rewrite]`
- `[MITM]`：
  - `hostname = %APPEND% api.example.com, *.cdn.example.com, -exclude.example.com, host.com:8443, host.com:0`
  - 特殊占位：`<ip-address>`、`<ipv4-address>`、`<ipv6-address>`、`<simple-hostname>`
  - `h2 = true|false`
  - 禁止 `ca-p12`、`ca-passphrase`、`ca-keystore-name`
- `[Panel]`：`名称 = title=..., content=..., style=good|info|alert|error, icon=..., icon-color=..., script-name=..., update-interval=秒`
- `[Host]`：`域名 = IP[,IP]` / `别名` / `server:https://...` / `ip-mode:dual|ipv4-only|ipv6-only` / `domain-set:https://... = server:...` / `rule-set:https://... = server:...`（不支持 `script:`、`ssid:`、`ipv4/ipv6-preferred`）
- `[General]`：部分生效（`skip-proxy`、`real-ip`/`always-real-ip`、`bypass-tun`/`tun-excluded-routes`、`include-tun`/`tun-included-routes`、`dns-server`、`doh/doq/doh3/encrypted-dns-server`、`force-http-engine-hosts`、`ipv6`、`ipv6-vif`、`always-raw-tcp-hosts/keywords`、`block-quic` 等）
  - **明文 HTTP 80 端口关键注意（`ModuleRuleMapping.swift` & `ModuleInjection.swift`）**：`[MITM] hostname` 仅接管 `443` 端口；而自动识别明文 HTTP 域名（`plainHTTPHosts`）**只认 `^http:\/\/<字面量域名>`**。如果模块规则写的是 `^https?:\/\/...` 或带分组/交替的主机名正则（如 `(?:tieba(?:c)?|c\.tieba)\.baidu\.com`），Clash **不会**自动把 80 端口流量送入模块引擎——必须显式配置 `[General]` `force-http-engine-hosts = host1, host2`（Loon 模式下自动 `.merge`，无任何警告）。
- **明确忽略的段**：`[Proxy]`、`[Proxy Group]`、`[Replica]`、`[Plugin]`

---

## 4. JS 脚本运行时能力（JavaScriptCore）

### 4.1 代理 API
- **上下文**：`$request`（`id`, `url`, `method`, `headers`, 请求阶段且 `requires-body=true` 时有 `body`）、`$response`（`status`, `headers`, `requires-body=true` 时有 `body`）；`binary-body-mode=true` 时 `body` 为 `Uint8Array`。
- **结束回调 `$done(...)`**：
  - 请求脚本：`$done({})` 放行；`$done({ url, headers, body })` 改请求；`$done({ response: { status, headers, body } })` 本地响应；`$done({ abort: true })` 断开连接。**切记**：无参 `$done()` 在 Loon 下会断开连接！
  - 响应脚本：`$done({})` 放行；`$done({ status, headers, body })` 或 `$done({ response: { ... } })` 改响应；`$done({ abort: true })` 断开连接。
  - 定时/事件脚本：`$done()`；面板脚本：`$done({ title, content, icon, iconColor, ... })`。
- **元信息**：`$argument`、`$script`（`name`, `type`, `startTime`, `sessionID`, `binaryBodyMode`）、`$trigger`、`$environment`、`$loon`（Loon）。
- **网络与工具**：
  - `$httpClient.get|post|put|delete|head|options|patch(urlOrOpts, (err, resp, data) => ...)`（支持 `binary-mode: true`；iOS 并发上限 8，macOS ARM64 为 64）。
  - `$persistentStore.read(key)` / `.write(val, key)` / `.remove()`（**危险：`.remove()` 会清空所有模块存储**）。
  - `$notification.post(title, subtitle, body, urlOrOpts, delayMs)`（支持 `open-url`/`url`、`media-url`、`action: "clipboard"`+`text`、`update-pasteboard`、`sound`；不支持 `media-base64`）。
  - `$utils.ungzip(uint8Array)`、`$utils.geoip(ip)`（`ipasn`/`ipaso` 返回 `null`）。
  - Loon 专属：`$config`（`getConfig`, `setSelectPolicy`, `getSubPolicies`, `getSelectedPolicy`, `setRunningModel`）、`$dns.query(...)`。
  - Surge 专属：`$surge.setSelectGroupPolicy(group, policy)`、`$surge.logbook(msg)`。

### 4.2 内置 Web 标准补丁（`ModuleScriptWebGlobals.swift` & `ModuleScriptDOM.swift`）
- `console.log/info/warn/error/debug`、`setTimeout`/`setInterval`/`clearTimeout`/`clearInterval`、`queueMicrotask`、`WebAssembly`
- `TextEncoder`、`TextDecoder`、`atob`、`btoa`、`URL`、`URLSearchParams`、`structuredClone`、`Object.hasOwn`、`.at()`、`findLast`/`findLastIndex`
- **内置 `DOMParser`**：脚本源码中只要出现 `DOMParser` 即自动注入完整 HTML/XML DOM 实现
- 支持顶层 `return`（解析报错时自动包裹 IIFE 重跑）

### 4.3 资源下载限制（`ModuleResourceFetcher.swift`）
- 脚本与资源禁止指向本机/link-local 地址；
- 自动拒绝返回 HTML 网页（`<!doctype html`、`<html` 等开头）的资源；
- 经典 `[Script]` 的 `script-path=` 仅接受完整 `http://` 或 `https://` URL，不支持相对路径。
