const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

export function getTodayDhakaDate(): string {
  const shifted = new Date(Date.now() + DHAKA_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatUtcToDhakaTime(iso: string): string {
  const shifted = new Date(new Date(iso).getTime() + DHAKA_OFFSET_MS);
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}
