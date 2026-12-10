#!/usr/bin/env bash
cd "$(dirname "$0")"

PY=""
for cmd in python python3 py; do
  if command -v "$cmd" >/dev/null 2>&1 && "$cmd" --version >/dev/null 2>&1; then
    PY="$cmd"
    break
  fi
done

if [ -z "$PY" ]; then
  echo "Python not found. Install Python 3 and try again."
  exit 1
fi
echo "Using $PY ($("$PY" --version 2>&1))"

if ! command -v npm >/dev/null 2>&1; then
  echo "npm not found. Install Node.js and try again."
  exit 1
fi

find_venv_python() {
  if [ -f backend/venv/Scripts/python.exe ]; then
    echo backend/venv/Scripts/python.exe
  elif [ -f backend/venv/bin/python ]; then
    echo backend/venv/bin/python
  fi
}

VENV_PY=$(find_venv_python)
if [ -z "$VENV_PY" ] || ! "$VENV_PY" --version >/dev/null 2>&1; then
  echo "Creating Python virtual environment..."
  rm -rf backend/venv
  "$PY" -m venv backend/venv || exit 1
  VENV_PY=$(find_venv_python)
fi

echo "Installing backend packages..."
"$VENV_PY" -m pip install -q --disable-pip-version-check -r backend/requirements.txt || exit 1

if [ ! -d frontend/node_modules ]; then
  echo "Installing frontend packages..."
  (cd frontend && npm install) || exit 1
fi

echo "Setting up the database..."
"$VENV_PY" backend/manage.py migrate --noinput -v 0 || exit 1

echo "Starting backend on http://localhost:8000"
"$VENV_PY" backend/manage.py runserver 8000 --noreload &
BACKEND_PID=$!
trap 'kill $BACKEND_PID 2>/dev/null' EXIT INT TERM

echo "Starting frontend on http://localhost:5173"
cd frontend && npm run dev
