import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';
import { buildApp } from '../../src/app.js';
import { AUTH } from '../../src/config/constants.js';
import { env } from '../../src/config/env.js';
import { getDatabase } from '../../src/database/connection.js';
import { emailService } from '../../src/services/email.service.js';

export const CSRF_HEADERS = { [AUTH.CSRF_HEADER]: AUTH.CSRF_HEADER_VALUE, origin: 'http://localhost:5173' };
export const DEFAULT_PASSWORD = 'StrongPassword123';

export async function createTestApp(options: { rateLimitEnabled?: boolean } = {}): Promise<FastifyInstance> {
  emailService.clearOutbox();
  const app = await buildApp({ databasePath: ':memory:', logger: false, rateLimitEnabled: options.rateLimitEnabled ?? false });
  await app.ready();
  return app;
}

export function db() {
  return getDatabase();
}

export function lastEmailTo(email: string) {
  const messages = emailService.getOutbox().filter((message) => message.to === email);
  const message = messages.at(-1);
  if (!message) {
    throw new Error(`No email sent to ${email}`);
  }
  return message;
}

export function emailsTo(email: string) {
  return emailService.getOutbox().filter((message) => message.to === email);
}

export function extractVerificationToken(text: string): string {
  const match = /token=([A-Za-z0-9_-]+)/.exec(text);
  if (!match?.[1]) {
    throw new Error('Verification token not found in email');
  }
  return match[1];
}

export function extractOtp(text: string): string {
  const match = /verification code[^:]*:\s*(\d{6})/.exec(text);
  if (!match?.[1]) {
    throw new Error('OTP not found in email');
  }
  return match[1];
}

export function refreshCookieFrom(response: LightMyRequestResponse): string | undefined {
  const cookie = response.cookies.find((entry) => entry.name === env.REFRESH_COOKIE_NAME);
  return cookie?.value;
}

export async function register(app: FastifyInstance, email: string, password = DEFAULT_PASSWORD, name = 'Test User') {
  return app.inject({ method: 'POST', url: '/api/auth/register', payload: { name, email, password } });
}

export async function registerAndVerify(app: FastifyInstance, email: string, password = DEFAULT_PASSWORD) {
  const registration = await register(app, email, password);
  expect(registration.statusCode).toBe(202);
  const token = extractVerificationToken(lastEmailTo(email).text);
  const verification = await app.inject({ method: 'POST', url: '/api/auth/verify-email', payload: { token } });
  expect(verification.statusCode).toBe(200);
  const row = db().prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string };
  return { userId: row.id };
}

export async function login(app: FastifyInstance, email: string, password = DEFAULT_PASSWORD) {
  return app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password } });
}

export async function loginOk(app: FastifyInstance, email: string, password = DEFAULT_PASSWORD) {
  const response = await login(app, email, password);
  expect(response.statusCode).toBe(200);
  const refreshToken = refreshCookieFrom(response);
  expect(refreshToken).toBeDefined();
  const body = response.json() as { data: { accessToken: string } };
  return { accessToken: body.data.accessToken, refreshToken: refreshToken as string, response };
}

export async function refresh(app: FastifyInstance, refreshToken: string | undefined, headers: Record<string, string> = CSRF_HEADERS) {
  return app.inject({
    method: 'POST',
    url: '/api/auth/refresh',
    headers,
    cookies: refreshToken ? { [env.REFRESH_COOKIE_NAME]: refreshToken } : {},
  });
}

export async function createVerifiedAdmin(app: FastifyInstance, email: string) {
  const { userId } = await registerAndVerify(app, email);
  db().prepare("UPDATE users SET role = 'ADMIN' WHERE id = ?").run(userId);
  return { userId };
}
