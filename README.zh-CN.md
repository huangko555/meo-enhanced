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

## 一份文档，三种工作方式

| 模式 | 适合做什么 |
| --- | --- |
| **实时（Live）** | 直接在渲染后的文档中写作，编辑表格、图片、图表和公式。 |
| **源码（Source）** | 查看完整 Markdown，精确调整语法，或与预览分栏对照。 |
| **预览（Preview）** | 专注阅读，切换预览风格，并导出文档。 |

三种模式使用同一份内容，切换时保留阅读位置。资源管理器中的 **MEO Outline** 可在三种模式中跳转标题；底部状态栏显示行数与字数，实时和源码模式还支持选中字数统计。

悬停标题，点击左侧箭头即可折叠章节。点击常驻箭头或标题后的省略号可重新展开。**快捷操作** 支持切换当前章节、全部折叠、全部展开和按标题级别折叠。三种模式与分栏预览共享折叠状态。正文折叠会同步到内置目录，单独收放目录不会改变正文。

在同一工作区重新打开本地文件或重启 VS Code 后，能按标题及其上级标题唯一匹配的章节会恢复折叠。无法确认的章节保持展开。选择 **全部展开** 可清除此文件的折叠记录。记录保存在工作区，不写入 Markdown 文件。

![实时、源码和预览三种视图的竖向对照：直接编辑表格、查看原始 Markdown 标记，以及阅读完整排版](docs/readme/zh-cn/display-modes.png)

按 **Alt+/** 搜索操作和自定义动作。默认使用精简工具栏，格式命令收在**插入**菜单里。选择菜单底部的**显示完整工具栏**即可展开。已明确选择的布局会保留。点击 **# 行号**，输入行号后按回车跳转。要定位断链、缺图或缺少定义的脚注，在快捷操作中选择**检查文档**。点击检查栏中的结果即可选中原文并直接修改。详见[写作、导航和正则替换](docs/editing-preferences.md#工具栏与快捷操作)。

点击 **markdownlint** 或**写作建议**标题右侧的**开启**，即可检查当前草稿，工具栏也会显示**文档检查**按钮。点击同一位置的 **⋯** 可关闭该项检查。markdownlint 无需安装其他扩展，在 **⋯** 中还可选择检查时机、设置保存时自动修复。点击**配置规则…**可选择**推荐（默认）**、**官方默认**或**自定义**，修改自动保存。项目已有配置时优先使用项目规则。发现格式问题时，工具栏按钮显示警示图标。打开右侧检查栏，点击问题旁的**修复**可处理单项。点击**批量修复…**（窄栏下在 **⋯** 中）可按规则勾选或全选当前页，核对数量后点**修复选中项**才会修改正文。**保存时自动修复**需单独开启，只整理连续空行、标题井号后的多余空格和文末换行。[查看规则和大文档限制](docs/editing-preferences.md#文档检查和正则替换)。

要把散落在各处的图片、音视频和 PDF 等文件归到文档旁边，按 **Alt+/** 选择[整理文档附件](docs/image-storage.md#整理文档附件)。确认后，MEO 会复制附件并把引用改为相对路径，保留原件。

## 导出 HTML、PDF、Word 和 ZIP

在预览模式中点击 **导出为…**。HTML、PDF 和 Word 都可选择是否包含目录。要连同引用的本地附件一起分享 Markdown，选择 **导出为 ZIP（含附件）**。

在实时或预览中拖动分隔线调整列宽。鼠标停在表头右下角的三点上，可优先展开这一列或全部同名列。也可以从导出菜单打开[调整表格列宽](docs/table-column-widths.md)面板。**列宽设置不会修改 Markdown 原文**。HTML、PDF 和 Word 沿用这些设置。内置 GitHub README 的预览、HTML 和 PDF 保持原生列宽。

所有导出都会在选择保存位置前检查当前正文。发现问题时，选 **继续导出** 使用已检查的内容，选 **去修改** 则切到实时模式并定位第一处问题。按 Esc 取消导出。开启“写作建议”后，导出前也会检查这类提示。

| 菜单选项 | 使用场景 | 导出结果 |
| --- | --- | --- |
| **导出为 ZIP（含附件）** | 分享 Markdown 和本地附件 | 打包当前正文和引用的本地附件，改写压缩包内副本的附件路径 |
| **导出为 HTML** | 在浏览器中阅读与分享 | 沿用当前预览样式和表格列宽 |
| **导出为 HTML（含目录）** | 按章节阅读、查看图片细节 | 根据文档标题生成目录侧栏，支持回到顶部、全屏看图、切换图片和临时调整表格列宽 |
| **导出为 PDF** | 固定版式，便于分享和打印 | 沿用预设，并适配分页布局 |
| **导出为 PDF（含目录）** | 按章节查阅或打印 | 根据文档标题生成目录页和书签 |
| **导出为 Word** | 交给他人继续编辑 | 使用固定样式导出可编辑的 .docx 文档 |
| **导出为 Word（含目录）** | 编辑带目录的长文档 | 根据文档标题生成可在 Word 中更新的目录 |

ZIP 将可用附件归入 `assets/`，合并重复引用并区分同名文件。远程链接保留原地址，不下载。未能收录的本地引用会保留并提示数量。[附件范围与限制](docs/image-storage.md#带附件导出)

导出的 HTML 含 Mermaid 图表时会内嵌渲染引擎。只分享这个 HTML 文件，就能在启用 JavaScript 的现代浏览器里离线查看图表；外部链接和媒体仍依赖原有资源。
HTML 也会内嵌 LaTeX 公式所用的样式和字体。PDF 若有图片未能加载，会保留文件并提示缺图；Word 将公式和 SVG 等图形保留为图片。

![导出菜单中的 ZIP（含附件）以及 HTML、PDF 和 Word 各自的普通版和含目录版](docs/readme/zh-cn/export-formats.png)

## 为文档选择风格，也可以制作自己的预设

内置 **默认、GitHub README、Newsprint、Whitey、Minimal** 五套预览风格。同一份内容可以呈现为项目说明、纸面文章或简洁笔记。

![同一份 Markdown 在 GitHub README、Newsprint、Minimal 与 Whitey 预设中的叠放对照，Whitey 位于最右侧](docs/readme/zh-cn/preview-styles.png)

想调整字体、颜色和排版，可以从仓库提供的示例开始，制作自己的预设：

1. 从[预设指南与示例](preview-presets/README.zh-CN.md)选择一套风格，修改配置和 CSS。
2. 点击预设菜单底部的 **自定义预设…**，进入管理页并导入预设文件夹。
3. 回到预览选择新预设；满意后导出 HTML 或 PDF，也可导出预设文件与他人分享。

预设用于独立预览、源码分栏预览及 HTML／PDF 导出。实时和源码编辑界面保留编辑器外观。

## 复杂内容，也能直接编辑

![每行两项展示表格工具栏、Mermaid 源码与图表、LaTeX 公式、语法高亮代码、可交互 HTML，以及图片原始链接和预览](docs/readme/zh-cn/complex-content.png)

- **表格**：直接编辑单元格，增删行列、调整对齐与列宽，跨单元格选择和复制。长表格提供浮动表头与工具栏。
- **Mermaid**：在文档原位置展开源码和实时预览，切换上下或左右布局、拖动分栏；支持缩放、全屏及复制图片或源码。
- **LaTeX**：点击块级公式即可编辑源码并查看实时结果，支持公式补全预览与格式化。也可按需开启 `\(...\)` 和 `\[...\]` 公式语法。
- **代码块与 HTML**：代码块支持语法高亮、复制和长代码折叠；受支持的安全 HTML 可以原位编辑、预览与格式化。
- **图片**：支持本地与远程图片，剪贴板图片自动保存并插入；保存目录与命名规则可配置。在实时或预览模式中[全屏看图](docs/image-storage.md#全屏看图)，用滚轮缩放、左右方向键切图，或点击 **定位原文** 跳到当前图片。

同时支持 Frontmatter Properties、GitHub Alerts、脚注、任务列表、Wiki 链接、`==高亮==` 和合并冲突处理。

更多用法见[设置与剪贴板说明](docs/editing-preferences.md)、[图片目录与命名设置](docs/image-storage.md)及[自定义预设指南](preview-presets/README.zh-CN.md)。界面提供简体中文与 English，可切换浅色、深色或跟随 VS Code，并调整字号与行间距。

## 用自定义动作串联常用操作

在 **全部设置 → 快捷键** 中选择 **新建动作**，用一个快捷键执行多个操作。

例如，在源码模式选中一行议题，用一个动作把它填入会议纪要模板，再切到实时模式查看结果。

![左侧为插入会议纪要的自定义动作设置，右侧为执行后在实时模式中生成的会议纪要，包含日期、议题和待办](docs/readme/zh-cn/custom-actions.png)

内置示例 **插入当前时间**，默认快捷键为 `Ctrl+Alt+T`。[使用说明](docs/editing-preferences.md#自定义动作)

## 在编辑器中审阅改动

编辑器侧边显示新增、修改和删除标记，工具栏汇总变更数量，右侧概览标记帮助定位改动在全文中的分布。源码模式还可展开修改前的内容，结合上下文检查每处变化。

![当前源码模式中的改动审阅，显示新增与删除内容、变更统计以及比较基线菜单](docs/readme/zh-cn/change-review.png)

| 比较基线 | 适合的场景 |
| --- | --- |
| **最近保存版本** | 手动编辑时，检查尚未保存的改动 |
| **本轮修改前版本** | 检查手动保存或 Agent 等工具连续写入产生的改动 |
| **手动快照** | 点击 **新建快照** 时记录当前文档，包括未保存的修改。创建快照不会保存原文档。可选择任意快照作为比较基准 |
| **Git 提交** | 选择 **最新提交** 自动跟随新提交，或按标题指定某次提交。重新打开文档时恢复「最新提交」 |

点击工具栏上的变更统计，在同一个菜单中查看历史版本、选择保存版本、快照或 Git 提交，也可以关闭比较。在快速设置里打开 **源码中显示修改前内容**，即可在源码模式下查看改动前的原文。快照和 Git 提交各先显示最近 3 条，点击组内的「显示更多」查看更早的版本。快照组还可以新建或删除快照。

按 **Alt+/** 打开快捷操作，搜索 **查看历史版本…**。实时和源码模式也可以从变更统计菜单进入。列表按文档、快照和 Git 提交分组。历史页里的 **最新提交** 指打开历史页时该文件的最新一次提交。要查看之后的新提交，请重新打开历史页。**当前文档** 包含进入时的未保存修改，历史版本只读，可以查找和复制文字。

从源码或源码分栏进入时，历史版本默认显示源码。从实时或预览进入时，默认显示预览。浏览时可以切换显示模式，换版本会保留本次选择。**添加对比版本** 后，两栏都显示源码。点击 **退出比较** 保留激活栏，或关闭任意一栏保留另一栏。单栏阅读会回到比较前的显示模式。点击 **返回编辑** 回到原稿，原来的显示模式和比较方式保持不变。

单栏和双栏都可以 **将此版本另存为** 或 **还原到当前文档**。选择 **直接还原** 会替换当前内容，不额外创建快照。选择 **另存后还原** 会先将当前文档（含未保存的修改）保存为新文件，取消或保存失败时不会还原。还原可一步撤销，保存沿用当前的自动或手动保存设置。

快照按文档路径存放在扩展本地存储中，关闭文档后保留。每个文档保留最近 10 份手动快照，旧版创建的恢复前快照仍可使用。

**本轮修改前版本** 取手动保存前的磁盘内容。对于外部写入，相邻写入间隔不超过 10 秒时，使用本轮首次写入前的内容。没有上一版时，日常比较使用最近保存版本，历史列表不重复列出它。

时间按本地时区显示。保存版本显示文件修改时间，手动快照显示固定时间，Git 显示提交时间。时间未知时留空。

## 安装与开始使用

从 [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=huangko555.meo-enhanced) 安装 **MEO Enhanced - Markdown 编辑器**，或在终端执行：

```shell
code --install-extension huangko555.meo-enhanced
```

安装后打开 Markdown 文件即可开始，也可以右键选择 **使用 MEO Enhanced 打开**。切换到预览模式，选择风格，再通过 **导出为…** 分享文档。

如果 VS Code 重开 Markdown 文件时显示文本编辑器，右键文件并选择 **使用 MEO Enhanced 打开**，即可在 MEO 中继续编辑。

- 需要 **VS Code 1.94.0 或更高版本**。
- 支持 `.md`、`.markdown`、`.mdx` 和 `.mdc` 文件。
- 可与原版 MEO 同时安装，编辑器、命令和设置相互独立。
- 离线安装：从 [GitHub Releases](https://github.com/huangko555/meo-enhanced/releases) 下载 VSIX，在 VS Code 中执行 **Extensions: Install from VSIX...**。

<details>
<summary>同时安装其他 Markdown 编辑器时，如何设置默认打开方式？</summary>

使用 VS Code 的 **打开方式… → 配置默认编辑器** 选择首选编辑器。如果其他扩展在启动时改写编辑器关联，仍需禁用或修复该扩展，才能保留你的选择。

</details>

## 赞助

MEO Enhanced 免费开源。如果它对你有帮助，欢迎自愿赞助，支持持续开发与维护。

- **[爱发电（支付宝／微信支付）](https://afdian.com/a/meoenhanced)**：可自选金额。爱发电按月展示赞助，单次支持请选择 1 个月；金额和续费设置以付款页显示为准。
- **[Ko-fi（国际用户）](https://ko-fi.com/meoenhanced)**：一次性打赏，可自选金额。

赞助不附带会员权益或服务承诺。

## 项目来源与许可证

基于 [Markdown Editor Optimized（MEO）](https://github.com/vadimmelnicuk/meo) 开发，使用 [CodeMirror](https://codemirror.net/) 实现编辑功能，交互设计参考 [Obsidian](https://obsidian.md/)。项目采用 [MIT License](LICENSE)。
