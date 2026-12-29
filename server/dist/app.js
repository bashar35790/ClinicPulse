"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
require("dotenv/config");
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
function createApp() {
    const app = (0, express_1.default)();
    const allowedOrigin = process.env.CLIENT_URL || 'http://localhost:3000';
    app.use((0, cors_1.default)({
        origin: allowedOrigin.split(',').map((s) => s.trim()),
        credentials: true,
    }));
    app.use(express_1.default.json());
    app.get('/health', (_req, res) => {
        res.status(200).json({
            status: 'ok',
            service: 'clinicpulse-server',
            timestamp: new Date().toISOString(),
        });
    });
    return app;
}
