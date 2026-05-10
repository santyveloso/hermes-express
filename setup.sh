#!/usr/bin/env bash
set -e

# ── Hermes Express — Web Setup Script ──────────────────────────────────────────
# Run this to get the web version up and running quickly.
# Usage: bash setup.sh

BOLD='\033[1m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${CYAN}${BOLD}"
echo "  ╔══════════════════════════════════════════╗"
echo "  ║       Hermes Express — Setup            ║"
echo "  ╚══════════════════════════════════════════╝"
echo -e "${NC}"

# ── 1. Prerequisites ───────────────────────────────────────────────────────────

echo -e "${YELLOW}[1/5] Checking prerequisites...${NC}"

command -v node >/dev/null 2>&1 || { echo -e "${RED}Node.js is required. Install from https://nodejs.org${NC}"; exit 1; }
echo -e "  ${GREEN}✓${NC} Node.js $(node -v)"

command -v npm >/dev/null 2>&1 || { echo -e "${RED}npm is required.${NC}"; exit 1; }
echo -e "  ${GREEN}✓${NC} npm $(npm -v)"

command -v python3 >/dev/null 2>&1 || { echo -e "${RED}Python 3 is required.${NC}"; exit 1; }
echo -e "  ${GREEN}✓${NC} Python 3"

if command -v hermes >/dev/null 2>&1; then
    echo -e "  ${GREEN}✓${NC} Hermes CLI found"
else
    echo -e "  ${YELLOW}⚠${NC} Hermes CLI not found — install from https://hermes-agent.nousresearch.com"
    echo -e "  ${YELLOW}⚠${NC} You can still build the UI, but it won't connect without a running gateway."
fi

# ── 2. Install dependencies ─────────────────────────────────────────────────────

echo -e "\n${YELLOW}[2/5] Installing npm dependencies...${NC}"
npm install --loglevel=warn 2>&1 | tail -3
echo -e "  ${GREEN}✓${NC} Dependencies installed"

# ── 3. Configure environment ────────────────────────────────────────────────────

echo -e "\n${YELLOW}[3/5] Configuring environment...${NC}"
node scripts/setup-config.mjs
echo -e "  ${GREEN}✓${NC} Environment configured"

# ── 4. Build frontend ──────────────────────────────────────────────────────────

echo -e "\n${YELLOW}[4/5] Building frontend...${NC}"
if npm run build 2>&1 | tail -1 | grep -q "built in"; then
    echo -e "  ${GREEN}✓${NC} Build successful"
else
    echo -e "  ${YELLOW}⚠${NC} Build had issues — run npm run build for full output"
fi

# ── 5. Done ─────────────────────────────────────────────────────────────────────

echo -e "\n${YELLOW}[5/5] Setup complete!${NC}"
echo ""
echo -e "${GREEN}${BOLD}  To start Hermes Express:${NC}"
echo ""
echo -e "  ${CYAN}  1. Make sure Hermes Gateway is running:${NC}"
echo -e "     hermes gateway run"
echo ""
echo -e "  ${CYAN}  2. Start the development server:${NC}"
echo -e "     npm run dev"
echo ""
echo -e "  ${CYAN}  3. Open in your browser:${NC}"
echo -e "     http://localhost:5173"
echo ""
echo -e "  ${CYAN}  Agent setup prompt generated at:${NC}"
echo -e "     .hermes/express-setup-prompt.md"
echo ""
echo -e "  ${BOLD}Happy prompting!${NC} 🚀"
