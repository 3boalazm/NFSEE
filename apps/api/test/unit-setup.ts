// Unit tests mock Prisma and must not require a real database.
// Keep an explicit environment variable taking precedence for local/CI overrides.
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL =
    'postgresql://nfsee:nfsee@localhost:5432/nfsee_unit_test';
}
