import 'dotenv/config';
import express from 'express';
import cors from 'cors';

export function createApp() {
  const app = express();
  const allowedOrigin = process.env.CLIENT_URL || 'http://localhost:3000';

  app.use(
    cors({
      origin: allowedOrigin.split(',').map((s) => s.trim()),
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

  return app;
}
