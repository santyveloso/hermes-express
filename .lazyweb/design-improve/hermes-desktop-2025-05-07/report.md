# Design Improvement: Hermes Desktop App

## TL;DR
Clean dark foundation, but the sidebar, chat composer, and card layouts lack the polish of tools like Linear, Copilot, and Discord. Focus: **sidebar refinement**, **chat composer polish**, **bento-grid dashboard**, and **sci-fi theme glow**.

---

## Current State

The app has 7 views (Chat, Tasks, Agents, Swarm, Vault, Dashboard, Settings) with:
- 256px sidebar with nav icons + session list + QuickNotes
- Chat view with streaming messages, suggestion chips, file drag-drop
- Agent pool card grid (motion-animated)  
- Dashboard with 4 status cards + health details
- Settings panel with sections (Theme, Connection, Vault, Display, Shortcuts)
- Status bar footer (connection dot, view name, model, sessions, actions)

3 themes: Dark (#0f0f0f), Light (#fff), SciFi (#060b18 with cyan accents)

---

## Improvement Ideas

### 1. Collapsible Sidebar with Icon Mode ⭐

**Current:** Fixed 256px sidebar, nav items at bottom are text+icon, sessions take top space.

**Inspired by:** Deezer (dark sidebar with icon nav), Discord (server list sidebar), VS Code (icon activity bar)

**What to change:**
- Add collapsed mode (64px): show only nav icons, hide session list
- Expand on hover (like VS Code) or toggle button
- Active nav item gets a colored left border indicator (like VS Code's activity bar)

**Sketch:**
```
┌──────────┐  ┌──────┐
│ Sessions  │  │ ☰    │  ← collapsed: icons only
│ ────────  │  │ 💬   │
│ chat 1    │  │ 📋   │
│ chat 2    │  │ 🤖   │
│           │  │ ⚡   │
│ ────────  │  │ 📕   │
│ [Nav]     │  │ 📊   │
│ 💬 Chat   │  │ ⚙️   │
│ 📋 Tasks  │  └──────┘
│ 🤖 Agents │
│ ⚡ Swarm  │
│ 📕 Vault  │
│ 📊 Dash   │
│ ⚙️ Sett   │
└──────────┘
```

**Why this works:** Saves screen real estate on smaller windows, matches desktop app conventions users already know.

---

### 2. Polished Chat Composer with Suggestion Chips Row ⭐

**Current:** Basic textarea, suggestion chips inline above, basic file pending text.

**Inspired by:** Microsoft Copilot (central input with mode selector), Opal.so (quick-reply chips), ChatGPT (multi-row composer)

**What to change:**
- Composer gets a proper container with glass/blur effect
- Suggestion chips move to a collapsible row ABOVE the composer (hide after first use)
- Auto-resize textarea with a character count
- Better file preview pills with remove button

**Sketch:**
```
┌──────────────────────────────────┐
│ Suggestions:                     │
│ [What can you do?] [Help debug]  │  ← collapsible
│ [Deploy latest]                  │
│ ┌────────────────────────────┐   │
│ │ Type a message...     🔊📎 │   │  ← glass-morph composer
│ │                          ↗ │   │
│ └────────────────────────────┘   │
└──────────────────────────────────┘
```

**Why this works:** Cleaner separation between suggestions and input, the glass effect adds visual depth, auto-resize is a basic UX expectation.

---

### 3. Bento-Grid Dashboard ⭐

**Current:** 4 cards in a 2×2 grid + health details below. Clean but basic.

**Inspired by:** DemandForce (performance dashboards), Linear (bento analytics), Apple Health

**What to change:**
- Use bento-grid layout with varying card sizes
- Add mini sparkline charts for metrics (CPU, sessions over time)
- Transform server health into richer cards
- Status overview takes the hero spot (2x width)

**Sketch:**
```
┌─────────────────┬──────────┐
│ API Status      │ Active   │
│ ● Online        │ Sessions │
│ 2h 34m uptime   │   12     │
├────────┬────────┼──────────┤
│ Models │ Memory │ Chat     │
│   8    │  45%   │ Activity │
│        │        │ ▁▃▅▇▆▄▁  │
├────────┴────────┴──────────┤
│ Provider: openrouter       │
│ Model: deepseek-v4         │
└────────────────────────────┘
```

**Why this works:** Bento grids feel modern (used by Linear, Notion, Superhuman). Sparklines give the "aliveness" feel. Varying card sizes create visual hierarchy instead of uniform blocks.

---

### 4. SciFi Theme Glow + Hover Effects

**Current:** SciFi theme has cyan accents but doesn't use them for anything beyond color tokens.

**Inspired by:** Arc Search, Raycast, cyberpunk UI patterns

**What to change:**
- Add subtle cyan glow (`box-shadow` with accent color) on hover for interactive elements in SciFi mode
- Active sidebar item gets a glow effect
- Agent cards in SciFi get a faint border gradient on hover
- Input fields get a cyan focus glow

**CSS example:**
```css
[data-theme="scifi"] button:hover {
  box-shadow: 0 0 12px rgba(0, 240, 255, 0.15);
}
[data-theme="scifi"] .agent-card:hover {
  border-image: linear-gradient(135deg, var(--theme-accent), transparent) 1;
}
```

**Why this works:** The SciFi theme is currently underutilized. A subtle glow system makes it feel genuinely cyberpunk without being distracting.

---

### 5. Agent Pool Card Refinements

**Current:** Cards are solid (emoji avatar, model name, metrics grid, action buttons). Action buttons are icon-only.

**Inspired by:** Glean (AI model hub), Opal (clean cards with progress)

**What to change:**
- Add tooltip text under action button icons (or show on hover)
- Current task shows a real progress indicator (not infinite animation)
- Agent emoji avatar gets a subtle gradient ring/border
- Add "last active" timestamp

**Sketch:**
```
┌─────────────────────┐
│ 🤖  agent-name      ●  ← pulsing status
│     gpt-4           │
│                     │
│ Working  · ACP  · v2│
│                     │
│ ┌──────┬──────┬────┐│
│ │ Upt  │ Tok  │ Tls││  ← metrics
│ │ 2h   │ 1.2K │  5 ││
│ └──────┴──────┴────┘│
│ ████████░░░░ 65%    │  ← real progress
│                     │
│ [■] [❄] [↺] [☠]   │  ← actions with labels
└─────────────────────┘
```

---

### 6. Status Bar Enhancement

**Current:** Thin footer with connection dot, view name, stats, mic/emergency/theme buttons.

**Inspired by:** VS Code (status bar with grouped sections), TestFlight (color-coded status)

**What to change:**
- Group status bar into 3 distinct sections: left (status + view), center (stats), right (actions)
- Connection dot gets a tooltip on hover showing ping/latency
- Add a subtle top separator gradient instead of flat border
- Option to show/hide the status bar (stored in settings)

---

## What's Working

- Dark theme colors are well-chosen — #0f0f0f bg, #1a1a1a sidebar, #252525 panel is a good stack
- Agent pool status pulse animations feel alive
- 3-theme system with CSS variables is clean and maintainable
- Settings panel sections are well-organized with good visual hierarchy
- Keyboard shortcuts are a great power-user feature
- motion (framer-motion) page transitions add polish
- Responsive grid layouts work well at different widths

## All References

| Source | Pattern | Key Insight |
|--------|---------|-------------|
| Deezer [Lazyweb] | Dark sidebar nav | Icons + text in vertical list, active state highlight |
| Opal.so [Lazyweb] | Chat with quick-reply chips | AI chat with mic/send + suggestion chips row |
| Microsoft Copilot [Lazyweb] | Central chat composer | Clean input with mode selector + attachments |
| DemandForce [Lazyweb] | Performance dashboard | Bento-grid cards with visual data |
| Glean [Lazyweb] | AI model hub | Agent cards with model info + status |
| TestFlight [Lazyweb] | Service status bar | Color-coded status with availability indicators |
| Termius [Lazyweb] | Settings dark theme | Grouped sections with clean spacing |
