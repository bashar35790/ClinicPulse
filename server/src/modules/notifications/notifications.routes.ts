import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { requireAuth } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../middleware/error';

export function createNotificationsRouter() {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const notifications = await prisma.notification.findMany({
        where: { userId: req.user!.id },
        orderBy: { createdAt: 'desc' },
        take: 30,
      });
      res.json({ notifications });
    })
  );

  router.patch(
    '/:id/read',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id);
      const updated = await prisma.notification.updateMany({
        where: { id, userId: req.user!.id },
        data: { isRead: true },
      });
      if (updated.count === 0) {
        throw new AppError(404, 'Notification not found');
      }
      res.json({ id, isRead: true });
    })
  );

  return router;
}
