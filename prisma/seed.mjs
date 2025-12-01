// prisma/seed.mjs
// Fully connected seed data for the Academy platform.
//
// - Admin user from env (Role.ADMIN)
// - Extra admin
// - Several CLIENT users
// - Academies in French cities
// - Age groups (U8..U18)
// - Programs (ACADEMY + CLINIC) linked to academies + age groups
// - Training groups linked to programs
// - Program registrations linking users to programs (respecting uniqueness)
// - Staff invites linked to the admin
// - Email verification + password reset linked to a client user
// - Support requests linked to a client user
//
// All seeds are idempotent via prisma.upsert on unique keys.

import {
  PrismaClient,
  Prisma,
  Role,
  UserStatus,
  ProgramType,
  StaffRole,
} from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

function requireEnv(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing env: ${name}`);
    process.exit(1);
  }
  return v;
}

// --- Admin bootstrap envs ---
const ADMIN_EMAIL = requireEnv("ADMIN_EMAIL").toLowerCase().trim();
const ADMIN_PASSWORD = requireEnv("ADMIN_PASSWORD");
const ADMIN_FIRST_NAME = requireEnv("ADMIN_FIRST_NAME").trim();
const ADMIN_LAST_NAME = requireEnv("ADMIN_LAST_NAME").trim();

/* ──────────────────────────────
 * Users
 * ────────────────────────────── */

async function seedAdmin() {
  const existing = await prisma.user.findUnique({
    where: { email: ADMIN_EMAIL },
  });
  if (existing) {
    console.log(`Admin already exists: ${ADMIN_EMAIL}`);
    return existing;
  }

  if (ADMIN_PASSWORD.length < 8) {
    console.error("ADMIN_PASSWORD must be at least 8 characters.");
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);

  const admin = await prisma.user.create({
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
  return admin;
}

async function seedExtraAdmin() {
  const email = "admin@test.com";
  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing) {
    console.log(`Extra admin already exists: ${email}`);
    return existing;
  }

  const password = "ExtraSecure123!";
  const passwordHash = await bcrypt.hash(password, 12);

  const extraAdmin = await prisma.user.create({
    data: {
      email,
      passwordHash,
      role: Role.ADMIN,
      status: UserStatus.ACTIVE,
      firstName: "Extra",
      lastName: "Admin",
      mfaEnabled: false,
    },
  });

  console.log(`Extra admin created: ${email}`);
  return extraAdmin;
}

async function seedClientUsers() {
  const clientSeeds = [
    {
      email: "parent.alex@example.com",
      firstName: "Alex",
      lastName: "Martin",
      phone: "+33 06 11 22 33 44",
    },
    {
      email: "parent.marie@example.com",
      firstName: "Marie",
      lastName: "Dubois",
      phone: "+33 06 55 66 77 88",
    },
    {
      email: "parent.luc@example.com",
      firstName: "Luc",
      lastName: "Bernard",
      phone: "+33 06 99 00 11 22",
    },
  ];

  const sharedPassword = "Client123!";
  const passwordHash = await bcrypt.hash(sharedPassword, 12);

  const out = {};
  for (const c of clientSeeds) {
    const user = await prisma.user.upsert({
      where: { email: c.email },
      update: {
        firstName: c.firstName,
        lastName: c.lastName,
        phone: c.phone,
        role: Role.CLIENT,
        status: UserStatus.ACTIVE,
      },
      create: {
        email: c.email,
        passwordHash,
        role: Role.CLIENT,
        status: UserStatus.ACTIVE,
        firstName: c.firstName,
        lastName: c.lastName,
        phone: c.phone,
        mfaEnabled: false,
      },
    });
    out[c.email] = user;
  }

  console.log(`Client users seeded: ${Object.keys(out).length}`);
  return out;
}

/* ──────────────────────────────
 * Academies
 * ────────────────────────────── */

async function seedAcademies() {
  const academiesData = [
    {
      name: "Brest Campus",
      city: "Brest",
      countryCode: "FR",
      latitude: 48.3904,
      longitude: -4.4861,
      addressLine1: "2 Rue François Verny",
      phone: "+33 01 23 45 67 89",
      isActive: true,
    },
    {
      name: "Paris West",
      city: "Paris",
      countryCode: "FR",
      latitude: 48.8566,
      longitude: 2.3522,
      addressLine1: "123 Avenue du Sport",
      phone: "+33 01 88 55 44 33",
      isActive: true,
    },
    {
      name: "Lyon Center",
      city: "Lyon",
      countryCode: "FR",
      latitude: 45.764,
      longitude: 4.8357,
      addressLine1: "10 Rue du Football",
      phone: "+33 04 72 00 11 22",
      isActive: true,
    },
    {
      name: "Marseille East",
      city: "Marseille",
      countryCode: "FR",
      latitude: 43.2965,
      longitude: 5.3698,
      addressLine1: "22 Boulevard des Sports",
      phone: "+33 04 91 00 22 33",
      isActive: true,
    },
    {
      name: "Lille North",
      city: "Lille",
      countryCode: "FR",
      latitude: 50.6292,
      longitude: 3.0573,
      addressLine1: "5 Place du Stade",
      phone: "+33 03 20 00 33 44",
      isActive: true,
    },
    {
      name: "Toulouse South",
      city: "Toulouse",
      countryCode: "FR",
      latitude: 43.6047,
      longitude: 1.4442,
      addressLine1: "7 Allée du Coaching",
      phone: "+33 05 61 00 44 55",
      isActive: true,
    },
    {
      name: "Nantes Atlantic",
      city: "Nantes",
      countryCode: "FR",
      latitude: 47.2184,
      longitude: -1.5536,
      addressLine1: "40 Quai des Clubs",
      phone: "+33 02 40 00 55 66",
      isActive: true,
    },
    {
      name: "Nice Riviera",
      city: "Nice",
      countryCode: "FR",
      latitude: 43.7102,
      longitude: 7.262,
      addressLine1: "3 Promenade des Stades",
      phone: "+33 04 93 00 66 77",
      isActive: true,
    },
    {
      name: "Rennes Campus",
      city: "Rennes",
      countryCode: "FR",
      latitude: 48.1173,
      longitude: -1.6778,
      addressLine1: "12 Avenue des Ballons",
      phone: "+33 02 99 00 77 88",
      isActive: true,
    },
    {
      name: "Bordeaux Metropole",
      city: "Bordeaux",
      countryCode: "FR",
      latitude: 44.8378,
      longitude: -0.5792,
      addressLine1: "8 Cours des Athlètes",
      phone: "+33 05 56 00 88 99",
      isActive: true,
    },
    {
      name: "Strasbourg Central",
      city: "Strasbourg",
      countryCode: "FR",
      latitude: 48.5734,
      longitude: 7.7521,
      addressLine1: "15 Rue du Corner",
      phone: "+33 03 88 00 99 10",
      isActive: true,
    },
    {
      name: "Montpellier Sud",
      city: "Montpellier",
      countryCode: "FR",
      latitude: 43.611,
      longitude: 3.8767,
      addressLine1: "2 Parc du Milieu",
      phone: "+33 04 67 00 10 11",
      isActive: true,
    },
    {
      name: "Grenoble Alps",
      city: "Grenoble",
      countryCode: "FR",
      latitude: 45.1885,
      longitude: 5.7245,
      addressLine1: "6 Avenue des Coachs",
      phone: "+33 04 76 00 12 13",
      isActive: true,
    },
  ];

  const out = {};
  for (const a of academiesData) {
    const academy = await prisma.academy.upsert({
      where: { name_city: { name: a.name, city: a.city } },
      update: {
        countryCode: a.countryCode,
        latitude: a.latitude,
        longitude: a.longitude,
        addressLine1: a.addressLine1,
        phone: a.phone,
        isActive: a.isActive,
      },
      create: a,
    });
    out[academy.name] = academy;
  }

  console.log(`Academies seeded: ${Object.keys(out).length}`);
  return out;
}

/* ──────────────────────────────
 * Age groups
 * ────────────────────────────── */

async function seedAgeGroups() {
  const ageGroupsData = [
    { code: "U8", minAge: 7, maxAge: 8, gender: "coed" },
    { code: "U10", minAge: 9, maxAge: 10, gender: "coed" },
    { code: "U12", minAge: 11, maxAge: 12, gender: "coed" },
    { code: "U14", minAge: 13, maxAge: 14, gender: "coed" },
    { code: "U16", minAge: 15, maxAge: 16, gender: "coed" },
    { code: "U18", minAge: 17, maxAge: 18, gender: "coed" },
  ];

  const out = {};
  for (const g of ageGroupsData) {
    const ag = await prisma.ageGroup.upsert({
      where: { code: g.code },
      update: { minAge: g.minAge, maxAge: g.maxAge, gender: g.gender },
      create: g,
    });
    out[ag.code] = ag;
  }

  console.log(`Age groups seeded: ${Object.keys(out).length}`);
  return out;
}

/* ──────────────────────────────
 * Programs
 * ────────────────────────────── */

async function seedPrograms({ academies, ageGroups }) {
  const d = (n) => new Prisma.Decimal(n);

  const programsData = [
    // ───── Brest Campus ─────
    {
      academy: "Brest Campus",
      ageGroup: "U10",
      type: ProgramType.ACADEMY,
      title: "Brest Academy U10 – Spring",
      description:
        "Technical fundamentals, ball mastery, and small-sided play.",
      season: "2025 Spring",
      startDate: new Date("2025-03-10"),
      endDate: new Date("2025-06-20"),
      price: d("249.00"),
      currency: "EUR",
      capacity: 36,
    },
    {
      academy: "Brest Campus",
      ageGroup: "U10",
      type: ProgramType.ACADEMY,
      title: "Brest Academy U10 – Fall",
      description: "Continuation of core skills with added tactical awareness.",
      season: "2025 Fall",
      startDate: new Date("2025-09-10"),
      endDate: new Date("2025-12-15"),
      price: d("259.00"),
      currency: "EUR",
      capacity: 24,
    },
    {
      academy: "Brest Campus",
      ageGroup: "U12",
      type: ProgramType.CLINIC,
      title: "Easter Skills Clinic U12",
      description:
        "Intensive holiday clinic with pro coaching and fun challenges.",
      season: "2025 Easter",
      startDate: new Date("2025-04-14"),
      endDate: new Date("2025-04-18"),
      price: d("179.00"),
      currency: "EUR",
      capacity: 20,
    },
    {
      academy: "Brest Campus",
      ageGroup: "U12",
      type: ProgramType.CLINIC,
      title: "Summer Finishing Clinic U12",
      description: "Attacking play, 1v1 moves, and finishing inside the box.",
      season: "2025 Summer",
      startDate: new Date("2025-08-05"),
      endDate: new Date("2025-08-07"),
      price: d("189.00"),
      currency: "EUR",
      capacity: 20,
    },

    // ───── Paris West ─────
    {
      academy: "Paris West",
      ageGroup: "U14",
      type: ProgramType.CLINIC,
      title: "Finishing & Strikers Clinic U14",
      description:
        "Positioning, movement off the ball, and clinical finishing.",
      season: "2025 Q2",
      startDate: new Date("2025-05-05"),
      endDate: new Date("2025-05-05"),
      price: d("69.00"),
      currency: "EUR",
      capacity: 24,
    },
    {
      academy: "Paris West",
      ageGroup: "U16",
      type: ProgramType.ACADEMY,
      title: "Paris Academy U16 – Summer",
      description: "High-intensity program focused on tactical awareness.",
      season: "2025 Summer",
      startDate: new Date("2025-07-01"),
      endDate: new Date("2025-08-31"),
      price: d("299.00"),
      currency: "EUR",
      capacity: 40,
    },
    {
      academy: "Paris West",
      ageGroup: "U16",
      type: ProgramType.CLINIC,
      title: "Paris Summer Cup U16",
      description:
        "Weekend tournament-style clinic with invited clubs from across the region.",
      season: "2025 Summer",
      startDate: new Date("2025-08-15"),
      endDate: new Date("2025-08-17"),
      price: d("89.00"),
      currency: "EUR",
      capacity: 32,
    },

    // ───── Lyon Center ─────
    {
      academy: "Lyon Center",
      ageGroup: "U12",
      type: ProgramType.ACADEMY,
      title: "Lyon Academy U12 – Spring",
      description: "Ball circulation, pressing triggers, and team play.",
      season: "2025 Spring",
      startDate: new Date("2025-03-05"),
      endDate: new Date("2025-06-15"),
      price: d("239.00"),
      currency: "EUR",
      capacity: 24,
    },
    {
      academy: "Lyon Center",
      ageGroup: "U10",
      type: ProgramType.CLINIC,
      title: "First Touch Clinic U10",
      description: "Improve first touch under pressure in game-like drills.",
      season: "2025 Q1",
      startDate: new Date("2025-02-10"),
      endDate: new Date("2025-02-11"),
      price: d("79.00"),
      currency: "EUR",
      capacity: 16,
    },

    // ───── Lille North ─────
    {
      academy: "Lille North",
      ageGroup: "U14",
      type: ProgramType.ACADEMY,
      title: "Lille Academy U14 – Year Round",
      description: "Year-round development with league fixtures.",
      season: "2025 Season",
      startDate: new Date("2025-01-15"),
      endDate: new Date("2025-11-30"),
      price: d("399.00"),
      currency: "EUR",
      capacity: 22,
    },
    {
      academy: "Lille North",
      ageGroup: "U12",
      type: ProgramType.CLINIC,
      title: "Goalkeeper Clinic U12",
      description: "Shot-stopping, distribution, and 1v1 situations.",
      season: "2025 Spring",
      startDate: new Date("2025-04-02"),
      endDate: new Date("2025-04-03"),
      price: d("99.00"),
      currency: "EUR",
      capacity: 14,
    },
  ];

  const out = {};
  for (const p of programsData) {
    const academy = academies[p.academy];
    const ag = ageGroups[p.ageGroup];

    if (!academy || !ag) {
      console.warn(
        `Skipping program ${p.title} because academy or ageGroup not found`
      );
      continue;
    }

    const created = await prisma.program.upsert({
      where: {
        title_season_academyId: {
          title: p.title,
          season: p.season,
          academyId: academy.id,
        },
      },
      update: {
        description: p.description,
        startDate: p.startDate,
        endDate: p.endDate,
        price: p.price,
        currency: p.currency,
        type: p.type,
        ageGroupId: ag.id,
        academyId: academy.id,
        season: p.season,
        capacity: p.capacity,
      },
      create: {
        academyId: academy.id,
        ageGroupId: ag.id,
        type: p.type,
        title: p.title,
        description: p.description,
        season: p.season,
        startDate: p.startDate,
        endDate: p.endDate,
        price: p.price,
        currency: p.currency,
        capacity: p.capacity,
      },
    });

    out[created.title] = created;
  }

  console.log(`Programs seeded: ${Object.keys(out).length}`);
  return out;
}

/* ──────────────────────────────
 * Training groups
 * ────────────────────────────── */

async function seedTrainingGroups({ programs }) {
  const tgSeeds = [
    // Brest Academy U10 – Spring: capacity 36 ⇒ 2x18
    {
      programTitle: "Brest Academy U10 – Spring",
      name: "Group A",
      capacity: 18,
    },
    {
      programTitle: "Brest Academy U10 – Spring",
      name: "Group B",
      capacity: 18,
    },
    // Brest Academy U10 – Fall: capacity 24 ⇒ 1x24
    {
      programTitle: "Brest Academy U10 – Fall",
      name: "Group A",
      capacity: 24,
    },
    // Paris Academy U16 – Summer: capacity 40 ⇒ 2x20
    {
      programTitle: "Paris Academy U16 – Summer",
      name: "Group A",
      capacity: 20,
    },
    {
      programTitle: "Paris Academy U16 – Summer",
      name: "Group B",
      capacity: 20,
    },
    // Lyon Academy U12 – Spring: capacity 24 ⇒ 1x24
    {
      programTitle: "Lyon Academy U12 – Spring",
      name: "Group A",
      capacity: 24,
    },
    // Lille Academy U14 – Year Round: capacity 22 ⇒ 1x22
    {
      programTitle: "Lille Academy U14 – Year Round",
      name: "Squad 1",
      capacity: 22,
    },
  ];

  let count = 0;
  for (const tg of tgSeeds) {
    const program = programs[tg.programTitle];
    if (!program) {
      console.warn(
        `Skipping training group ${tg.name} – program not found: ${tg.programTitle}`
      );
      continue;
    }

    await prisma.trainingGroup.upsert({
      where: {
        programId_name: {
          programId: program.id,
          name: tg.name,
        },
      },
      update: {
        capacity: tg.capacity,
      },
      create: {
        programId: program.id,
        name: tg.name,
        capacity: tg.capacity,
      },
    });
    count += 1;
  }

  console.log(`Training groups seeded: ${count}`);
}

/* ──────────────────────────────
 * Program registrations
 * ────────────────────────────── */

async function seedProgramRegistrations({ clients, programs }) {
  const registrationSeeds = [
    {
      programTitle: "Brest Academy U10 – Spring",
      clientEmail: "parent.alex@example.com",
    },
    {
      programTitle: "Brest Academy U10 – Spring",
      clientEmail: "parent.marie@example.com",
    },
    {
      programTitle: "Paris Academy U16 – Summer",
      clientEmail: "parent.luc@example.com",
    },
    {
      programTitle: "Lyon Academy U12 – Spring",
      clientEmail: "parent.alex@example.com",
    },
  ];

  let count = 0;
  for (const r of registrationSeeds) {
    const user = clients[r.clientEmail];
    const program = programs[r.programTitle];

    if (!user || !program) {
      console.warn(
        `Skipping registration for ${r.clientEmail} / ${r.programTitle} (user or program not found)`
      );
      continue;
    }

    await prisma.programRegistration.upsert({
      where: {
        programId_userId: {
          programId: program.id,
          userId: user.id,
        },
      },
      update: {}, // nothing to update; presence is enough
      create: {
        programId: program.id,
        userId: user.id,
      },
    });

    count += 1;
  }

  console.log(`Program registrations seeded: ${count}`);
}

/* ──────────────────────────────
 * Staff invites
 * ────────────────────────────── */

async function seedStaffInvites({ admin }) {
  if (!admin) {
    console.warn("No admin found – skipping staff invites.");
    return;
  }

  const inviteSeeds = [
    {
      email: "coach.brest@example.com",
      role: StaffRole.COACH,
      token: "seed-invite-coach-brest",
    },
    {
      email: "clinic.paris@example.com",
      role: StaffRole.CLINIC,
      token: "seed-invite-clinic-paris",
    },
    {
      email: "support@example.com",
      role: StaffRole.SUPPORT,
      token: "seed-invite-support",
    },
  ];

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  let count = 0;
  for (const inv of inviteSeeds) {
    await prisma.staffInvite.upsert({
      where: { token: inv.token }, // token is unique
      update: {
        email: inv.email,
        role: inv.role,
        invitedByUserId: admin.id,
        expiresAt,
      },
      create: {
        email: inv.email,
        role: inv.role,
        invitedByUserId: admin.id,
        token: inv.token,
        expiresAt,
      },
    });
    count += 1;
  }

  console.log(`Staff invites seeded: ${count}`);
}

/* ──────────────────────────────
 * Email verification + password reset
 * ────────────────────────────── */

async function seedAuthArtifacts({ clients }) {
  const user = clients["parent.marie@example.com"];
  if (!user) {
    console.warn(
      "Client parent.marie@example.com not found – skipping auth artifacts."
    );
    return;
  }

  const now = new Date();
  const weekFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  await prisma.emailVerification.upsert({
    where: { token: "seed-verify-marie" },
    update: {
      userId: user.id,
      expiresAt: weekFromNow,
      consumedAt: null,
    },
    create: {
      userId: user.id,
      token: "seed-verify-marie",
      expiresAt: weekFromNow,
    },
  });

  await prisma.passwordReset.upsert({
    where: { token: "seed-reset-marie" },
    update: {
      userId: user.id,
      expiresAt: weekFromNow,
      consumedAt: null,
    },
    create: {
      userId: user.id,
      token: "seed-reset-marie",
      expiresAt: weekFromNow,
    },
  });

  console.log("EmailVerification + PasswordReset seeded for Marie.");
}

/* ──────────────────────────────
 * Support requests
 * ────────────────────────────── */

async function seedSupportRequests({ clients }) {
  const user = clients["parent.alex@example.com"];

  // deterministic UUIDs so we can upsert via id
  const SUPPORT_REQ_ID = "00000000-0000-0000-0000-000000000001";

  await prisma.supportRequest.upsert({
    where: { id: SUPPORT_REQ_ID },
    update: {
      userId: user ? user.id : null,
      email: user ? user.email : "anonymous@example.com",
      subject: "Issue with summer clinic registration",
      message:
        "Hi, I signed up my child for the Summer Finishing Clinic U12 and would like to confirm the schedule.",
    },
    create: {
      id: SUPPORT_REQ_ID,
      userId: user ? user.id : null,
      email: user ? user.email : "anonymous@example.com",
      subject: "Issue with summer clinic registration",
      message:
        "Hi, I signed up my child for the Summer Finishing Clinic U12 and would like to confirm the schedule.",
    },
  });

  console.log("Support requests seeded: 1");
}

/* ──────────────────────────────
 * Main
 * ────────────────────────────── */

async function main() {
  const admin = await seedAdmin();
  await seedExtraAdmin();
  const clients = await seedClientUsers();

  const academies = await seedAcademies();
  const ageGroups = await seedAgeGroups();
  const programs = await seedPrograms({ academies, ageGroups });
  await seedTrainingGroups({ programs });
  await seedProgramRegistrations({ clients, programs });

  await seedStaffInvites({ admin });
  await seedAuthArtifacts({ clients });
  await seedSupportRequests({ clients });

  console.log("Seed completed.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
