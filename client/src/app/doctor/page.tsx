'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DhakaCalendar } from '@/components/DhakaCalendar';
import {
  CalendarIcon,
  ClockIcon,
  PulseLogoIcon,
  StethoscopeIcon,
  UsersIcon,
} from '@/components/Icons';
import { NavShell } from '@/components/NavShell';
import { apiFetch, AuthUser, getStoredAuth } from '@/lib/api';
import { getTodayDhakaDate } from '@/lib/dhaka';
import { createClinicSocket } from '@/lib/socket';

interface QueueRow {
  id: string;
  serialNumber: number;
  dhakaTime: string;
  status: string;
  needsReschedule: boolean;
  patientName: string | null;
}

const STATUS_STYLE: Record<string, string> = {
  BOOKED: 'bg-[#E5F4EF] text-[#116049]',
  CHECKED_IN: 'bg-sky-50 text-sky-700',
  IN_CONSULTATION: 'bg-[#0E4A3A] text-white',
  COMPLETED: 'bg-emerald-50 text-emerald-700',
  CANCELLED: 'bg-slate-100 text-slate-500',
  NO_SHOW: 'bg-amber-50 text-amber-700',
};

export default function DoctorPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState('');
  const [date, setDate] = useState(getTodayDhakaDate);
  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [currentlyServing, setCurrentlyServing] = useState<number | null>(null);
  const [unavailDate, setUnavailDate] = useState(getTodayDhakaDate);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [socketConnected, setSocketConnected] = useState(false);

  const loadQueue = useCallback(async (authToken: string, doctorId: string, targetDate: string) => {
    const res = await apiFetch<{
      currentlyServingSerial: number | null;
      queue: QueueRow[];
    }>(`/api/appointments/queue?doctorId=${doctorId}&date=${targetDate}`, {}, authToken);
    setQueue(res.queue);
    setCurrentlyServing(res.currentlyServingSerial);
  }, []);

  useEffect(() => {
    const auth = getStoredAuth();
    if (!auth || auth.user.role !== 'DOCTOR' || !auth.user.doctorId) {
      router.replace('/');
      return;
    }
    setUser(auth.user);
    setToken(auth.token);
    loadQueue(auth.token, auth.user.doctorId, date).catch((e) => setError(e.message));
  }, [router, date, loadQueue]);

  useEffect(() => {
    if (!token || !user?.doctorId) return;
    const doctorId = user.doctorId;
    const socket = createClinicSocket(token);
    socket.on('connect', () => {
      setSocketConnected(true);
      socket.emit('joinQueue', { doctorId, date });
      loadQueue(token, doctorId, date).catch(() => {});
    });
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('queue:updated', () => {
      loadQueue(token, doctorId, date).catch(() => {});
    });
    return () => {
      socket.disconnect();
    };
  }, [token, user, date, loadQueue]);

  const handleStatus = async (id: string, currentStatus: string, status: string) => {
    if (!user?.doctorId) return;
    setError('');
    try {
      await apiFetch(`/api/appointments/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ currentStatus, status }),
      });
      await loadQueue(token, user.doctorId, date);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed');
      await loadQueue(token, user.doctorId, date);
    }
  };

  const handleUnavailability = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.doctorId) return;
    setError('');
    setMessage('');
    try {
      const startAt = new Date(`${unavailDate}T${startTime}:00.000+06:00`).toISOString();
      const endAt = new Date(`${unavailDate}T${endTime}:00.000+06:00`).toISOString();
      const res = await apiFetch<{ flaggedCount: number }>(
        `/api/doctors/${user.doctorId}/unavailability`,
        {
          method: 'POST',
          body: JSON.stringify({ startAt, endAt, reason }),
        }
      );
      setMessage(
        `Marked unavailable. ${res.flaggedCount} active appointment(s) flagged & notified.`
      );
      setReason('');
      await loadQueue(token, user.doctorId, date);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save unavailability');
    }
  };

  if (!user) return null;

  const waitingCount = queue.filter(
    (q) => q.status === 'BOOKED' || q.status === 'CHECKED_IN'
  ).length;
  const completedCount = queue.filter((q) => q.status === 'COMPLETED').length;

  return (
    <NavShell
      user={user}
      title="Doctor Consultation Console"
      subtitle={`Welcome, ${user.fullName} · Own queue & schedule unavailability`}
      socketConnected={socketConnected}
    >
      {error && (
        <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      )}
      {message && (
        <div className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {message}
        </div>
      )}

      {/* KPI Row */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="luxury-card rounded-3xl border-t-2 border-t-[#1B7A5E]/40 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <span className="text-xs font-medium text-[#64857B]">Serving Now</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0E4A3A] text-white">
              <PulseLogoIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#10382C] sm:text-3xl">
            {currentlyServing ? `#${currentlyServing}` : '—'}
          </div>
          <div className="mt-1 text-[11px] font-medium text-[#1A8A68]">
            Max 1 active consultation
          </div>
        </div>

        <div className="luxury-card rounded-3xl border-t-2 border-t-[#1B7A5E]/40 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <span className="text-xs font-medium text-[#64857B]">Waiting</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0E4A3A] text-white">
              <ClockIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#10382C] sm:text-3xl">
            {waitingCount}
          </div>
          <div className="mt-1 text-[11px] font-medium text-[#64857B]">Ready for call-in</div>
        </div>

        <div className="luxury-card rounded-3xl border-t-2 border-t-[#1B7A5E]/40 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <span className="text-xs font-medium text-[#64857B]">Completed</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0E4A3A] text-white">
              <StethoscopeIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#10382C] sm:text-3xl">
            {completedCount}
          </div>
          <div className="mt-1 text-[11px] font-medium text-[#1A8A68]">Consultations done</div>
        </div>

        <div className="luxury-card rounded-3xl border-t-2 border-t-[#1B7A5E]/40 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <span className="text-xs font-medium text-[#64857B]">Total Booked</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0E4A3A] text-white">
              <UsersIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#10382C] sm:text-3xl">
            {queue.length}
          </div>
          <div className="mt-1 text-[11px] font-medium text-[#64857B]">{date}</div>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        <section
          id="doctor-queue"
          className="luxury-card rounded-3xl p-5 sm:p-6 xl:col-span-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#124133]">
                My Daily Queue ({date})
              </h2>
              <p className="text-xs text-[#64857B]">
                Currently Serving: {currentlyServing ? `#${currentlyServing}` : 'None'}
              </p>
            </div>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-xl border border-[#CEE5DD] bg-[#F8FCFA] px-3 py-1.5 text-sm text-[#10382C] outline-none focus:border-[#176550]"
            />
          </div>

          <div className="mt-4 space-y-2.5">
            {queue.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#CBE5DC] bg-[#F8FCFA] p-6 text-center text-sm text-[#64857B]">
                No patients booked for this date.
              </div>
            ) : (
              queue.map((row) => (
                <div
                  key={row.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E2F1EC] bg-[#FAFDFC] p-4 text-sm sm:flex-row sm:items-center"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-7 items-center rounded-xl bg-[#0E4A3A] px-2.5 text-xs font-bold text-white">
                      #{row.serialNumber}
                    </span>
                    <span className="text-xs font-semibold text-[#4E7469]">{row.dhakaTime}</span>
                    <span className="font-semibold text-[#10382C]">{row.patientName}</span>
                    {row.needsReschedule && (
                      <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                        Flagged Unavailable
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        STATUS_STYLE[row.status] || 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {row.status}
                    </span>
                    {(row.status === 'BOOKED' || row.status === 'CHECKED_IN') && (
                      <>
                        <button
                          onClick={() => handleStatus(row.id, row.status, 'IN_CONSULTATION')}
                          className="rounded-xl bg-[#0E4A3A] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#176550]"
                        >
                          Call In
                        </button>
                        <button
                          onClick={() => handleStatus(row.id, row.status, 'NO_SHOW')}
                          className="rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50"
                        >
                          No Show
                        </button>
                      </>
                    )}
                    {row.status === 'IN_CONSULTATION' && (
                      <button
                        onClick={() => handleStatus(row.id, row.status, 'COMPLETED')}
                        className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                      >
                        Complete
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <aside className="space-y-6 xl:col-span-4">
          <DhakaCalendar selectedDate={date} onSelectDate={setDate} />

          <section id="unavailability" className="luxury-card rounded-3xl p-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500 text-white">
                <CalendarIcon className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-bold text-[#124133]">Mark Unavailability</h2>
                <p className="text-[11px] text-[#64857B]">
                  Flags affected bookings &amp; notifies patients
                </p>
              </div>
            </div>

            <form onSubmit={handleUnavailability} className="mt-4 space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-[#2B574A]">
                  Date (Asia/Dhaka)
                </label>
                <input
                  type="date"
                  required
                  value={unavailDate}
                  onChange={(e) => setUnavailDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#CEE5DD] bg-[#F8FCFA] px-3 py-2 text-sm text-[#10382C] outline-none focus:border-[#176550]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-[#2B574A]">From</label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#CEE5DD] bg-[#F8FCFA] px-2.5 py-2 text-sm text-[#10382C] outline-none focus:border-[#176550]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2B574A]">To</label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#CEE5DD] bg-[#F8FCFA] px-2.5 py-2 text-sm text-[#10382C] outline-none focus:border-[#176550]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2B574A]">Reason</label>
                <input
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Emergency surgery / leave"
                  className="mt-1 w-full rounded-xl border border-[#CEE5DD] bg-[#F8FCFA] px-3 py-2 text-sm text-[#10382C] outline-none focus:border-[#176550]"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-2xl bg-amber-600 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-amber-700"
              >
                Mark Unavailable &amp; Flag Bookings
              </button>
            </form>
          </section>
        </aside>
      </div>
    </NavShell>
  );
}
