# ClinicPulse - Healthcare Appointment & Live Serial Queue

A full-stack healthcare appointment booking and real-time serial queue management application built for reliable clinic operations.

- **Live Frontend (Vercel):** https://clinic-pulse-fawn.vercel.app
- **Live Backend (Render):** https://clinicpulse-rf0t.onrender.com
- **Swagger API Docs:** https://clinicpulse-rf0t.onrender.com/api-docs

---

## Demo Credentials (Fictional Data)

Password for all demo accounts: `password123`

| Role             | Email                        | Notes                                                                            |
| ---------------- | ---------------------------- | -------------------------------------------------------------------------------- |
| **Patient**      | `ayesha@clinicpulse.demo`    | Book slots, track live serial & patients ahead, view unavailability alerts       |
| **Patient**      | `rafiq@clinicpulse.demo`     | Second patient account for concurrency/privacy verification                      |
| **Receptionist** | `desk@clinicpulse.demo`      | Walk-in patient search/quick-create, booking, queue control, flagged rebook      |
| **Doctor**       | `dr.rahman@clinicpulse.demo` | Own queue management (`IN_CONSULTATION` / `COMPLETED`) & unavailability flagging |
| **Admin**        | `admin@clinicpulse.demo`     | Doctor overview & system-wide audit logs                                         |

---

## Architecture & Tech Stack

- **Frontend (`/client`):** Next.js (App Router), TypeScript, Tailwind CSS, Socket.IO Client
- **Backend (`/server`):** Node.js, Express, TypeScript, Prisma ORM, Socket.IO, Zod, `express-rate-limit`, Swagger UI
- **Database:** PostgreSQL (Neon) with separate `main` and `test` branches

### Key Integrity Guarantees

- **UTC Storage / `Asia/Dhaka` Slots:** All timestamps (`TIMESTAMPTZ`) are stored in UTC; calendar dates (`queueDate`) and slot positions (`serialNumber`) are calculated in `Asia/Dhaka`.
- **No Double Booking & Race Safety:** Booking, rebooking, and unavailability transactions lock the `Doctor` row (`SELECT ... FOR UPDATE`) and enforce three partial unique indexes:
  1. `uniq_active_doctor_slot` on `("doctorId", "slotStart") WHERE status <> 'CANCELLED'`
  2. `uniq_active_doctor_day_serial` on `("doctorId", "queueDate", "serialNumber") WHERE status <> 'CANCELLED'`
  3. `uniq_active_consultation` on `("doctorId", "queueDate") WHERE status = 'IN_CONSULTATION'`
- **Optimistic Concurrency:** Status transitions require `currentStatus` and use a conditional update (`409 Conflict` if stale).
- **Row-Level Privacy:** Patients view only their own appointments and receive anonymized queue views; doctors can access only their own queue.

---

## Database Schema (Mermaid ERD)

```mermaid
erDiagram
    User ||--o| Doctor : "has profile"
    User ||--o{ Appointment : "books"
    User ||--o{ Notification : "receives"
    User ||--o{ AuditLog : "performs"
    User ||--o{ DoctorUnavailability : "creates"
    Doctor ||--o{ DoctorSchedule : "defines"
    Doctor ||--o{ DoctorUnavailability : "marks"
    Doctor ||--o{ Appointment : "serves"
    Appointment ||--o{ Notification : "triggers"

    User {
        uuid id PK
        string email UK
        string passwordHash
        string fullName
        string phone
        enum role
        datetime createdAt
    }

    Doctor {
        uuid id PK
        uuid userId FK
        string specialty
        string branchName
        int consultationMinutes
        boolean isActive
    }

    DoctorSchedule {
        uuid id PK
        uuid doctorId FK
        int dayOfWeek
        string startTime
        string endTime
    }

    DoctorUnavailability {
        uuid id PK
        uuid doctorId FK
        datetime startAt
        datetime endAt
        string reason
        uuid createdById FK
    }

    Appointment {
        uuid id PK
        uuid patientId FK
        uuid doctorId FK
        datetime slotStart
        date queueDate
        int serialNumber
        enum status
        boolean needsReschedule
        string reason
    }

    Notification {
        uuid id PK
        uuid userId FK
        uuid appointmentId FK
        string type
        string message
        boolean isRead
    }

    AuditLog {
        uuid id PK
        uuid actorId FK
        enum actorRole
        string action
        string entityType
        string entityId
        json metadata
    }
```

---

## Local Setup (No Docker)

### Prerequisites

- Node.js 20+ and npm
- Hosted Neon PostgreSQL database (`DATABASE_URL` and `TEST_DATABASE_URL`)

### 1. Backend (`/server`)

```bash
cd server
npm install
cp .env.example .env
# Fill in DATABASE_URL, TEST_DATABASE_URL, JWT_SECRET, CLIENT_URL in .env
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm run dev
```

Backend runs on `http://localhost:4000` (Swagger UI at `http://localhost:4000/api-docs`).

### 2. Frontend (`/client`)

```bash
cd client
npm install
cp .env.example .env.local
# Default NEXT_PUBLIC_API_URL=http://localhost:4000 and NEXT_PUBLIC_SOCKET_URL=http://localhost:4000
npm run dev
```

Frontend runs on `http://localhost:3000`.

---

## Running Automated Tests

Tests run via Vitest + Supertest against `TEST_DATABASE_URL` (separate Neon branch):

```bash
cd server
# Ensure migrations are deployed to TEST_DATABASE_URL first
npm test
```

Test coverage includes:

- `auth.test.ts`: Registration, login rate limiting (`429`), RBAC (`403`), and walk-in patient search/quick-create.
- `booking.test.ts`: Concurrent double-booking prevention (`201` vs `409`), slot-position `serialNumber`, cancelled slot rebooking, and patient privacy.
- `unavailability.test.ts`: Atomic doctor unavailability flagging, patient notifications, audit logging, and receptionist rebooking.
- `queue.test.ts`: Doctor own-queue restriction (`403`), conditional status concurrency (`409`), and single `IN_CONSULTATION` per doctor/day (`409`).
