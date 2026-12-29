"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
require("dotenv/config");
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const swagger_ui_express_1 = __importDefault(require("swagger-ui-express"));
const env_1 = require("./config/env");
const swagger_1 = require("./lib/swagger");
const error_1 = require("./middleware/error");
const auth_routes_1 = require("./modules/auth/auth.routes");
const patients_routes_1 = require("./modules/patients/patients.routes");
const doctors_routes_1 = require("./modules/doctors/doctors.routes");
const appointments_routes_1 = require("./modules/appointments/appointments.routes");
const notifications_routes_1 = require("./modules/notifications/notifications.routes");
const audit_routes_1 = require("./modules/audit/audit.routes");
function createApp(options = {}) {
    const app = (0, express_1.default)();
    app.use((0, cors_1.default)({
        origin: env_1.env.clientUrl.split(',').map((s) => s.trim()),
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
    app.use('/api-docs', swagger_ui_express_1.default.serve, swagger_ui_express_1.default.setup(swagger_1.swaggerDocument));
    app.use('/api/auth', (0, auth_routes_1.createAuthRouter)(options.loginRateLimitMax));
    app.use('/api/patients', (0, patients_routes_1.createPatientsRouter)());
    app.use('/api/doctors', (0, doctors_routes_1.createDoctorsRouter)());
    app.use('/api/appointments', (0, appointments_routes_1.createAppointmentsRouter)());
    app.use('/api/notifications', (0, notifications_routes_1.createNotificationsRouter)());
    app.use('/api/audit-logs', (0, audit_routes_1.createAuditRouter)());
    app.use(error_1.errorHandler);
    return app;
}
