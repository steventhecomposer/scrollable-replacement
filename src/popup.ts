import { App } from "obsidian";
import { Notify, checkVaultMatches, lockInstance, lockDocument, lockVault } from "./replacer";

export interface PopupOptions {
  app: App;
  notify: Notify;
  word: string;
  raw: string;
  instanceFrom: number;
  instanceTo: number;
  anchorEl: HTMLElement;
  onClose: () => void;
}

export function showLockPopup(opts: PopupOptions): void {
  document.querySelector(".sr-popup")?.remove();

  const popup = createDiv({ cls: "sr-popup" });
  popup.createDiv({ cls: "sr-popup-word", text: `"${opts.word}"` });
  const actions = createDiv({ cls: "sr-popup-actions" });

  // Reading view has no editor position, so a single bubble can't be targeted there.
  if (opts.instanceFrom >= 0) {
    actions.appendChild(makeBtn("This bubble only", "sr-btn-secondary", () => {
      close();
      window.setTimeout(() => void lockInstance(opts.app, opts.notify, opts.word, opts.instanceFrom, opts.instanceTo), 0);
    }));
  }

  actions.appendChild(makeBtn("This note", "mod-cta sr-btn-lock", () => {
    close();
    window.setTimeout(() => void (async () => {
      await lockDocument(opts.app, opts.notify, opts.word, opts.raw);
      const others = await checkVaultMatches(opts.app, opts.raw);
      if (others.length > 0) {
        showVaultConfirm(opts, `Also found in: ${listNotes(others)}`, `Lock "${opts.word}" there too?`,
          "Yes, lock everywhere", "No, keep as is");
      }
    })(), 0);
  }));

  actions.appendChild(makeBtn("Entire vault", "sr-btn-secondary", () => {
    close();
    // Rewrites many notes at once, so say which ones and ask first.
    window.setTimeout(() => void (async () => {
      const notes = await checkVaultMatches(opts.app, opts.raw, true);
      if (notes.length === 0) { opts.notify("No saved note contains this bubble yet"); return; }
      showVaultConfirm(opts, `Rewrite ${notes.length} note${notes.length !== 1 ? "s" : ""}: ${listNotes(notes)}`,
        `Are you sure? Every identical bubble becomes "${opts.word}".`, "Yes, lock the entire vault", "Cancel");
    })(), 0);
  }));

  actions.appendChild(makeBtn("Cancel", "sr-btn-cancel", close));

  popup.appendChild(actions);
  document.body.appendChild(popup);
  positionPopup(popup, opts.anchorEl);

  function onOutside(e: Event) {
    if (!popup.contains(e.target as Node)) close();
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape") close();
  }
  function close() {
    popup.remove();
    document.removeEventListener("mousedown", onOutside);
    document.removeEventListener("touchstart", onOutside);
    document.removeEventListener("keydown", onKey);
    opts.onClose();
  }
  window.setTimeout(() => {
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("touchstart", onOutside);
    document.addEventListener("keydown", onKey);
  }, 50);
}

function listNotes(names: string[]): string {
  return names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3} more` : "");
}

function showVaultConfirm(opts: PopupOptions, message: string, question: string, yes: string, no: string): void {
  document.querySelector(".sr-popup-confirm")?.remove();

  const confirm = createDiv({ cls: "sr-popup sr-popup-confirm" });
  confirm.createDiv({ cls: "sr-popup-word sr-popup-note", text: message });
  confirm.createDiv({ cls: "sr-popup-sub", text: question });
  const actions = createDiv({ cls: "sr-popup-actions" });

  actions.appendChild(makeBtn(yes, "mod-cta sr-btn-lock", () => {
    closeConfirm();
    window.setTimeout(() => void lockVault(opts.app, opts.notify, opts.word, opts.raw), 0);
  }));
  actions.appendChild(makeBtn(no, "sr-btn-cancel", closeConfirm));

  confirm.appendChild(actions);
  document.body.appendChild(confirm);

  positionPopup(confirm, opts.anchorEl);

  function onOutside(e: MouseEvent) {
    if (!confirm.contains(e.target as Node)) closeConfirm();
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape") closeConfirm();
  }
  function closeConfirm() {
    confirm.remove();
    document.removeEventListener("mousedown", onOutside);
    document.removeEventListener("keydown", onKey);
  }
  window.setTimeout(() => {
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
  }, 50);
}

function makeBtn(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const btn = createEl("button", { cls: `sr-popup-btn ${cls}`, text: label });
  btn.addEventListener("click", onClick);
  return btn;
}

function positionPopup(popup: HTMLElement, anchor: HTMLElement): void {
  const popupRect = popup.getBoundingClientRect();
  const vv = window.visualViewport;
  const vvHeight = vv?.height ?? window.innerHeight;
  const vvWidth  = vv?.width  ?? window.innerWidth;

  // On touch devices the keyboard shrinks the visual viewport but fixed elements
  // stay anchored to the layout viewport — so we just center in the visual area.
  const isTouchDevice = navigator.maxTouchPoints > 0;
  if (isTouchDevice) {
    const centerTop = Math.max(60, (vvHeight - popupRect.height) / 2);
    const centerLeft = Math.max(8, (vvWidth - popupRect.width) / 2);
    popup.style.top  = `${centerTop}px`;
    popup.style.left = `${centerLeft}px`;
    return;
  }

  const rect = anchor.getBoundingClientRect();
  let top  = rect.bottom + 6;
  let left = rect.left;

  if (left + popupRect.width > vvWidth - 8) left = vvWidth - popupRect.width - 8;
  if (left < 8) left = 8;
  if (top + popupRect.height > vvHeight - 8) top = rect.top - popupRect.height - 6;
  if (top < 8) top = 8;

  popup.style.top  = `${top}px`;
  popup.style.left = `${left}px`;
}
