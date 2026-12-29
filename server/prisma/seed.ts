import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('password123', 10);

  await prisma.user.upsert({
    where: { email: 'admin@clinicpulse.demo' },
    update: {},
    create: {
      email: 'admin@clinicpulse.demo',
      passwordHash,
      fullName: 'Farhana Yasmin',
      phone: '+8801700000001',
      role: 'ADMIN',
    },
  });

  await prisma.user.upsert({
    where: { email: 'desk@clinicpulse.demo' },
    update: {},
    create: {
      email: 'desk@clinicpulse.demo',
      passwordHash,
      fullName: 'Tanvir Ahmed',
      phone: '+8801700000002',
      role: 'RECEPTIONIST',
    },
  });

  const patients = [
    { email: 'ayesha@clinicpulse.demo', fullName: 'Ayesha Siddiqua', phone: '+8801711111101' },
    { email: 'rafiq@clinicpulse.demo', fullName: 'Rafiqul Islam', phone: '+8801711111102' },
  ];

  for (const p of patients) {
    await prisma.user.upsert({
      where: { email: p.email },
      update: {},
      create: {
        email: p.email,
        passwordHash,
        fullName: p.fullName,
        phone: p.phone,
        role: 'PATIENT',
      },
    });
  }

  const doctors = [
    {
      email: 'dr.rahman@clinicpulse.demo',
      fullName: 'Dr. Mahmudur Rahman',
      phone: '+8801722222201',
      specialty: 'Cardiology',
      branchName: 'Dhanmondi Branch',
      startTime: '09:00',
      endTime: '13:00',
    },
    {
      email: 'dr.karim@clinicpulse.demo',
      fullName: 'Dr. Nafisa Karim',
      phone: '+8801722222202',
      specialty: 'Internal Medicine',
      branchName: 'Banani Branch',
      startTime: '10:00',
      endTime: '14:00',
    },
    {
      email: 'dr.nusrat@clinicpulse.demo',
      fullName: 'Dr. Nusrat Jahan',
      phone: '+8801722222203',
      specialty: 'Pediatrics',
      branchName: 'Dhanmondi Branch',
      startTime: '15:00',
      endTime: '19:00',
    },
  ];

  for (const doc of doctors) {
    const user = await prisma.user.upsert({
      where: { email: doc.email },
      update: {},
      create: {
        email: doc.email,
        passwordHash,
        fullName: doc.fullName,
        phone: doc.phone,
        role: 'DOCTOR',
      },
    });

    const existingDoc = await prisma.doctor.findUnique({ where: { userId: user.id } });
    if (!existingDoc) {
      await prisma.doctor.create({
        data: {
          userId: user.id,
          specialty: doc.specialty,
          branchName: doc.branchName,
          consultationMinutes: 15,
          schedules: {
            create: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
              dayOfWeek,
              startTime: doc.startTime,
              endTime: doc.endTime,
            })),
          },
        },
      });
    }
  }

  console.log('Seed completed successfully');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
