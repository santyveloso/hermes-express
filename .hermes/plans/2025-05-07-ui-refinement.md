# UI Refinement Implementation Plan

**Goal:** Implement 6 UI improvements for Hermes Desktop App — collapsible sidebar, polished composer, bento dashboard, SciFi glow, agent card polish, enhanced status bar.

**Strategy:** One improvement at a time, validate after each, commit.

---

### Task 1: Collapsible Sidebar with Icon Mode

**Files:** `src/components/SessionSidebar.tsx`

Add a collapsed state (64px width) showing only nav icons. Toggle via button or Ctrl+B. Active nav item gets a left border indicator.

---

### Task 2: Polished Chat Composer

**Files:** `src/components/ChatView.tsx`

Glass-morph composer container, suggestion chips in collapsible row above input, auto-resize textarea, better file preview pills.

---

### Task 3: Bento-Grid Dashboard

**Files:** `src/components/Dashboard.tsx`, `src/index.css`

Bento-grid layout with varying card sizes, mini sparkline charts, richer server health cards.

---

### Task 4: SciFi Theme Glow Effects

**Files:** `src/index.css`, key components

Add `box-shadow` glow on hover for SciFi theme, gradient borders on agent cards, cyan focus glow on inputs.

---

### Task 5: Agent Pool Card Refinements

**Files:** `src/components/AgentPool.tsx`

Tooltips on action buttons, gradient avatar rings, real progress indicators, "last active" timestamp.

---

### Task 6: Enhanced Status Bar

**Files:** `src/App.tsx`

3-section layout (left: status+view, center: stats, right: actions), ping tooltip, gradient separator.
