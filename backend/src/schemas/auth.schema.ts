import { z } from 'zod';
import { AUTH } from '../config/constants.js';

export function normalizeEmail(email: string): string {
  return email.normalize('NFKC').trim().toLowerCase();
}

export const emailSchema = z
  .string({ error: 'Email is required' })
  .trim()
  .max(AUTH.EMAIL_MAX_LENGTH, 'Email is too long')
  .pipe(z.email({ error: 'Email must be a valid email address' }))
  .transform(normalizeEmail);

export const passwordSchema = z
  .string({ error: 'Password is required' })
  .min(AUTH.PASSWORD_MIN_LENGTH, `Password must be at least ${AUTH.PASSWORD_MIN_LENGTH} characters`)
  .max(AUTH.PASSWORD_MAX_LENGTH, `Password must be at most ${AUTH.PASSWORD_MAX_LENGTH} characters`)
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/[0-9]/, 'Password must contain a number');

const loginPasswordSchema = z
  .string({ error: 'Password is required' })
  .min(1, 'Password is required')
  .max(AUTH.PASSWORD_MAX_LENGTH, 'Invalid credentials');

export const registerSchema = z.strictObject({
  name: z
    .string({ error: 'Name is required' })
    .trim()
    .min(1, 'Name is required')
    .max(AUTH.NAME_MAX_LENGTH, `Name must be at most ${AUTH.NAME_MAX_LENGTH} characters`),
  email: emailSchema,
  password: passwordSchema,
});

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: loginPasswordSchema,
});

export const verifyEmailTokenSchema = z.strictObject({
  token: z.string().trim().min(16, 'Invalid verification token').max(256, 'Invalid verification token'),
});

export const verifyEmailOtpSchema = z.strictObject({
  email: emailSchema,
  otp: z
    .string({ error: 'Verification code is required' })
    .trim()
    .regex(new RegExp(`^\\d{${AUTH.OTP_LENGTH}}$`), `Verification code must be ${AUTH.OTP_LENGTH} digits`),
});

export const verifyEmailSchema = z.union([verifyEmailTokenSchema, verifyEmailOtpSchema]);

export const resendVerificationSchema = z.strictObject({
  email: emailSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>;
