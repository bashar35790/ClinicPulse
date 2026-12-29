import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { resetTestDatabase, seedTestFixtures } from './helpers';
import { createApp } from '../app';
import { prisma } from '../lib/prisma';
import { dhakaDateTimeToUtc } from '../lib/time';

describe('Concurrent Booking, Slot-Position Serials & Patient Privacy', () => {
  const app = createApp();

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('prevents concurrent double booking (one 201, one 409) and assigns slot-position serialNumber', async () => {
    const { doctor1 } = await seedTestFixtures();

    const loginA = await request(app)
      .post('/api/auth/login')
      .send({ email: 'patienta@test.local', password: 'password123' });
    const loginB = await request(app)
      .post('/api/auth/login')
      .send({ email: 'patientb@test.local', password: 'password123' });

    const tokenA = loginA.body.token;
    const tokenB = loginB.body.token;
    const secondSlotUtc = dhakaDateTimeToUtc('2026-12-30', '09:15').toISOString();

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/appointments')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ doctorId: doctor1.id, slotStart: secondSlotUtc, reason: 'Checkup' }),
      request(app)
        .post('/api/appointments')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ doctorId: doctor1.id, slotStart: secondSlotUtc, reason: 'Fever' }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const winner = resA.status === 201 ? resA : resB;
    expect(winner.body.appointment.serialNumber).toBe(2);

    const activeCount = await prisma.appointment.count({
      where: { doctorId: doctor1.id, slotStart: new Date(secondSlotUtc), status: { not: 'CANCELLED' } },
    });
    expect(activeCount).toBe(1);
  });

  it('allows rebooking a cancelled slot and enforces patient privacy on queue and cancellation', async () => {
    const { doctor1 } = await seedTestFixtures();

    const loginA = await request(app)
      .post('/api/auth/login')
      .send({ email: 'patienta@test.local', password: 'password123' });
    const loginB = await request(app)
      .post('/api/auth/login')
      .send({ email: 'patientb@test.local', password: 'password123' });

    const tokenA = loginA.body.token;
    const tokenB = loginB.body.token;
    const slotUtc = dhakaDateTimeToUtc('2026-12-30', '09:00').toISOString();

    const bookRes = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ doctorId: doctor1.id, slotStart: slotUtc });
    expect(bookRes.status).toBe(201);
    const apptId = bookRes.body.appointment.id;

    const queueForB = await request(app)
      .get(`/api/appointments/queue?doctorId=${doctor1.id}&date=2026-12-30`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(queueForB.status).toBe(200);
    expect(queueForB.body.queue[0].patientName).toBeNull();
    expect(queueForB.body.queue[0].isOwn).toBe(false);

    const cancelByB = await request(app)
      .patch(`/api/appointments/${apptId}/status`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ currentStatus: 'BOOKED', status: 'CANCELLED' });
    expect(cancelByB.status).toBe(403);

    const cancelByA = await request(app)
      .patch(`/api/appointments/${apptId}/status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ currentStatus: 'BOOKED', status: 'CANCELLED' });
    expect(cancelByA.status).toBe(200);

    const rebookByB = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ doctorId: doctor1.id, slotStart: slotUtc });
    expect(rebookByB.status).toBe(201);
    expect(rebookByB.body.appointment.serialNumber).toBe(1);
  });
});
