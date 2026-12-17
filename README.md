# pi-hashline-lean

Anchored edits with compact schemas and PiDeck plan and permission checks.

保留锚点编辑与撤销，缩短工具说明。Codemode 可用时按需调用 copy、move。PiDeck 计划模式禁止写操作；配置了桌面安全策略时复用其确认流程。

基于 [pi-hashline-edit-pro 7.2.1](https://github.com/YuGiMob/pi-hashline-edit-pro)，固定依赖版本。桌面安全门适配 Windows 的标准 PiDeck 安装目录。启用安全策略但未找到安全门时，扩展加载失败，以免跳过授权。

## 安装与更新

验证环境：Windows、Pi 1.10.0、Node.js 26。先停用同功能的原版入口或本地 Lean 入口，避免重复注册。使用 Git 安装，依赖由 Pi 在仓库目录内安装。

```sh
pi install git:github.com/QUNIXNG/pi-hashline-lean
# 以后更新这个仓库
pi update --extension git:github.com/QUNIXNG/pi-hashline-lean
```

重新打开会话。要回退，运行 `pi remove git:github.com/QUNIXNG/pi-hashline-lean` 并重新启用原入口。

## 本地核验

在克隆目录设置 `PI_HOST` 为已安装的 `@earendil-works/pi-coding-agent` 包根目录，执行：

```sh
npm ci --ignore-scripts --legacy-peer-deps
npm run check
```
