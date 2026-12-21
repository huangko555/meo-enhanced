# MEO Enhanced

Write, preview, and review complex Markdown in VS Code. Move freely between Live, Source, and Preview modes, with in-place rendering and editing for tables, Mermaid diagrams, LaTeX formulas, HTML, and more.

在 VS Code 中流畅编写、预览和审阅复杂 Markdown。自由切换实时、源码与预览模式，在文档原位查看和编辑表格、Mermaid 图表、LaTeX 公式与 HTML 等内容。

<p align="center">
  <a href="https://github.com/huangko555/meo-enhanced/blob/main/README.md">English</a> · <strong>简体中文</strong> · <a href="https://github.com/huangko555/meo-enhanced/blob/main/CONTRIBUTING.md">贡献指南</a>
</p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=huangko555.meo-enhanced"><strong>从 VS Code Marketplace 安装</strong></a> ·
  <a href="https://github.com/huangko555/meo-enhanced/releases">下载 VSIX</a> ·
  <a href="https://github.com/huangko555/meo-enhanced/blob/main/CHANGELOG.md">变更记录</a> ·
  <a href="#赞助">赞助</a>
</p>

![MEO Enhanced 在深色和浅色外观下显示同一份 Live 文档](docs/readme/zh-cn/product-overview.png)

[写作检查](#写作与检查) · [表格与图表](#表格图表与公式) · [版本对比](#在编辑器中审阅改动) · [导出](#导出与分享) · [安装](#安装与开始使用)

## 一份文档，三种工作方式

| 模式 | 适合做什么 |
| --- | --- |
| **实时（Live）** | 直接在渲染后的文档中写作，编辑表格、图片、图表和公式。 |
| **源码（Source）** | 精确调整 Markdown 语法，或与预览分栏对照。 |
| **预览（Preview）** | 专注阅读，切换排版风格，导出文档。 |

支持按标题级别折叠章节，切换模式时保留阅读位置和折叠状态。

![同一份项目交付笔记在实时、源码和预览模式下的对照](docs/readme/zh-cn/display-modes.png)

## 写作与检查

- **快捷操作**　支持按名称、拼音、首字母或快捷键搜索命令和自定义动作。
- **查找与替换**　支持正则表达式、逐项预览和批量替换，可一次撤销。
- **文档检查**　可发现断链和缺图，提供写作建议，内置 markdownlint 并支持批量修复。
- **长文档导航**　可通过大纲或行号跳转，也能回到上次浏览或编辑的位置。

界面支持简体中文和英文，可切换浅色、深色或跟随 VS Code。[写作与快捷键指南](docs/editing-preferences.md)

## 表格、图表与公式

- **表格**　可直接编辑单元格、框选复制、移动行列和按列排序。长表格支持浮动表头。
- **列宽与优先展示**　可手动调整列宽，也可为重要列优先分配空间。预览和导出 HTML、PDF、Word 时均可沿用这些设置。[跨表设置同名列示例](docs/table-column-widths.md)
- **Mermaid 与 LaTeX**　编辑源码时实时预览图表和公式，支持图表全屏缩放、公式补全与格式化。
- **代码块与 HTML**　支持语法高亮、长代码折叠，以及 HTML 原位编辑、预览与格式化。
- **图片与附件**　支持粘贴图片自动保存、全屏看图和定位原文，可集中整理本地附件并更新相对路径。[图片与附件设置](docs/image-storage.md)

![实时模式下的表格列菜单、Mermaid 图表、LaTeX 公式、代码块、HTML 和图片预览](docs/readme/zh-cn/complex-content.png)

还支持 Frontmatter 属性、GitHub Alerts、脚注、任务列表、Wiki 链接、`==高亮==` 和合并冲突处理。

## 在编辑器中审阅改动

编辑时可对照最近保存的内容、本轮修改前的版本、手动快照或 Git 提交，查看增删标记。

支持以源码或预览模式**查看历史版本**，也可并排比较两个版本，逐处审阅自己或 Agent 的改动。

![左栏是本轮修改前的项目交付计划，右栏是当前文档，增删内容分别以绿色和红色标出](docs/readme/zh-cn/change-review.png)

无需 Git，**手动快照**也能保留未保存的修改。历史版本可另存为新文件，也可还原到当前文档。还原前可先备份草稿。

## 导出与分享

导出前自动检查文档。HTML、PDF 和 Word 均可附带目录。

| 格式 | 适合的场景 |
| --- | --- |
| **HTML** | 保留预览样式，可离线显示 Mermaid 图表和 LaTeX 公式。含目录版还支持全屏看图和临时调整列宽。 |
| **PDF** | 保留预览风格，适合打印。含目录版提供目录页和书签。 |
| **Word** | 导出可编辑的 `.docx`，方便协作修订。公式和 SVG 以图片保留。 |
| **ZIP** | 将 Markdown 和引用的本地附件一起打包，自动调整副本中的相对路径。[附件范围](docs/image-storage.md#带附件导出) |

![预览模式中的导出菜单，提供 ZIP、HTML、PDF 和 Word](docs/readme/zh-cn/export-formats.png)

## 预览风格与自定义预设

内置 **默认、GitHub README、Newsprint、Whitey、Minimal** 五套风格，用于独立预览、源码分栏预览及 HTML、PDF 导出。支持用 CSS 自定义排版，预设可导入和分享。[预设指南与示例](preview-presets/README.zh-CN.md)

![同一份 Markdown 在 GitHub README、Newsprint、Minimal 与 Whitey 预设下的排版对照](docs/readme/zh-cn/preview-styles.png)

## 用自定义动作串联常用操作

一个快捷键可以执行多个操作。例如，把选中的议题填入会议纪要模板，再切到实时模式查看结果。[自定义动作示例](docs/editing-preferences.md#自定义动作)

![左侧配置自定义动作，右侧生成包含日期、议题和待办的会议纪要](docs/readme/zh-cn/custom-actions.png)

## 安装与开始使用

从 [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=huangko555.meo-enhanced) 安装，或从 [GitHub Releases](https://github.com/huangko555/meo-enhanced/releases) 下载 VSIX 离线安装。

```shell
code --install-extension huangko555.meo-enhanced
```

支持 VS Code 1.94.0 及以上版本，可打开 `.md`、`.markdown`、`.mdx` 和 `.mdc` 文件。可与原版 MEO 同时安装，命令和设置相互独立。

如果文件默认由其他编辑器打开，右键选择 **使用 MEO Enhanced 打开**，或通过 **打开方式… → 配置默认编辑器** 设置默认关联。

## 赞助

MEO Enhanced 免费开源。如果它对你有帮助，欢迎自愿赞助，支持持续开发与维护。

- **[爱发电（支付宝／微信支付）](https://afdian.com/a/meoenhanced)**：可自选金额。爱发电按月展示赞助，单次支持请选择 1 个月；金额和续费设置以付款页显示为准。
- **[Ko-fi（国际用户）](https://ko-fi.com/meoenhanced)**：一次性打赏，可自选金额。

赞助不附带会员权益或服务承诺。

## 项目来源与许可证

基于 [Markdown Editor Optimized（MEO）](https://github.com/vadimmelnicuk/meo) 开发，使用 [CodeMirror](https://codemirror.net/) 实现编辑功能，交互设计参考 [Obsidian](https://obsidian.md/)。项目采用 [MIT License](LICENSE)。
