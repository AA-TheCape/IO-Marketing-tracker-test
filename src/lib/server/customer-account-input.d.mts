export function validSignInEmail(value: unknown): value is string;
export function accountEmail(value: unknown): string | null;
export function provisionInput(value: unknown): { email: string; password: string } | null;
export function rotationInput(value: unknown): { password: string } | null;
export function accountPage(params: URLSearchParams): number | null;
export function accountId(value: unknown): value is string;
