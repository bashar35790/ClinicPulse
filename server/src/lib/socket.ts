import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { env } from '../config/env';
import { verifyToken } from '../middleware/auth';

let ioInstance: SocketIOServer | null = null;

export function initSocket(server: http.Server): SocketIOServer {
  const allowedOrigins = env.clientUrl.split(',').map((s) => s.trim());

  const io = new SocketIOServer(server, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token
        : '';
    if (!token) {
      next(new Error('Authentication required'));
      return;
    }
    try {
      socket.data.user = verifyToken(token);
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    socket.join(`user:${user.id}`);

    socket.on('joinQueue', (payload: { doctorId?: string; date?: string }) => {
      if (!payload?.doctorId || !payload?.date) return;
      if (user.role === 'DOCTOR' && user.doctorId !== payload.doctorId) {
        socket.emit('queue:error', { error: 'Forbidden queue room' });
        return;
      }
      socket.join(`queue:${payload.doctorId}:${payload.date}`);
    });

    socket.on('leaveQueue', (payload: { doctorId?: string; date?: string }) => {
      if (!payload?.doctorId || !payload?.date) return;
      socket.leave(`queue:${payload.doctorId}:${payload.date}`);
    });
  });

  ioInstance = io;
  return io;
}

export function emitQueueUpdated(doctorId: string, date: string) {
  ioInstance?.to(`queue:${doctorId}:${date}`).emit('queue:updated', { doctorId, date });
}

export function emitUserNotification(
  userId: string,
  notification: { id: string; type: string; message: string; appointmentId: string | null; createdAt: Date }
) {
  ioInstance?.to(`user:${userId}`).emit('notification:new', notification);
}
