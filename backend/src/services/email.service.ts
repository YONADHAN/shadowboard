import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface SentEmail extends EmailMessage {
  sentAt: number;
}

export interface VerificationEmailInput {
  to: string;
  name: string;
  token: string;
  otp: string;
  tokenExpiresInMinutes: number;
  otpExpiresInMinutes: number;
}

const memoryOutbox: SentEmail[] = [];
let smtpTransporter: Transporter | null = null;

function getSmtpTransporter(): Transporter {
  smtpTransporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD ?? '' } : undefined,
  });
  return smtpTransporter;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function deliver(message: EmailMessage): Promise<void> {
  if (env.EMAIL_TRANSPORT === 'memory') {
    memoryOutbox.push({ ...message, sentAt: Date.now() });
    return;
  }
  await getSmtpTransporter().sendMail({ from: env.EMAIL_FROM, ...message });
}

function dispatch(kind: string, message: EmailMessage): Promise<boolean> {
  return deliver(message).then(
    () => true,
    (error: unknown) => {
      logger.error({ err: error instanceof Error ? { name: error.name, message: error.message } : error, kind }, 'Email delivery failed');
      return false;
    },
  );
}

export function buildVerificationUrl(token: string): string {
  const url = new URL('/verify-email', env.APP_URL);
  url.searchParams.set('token', token);
  return url.toString();
}

export const emailService = {
  sendVerificationEmail(input: VerificationEmailInput): Promise<boolean> {
    const link = buildVerificationUrl(input.token);
    const name = escapeHtml(input.name);
    return dispatch('verification', {
      to: input.to,
      subject: 'Verify your ShadowBoard email address',
      text: [
        `Hi ${input.name},`,
        '',
        `Verify your email address by opening this link (valid for ${input.tokenExpiresInMinutes} minutes):`,
        link,
        '',
        `Or enter this verification code (valid for ${input.otpExpiresInMinutes} minutes): ${input.otp}`,
        '',
        'If you did not create a ShadowBoard account, you can ignore this email.',
      ].join('\n'),
      html: `<p>Hi ${name},</p>
<p>Verify your email address by clicking the link below (valid for ${input.tokenExpiresInMinutes} minutes):</p>
<p><a href="${escapeHtml(link)}">Verify email address</a></p>
<p>Or enter this verification code (valid for ${input.otpExpiresInMinutes} minutes):</p>
<p style="font-size:24px;font-weight:bold;letter-spacing:4px">${escapeHtml(input.otp)}</p>
<p>If you did not create a ShadowBoard account, you can ignore this email.</p>`,
    });
  },

  sendAccountExistsEmail(to: string, name: string): Promise<boolean> {
    const loginUrl = new URL('/login', env.APP_URL).toString();
    return dispatch('account-exists', {
      to,
      subject: 'ShadowBoard registration attempt',
      text: [
        `Hi ${name},`,
        '',
        'Someone tried to create a ShadowBoard account with this email address, but an account already exists.',
        `If this was you, sign in instead: ${loginUrl}`,
        '',
        'If this was not you, no action is needed.',
      ].join('\n'),
      html: `<p>Hi ${escapeHtml(name)},</p>
<p>Someone tried to create a ShadowBoard account with this email address, but an account already exists.</p>
<p>If this was you, <a href="${escapeHtml(loginUrl)}">sign in instead</a>.</p>
<p>If this was not you, no action is needed.</p>`,
    });
  },

  getOutbox(): readonly SentEmail[] {
    return memoryOutbox;
  },

  clearOutbox(): void {
    memoryOutbox.length = 0;
  },
};
