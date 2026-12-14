# 模块失效与漏网广告排查手册（Debug Playbook）

本文总结自本仓库对 **知乎 iOS 11.19.0**、**百度贴吧 iOS 22.15.5.0** 等 App 模块的实机抓包排错实践，用于指导后续排查「去广告不彻底 / 一开始生效过一会儿失效 / 模块完全不生效 / 规则误杀正常功能」等问题。

---

## 1. 先按症状分类，再动手排查

| 现象 | 高概率根因 | 优先检查项 |
| :--- | :--- | :--- |
| **一开始生效，过几分钟或下次打开又冒出广告** | **HTTPDNS / TARS / QUIC / 长连接回退绕过**（冷启动走系统 DNS 命中 MITM，随后后台拉取新 IP 或推送配置切到直连 IP / QUIC） | 抓包搜 `resolv`、`httpdns`、`quic`、`tars`、`backup`、`socket`、`dns`；检查云端配置接口（如 `m-cloud`、`appcloud2`、`c/s/sync`）里的所有 IPv4/IPv6 与定时刷新键 |
| **完全不生效（连 `[Rule]` 域名拒绝似乎都没起作用）** | ① 模块语法/解析被 Clash 跳过；② App 走自定义 TCP 长连接/明文 HTTP/QUIC/直连 IP 绕过；③ 实际请求域名不在 `[MITM]` 列表内；④ 上游接口路径或参数顺序变化导致正则未命中 | 先检查 Clash 模块详情里的「已跳过」；再抓包确认实际命中的域名、协议（HTTP/HTTPS/Protobuf）与完整 URL |
| **原本正常的功能坏了（如回答页无法下翻、评论消失、页面空白）** | 上游激进规则把正常业务接口直接 `reject_dict(200)` / 返回 `{}`，或整块 `delete` 了含正常数据的父对象 | 抓包对比“关模块 vs 开模块”的响应体与重试风暴（如客户端反复请求 fallback 接口返回 `{}`） |
| **同接口改了 `data` 但页面广告还在** | 新版 App 引入**双轨/SDUI 字段**（如知乎 `topstory/recommend` 同时下发 `data` 和 `dataV1`） | 检查响应 JSON 的全部顶层键，不要只盯着旧字段 |

---

## 2. 局域网无侵入实机抓包法（Clash 专用）

当静态比对社区规则无法定位问题时，**不要盲猜接口**，直接在本机起一个临时 HTTP 接收服务，用临时透传调试模块把手机真机流量落盘分析：

1. **前置确认**：
   - Clash `ModuleResourceFetcher` 禁止本机 loopback / link-local，但**允许局域网私有 IP**（`.localNetwork`，如 `10.0.0.10` / `192.168.x.x`）。
   - Clash `ModuleScriptSession` 在 `$done({})` 调用时会立即取消所有在途 `$httpClient` 请求，因此抓包脚本**必须在 `$httpClient.post` 回调里调用 `$done({})`**，并配短超时（如 `timeout: 1500` ms + `setTimeout(..., 1800)` 兜底）确保 App 不卡死。
   - Windows 环境下本机抓包服务必须运行在沙盒外以绑定局域网端口。
2. **隐私与安全底线**：
   - 临时抓包脚本**严禁读取或上报请求头、Cookie、Authorization、设备 Token**；对 URL Query 参数中的敏感键（如 `BDUSS`、`stoken`、`token`）也应在抓包端脱敏，且定位与测试结束后务必清空抓包日志目录。
   - 自动跳过登录/账号/私信/支付/个人敏感接口及图片/音视频/字体/静态 JS/CSS 资源；
   - 脚本与日志全部放在 scratch 临时目录，绝不写入仓库目录；定位完毕立即关停服务并让用户卸载临时模块。
3. **两轮对比抓包法（最有效）**：
   - **第一轮（关闭目标模块，仅开临时抓包）**：拿到 App 未经改写的原始全量域名、接口路径、云端配置、HTTPDNS 响应与广告 JSON/Protobuf 结构。注意临时模块可先适度放宽 `[MITM]` 到 `*.target.com` 以发现新子域名（如 `httpdns.zhihu.com`、`web-render.zhihu.com`、`page-modular.zhihu.com`）。
   - **第二轮（同时开启目标模块 + 临时抓包）**：直接观测哪些 `[Rule]`/`[Rewrite]` 真正拦下了、哪些仍然漏网，以及是否触发客户端异常重试（例如误杀 `next-render` 后连续 4 次回退请求 `web-render.zhihu.com/next_render`）。

---

## 3. Clash 语法与脚本易踩坑清单

1. **明文 HTTP（80 端口）必须显式声明 `force-http-engine-hosts`**：
   - Clash 源码（`ModuleRuleMapping.swift` & `ModuleInjection.swift`）中，`[MITM] hostname` 仅接管 `443` 端口，而自动识别明文 HTTP 域名仅支持 `^http:\/\/<字面量域名>`。只要规则写的是 `^https?:\/\/...` 或带分组/交替的主机名正则（如贴吧 `(?:tieba(?:c)?|c\.tieba)\.baidu\.com`），**所有 80 端口明文流量都会彻底绕过模块引擎**。
   - 解决：在 `[General]` 显式添加 `force-http-engine-hosts = host1, host2`（Loon 模式下 Clash 自动 `.merge`，无任何警告）。
2. **Loon 新版条件语句的 phase 必须与动作匹配**：
   - `response.body.mock(...)`、`response.json.*` 属于 `responseActions`，**必须写 `response if ... then ...`**（不能写 `request if ... then response.body.mock(...)`，否则 Clash 会报 `unreadableLine` 静默跳过）。
   - 只要 `response if` 条件中不引用 `${response.status}` / `${response.header[...]}`，`response.body.mock(...)` 会在本地直接返回 Mock 响应，无需请求上游。
3. **二进制接口（Protobuf）与文本接口区分**：
   - 二进制响应脚本必须写 `binary_body_mode=true`（新版 Loon 语法）或 `binary-body-mode=true`（经典语法），脚本内 `$response.body` 为 `Uint8Array`。
   - 调试 Protobuf 接口时，临时抓包脚本需记录 URL、Content-Type、字节长度及原始二进制（Base64）样本，再用线格式扫描器核查脚本改写后的剩余字段，防止仅清空旧字段（如 `goods_info`）却残留新字段（如 `asyncCsj` 的 `f29`/`f36` 广告图与文案）。
4. **严防“全量拒答 / 整块删除”破坏业务**：
   - 优先**字段级精准删除**或**按类型过滤数组**，不要照搬上游对业务分页接口的 `reject_dict(200)`（如知乎 `next-render?type=answer`）或整块 `delete` 包含正常子字段的对象（如 `third_business.comment`）。
5. **本地缓存注意事项**：
   - App 通常会把 HTTPDNS 映射、TARS 调度配置、长连接开关（如贴吧 `lcs_strategy`）和开屏/搜索预设词持久化到本地缓存；修复并更新模块后，需**强退重开（必要时清缓存或重装）**才能彻底清除旧的绕过状态。

---

## 4. 修复后必须完成的回归验证

1. **静态合规**：运行 `python tools/validate.py`，确认 **0 errors, 0 warnings**（自托管 URL、零第三方依赖、Clash 语法、JS 安全扫描、`registry.json` 一致性）。
2. **真实样本单测**：用本轮抓包留存的真实响应 JSON / 二进制样本在本地用 Node.js（`vm` 沙盒模拟 `$request`/`$response`/`$argument`/`$done`）逐接口回归验证，既要验证广告/HTTPDNS 键被清除，也要验证正常业务字段（如分页、评论、正常帖）完整保留。
3. **更新溯源**：同步更新模块顶部 `@audited-at`/`@local-patches` 与 `registry.json` 的 `patches` 和 `audit.audited_at`。
