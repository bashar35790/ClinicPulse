import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { createApp } from './app';

const port = Number(process.env.PORT || 4000);
const app = createApp();
const server = http.createServer(app);

const allowedOrigin = process.env.CLIENT_URL || 'http://localhost:3000';
export const io = new SocketIOServer(server, {
  cors: {
    origin: allowedOrigin.split(',').map((s) => s.trim()),
    credentials: true,
  },
});

io.on('connection', (socket) => {
  socket.emit('connected', { id: socket.id });
});

server.listen(port, () => {
  console.log(`ClinicPulse server listening on port ${port}`);
});
