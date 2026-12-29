import crypto from 'crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { requireAuth, requireRole } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/error';
import { validateBody } from '../../middleware/validate';

const quickCreatePatientSchema = z.object({
  fullName: z.string().min(2).max(100).trim(),
  phone: z.string().min(5).max(30).trim(),
  email: z.string().email().toLowerCase().trim().optional(),
});

export function createPatientsRouter() {
  const router = Router();
  router.use(requireAuth, requireRole('RECEPTIONIST', 'ADMIN'));

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const q = String(req.query.q || '').trim();
      const patients = await prisma.user.findMany({
        where: {
          role: 'PATIENT',
          ...(q
            ? {
                OR: [
                  { fullName: { contains: q, mode: 'insensitive' } },
                  { email: { contains: q, mode: 'insensitive' } },
                  { phone: { contains: q, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
      });

      res.json({ patients });
    })
  );

  router.post(
    '/',
    validateBody(quickCreatePatientSchema),
    asyncHandler(async (req, res) => {
      const { fullName, phone, email } = req.body;
      const resolvedEmail =
        email || `walkin.${crypto.randomUUID().slice(0, 8)}@clinicpulse.local`;

      const existing = await prisma.user.findUnique({ where: { email: resolvedEmail } });
      if (existing) {
        throw new AppError(409, 'A user with this email already exists');
      }

      const passwordHash = await bcrypt.hash(crypto.randomUUID(), 10);

      const patient = await prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            fullName,
            phone,
            email: resolvedEmail,
            passwordHash,
            role: 'PATIENT',
          },
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            createdAt: true,
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: 'PATIENT_QUICK_CREATED',
            entityType: 'User',
            entityId: created.id,
            metadata: { fullName, phone },
          },
        });

        return created;
      });

      res.status(201).json({ patient });
    })
  );

  return router;
}
