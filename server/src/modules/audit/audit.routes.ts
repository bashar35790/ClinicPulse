import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { requireAuth, requireRole } from '../../middleware/auth';
import { asyncHandler } from '../../middleware/error';

export function createAuditRouter() {
  const router = Router();
  router.use(requireAuth, requireRole('ADMIN'));

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const limit = Math.min(Number(req.query.limit || 50), 100);
      const logs = await prisma.auditLog.findMany({
        include: {
          actor: { select: { fullName: true, email: true, role: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
      res.json({ logs });
    })
  );

  return router;
}
