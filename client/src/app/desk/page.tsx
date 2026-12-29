"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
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

  return (
    <NavShell user={user} socketConnected={socketConnected}>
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

      {flagged.length > 0 && (
        <section className="mb-6 rounded-lg border border-amber-300 bg-amber-50 p-4">
          <h2 className="text-base font-semibold text-amber-900">
            Flagged Appointments Needing Reschedule ({flagged.length})
          </h2>
          <div className="mt-2 space-y-2">
            {flagged.map((f) => (
              <div
                key={f.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-200 bg-white p-2.5 text-sm"
              >
                <div>
                  <span className="font-medium">{f.patient.fullName}</span> (
                  {f.patient.phone || "N/A"}) · {f.doctor.user.fullName} ·{" "}
                  {f.queueDate} {f.dhakaTime} (Serial #{f.serialNumber})
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() =>
                      setRebookTargetId((prev) => (prev === f.id ? null : f.id))
                    }
                    className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white"
                  >
                    {rebookTargetId === f.id
                      ? "Cancel Rebook Mode"
                      : "Pick New Slot"}
                  </button>
                  <button
                    onClick={() =>
                      handleStatusChange(f.id, f.status, "CANCELLED")
                    }
                    className="rounded border border-red-300 px-2.5 py-1 text-xs text-red-700"
                  >
                    Cancel Booking
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-lg border bg-white p-4">
          <h2 className="text-base font-semibold">
            1. Walk-in Patient Search / Quick-Create
          </h2>
          <div className="mt-3 flex gap-2">
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search name, email, or phone..."
              className="flex-1 rounded border px-2.5 py-1.5 text-sm"
            />
            <button
              onClick={() => searchPatients(token, searchQ)}
              className="rounded border px-3 py-1.5 text-sm font-medium hover:bg-slate-50"
            >
              Search
            </button>
          </div>
          <div className="mt-2 max-h-36 space-y-1 overflow-y-auto">
            {patients.map((p) => (
              <button
                key={p.id}
                onClick={() => setSelectedPatient(p)}
                className={`block w-full rounded border px-2.5 py-1.5 text-left text-xs ${
                  selectedPatient?.id === p.id
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "hover:bg-slate-50"
                }`}
              >
                {p.fullName} · {p.phone || p.email}
              </button>
            ))}
          </div>

          <form onSubmit={handleQuickCreate} className="mt-4 border-t pt-3">
            <p className="text-xs font-medium text-slate-600">
              Quick-Create Walk-In Patient
            </p>
            <div className="mt-2 flex gap-2">
              <input
                required
                value={walkinName}
                onChange={(e) => setWalkinName(e.target.value)}
                placeholder="Full name"
                className="flex-1 rounded border px-2 py-1 text-xs"
              />
              <input
                required
                value={walkinPhone}
                onChange={(e) => setWalkinPhone(e.target.value)}
                placeholder="Phone"
                className="w-32 rounded border px-2 py-1 text-xs"
              />
              <button
                type="submit"
                className="rounded bg-slate-900 px-3 py-1 text-xs font-medium text-white"
              >
                Add
              </button>
            </div>
          </form>
        </section>

        <section className="rounded-lg border bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">
              2.{" "}
              {rebookTargetId
                ? "Select New Slot to Rebook Flagged Booking"
                : "Book Slot"}
            </h2>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded border px-2 py-1 text-xs"
            />
          </div>

          <select
            value={selectedDoctorId}
            onChange={(e) => setSelectedDoctorId(e.target.value)}
            className="mt-3 w-full rounded border px-2.5 py-1.5 text-sm"
          >
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName} -{d.specialty} ({d.branchName})
              </option>
            ))}
          </select>

          {selectedPatient && !rebookTargetId && (
            <p className="mt-2 text-xs text-emerald-700">
              Booking for: <strong>{selectedPatient.fullName}</strong>
            </p>
          )}

          <div className="mt-3 flex flex-wrap gap-1.5">
            {selectedDoctor?.slots.map((s) => (
              <button
                key={s.slotStart}
                disabled={!s.isAvailable}
                onClick={() =>
                  handleBookOrRebook(selectedDoctor.id, s.slotStart)
                }
                className={`rounded border px-2 py-1 text-xs ${
                  s.isAvailable
                    ? "hover:bg-slate-900 hover:text-white"
                    : "cursor-not-allowed bg-slate-100 text-slate-400 line-through"
                }`}
              >
                #{s.serialNumber} {s.label}
              </button>
            ))}
          </div>
        </section>
      </div>

      <section className="mt-6 rounded-lg border bg-white p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">
            Daily Queue {selectedDoctor ? `-${selectedDoctor.fullName}` : ""} (
            {date})
          </h2>
          <span className="text-sm font-medium text-slate-700">
            Currently Serving:{" "}
            {currentlyServing ? `#${currentlyServing}` : "None"}
          </span>
        </div>

        <div className="mt-3 space-y-2">
          {queue.length === 0 ? (
            <p className="text-sm text-slate-500">
              No active appointments in this queue.
            </p>
          ) : (
            queue.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border p-2.5 text-sm"
              >
                <div>
                  <span className="font-semibold">#{row.serialNumber}</span> (
                  {row.dhakaTime}) · {row.patientName} (
                  {row.patientPhone || "No phone"})
                  {row.needsReschedule && (
                    <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-700">
                      Needs Reschedule
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium">
                    {row.status}
                  </span>
                  {row.status === "BOOKED" && (
                    <button
                      onClick={() =>
                        handleStatusChange(row.id, row.status, "CHECKED_IN")
                      }
                      className="rounded border px-2 py-1 text-xs hover:bg-slate-100"
                    >
                      Check In
                    </button>
                  )}
                  {(row.status === "BOOKED" || row.status === "CHECKED_IN") && (
                    <>
                      <button
                        onClick={() =>
                          handleStatusChange(
                            row.id,
                            row.status,
                            "IN_CONSULTATION",
                          )
                        }
                        className="rounded bg-slate-900 px-2 py-1 text-xs text-white"
                      >
                        Start Consult
                      </button>
                      <button
                        onClick={() =>
                          handleStatusChange(row.id, row.status, "NO_SHOW")
                        }
                        className="rounded border px-2 py-1 text-xs"
                      >
                        No Show
                      </button>
                      <button
                        onClick={() =>
                          handleStatusChange(row.id, row.status, "CANCELLED")
                        }
                        className="rounded border border-red-300 px-2 py-1 text-xs text-red-700"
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
                      className="rounded bg-emerald-700 px-2 py-1 text-xs text-white"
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
    </NavShell>
  );
}
