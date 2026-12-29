import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { resetTestDatabase, seedTestFixtures } from './helpers';
import { createApp } from '../app';
import { prisma } from '../lib/prisma';

describe('Auth, Rate Limit, Patients & Doctors', () => {
  const app = createApp({ loginRateLimitMax: 3 });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('registers, logs in, and enforces login rate limit (429)', async () => {
    const regRes = await request(app).post('/api/auth/register').send({
      email: 'newpatient@test.local',
      password: 'password123',
      fullName: 'New Patient',
      phone: '01711112222',
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.user.role).toBe('PATIENT');

    for (let i = 0; i < 3; i += 1) {
      const badLogin = await request(app).post('/api/auth/login').send({
        email: 'newpatient@test.local',
        password: 'wrong-password',
      });
      expect(badLogin.status).toBe(401);
    }

    const limited = await request(app).post('/api/auth/login').send({
      email: 'newpatient@test.local',
      password: 'password123',
    });
    expect(limited.status).toBe(429);
  });

  it('allows receptionist to search and quick-create walk-in patients, and blocks patients (403)', async () => {
    await seedTestFixtures();

    const deskLogin = await request(createApp()).post('/api/auth/login').send({
      email: 'desk@test.local',
      password: 'password123',
    });
    const deskToken = deskLogin.body.token;

    const patientLogin = await request(createApp()).post('/api/auth/login').send({
      email: 'patienta@test.local',
      password: 'password123',
    });
    const patientToken = patientLogin.body.token;

    const forbiddenSearch = await request(app)
      .get('/api/patients?q=Patient')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(forbiddenSearch.status).toBe(403);

    const createRes = await request(app)
      .post('/api/patients')
      .set('Authorization', `Bearer ${deskToken}`)
      .send({ fullName: 'Walkin Kamal', phone: '01899998888' });
    expect(createRes.status).toBe(201);
    expect(createRes.body.patient.fullName).toBe('Walkin Kamal');

    const searchRes = await request(app)
      .get('/api/patients?q=Kamal')
      .set('Authorization', `Bearer ${deskToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.patients).toHaveLength(1);
    expect(searchRes.body.patients[0].phone).toBe('01899998888');

    const doctorsRes = await request(app)
      .get('/api/doctors?date=2026-12-30')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(doctorsRes.status).toBe(200);
    expect(doctorsRes.body.doctors).toHaveLength(2);
    expect(doctorsRes.body.doctors[0].slots[0].serialNumber).toBe(1);
    expect(doctorsRes.body.doctors[0].slots[0].label).toBe('09:00');
  });
});
