import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { emitQueueUpdated, emitUserNotification } from '../../lib/socket';
import {
  dhakaDateTimeToUtc,
  formatUtcToDhakaTime,
  generateDaySlots,
  getDhakaDayOfWeek,
  getTodayDhakaDateString,
  parseDhakaDateToDbDate,
  toDhakaDateString,
} from '../../lib/time';
import { requireAuth, requireRole } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/error';
import { validateBody } from '../../middleware/validate';

const createDoctorSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
  password: z.string().min(6).max(100),
  fullName: z.string().min(2).max(100).trim(),
  phone: z.string().min(5).max(30).trim().optional(),
  specialty: z.string().min(2).max(100).trim(),
  branchName: z.string().min(2).max(100).trim(),
  consultationMinutes: z.number().int().min(5).max(60).default(15),
  schedules: z
    .array(
      z.object({
        dayOfWeek: z.number().int().min(0).max(6),
        startTime: z.string().regex(/^\d{2}:\d{2}$/),
        endTime: z.string().regex(/^\d{2}:\d{2}$/),
      })
    )
    .optional(),
});

const updateScheduleSchema = z.object({
  schedules: z
    .array(
      z.object({
        dayOfWeek: z.number().int().min(0).max(6),
        startTime: z.string().regex(/^\d{2}:\d{2}$/),
        endTime: z.string().regex(/^\d{2}:\d{2}$/),
      })
    )
    .min(1),
});

const unavailabilitySchema = z.object({
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  reason: z.string().min(2).max(250).trim(),
});

export function createDoctorsRouter() {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const dateStr = String(req.query.date || getTodayDhakaDateString());
      let queueDate: Date;
      let dayOfWeek: number;
      try {
        queueDate = parseDhakaDateToDbDate(dateStr);
        dayOfWeek = getDhakaDayOfWeek(dateStr);
      } catch {
        throw new AppError(400, 'Invalid date query parameter; expected YYYY-MM-DD');
      }

      const dayStartUtc = dhakaDateTimeToUtc(dateStr, '00:00');
      const dayEndUtc = new Date(dayStartUtc.getTime() + 24 * 60 * 60 * 1000);

      const doctors = await prisma.doctor.findMany({
        where: { isActive: true },
        include: {
          user: { select: { fullName: true, email: true } },
          schedules: { where: { dayOfWeek } },
          appointments: {
            where: {
              queueDate,
              status: { not: 'CANCELLED' },
            },
            select: { slotStart: true, serialNumber: true },
          },
          unavailabilities: {
            where: {
              startAt: { lt: dayEndUtc },
              endAt: { gt: dayStartUtc },
            },
            select: { id: true, startAt: true, endAt: true, reason: true },
          },
        },
        orderBy: { user: { fullName: 'asc' } },
      });

      const result = doctors.map((doc) => {
        const schedule = doc.schedules[0] ?? null;
        const bookedMs = new Set(doc.appointments.map((a) => a.slotStart.getTime()));
        const rawSlots = schedule
          ? generateDaySlots(dateStr, schedule, doc.consultationMinutes)
          : [];

        const slots = rawSlots.map((slot) => {
          const isBooked = bookedMs.has(slot.slotStart.getTime());
          const isUnavailable = doc.unavailabilities.some(
            (u) => slot.slotStart < u.endAt && slot.slotEnd > u.startAt
          );
          return {
            serialNumber: slot.serialNumber,
            slotStart: slot.slotStart.toISOString(),
            slotEnd: slot.slotEnd.toISOString(),
            label: slot.label,
            isBooked,
            isUnavailable,
            isAvailable: !isBooked && !isUnavailable,
          };
        });

        return {
          id: doc.id,
          fullName: doc.user.fullName,
          specialty: doc.specialty,
          branchName: doc.branchName,
          consultationMinutes: doc.consultationMinutes,
          date: dateStr,
          schedule: schedule
            ? {
                dayOfWeek: schedule.dayOfWeek,
                startTime: schedule.startTime,
                endTime: schedule.endTime,
              }
            : null,
          unavailabilities: doc.unavailabilities,
          slots,
        };
      });

      res.json({ date: dateStr, timezone: 'Asia/Dhaka', doctors: result });
    })
  );

  router.post(
    '/',
    requireRole('ADMIN'),
    validateBody(createDoctorSchema),
    asyncHandler(async (req, res) => {
      const {
        email,
        password,
        fullName,
        phone,
        specialty,
        branchName,
        consultationMinutes,
        schedules,
      } = req.body;

      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        throw new AppError(409, 'Email already registered');
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const defaultSchedules =
        schedules && schedules.length > 0
          ? schedules
          : [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
              dayOfWeek,
              startTime: '09:00',
              endTime: '13:00',
            }));

      const doctor = await prisma.$transaction(
        async (tx) => {
          const user = await tx.user.create({
            data: {
              email,
              passwordHash,
              fullName,
              phone: phone ?? null,
              role: 'DOCTOR',
            },
          });

          const createdDoctor = await tx.doctor.create({
            data: {
              userId: user.id,
              specialty,
              branchName,
              consultationMinutes,
              schedules: { create: defaultSchedules },
            },
            include: {
              user: { select: { id: true, email: true, fullName: true } },
              schedules: true,
            },
          });

          await tx.auditLog.create({
            data: {
              actorId: req.user!.id,
              actorRole: req.user!.role,
              action: 'DOCTOR_CREATED',
              entityType: 'Doctor',
              entityId: createdDoctor.id,
              metadata: { fullName, specialty, branchName },
            },
          });

          return createdDoctor;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      res.status(201).json({ doctor });
    })
  );

  router.put(
    '/:id/schedule',
    requireRole('ADMIN'),
    validateBody(updateScheduleSchema),
    asyncHandler(async (req, res) => {
      const doctorId = String(req.params.id);
      const { schedules } = req.body as z.infer<typeof updateScheduleSchema>;

      for (const s of schedules) {
        if (s.endTime <= s.startTime) {
          throw new AppError(400, 'Schedule endTime must be after startTime');
        }
      }

      const doctor = await prisma.doctor.findUnique({ where: { id: doctorId } });
      if (!doctor) {
        throw new AppError(404, 'Doctor not found');
      }

      const updated = await prisma.$transaction(
        async (tx) => {
          await tx.doctorSchedule.deleteMany({ where: { doctorId } });
          await tx.doctorSchedule.createMany({
            data: schedules.map((s) => ({
              doctorId,
              dayOfWeek: s.dayOfWeek,
              startTime: s.startTime,
              endTime: s.endTime,
            })),
          });

          await tx.auditLog.create({
            data: {
              actorId: req.user!.id,
              actorRole: req.user!.role,
              action: 'DOCTOR_SCHEDULE_UPDATED',
              entityType: 'Doctor',
              entityId: doctorId,
              metadata: { schedules },
            },
          });

          return tx.doctorSchedule.findMany({
            where: { doctorId },
            orderBy: { dayOfWeek: 'asc' },
          });
        },
        { maxWait: 10000, timeout: 20000 }
      );

      res.json({ doctorId, schedules: updated });
    })
  );

  router.post(
    '/:id/unavailability',
    requireRole('DOCTOR', 'RECEPTIONIST', 'ADMIN'),
    validateBody(unavailabilitySchema),
    asyncHandler(async (req, res) => {
      const doctorId = String(req.params.id);
      const { startAt, endAt, reason } = req.body as z.infer<typeof unavailabilitySchema>;

      if (req.user!.role === 'DOCTOR' && req.user!.doctorId !== doctorId) {
        throw new AppError(403, 'Doctors can only mark their own unavailability');
      }

      const startDate = new Date(startAt);
      const endDate = new Date(endAt);
      if (endDate <= startDate) {
        throw new AppError(400, 'endAt must be after startAt');
      }

      const txResult = await prisma.$transaction(
        async (tx) => {
          const locked = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM "Doctor" WHERE id = ${doctorId} FOR UPDATE
          `;
          if (locked.length === 0) {
            throw new AppError(404, 'Doctor not found');
          }

          const doctor = await tx.doctor.findUniqueOrThrow({
            where: { id: doctorId },
            include: { user: { select: { fullName: true } } },
          });

          const unavailability = await tx.doctorUnavailability.create({
            data: {
              doctorId,
              startAt: startDate,
              endAt: endDate,
              reason,
              createdById: req.user!.id,
            },
          });

          const affected = await tx.appointment.findMany({
            where: {
              doctorId,
              slotStart: { gte: startDate, lt: endDate },
              status: { in: ['BOOKED', 'CHECKED_IN'] },
            },
          });

          if (affected.length > 0) {
            await tx.appointment.updateMany({
              where: { id: { in: affected.map((a) => a.id) } },
              data: { needsReschedule: true },
            });
          }

          const notifications = [];
          for (const appt of affected) {
            const dateStr = toDhakaDateString(appt.slotStart);
            const timeStr = formatUtcToDhakaTime(appt.slotStart);
            const note = await tx.notification.create({
              data: {
                userId: appt.patientId,
                appointmentId: appt.id,
                type: 'DOCTOR_UNAVAILABLE',
                message: `${doctor.user.fullName} is unavailable on ${dateStr} (${timeStr} Dhaka). Reason: ${reason}. Please contact reception or cancel/rebook.`,
              },
            });
            notifications.push(note);
          }

          await tx.auditLog.create({
            data: {
              actorId: req.user!.id,
              actorRole: req.user!.role,
              action: 'DOCTOR_UNAVAILABILITY_CREATED',
              entityType: 'DoctorUnavailability',
              entityId: unavailability.id,
              metadata: {
                doctorId,
                startAt,
                endAt,
                reason,
                flaggedAppointments: affected.length,
              },
            },
          });

          return {
            unavailability,
            flaggedCount: affected.length,
            affectedDates: Array.from(new Set(affected.map((a) => toDhakaDateString(a.slotStart)))),
            notifications,
          };
        },
        { maxWait: 10000, timeout: 20000 }
      );

      for (const d of txResult.affectedDates) {
        emitQueueUpdated(doctorId, d);
      }
      for (const n of txResult.notifications) {
        emitUserNotification(n.userId, n);
      }

      res.status(201).json({
        unavailability: txResult.unavailability,
        flaggedCount: txResult.flaggedCount,
      });
    })
  );

  return router;
}
