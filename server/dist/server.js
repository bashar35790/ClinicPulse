"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.io = void 0;
const http_1 = __importDefault(require("http"));
const socket_io_1 = require("socket.io");
const app_1 = require("./app");
const port = Number(process.env.PORT || 4000);
const app = (0, app_1.createApp)();
const server = http_1.default.createServer(app);
const allowedOrigin = process.env.CLIENT_URL || 'http://localhost:3000';
exports.io = new socket_io_1.Server(server, {
    cors: {
        origin: allowedOrigin.split(',').map((s) => s.trim()),
        credentials: true,
    },
});
exports.io.on('connection', (socket) => {
    socket.emit('connected', { id: socket.id });
});
server.listen(port, () => {
    console.log(`ClinicPulse server listening on port ${port}`);
});
