'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CalendarIcon,
  PulseLogoIcon,
  ShieldCheckIcon,
  StethoscopeIcon,
} from '@/components/Icons';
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

  const branchCount = new Set(doctors.map((d) => d.branchName)).size;

  return (
    <NavShell
      user={user}
      title="Clinic Governance & Audit"
      subtitle={`Welcome, ${user.fullName} · Doctor schedules & immutable activity trail`}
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
            <span className="text-xs font-medium text-[#64857B]">Active Doctors</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0E4A3A] text-white">
              <StethoscopeIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#10382C] sm:text-3xl">
            {doctors.length}
          </div>
          <div className="mt-1 text-[11px] font-medium text-[#1A8A68]">
            Scheduled specialists
          </div>
        </div>

        <div className="luxury-card rounded-3xl border-t-2 border-t-[#1B7A5E]/40 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <span className="text-xs font-medium text-[#64857B]">Branches</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0E4A3A] text-white">
              <CalendarIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#10382C] sm:text-3xl">
            {branchCount}
          </div>
          <div className="mt-1 text-[11px] font-medium text-[#64857B]">Dhaka locations</div>
        </div>

        <div className="luxury-card rounded-3xl border-t-2 border-t-[#1B7A5E]/40 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <span className="text-xs font-medium text-[#64857B]">Audit Events</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0E4A3A] text-white">
              <ShieldCheckIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#10382C] sm:text-3xl">
            {logs.length}
          </div>
          <div className="mt-1 text-[11px] font-medium text-[#1A8A68]">Append-only trail</div>
        </div>

        <div className="luxury-card rounded-3xl border-t-2 border-t-[#1B7A5E]/40 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <span className="text-xs font-medium text-[#64857B]">System Health</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0E4A3A] text-white">
              <PulseLogoIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#10382C] sm:text-3xl">100%</div>
          <div className="mt-1 text-[11px] font-medium text-[#1A8A68]">Optimal · DB Locked</div>
        </div>
      </div>

      <section id="doctors" className="luxury-card mb-6 rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#124133]">
              Active Doctors &amp; Weekly Schedule
            </h2>
            <p className="text-xs text-[#64857B]">
              Configure clinic consultation hours in Asia/Dhaka time
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {doctors.map((d) => (
            <div
              key={d.id}
              className="rounded-2xl border border-[#E2F1EC] bg-[#FAFDFC] p-4 transition hover:border-[#BFE2D6]"
            >
              <div className="font-semibold text-[#10382C]">{d.fullName}</div>
              <div className="mt-0.5 text-xs text-[#5E8075]">
                {d.specialty} · {d.branchName}
              </div>
              <div className="mt-3 inline-flex rounded-xl bg-[#E5F4EF] px-2.5 py-1 text-[11px] font-semibold text-[#116049]">
                Today: {d.schedule ? `${d.schedule.startTime}–${d.schedule.endTime}` : 'Off'}
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={handleScheduleSave}
          className="mt-5 flex flex-wrap items-end gap-3 border-t border-[#E6F3EE] pt-4 text-xs"
        >
          <div className="min-w-[180px] flex-1 sm:flex-none">
            <label className="block font-semibold text-[#2B574A]">Doctor</label>
            <select
              value={selectedDoctorId}
              onChange={(e) => setSelectedDoctorId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#CEE5DD] bg-[#F8FCFA] px-3 py-2 text-xs font-medium text-[#10382C] outline-none focus:border-[#176550]"
            >
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[#2B574A]">Start (Dhaka)</label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="mt-1 rounded-xl border border-[#CEE5DD] bg-[#F8FCFA] px-3 py-2 text-xs text-[#10382C] outline-none focus:border-[#176550]"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#2B574A]">End (Dhaka)</label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="mt-1 rounded-xl border border-[#CEE5DD] bg-[#F8FCFA] px-3 py-2 text-xs text-[#10382C] outline-none focus:border-[#176550]"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-[#0E4A3A] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#176550]"
          >
            Update Weekly Hours
          </button>
        </form>
      </section>

      <section id="audit-logs" className="luxury-card rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#124133]">Recent Activity &amp; Audit Logs</h2>
            <p className="text-xs text-[#64857B]">
              Tamper-evident record of bookings, status updates, and schedule changes
            </p>
          </div>
          <span className="rounded-full bg-[#EAF5F1] px-3 py-1 text-xs font-semibold text-[#116049]">
            Latest {logs.length}
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E3F1EC] text-[#64857B]">
                <th className="py-2.5 pr-3 font-semibold">Time</th>
                <th className="py-2.5 pr-3 font-semibold">Actor</th>
                <th className="py-2.5 pr-3 font-semibold">Action</th>
                <th className="py-2.5 pr-3 font-semibold">Entity</th>
                <th className="py-2.5 font-semibold">Metadata</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id} className="border-b border-[#EEF7F4] last:border-0">
                  <td className="whitespace-nowrap py-3 pr-3 text-[#5E8075]">
                    {new Date(l.createdAt).toLocaleString()}
                  </td>
                  <td className="py-3 pr-3 font-medium text-[#10382C]">
                    {l.actor.fullName}{' '}
                    <span className="rounded-full bg-[#EAF5F1] px-2 py-0.5 text-[10px] font-semibold text-[#176550]">
                      {l.actorRole}
                    </span>
                  </td>
                  <td className="py-3 pr-3">
                    <span className="rounded-full bg-[#E5F4EF] px-2.5 py-0.5 text-[11px] font-semibold text-[#116049]">
                      {l.action}
                    </span>
                  </td>
                  <td className="py-3 pr-3 text-[#5E8075]">{l.entityType}</td>
                  <td className="max-w-xs truncate py-3 font-mono text-[11px] text-[#5E8075]">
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
