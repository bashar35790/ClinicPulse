import { AppointmentStatus, Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { emitQueueUpdated, emitUserNotification } from '../../lib/socket';
import {
  formatUtcToDhakaTime,
  getDhakaDayOfWeek,
  getTodayDhakaDateString,
  parseDhakaDateToDbDate,
  resolveSlotInSchedule,
  toDhakaDateString,
} from '../../lib/time';
import { requireAuth, requireRole } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/error';
import { validateBody } from '../../middleware/validate';

const bookSchema = z.object({
  doctorId: z.string().uuid(),
  slotStart: z.string().datetime(),
  patientId: z.string().uuid().optional(),
  reason: z.string().max(250).trim().optional(),
});

const statusSchema = z.object({
  currentStatus: z.nativeEnum(AppointmentStatus),
  status: z.nativeEnum(AppointmentStatus),
  reason: z.string().max(250).trim().optional(),
});

const rebookSchema = z.object({
  doctorId: z.string().uuid().optional(),
  slotStart: z.string().datetime(),
  reason: z.string().max(250).trim().optional(),
});

const ALLOWED_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  BOOKED: ['CHECKED_IN', 'IN_CONSULTATION', 'CANCELLED', 'NO_SHOW'],
  CHECKED_IN: ['IN_CONSULTATION', 'CANCELLED', 'NO_SHOW'],
  IN_CONSULTATION: ['COMPLETED', 'NO_SHOW'],
  NO_SHOW: ['CHECKED_IN', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

async function createBookingInTx(
  tx: Prisma.TransactionClient,
  params: {
    doctorId: string;
    patientId: string;
    slotStart: Date;
    reason?: string;
    actorId: string;
    actorRole: 'PATIENT' | 'RECEPTIONIST' | 'DOCTOR' | 'ADMIN';
    auditAction: string;
  }
) {
  const locked = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "Doctor" WHERE id = ${params.doctorId} AND "isActive" = true FOR UPDATE
  `;
  if (locked.length === 0) {
    throw new AppError(404, 'Active doctor not found');
  }

  const doctor = await tx.doctor.findUnique({
    where: { id: params.doctorId },
    include: { schedules: true, user: { select: { fullName: true } } },
  });
  if (!doctor) {
    throw new AppError(404, 'Doctor not found');
  }

  const dateStr = toDhakaDateString(params.slotStart);
  const dayOfWeek = getDhakaDayOfWeek(dateStr);
  const schedule = doctor.schedules.find((s) => s.dayOfWeek === dayOfWeek);
  if (!schedule) {
    throw new AppError(400, 'Doctor has no schedule on this day');
  }

  const resolved = resolveSlotInSchedule(params.slotStart, schedule, doctor.consultationMinutes);
  if (!resolved) {
    throw new AppError(400, 'Slot does not match doctor schedule');
  }

  const overlappingUnavailability = await tx.doctorUnavailability.findFirst({
    where: {
      doctorId: params.doctorId,
      startAt: { lt: resolved.slotEnd },
      endAt: { gt: resolved.slotStart },
    },
  });
  if (overlappingUnavailability) {
    throw new AppError(409, `Doctor is unavailable: ${overlappingUnavailability.reason}`);
  }

  const appointment = await tx.appointment.create({
    data: {
      patientId: params.patientId,
      doctorId: params.doctorId,
      slotStart: resolved.slotStart,
      queueDate: resolved.queueDate,
      serialNumber: resolved.serialNumber,
      status: 'BOOKED',
      reason: params.reason ?? null,
    },
    include: {
      doctor: {
        select: {
          id: true,
          specialty: true,
          branchName: true,
          user: { select: { fullName: true } },
        },
      },
      patient: { select: { id: true, fullName: true, phone: true } },
    },
  });

  await tx.auditLog.create({
    data: {
      actorId: params.actorId,
      actorRole: params.actorRole,
      action: params.auditAction,
      entityType: 'Appointment',
      entityId: appointment.id,
      metadata: {
        doctorId: params.doctorId,
        patientId: params.patientId,
        queueDate: resolved.queueDateStr,
        serialNumber: resolved.serialNumber,
      },
    },
  });

  return { appointment, queueDateStr: resolved.queueDateStr, doctorName: doctor.user.fullName };
}

export function createAppointmentsRouter() {
  const router = Router();
  router.use(requireAuth);

  router.post(
    '/',
    requireRole('PATIENT', 'RECEPTIONIST'),
    validateBody(bookSchema),
    asyncHandler(async (req, res) => {
      const { doctorId, slotStart, patientId, reason } = req.body as z.infer<typeof bookSchema>;

      let targetPatientId = req.user!.id;
      if (req.user!.role === 'RECEPTIONIST') {
        if (!patientId) {
          throw new AppError(400, 'patientId is required when receptionist books');
        }
        const patient = await prisma.user.findUnique({ where: { id: patientId } });
        if (!patient || patient.role !== 'PATIENT') {
          throw new AppError(404, 'Patient not found');
        }
        targetPatientId = patientId;
      } else if (patientId && patientId !== req.user!.id) {
        throw new AppError(403, 'Patients can only book for themselves');
      }

      const result = await prisma.$transaction(
        (tx) =>
          createBookingInTx(tx, {
            doctorId,
            patientId: targetPatientId,
            slotStart: new Date(slotStart),
            reason,
            actorId: req.user!.id,
            actorRole: req.user!.role,
            auditAction: 'APPOINTMENT_BOOKED',
          }),
        { maxWait: 10000, timeout: 20000 }
      );

      emitQueueUpdated(doctorId, result.queueDateStr);
      res.status(201).json({ appointment: result.appointment });
    })
  );

  router.get(
    '/my',
    requireRole('PATIENT'),
    asyncHandler(async (req, res) => {
      const appointments = await prisma.appointment.findMany({
        where: { patientId: req.user!.id },
        include: {
          doctor: {
            select: {
              id: true,
              specialty: true,
              branchName: true,
              user: { select: { fullName: true } },
            },
          },
        },
        orderBy: [{ slotStart: 'desc' }],
        take: 30,
      });

      const activePairs = new Map<string, { doctorId: string; queueDate: Date }>();
      for (const appt of appointments) {
        if (appt.status === 'BOOKED' || appt.status === 'CHECKED_IN' || appt.status === 'IN_CONSULTATION') {
          const key = `${appt.doctorId}:${appt.queueDate.toISOString()}`;
          activePairs.set(key, { doctorId: appt.doctorId, queueDate: appt.queueDate });
        }
      }

      const queueStats = new Map<string, { servingSerial: number | null; waitingSerials: number[] }>();
      for (const [key, pair] of activePairs.entries()) {
        const dayRows = await prisma.appointment.findMany({
          where: {
            doctorId: pair.doctorId,
            queueDate: pair.queueDate,
            status: { in: ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION'] },
          },
          select: { serialNumber: true, status: true },
        });
        const serving = dayRows.find((r) => r.status === 'IN_CONSULTATION')?.serialNumber ?? null;
        const waitingSerials = dayRows
          .filter((r) => r.status === 'BOOKED' || r.status === 'CHECKED_IN')
          .map((r) => r.serialNumber);
        queueStats.set(key, { servingSerial: serving, waitingSerials });
      }

      const enriched = appointments.map((appt) => {
        const key = `${appt.doctorId}:${appt.queueDate.toISOString()}`;
        const stats = queueStats.get(key);
        const patientsAhead =
          stats && (appt.status === 'BOOKED' || appt.status === 'CHECKED_IN')
            ? stats.waitingSerials.filter((s) => s < appt.serialNumber).length
            : 0;

        return {
          ...appt,
          queueDate: appt.queueDate.toISOString().slice(0, 10),
          dhakaTime: formatUtcToDhakaTime(appt.slotStart),
          currentlyServingSerial: stats?.servingSerial ?? null,
          patientsAhead,
        };
      });

      res.json({ appointments: enriched });
    })
  );

  router.get(
    '/flagged',
    requireRole('RECEPTIONIST', 'ADMIN'),
    asyncHandler(async (_req, res) => {
      const appointments = await prisma.appointment.findMany({
        where: {
          needsReschedule: true,
          status: { notIn: ['CANCELLED', 'COMPLETED'] },
        },
        include: {
          patient: { select: { id: true, fullName: true, phone: true, email: true } },
          doctor: {
            select: {
              id: true,
              specialty: true,
              branchName: true,
              user: { select: { fullName: true } },
            },
          },
        },
        orderBy: { slotStart: 'asc' },
      });

      res.json({
        appointments: appointments.map((a) => ({
          ...a,
          queueDate: a.queueDate.toISOString().slice(0, 10),
          dhakaTime: formatUtcToDhakaTime(a.slotStart),
        })),
      });
    })
  );

  router.get(
    '/queue',
    asyncHandler(async (req, res) => {
      const doctorId = String(req.query.doctorId || '').trim();
      if (!doctorId) {
        throw new AppError(400, 'doctorId query parameter is required');
      }

      if (req.user!.role === 'DOCTOR' && req.user!.doctorId !== doctorId) {
        throw new AppError(403, 'Doctors can only access their own queue');
      }

      const dateStr = String(req.query.date || getTodayDhakaDateString());
      let queueDate: Date;
      try {
        queueDate = parseDhakaDateToDbDate(dateStr);
      } catch {
        throw new AppError(400, 'Invalid date query parameter; expected YYYY-MM-DD');
      }

      const appointments = await prisma.appointment.findMany({
        where: {
          doctorId,
          queueDate,
          status: { not: 'CANCELLED' },
        },
        include: {
          patient: { select: { id: true, fullName: true, phone: true } },
        },
        orderBy: { serialNumber: 'asc' },
      });

      const serving = appointments.find((a) => a.status === 'IN_CONSULTATION');
      const waitingCount = appointments.filter(
        (a) => a.status === 'BOOKED' || a.status === 'CHECKED_IN'
      ).length;

      const isPatientCaller = req.user!.role === 'PATIENT';
      const queue = appointments.map((a) => {
        const isOwn = a.patientId === req.user!.id;
        return {
          id: isPatientCaller && !isOwn ? undefined : a.id,
          serialNumber: a.serialNumber,
          slotStart: a.slotStart.toISOString(),
          dhakaTime: formatUtcToDhakaTime(a.slotStart),
          status: a.status,
          needsReschedule: a.needsReschedule,
          isOwn,
          patientName: isPatientCaller && !isOwn ? null : a.patient.fullName,
          patientPhone: isPatientCaller ? null : a.patient.phone,
        };
      });

      res.json({
        doctorId,
        date: dateStr,
        timezone: 'Asia/Dhaka',
        currentlyServingSerial: serving?.serialNumber ?? null,
        waitingCount,
        queue,
      });
    })
  );

  router.patch(
    '/:id/status',
    requireRole('PATIENT', 'RECEPTIONIST', 'DOCTOR'),
    validateBody(statusSchema),
    asyncHandler(async (req, res) => {
      const id = String(req.params.id);
      const { currentStatus, status, reason } = req.body as z.infer<typeof statusSchema>;

      const existing = await prisma.appointment.findUnique({ where: { id } });
      if (!existing) {
        throw new AppError(404, 'Appointment not found');
      }

      if (req.user!.role === 'PATIENT') {
        if (existing.patientId !== req.user!.id) {
          throw new AppError(403, 'Cannot modify another patient appointment');
        }
        if (status !== 'CANCELLED') {
          throw new AppError(403, 'Patients can only cancel their own appointments');
        }
      }

      if (req.user!.role === 'DOCTOR' && existing.doctorId !== req.user!.doctorId) {
        throw new AppError(403, 'Doctors can only update appointments in their own queue');
      }

      if (!ALLOWED_TRANSITIONS[currentStatus].includes(status)) {
        throw new AppError(400, `Invalid transition from ${currentStatus} to ${status}`);
      }

      const updated = await prisma.$transaction(
        async (tx) => {
          const result = await tx.appointment.updateMany({
            where: { id, status: currentStatus },
            data: {
              status,
              ...(status === 'CANCELLED' ? { needsReschedule: false } : {}),
            },
          });

          if (result.count === 0) {
            throw new AppError(409, 'Appointment status changed concurrently; refresh and retry');
          }

          await tx.auditLog.create({
            data: {
              actorId: req.user!.id,
              actorRole: req.user!.role,
              action: 'APPOINTMENT_STATUS_UPDATED',
              entityType: 'Appointment',
              entityId: id,
              metadata: { from: currentStatus, to: status, reason: reason ?? null },
            },
          });

          return tx.appointment.findUniqueOrThrow({ where: { id } });
        },
        { maxWait: 10000, timeout: 20000 }
      );

      const queueDateStr = toDhakaDateString(updated.slotStart);
      emitQueueUpdated(updated.doctorId, queueDateStr);
      res.json({ appointment: updated });
    })
  );

  router.post(
    '/:id/rebook',
    requireRole('RECEPTIONIST'),
    validateBody(rebookSchema),
    asyncHandler(async (req, res) => {
      const id = String(req.params.id);
      const { doctorId, slotStart, reason } = req.body as z.infer<typeof rebookSchema>;

      const result = await prisma.$transaction(
        async (tx) => {
          const existing = await tx.appointment.findUnique({ where: { id } });
          if (!existing) {
            throw new AppError(404, 'Appointment not found');
          }
          if (existing.status === 'CANCELLED' || existing.status === 'COMPLETED') {
            throw new AppError(409, 'Cannot rebook a cancelled or completed appointment');
          }

          const cancelled = await tx.appointment.updateMany({
            where: { id, status: existing.status },
            data: { status: 'CANCELLED', needsReschedule: false },
          });
          if (cancelled.count === 0) {
            throw new AppError(409, 'Appointment modified concurrently; retry');
          }

          const targetDoctorId = doctorId ?? existing.doctorId;
          const booked = await createBookingInTx(tx, {
            doctorId: targetDoctorId,
            patientId: existing.patientId,
            slotStart: new Date(slotStart),
            reason: reason ?? existing.reason ?? undefined,
            actorId: req.user!.id,
            actorRole: req.user!.role,
            auditAction: 'APPOINTMENT_REBOOKED',
          });

          const notification = await tx.notification.create({
            data: {
              userId: existing.patientId,
              appointmentId: booked.appointment.id,
              type: 'APPOINTMENT_REBOOKED',
              message: `Your appointment was rebooked with ${booked.doctorName} on ${booked.queueDateStr} at ${formatUtcToDhakaTime(booked.appointment.slotStart)} (Serial #${booked.appointment.serialNumber}).`,
            },
          });

          return {
            oldDoctorId: existing.doctorId,
            oldDateStr: toDhakaDateString(existing.slotStart),
            newAppointment: booked.appointment,
            newDateStr: booked.queueDateStr,
            notification,
          };
        },
        { maxWait: 10000, timeout: 20000 }
      );

      emitQueueUpdated(result.oldDoctorId, result.oldDateStr);
      emitQueueUpdated(result.newAppointment.doctorId, result.newDateStr);
      emitUserNotification(result.notification.userId, result.notification);

      res.status(201).json({ appointment: result.newAppointment });
    })
  );

  return router;
}
