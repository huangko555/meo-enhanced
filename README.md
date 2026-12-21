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

## One document, three ways to work

| Mode | What you can do |
| --- | --- |
| **Live** | Write directly in the rendered document and edit tables, images, diagrams, and formulas in place. |
| **Source** | Inspect the complete Markdown, adjust markup precisely, or work alongside a split preview. |
| **Preview** | Focus on reading, choose a preview style, and export your document. |

All three modes use the same content and preserve your reading position when switching. The Explorer's **MEO Outline** navigates headings in every mode. The status bar shows line and word counts, including selected words in Live and Source.

Hover over a heading and click the arrow on its left to fold the section. Click the arrow or the ellipsis to expand it. **Quick Actions** lets you toggle the current section, fold or expand all sections, or fold to a heading level. All modes and the split preview share folds. The built-in outline follows section folds, and you can expand or collapse its branches independently.

When you reopen a local file in the same workspace or restart VS Code, MEO restores folds where the heading and its ancestors uniquely identify the section. Uncertain matches stay expanded. Choose **Expand all sections** to clear the saved folds for this file. MEO stores this information in the workspace and leaves the Markdown file unchanged.

![A vertical comparison of Live table editing, raw Markdown in Source, and the fully rendered Preview](docs/readme/en/display-modes.png)

Press **Alt+/** to search for commands and custom actions. The compact toolbar is the default. Open **Insert** for formatting commands or choose **Use full toolbar** at the bottom of the menu. Your explicit layout choice is preserved. Click **# Line**, enter a line number, and press Enter to jump. Choose **Check document** in Quick actions. The right sidebar groups document issues, markdownlint results and writing suggestions. Select a finding to edit the corresponding text. Live and Source also support regular expressions and replacement review in Find.

Select **Enable** next to **markdownlint** or **Writing suggestions** to check the current draft and add **Document check** to the toolbar. Use **⋯** in the same row to turn that check off. The **markdownlint** menu also lets you set when to check and whether to fix on save. No other extension is required. In **Configure rules…**, choose **Recommended (default)** for everyday writing, **Official defaults** for standard markdownlint checks, or **Custom**. Changes save automatically. Project configuration takes precedence. The toolbar icon changes when markdownlint finds issues. Select **Fix** beside a finding for a single fix. **Bulk fix…** lets you choose rules individually or use **Select all** on the current page. In a narrow sidebar, look for **Bulk fix…** under **⋯**. Review the count and click **Fix selected** to update the draft. **Fix on save** is off by default and only fixes repeated blank lines, extra spaces after heading markers and the final newline.

To keep images, media, PDFs and other files alongside your document, press **Alt+/** and choose [Organize attachments](docs/image-storage.md#english). Review the destination and confirm to copy the files and switch to relative links. Originals stay in place.

## Export to HTML, PDF, Word, and ZIP

Open Preview and choose **Export as…**. HTML, PDF and Word are available with or without a table of contents. Choose **Export as ZIP with attachments** to share the Markdown with its local files.

Drag a table divider in Live or Preview. Hover over the three dots at the bottom right of a header to prioritize that column or all matching columns. You can also choose **Adjust table column widths** in the export menu. **Width settings leave your Markdown unchanged.** HTML, PDF, and Word use these settings. The built-in GitHub README preset keeps native table widths in Preview, HTML, and PDF.

Each export checks the current draft before asking where to save it. If there are findings, select **Export anyway** to use the checked text or **Review issues** to open Live mode at the first finding. Esc cancels the export. Writing suggestions are included only when enabled in Document check.

| Menu option | When to use it | Export result |
| --- | --- | --- |
| **Export as ZIP with attachments** | Sharing editable Markdown and its attachments | Keeps the current text and rewrites attachment paths inside the archive |
| **Export as HTML** | Reading and sharing in a browser | Preserves the preview style and table widths |
| **Export as HTML with Contents** | Reading long documents and inspecting images | Adds a contents sidebar from headings, Back to top, a full-screen image viewer with zoom and navigation, and temporary column resizing |
| **Export as PDF** | Sharing and printing with a fixed layout | Uses the preset with a paginated layout |
| **Export as PDF with Contents** | Navigating a PDF by section | Creates a contents page and bookmarks from headings |
| **Export as Word** | Sharing a document for further editing | Creates an editable .docx file using a fixed style |
| **Export as Word with Contents** | Editing a long document | Creates a table of contents from headings that you can update in Word |

ZIP places supported local attachments in `assets/`, deduplicates files and resolves name collisions. Remote URLs stay unchanged. A warning reports any skipped local references. See [attachment limits](docs/image-storage.md#english).

Exported HTML includes the Mermaid runtime when it contains a diagram. Share the HTML file by itself to view those diagrams offline in a modern browser with JavaScript enabled; external links and media still depend on their original resources.
HTML also embeds the styles and fonts used by LaTeX formulas. PDF export keeps the file and warns when images fail to load; Word preserves formulas and SVG graphics as images.

![The export menu showing ZIP with attachments and HTML, PDF and Word with or without a table of contents](docs/readme/en/export-formats.png)

## Choose a style, or make your own preset

Five built-in preview styles are available: **Default, GitHub README, Newsprint, Whitey, and Minimal**. Give the same content the feel of a project README, a printed article, or a clean set of notes.

![The same Markdown in GitHub README, Newsprint, Minimal, and Whitey, with Whitey at the right of the overlapping stack](docs/readme/en/preview-styles.png)

To customize fonts, colors, and layout, start with one of the examples in this repository:

1. Choose a style from the [preset guide and examples](preview-presets/README.md), then edit its configuration and CSS.
2. Select **Custom presets…** at the bottom of the preset menu and import your preset folder.
3. Choose the new preset in Preview, then export to HTML or PDF. You can also export preset files to share with others.

Presets apply to standalone Preview, Source split preview, and HTML/PDF exports. Live and Source retain the editor's appearance.

## Edit complex content in place

![Two-column examples of table controls, Mermaid source and diagrams, LaTeX, highlighted code, interactive HTML, and an image with its original Markdown link](docs/readme/en/complex-content.png)

- **Tables**: Edit cells directly, add or remove rows and columns, adjust alignment and widths, and select or copy across cells. Long tables include a sticky header and toolbar.
- **Mermaid**: Open source and a live preview in the document, choose a stacked or side-by-side layout, and resize the split. Zoom, fullscreen viewing, and image/source copying are available.
- **LaTeX**: Click a block formula to edit its source and see the result immediately, with completion previews and formatting. You can also enable `\(...\)` and `\[...\]` math delimiters.
- **Code blocks and HTML**: Code blocks offer syntax highlighting, copying, and folding for long code. Supported safe HTML can be edited, previewed, and formatted in place.
- **Images**: Use local or remote images, or paste from the clipboard to save and insert a file automatically. Image folders and naming rules are configurable. In Live or Preview, [view images fullscreen](docs/image-storage.md#english), scroll to zoom, and use the arrow keys to browse. **Show in document** jumps to the current image.

Also supports Frontmatter Properties, GitHub Alerts, footnotes, task lists, Wiki links, `==highlights==`, and merge conflict actions.

See the [settings and clipboard guide](docs/editing-preferences.md), [image folder and naming settings](docs/image-storage.md), and [custom preset guide](preview-presets/README.md) for more. The interface supports English and Simplified Chinese, light/dark appearances or the current VS Code theme, and adjustable font size and line spacing.

## Combine steps with custom actions

In **All settings → Shortcuts**, choose **New action** to run multiple steps with one shortcut.

For example, select an agenda item in Source. A custom action fills in a meeting notes template and switches to Live.

![Custom action settings on the left and the generated meeting notes in Live on the right](docs/readme/en/custom-actions.png)

The built-in **Insert current time** example defaults to `Ctrl+Alt+T`. [Custom actions guide](docs/editing-preferences.md#自定义动作)

## Review changes in the editor

See additions, modifications, and deletions beside the document, with change counts in the toolbar and an overview ruler showing their distribution throughout the file. Source mode can also show the previous content so you can review each change in context.

![Source change review with added and deleted content, change counts, and the comparison baseline menu](docs/readme/en/change-review.png)

| Comparison baseline | When to use it |
| --- | --- |
| **Last Saved Version** | Checking unsaved changes while editing manually |
| **Before Latest Edits** | Reviewing a manual save or a series of writes by an agent or another tool |
| **Manual Snapshot** | **New snapshot** captures the current document, including unsaved changes, without saving the original file. Select any snapshot as the comparison baseline. |
| **Git commits** | Choose **Latest commit** to follow new commits or select a specific commit by title. Reopening the document resets the selection to **Latest commit**. |

Open the change counts menu to view version history, choose a saved version, snapshot, or Git commit, or turn off comparison. In Quick settings, use **Show original in Source** to see the text before each change. Snapshots and Git commits each show the latest three entries. Choose **Show more** in either group for older versions. You can also create or delete snapshots in the snapshot group.

Press **Alt+/** to open Quick actions and search for **View Version History…**. In Live and Source, you can also open it from the change counts menu. Versions are grouped by document, snapshots, and Git commits. In this view, **Latest commit** selects the most recent commit for this file when you opened history. Reopen history to see newer commits. **Current document** includes unsaved edits as they were when you opened history. You can search and copy text in this read-only view.

Source and split Source open history in Source. Live and full Preview open it in Preview. Switch modes while browsing and your choice stays with you as you select other versions. **Add comparison version** shows both versions in Source. Choose **Exit comparison** to keep the active pane, or close either pane to keep the other one. The remaining version opens in the previous reading mode. **Back to editor** returns to your draft with its original display mode and comparison settings.

Use **Save this version as…** or **Restore to current document** in either pane or when reading a single version. **Restore directly** replaces the current contents without creating a snapshot. **Save copy & restore…** first saves your current document, including unsaved edits, to a new file. If you cancel or the save fails, nothing is replaced. You can undo the restore in one step. Your usual save settings still apply.

Snapshots stay in local extension storage after you close the document. Each document path retains the latest 10 manual snapshots. Existing pre-restore backups remain available.

**Before Latest Edits** uses the disk contents before a manual save. External writes up to 10 seconds apart form one group, with the version before the first write as the baseline. If that version is unavailable, the editor compares against the last saved version and omits the missing entry from history.

Times are local. Saved versions show the file modification time, snapshots show when they were pinned, and Git entries show the commit time. Unknown times are left blank.

## Install and get started

Install **MEO Enhanced - Markdown Editor** from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=huangko555.meo-enhanced), or run:

```shell
code --install-extension huangko555.meo-enhanced
```

Open a Markdown file to start, or right-click it and choose **Open With MEO Enhanced**. Switch to Preview, choose a style, and use **Export as…** to share your document.

If VS Code reopens a Markdown file in the text editor, right-click the file and choose **Open With MEO Enhanced** to continue editing it in MEO.

- Requires **VS Code 1.94.0 or newer**.
- Supports `.md`, `.markdown`, `.mdx`, and `.mdc` files.
- Can be installed alongside the original MEO, with independent editors, commands, and settings.
- For offline installation, download a VSIX from [GitHub Releases](https://github.com/huangko555/meo-enhanced/releases), then run **Extensions: Install from VSIX...** in VS Code.

<details>
<summary>How do I choose a default editor when other Markdown editors are installed?</summary>

Use VS Code's **Open With… → Configure Default Editor** command to choose your preferred editor. An extension that rewrites editor associations on startup may still override that choice until it is disabled or fixed.

</details>

## Sponsor

MEO Enhanced is free and open source. If it helps you, you can support its ongoing development and maintenance with a voluntary tip.

- **[Ko-fi — international supporters](https://ko-fi.com/meoenhanced)**: One-time tips with an amount you choose.
- **[Afdian — Alipay / WeChat Pay](https://afdian.com/a/meoenhanced)**: Choose your amount. Support is displayed in months; choose one month for a single payment. Check the amount and renewal settings at checkout.

Tips do not include membership benefits or service commitments.

## Project origin and license

Based on [Markdown Editor Optimized (MEO)](https://github.com/vadimmelnicuk/meo), with editing powered by [CodeMirror](https://codemirror.net/) and interaction design inspired by [Obsidian](https://obsidian.md/). Licensed under the [MIT License](LICENSE).
