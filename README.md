# MEO Enhanced

Write, preview, and review complex Markdown in VS Code. Move freely between Live, Source, and Preview modes, with in-place rendering and editing for tables, Mermaid diagrams, LaTeX formulas, HTML, and more.

在 VS Code 中流畅编写、预览和审阅复杂 Markdown。自由切换实时、源码与预览模式，在文档原位查看和编辑表格、Mermaid 图表、LaTeX 公式与 HTML 等内容。

<p align="center">
  <strong>English</strong> · <a href="https://github.com/huangko555/meo-enhanced/blob/main/README.zh-CN.md">简体中文</a> · <a href="https://github.com/huangko555/meo-enhanced/blob/main/CONTRIBUTING.md">Contributing</a>
</p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=huangko555.meo-enhanced"><strong>Install from VS Code Marketplace</strong></a> ·
  <a href="https://github.com/huangko555/meo-enhanced/releases">Download VSIX</a> ·
  <a href="https://github.com/huangko555/meo-enhanced/blob/main/CHANGELOG.md">Changelog</a> ·
  <a href="#sponsor">Sponsor</a>
</p>

![MEO Enhanced showing the same Live document in dark and light appearances](docs/readme/en/product-overview.png)

[Writing](#writing-and-document-checks) · [Tables](#tables-diagrams-and-formulas) · [History](#review-changes-in-the-editor) · [Export](#export-and-share) · [Install](#install-and-get-started)

## One document, three ways to work

| Mode | What you can do |
| --- | --- |
| **Live** | Write directly in the rendered document. Edit tables, images, diagrams, and formulas in place. |
| **Source** | Fine-tune Markdown syntax with an optional side-by-side preview. |
| **Preview** | Read the document, try different styles, and export it. |

Fold sections by heading level. MEO keeps your reading position and folded sections as you switch modes.

![The same project handoff notes in Live, Source, and Preview](docs/readme/en/display-modes.png)

## Writing and document checks

- **Quick Actions** — Find commands and custom actions by name, keyboard shortcut, pinyin, or initials.
- **Find and replace** — Search with regular expressions, preview individual replacements, and undo a bulk replacement in one step.
- **Document checks** — Find broken links and missing images, get writing suggestions, and fix formatting issues in bulk with built-in markdownlint.
- **Navigation** — Jump to a heading or line, retrace your steps, or return to your last edit.

The interface supports English and Simplified Chinese. Choose a light or dark theme, or follow VS Code. [Editing and shortcuts guide (Chinese)](docs/editing-preferences.md)

## Tables, diagrams, and formulas

- **Tables** — Edit cells in place, copy a range, move rows and columns, and sort by column. Sticky headers keep long tables readable.
- **Column widths and priorities** — Set widths manually or give key columns priority when space is tight. Use the same settings in Preview and when exporting to HTML, PDF, or Word. [Matching columns across tables (Chinese)](docs/table-column-widths.md)
- **Mermaid and LaTeX** — Preview diagrams and formulas as you type. Zoom in on full-screen diagrams, and use autocomplete and formatting for formulas.
- **Code and HTML** — View syntax highlighting, fold long code blocks, and edit, preview, and format HTML in place.
- **Images and attachments** — Save pasted images automatically, browse them in full screen, and jump back to the source. MEO can organize local attachments and update their relative paths. [Images and files](docs/image-storage.md#english)

![The table column menu, Mermaid and LaTeX previews, highlighted code, interactive HTML, and an image beside its Markdown link](docs/readme/en/complex-content.png)

MEO also supports frontmatter properties, GitHub alerts, footnotes, task lists, wiki links, `==highlights==`, and merge conflict resolution.

## Review changes in the editor

See additions and deletions as you write. Compare your draft with the last saved version, the version before your latest edits, a manual snapshot, or a Git commit.

**Version history** lets you read earlier drafts in Source or Preview. Compare two versions side by side and step through changes made by you or an agent.

![Side-by-side comparison of a project handoff plan before and after edits, with deletions in red and additions in green](docs/readme/en/change-review.png)

**Manual snapshots** capture unsaved edits even without Git. You can save an earlier version as a separate file or restore it in place, with the option to back up your draft first.

## Export and share

MEO checks the document before export. HTML, PDF, and Word files can include a table of contents.

| Format | What you get |
| --- | --- |
| **HTML** | A page in your preview style with offline Mermaid and LaTeX support. Adding a table of contents also enables full-screen image viewing and temporary column resizing. |
| **PDF** | A print-ready document in your preview style, with an optional contents page and bookmarks. |
| **Word** | An editable `.docx` for collaboration, with formulas and SVG graphics preserved as images. |
| **ZIP** | The Markdown file and its local attachments, with relative paths updated in the archived copy. [Attachment limits](docs/image-storage.md#english) |

![Export options for ZIP, HTML, PDF, and Word in Preview](docs/readme/en/export-formats.png)

## Preview styles and custom presets

Choose from **Default, GitHub README, Newsprint, Whitey, and Minimal**. Presets apply to Preview, the split preview in Source, and HTML and PDF exports. You can also create, import, and share custom presets with CSS. [Preset guide and examples](preview-presets/README.md)

![The same document in the GitHub README, Newsprint, Minimal, and Whitey styles](docs/readme/en/preview-styles.png)

## Combine steps with custom actions

One shortcut can run several commands. For example, a custom action can insert the selected agenda item into a meeting notes template and switch to Live. [Custom actions guide (Chinese)](docs/editing-preferences.md#自定义动作)

![A custom action on the left and the resulting meeting notes with a date, agenda item, and task on the right](docs/readme/en/custom-actions.png)

## Install and get started

Install from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=huangko555.meo-enhanced) or download a VSIX from [GitHub Releases](https://github.com/huangko555/meo-enhanced/releases) for offline installation.

```shell
code --install-extension huangko555.meo-enhanced
```

MEO Enhanced requires VS Code 1.94.0 or later and supports `.md`, `.markdown`, `.mdx`, and `.mdc` files. It can run alongside the original MEO with separate commands and settings.

If a file opens in another editor, right-click it and choose **Open With MEO Enhanced**. To change the default, use **Open With… → Configure Default Editor**.

## Sponsor

MEO Enhanced is free and open source. If it helps you, you can support its ongoing development and maintenance with a voluntary tip.

- **[Ko-fi — international supporters](https://ko-fi.com/meoenhanced)**: One-time tips with an amount you choose.
- **[Afdian — Alipay / WeChat Pay](https://afdian.com/a/meoenhanced)**: Choose your amount. Support is displayed in months; choose one month for a single payment. Check the amount and renewal settings at checkout.

Tips do not include membership benefits or service commitments.

## Project origin and license

Based on [Markdown Editor Optimized (MEO)](https://github.com/vadimmelnicuk/meo), with editing powered by [CodeMirror](https://codemirror.net/) and interaction design inspired by [Obsidian](https://obsidian.md/). Licensed under the [MIT License](LICENSE).
