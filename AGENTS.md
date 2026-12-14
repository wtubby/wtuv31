CLAUDE.md

## Ant Design 开发规范（强制）

写任何 antd 相关代码前，必须用官方 `@ant-design/cli` 查询，不要凭记忆写 API/组件用法。本机已全局安装（`antd` 直接可用，6.7.3；项目内亦为 devDependency），优先使用 `antd` 命令：

- 写组件前查询：`antd info <Component> --lang zh`（Props/类型/默认值/废弃状态）
- 取可运行示例：`antd demo <Component> <demo> --format json`
- 查完整文档：`antd doc <Component> --lang zh`
- 查语义化样式 / 设计 Token：`antd semantic <Component>`、`antd token <Component>`
- 选组件：`antd list --lang zh`
- 改完 antd 代码后检查：`antd lint ./src`（或指定改动文件），必须处理 deprecated / usage / a11y / performance 告警
- 项目配置诊断：`antd doctor`

组件与写法一律遵循官方规范，禁止使用已废弃组件/Props（如 antd v6 中 `List` 已废弃，应改用 `Listy`；静态 `message.xxx` / `Modal.xxx` 应改用 `App.useApp()`）。

完整命令说明见 `.claude/skills/antd/SKILL.md`；MCP 配置见 `.mcp.json`（由 `antd setup --client claude --mode mcp` 生成）。
