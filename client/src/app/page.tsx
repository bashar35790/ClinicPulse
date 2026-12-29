'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, AuthUser, getStoredAuth, Role, saveStoredAuth } from '@/lib/api';

const ROLE_HOME: Record<Role, string> = {
  PATIENT: '/patient',
  RECEPTIONIST: '/desk',
  DOCTOR: '/doctor',
  ADMIN: '/admin',
};

const DEMO_USERS = [
  { label: 'Patient (Ayesha)', email: 'ayesha@clinicpulse.demo', password: 'password123' },
  { label: 'Receptionist (Tanvir)', email: 'desk@clinicpulse.demo', password: 'password123' },
  { label: 'Doctor (Dr. Rahman)', email: 'dr.rahman@clinicpulse.demo', password: 'password123' },
  { label: 'Admin (Farhana)', email: 'admin@clinicpulse.demo', password: 'password123' },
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
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-4">
      <div className="rounded-lg border bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">ClinicPulse</h1>
        <p className="mt-1 text-xs text-slate-500">
          Appointments & Live Serial Queue (Asia/Dhaka)
        </p>

        <div className="mt-4 flex gap-2 text-sm">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`flex-1 rounded py-1.5 font-medium ${
              mode === 'login'
                ? 'bg-slate-900 text-white'
                : 'border bg-slate-50 text-slate-700'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`flex-1 rounded py-1.5 font-medium ${
              mode === 'register'
                ? 'bg-slate-900 text-white'
                : 'border bg-slate-50 text-slate-700'
            }`}
          >
            Patient Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700">Full Name</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full rounded border px-3 py-1.5 text-sm"
                  placeholder="Ayesha Siddiqua"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Phone</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 w-full rounded border px-3 py-1.5 text-sm"
                  placeholder="+88017..."
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded border px-3 py-1.5 text-sm"
              placeholder="you@clinicpulse.demo"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded border px-3 py-1.5 text-sm"
              placeholder="••••••••"
            />
          </div>

          {error && (
            <p className="rounded bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded bg-slate-900 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="mt-5 border-t pt-4">
          <p className="text-xs font-medium text-slate-500">Demo Accounts (password123)</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {DEMO_USERS.map((d) => (
              <button
                key={d.email}
                type="button"
                onClick={() => {
                  setMode('login');
                  setEmail(d.email);
                  setPassword(d.password);
                }}
                className="rounded border px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
