/** A compact list label and an unambiguous local timestamp for details. Date-only records have no time zone. */
export function versionTime(value: number | string | undefined, yesterday: string, now = new Date()) {
  const empty = { short: '', full: '' };
  if (value === undefined) return empty;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { short: value.startsWith(now.getFullYear() + '-') ? value.slice(5) : value, full: value };
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return empty;
  const two = (n: number) => String(n).padStart(2, '0');
  const day = (d: Date) => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  const time = two(date.getHours()) + ':' + two(date.getMinutes());
  const previous = new Date(now);
  previous.setDate(now.getDate() - 1);
  const stamp = day(date);
  const short = stamp === day(now) ? time : stamp === day(previous) ? yesterday
    : date.getFullYear() === now.getFullYear() ? stamp.slice(5) : stamp;
  return { short, full: stamp + ' ' + time };
}
