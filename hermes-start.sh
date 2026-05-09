#!/bin/bash
# Hermes Desktop — start everything
echo "🚀 Starting Hermes Desktop..."

# 1. Gateway (se não estiver a correr)
if ! curl -sf http://localhost:8642/health > /dev/null 2>&1; then
    echo "📍 Starting gateway..."
    hermes gateway run &
    sleep 3
fi

# 2. Bridge
if ! curl -sf http://127.0.0.1:8643/v1/status > /dev/null 2>&1; then
    echo "📍 Starting bridge..."
    python3 ~/hermes-desktop/bridge.py &
    sleep 1
fi

# 3. Frontend
echo "📍 Starting frontend..."
cd ~/hermes-desktop
npm run dev
