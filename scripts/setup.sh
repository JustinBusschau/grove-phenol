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

# Check if Docker Compose is installed
if ! command -v docker-compose &> /dev/null; then
    echo "Docker Compose is not installed. Please install Docker Compose first."
    exit 1
fi

# Install dependencies
echo "Installing dependencies..."
pnpm install

# Build shared packages
echo "Building shared packages..."
pnpm --filter @phenol/types build

# Copy environment file and generate a local JWT secret
if [ ! -f .env ]; then
    echo "Creating .env file from template..."
    cp .env.example .env
    node -e "const fs=require('fs');const p='.env';const s=require('crypto').randomBytes(48).toString('base64');fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace(/^JWT_SECRET=.*$/m,'JWT_SECRET=\"'+s+'\"'))"
    echo "Generated a local JWT_SECRET. Update any other .env values you need."
fi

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
