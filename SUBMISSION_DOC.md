# ClinicPulse - Technical Assessment Write-Up (Google Doc Ready)

## 1. Understanding of the Business Challenges
A fast-growing multi-branch healthcare and diagnostic business outgrows phone calls, spreadsheets, and handwritten serial slips. As patient volume and doctor headcount scale, the core operational breakdown happens around **time-sensitive coordination and shared state**:
- Patients cannot tell if a doctor is actually available or whether a slot is already taken.
- Double bookings occur when receptionists or patients book concurrently without database-level locks.
- Patients wait blindly at reception or miss their turns without live serial visibility.
- Sudden doctor absences create manual phone-call bottlenecks and missed notifications.
- Staff modifying shared records simultaneously causes silent overwrites with no audit trail, alongside growing patient privacy risks.

---

## 2. Problems Identified and Prioritized
1. **Double booking & slot collisions (Highest priority):** Directly damages patient trust and clinic throughput; must be prevented at the database level.
2. **Blind waiting & missed serials:** Live serial tracking eliminates crowding at the reception desk.
3. **Uncommunicated doctor unavailability:** Automating bulk appointment flagging and patient notifications removes manual receptionist follow-up pressure.
4. **Concurrent edits & lack of accountability:** Optimistic state transitions and an immutable audit log prevent silent overwrites and establish clear traceability.
5. **Role-scoped privacy:** Sensitive patient information must only be exposed to authorized staff and the patient themselves.

---

## 3. Proposed Solution & Reasoning
I built **ClinicPulse**, a focused full-stack application separating a Next.js + Tailwind frontend (`/client`) from an Express + TypeScript + Prisma + Socket.IO backend (`/server`) backed by Neon PostgreSQL:
- **Appointment Booking & Slot-Position Serials:** Each doctor has recurring schedules in `Asia/Dhaka` time (`consultationMinutes = 15`). Each slot's `serialNumber` equals its deterministic 1-based position in the doctor's day, stored alongside UTC `slotStart` timestamps.
- **Live Serial Queue:** Socket.IO rooms (`queue:<doctorId>:<date>` and `user:<userId>`) broadcast real-time queue updates and unavailability alerts. Clients automatically resync via REST upon WebSocket reconnection.
- **Receptionist Walk-In & Flagged Rescheduling:** Receptionists can search existing patients, quick-create walk-in patients, manage check-ins/consultations, and atomically cancel-and-rebook appointments flagged by doctor unavailability.
- **Doctor Unavailability Workflow:** When a doctor marks an unavailability range, active overlapping appointments are atomically flagged (`needsReschedule = true`), patients receive in-app notifications, and an audit entry is recorded.

---

## 4. Key Technical & Architectural Decisions
- **UTC Storage, `Asia/Dhaka` Computation:** All `DateTime` columns use `TIMESTAMPTZ` in UTC, while daily schedules, `queueDate`, and slot generation are computed in `Asia/Dhaka` (`+06:00`) to avoid midnight/timezone drift.
- **Pessimistic Doctor Row Locking (`SELECT ... FOR UPDATE`) + Partial Unique Indexes:** Both booking and unavailability transactions acquire a row-level lock on `Doctor` first to eliminate booking-vs-unavailability races. Active slot uniqueness, active serial uniqueness, and the "max 1 `IN_CONSULTATION` per doctor/day" rule are enforced by PostgreSQL partial unique indexes (`WHERE status <> 'CANCELLED'` and `WHERE status = 'IN_CONSULTATION'`).
- **Optimistic Conditional Status Transitions (`409 Conflict`):** Status updates require `currentStatus` and execute a conditional `updateMany` matching `{ id, status: currentStatus }`. Stale concurrent clicks fail deterministically with HTTP `409`.
- **Single-Transaction Atomicity:** Multi-step mutations (booking + audit log; unavailability + flagging + notifications + audit log; rebooking + cancel old + notification + audit log) commit inside one Prisma transaction; Socket.IO events emit only post-commit.
- **Security & Privacy:** JWT + RBAC middleware, `express-rate-limit` on `/api/auth/login`, strict doctor own-queue enforcement (`403` for other doctors), and anonymized queue payloads for patient callers.

---

## 5. Business Assumptions & Trade-Offs
- **Assumptions:** Appointments map to fixed-duration schedule slots (`15 min`); in-app notifications simulate SMS/email alerts; `branchName` is modeled on `Doctor` to support future branch filtering without over-complicating the core queue flow.
- **Trade-Offs:**
  - *Single Express + Socket.IO server* instead of microservices + Redis adapter: fast to build and deploy reliably in 3 hours; horizontal scaling later would simply require adding the `@socket.io/redis-adapter`.
  - *Partial unique indexes via raw SQL migration* alongside Prisma: preserves Prisma's type safety while gaining PostgreSQL's partial index guarantees so cancelled slots remain rebookable.

---

## 6. Known Limitations & Future Improvements
- **Render free-tier cold starts:** Initial request after idle may take ~30-50 seconds; handled gracefully on the client with Socket.IO reconnect + REST resync.
- **Future Improvements (Explicitly Scoped Out for V1):**
  - Diagnostic lab report lifecycle (`SAMPLE_COLLECTED` → `PENDING_REVIEW` → `APPROVED`) with PDF downloads.
  - Billing, partial payments, discounts, refunds, and automated financial reconciliation.
  - Multi-branch executive analytics dashboard.
  - External SMS/WhatsApp/Email notification gateway integration.
