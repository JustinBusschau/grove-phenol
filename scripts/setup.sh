#!/bin/bash

# Phenol Setup Script
# This script sets up the development environment for Phenol

set -e

echo "Setting up Phenol development environment..."

# Check if pnpm is installed
if ! command -v pnpm &> /dev/null; then
    echo "pnpm is not installed. Installing pnpm..."
    npm install -g pnpm
fi

# Check if Docker is installed
if ! command -v docker &> /dev/null; then
    echo "Docker is not installed. Please install Docker first."
    exit 1
fi

# Check if the Docker Compose plugin is installed
if ! docker compose version >/dev/null 2>&1; then
    echo "Docker Compose is not installed. Please install the Docker Compose plugin first."
    exit 1
fi

# Install dependencies
echo "Installing dependencies..."
pnpm install

# Build shared packages
echo "Building shared packages..."
pnpm --filter @phenol/types build

# Copy the environment template and rotate the example JWT secret.
if [ ! -f .env ]; then
    echo "Creating .env file from template..."
    cp .env.example .env
fi

node <<'NODE'
const fs = require('fs');
const crypto = require('crypto');

const envPath = '.env';
const placeholders = new Set([
  'your-secret-key',
  'your-super-secret-jwt-key-change-in-production',
  'replace-with-a-long-random-secret',
]);
const text = fs.readFileSync(envPath, 'utf8');
const match = text.match(/^JWT_SECRET=(.*)$/m);
const current = match
  ? match[1].trim().replace(/^["']|["']$/g, '')
  : '';

if (!match || current.length === 0 || placeholders.has(current)) {
  const secret = crypto.randomBytes(48).toString('base64');
  const replacement = `JWT_SECRET="${secret}"`;
  const updated = match
    ? text.replace(/^JWT_SECRET=.*$/m, replacement)
    : `${text.trimEnd()}\n${replacement}\n`;
  fs.writeFileSync(envPath, updated);
  console.log('Generated a local JWT_SECRET.');
} else {
  console.log('Keeping the existing JWT_SECRET.');
}
NODE

# Export the root .env so Prisma CLI commands can read DATABASE_URL
set -a
. ./.env
set +a

# Start Docker services
echo "Starting Docker services..."
docker compose -f docker-compose.dev.yml up -d postgres

# Wait for PostgreSQL to be ready
echo "Waiting for PostgreSQL to be ready..."
sleep 10

# Run database migrations
echo "Running database migrations..."
pnpm --filter @phenol/api prisma:migrate

# Seed database with initial data
echo "Seeding database..."
pnpm --filter @phenol/api prisma:seed

echo "Setup complete!"
echo ""
echo "Next steps:"
echo "1. Update .env file with any configuration you still need"
echo "2. Start the development environment: docker compose -f docker-compose.dev.yml up"
echo "3. Visit http://localhost:23000 for the frontend"
echo "4. Visit http://localhost:23001/api/docs for the API documentation"
echo "5. Visit http://localhost:29000 for SonarQube (admin/admin)"
