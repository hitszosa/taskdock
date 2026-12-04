export const BOARD_STYLES = `
:host {
  display: block;
  box-sizing: border-box;
  font-family: var(--td-font-sans, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
  color: var(--td-fg, #0f172a);
  --td-accent-fallback: #2563eb;
  --td-bg-int: var(--td-bg, #f8fafc);
  --td-surface-int: var(--td-surface, #ffffff);
  --td-surface-sub-int: var(--td-surface-sub, #f1f5f9);
  --td-fg-int: var(--td-fg, #0f172a);
  --td-fg-sec-int: var(--td-fg-secondary, #475569);
  --td-fg-muted-int: var(--td-fg-muted, #64748b);
  --td-border-int: var(--td-border, #e2e8f0);
  --td-border-strong-int: var(--td-border-strong, #cbd5e1);
  --td-radius-int: var(--td-radius, 14px);
  --td-good-bg: #ecfdf5;
  --td-good-fg: #047857;
  --td-good-bd: #a7f3d0;
  --td-good-dot: #10b981;
  --td-warn-bg: #fffbeb;
  --td-warn-fg: #b45309;
  --td-warn-bd: #fde68a;
  --td-warn-dot: #f59e0b;
  --td-adv-bg: #fef2f2;
  --td-adv-fg: #b91c1c;
  --td-adv-bd: #fecaca;
  --td-adv-dot: #ef4444;
  --td-code-bg: #0f172a;
  --td-code-fg: #e2e8f0;
  --td-code-bd: #1e293b;
  --td-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
}

:host([data-td-theme="dark"]) {
  color: var(--td-fg, #f1f5f9);
  --td-bg-int: var(--td-bg, #0b1120);
  --td-surface-int: var(--td-surface, #111827);
  --td-surface-sub-int: var(--td-surface-sub, #1e293b);
  --td-fg-int: var(--td-fg, #f1f5f9);
  --td-fg-sec-int: var(--td-fg-secondary, #cbd5e1);
  --td-fg-muted-int: var(--td-fg-muted, #94a3b8);
  --td-border-int: var(--td-border, #1f2937);
  --td-border-strong-int: var(--td-border-strong, #334155);
  --td-good-bg: rgba(16, 185, 129, 0.14);
  --td-good-fg: #6ee7b7;
  --td-good-bd: rgba(16, 185, 129, 0.35);
  --td-warn-bg: rgba(245, 158, 11, 0.14);
  --td-warn-fg: #fcd34d;
  --td-warn-bd: rgba(245, 158, 11, 0.35);
  --td-adv-bg: rgba(239, 68, 68, 0.14);
  --td-adv-fg: #fca5a5;
  --td-adv-bd: rgba(239, 68, 68, 0.35);
  --td-code-bg: #020617;
  --td-code-fg: #e2e8f0;
  --td-code-bd: #1e293b;
  --td-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
}

*, *::before, *::after { box-sizing: border-box; }

.td-wrap {
  color: var(--td-fg-int);
  font-size: 14px;
  line-height: 1.5;
  position: relative;
}

.td-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.td-title-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.td-title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: var(--td-fg-int);
}

.td-count {
  font-family: var(--td-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--td-surface-sub-int);
  border: 1px solid var(--td-border-int);
  color: var(--td-fg-sec-int);
}

.td-toolbar {
  background: var(--td-surface-int);
  border: 1px solid var(--td-border-int);
  border-radius: var(--td-radius-int);
  padding: 12px;
  box-shadow: var(--td-shadow);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.td-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.td-search {
  flex: 1 1 200px;
  min-width: 0;
  padding: 7px 11px;
  border-radius: 10px;
  border: 1px solid var(--td-border-int);
  background: var(--td-bg-int);
  color: var(--td-fg-int);
  font-size: 13px;
  outline: none;
}

.td-search:focus {
  border-color: var(--td-accent, var(--td-accent-fallback));
}

.td-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 9px;
  border: 1px solid var(--td-border-int);
  background: var(--td-surface-sub-int);
  color: var(--td-fg-sec-int);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
  transition: border-color 0.15s ease, opacity 0.15s ease;
}

.td-btn:hover { border-color: var(--td-border-strong-int); }

.td-btn-active {
  background: var(--td-accent, var(--td-accent-fallback));
  border-color: var(--td-accent, var(--td-accent-fallback));
  color: #ffffff;
}

.td-btn-primary {
  background: var(--td-accent, var(--td-accent-fallback));
  border-color: var(--td-accent, var(--td-accent-fallback));
  color: #ffffff;
}

.td-btn-primary:hover { opacity: 0.92; }

.td-btn-good {
  background: var(--td-good-bg);
  border-color: var(--td-good-bd);
  color: var(--td-good-fg);
}

.td-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding-top: 8px;
  border-top: 1px solid var(--td-border-int);
}

.td-tab {
  padding: 4px 9px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--td-fg-muted-int);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.td-tab-active {
  background: var(--td-surface-sub-int);
  border-color: var(--td-border-int);
  color: var(--td-fg-int);
}

.td-grid {
  margin-top: 14px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
  gap: 12px;
}

.td-list {
  margin-top: 14px;
  border: 1px solid var(--td-border-int);
  border-radius: var(--td-radius-int);
  background: var(--td-surface-int);
  overflow: hidden;
  box-shadow: var(--td-shadow);
}

.td-card {
  background: var(--td-surface-int);
  border: 1px solid var(--td-border-int);
  border-radius: var(--td-radius-int);
  padding: 15px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 12px;
  box-shadow: var(--td-shadow);
  transition: border-color 0.15s ease;
}

.td-card:hover { border-color: var(--td-border-strong-int); }

.td-compact-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  border-top: 1px solid var(--td-border-int);
}

.td-compact-row:first-child { border-top: none; }

.td-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.td-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid var(--td-border-int);
  background: var(--td-surface-sub-int);
  color: var(--td-fg-sec-int);
  font-size: 11px;
  font-weight: 600;
}

.td-pill-mono {
  border-radius: 6px;
  font-family: var(--td-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
}

.td-pill-good { background: var(--td-good-bg); border-color: var(--td-good-bd); color: var(--td-good-fg); }
.td-pill-warn { background: var(--td-warn-bg); border-color: var(--td-warn-bd); color: var(--td-warn-fg); }
.td-pill-adv  { background: var(--td-adv-bg);  border-color: var(--td-adv-bd);  color: var(--td-adv-fg); }
.td-pill-ready {
  background: color-mix(in srgb, var(--td-accent, var(--td-accent-fallback)) 12%, transparent);
  border-color: color-mix(in srgb, var(--td-accent, var(--td-accent-fallback)) 35%, transparent);
  color: var(--td-accent, var(--td-accent-fallback));
}

.td-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  display: inline-block;
}

.td-card-title {
  display: block;
  width: 100%;
  margin: 8px 0 0;
  padding: 0;
  border: none;
  background: transparent;
  text-align: left;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.35;
  color: var(--td-fg-int);
  cursor: pointer;
}

.td-card-title:hover { color: var(--td-accent, var(--td-accent-fallback)); }

.td-summary {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--td-fg-sec-int);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.td-entries {
  margin-top: 8px;
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.td-entry {
  font-family: var(--td-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--td-bg-int);
  border: 1px solid var(--td-border-int);
  color: var(--td-fg-sec-int);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.td-card-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--td-border-int);
}

.td-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--td-fg-muted-int);
}

.td-avatar {
  width: 18px;
  height: 18px;
  border-radius: 999px;
  border: 1px solid var(--td-border-int);
  object-fit: cover;
  vertical-align: middle;
}

.td-state-box {
  margin-top: 14px;
  padding: 28px 18px;
  border: 1px solid var(--td-border-int);
  border-radius: var(--td-radius-int);
  background: var(--td-surface-int);
  text-align: center;
  color: var(--td-fg-sec-int);
}

.td-footer {
  margin-top: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: var(--td-fg-muted-int);
}

.td-footer a {
  color: var(--td-fg-muted-int);
  text-decoration: none;
}

.td-footer a:hover { text-decoration: underline; }

.td-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: rgba(2, 6, 23, 0.56);
  display: flex;
  justify-content: flex-end;
}

.td-drawer {
  width: min(100vw, 560px);
  height: 100%;
  background: var(--td-surface-int);
  color: var(--td-fg-int);
  border-left: 1px solid var(--td-border-int);
  display: flex;
  flex-direction: column;
  box-shadow: -8px 0 30px rgba(0, 0, 0, 0.25);
}

.td-drawer-head {
  padding: 16px 18px;
  border-bottom: 1px solid var(--td-border-int);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.td-drawer-body {
  padding: 16px 18px;
  overflow-y: auto;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.td-section-box {
  padding: 12px;
  border-radius: 12px;
  border: 1px solid var(--td-border-int);
  background: var(--td-surface-sub-int);
}

.td-section-label {
  font-family: var(--td-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--td-fg-muted-int);
  margin: 0 0 8px;
}

.td-text-block {
  margin: 0;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--td-border-int);
  background: var(--td-bg-int);
  color: var(--td-fg-sec-int);
  white-space: pre-wrap;
  font-size: 13px;
}

.td-checklist {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.td-checklist li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--td-border-int);
  background: var(--td-bg-int);
  font-size: 13px;
  color: var(--td-fg-sec-int);
}

.td-check-idx {
  font-family: var(--td-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 10px;
  font-weight: 700;
  min-width: 18px;
  height: 18px;
  border-radius: 5px;
  border: 1px solid var(--td-border-strong-int);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--td-accent, var(--td-accent-fallback));
  flex-shrink: 0;
}

.td-pre {
  margin: 0;
  padding: 11px 12px;
  border-radius: 10px;
  border: 1px solid var(--td-code-bd);
  background: var(--td-code-bg);
  color: var(--td-code-fg);
  font-family: var(--td-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 11.5px;
  line-height: 1.5;
  overflow-x: auto;
  white-space: pre-wrap;
  max-height: 240px;
}

.td-toast {
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 10000;
  padding: 9px 14px;
  border-radius: 10px;
  background: var(--td-code-bg);
  color: var(--td-code-fg);
  border: 1px solid var(--td-code-bd);
  font-size: 12px;
  font-weight: 600;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
}
`
