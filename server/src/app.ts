import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import { errorHandler } from './middleware/error';
import { createAuthRouter } from './modules/auth/auth.routes';
import { createPatientsRouter } from './modules/patients/patients.routes';
import { createDoctorsRouter } from './modules/doctors/doctors.routes';

export interface AppOptions {
  loginRateLimitMax?: number;
}

export function createApp(options: AppOptions = {}) {
  const app = express();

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

  app.use('/api/auth', createAuthRouter(options.loginRateLimitMax));
  app.use('/api/patients', createPatientsRouter());
  app.use('/api/doctors', createDoctorsRouter());

  app.use(errorHandler);

  return app;
}
