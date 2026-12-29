"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { DhakaCalendar } from "@/components/DhakaCalendar";
import {
  BellIcon,
  CalendarIcon,
  ClockIcon,
  PulseLogoIcon,
  SearchIcon,
  UsersIcon,
} from "@/components/Icons";
import { NavShell } from "@/components/NavShell";
import { apiFetch, AuthUser, getStoredAuth } from "@/lib/api";
import { getTodayDhakaDate } from "@/lib/dhaka";
import { createClinicSocket } from "@/lib/socket";

interface PatientItem {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
}

interface DoctorSlot {
  serialNumber: number;
  slotStart: string;
  label: string;
  isAvailable: boolean;
}

interface DoctorItem {
  id: string;
  fullName: string;
  specialty: string;
  branchName: string;
  slots: DoctorSlot[];
}

interface QueueRow {
  id: string;
  serialNumber: number;
  slotStart: string;
  dhakaTime: string;
  status: string;
  needsReschedule: boolean;
  patientName: string | null;
  patientPhone: string | null;
}

interface FlaggedAppt {
  id: string;
  doctorId: string;
  queueDate: string;
  dhakaTime: string;
  serialNumber: number;
  status: string;
  patient: { id: string; fullName: string; phone: string | null };
  doctor: { id: string; user: { fullName: string } };
}

const STATUS_STYLE: Record<string, string> = {
  BOOKED: "bg-[#E5F4EF] text-[#116049]",
  CHECKED_IN: "bg-sky-50 text-sky-700",
  IN_CONSULTATION: "bg-[#0E4A3A] text-white",
  COMPLETED: "bg-emerald-50 text-emerald-700",
  CANCELLED: "bg-slate-100 text-slate-500",
  NO_SHOW: "bg-amber-50 text-amber-700",
};

export default function DeskPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState("");
  const [date, setDate] = useState(getTodayDhakaDate);
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [currentlyServing, setCurrentlyServing] = useState<number | null>(null);
  const [flagged, setFlagged] = useState<FlaggedAppt[]>([]);

  const [searchQ, setSearchQ] = useState("");
  const [patients, setPatients] = useState<PatientItem[]>([]);
  const [selectedPatient, setSelectedPatient] = useState<PatientItem | null>(
    null,
  );
  const [walkinName, setWalkinName] = useState("");
  const [walkinPhone, setWalkinPhone] = useState("");
  const [rebookTargetId, setRebookTargetId] = useState<string | null>(null);

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [socketConnected, setSocketConnected] = useState(false);

  const loadDoctorsAndFlagged = useCallback(
    async (authToken: string, targetDate: string) => {
      const [docRes, flaggedRes] = await Promise.all([
        apiFetch<{ doctors: DoctorItem[] }>(
          `/api/doctors?date=${targetDate}`,
          {},
          authToken,
        ),
        apiFetch<{ appointments: FlaggedAppt[] }>(
          "/api/appointments/flagged",
          {},
          authToken,
        ),
      ]);
      setDoctors(docRes.doctors);
      setFlagged(flaggedRes.appointments);
      setSelectedDoctorId((prev) => prev || docRes.doctors[0]?.id || "");
    },
    [],
  );

  const loadQueue = useCallback(
    async (authToken: string, doctorId: string, targetDate: string) => {
      if (!doctorId) return;
      const res = await apiFetch<{
        currentlyServingSerial: number | null;
        queue: QueueRow[];
      }>(
        `/api/appointments/queue?doctorId=${doctorId}&date=${targetDate}`,
        {},
        authToken,
      );
      setQueue(res.queue);
      setCurrentlyServing(res.currentlyServingSerial);
    },
    [],
  );

  const searchPatients = useCallback(async (authToken: string, q: string) => {
    const res = await apiFetch<{ patients: PatientItem[] }>(
      `/api/patients?q=${encodeURIComponent(q)}`,
      {},
      authToken,
    );
    setPatients(res.patients);
  }, []);

  useEffect(() => {
    const auth = getStoredAuth();
    if (!auth || auth.user.role !== "RECEPTIONIST") {
      router.replace("/");
      return;
    }
    setUser(auth.user);
    setToken(auth.token);
    loadDoctorsAndFlagged(auth.token, date).catch((e) => setError(e.message));
    searchPatients(auth.token, "").catch(() => {});
  }, [router, date, loadDoctorsAndFlagged, searchPatients]);

  useEffect(() => {
    if (!token || !selectedDoctorId) return;
    loadQueue(token, selectedDoctorId, date).catch((e) => setError(e.message));
  }, [token, selectedDoctorId, date, loadQueue]);

  useEffect(() => {
    if (!token || !selectedDoctorId) return;
    const socket = createClinicSocket(token);
    socket.on("connect", () => {
      setSocketConnected(true);
      socket.emit("joinQueue", { doctorId: selectedDoctorId, date });
      loadQueue(token, selectedDoctorId, date).catch(() => {});
      loadDoctorsAndFlagged(token, date).catch(() => {});
    });
    socket.on("disconnect", () => setSocketConnected(false));
    socket.on("queue:updated", () => {
      loadQueue(token, selectedDoctorId, date).catch(() => {});
      loadDoctorsAndFlagged(token, date).catch(() => {});
    });
    return () => {
      socket.disconnect();
    };
  }, [token, selectedDoctorId, date, loadQueue, loadDoctorsAndFlagged]);

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const res = await apiFetch<{ patient: PatientItem }>("/api/patients", {
        method: "POST",
        body: JSON.stringify({ fullName: walkinName, phone: walkinPhone }),
      });
      setSelectedPatient(res.patient);
      setWalkinName("");
      setWalkinPhone("");
      setMessage(`Walk-in patient ${res.patient.fullName} created & selected`);
      await searchPatients(token, "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create patient");
    }
  };

  const handleBookOrRebook = async (doctorId: string, slotStart: string) => {
    setError("");
    setMessage("");
    try {
      if (rebookTargetId) {
        const res = await apiFetch<{ appointment: { serialNumber: number } }>(
          `/api/appointments/${rebookTargetId}/rebook`,
          {
            method: "POST",
            body: JSON.stringify({ doctorId, slotStart }),
          },
        );
        setMessage(
          `Rebooked flagged appointment to Serial #${res.appointment.serialNumber}`,
        );
        setRebookTargetId(null);
      } else {
        if (!selectedPatient) {
          setError("Select or quick-create a patient first");
          return;
        }
        const res = await apiFetch<{ appointment: { serialNumber: number } }>(
          "/api/appointments",
          {
            method: "POST",
            body: JSON.stringify({
              doctorId,
              slotStart,
              patientId: selectedPatient.id,
            }),
          },
        );
        setMessage(
          `Booked ${selectedPatient.fullName} at Serial #${res.appointment.serialNumber}`,
        );
      }
      await Promise.all([
        loadDoctorsAndFlagged(token, date),
        loadQueue(token, selectedDoctorId, date),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Operation failed");
    }
  };

  const handleStatusChange = async (
    id: string,
    currentStatus: string,
    status: string,
  ) => {
    setError("");
    try {
      await apiFetch(`/api/appointments/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ currentStatus, status }),
      });
      await Promise.all([
        loadQueue(token, selectedDoctorId, date),
        loadDoctorsAndFlagged(token, date),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status update failed");
      await loadQueue(token, selectedDoctorId, date);
    }
  };

  if (!user) return null;

  const selectedDoctor = doctors.find((d) => d.id === selectedDoctorId) || null;
  const waitingCount = queue.filter(
    (q) => q.status === "BOOKED" || q.status === "CHECKED_IN",
  ).length;

  return (
    <NavShell
      user={user}
      title="Front Desk Console"
      subtitle={`Welcome, ${user.fullName} · Walk-in registration, booking & live queue control`}
      socketConnected={socketConnected}
      unreadCount={flagged.length}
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
            <span className="text-xs font-medium text-[#64857B]">
              Serving Serial
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0E4A3A] text-white">
              <PulseLogoIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#10382C] sm:text-3xl">
            {currentlyServing ? `#${currentlyServing}` : "—"}
          </div>
          <div className="mt-1 truncate text-[11px] font-medium text-[#1A8A68]">
            {selectedDoctor ? selectedDoctor.fullName : "Select doctor"}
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
          <div className="mt-1 text-[11px] font-medium text-[#64857B]">
            {queue.length} total in queue
          </div>
        </div>

        <div className="luxury-card rounded-3xl border-t-2 border-t-[#1B7A5E]/40 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <span className="text-xs font-medium text-[#64857B]">
              Patients Loaded
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0E4A3A] text-white">
              <UsersIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#10382C] sm:text-3xl">
            {patients.length}
          </div>
          <div className="mt-1 text-[11px] font-medium text-[#1A8A68]">
            Ready for walk-in booking
          </div>
        </div>

        <div className="luxury-card rounded-3xl border-t-2 border-t-amber-500/40 p-4 sm:p-5">
          <div className="flex items-start justify-between">
            <span className="text-xs font-medium text-[#64857B]">Flagged</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-600 text-white">
              <BellIcon className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-[#10382C] sm:text-3xl">
            {flagged.length}
          </div>
          <div className="mt-1 text-[11px] font-medium text-amber-700">
            {flagged.length > 0 ? "Needs reschedule" : "All queues clear"}
          </div>
        </div>
      </div>

      {flagged.length > 0 && (
        <section className="mb-6 rounded-3xl border border-amber-200 bg-amber-50/90 p-5 shadow-sm">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500 text-white">
              <BellIcon className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-amber-950">
                Flagged Appointments Needing Reschedule ({flagged.length})
              </h2>
              <p className="text-xs text-amber-800">
                Choose Pick New Slot then click any open slot below to
                atomically rebook.
              </p>
            </div>
          </div>

          <div className="mt-3 space-y-2.5">
            {flagged.map((f) => (
              <div
                key={f.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-white p-3.5 text-sm sm:flex-row sm:items-center"
              >
                <div>
                  <span className="font-semibold text-[#10382C]">
                    {f.patient.fullName}
                  </span>{" "}
                  <span className="text-xs text-[#64857B]">
                    ({f.patient.phone || "N/A"})
                  </span>
                  <div className="mt-0.5 text-xs text-[#5E8075]">
                    {f.doctor.user.fullName} · {f.queueDate} {f.dhakaTime} ·
                    Serial #{f.serialNumber}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() =>
                      setRebookTargetId((prev) => (prev === f.id ? null : f.id))
                    }
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold text-white transition ${
                      rebookTargetId === f.id
                        ? "bg-amber-600"
                        : "bg-[#0E4A3A] hover:bg-[#176550]"
                    }`}
                  >
                    {rebookTargetId === f.id
                      ? "Cancel Rebook Mode"
                      : "Pick New Slot"}
                  </button>
                  <button
                    onClick={() =>
                      handleStatusChange(f.id, f.status, "CANCELLED")
                    }
                    className="rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    Cancel Booking
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-8">
          <div id="walkin" className="grid gap-6 md:grid-cols-2">
            {/* Walk-in Search + Quick Create */}
            <section className="luxury-card rounded-3xl p-5">
              <h2 className="text-base font-bold text-[#124133]">
                1. Walk-in Search &amp; Create
              </h2>
              <p className="mt-0.5 text-xs text-[#64857B]">
                Find existing patients or register a walk-in
              </p>

              <div className="mt-3 flex gap-2">
                <div className="relative flex-1">
                  <SearchIcon className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#74958A]" />
                  <input
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="Name, email, or phone..."
                    className="w-full rounded-xl border border-[#CEE5DD] bg-[#F8FCFA] py-2 pl-9 pr-3 text-sm text-[#10382C] outline-none focus:border-[#176550] focus:bg-white"
                  />
                </div>
                <button
                  onClick={() => searchPatients(token, searchQ)}
                  className="rounded-xl border border-[#CEE5DD] bg-white px-3.5 py-2 text-xs font-semibold text-[#124133] transition hover:bg-[#EAF5F1]"
                >
                  Search
                </button>
              </div>

              <div className="mt-3 max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {patients.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setSelectedPatient(p)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                      selectedPatient?.id === p.id
                        ? "border-[#0E4A3A] bg-[#0E4A3A] text-white shadow-sm"
                        : "border-[#E3F1EC] bg-[#F9FCFB] text-[#10382C] hover:border-[#B6DDD0]"
                    }`}
                  >
                    <span className="font-semibold">{p.fullName}</span>
                    <span
                      className={
                        selectedPatient?.id === p.id
                          ? "text-emerald-100"
                          : "text-[#64857B]"
                      }
                    >
                      {p.phone || p.email}
                    </span>
                  </button>
                ))}
              </div>

              <form
                onSubmit={handleQuickCreate}
                className="mt-4 border-t border-[#E6F3EE] pt-4"
              >
                <p className="text-xs font-semibold text-[#2B574A]">
                  Quick-Create Walk-In Patient
                </p>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <input
                    required
                    value={walkinName}
                    onChange={(e) => setWalkinName(e.target.value)}
                    placeholder="Full name"
                    className="rounded-xl border border-[#CEE5DD] bg-[#F8FCFA] px-3 py-1.5 text-xs text-[#10382C] outline-none focus:border-[#176550] sm:col-span-5"
                  />
                  <input
                    required
                    value={walkinPhone}
                    onChange={(e) => setWalkinPhone(e.target.value)}
                    placeholder="Phone"
                    className="rounded-xl border border-[#CEE5DD] bg-[#F8FCFA] px-3 py-1.5 text-xs text-[#10382C] outline-none focus:border-[#176550] sm:col-span-4"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-[#0E4A3A] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#176550] sm:col-span-3"
                  >
                    Add
                  </button>
                </div>
              </form>
            </section>

            {/* Book / Rebook Slot */}
            <section className="luxury-card rounded-3xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#124133]">
                    2.{" "}
                    {rebookTargetId
                      ? "Rebook Flagged Slot"
                      : "Book Appointment Slot"}
                  </h2>
                  <p className="text-xs text-[#64857B]">
                    Choose doctor and open Asia/Dhaka slot
                  </p>
                </div>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="rounded-xl border border-[#CEE5DD] bg-[#F8FCFA] px-2.5 py-1 text-xs text-[#10382C] outline-none focus:border-[#176550]"
                />
              </div>

              <select
                value={selectedDoctorId}
                onChange={(e) => setSelectedDoctorId(e.target.value)}
                className="mt-3 w-full rounded-xl border border-[#CEE5DD] bg-[#F8FCFA] px-3 py-2 text-sm font-medium text-[#10382C] outline-none focus:border-[#176550]"
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.fullName} -{d.specialty} ({d.branchName})
                  </option>
                ))}
              </select>

              {selectedPatient && !rebookTargetId && (
                <div className="mt-2.5 rounded-xl bg-[#E7F5F0] px-3 py-1.5 text-xs font-medium text-[#125B45]">
                  Booking for: <strong>{selectedPatient.fullName}</strong>
                </div>
              )}
              {rebookTargetId && (
                <div className="mt-2.5 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
                  Rebook mode active -click an available slot below
                </div>
              )}

              <div className="mt-3 flex flex-wrap gap-1.5">
                {selectedDoctor?.slots.map((s) => (
                  <button
                    key={s.slotStart}
                    disabled={!s.isAvailable}
                    onClick={() =>
                      handleBookOrRebook(selectedDoctor.id, s.slotStart)
                    }
                    className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                      s.isAvailable
                        ? "border-[#C7E4DA] bg-white text-[#124133] hover:border-[#0E4A3A] hover:bg-[#0E4A3A] hover:text-white"
                        : "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through"
                    }`}
                  >
                    #{s.serialNumber} {s.label}
                  </button>
                ))}
              </div>
            </section>
          </div>

          {/* Daily Queue */}
          <section
            id="live-queue"
            className="luxury-card rounded-3xl p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#124133]">
                  Daily Queue{" "}
                  {selectedDoctor ? `-${selectedDoctor.fullName}` : ""}
                </h2>
                <p className="text-xs text-[#64857B]">
                  {date} · Optimistic concurrency protected
                </p>
              </div>
              <span className="rounded-full bg-[#EAF5F1] px-3.5 py-1 text-xs font-semibold text-[#116049]">
                Currently Serving:{" "}
                {currentlyServing ? `#${currentlyServing}` : "None"}
              </span>
            </div>

            <div className="mt-4 space-y-2.5">
              {queue.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#CBE5DC] bg-[#F8FCFA] p-6 text-center text-sm text-[#64857B]">
                  No active appointments in this queue.
                </div>
              ) : (
                queue.map((row) => (
                  <div
                    key={row.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E2F1EC] bg-[#FAFDFC] p-3.5 text-sm sm:flex-row sm:items-center"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-7 items-center rounded-xl bg-[#0E4A3A] px-2.5 text-xs font-bold text-white">
                        #{row.serialNumber}
                      </span>
                      <span className="text-xs font-semibold text-[#4E7469]">
                        {row.dhakaTime}
                      </span>
                      <span className="font-semibold text-[#10382C]">
                        {row.patientName}
                      </span>
                      <span className="text-xs text-[#64857B]">
                        ({row.patientPhone || "No phone"})
                      </span>
                      {row.needsReschedule && (
                        <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                          Needs Reschedule
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                          STATUS_STYLE[row.status] ||
                          "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {row.status}
                      </span>
                      {row.status === "BOOKED" && (
                        <button
                          onClick={() =>
                            handleStatusChange(row.id, row.status, "CHECKED_IN")
                          }
                          className="rounded-xl border border-[#C7E4DA] bg-white px-2.5 py-1 text-xs font-semibold text-[#124133] hover:bg-[#EAF5F1]"
                        >
                          Check In
                        </button>
                      )}
                      {(row.status === "BOOKED" ||
                        row.status === "CHECKED_IN") && (
                        <>
                          <button
                            onClick={() =>
                              handleStatusChange(
                                row.id,
                                row.status,
                                "IN_CONSULTATION",
                              )
                            }
                            className="rounded-xl bg-[#0E4A3A] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#176550]"
                          >
                            Start Consult
                          </button>
                          <button
                            onClick={() =>
                              handleStatusChange(row.id, row.status, "NO_SHOW")
                            }
                            className="rounded-xl border border-amber-200 bg-white px-2.5 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-50"
                          >
                            No Show
                          </button>
                          <button
                            onClick={() =>
                              handleStatusChange(
                                row.id,
                                row.status,
                                "CANCELLED",
                              )
                            }
                            className="rounded-xl border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                      {row.status === "IN_CONSULTATION" && (
                        <button
                          onClick={() =>
                            handleStatusChange(row.id, row.status, "COMPLETED")
                          }
                          className="rounded-xl bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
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
        </div>

        <aside className="space-y-6 xl:col-span-4">
          <DhakaCalendar selectedDate={date} onSelectDate={setDate} />

          <div className="luxury-accent-card rounded-3xl p-5 text-white shadow-lg shadow-[#0E4A3A]/20">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
              <CalendarIcon className="h-4 w-4 text-white" />
            </div>
            <h3 className="mt-4 text-base font-bold">Desk Concurrency Guard</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-emerald-100/85">
              All bookings lock the doctor row inside PostgreSQL, preventing
              slot collisions and double active consultations across concurrent
              desks.
            </p>
          </div>
        </aside>
      </div>
    </NavShell>
  );
}
