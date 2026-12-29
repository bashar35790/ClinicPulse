'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, AuthUser, getStoredAuth, Role, saveStoredAuth } from '@/lib/api';
import {
  CalendarIcon,
  ClockIcon,
  PulseLogoIcon,
  ShieldCheckIcon,
} from '@/components/Icons';

const ROLE_HOME: Record<Role, string> = {
  PATIENT: '/patient',
  RECEPTIONIST: '/desk',
  DOCTOR: '/doctor',
  ADMIN: '/admin',
};

const DEMO_USERS = [
  {
    role: 'Patient',
    name: 'Ayesha Siddiqua',
    email: 'ayesha@clinicpulse.demo',
    password: 'password123',
  },
  {
    role: 'Receptionist',
    name: 'Tanvir Ahmed',
    email: 'desk@clinicpulse.demo',
    password: 'password123',
  },
  {
    role: 'Doctor',
    name: 'Dr. Mahmudur Rahman',
    email: 'dr.rahman@clinicpulse.demo',
    password: 'password123',
  },
  {
    role: 'Admin',
    name: 'Farhana Yasmin',
    email: 'admin@clinicpulse.demo',
    password: 'password123',
  },
];

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const existing = getStoredAuth();
    if (existing?.token && existing.user?.role) {
      router.replace(ROLE_HOME[existing.user.role]);
    }
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        mode === 'login'
          ? { email, password }
          : { email, password, fullName, ...(phone ? { phone } : {}) };

      const data = await apiFetch<{ token: string; user: AuthUser }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      saveStoredAuth(data);
      router.push(ROLE_HOME[data.user.role]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-3 sm:p-6">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-[32px] border border-white/70 bg-[#F4FAF8]/90 shadow-[0_28px_70px_-20px_rgba(14,74,58,0.28)] backdrop-blur-xl lg:grid-cols-12">
        {/* Left Brand Panel */}
        <section className="luxury-sidebar flex flex-col justify-between p-6 text-white sm:p-10 lg:col-span-5">
          <div>
            <div className="inline-flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-[#0E4A3A] shadow-sm">
                <PulseLogoIcon className="h-5 w-5" />
              </span>
              <div>
                <div className="text-xl font-bold tracking-tight">ClinicPulse</div>
                <div className="text-xs text-emerald-100/80">Care Operations Suite</div>
              </div>
            </div>

            <h1 className="mt-8 text-2xl font-bold leading-snug tracking-tight sm:text-3xl">
              Precision scheduling &amp; calm clinical queues.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-emerald-100/85">
              Zero double-booking guarantees, real-time serial tracking in Asia/Dhaka time, and instant doctor unavailability alerts.
            </p>
          </div>

          <div className="mt-8 space-y-3">
            <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-3.5 backdrop-blur-md">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/20">
                <CalendarIcon className="h-4 w-4 text-white" />
              </span>
              <div>
                <div className="text-xs font-semibold">Slot-Locked Booking</div>
                <div className="text-[11px] text-emerald-100/80">
                  DB-enforced unique slots &amp; deterministic serials
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-3.5 backdrop-blur-md">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/20">
                <ClockIcon className="h-4 w-4 text-white" />
              </span>
              <div>
                <div className="text-xs font-semibold">Live Serial Queue</div>
                <div className="text-[11px] text-emerald-100/80">
                  Instant Socket.IO updates with auto-reconnect sync
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-3.5 backdrop-blur-md">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/20">
                <ShieldCheckIcon className="h-4 w-4 text-white" />
              </span>
              <div>
                <div className="text-xs font-semibold">Role-Scoped Privacy</div>
                <div className="text-[11px] text-emerald-100/80">
                  Isolated records, audit trail &amp; optimistic locking
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right Auth Card */}
        <section className="flex flex-col justify-center bg-white/95 p-6 sm:p-10 lg:col-span-7">
          <div className="mx-auto w-full max-w-md">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-[#124133]">
                  {mode === 'login' ? 'Welcome back' : 'Create patient account'}
                </h2>
                <p className="mt-1 text-xs text-[#64857B]">
                  {mode === 'login'
                    ? 'Sign in to access your ClinicPulse workspace'
                    : 'Register in seconds to book appointments online'}
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 rounded-2xl bg-[#EAF5F1] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`rounded-xl py-2.5 transition ${
                  mode === 'login'
                    ? 'bg-[#0E4A3A] text-white shadow-sm'
                    : 'text-[#446B5F] hover:text-[#10382C]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`rounded-xl py-2.5 transition ${
                  mode === 'register'
                    ? 'bg-[#0E4A3A] text-white shadow-sm'
                    : 'text-[#446B5F] hover:text-[#10382C]'
                }`}
              >
                Patient Sign Up
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
              {mode === 'register' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#2B574A]">
                      Full Name
                    </label>
                    <input
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#CEE5DD] bg-[#F9FCFB] px-3.5 py-2.5 text-sm text-[#10382C] outline-none transition focus:border-[#176550] focus:bg-white focus:ring-4 focus:ring-[#176550]/10"
                      placeholder="Ayesha Siddiqua"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2B574A]">
                      Phone Number
                    </label>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#CEE5DD] bg-[#F9FCFB] px-3.5 py-2.5 text-sm text-[#10382C] outline-none transition focus:border-[#176550] focus:bg-white focus:ring-4 focus:ring-[#176550]/10"
                      placeholder="+88017..."
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#2B574A]">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#CEE5DD] bg-[#F9FCFB] px-3.5 py-2.5 text-sm text-[#10382C] outline-none transition focus:border-[#176550] focus:bg-white focus:ring-4 focus:ring-[#176550]/10"
                  placeholder="you@clinicpulse.demo"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2B574A]">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#CEE5DD] bg-[#F9FCFB] px-3.5 py-2.5 text-sm text-[#10382C] outline-none transition focus:border-[#176550] focus:bg-white focus:ring-4 focus:ring-[#176550]/10"
                  placeholder="••••••••"
                />
              </div>

              {error && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-2xl bg-gradient-to-r from-[#0E4A3A] to-[#1D745C] py-3 text-sm font-semibold text-white shadow-md shadow-[#0E4A3A]/15 transition hover:brightness-110 disabled:opacity-50"
              >
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                  ? 'Sign In to Workspace'
                  : 'Create Patient Account'}
              </button>
            </form>

            <div className="mt-6 border-t border-[#E4F2EE] pt-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#4B7065]">
                  Quick-Fill Demo Accounts
                </p>
                <span className="rounded-full bg-[#EAF5F1] px-2.5 py-0.5 text-[10px] font-semibold text-[#176550]">
                  Pass: password123
                </span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {DEMO_USERS.map((d) => (
                  <button
                    key={d.email}
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setEmail(d.email);
                      setPassword(d.password);
                      setError('');
                    }}
                    className="group flex items-center justify-between rounded-2xl border border-[#DCEEE8] bg-[#F7FCFA] px-3.5 py-2.5 text-left transition hover:border-[#1B6B56] hover:bg-white hover:shadow-sm"
                  >
                    <div>
                      <div className="text-xs font-bold text-[#124133] group-hover:text-[#0E4A3A]">
                        {d.role}
                      </div>
                      <div className="text-[11px] text-[#64857B]">{d.name}</div>
                    </div>
                    <span className="rounded-lg bg-[#E4F3EE] px-2 py-0.5 text-[10px] font-semibold text-[#176550]">
                      Fill
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
