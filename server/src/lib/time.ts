const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

export interface DaySlot {
  serialNumber: number;
  slotStart: Date;
  slotEnd: Date;
  label: string;
}

export function getTodayDhakaDateString(now = new Date()): string {
  return toDhakaDateString(now);
}

export function toDhakaDateString(date: Date): string {
  const shifted = new Date(date.getTime() + DHAKA_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDhakaDateToDbDate(dateStr: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error('Invalid date format; expected YYYY-MM-DD');
  }
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) {
    throw new Error('Invalid calendar date');
  }
  return d;
}

export function getDhakaDayOfWeek(dateStr: string): number {
  return parseDhakaDateToDbDate(dateStr).getUTCDay();
}

export function dhakaDateTimeToUtc(dateStr: string, hhmm: string): Date {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) {
    throw new Error('Invalid time format; expected HH:mm');
  }
  const date = new Date(`${dateStr}T${hhmm}:00.000+06:00`);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid Dhaka date-time');
  }
  return date;
}

export function formatUtcToDhakaTime(date: Date): string {
  const shifted = new Date(date.getTime() + DHAKA_OFFSET_MS);
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function generateDaySlots(
  dateStr: string,
  schedule: { startTime: string; endTime: string },
  consultationMinutes: number
): DaySlot[] {
  const shiftStart = dhakaDateTimeToUtc(dateStr, schedule.startTime);
  const shiftEnd = dhakaDateTimeToUtc(dateStr, schedule.endTime);
  const stepMs = consultationMinutes * 60 * 1000;

  if (stepMs <= 0 || shiftEnd.getTime() <= shiftStart.getTime()) {
    return [];
  }

  const slots: DaySlot[] = [];
  let cursor = shiftStart.getTime();
  let serial = 1;

  while (cursor + stepMs <= shiftEnd.getTime()) {
    const slotStart = new Date(cursor);
    const slotEnd = new Date(cursor + stepMs);
    slots.push({
      serialNumber: serial,
      slotStart,
      slotEnd,
      label: formatUtcToDhakaTime(slotStart),
    });
    cursor += stepMs;
    serial += 1;
  }

  return slots;
}

export function resolveSlotInSchedule(
  slotStart: Date,
  schedule: { startTime: string; endTime: string },
  consultationMinutes: number
): { queueDateStr: string; queueDate: Date; serialNumber: number; slotStart: Date; slotEnd: Date } | null {
  const queueDateStr = toDhakaDateString(slotStart);
  const slots = generateDaySlots(queueDateStr, schedule, consultationMinutes);
  const match = slots.find((s) => s.slotStart.getTime() === slotStart.getTime());
  if (!match) {
    return null;
  }
  return {
    queueDateStr,
    queueDate: parseDhakaDateToDbDate(queueDateStr),
    serialNumber: match.serialNumber,
    slotStart: match.slotStart,
    slotEnd: match.slotEnd,
  };
}
