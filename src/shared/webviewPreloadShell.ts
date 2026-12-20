import { loadingPresentationStyles } from '../../webview/src/adapters/loadingPresentationStyles';
import { defaultUiColors } from '../../webview/src/themes/defaultUiColors';
import { contrast, type Rgb } from '../../webview/src/themes/colorContrast';
import { normalizeUiColor, type UiColors } from '../foundation/uiColors';
import type { EditorAppearance, ResolvedEditorAppearance } from './editorAppearance';

function hexRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

/** Resolve native colors in CSS, where VS Code supplies the actual theme and high-contrast class. */
function startupColors(host: ResolvedEditorAppearance, preference: EditorAppearance, colors: UiColors): string {
  const appearance = preference === 'auto' ? host : preference;
  const matchesHost = appearance === host;
  const defaults = defaultUiColors[appearance];
  const custom = colors[appearance];
  const background = normalizeUiColor(custom.documentBackground ?? '') ?? (matchesHost ? null : defaults.documentBackground);
  const highContrast = host === 'light' ? '.vscode-high-contrast-light' : '.vscode-high-contrast';
  const nativeToolbar = `var(--vscode-editorWidget-background,${defaults.surface})`;
  const toolbar = normalizeUiColor(custom.surface ?? '') ?? (matchesHost ? nativeToolbar : defaults.surface);
  const rule = (selector: string, toolbarColor: string, palette: string) => `
    ${selector} #app {
      --meo-startup-base:${appearance === 'light' ? 'white' : 'black'};
      --meo-startup-toolbar:${toolbarColor};
      ${palette}
    }`;
  const native = `
    --meo-startup-background:var(--vscode-editor-background,${defaults.documentBackground});
    --meo-startup-text:var(--vscode-editor-foreground,${defaults.text});
    --meo-startup-focus:var(--vscode-focusBorder,${defaults.accent});`;
  // Matching high-contrast themes ignore user overrides, just like the document.
  const nativeRule = matchesHost ? rule(highContrast, nativeToolbar, native) : '';
  const selector = matchesHost ? `.vscode-${host}` : `:is(.vscode-${host},${highContrast})`;
  if (!background) return nativeRule + rule(selector, toolbar, native);

  const surface = hexRgb(background);
  const text = normalizeUiColor(custom.text ?? '') ?? defaults.text;
  const accent = normalizeUiColor(custom.accent ?? '') ?? defaults.accent;
  const readable = contrast(surface, hexRgb(text)) >= 4.5 ? text
    : contrast(surface, [0, 0, 0]) >= 4.5 ? 'black' : 'white';
  return nativeRule + rule(selector, toolbar, `
    --meo-startup-background:${background};
    --meo-startup-text:${readable};
    --meo-startup-focus:${contrast(surface, hexRgb(accent)) >= 3 ? accent : 'currentColor'};`);
}

/** Keep viewport and feedback stable before external styles and modules load. */
export function getWebviewPreloadShellCss(appearance: EditorAppearance = 'auto', colors: UiColors = { light: {}, dark: {} }): string {
  return `
      html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; }
      body { background: var(--meo-background, var(--vscode-editor-background)); }
      #app {
        position: fixed; inset: 0; height: 100%; min-height: 0; min-width: 0;
        display: flex; flex-direction: column; overflow: clip;
      }
      #app > .mode-toolbar.meo-preload-toolbar {
        position: absolute; inset: 0 0 auto; height: 40px; min-height: 40px;
        box-sizing: border-box; background: var(--meo-startup-toolbar, var(--vscode-sideBar-background));
      }
      #app > .editor-wrapper.meo-preload-editor-shell {
        position: absolute; inset: 40px 0 0; min-height: 0; display: flex;
      }
      #app > .editor-wrapper.meo-preload-editor-shell > .editor-host {
        flex: 1; min-width: 0; min-height: 0;
        background: var(--meo-background, var(--vscode-editor-background));
      }
      ${loadingPresentationStyles}
      ${startupColors('light', appearance, colors)}
      ${startupColors('dark', appearance, colors)}
      .meo-startup-loading {
        inset: 40px 0 0; font-family: var(--vscode-font-family, system-ui);
      }
    `;
}

export function getWebviewPreloadShellMarkup(language: 'en' | 'zh-CN' = 'en'): string {
  return `
          <div class="mode-toolbar meo-preload-toolbar" role="presentation" aria-hidden="true"></div>
          <div class="editor-wrapper meo-preload-editor-shell" role="presentation" aria-hidden="true">
            <div class="editor-host"></div>
          </div>
          <div class="surface-loading meo-startup-loading" role="status" aria-live="polite">
            <span class="surface-loading-spinner" aria-hidden="true"></span>
            <span class="surface-loading-label">${language === 'zh-CN' ? '正在加载…' : 'Loading…'}</span>
          </div>
        `;
}
