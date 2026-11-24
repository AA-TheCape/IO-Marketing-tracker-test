import "server-only";

/** Only import from server-side code. No database settings are exposed to client bundles. */
export interface DatabaseConfig {
  connectionString: string;
  ssl: { rejectUnauthorized: true; ca?: string };
}

export function getDatabaseConfig(): DatabaseConfig {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required for database access");
  }

  const url = new URL(connectionString);
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must be a PostgreSQL URL");
  }
  // TLS options belong to the driver, not the URL: query parameters such as
  // sslmode can override explicit SSL options in some PostgreSQL clients.
  if ([...url.searchParams.keys()].some((key) => key.toLowerCase().startsWith("ssl"))) {
    throw new Error("Configure database TLS through DATABASE_CA_CERT, not DATABASE_URL parameters");
  }

  const ca = process.env.DATABASE_CA_CERT?.replace(/\\n/g, "\n");
  if (!ca?.includes("-----BEGIN CERTIFICATE-----") || !ca.includes("-----END CERTIFICATE-----")) {
    throw new Error("DATABASE_CA_CERT must contain a trusted PEM CA certificate");
  }
  return {
    connectionString,
    ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
  };
}

/** Shared validated settings for ticket routes and the application pool. */
export function getServerConfig(): { databaseUrl: string; databaseCaCert: string; appOrigin: string } {
  const database = getDatabaseConfig();
  const databaseCaCert = database.ssl.ca;
  if (!databaseCaCert?.includes("-----BEGIN CERTIFICATE-----") ||
      !databaseCaCert.includes("-----END CERTIFICATE-----")) {
    throw new Error("DATABASE_CA_CERT must contain a trusted PEM CA certificate");
  }
  const appOrigin = process.env.APP_ORIGIN;
  if (!appOrigin || !/^https:\/\/[^/]+$/.test(appOrigin)) {
    throw new Error("APP_ORIGIN must be a canonical HTTPS origin");
  }
  const origin = new URL(appOrigin);
  if (origin.origin !== appOrigin || origin.username || origin.password) {
    throw new Error("APP_ORIGIN must be a canonical HTTPS origin");
  }
  return { databaseUrl: database.connectionString, databaseCaCert, appOrigin };
}
