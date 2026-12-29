import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { requireAuth, signToken } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/error';
import { validateBody } from '../../middleware/validate';

const registerSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
  password: z.string().min(6).max(100),
  fullName: z.string().min(2).max(100).trim(),
  phone: z.string().min(5).max(30).trim().optional(),
});

const loginSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
  password: z.string().min(1),
});

export function createAuthRouter(loginRateLimitMax = 10) {
  const router = Router();

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: loginRateLimitMax,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many login attempts, please try again later.' },
  });

  router.post(
    '/register',
    validateBody(registerSchema),
    asyncHandler(async (req, res) => {
      const { email, password, fullName, phone } = req.body;
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        throw new AppError(409, 'Email already registered');
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const user = await prisma.user.create({
        data: { email, passwordHash, fullName, phone: phone ?? null, role: 'PATIENT' },
      });

      const authUser = {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        doctorId: null,
      };

      res.status(201).json({ token: signToken(authUser), user: authUser });
    })
  );

  router.post(
    '/login',
    loginLimiter,
    validateBody(loginSchema),
    asyncHandler(async (req, res) => {
      const { email, password } = req.body;
      const user = await prisma.user.findUnique({
        where: { email },
        include: { doctorProfile: { select: { id: true } } },
      });

      if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
        throw new AppError(401, 'Invalid email or password');
      }

      const authUser = {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        doctorId: user.doctorProfile?.id ?? null,
      };

      res.json({ token: signToken(authUser), user: authUser });
    })
  );

  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = await prisma.user.findUnique({
        where: { id: req.user!.id },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          role: true,
          doctorProfile: { select: { id: true, specialty: true, branchName: true } },
        },
      });
      if (!user) {
        throw new AppError(404, 'User not found');
      }
      res.json({
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          phone: user.phone,
          role: user.role,
          doctorId: user.doctorProfile?.id ?? null,
          doctorProfile: user.doctorProfile,
        },
      });
    })
  );

  return router;
}
