import argon2 from 'argon2';

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

let dummyHashPromise: Promise<string> | null = null;

function getDummyHash(): Promise<string> {
  dummyHashPromise ??= argon2.hash('shadowboard-timing-equalizer-password', ARGON2_OPTIONS);
  return dummyHashPromise;
}

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(passwordHash, password);
  } catch {
    return false;
  }
}

export async function burnPasswordVerification(password: string): Promise<void> {
  await verifyPassword(await getDummyHash(), password);
}

export function passwordNeedsRehash(passwordHash: string): boolean {
  return argon2.needsRehash(passwordHash, ARGON2_OPTIONS);
}
