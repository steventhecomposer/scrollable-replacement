import { EditorView } from "@codemirror/view";

export interface CustomPreset {
  label: string;
  inner: string;   // e.g. "!Alpha|Beta|Gamma" or "Word1|Word2"
  local: boolean;  // per-page state
}

interface BuiltinPreset {
  label: string;
  detail: string;
  inner: string;
}

const BUILTINS: BuiltinPreset[] = [
  { label: "1 → 10",                 detail: "numeric scale",   inner: "!1|2|3|4|5|6|7|8|9|10" },
  { label: "1 → 5",                  detail: "star rating",     inner: "!1|2|3|4|5"              },
  { label: "Low / Medium / High",    detail: "priority",        inner: "!Low|Medium|High"        },
  { label: "Draft / Review / Final", detail: "status",          inner: "!Draft|Review|Final"     },
  { label: "Yes / No",               detail: "binary",          inner: "!Yes|No"                 },
  { label: "🔴 / 🟡 / 🟢",           detail: "traffic light",   inner: "!🔴|🟡|🟢"               },
  { label: "Free text…",             detail: "vault-wide",      inner: ""                        },
];

export interface PresetMenuCallbacks {
  customPresets: CustomPreset[];
  onSave: (preset: CustomPreset) => void;
  onDelete: (index: number) => void;
}

// Removes the open menu's document listeners.
let cleanupMenu: (() => void) | null = null;

export function showPresetMenu(view: EditorView, cb: PresetMenuCallbacks): void {
  // Don't replace the add-form while the user is typing in it
  const existing = document.getElementById("sr-preset-menu");
  if (existing?.dataset.mode === "form") return;
  dismissPresetMenu();

  const menu = createDiv({ cls: "sr-preset-menu", attr: { id: "sr-preset-menu" } });

  const applyInner = (inner: string) => {
    if (!inner) return;
    const sel = view.state.selection.main;
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert: inner },
      selection: { anchor: sel.from + inner.length + 2 },
    });
    view.focus();
  };

  // Built-in presets
  for (const preset of BUILTINS) {
    menu.appendChild(makeItem(
      preset.label, preset.detail, false,
      () => { dismissPresetMenu(); applyInner(preset.inner); }
    ));
  }

  // Divider + custom presets (if any)
  if (cb.customPresets.length > 0) {
    menu.appendChild(makeDivider("Custom"));

    cb.customPresets.forEach((preset, i) => {
      const detail = preset.local ? "per page" : "vault-wide";
      const item = makeItem(preset.label, detail, true, () => {
        dismissPresetMenu();
        applyInner(preset.inner);
      });

      // Delete button
      const del = createEl("button", { cls: "sr-preset-delete", text: "×" });
      del.title = "Delete preset";
      del.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        cb.onDelete(i);
        dismissPresetMenu();
        showPresetMenu(view, { ...cb }); // cb.customPresets already mutated by onDelete
      });
      item.appendChild(del);
      menu.appendChild(item);
    });
  }

  // Add custom
  menu.appendChild(makeDivider());
  const addItem = makeItem("＋ Add custom…", "save for reuse", false, () => {
    showAddForm(menu, (preset) => {
      cb.onSave(preset);
      dismissPresetMenu();
      showPresetMenu(view, cb); // cb.customPresets already mutated by onSave
    });
  });
  menu.appendChild(addItem);

  document.body.appendChild(menu);
  positionMenu(menu, view);
  attachKeyboard(menu, cb, view);
}

function makeItem(
  label: string,
  detail: string,
  custom: boolean,
  onClick: () => void
): HTMLElement {
  const item = createDiv({ cls: "sr-preset-item" + (custom ? " sr-preset-custom" : "") });
  item.createSpan({ cls: "sr-preset-label", text: label });
  item.createSpan({ cls: "sr-preset-detail", text: detail });
  item.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); onClick(); });
  return item;
}

function makeDivider(label?: string): HTMLElement {
  return createDiv({ cls: "sr-preset-divider", text: label });
}

function showAddForm(menu: HTMLElement, onSave: (p: CustomPreset) => void): void {
  menu.dataset.mode = "form";
  menu.replaceChildren();

  menu.createDiv({ cls: "sr-preset-divider", text: "New preset" });

  const labelInput = makeInput("Name  e.g. A / B / C");
  const altsInput  = makeInput("Options  e.g. A | B | C");
  menu.appendChild(labelInput);
  menu.appendChild(altsInput);

  // Per-page toggle
  const toggleRow = menu.createDiv({ cls: "sr-preset-toggle-row" });
  const checkbox = toggleRow.createEl("input", { type: "checkbox", attr: { id: "sr-local-toggle" } });
  checkbox.checked = true;
  toggleRow.createEl("label", { text: "Per page (independent per note)", attr: { for: "sr-local-toggle" } });

  // Buttons
  const btnRow = menu.createDiv({ cls: "sr-preset-btn-row" });
  const saveBtn = btnRow.createEl("button", { cls: "sr-preset-save-btn mod-cta", text: "Save" });
  const cancelBtn = btnRow.createEl("button", { cls: "sr-preset-cancel-btn", text: "Cancel" });

  labelInput.focus();

  saveBtn.addEventListener("mousedown", (e) => {
    e.preventDefault();
    e.stopPropagation(); // otherwise the reopened menu reads this as an outside click
    const label = labelInput.value.trim();
    const alts  = altsInput.value.trim();
    if (!label || !alts) return;

    const local = checkbox.checked;
    const alternatives = alts.split("|").map(s => s.trim()).filter(Boolean).join("|");
    const inner = (local ? "!" : "") + alternatives;

    onSave({ label, inner, local });
  });

  cancelBtn.addEventListener("mousedown", (e) => {
    e.preventDefault();
    dismissPresetMenu();
  });
}

function makeInput(placeholder: string): HTMLInputElement {
  const input = createEl("input", { type: "text", placeholder, cls: "sr-preset-input" });
  // Prevent keydown events from propagating to the menu keyboard handler
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { dismissPresetMenu(); return; }
    e.stopPropagation();
  });
  return input;
}

function positionMenu(menu: HTMLElement, view: EditorView): void {
  const menuW = 260;
  let top = window.innerHeight / 2;
  let left = window.innerWidth / 2 - menuW / 2;

  const sel = view.state.selection.main;
  const coords = view.coordsAtPos(sel.from);
  if (coords) {
    top = coords.bottom + 4;
    left = coords.left;
  } else {
    const cursorEl = view.dom.querySelector<HTMLElement>(".cm-cursor, .cm-cursor-primary");
    if (cursorEl) {
      const r = cursorEl.getBoundingClientRect();
      if (r.top) { top = r.bottom + 4; left = r.left; }
    }
  }

  const menuH = menu.offsetHeight || 360;
  if (top + menuH > window.innerHeight - 8) top = top - menuH - 8;
  if (left + menuW > window.innerWidth - 8) left = window.innerWidth - menuW - 8;
  menu.style.top = `${top}px`;
  menu.style.left = `${left}px`;
}

function attachKeyboard(menu: HTMLElement, cb: PresetMenuCallbacks, view: EditorView): void {
  const getItems = () => Array.from(menu.querySelectorAll<HTMLElement>(".sr-preset-item"));
  let activeIndex = -1;

  const setActive = (i: number) => {
    const items = getItems();
    items[activeIndex]?.classList.remove("sr-preset-active");
    activeIndex = (i + items.length) % items.length;
    items[activeIndex]?.classList.add("sr-preset-active");
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown")  { e.preventDefault(); e.stopPropagation(); setActive(activeIndex + 1); return; }
    if (e.key === "ArrowUp")    { e.preventDefault(); e.stopPropagation(); setActive(activeIndex - 1); return; }
    if (e.key === "Enter" && activeIndex >= 0) {
      e.preventDefault(); e.stopPropagation();
      getItems()[activeIndex]?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      return;
    }
    const active = document.activeElement;
    const typingInForm = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
    if (typingInForm) return;
    if (e.key === "Escape" || e.key.length === 1 || e.key === "Backspace") {
      dismissPresetMenu();
    }
  };
  const onOutside = (e: MouseEvent) => {
    const m = document.getElementById("sr-preset-menu");
    if (m && !m.contains(e.target as Node)) dismissPresetMenu();
  };

  cleanupMenu = () => {
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("mousedown", onOutside);
  };

  document.addEventListener("keydown", onKey, true);
  document.addEventListener("mousedown", onOutside);
}

export function isMenuInFormMode(): boolean {
  return document.getElementById("sr-preset-menu")?.dataset.mode === "form";
}

export function dismissPresetMenu(): void {
  const menu = document.getElementById("sr-preset-menu");
  if (!menu) return;
  cleanupMenu?.();
  cleanupMenu = null;
  menu.remove();
}

export function cursorInsideEmptyBraces(view: EditorView): boolean {
  const sel = view.state.selection.main;
  if (!sel.empty) return false;
  const pos = sel.from;
  const before = view.state.doc.sliceString(pos - 2, pos);
  const after  = view.state.doc.sliceString(pos, pos + 2);
  return before === "{{" && after === "}}";
}
