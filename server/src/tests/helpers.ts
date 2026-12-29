import dotenv from 'dotenv';

dotenv.config();

if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}

import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma';

export async function resetTestDatabase() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "AuditLog", "Notification", "Appointment", "DoctorUnavailability", "DoctorSchedule", "Doctor", "User" RESTART IDENTITY CASCADE'
  );
}

export async function seedTestFixtures() {
  const passwordHash = await bcrypt.hash('password123', 6);

  const admin = await prisma.user.create({
    data: {
      email: 'admin@test.local',
      passwordHash,
      fullName: 'Test Admin',
      role: 'ADMIN',
    },
  });

  const receptionist = await prisma.user.create({
    data: {
      email: 'desk@test.local',
      passwordHash,
      fullName: 'Test Receptionist',
      role: 'RECEPTIONIST',
    },
  });

  const patientA = await prisma.user.create({
    data: {
      email: 'patienta@test.local',
      passwordHash,
      fullName: 'Patient A',
      phone: '01700000011',
      role: 'PATIENT',
    },
  });

  const patientB = await prisma.user.create({
    data: {
      email: 'patientb@test.local',
      passwordHash,
      fullName: 'Patient B',
      phone: '01700000012',
      role: 'PATIENT',
    },
  });

  const doctorUser1 = await prisma.user.create({
    data: {
      email: 'doc1@test.local',
      passwordHash,
      fullName: 'Dr. One',
      role: 'DOCTOR',
    },
  });

  const doctor1 = await prisma.doctor.create({
    data: {
      userId: doctorUser1.id,
      specialty: 'Cardiology',
      branchName: 'Main',
      consultationMinutes: 15,
      schedules: {
        create: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
          dayOfWeek,
          startTime: '09:00',
          endTime: '12:00',
        })),
      },
    },
  });

  const doctorUser2 = await prisma.user.create({
    data: {
      email: 'doc2@test.local',
      passwordHash,
      fullName: 'Dr. Two',
      role: 'DOCTOR',
    },
  });

  const doctor2 = await prisma.doctor.create({
    data: {
      userId: doctorUser2.id,
      specialty: 'Medicine',
      branchName: 'Banani',
      consultationMinutes: 15,
      schedules: {
        create: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
          dayOfWeek,
          startTime: '10:00',
          endTime: '13:00',
        })),
      },
    },
  });

  return { admin, receptionist, patientA, patientB, doctorUser1, doctor1, doctorUser2, doctor2 };
}
