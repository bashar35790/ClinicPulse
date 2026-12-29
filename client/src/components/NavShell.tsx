'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { AuthUser, clearStoredAuth, Role } from '@/lib/api';
import {
  BellIcon,
  CalendarIcon,
  ClockIcon,
  DashboardIcon,
  LogoutIcon,
  MenuIcon,
  PulseLogoIcon,
  ShieldCheckIcon,
  StethoscopeIcon,
  UsersIcon,
} from './Icons';

interface NavShellProps {
  user: AuthUser;
  title?: string;
  subtitle?: string;
  socketConnected?: boolean;
  unreadCount?: number;
  children: React.ReactNode;
}

const ROLE_META: Record<
  Role,
  {
    navLabel: string;
    href: string;
    defaultTitle: string;
    badge: string;
  }
> = {
  PATIENT: {
    navLabel: 'Patient Portal',
    href: '/patient',
    defaultTitle: 'Patient Dashboard',
    badge: 'Patient Care',
  },
  RECEPTIONIST: {
    navLabel: 'Reception Desk',
    href: '/desk',
    defaultTitle: 'Front Desk Console',
    badge: 'Queue & Booking',
  },
  DOCTOR: {
    navLabel: 'Doctor Console',
    href: '/doctor',
    defaultTitle: 'Consultation Queue',
    badge: 'Doctor Workspace',
  },
  ADMIN: {
    navLabel: 'Clinic Admin',
    href: '/admin',
    defaultTitle: 'Operations & Audit',
    badge: 'Administration',
  },
};

export function NavShell({
  user,
  title,
  subtitle,
  socketConnected,
  unreadCount = 0,
  children,
}: NavShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = () => {
    clearStoredAuth();
    router.push('/');
  };

  const roleInfo = ROLE_META[user.role];

  const navItems = [
    {
      label: roleInfo.navLabel,
      href: roleInfo.href,
      icon: DashboardIcon,
      active: pathname === roleInfo.href,
    },
    ...(user.role === 'PATIENT'
      ? [
          { label: 'Appointments', href: '#appointments', icon: CalendarIcon, active: false },
          { label: 'Book Slot', href: '#book-slot', icon: ClockIcon, active: false },
        ]
      : user.role === 'RECEPTIONIST'
      ? [
          { label: 'Walk-in Desk', href: '#walkin', icon: UsersIcon, active: false },
          { label: 'Live Queue', href: '#live-queue', icon: ClockIcon, active: false },
        ]
      : user.role === 'DOCTOR'
      ? [
          { label: 'My Queue', href: '#doctor-queue', icon: StethoscopeIcon, active: false },
          { label: 'Unavailability', href: '#unavailability', icon: CalendarIcon, active: false },
        ]
      : [
          { label: 'Doctors', href: '#doctors', icon: StethoscopeIcon, active: false },
          { label: 'Audit Logs', href: '#audit-logs', icon: ShieldCheckIcon, active: false },
        ]),
  ];

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-5 text-white">
      <div>
        <Link
          href={roleInfo.href}
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center gap-3 px-1 py-1"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-[#0E4A3A] shadow-sm">
            <PulseLogoIcon className="h-5 w-5" />
          </span>
          <div>
            <div className="text-lg font-bold tracking-tight text-white">ClinicPulse</div>
            <div className="text-[11px] font-medium text-emerald-100/80">
              {roleInfo.badge}
            </div>
          </div>
        </Link>

        <nav className="mt-8 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <a
                key={item.label}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium transition ${
                  item.active
                    ? 'bg-white/20 text-white shadow-sm backdrop-blur-md'
                    : 'text-emerald-50/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-white/15 pt-4">
        <div className="rounded-2xl bg-white/10 p-3 backdrop-blur-sm">
          <div className="text-xs font-semibold text-white">{user.fullName}</div>
          <div className="mt-0.5 truncate text-[11px] text-emerald-100/75">{user.email}</div>
          <span className="mt-2 inline-block rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-white">
            {user.role}
          </span>
        </div>

        <button
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-sm font-medium text-emerald-50/90 transition hover:bg-white/15 hover:text-white"
        >
          <LogoutIcon className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen p-2 sm:p-4 lg:p-6">
      <div className="mx-auto flex min-h-[calc(100vh-1rem)] max-w-[1440px] flex-col overflow-hidden rounded-[28px] border border-white/60 bg-[#F4FAF8]/85 shadow-[0_24px_60px_-18px_rgba(14,74,58,0.22)] backdrop-blur-xl sm:min-h-[calc(100vh-2rem)] lg:min-h-[calc(100vh-3rem)] lg:flex-row">
        {/* Desktop Sidebar */}
        <aside className="luxury-sidebar hidden w-64 shrink-0 lg:block">
          {sidebarContent}
        </aside>

        {/* Mobile / Tablet Header */}
        <header className="luxury-sidebar flex items-center justify-between px-4 py-3 text-white lg:hidden">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white text-[#0E4A3A]">
              <PulseLogoIcon className="h-4 w-4" />
            </span>
            <div>
              <div className="text-sm font-bold leading-tight">ClinicPulse</div>
              <div className="text-[10px] text-emerald-100/80">{user.role}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {typeof socketConnected === 'boolean' && (
              <span
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                  socketConnected
                    ? 'bg-emerald-400/20 text-emerald-50'
                    : 'bg-amber-400/25 text-amber-100'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    socketConnected ? 'bg-emerald-300' : 'animate-pulse bg-amber-300'
                  }`}
                />
                {socketConnected ? 'Live' : 'Syncing'}
              </span>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="rounded-xl bg-white/15 p-2 text-white hover:bg-white/25"
            >
              <MenuIcon className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="luxury-sidebar border-t border-white/15 lg:hidden">
            {sidebarContent}
          </div>
        )}

        {/* Main Workspace Canvas */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-7">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[#124133] sm:text-[26px]">
                {title || roleInfo.defaultTitle}
              </h1>
              <p className="mt-0.5 text-sm text-[#618278]">
                {subtitle || `Welcome, ${user.fullName} · Asia/Dhaka (UTC+06:00)`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {typeof socketConnected === 'boolean' && (
                <span
                  className={`hidden items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-sm sm:inline-flex ${
                    socketConnected
                      ? 'border-emerald-200 bg-white text-[#12624A]'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      socketConnected ? 'bg-emerald-500' : 'animate-pulse bg-amber-500'
                    }`}
                  />
                  {socketConnected ? 'Live Queue Synced' : 'Reconnecting...'}
                </span>
              )}

              <div className="relative flex h-10 w-10 items-center justify-center rounded-full border border-[#DDF0EA] bg-white text-[#124133] shadow-sm">
                <BellIcon className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#0E4A3A] px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </div>

              <div className="hidden items-center gap-2.5 rounded-full border border-[#DDF0EA] bg-white py-1.5 pl-2 pr-3.5 shadow-sm sm:flex">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0E4A3A] text-xs font-bold text-white">
                  {user.fullName.charAt(0).toUpperCase()}
                </span>
                <div className="text-left leading-tight">
                  <div className="text-xs font-semibold text-[#10382C]">{user.fullName}</div>
                  <div className="text-[10px] font-medium text-[#6B8B81]">{user.role}</div>
                </div>
              </div>
            </div>
          </div>

          {children}
        </div>
      </div>
    </div>
  );
}
