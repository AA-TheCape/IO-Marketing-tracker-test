export const SESSION_COOKIE: string;
export const SESSION_DURATION_SECONDS: number;
export function validPassword(password: unknown): password is string;
export function hashPassword(password: string): Promise<string>;
export function verifyPassword(password: unknown, storedHash: string | null): Promise<boolean>;
export function newSessionToken(): string;
export function tokenHash(token: string): string;
export function validSessionToken(token: unknown): token is string;
export function isAllowedWriteOrigin(origin: string | null, appOrigin: string): boolean;
