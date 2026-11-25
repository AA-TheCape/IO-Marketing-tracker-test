import 'server-only';

/** Server-only deployment settings. Do not import from Client Components. */
export type ServerConfig = Readonly<{
  databaseUrl: string;
  databaseCaCert: string;
  appOrigin: string;
}>;

function required(name: 'DATABASE_URL' | 'DATABASE_CA_CERT' | 'APP_ORIGIN'): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required server setting: ${name}`);
  return value;
}

export function getServerConfig(): ServerConfig {
  const databaseUrl = required('DATABASE_URL');
  const databaseCaCert = required('DATABASE_CA_CERT').replace(/\\n/g, '\n');
  const appOrigin = required('APP_ORIGIN');

  // Never interpolate a URL into an error: it may contain a password.
  let db: URL;
  let origin: URL;
  try {
    db = new URL(databaseUrl);
    origin = new URL(appOrigin);
  } catch {
    throw new Error('Invalid DATABASE_URL or APP_ORIGIN');
  }
  if (!['postgres:', 'postgresql:'].includes(db.protocol) || !db.hostname || db.pathname.length < 2 || db.hash) {
    throw new Error('DATABASE_URL must identify a PostgreSQL database');
  }
  // node-postgres connection-string TLS parameters can override Pool.ssl.
  // TLS is configured explicitly by the later database module using the CA below.
  if ([...db.searchParams.keys()].some((key) => /^ssl/i.test(key))) {
    throw new Error('Do not put TLS options in DATABASE_URL; use DATABASE_CA_CERT');
  }
  if (!databaseCaCert.includes('-----BEGIN CERTIFICATE-----') ||
      !databaseCaCert.includes('-----END CERTIFICATE-----')) {
    throw new Error('DATABASE_CA_CERT must contain a PEM CA certificate');
  }
  if (origin.protocol !== 'https:' || !origin.hostname || origin.username || origin.password ||
      origin.pathname !== '/' || origin.search || origin.hash || appOrigin.endsWith('/')) {
    throw new Error('APP_ORIGIN must be an HTTPS origin without a trailing slash');
  }

  return { databaseUrl, databaseCaCert, appOrigin: origin.origin };
}
