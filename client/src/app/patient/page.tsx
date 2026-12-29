"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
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
      setMessage(`Booked Serial #${res.appointment.serialNumber}`);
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

  return (
    <NavShell user={user} socketConnected={socketConnected}>
      {unreadNotes.length > 0 && (
        <div className="mb-4 space-y-2">
          {unreadNotes.map((n) => (
            <div
              key={n.id}
              className="flex items-center justify-between rounded border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900"
            >
              <span>{n.message}</span>
              <button
                onClick={() => dismissNotification(n.id)}
                className="ml-4 text-xs font-medium underline"
              >
                Dismiss
              </button>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div className="mb-4 rounded bg-emerald-50 p-3 text-sm text-emerald-700">
          {message}
        </div>
      )}

      <section className="mb-6 rounded-lg border bg-white p-4">
        <h2 className="text-base font-semibold">
          My Appointments & Live Queue
        </h2>
        {appointments.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No appointments yet.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {appointments.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm"
              >
                <div>
                  <div className="font-medium">
                    {a.doctor.user.fullName} · {a.doctor.specialty} (
                    {a.doctor.branchName})
                  </div>
                  <div className="text-xs text-slate-600">
                    {a.queueDate} at {a.dhakaTime} Dhaka · Serial #
                    {a.serialNumber}
                  </div>
                  {(a.status === "BOOKED" || a.status === "CHECKED_IN") && (
                    <div className="mt-1 text-xs font-medium text-slate-700">
                      Currently Serving:{" "}
                      {a.currentlyServingSerial
                        ? `#${a.currentlyServingSerial}`
                        : "Not started"}{" "}
                      · Patients Ahead: {a.patientsAhead}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {a.needsReschedule && (
                    <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">
                      Needs Reschedule
                    </span>
                  )}
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium">
                    {a.status}
                  </span>
                  {(a.status === "BOOKED" || a.status === "CHECKED_IN") && (
                    <button
                      onClick={() => handleCancel(a)}
                      className="rounded border border-red-300 px-2 py-1 text-xs text-red-700 hover:bg-red-50"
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

      <section className="rounded-lg border bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">
            Book an Appointment (Asia/Dhaka Slots)
          </h2>
          <div className="flex items-center gap-2 text-sm">
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Visit reason (optional)"
              className="rounded border px-2.5 py-1 text-sm"
            />
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded border px-2.5 py-1 text-sm"
            />
          </div>
        </div>

        <div className="mt-4 space-y-4">
          {doctors.map((doc) => (
            <div key={doc.id} className="rounded border p-3">
              <div className="font-medium text-slate-900">
                {doc.fullName} -{doc.specialty} ({doc.branchName})
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {doc.slots.length === 0 ? (
                  <span className="text-xs text-slate-500">
                    No schedule on this date.
                  </span>
                ) : (
                  doc.slots.map((slot) => (
                    <button
                      key={slot.slotStart}
                      disabled={!slot.isAvailable}
                      onClick={() => handleBook(doc.id, slot.slotStart)}
                      className={`rounded border px-2.5 py-1 text-xs font-medium ${
                        slot.isAvailable
                          ? "border-slate-300 bg-white text-slate-800 hover:bg-slate-900 hover:text-white"
                          : "cursor-not-allowed bg-slate-100 text-slate-400 line-through"
                      }`}
                    >
                      #{slot.serialNumber} {slot.label}
                    </button>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </NavShell>
  );
}
