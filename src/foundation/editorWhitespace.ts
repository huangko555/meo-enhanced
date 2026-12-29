export const whitespaceModes = ['none', 'selection', 'trailing', 'boundary', 'all'] as const;
export type WhitespaceMode = typeof whitespaceModes[number];
export type WhitespacePreference = 'follow' | WhitespaceMode;
export type EditorWhitespace = {
  readonly preference: WhitespacePreference;
  readonly vscode: WhitespaceMode;
  readonly live: boolean;
};

export const defaultEditorWhitespace: EditorWhitespace = { preference: 'follow', vscode: 'selection', live: false };

export function isWhitespaceMode(value: unknown): value is WhitespaceMode {
  return whitespaceModes.some(mode => mode === value);
}

export function isWhitespacePreference(value: unknown): value is WhitespacePreference {
  return value === 'follow' || isWhitespaceMode(value);
}

export function isEditorWhitespace(value: unknown): value is EditorWhitespace {
  return typeof value === 'object' && value !== null
    && 'preference' in value && isWhitespacePreference(value.preference)
    && 'vscode' in value && isWhitespaceMode(value.vscode)
    && 'live' in value && typeof value.live === 'boolean';
}
