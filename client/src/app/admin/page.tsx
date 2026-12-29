'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { NavShell } from '@/components/NavShell';
import { apiFetch, AuthUser, getStoredAuth } from '@/lib/api';

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorRole: string;
  metadata: unknown;
  createdAt: string;
  actor: { fullName: string; email: string; role: string };
}

interface DoctorRow {
  id: string;
  fullName: string;
  specialty: string;
  branchName: string;
  schedule: { dayOfWeek: number; startTime: string; endTime: string } | null;
}

export default function AdminPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState('');
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [doctors, setDoctors] = useState<DoctorRow[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('13:00');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadData = useCallback(async (authToken: string) => {
    const [auditRes, docRes] = await Promise.all([
      apiFetch<{ logs: AuditRow[] }>('/api/audit-logs?limit=40', {}, authToken),
      apiFetch<{ doctors: DoctorRow[] }>('/api/doctors', {}, authToken),
    ]);
    setLogs(auditRes.logs);
    setDoctors(docRes.doctors);
    setSelectedDoctorId((prev) => prev || docRes.doctors[0]?.id || '');
  }, []);

  useEffect(() => {
    const auth = getStoredAuth();
    if (!auth || auth.user.role !== 'ADMIN') {
      router.replace('/');
      return;
    }
    setUser(auth.user);
    setToken(auth.token);
    loadData(auth.token).catch((e) => setError(e.message));
  }, [router, loadData]);

  const handleScheduleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoctorId) return;
    setError('');
    setMessage('');
    try {
      const schedules = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
        dayOfWeek,
        startTime,
        endTime,
      }));
      await apiFetch(`/api/doctors/${selectedDoctorId}/schedule`, {
        method: 'PUT',
        body: JSON.stringify({ schedules }),
      });
      setMessage('Doctor weekly schedule updated');
      await loadData(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update schedule');
    }
  };

  if (!user) return null;

  return (
    <NavShell user={user}>
      {error && <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {message && (
        <div className="mb-4 rounded bg-emerald-50 p-3 text-sm text-emerald-700">{message}</div>
      )}

      <section className="mb-6 rounded-lg border bg-white p-4">
        <h2 className="text-base font-semibold">Active Doctors & Weekly Schedule</h2>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          {doctors.map((d) => (
            <div key={d.id} className="rounded border p-3 text-sm">
              <div className="font-medium">{d.fullName}</div>
              <div className="text-xs text-slate-600">
                {d.specialty} · {d.branchName}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Today: {d.schedule ? `${d.schedule.startTime}–${d.schedule.endTime}` : 'Off'}
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleScheduleSave} className="mt-4 flex flex-wrap items-end gap-2 border-t pt-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700">Doctor</label>
            <select
              value={selectedDoctorId}
              onChange={(e) => setSelectedDoctorId(e.target.value)}
              className="mt-1 rounded border px-2 py-1"
            >
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700">Start (Dhaka)</label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="mt-1 rounded border px-2 py-1"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">End (Dhaka)</label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="mt-1 rounded border px-2 py-1"
            />
          </div>
          <button
            type="submit"
            className="rounded bg-slate-900 px-3 py-1.5 font-medium text-white"
          >
            Update Weekly Hours
          </button>
        </form>
      </section>

      <section className="rounded-lg border bg-white p-4">
        <h2 className="text-base font-semibold">Recent Audit Logs</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2 pr-3">Time</th>
                <th className="py-2 pr-3">Actor</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Entity</th>
                <th className="py-2">Metadata</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id} className="border-b last:border-0">
                  <td className="py-2 pr-3 whitespace-nowrap text-slate-600">
                    {new Date(l.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2 pr-3">
                    {l.actor.fullName} ({l.actorRole})
                  </td>
                  <td className="py-2 pr-3 font-medium">{l.action}</td>
                  <td className="py-2 pr-3 text-slate-600">{l.entityType}</td>
                  <td className="py-2 font-mono text-slate-600">
                    {JSON.stringify(l.metadata)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </NavShell>
  );
}
