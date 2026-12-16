/** Fixed-size path fingerprints only. Never persist heading text or document offsets. */
export const maxRememberedFolds = 4096;

export function isHeadingFoldSnapshot(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.length <= maxRememberedFolds
    && value.every(key => typeof key === 'string' && /^[0-9a-f]{16}$/.test(key))
    && new Set(value).size === value.length;
}
