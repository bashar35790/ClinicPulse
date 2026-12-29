'use client';

import { useMemo, useState } from 'react';

interface DhakaCalendarProps {
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
}

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function DhakaCalendar({ selectedDate, onSelectDate }: DhakaCalendarProps) {
  const initial = useMemo(() => {
    const parts = selectedDate.split('-').map(Number);
    return {
      year: parts[0] || 2026,
      month: (parts[1] || 12) - 1,
    };
  }, [selectedDate]);

  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);

  const cells = useMemo(() => {
    const firstDay = new Date(Date.UTC(viewYear, viewMonth, 1));
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const mondayFirstOffset = (firstDay.getUTCDay() + 6) % 7;

    const list: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < mondayFirstOffset; i += 1) {
      list.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      list.push({ day: d, iso });
    }
    return list;
  }, [viewYear, viewMonth]);

  const goPrev = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNext = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div className="luxury-card rounded-3xl p-5">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-[#10382C]">
          {MONTHS[viewMonth]} {viewYear}
        </h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous month"
            className="flex h-7 w-7 items-center justify-center rounded-full text-xs text-[#4C7267] transition hover:bg-[#EAF5F1]"
          >
            &lt;
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next month"
            className="flex h-7 w-7 items-center justify-center rounded-full text-xs text-[#4C7267] transition hover:bg-[#EAF5F1]"
          >
            &gt;
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#7B9A90]">
        {WEEKDAYS.map((w) => (
          <div key={w} className="py-1">
            {w}
          </div>
        ))}
      </div>

      <div className="mt-1 grid grid-cols-7 gap-1 text-center text-xs">
        {cells.map((cell, idx) =>
          cell.day === null ? (
            <div key={`empty-${idx}`} className="h-8" />
          ) : (
            <button
              key={cell.iso}
              type="button"
              onClick={() => cell.iso && onSelectDate(cell.iso)}
              className={`mx-auto flex h-8 w-8 items-center justify-center rounded-xl text-xs font-medium transition ${
                cell.iso === selectedDate
                  ? 'bg-[#0E4A3A] font-semibold text-white shadow-sm'
                  : 'text-[#244E41] hover:bg-[#E7F4EF]'
              }`}
            >
              {cell.day}
            </button>
          )
        )}
      </div>
    </div>
  );
}
