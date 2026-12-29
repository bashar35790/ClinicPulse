'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthUser, clearStoredAuth } from '@/lib/api';

interface NavShellProps {
  user: AuthUser;
  socketConnected?: boolean;
  children: React.ReactNode;
}

export function NavShell({ user, socketConnected, children }: NavShellProps) {
  const router = useRouter();

  const handleLogout = () => {
    clearStoredAuth();
    router.push('/');
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-4">
            <Link href="/" className="text-lg font-bold text-slate-900">
              ClinicPulse
            </Link>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              {user.role}
            </span>
            {typeof socketConnected === 'boolean' && (
              <span
                className={`rounded px-2 py-0.5 text-xs font-medium ${
                  socketConnected
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                {socketConnected ? 'Live Sync Connected' : 'Reconnecting...'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-slate-600">{user.fullName}</span>
            <button
              onClick={handleLogout}
              className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Logout
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4">{children}</main>
    </div>
  );
}
