import { PrismaClient, RoleName } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();
const isProduction = process.env.NODE_ENV === 'production';

interface BootstrapUser {
  email: string;
  firstName: string;
  lastName: string;
  password: string;
}

function requiredEnvironmentValue(name: string): string {
  const value = process.env[name];
  if (!value || value.trim().length === 0) {
    throw new Error(`${name} must be set in production`);
  }
  return value;
}

function getBootstrapUsers(): {
  admin: BootstrapUser;
  clinician: BootstrapUser;
} {
  if (isProduction) {
    return {
      admin: {
        email: requiredEnvironmentValue('BOOTSTRAP_ADMIN_EMAIL'),
        firstName: 'System',
        lastName: 'Administrator',
        password: requiredEnvironmentValue('BOOTSTRAP_ADMIN_PASSWORD'),
      },
      clinician: {
        email: requiredEnvironmentValue('BOOTSTRAP_CLINICIAN_EMAIL'),
        firstName: 'Dr. Jane',
        lastName: 'Smith',
        password: requiredEnvironmentValue('BOOTSTRAP_CLINICIAN_PASSWORD'),
      },
    };
  }

  return {
    admin: {
      email: 'admin@phenol.local',
      firstName: 'System',
      lastName: 'Administrator',
      password: 'admin123',
    },
    clinician: {
      email: 'clinician@phenol.local',
      firstName: 'Dr. Jane',
      lastName: 'Smith',
      password: 'clinician123',
    },
  };
}

async function seedRoles() {
  const adminRole = await prisma.role.upsert({
    where: { name: RoleName.ADMIN },
    update: {},
    create: {
      name: RoleName.ADMIN,
      description: 'System administrator with full access',
    },
  });

  const clinicianRole = await prisma.role.upsert({
    where: { name: RoleName.CLINICIAN },
    update: {},
    create: {
      name: RoleName.CLINICIAN,
      description:
        'Healthcare professional who manages medications and checklists',
    },
  });

  return { adminRole, clinicianRole };
}

async function seedUsers(adminRoleId: string, clinicianRoleId: string) {
  const { admin, clinician } = getBootstrapUsers();
  const [adminPasswordHash, clinicianPasswordHash] = await Promise.all([
    bcrypt.hash(admin.password, 10),
    bcrypt.hash(clinician.password, 10),
  ]);

  await prisma.user.upsert({
    where: { email: admin.email },
    update: {
      firstName: admin.firstName,
      lastName: admin.lastName,
      password: adminPasswordHash,
      roleId: adminRoleId,
    },
    create: {
      email: admin.email,
      firstName: admin.firstName,
      lastName: admin.lastName,
      password: adminPasswordHash,
      roleId: adminRoleId,
    },
  });

  await prisma.user.upsert({
    where: { email: clinician.email },
    update: {
      firstName: clinician.firstName,
      lastName: clinician.lastName,
      password: clinicianPasswordHash,
      roleId: clinicianRoleId,
    },
    create: {
      email: clinician.email,
      firstName: clinician.firstName,
      lastName: clinician.lastName,
      password: clinicianPasswordHash,
      roleId: clinicianRoleId,
    },
  });
}

async function upsertMedication(data: {
  name: string;
  description: string;
  concentration: string;
  unit: string;
}) {
  const existing = await prisma.medication.findFirst({
    where: { name: data.name },
  });
  return existing ?? prisma.medication.create({ data });
}

async function upsertProcessTemplate(data: {
  name: string;
  description: string;
  medicationId?: string;
  steps: Array<{ title: string; description: string; order: number }>;
}) {
  const existing = await prisma.processTemplate.findFirst({
    where: { name: data.name },
    orderBy: [{ isActive: 'desc' }, { version: 'desc' }],
    include: { steps: { orderBy: { order: 'asc' } } },
  });
  if (existing) {
    return existing;
  }

  return prisma.processTemplate.create({
    data: {
      name: data.name,
      description: data.description,
      medicationId: data.medicationId,
      version: 1,
      isActive: true,
      steps: { create: data.steps },
    },
    include: { steps: { orderBy: { order: 'asc' } } },
  });
}

async function upsertVariant(
  medicationId: string,
  label: string,
  packSize: string
) {
  const existing = await prisma.medicationVariant.findFirst({
    where: { medicationId, packSize },
  });
  return (
    existing ??
    prisma.medicationVariant.create({
      data: { medicationId, label, packSize, isActive: true },
    })
  );
}

async function seedStockDelivery(
  medicationId: string,
  supplierReference: string,
  receivedAt: string,
  lines: Array<{
    variantId: string;
    lotNumber: string;
    expiry: string;
    expiresAt: string;
    quantity: number;
  }>
) {
  const existing = await prisma.medicationStockDelivery.findFirst({
    where: { medicationId, supplierReference },
  });
  if (existing) return existing;

  return prisma.medicationStockDelivery.create({
    data: {
      medicationId,
      supplierReference,
      receivedAt: new Date(receivedAt),
      vials: {
        create: lines.flatMap((line) =>
          Array.from({ length: line.quantity }, () => ({
            variantId: line.variantId,
            lotNumber: line.lotNumber,
            expiry: line.expiry,
            expiresAt: new Date(line.expiresAt),
          }))
        ),
      },
    },
  });
}

async function upsertPatient(reference: string, displayLabel: string) {
  const existing = await prisma.patient.findUnique({ where: { reference } });
  if (existing) {
    return existing;
  }
  return prisma.patient.create({
    data: { reference, displayLabel, status: 'ACTIVE' },
  });
}

async function seedDevelopmentData() {
  const epinephrine = await upsertMedication({
    name: 'Epinephrine',
    description: 'Emergency cardiac medication',
    concentration: '1 mg/mL',
    unit: 'mg',
  });
  const immunoglobulin = await upsertMedication({
    name: 'Immunoglobulin',
    description: 'Subcutaneous immunoglobulin infusion',
    concentration: '20 g/200 mL',
    unit: 'g',
  });
  await upsertMedication({
    name: 'Dopamine',
    description: 'Inotropic support medication',
    concentration: '400 mg/250 mL',
    unit: 'mcg/kg/min',
  });
  await upsertMedication({
    name: 'Insulin',
    description: 'Blood glucose management',
    concentration: '100 units/mL',
    unit: 'units/hour',
  });

  const tenMl = await upsertVariant(immunoglobulin.id, '10 mL vial', '10mL');
  const eightMl = await upsertVariant(immunoglobulin.id, '8 mL vial', '8mL');
  const twoMl = await upsertVariant(immunoglobulin.id, '2 mL vial', '2mL');

  await seedStockDelivery(immunoglobulin.id, 'PH-DEL-001', '2026-01-15', [
    {
      variantId: tenMl.id,
      lotNumber: 'PH-123Q',
      expiry: '04/2027',
      expiresAt: '2027-04-30T00:00:00.000Z',
      quantity: 12,
    },
  ]);
  await seedStockDelivery(immunoglobulin.id, 'PH-DEL-002', '2026-03-01', [
    {
      variantId: tenMl.id,
      lotNumber: 'PH-156Y',
      expiry: '06/2027',
      expiresAt: '2027-06-30T00:00:00.000Z',
      quantity: 10,
    },
    {
      variantId: eightMl.id,
      lotNumber: 'PH-156K',
      expiry: '06/2027',
      expiresAt: '2027-06-30T00:00:00.000Z',
      quantity: 2,
    },
    {
      variantId: twoMl.id,
      lotNumber: 'PH-156P',
      expiry: '06/2027',
      expiresAt: '2027-06-30T00:00:00.000Z',
      quantity: 2,
    },
  ]);

  const scigTemplate = await upsertProcessTemplate({
    name: 'SCIg infusion',
    description: 'Subcutaneous immunoglobulin infusion process',
    medicationId: immunoglobulin.id,
    steps: [
      {
        title: 'Confirm patient reference',
        description: 'Check the selected patient against the run record',
        order: 1,
      },
      {
        title: 'Review medication order',
        description: 'Verify medication, dose, route and frequency',
        order: 2,
      },
      {
        title: 'Check allergies',
        description: 'Review known allergies and interactions',
        order: 3,
      },
      {
        title: 'Prepare equipment',
        description: 'Gather pump, tubing and medication',
        order: 4,
      },
      {
        title: 'Calculate dose',
        description: 'Verify dosage calculation and concentration',
        order: 5,
      },
      {
        title: 'Label infusion',
        description: 'Apply the required medication label',
        order: 6,
      },
      {
        title: 'Connect and start infusion',
        description: 'Establish access, connect and start the infusion',
        order: 7,
      },
    ],
  });

  await upsertProcessTemplate({
    name: 'Standard observations',
    description: 'Routine observations process without medication',
    steps: [
      {
        title: 'Confirm patient reference',
        description: 'Check the selected patient against the run record',
        order: 1,
      },
      {
        title: 'Record baseline observations',
        description: 'Record the required baseline observations',
        order: 2,
      },
      {
        title: 'Repeat observations',
        description: 'Repeat observations at the required interval',
        order: 3,
      },
      {
        title: 'Escalate abnormal findings',
        description: 'Follow the escalation process for abnormal findings',
        order: 4,
      },
    ],
  });

  await upsertProcessTemplate({
    name: 'Emergency infusion',
    description: 'Emergency medication infusion process',
    medicationId: epinephrine.id,
    steps: [
      {
        title: 'Confirm patient reference',
        description: 'Check the selected patient against the run record',
        order: 1,
      },
      {
        title: 'Confirm emergency indication',
        description: 'Verify the indication and prescribed dose',
        order: 2,
      },
      {
        title: 'Prepare emergency equipment',
        description: 'Gather infusion and resuscitation equipment',
        order: 3,
      },
      {
        title: 'Administer and monitor',
        description: 'Administer the infusion and monitor the patient',
        order: 4,
      },
    ],
  });

  const alex = await upsertPatient('PT-DEMO0001', 'AlexM');
  await upsertPatient('PT-DEMO0002', 'SamR');
  await prisma.patient.upsert({
    where: { reference: 'PT-DEMO0003' },
    update: {},
    create: {
      reference: 'PT-DEMO0003',
      displayLabel: 'ArchivedA',
      status: 'ARCHIVED',
    },
  });

  const clinician = await prisma.user.findUnique({
    where: { email: 'clinician@phenol.local' },
    select: { id: true },
  });
  if (!clinician) {
    throw new Error('Development clinician was not seeded');
  }

  const existingRun = await prisma.checklistRun.findFirst({
    where: { patientId: alex.id, templateId: scigTemplate.id },
    select: { id: true },
  });
  if (!existingRun) {
    await prisma.checklistRun.create({
      data: {
        patientId: alex.id,
        templateId: scigTemplate.id,
        templateVersion: scigTemplate.version,
        clinicianId: clinician.id,
        status: 'DRAFT',
        notes: 'Sample local run. Do not add identifying patient details.',
        steps: {
          create: scigTemplate.steps.map((step) => ({
            title: step.title,
            description: step.description,
            order: step.order,
          })),
        },
      },
    });
  }
}

async function main() {
  console.log('Starting database seeding...');

  const { adminRole, clinicianRole } = await seedRoles();
  await seedUsers(adminRole.id, clinicianRole.id);

  if (!isProduction) {
    await seedDevelopmentData();
    console.log('Development sample data created');
  }

  console.log('Database seeding completed successfully!');
}

main()
  .catch((error) => {
    console.error('Error during seeding:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
