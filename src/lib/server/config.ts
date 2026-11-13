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
  if (["sslmode", "ssl", "sslcert", "sslkey", "sslrootcert"].some((key) => url.searchParams.has(key))) {
    throw new Error("Configure database TLS through DATABASE_CA_CERT, not DATABASE_URL parameters");
  }

  const ca = process.env.DATABASE_CA_CERT;
  return {
    connectionString,
    ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
  };
}
