import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { swaggerDocument } from './lib/swagger';
import { errorHandler } from './middleware/error';
import { createAuthRouter } from './modules/auth/auth.routes';
import { createPatientsRouter } from './modules/patients/patients.routes';
import { createDoctorsRouter } from './modules/doctors/doctors.routes';
import { createAppointmentsRouter } from './modules/appointments/appointments.routes';
import { createNotificationsRouter } from './modules/notifications/notifications.routes';
import { createAuditRouter } from './modules/audit/audit.routes';

export interface AppOptions {
  loginRateLimitMax?: number;
}

export function createApp(options: AppOptions = {}) {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    cors({
      origin: env.clientUrl.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'clinicpulse-server',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
  app.use('/api/auth', createAuthRouter(options.loginRateLimitMax));
  app.use('/api/patients', createPatientsRouter());
  app.use('/api/doctors', createDoctorsRouter());
  app.use('/api/appointments', createAppointmentsRouter());
  app.use('/api/notifications', createNotificationsRouter());
  app.use('/api/audit-logs', createAuditRouter());

  app.use(errorHandler);

  return app;
}
