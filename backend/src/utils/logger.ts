import { pino, type LoggerOptions } from 'pino';
import { env } from '../config/env.js';

export const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'password',
  'passwordHash',
  'password_hash',
  'token',
  'otp',
  'refreshToken',
  'accessToken',
  '*.password',
  '*.token',
  '*.otp',
  '*.refreshToken',
  '*.accessToken',
];

export const loggerOptions: LoggerOptions = {
  level: env.LOG_LEVEL,
  redact: { paths: REDACTED_PATHS, censor: '[REDACTED]' },
  base: { service: 'shadowboard-api' },
};

export const logger = pino(loggerOptions);
