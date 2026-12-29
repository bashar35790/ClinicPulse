export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'dev-insecure-secret-change-in-prod',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:3000',
};
