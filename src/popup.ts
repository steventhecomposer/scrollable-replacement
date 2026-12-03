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

  const popup = document.createElement("div");
  popup.className = "sr-popup";

  const wordEl = document.createElement("div");
  wordEl.className = "sr-popup-word";
  wordEl.textContent = `"${opts.word}"`;
  popup.appendChild(wordEl);

  const actions = document.createElement("div");
  actions.className = "sr-popup-actions";

  // Reading view has no editor position, so a single bubble can't be targeted there.
  if (opts.instanceFrom >= 0) {
    actions.appendChild(makeBtn("This bubble only", "sr-btn-secondary", () => {
      close();
      setTimeout(() => lockInstance(opts.app, opts.notify, opts.word, opts.instanceFrom, opts.instanceTo), 0);
    }));
  }

  actions.appendChild(makeBtn("This note", "mod-cta sr-btn-lock", () => {
    close();
    setTimeout(async () => {
      await lockDocument(opts.app, opts.notify, opts.word, opts.raw);
      const others = await checkVaultMatches(opts.app, opts.raw);
      if (others.length > 0) showVaultConfirm(opts, others);
    }, 0);
  }));

  actions.appendChild(makeBtn("Entire vault", "sr-btn-secondary", () => {
    close();
    setTimeout(() => lockVault(opts.app, opts.notify, opts.word, opts.raw), 0);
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
  setTimeout(() => {
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("touchstart", onOutside);
    document.addEventListener("keydown", onKey);
  }, 50);
}

function showVaultConfirm(opts: PopupOptions, otherFiles: string[]): void {
  document.querySelector(".sr-popup-confirm")?.remove();

  const confirm = document.createElement("div");
  confirm.className = "sr-popup sr-popup-confirm";

  const msg = document.createElement("div");
  msg.className = "sr-popup-word sr-popup-note";
  const fileList = otherFiles.slice(0, 3).join(", ") + (otherFiles.length > 3 ? ` +${otherFiles.length - 3} more` : "");
  msg.textContent = `Also found in: ${fileList}`;
  confirm.appendChild(msg);

  const sub = document.createElement("div");
  sub.className = "sr-popup-sub";
  sub.textContent = `Lock "${opts.word}" there too?`;
  confirm.appendChild(sub);

  const actions = document.createElement("div");
  actions.className = "sr-popup-actions";

  actions.appendChild(makeBtn("Yes, lock everywhere", "mod-cta sr-btn-lock", () => {
    closeConfirm();
    setTimeout(() => lockVault(opts.app, opts.notify, opts.word, opts.raw), 0);
  }));
  actions.appendChild(makeBtn("No, keep as is", "sr-btn-cancel", closeConfirm));

  confirm.appendChild(actions);
  document.body.appendChild(confirm);

  try { positionPopup(confirm, opts.anchorEl); } catch (_) {}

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
  setTimeout(() => {
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
  }, 50);
}

function makeBtn(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.className = `sr-popup-btn ${cls}`;
  btn.textContent = label;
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
