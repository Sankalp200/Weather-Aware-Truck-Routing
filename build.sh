#!/usr/bin/env bash
# Render build: builds the React app, then installs the Django backend.
set -euo pipefail
cd "$(dirname "$0")"

# Use Node if the build image has it; otherwise download it.
if ! command -v npm >/dev/null 2>&1; then
  echo "Installing Node.js..."
  NODE_VERSION="22.12.0"
  mkdir -p .node
  curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-x64.tar.xz" | tar -xJ -C .node --strip-components=1
  export PATH="$PWD/.node/bin:$PATH"
fi

echo "Building the frontend..."
(cd frontend && npm ci && npm run build)

echo "Installing the backend..."
pip install -r backend/requirements.txt
(cd backend && python manage.py collectstatic --noinput -v 0)
