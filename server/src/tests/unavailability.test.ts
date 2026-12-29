import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { resetTestDatabase, seedTestFixtures } from './helpers';
import { createApp } from '../app';
import { prisma } from '../lib/prisma';
import { dhakaDateTimeToUtc } from '../lib/time';

describe('Doctor Unavailability, Notifications & Flagged Rebooking', () => {
  const app = createApp();

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('flags affected appointments, creates notifications & audit logs atomically, and allows receptionist rebook', async () => {
    const { doctor1, doctor2 } = await seedTestFixtures();

    const doc1Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'doc1@test.local', password: 'password123' })
    ).body.token;
    const doc2Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'doc2@test.local', password: 'password123' })
    ).body.token;
    const patientToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'patienta@test.local', password: 'password123' })
    ).body.token;
    const deskToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'desk@test.local', password: 'password123' })
    ).body.token;

    const slot1 = dhakaDateTimeToUtc('2026-12-30', '09:30').toISOString();
    const bookRes = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ doctorId: doctor1.id, slotStart: slot1 });
    expect(bookRes.status).toBe(201);
    const oldApptId = bookRes.body.appointment.id;

    const forbiddenUnavail = await request(app)
      .post(`/api/doctors/${doctor1.id}/unavailability`)
      .set('Authorization', `Bearer ${doc2Token}`)
      .send({
        startAt: dhakaDateTimeToUtc('2026-12-30', '09:00').toISOString(),
        endAt: dhakaDateTimeToUtc('2026-12-30', '10:30').toISOString(),
        reason: 'Emergency OT',
      });
    expect(forbiddenUnavail.status).toBe(403);

    const unavailRes = await request(app)
      .post(`/api/doctors/${doctor1.id}/unavailability`)
      .set('Authorization', `Bearer ${doc1Token}`)
      .send({
        startAt: dhakaDateTimeToUtc('2026-12-30', '09:00').toISOString(),
        endAt: dhakaDateTimeToUtc('2026-12-30', '10:30').toISOString(),
        reason: 'Emergency OT',
      });
    expect(unavailRes.status).toBe(201);
    expect(unavailRes.body.flaggedCount).toBe(1);

    const notesRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(notesRes.status).toBe(200);
    expect(notesRes.body.notifications).toHaveLength(1);
    expect(notesRes.body.notifications[0].type).toBe('DOCTOR_UNAVAILABLE');

    const flaggedRes = await request(app)
      .get('/api/appointments/flagged')
      .set('Authorization', `Bearer ${deskToken}`);
    expect(flaggedRes.status).toBe(200);
    expect(flaggedRes.body.appointments).toHaveLength(1);
    expect(flaggedRes.body.appointments[0].id).toBe(oldApptId);

    const newSlot = dhakaDateTimeToUtc('2026-12-30', '10:15').toISOString();
    const rebookRes = await request(app)
      .post(`/api/appointments/${oldApptId}/rebook`)
      .set('Authorization', `Bearer ${deskToken}`)
      .send({ doctorId: doctor2.id, slotStart: newSlot });
    expect(rebookRes.status).toBe(201);
    expect(rebookRes.body.appointment.doctorId).toBe(doctor2.id);
    expect(rebookRes.body.appointment.serialNumber).toBe(2);

    const oldRow = await prisma.appointment.findUniqueOrThrow({ where: { id: oldApptId } });
    expect(oldRow.status).toBe('CANCELLED');
    expect(oldRow.needsReschedule).toBe(false);
  });
});
