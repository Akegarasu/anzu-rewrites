# anzu-rewrites

个人自用、经过安全审计与全量自托管化的 Loon / Surge 模块仓库，面向 [Clash（clash.md）](https://clash.md/zh/guide/modules)（iPhone / iPad / Mac）模块系统构建。

## 仓库原则

- **零第三方运行时依赖**：所有模块引用的脚本、规则集、JQ、Mock 数据与图标均经审计并自托管至本仓库 `assets/`，统一使用 `https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/...`。
- **支持三种维护形态**：单上游审计镜像（`upstream`）、同 App 多上游去重整合为自有模块（`composed`）、纯自研模块（`original`）。
- **原生家族隔离**：Loon 模块放 `modules/loon/*.plugin`，Surge 模块放 `modules/surge/*.sgmodule`，避免跨家族解析导致的超时、MITM 与 `$done()` 语义偏差。
- **完整多源上游溯源**：所有上游模块与资产的原始 URL、SHA256、职责角色、审计记录与本地安全补丁均登记在 [`registry.json`](registry.json)，支持后续按单源精确增量更新。

## 模块目录

| 模块 ID | 名称 | 格式 | 形态 | Raw 链接 | 一键安装 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `xiaohongshu` | 小红书综合净化 | Loon (`.plugin`) | `composed`（多源整合） | [xiaohongshu.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/xiaohongshu.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Fxiaohongshu.plugin) |
| `zhihu` | 知乎综合净化 | Loon (`.plugin`) | `composed`（多源整合） | [zhihu.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/zhihu.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Fzhihu.plugin) |
| `tieba` | 百度贴吧综合净化 | Loon (`.plugin`) | `composed`（多源整合） | [tieba.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/tieba.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Ftieba.plugin) |
| `tieba-checkin` | 百度贴吧自动签到 | Loon (`.plugin`) | `upstream`（审计重写） | [tieba-checkin.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/tieba-checkin.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Ftieba-checkin.plugin) |
| `netease-music` | 网易云音乐综合净化 | Loon (`.plugin`) | `composed`（多源整合） | [netease-music.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/netease-music.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Fnetease-music.plugin) |
| `qidian` | 起点读书综合净化 | Loon (`.plugin`) | `composed`（多源整合） | [qidian.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/qidian.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Fqidian.plugin) |
| `x` | X (Twitter) 网页版净化 | Loon (`.plugin`) | `composed`（多源整合） | [x.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/x.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Fx.plugin) |
| `taobao` | 淘宝去广告 | Loon (`.plugin`) | `composed`（多源整合） | [taobao.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/taobao.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Ftaobao.plugin) |
| `pinduoduo` | 拼多多综合净化 | Loon (`.plugin`) | `composed`（多源整合） | [pinduoduo.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/pinduoduo.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Fpinduoduo.plugin) |
| `youtube` | YouTube 综合去广告与增强 | Loon (`.plugin`) | `composed`（多源整合） | [youtube.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/youtube.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Fyoutube.plugin) |
| `jd` | 京东纯净去广告 | Loon (`.plugin`) | `composed`（多源整合） | [jd.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/jd.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Fjd.plugin) |
| `weibo` | 微博纯净去广告 | Loon (`.plugin`) | `composed`（多源整合） | [weibo.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/weibo.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Fweibo.plugin) |
| `weibo-lite` | 微博轻享版去广告 | Loon (`.plugin`) | `composed`（多源整合） | [weibo-lite.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/weibo-lite.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Fweibo-lite.plugin) |
| `baidu-map` | 百度地图基础去广告 | Loon (`.plugin`) | `composed`（纯域名安全版） | [baidu-map.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/baidu-map.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Fbaidu-map.plugin) |
| `amap` | 高德地图纯净去广告 | Loon (`.plugin`) | `composed`（多源整合） | [amap.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/amap.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Famap.plugin) |
| `wechat` | 微信净化与外链解锁 | Loon (`.plugin`) | `composed`（多源整合） | [wechat.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/wechat.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Fwechat.plugin) |
| `meituan` | 美团生态综合净化 | Loon (`.plugin`) | `composed`（多源整合） | [meituan.plugin](https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/modules/loon/meituan.plugin) | [在 Clash 中安装](clash://install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FAkegarasu%2Fanzu-rewrites%2Fmain%2Fmodules%2Floon%2Fmeituan.plugin) |

## 目录结构

```text
anzu-rewrites/
├── AGENTS.md                   # Agent 审计、导入、多源整合、更新与自托管操作规范
├── registry.json               # 模块与资产上游溯源注册表（SSOT）
├── docs/
│   ├── clash-module-syntax.md  # Clash 模块支持语法与源码级兼容参考
│   └── audit-checklist.md      # 安全审计清单与多源整合审查标准
├── modules/
│   ├── loon/                   # Loon 格式模块（*.plugin）
│   └── surge/                  # Surge 格式模块（*.sgmodule）
├── assets/
│   ├── scripts/                # 自托管 JS 脚本
│   ├── rules/                  # 自托管规则集
│   ├── jq/                     # 自托管 JQ 表达式文件
│   ├── mock/                   # 自托管 Mock 响应/请求体文件
│   └── icons/                  # 自托管图标
└── tools/
    ├── validate.py             # 全仓合规、自托管零逃逸与 JS 安全静态检查
    └── check_updates.py        # 多源上游 SHA256 变更探测脚本
```

## 常用命令

```bash
# 运行全仓安全、自托管 URL 与 Clash 兼容性校验
python tools/validate.py

# 检查所有上游来源及资产更新（需要联网）
python tools/check_updates.py
python tools/check_updates.py --id <module-id> --save-dir .tmp/updates
```
