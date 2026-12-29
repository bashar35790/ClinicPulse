import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { resetTestDatabase, seedTestFixtures } from './helpers';
import { createApp } from '../app';
import { prisma } from '../lib/prisma';
import { dhakaDateTimeToUtc } from '../lib/time';

describe('Queue Access, Conditional Status Updates & Single Active Consultation', () => {
  const app = createApp();

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('restricts doctor to own queue, returns 409 on stale status, and enforces max 1 IN_CONSULTATION per day', async () => {
    const { doctor1, doctor2 } = await seedTestFixtures();

    const doc1Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'doc1@test.local', password: 'password123' })
    ).body.token;
    const deskToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'desk@test.local', password: 'password123' })
    ).body.token;
    const patientAToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'patienta@test.local', password: 'password123' })
    ).body.token;
    const patientBToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'patientb@test.local', password: 'password123' })
    ).body.token;
    const adminToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'admin@test.local', password: 'password123' })
    ).body.token;

    const otherQueue = await request(app)
      .get(`/api/appointments/queue?doctorId=${doctor2.id}&date=2026-12-30`)
      .set('Authorization', `Bearer ${doc1Token}`);
    expect(otherQueue.status).toBe(403);

    const appt1Res = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${patientAToken}`)
      .send({ doctorId: doctor1.id, slotStart: dhakaDateTimeToUtc('2026-12-30', '09:00').toISOString() });
    const appt2Res = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${patientBToken}`)
      .send({ doctorId: doctor1.id, slotStart: dhakaDateTimeToUtc('2026-12-30', '09:15').toISOString() });

    const appt1Id = appt1Res.body.appointment.id;
    const appt2Id = appt2Res.body.appointment.id;

    const [checkIn1, checkInStale] = await Promise.all([
      request(app)
        .patch(`/api/appointments/${appt1Id}/status`)
        .set('Authorization', `Bearer ${deskToken}`)
        .send({ currentStatus: 'BOOKED', status: 'CHECKED_IN' }),
      request(app)
        .patch(`/api/appointments/${appt1Id}/status`)
        .set('Authorization', `Bearer ${doc1Token}`)
        .send({ currentStatus: 'BOOKED', status: 'CHECKED_IN' }),
    ]);
    expect([checkIn1.status, checkInStale.status].sort((a, b) => a - b)).toEqual([200, 409]);

    const startConsult1 = await request(app)
      .patch(`/api/appointments/${appt1Id}/status`)
      .set('Authorization', `Bearer ${doc1Token}`)
      .send({ currentStatus: 'CHECKED_IN', status: 'IN_CONSULTATION' });
    expect(startConsult1.status).toBe(200);

    const startConsult2 = await request(app)
      .patch(`/api/appointments/${appt2Id}/status`)
      .set('Authorization', `Bearer ${doc1Token}`)
      .send({ currentStatus: 'BOOKED', status: 'IN_CONSULTATION' });
    expect(startConsult2.status).toBe(409);

    const auditBlocked = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${patientAToken}`);
    expect(auditBlocked.status).toBe(403);

    const auditAdmin = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditAdmin.status).toBe(200);
    expect(auditAdmin.body.logs.length).toBeGreaterThanOrEqual(4);
  });
});
