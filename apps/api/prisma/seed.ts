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

async function seedDevelopmentData() {
  const medications = [
    {
      name: 'Epinephrine',
      description: 'Emergency cardiac medication',
      concentration: '1 mg/mL',
      unit: 'mg',
    },
    {
      name: 'Dopamine',
      description: 'Inotropic support medication',
      concentration: '400 mg/250 mL',
      unit: 'mcg/kg/min',
    },
    {
      name: 'Norepinephrine',
      description: 'Vasopressor for hypotension',
      concentration: '8 mg/250 mL',
      unit: 'mcg/min',
    },
    {
      name: 'Insulin',
      description: 'Blood glucose management',
      concentration: '100 units/mL',
      unit: 'units/hour',
    },
  ];

  for (const medication of medications) {
    const existing = await prisma.medication.findFirst({
      where: { name: medication.name },
    });
    if (!existing) {
      await prisma.medication.create({ data: medication });
    }
  }

  const checklistSteps = [
    {
      title: 'Verify Patient Identity',
      description:
        'Confirm patient name, date of birth, and medical record number',
      order: 1,
    },
    {
      title: 'Review Medication Order',
      description:
        'Verify medication, dose, route, and frequency against provider orders',
      order: 2,
    },
    {
      title: 'Check Allergies',
      description: 'Review patient allergies and medication interactions',
      order: 3,
    },
    {
      title: 'Prepare Equipment',
      description: 'Gather infusion pump, IV tubing, and medication',
      order: 4,
    },
    {
      title: 'Calculate Dose',
      description: 'Verify dosage calculations and concentration',
      order: 5,
    },
    {
      title: 'Label Infusion',
      description: 'Apply medication label with all required information',
      order: 6,
    },
    {
      title: 'Prime Tubing',
      description: 'Prime IV tubing and remove air bubbles',
      order: 7,
    },
    {
      title: 'Connect to Patient',
      description: 'Establish IV access and connect infusion',
      order: 8,
    },
    {
      title: 'Set Pump Parameters',
      description: 'Program infusion pump with correct rate and dose',
      order: 9,
    },
    {
      title: 'Start Infusion',
      description: 'Begin infusion and document start time',
      order: 10,
    },
  ];

  for (const step of checklistSteps) {
    const existing = await prisma.checklistStep.findFirst({
      where: { title: step.title, checklistId: null },
    });
    if (!existing) {
      await prisma.checklistStep.create({ data: step });
    }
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
