# anzu-rewrites

个人自用、经过安全审计与全量自托管化的 Loon / Surge 模块仓库，面向 [Clash（clash.md）](https://clash.md/zh/guide/modules)（iPhone / iPad / Mac）模块系统构建。

## 仓库原则

- **零第三方运行时依赖**：所有模块引用的脚本、规则集、JQ、Mock 数据与图标均经审计并自托管至本仓库 `assets/`，统一使用 `https://raw.githubusercontent.com/Akegarasu/anzu-rewrites/main/...`。
- **原生家族隔离**：Loon 模块放 `modules/loon/*.plugin`，Surge 模块放 `modules/surge/*.sgmodule`，避免跨家族解析导致的超时、MITM 与 `$done()` 语义偏差。
- **完整上游溯源**：所有导入模块及其资产的上游 URL、原始 SHA256、审计记录与本地安全补丁均登记在 [`registry.json`](registry.json)，支持后续安全增量更新。

## 模块目录

| 模块 ID | 名称 | 格式 | 来源 | Raw 链接 | 一键安装 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| _（尚未导入模块）_ | — | — | — | — | — |

## 目录结构

```text
anzu-rewrites/
├── AGENTS.md                   # Agent 审计、导入、更新与自托管操作规范
├── registry.json               # 模块与资产上游溯源注册表（SSOT）
├── docs/
│   ├── clash-module-syntax.md  # Clash 模块支持语法与源码级兼容参考
│   └── audit-checklist.md      # 安全审计清单与红线标准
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
    └── check_updates.py        # 上游源码 SHA256 变更探测脚本
```

## 常用命令

```bash
# 运行全仓安全、自托管 URL 与 Clash 兼容性校验
python tools/validate.py

# 检查已导入模块及资产的上游更新（需要联网）
python tools/check_updates.py
python tools/check_updates.py --id <module-id>
```
