export const swaggerDocument = {
  openapi: '3.0.0',
  info: {
    title: 'ClinicPulse API',
    version: '1.0.0',
    description:
      'Healthcare appointment booking, live serial queue (Asia/Dhaka slots, UTC storage), doctor unavailability, and audit logging API.',
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': {
      get: {
        summary: 'Health check',
        security: [],
        responses: { 200: { description: 'Service OK' } },
      },
    },
    '/api/auth/register': {
      post: {
        summary: 'Register a patient account',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password', 'fullName'],
                properties: {
                  email: { type: 'string' },
                  password: { type: 'string' },
                  fullName: { type: 'string' },
                  phone: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Registered' }, 409: { description: 'Email exists' } },
      },
    },
    '/api/auth/login': {
      post: {
        summary: 'Login (rate-limited)',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string' },
                  password: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'JWT token and user' },
          401: { description: 'Invalid credentials' },
          429: { description: 'Rate limit exceeded' },
        },
      },
    },
    '/api/auth/me': {
      get: {
        summary: 'Current authenticated user',
        responses: { 200: { description: 'User profile' } },
      },
    },
    '/api/patients': {
      get: {
        summary: 'Search patients (RECEPTIONIST, ADMIN)',
        parameters: [{ name: 'q', in: 'query', schema: { type: 'string' } }],
        responses: { 200: { description: 'Matching patients' } },
      },
      post: {
        summary: 'Quick-create walk-in patient (RECEPTIONIST, ADMIN)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['fullName', 'phone'],
                properties: {
                  fullName: { type: 'string' },
                  phone: { type: 'string' },
                  email: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Patient created' } },
      },
    },
    '/api/doctors': {
      get: {
        summary: 'List active doctors and open slots for an Asia/Dhaka date',
        parameters: [{ name: 'date', in: 'query', schema: { type: 'string', example: '2026-12-29' } }],
        responses: { 200: { description: 'Doctors and slots' } },
      },
      post: {
        summary: 'Create doctor (ADMIN)',
        responses: { 201: { description: 'Doctor created' } },
      },
    },
    '/api/doctors/{id}/schedule': {
      put: {
        summary: 'Update doctor weekly schedule (ADMIN)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Schedules updated' } },
      },
    },
    '/api/doctors/{id}/unavailability': {
      post: {
        summary: 'Mark doctor unavailable, flag appointments, notify patients (DOCTOR self, RECEPTIONIST, ADMIN)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['startAt', 'endAt', 'reason'],
                properties: {
                  startAt: { type: 'string', format: 'date-time' },
                  endAt: { type: 'string', format: 'date-time' },
                  reason: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Unavailability logged and affected bookings flagged' } },
      },
    },
    '/api/appointments': {
      post: {
        summary: 'Book an appointment slot (PATIENT self, RECEPTIONIST for patient)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['doctorId', 'slotStart'],
                properties: {
                  doctorId: { type: 'string' },
                  slotStart: { type: 'string', format: 'date-time' },
                  patientId: { type: 'string' },
                  reason: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Booked with slot-position serialNumber' },
          409: { description: 'Slot already booked or doctor unavailable' },
        },
      },
    },
    '/api/appointments/my': {
      get: {
        summary: 'Get patient own appointments and queue position (PATIENT)',
        responses: { 200: { description: 'Patient appointments' } },
      },
    },
    '/api/appointments/flagged': {
      get: {
        summary: 'List appointments flagged for rescheduling (RECEPTIONIST, ADMIN)',
        responses: { 200: { description: 'Flagged appointments' } },
      },
    },
    '/api/appointments/queue': {
      get: {
        summary: 'View doctor daily queue (DOCTOR own queue only, PATIENT masked)',
        parameters: [
          { name: 'doctorId', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'date', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 200: { description: 'Queue state' }, 403: { description: 'Forbidden' } },
      },
    },
    '/api/appointments/{id}/status': {
      patch: {
        summary: 'Conditional status update (409 on stale currentStatus or second IN_CONSULTATION)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['currentStatus', 'status'],
                properties: {
                  currentStatus: { type: 'string' },
                  status: { type: 'string' },
                  reason: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Updated' }, 409: { description: 'Stale state or active consultation exists' } },
      },
    },
    '/api/appointments/{id}/rebook': {
      post: {
        summary: 'Atomically cancel flagged appointment and book new slot (RECEPTIONIST)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 201: { description: 'Rebooked' }, 409: { description: 'Conflict' } },
      },
    },
    '/api/notifications': {
      get: {
        summary: 'List current user notifications',
        responses: { 200: { description: 'Notifications' } },
      },
    },
    '/api/notifications/{id}/read': {
      patch: {
        summary: 'Mark notification read',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Marked read' } },
      },
    },
    '/api/audit-logs': {
      get: {
        summary: 'View audit logs (ADMIN)',
        responses: { 200: { description: 'Audit logs' } },
      },
    },
  },
};
