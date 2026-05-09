#!/bin/bash
echo "📍 Servindo Hermes Desktop em http://localhost:5173"
echo "   API server precisa de estar a correr: hermes gateway run"
echo ""
cd ~/hermes-desktop
npx vite preview --port 5173 --host 127.0.0.1
