"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { DhakaCalendar } from "@/components/DhakaCalendar";
import {
  BellIcon,
  CalendarIcon,
  ClockIcon,
  PulseLogoIcon,
  StethoscopeIcon,
} from "@/components/Icons";
import { NavShell } from "@/components/NavShell";
import { apiFetch, AuthUser, getStoredAuth } from "@/lib/api";
import { getTodayDhakaDate } from "@/lib/dhaka";
import { createClinicSocket } from "@/lib/socket";

interface DoctorSlot {
  serialNumber: number;
  slotStart: string;
  slotEnd: string;
  label: string;
  isAvailable: boolean;
  isBooked: boolean;
  isUnavailable: boolean;
}

interface DoctorItem {
  id: string;
  fullName: string;
  specialty: string;
  branchName: string;
  slots: DoctorSlot[];
}

interface MyAppointment {
  id: string;
  doctorId: string;
  slotStart: string;
  queueDate: string;
  dhakaTime: string;
  serialNumber: number;
  status: string;
  needsReschedule: boolean;
  currentlyServingSerial: number | null;
  patientsAhead: number;
  doctor: {
    id: string;
    specialty: string;
    branchName: string;
    user: { fullName: string };
  };
}

interface NotificationItem {
  id: string;
  type: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

const STATUS_STYLE: Record<string, string> = {
  BOOKED: "bg-[#E5F4EF] text-[#116049]",
  CHECKED_IN: "bg-sky-50 text-sky-700",
  IN_CONSULTATION: "bg-[#0E4A3A] text-white",
  COMPLETED: "bg-emerald-50 text-emerald-700",
  CANCELLED: "bg-slate-100 text-slate-500",
  NO_SHOW: "bg-amber-50 text-amber-700",
};

export default function PatientPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string>("");
  const [date, setDate] = useState<string>(getTodayDhakaDate);
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [appointments, setAppointments] = useState<MyAppointment[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [socketConnected, setSocketConnected] = useState(false);

  const loadData = useCallback(
    async (authToken: string, targetDate: string) => {
      const [docRes, apptRes, noteRes] = await Promise.all([
        apiFetch<{ doctors: DoctorItem[] }>(
          `/api/doctors?date=${targetDate}`,
          {},
          authToken,
        ),
        apiFetch<{ appointments: MyAppointment[] }>(
          "/api/appointments/my",
          {},
          authToken,
        ),
        apiFetch<{ notifications: NotificationItem[] }>(
          "/api/notifications",
          {},
          authToken,
        ),
      ]);
      setDoctors(docRes.doctors);
      setAppointments(apptRes.appointments);
      setNotifications(noteRes.notifications);
    },
    [],
  );

  useEffect(() => {
    const auth = getStoredAuth();
    if (!auth || auth.user.role !== "PATIENT") {
      router.replace("/");
      return;
    }
    setUser(auth.user);
    setToken(auth.token);
    loadData(auth.token, date).catch((e) => setError(e.message));
  }, [router, date, loadData]);

  const activeQueueRooms = useMemo(() => {
    const rooms = new Set<string>();
    for (const d of doctors) rooms.add(`${d.id}:${date}`);
    for (const a of appointments) {
      if (
        a.status === "BOOKED" ||
        a.status === "CHECKED_IN" ||
        a.status === "IN_CONSULTATION"
      ) {
        rooms.add(`${a.doctorId}:${a.queueDate}`);
      }
    }
    return Array.from(rooms);
  }, [doctors, appointments, date]);

  useEffect(() => {
    if (!token) return;
    const socket = createClinicSocket(token);

    const joinRooms = () => {
      for (const room of activeQueueRooms) {
        const [doctorId, qDate] = room.split(":");
        socket.emit("joinQueue", { doctorId, date: qDate });
      }
    };

    socket.on("connect", () => {
      setSocketConnected(true);
      joinRooms();
      loadData(token, date).catch(() => {});
    });
    socket.on("disconnect", () => setSocketConnected(false));
    socket.on("queue:updated", () => {
      loadData(token, date).catch(() => {});
    });
    socket.on("notification:new", () => {
      loadData(token, date).catch(() => {});
    });

    return () => {
      socket.disconnect();
    };
  }, [token, date, activeQueueRooms, loadData]);

  const handleBook = async (doctorId: string, slotStart: string) => {
    setError("");
    setMessage("");
    try {
      const res = await apiFetch<{ appointment: { serialNumber: number } }>(
        "/api/appointments",
        {
          method: "POST",
          body: JSON.stringify({
            doctorId,
            slotStart,
            ...(reason ? { reason } : {}),
          }),
        },
      );
      setMessage(
        `Appointment confirmed -Serial #${res.appointment.serialNumber}`,
      );
      setReason("");
      await loadData(token, date);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Booking failed");
      await loadData(token, date);
    }
  };

  const handleCancel = async (appt: MyAppointment) => {
    setError("");
    try {
      await apiFetch(`/api/appointments/${appt.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          currentStatus: appt.status,
          status: "CANCELLED",
        }),
      });
      await loadData(token, date);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancel failed");
      await loadData(token, date);
    }
  };

  const dismissNotification = async (id: string) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: "PATCH" });
    await loadData(token, date);
  };

  if (!user) return null;

  const unreadNotes = notifications.filter((n) => !n.isRead);
  const activeAppointments = appointments.filter(
    (a) =>
      a.status === "BOOKED" ||
      a.status === "CHECKED_IN" ||
      a.status === "IN_CONSULTATION",
  );
  const nextAppt = activeAppointments[0] || null;
  const openSlotsCount = doctors.reduce(
    (acc, d) => acc + d.slots.filter((s) => s.isAvailable).length,
    0,
  );

  return (
    <NavShell
      user={user}
      title="Patient Care Dashboard"
      subtitle={`Welcome, ${user.fullName} · Live appointment & serial overview`}
      socketConnected={socketConnected}
      unreadCount={unreadNotes.length}
    >
      {unreadNotes.length > 0 && (
        <div className="mb-5 space-y-2">
          {unreadNotes.map((n) => (
            <div
              key={n.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/95 px-4 py-3 text-sm text-amber-950 shadow-sm"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
                  <BellIcon className="h-3.5 w-3.5" />
                </span>
                <span className="font-medium">{n.message}</span>
              </div>
              <button
                onClick={() => dismissNotification(n.id)}
                className="rounded-xl border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
              >
                Dismiss
              </button>
            </div>
          ))}
        </div>
      )}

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
            <span className="text-xs font-medium text-[#64857B]">
              Active Bookings
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0E4A3A] text-white">
              <CalendarIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#10382C] sm:text-3xl">
            {activeAppointments.length}
          </div>
          <div className="mt-1 text-[11px] font-medium text-[#1A8A68]">
            {appointments.length} total recorded
          </div>
        </div>

        <div className="luxury-card rounded-3xl border-t-2 border-t-[#1B7A5E]/40 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <span className="text-xs font-medium text-[#64857B]">
              Next Serial
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0E4A3A] text-white">
              <PulseLogoIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#10382C] sm:text-3xl">
            {nextAppt ? `#${nextAppt.serialNumber}` : "—"}
          </div>
          <div className="mt-1 truncate text-[11px] font-medium text-[#64857B]">
            {nextAppt ? `${nextAppt.dhakaTime} Dhaka` : "No active turn"}
          </div>
        </div>

        <div className="luxury-card rounded-3xl border-t-2 border-t-[#1B7A5E]/40 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <span className="text-xs font-medium text-[#64857B]">
              Patients Ahead
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0E4A3A] text-white">
              <ClockIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#10382C] sm:text-3xl">
            {nextAppt ? nextAppt.patientsAhead : 0}
          </div>
          <div className="mt-1 text-[11px] font-medium text-[#1A8A68]">
            {nextAppt?.currentlyServingSerial
              ? `Serving #${nextAppt.currentlyServingSerial}`
              : "Live queue tracker"}
          </div>
        </div>

        <div className="luxury-card rounded-3xl border-t-2 border-t-[#1B7A5E]/40 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <span className="text-xs font-medium text-[#64857B]">
              Open Slots
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0E4A3A] text-white">
              <StethoscopeIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#10382C] sm:text-3xl">
            {openSlotsCount}
          </div>
          <div className="mt-1 truncate text-[11px] font-medium text-[#64857B]">
            {doctors.length} doctors on {date}
          </div>
        </div>
      </div>

      {/* Main Content + Right Rail */}
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-8">
          <section
            id="appointments"
            className="luxury-card rounded-3xl p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#124133]">
                  My Appointments &amp; Live Queue
                </h2>
                <p className="text-xs text-[#64857B]">
                  Real-time serial tracking synced automatically
                </p>
              </div>
              <span className="rounded-full bg-[#EAF5F1] px-3 py-1 text-xs font-semibold text-[#176550]">
                {appointments.length} visits
              </span>
            </div>

            {appointments.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-[#CBE5DC] bg-[#F8FCFA] p-6 text-center text-sm text-[#64857B]">
                No appointments yet. Pick a doctor and open time slot below.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {appointments.map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E2F1EC] bg-[#FAFDFC] p-4 transition hover:border-[#BFE2D6] sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-7 items-center rounded-xl bg-[#0E4A3A] px-2.5 text-xs font-bold text-white">
                          Serial #{a.serialNumber}
                        </span>
                        <span className="font-semibold text-[#10382C]">
                          {a.doctor.user.fullName}
                        </span>
                        <span className="text-xs text-[#5E8075]">
                          {a.doctor.specialty} · {a.doctor.branchName}
                        </span>
                      </div>
                      <div className="text-xs text-[#5E8075]">
                        {a.queueDate} at{" "}
                        <strong className="text-[#10382C]">
                          {a.dhakaTime}
                        </strong>{" "}
                        (Asia/Dhaka)
                      </div>
                      {(a.status === "BOOKED" || a.status === "CHECKED_IN") && (
                        <div className="inline-flex flex-wrap items-center gap-2 rounded-xl bg-[#EAF6F2] px-3 py-1 text-xs font-medium text-[#125B45]">
                          <span>
                            Serving:{" "}
                            <strong>
                              {a.currentlyServingSerial
                                ? `#${a.currentlyServingSerial}`
                                : "Not started"}
                            </strong>
                          </span>
                          <span>·</span>
                          <span>
                            Patients Ahead: <strong>{a.patientsAhead}</strong>
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {a.needsReschedule && (
                        <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-700">
                          Needs Reschedule
                        </span>
                      )}
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          STATUS_STYLE[a.status] ||
                          "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {a.status}
                      </span>
                      {(a.status === "BOOKED" || a.status === "CHECKED_IN") && (
                        <button
                          onClick={() => handleCancel(a)}
                          className="rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section
            id="book-slot"
            className="luxury-card rounded-3xl p-5 sm:p-6"
          >
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-base font-bold text-[#124133]">
                  Book an Appointment
                </h2>
                <p className="text-xs text-[#64857B]">
                  Select an available Asia/Dhaka slot -serial matches slot
                  position
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Visit reason (optional)"
                  className="rounded-xl border border-[#CEE5DD] bg-[#F8FCFA] px-3 py-1.5 text-sm text-[#10382C] outline-none focus:border-[#176550]"
                />
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="rounded-xl border border-[#CEE5DD] bg-[#F8FCFA] px-3 py-1.5 text-sm text-[#10382C] outline-none focus:border-[#176550]"
                />
              </div>
            </div>

            <div className="mt-5 space-y-4">
              {doctors.map((doc) => {
                const availCount = doc.slots.filter(
                  (s) => s.isAvailable,
                ).length;
                return (
                  <div
                    key={doc.id}
                    className="rounded-2xl border border-[#E2F1EC] bg-[#FAFDFC] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-[#10382C]">
                          {doc.fullName}
                        </div>
                        <div className="text-xs text-[#5E8075]">
                          {doc.specialty} · {doc.branchName}
                        </div>
                      </div>
                      <span className="rounded-full bg-[#E5F4EF] px-2.5 py-1 text-[11px] font-semibold text-[#116049]">
                        {availCount} slots open
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {doc.slots.length === 0 ? (
                        <span className="text-xs text-[#64857B]">
                          No schedule configured for this date.
                        </span>
                      ) : (
                        doc.slots.map((slot) => (
                          <button
                            key={slot.slotStart}
                            disabled={!slot.isAvailable}
                            onClick={() => handleBook(doc.id, slot.slotStart)}
                            className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                              slot.isAvailable
                                ? "border-[#C7E4DA] bg-white text-[#124133] hover:border-[#0E4A3A] hover:bg-[#0E4A3A] hover:text-white"
                                : "cursor-not-allowed border-slate-200 bg-slate-100/80 text-slate-400 line-through"
                            }`}
                          >
                            #{slot.serialNumber} · {slot.label}
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Rail */}
        <aside className="space-y-6 xl:col-span-4">
          <DhakaCalendar selectedDate={date} onSelectDate={setDate} />

          <div className="luxury-card rounded-3xl p-5">
            <h3 className="text-sm font-bold text-[#124133]">
              Today&apos;s Doctors
            </h3>
            <div className="mt-3 space-y-2.5">
              {doctors.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between rounded-2xl border border-[#E5F3EE] bg-[#F8FCFA] px-3.5 py-2.5"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#10382C]">
                      {d.fullName}
                    </div>
                    <div className="text-[11px] text-[#64857B]">
                      {d.specialty}
                    </div>
                  </div>
                  <span className="rounded-xl bg-[#E5F4EF] px-2.5 py-1 text-[11px] font-semibold text-[#116049]">
                    {d.slots.filter((s) => s.isAvailable).length} open
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="luxury-accent-card rounded-3xl p-5 text-white shadow-lg shadow-[#0E4A3A]/20">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
              <PulseLogoIcon className="h-4 w-4 text-white" />
            </div>
            <h3 className="mt-4 text-base font-bold">Live Queue Guarantee</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-emerald-100/85">
              Your serial number is permanently tied to your scheduled slot in
              Asia/Dhaka time. Cancelled slots automatically reopen for other
              patients.
            </p>
          </div>
        </aside>
      </div>
    </NavShell>
  );
}
