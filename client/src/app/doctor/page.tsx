'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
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
      setMessage(`Marked unavailable. ${res.flaggedCount} active appointment(s) flagged & notified.`);
      setReason('');
      await loadQueue(token, user.doctorId, date);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save unavailability');
    }
  };

  if (!user) return null;

  return (
    <NavShell user={user} socketConnected={socketConnected}>
      {error && <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {message && (
        <div className="mb-4 rounded bg-emerald-50 p-3 text-sm text-emerald-700">{message}</div>
      )}

      <div className="grid gap-6 md:grid-cols-3">
        <section className="rounded-lg border bg-white p-4 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">My Daily Queue ({date})</h2>
              <p className="text-xs text-slate-600">
                Currently Serving: {currentlyServing ? `#${currentlyServing}` : 'None'}
              </p>
            </div>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded border px-2 py-1 text-sm"
            />
          </div>

          <div className="mt-4 space-y-2">
            {queue.length === 0 ? (
              <p className="text-sm text-slate-500">No patients booked for this date.</p>
            ) : (
              queue.map((row) => (
                <div
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm"
                >
                  <div>
                    <span className="font-semibold">#{row.serialNumber}</span> ({row.dhakaTime}) ·{' '}
                    {row.patientName}
                    {row.needsReschedule && (
                      <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-700">
                        Flagged Unavailable
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium">
                      {row.status}
                    </span>
                    {(row.status === 'BOOKED' || row.status === 'CHECKED_IN') && (
                      <>
                        <button
                          onClick={() => handleStatus(row.id, row.status, 'IN_CONSULTATION')}
                          className="rounded bg-slate-900 px-2.5 py-1 text-xs text-white"
                        >
                          Call In
                        </button>
                        <button
                          onClick={() => handleStatus(row.id, row.status, 'NO_SHOW')}
                          className="rounded border px-2 py-1 text-xs"
                        >
                          No Show
                        </button>
                      </>
                    )}
                    {row.status === 'IN_CONSULTATION' && (
                      <button
                        onClick={() => handleStatus(row.id, row.status, 'COMPLETED')}
                        className="rounded bg-emerald-700 px-2.5 py-1 text-xs text-white"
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

        <section className="rounded-lg border bg-white p-4">
          <h2 className="text-base font-semibold">Mark Unavailability</h2>
          <p className="mt-1 text-xs text-slate-500">
            Flags affected bookings and notifies patients immediately (Asia/Dhaka).
          </p>
          <form onSubmit={handleUnavailability} className="mt-3 space-y-3 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-700">Date</label>
              <input
                type="date"
                required
                value={unavailDate}
                onChange={(e) => setUnavailDate(e.target.value)}
                className="mt-1 w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">From</label>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1 w-full rounded border px-2 py-1.5"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">To</label>
                <input
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1 w-full rounded border px-2 py-1.5"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Reason</label>
              <input
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Emergency surgery / leave"
                className="mt-1 w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded bg-amber-600 py-2 text-xs font-semibold text-white hover:bg-amber-700"
            >
              Mark Unavailable & Flag Bookings
            </button>
          </form>
        </section>
      </div>
    </NavShell>
  );
}
