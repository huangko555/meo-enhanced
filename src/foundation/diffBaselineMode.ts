export type DiffBaselineMode = 'current-edit' | 'recent-save' | 'git-head';
export type DefaultComparison = DiffBaselineMode | 'none';

export function isDiffBaselineMode(value: unknown): value is DiffBaselineMode {
  return value === 'current-edit' || value === 'recent-save' || value === 'git-head';
}

export function isDefaultComparison(value: unknown): value is DefaultComparison {
  return value === 'none' || isDiffBaselineMode(value);
}
