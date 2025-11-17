// Creates a bootstrap ADMIN if it doesn't exist.
import { PrismaClient, Role, UserStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

function requireEnv(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing env: ${name}`);
    process.exit(1);
  }
  return v;
}

const ADMIN_EMAIL = requireEnv('ADMIN_EMAIL').toLowerCase().trim();
const ADMIN_PASSWORD = requireEnv('ADMIN_PASSWORD');
const ADMIN_FIRST_NAME = requireEnv('ADMIN_FIRST_NAME').trim();
const ADMIN_LAST_NAME = requireEnv('ADMIN_LAST_NAME').trim();

async function main() {
  const existing = await prisma.user.findUnique({ where: { email: ADMIN_EMAIL } });
  if (existing) {
    console.log(`Admin already exists: ${ADMIN_EMAIL}`);
    return;
  }

  if (ADMIN_PASSWORD.length < 8) {
    console.error('ADMIN_PASSWORD must be at least 8 characters.');
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);

  await prisma.user.create({
    data: {
      email: ADMIN_EMAIL,
      passwordHash,
      role: Role.ADMIN,
      status: UserStatus.ACTIVE,
      firstName: ADMIN_FIRST_NAME,
      lastName: ADMIN_LAST_NAME,
      mfaEnabled: false,
    },
  });

  console.log(`Admin created: ${ADMIN_EMAIL}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
