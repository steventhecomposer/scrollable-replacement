var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// main.ts
var main_exports = {};
__export(main_exports, {
  default: () => ScrollableReplacementPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");
var import_view2 = require("@codemirror/view");
var import_state = require("@codemirror/state");

// src/parser.ts
var SR_REGEX = /\{\{(!?)([^}]+)\}\}/g;
function parseSRGroups(text) {
  var _a;
  const groups = [];
  let match;
  const seen = /* @__PURE__ */ new Map();
  SR_REGEX.lastIndex = 0;
  while ((match = SR_REGEX.exec(text)) !== null) {
    const isLocal = match[1] === "!";
    const inner = match[2];
    const alternatives = inner.split("|").map((s) => s.trim()).filter((s) => s.length > 0);
    if (alternatives.length < 1)
      continue;
    const words = alternatives.join("|");
    const ordinal = isLocal ? (_a = seen.get(words)) != null ? _a : 0 : 0;
    if (isLocal)
      seen.set(words, ordinal + 1);
    groups.push({
      from: match.index,
      to: match.index + match[0].length,
      alternatives,
      raw: match[0],
      isLocal,
      ordinal
    });
  }
  return groups;
}
function groupKey(group, filePath) {
  const words = group.alternatives.join("|");
  if (group.isLocal && filePath !== void 0) {
    return `local::${filePath}::${words}::${group.ordinal}`;
  }
  return words;
}
function wordIndex(state, group, key, filePath, position) {
  var _a, _b;
  const legacy = group.isLocal ? state[`local::${filePath}::${position}`] : void 0;
  return ((_b = (_a = state[key]) != null ? _a : legacy) != null ? _b : 0) % group.alternatives.length;
}

// src/widget.ts
var import_view = require("@codemirror/view");

// src/wheel.ts
var SLOTS = [
  { offset: -2, min: 5, cls: "sr-word sr-ghost sr-ghost-far" },
  { offset: -1, min: 3, cls: "sr-word sr-ghost sr-ghost-near" },
  { offset: 0, min: 1, cls: "sr-word sr-word-active" },
  { offset: 1, min: 2, cls: "sr-word sr-ghost sr-ghost-near" },
  { offset: 2, min: 4, cls: "sr-word sr-ghost sr-ghost-far" }
];
function fillWheel(bubble, words, index) {
  const count = words.length;
  while (bubble.children.length < SLOTS.length)
    bubble.createSpan();
  SLOTS.forEach((slot, i) => {
    const span = bubble.children[i];
    span.className = count >= slot.min ? slot.cls : `${slot.cls} sr-unused`;
    span.textContent = words[(index + slot.offset + count * 10) % count];
  });
  bubble.setAttribute("data-sr-count", String(count));
}

// src/widget.ts
var SRWidget = class extends import_view.WidgetType {
  constructor(activeIndex, alternatives, groupKey2, from) {
    super();
    this.activeIndex = activeIndex;
    this.alternatives = alternatives;
    this.groupKey = groupKey2;
    this.from = from;
  }
  eq(other) {
    return other.activeIndex === this.activeIndex && other.from === this.from && other.groupKey === this.groupKey && other.alternatives.join("|") === this.alternatives.join("|");
  }
  toDOM() {
    const wrap = createSpan({ cls: "sr-bubble" });
    this.updateDOM(wrap);
    return wrap;
  }
  updateDOM(dom) {
    dom.setAttribute("data-sr-key", this.groupKey);
    dom.setAttribute("data-sr-from", String(this.from));
    fillWheel(dom, this.alternatives, this.activeIndex);
    return true;
  }
  ignoreEvent() {
    return false;
  }
};

// src/replacer.ts
function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function buildGroupRegex(raw) {
  return new RegExp(escapeRegex(raw), "g");
}
async function checkVaultMatches(app, raw, includeActive = false) {
  const activeFile = includeActive ? null : app.workspace.getActiveFile();
  const files = app.vault.getMarkdownFiles();
  const matches = [];
  for (const file of files) {
    if (activeFile && file.path === activeFile.path)
      continue;
    const content = await app.vault.cachedRead(file);
    if (buildGroupRegex(raw).test(content))
      matches.push(file.basename);
  }
  return matches;
}
async function lockInstance(app, notify, word, from, to) {
  var _a;
  const editor = (_a = app.workspace.activeEditor) == null ? void 0 : _a.editor;
  if (!editor) {
    notify("SR: no active editor");
    return;
  }
  notify(`\u2713 Locked "${word}" \u2014 this bubble only`);
  const fromPos = editor.offsetToPos(from);
  const toPos = editor.offsetToPos(to);
  editor.replaceRange(word, fromPos, toPos);
}
async function lockDocument(app, notify, word, raw) {
  const activeFile = app.workspace.getActiveFile();
  if (!activeFile) {
    notify("SR: no active file");
    return;
  }
  let count = 0;
  await app.vault.process(activeFile, (content) => {
    var _a;
    count = ((_a = content.match(buildGroupRegex(raw))) != null ? _a : []).length;
    return content.replace(buildGroupRegex(raw), () => word);
  });
  notify(`\u2713 Locked "${word}" \u2014 ${count} instance${count !== 1 ? "s" : ""} in this note`);
}
async function lockVault(app, notify, word, raw) {
  var _a;
  const files = app.vault.getMarkdownFiles();
  let totalInstances = 0;
  let filesChanged = 0;
  for (const file of files) {
    const matches = (_a = (await app.vault.cachedRead(file)).match(buildGroupRegex(raw))) != null ? _a : [];
    if (matches.length === 0)
      continue;
    totalInstances += matches.length;
    filesChanged++;
    await app.vault.process(file, (content) => content.replace(buildGroupRegex(raw), () => word));
  }
  notify(`\u2713 Locked "${word}" \u2014 ${totalInstances} instance${totalInstances !== 1 ? "s" : ""} across ${filesChanged} file${filesChanged !== 1 ? "s" : ""}`);
}

// src/popup.ts
function showLockPopup(opts) {
  var _a;
  (_a = document.querySelector(".sr-popup")) == null ? void 0 : _a.remove();
  const popup = createDiv({ cls: "sr-popup" });
  popup.createDiv({ cls: "sr-popup-word", text: `"${opts.word}"` });
  const actions = createDiv({ cls: "sr-popup-actions" });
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
        showVaultConfirm(
          opts,
          `Also found in: ${listNotes(others)}`,
          `Lock "${opts.word}" there too?`,
          "Yes, lock everywhere",
          "No, keep as is"
        );
      }
    })(), 0);
  }));
  actions.appendChild(makeBtn("Entire vault", "sr-btn-secondary", () => {
    close();
    window.setTimeout(() => void (async () => {
      const notes = await checkVaultMatches(opts.app, opts.raw, true);
      if (notes.length === 0) {
        opts.notify("No saved note contains this bubble yet");
        return;
      }
      showVaultConfirm(
        opts,
        `Rewrite ${notes.length} note${notes.length !== 1 ? "s" : ""}: ${listNotes(notes)}`,
        `Are you sure? Every identical bubble becomes "${opts.word}".`,
        "Yes, lock the entire vault",
        "Cancel"
      );
    })(), 0);
  }));
  actions.appendChild(makeBtn("Cancel", "sr-btn-cancel", close));
  popup.appendChild(actions);
  document.body.appendChild(popup);
  positionPopup(popup, opts.anchorEl);
  function onOutside(e) {
    if (!popup.contains(e.target))
      close();
  }
  function onKey(e) {
    if (e.key === "Escape")
      close();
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
function listNotes(names) {
  return names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3} more` : "");
}
function showVaultConfirm(opts, message, question, yes, no) {
  var _a;
  (_a = document.querySelector(".sr-popup-confirm")) == null ? void 0 : _a.remove();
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
  function onOutside(e) {
    if (!confirm.contains(e.target))
      closeConfirm();
  }
  function onKey(e) {
    if (e.key === "Escape")
      closeConfirm();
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
function makeBtn(label, cls, onClick) {
  const btn = createEl("button", { cls: `sr-popup-btn ${cls}`, text: label });
  btn.addEventListener("click", onClick);
  return btn;
}
function positionPopup(popup, anchor) {
  var _a, _b;
  const popupRect = popup.getBoundingClientRect();
  const vv = window.visualViewport;
  const vvHeight = (_a = vv == null ? void 0 : vv.height) != null ? _a : window.innerHeight;
  const vvWidth = (_b = vv == null ? void 0 : vv.width) != null ? _b : window.innerWidth;
  const isTouchDevice = navigator.maxTouchPoints > 0;
  if (isTouchDevice) {
    const centerTop = Math.max(60, (vvHeight - popupRect.height) / 2);
    const centerLeft = Math.max(8, (vvWidth - popupRect.width) / 2);
    popup.style.top = `${centerTop}px`;
    popup.style.left = `${centerLeft}px`;
    return;
  }
  const rect = anchor.getBoundingClientRect();
  let top = rect.bottom + 6;
  let left = rect.left;
  if (left + popupRect.width > vvWidth - 8)
    left = vvWidth - popupRect.width - 8;
  if (left < 8)
    left = 8;
  if (top + popupRect.height > vvHeight - 8)
    top = rect.top - popupRect.height - 6;
  if (top < 8)
    top = 8;
  popup.style.top = `${top}px`;
  popup.style.left = `${left}px`;
}

// src/reading.ts
var THRESHOLD = 50;
function buildReadingProcessor(app, notify, state, save) {
  return function(el, ctx) {
    const seen = /* @__PURE__ */ new Map();
    const info = ctx.getSectionInfo(el);
    if (info) {
      const above = info.text.split("\n").slice(0, info.lineStart).join("\n");
      for (const g of parseSRGroups(above)) {
        if (g.isLocal)
          seen.set(g.alternatives.join("|"), g.ordinal + 1);
      }
    }
    processNode(el, { app, notify, state, save, path: ctx.sourcePath, seen });
  };
}
function processNode(root, env) {
  var _a;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const targets = [];
  let node;
  while (node = walker.nextNode()) {
    if ((_a = node.nodeValue) == null ? void 0 : _a.includes("{{")) {
      targets.push(node);
    }
  }
  for (const textNode of targets) {
    replaceInTextNode(textNode, env);
  }
}
function replaceInTextNode(textNode, env) {
  var _a, _b;
  const text = (_a = textNode.nodeValue) != null ? _a : "";
  const groups = parseSRGroups(text);
  if (groups.length === 0)
    return;
  const parent = textNode.parentNode;
  if (!parent)
    return;
  const fragment = createFragment();
  let cursor = 0;
  for (const group of groups) {
    if (group.from > cursor) {
      fragment.appendChild(document.createTextNode(text.slice(cursor, group.from)));
    }
    if (group.isLocal) {
      const words = group.alternatives.join("|");
      group.ordinal = (_b = env.seen.get(words)) != null ? _b : 0;
      env.seen.set(words, group.ordinal + 1);
    }
    fragment.appendChild(makeBubble(group, env));
    cursor = group.to;
  }
  if (cursor < text.length) {
    fragment.appendChild(document.createTextNode(text.slice(cursor)));
  }
  parent.replaceChild(fragment, textNode);
}
function makeBubble(group, env) {
  const key = groupKey(group, env.path);
  const count = group.alternatives.length;
  const current = () => wordIndex(env.state, group, key);
  const bubble = createSpan({ cls: "sr-bubble sr-reading-bubble" });
  bubble.setAttribute("data-sr-key", key);
  fillWheel(bubble, group.alternatives, current());
  const step = (direction) => {
    if (count < 2)
      return;
    env.state[key] = (current() + direction + count) % count;
    fillWheel(bubble, group.alternatives, env.state[key]);
    env.save();
  };
  let wheel = 0;
  bubble.addEventListener("wheel", (e) => {
    e.preventDefault();
    e.stopPropagation();
    wheel += e.deltaY;
    if (Math.abs(wheel) < THRESHOLD)
      return;
    step(wheel < 0 ? -1 : 1);
    wheel = 0;
  }, { passive: false });
  let lastY = 0;
  let swipe = 0;
  bubble.addEventListener("touchstart", (e) => {
    lastY = e.touches[0].clientY;
    swipe = 0;
    bubble.classList.add("sr-hovered");
  }, { passive: true });
  bubble.addEventListener("touchmove", (e) => {
    e.preventDefault();
    e.stopPropagation();
    swipe += lastY - e.touches[0].clientY;
    lastY = e.touches[0].clientY;
    if (Math.abs(swipe) < THRESHOLD)
      return;
    step(swipe > 0 ? 1 : -1);
    swipe = 0;
  }, { passive: false });
  bubble.addEventListener("mouseenter", () => bubble.classList.add("sr-hovered"));
  bubble.addEventListener("mouseleave", () => window.setTimeout(() => bubble.classList.remove("sr-hovered"), 250));
  bubble.addEventListener("click", () => {
    showLockPopup({
      app: env.app,
      notify: env.notify,
      word: group.alternatives[current()],
      raw: group.raw,
      instanceFrom: -1,
      instanceTo: -1,
      anchorEl: bubble,
      onClose: () => {
      }
    });
  });
  return bubble;
}

// src/preset-menu.ts
var BUILTINS = [
  { label: "1 \u2192 10", detail: "numeric scale", inner: "!1|2|3|4|5|6|7|8|9|10" },
  { label: "1 \u2192 5", detail: "star rating", inner: "!1|2|3|4|5" },
  { label: "Low / Medium / High", detail: "priority", inner: "!Low|Medium|High" },
  { label: "Draft / Review / Final", detail: "status", inner: "!Draft|Review|Final" },
  { label: "Yes / No", detail: "binary", inner: "!Yes|No" },
  { label: "\u{1F534} / \u{1F7E1} / \u{1F7E2}", detail: "traffic light", inner: "!\u{1F534}|\u{1F7E1}|\u{1F7E2}" },
  { label: "Free text\u2026", detail: "vault-wide", inner: "" }
];
var cleanupMenu = null;
function showPresetMenu(view, cb) {
  const existing = document.getElementById("sr-preset-menu");
  if ((existing == null ? void 0 : existing.dataset.mode) === "form")
    return;
  dismissPresetMenu();
  const menu = createDiv({ cls: "sr-preset-menu", attr: { id: "sr-preset-menu" } });
  const applyInner = (inner) => {
    if (!inner)
      return;
    const sel = view.state.selection.main;
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert: inner },
      selection: { anchor: sel.from + inner.length + 2 }
    });
    view.focus();
  };
  for (const preset of BUILTINS) {
    menu.appendChild(makeItem(
      preset.label,
      preset.detail,
      false,
      () => {
        dismissPresetMenu();
        applyInner(preset.inner);
      }
    ));
  }
  if (cb.customPresets.length > 0) {
    menu.appendChild(makeDivider("Custom"));
    cb.customPresets.forEach((preset, i) => {
      const detail = preset.local ? "per page" : "vault-wide";
      const item = makeItem(preset.label, detail, true, () => {
        dismissPresetMenu();
        applyInner(preset.inner);
      });
      const del = createEl("button", { cls: "sr-preset-delete", text: "\xD7" });
      del.title = "Delete preset";
      del.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        cb.onDelete(i);
        dismissPresetMenu();
        showPresetMenu(view, { ...cb });
      });
      item.appendChild(del);
      menu.appendChild(item);
    });
  }
  menu.appendChild(makeDivider());
  const addItem = makeItem("\uFF0B Add custom\u2026", "save for reuse", false, () => {
    showAddForm(menu, (preset) => {
      cb.onSave(preset);
      dismissPresetMenu();
      showPresetMenu(view, cb);
    });
  });
  menu.appendChild(addItem);
  document.body.appendChild(menu);
  positionMenu(menu, view);
  attachKeyboard(menu, cb, view);
}
function makeItem(label, detail, custom, onClick) {
  const item = createDiv({ cls: "sr-preset-item" + (custom ? " sr-preset-custom" : "") });
  item.createSpan({ cls: "sr-preset-label", text: label });
  item.createSpan({ cls: "sr-preset-detail", text: detail });
  item.addEventListener("mousedown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    onClick();
  });
  return item;
}
function makeDivider(label) {
  return createDiv({ cls: "sr-preset-divider", text: label });
}
function showAddForm(menu, onSave) {
  menu.dataset.mode = "form";
  menu.replaceChildren();
  menu.createDiv({ cls: "sr-preset-divider", text: "New preset" });
  const labelInput = makeInput("Name  e.g. A / B / C");
  const altsInput = makeInput("Options  e.g. A | B | C");
  menu.appendChild(labelInput);
  menu.appendChild(altsInput);
  const toggleRow = menu.createDiv({ cls: "sr-preset-toggle-row" });
  const checkbox = toggleRow.createEl("input", { type: "checkbox", attr: { id: "sr-local-toggle" } });
  checkbox.checked = true;
  toggleRow.createEl("label", { text: "Per page (independent per note)", attr: { for: "sr-local-toggle" } });
  const btnRow = menu.createDiv({ cls: "sr-preset-btn-row" });
  const saveBtn = btnRow.createEl("button", { cls: "sr-preset-save-btn mod-cta", text: "Save" });
  const cancelBtn = btnRow.createEl("button", { cls: "sr-preset-cancel-btn", text: "Cancel" });
  labelInput.focus();
  saveBtn.addEventListener("mousedown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const label = labelInput.value.trim();
    const alts = altsInput.value.trim();
    if (!label || !alts)
      return;
    const local = checkbox.checked;
    const alternatives = alts.split("|").map((s) => s.trim()).filter(Boolean).join("|");
    const inner = (local ? "!" : "") + alternatives;
    onSave({ label, inner, local });
  });
  cancelBtn.addEventListener("mousedown", (e) => {
    e.preventDefault();
    dismissPresetMenu();
  });
}
function makeInput(placeholder) {
  const input = createEl("input", { type: "text", placeholder, cls: "sr-preset-input" });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      dismissPresetMenu();
      return;
    }
    e.stopPropagation();
  });
  return input;
}
function positionMenu(menu, view) {
  const menuW = 260;
  let top = window.innerHeight / 2;
  let left = window.innerWidth / 2 - menuW / 2;
  const sel = view.state.selection.main;
  const coords = view.coordsAtPos(sel.from);
  if (coords) {
    top = coords.bottom + 4;
    left = coords.left;
  } else {
    const cursorEl = view.dom.querySelector(".cm-cursor, .cm-cursor-primary");
    if (cursorEl) {
      const r = cursorEl.getBoundingClientRect();
      if (r.top) {
        top = r.bottom + 4;
        left = r.left;
      }
    }
  }
  const menuH = menu.offsetHeight || 360;
  if (top + menuH > window.innerHeight - 8)
    top = top - menuH - 8;
  if (left + menuW > window.innerWidth - 8)
    left = window.innerWidth - menuW - 8;
  menu.style.top = `${top}px`;
  menu.style.left = `${left}px`;
}
function attachKeyboard(menu, cb, view) {
  const getItems = () => Array.from(menu.querySelectorAll(".sr-preset-item"));
  let activeIndex = -1;
  const setActive = (i) => {
    var _a, _b;
    const items = getItems();
    (_a = items[activeIndex]) == null ? void 0 : _a.classList.remove("sr-preset-active");
    activeIndex = (i + items.length) % items.length;
    (_b = items[activeIndex]) == null ? void 0 : _b.classList.add("sr-preset-active");
  };
  const onKey = (e) => {
    var _a;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      setActive(activeIndex + 1);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      setActive(activeIndex - 1);
      return;
    }
    if (e.key === "Enter" && activeIndex >= 0) {
      e.preventDefault();
      e.stopPropagation();
      (_a = getItems()[activeIndex]) == null ? void 0 : _a.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      return;
    }
    const active = document.activeElement;
    const typingInForm = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
    if (typingInForm)
      return;
    if (e.key === "Escape" || e.key.length === 1 || e.key === "Backspace") {
      dismissPresetMenu();
    }
  };
  const onOutside = (e) => {
    const m = document.getElementById("sr-preset-menu");
    if (m && !m.contains(e.target))
      dismissPresetMenu();
  };
  cleanupMenu = () => {
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("mousedown", onOutside);
  };
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("mousedown", onOutside);
}
function isMenuInFormMode() {
  var _a;
  return ((_a = document.getElementById("sr-preset-menu")) == null ? void 0 : _a.dataset.mode) === "form";
}
function dismissPresetMenu() {
  const menu = document.getElementById("sr-preset-menu");
  if (!menu)
    return;
  cleanupMenu == null ? void 0 : cleanupMenu();
  cleanupMenu = null;
  menu.remove();
}
function cursorInsideEmptyBraces(view) {
  const sel = view.state.selection.main;
  if (!sel.empty)
    return false;
  const pos = sel.from;
  const before = view.state.doc.sliceString(pos - 2, pos);
  const after = view.state.doc.sliceString(pos, pos + 2);
  return before === "{{" && after === "}}";
}

// src/toast.ts
function showToast(msg) {
  var _a;
  (_a = document.querySelector(".sr-toast")) == null ? void 0 : _a.remove();
  const toast = createDiv({ cls: "sr-toast", text: msg });
  document.body.appendChild(toast);
  window.requestAnimationFrame(() => toast.classList.add("sr-toast-visible"));
  window.setTimeout(() => {
    toast.classList.remove("sr-toast-visible");
    window.setTimeout(() => toast.remove(), 300);
  }, 5e3);
}

// main.ts
var refreshEffect = import_state.StateEffect.define();
var COLLAPSE_DELAY = 250;
function pathOf(plugin, view) {
  var _a, _b, _c, _d;
  const info = import_obsidian.editorInfoField ? view.state.field(import_obsidian.editorInfoField, false) : void 0;
  return (_d = (_c = (_a = info == null ? void 0 : info.file) == null ? void 0 : _a.path) != null ? _c : (_b = plugin.app.workspace.getActiveFile()) == null ? void 0 : _b.path) != null ? _d : "";
}
function findGroup(plugin, view, bubble) {
  const from = Number(bubble.getAttribute("data-sr-from"));
  const group = parseSRGroups(view.state.doc.toString()).find((g) => g.from === from);
  if (!group)
    return null;
  const path = pathOf(plugin, view);
  const key = groupKey(group, path);
  return { group, key, index: wordIndex(plugin.activeWordState, group, key, path, from) };
}
function bubbleExtension(plugin, notify) {
  return import_view2.ViewPlugin.fromClass(
    class {
      constructor(view) {
        this.accumulated = {};
        this.THRESHOLD = 50;
        this.hoveredPos = /* @__PURE__ */ new Set();
        this.leaveTimers = /* @__PURE__ */ new Map();
        // Touch state
        this.touchBubble = null;
        this.touchKey = "";
        this.touchCount = 0;
        this.touchPos = "";
        this.touchStartY = 0;
        this.touchAccum = 0;
        this.touchMoved = false;
        this.longPressTimer = null;
        this.decorations = this.buildDecorations(view);
        this.scrollHandler = (e) => {
          var _a, _b, _c;
          const bubble = e.target.closest(".sr-bubble");
          if (!bubble)
            return;
          e.preventDefault();
          e.stopPropagation();
          const key = bubble.getAttribute("data-sr-key");
          const count = parseInt((_a = bubble.getAttribute("data-sr-count")) != null ? _a : "1", 10);
          if (!key || count < 2)
            return;
          this.accumulated[key] = ((_b = this.accumulated[key]) != null ? _b : 0) + e.deltaY;
          if (Math.abs(this.accumulated[key]) < this.THRESHOLD)
            return;
          const direction = this.accumulated[key] < 0 ? -1 : 1;
          this.accumulated[key] = 0;
          const found = findGroup(plugin, view, bubble);
          if (!found)
            return;
          plugin.activeWordState[key] = (found.index + direction + count) % count;
          void plugin.saveState();
          const pos = (_c = bubble.getAttribute("data-sr-from")) != null ? _c : key;
          this.hoveredPos.add(pos);
          const existing = this.leaveTimers.get(pos);
          if (existing)
            window.clearTimeout(existing);
          view.dispatch({ effects: refreshEffect.of(null) });
        };
        const collapseAll = () => {
          for (const pos of this.hoveredPos) {
            const pending = this.leaveTimers.get(pos);
            if (pending)
              window.clearTimeout(pending);
            this.leaveTimers.delete(pos);
            const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
            if (el)
              el.classList.remove("sr-hovered");
          }
          this.hoveredPos.clear();
        };
        const openPopup = (bubble) => {
          const found = findGroup(plugin, view, bubble);
          if (!found)
            return;
          const { group, index } = found;
          collapseAll();
          showLockPopup({
            app: plugin.app,
            notify,
            word: group.alternatives[index],
            raw: group.raw,
            instanceFrom: group.from,
            instanceTo: group.to,
            anchorEl: bubble,
            onClose: () => {
            }
          });
        };
        this.clickHandler = (e) => {
          const bubble = e.target.closest(".sr-bubble");
          if (!bubble) {
            collapseAll();
            return;
          }
          openPopup(bubble);
        };
        this.dblclickHandler = (e) => {
          var _a, _b;
          const bubble = e.target.closest(".sr-bubble");
          if (!bubble)
            return;
          const group = (_a = findGroup(plugin, view, bubble)) == null ? void 0 : _a.group;
          if (!group)
            return;
          (_b = document.querySelector(".sr-popup")) == null ? void 0 : _b.remove();
          collapseAll();
          view.dispatch({ selection: { anchor: group.from + 2 } });
          view.focus();
        };
        this.mouseoverHandler = (e) => {
          const bubble = e.target.closest(".sr-bubble");
          if (!bubble)
            return;
          const pos = bubble.getAttribute("data-sr-from");
          if (!pos)
            return;
          const pending = this.leaveTimers.get(pos);
          if (pending) {
            window.clearTimeout(pending);
            this.leaveTimers.delete(pos);
          }
          for (const otherPos of this.hoveredPos) {
            if (otherPos === pos)
              continue;
            const pending2 = this.leaveTimers.get(otherPos);
            if (pending2)
              window.clearTimeout(pending2);
            this.leaveTimers.delete(otherPos);
            this.hoveredPos.delete(otherPos);
            const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${otherPos}"]`);
            if (el)
              el.classList.remove("sr-hovered");
          }
          this.hoveredPos.add(pos);
          bubble.classList.add("sr-hovered");
        };
        this.mouseoutHandler = (e) => {
          const bubble = e.target.closest(".sr-bubble");
          if (!bubble)
            return;
          const pos = bubble.getAttribute("data-sr-from");
          if (!pos)
            return;
          const timer = window.setTimeout(() => {
            this.hoveredPos.delete(pos);
            this.leaveTimers.delete(pos);
            const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
            if (el)
              el.classList.remove("sr-hovered");
          }, COLLAPSE_DELAY);
          this.leaveTimers.set(pos, timer);
        };
        const collapseAllBubbles = () => {
          for (const p of Array.from(this.hoveredPos)) {
            const pending = this.leaveTimers.get(p);
            if (pending) {
              window.clearTimeout(pending);
              this.leaveTimers.delete(p);
            }
            this.hoveredPos.delete(p);
            const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${p}"]`);
            if (el)
              el.classList.remove("sr-hovered");
          }
        };
        this.touchstartHandler = (e) => {
          var _a, _b, _c;
          const bubble = e.target.closest(".sr-bubble");
          if (!bubble) {
            this.touchKey = "";
            collapseAllBubbles();
            return;
          }
          this.touchBubble = bubble;
          this.touchKey = (_a = bubble.getAttribute("data-sr-key")) != null ? _a : "";
          this.touchCount = parseInt((_b = bubble.getAttribute("data-sr-count")) != null ? _b : "1", 10);
          this.touchPos = (_c = bubble.getAttribute("data-sr-from")) != null ? _c : "";
          this.touchStartY = e.touches[0].clientY;
          this.touchAccum = 0;
          this.touchMoved = false;
        };
        this.touchmoveHandler = (e) => {
          if (!this.touchKey || !this.touchBubble)
            return;
          e.preventDefault();
          e.stopPropagation();
          const deltaY = this.touchStartY - e.touches[0].clientY;
          this.touchAccum += deltaY;
          this.touchStartY = e.touches[0].clientY;
          if (Math.abs(this.touchAccum) < this.THRESHOLD)
            return;
          this.touchMoved = true;
          const direction = this.touchAccum > 0 ? 1 : -1;
          this.touchAccum = 0;
          if (this.touchCount < 2)
            return;
          if (this.touchPos && !this.hoveredPos.has(this.touchPos)) {
            this.hoveredPos.add(this.touchPos);
            const liveBubble = view.dom.querySelector(`.sr-bubble[data-sr-from="${this.touchPos}"]`);
            if (liveBubble)
              liveBubble.classList.add("sr-hovered");
          }
          const found = findGroup(plugin, view, this.touchBubble);
          if (!found)
            return;
          plugin.activeWordState[this.touchKey] = (found.index + direction + this.touchCount) % this.touchCount;
          void plugin.saveState();
          view.dispatch({ effects: refreshEffect.of(null) });
        };
        this.touchendHandler = (e) => {
          const bubble = this.touchBubble;
          this.touchBubble = null;
          const pos = this.touchPos;
          const key = this.touchKey;
          if (!key)
            return;
          this.touchKey = "";
          e.preventDefault();
          if (this.touchMoved) {
            const pending = this.leaveTimers.get(pos);
            if (pending)
              window.clearTimeout(pending);
            const t = window.setTimeout(() => {
              this.hoveredPos.delete(pos);
              this.leaveTimers.delete(pos);
              const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
              if (el)
                el.classList.remove("sr-hovered");
            }, 1200);
            this.leaveTimers.set(pos, t);
            return;
          }
          if (e.type === "touchcancel")
            return;
          if (this.hoveredPos.has(pos)) {
            if (bubble)
              openPopup(bubble);
          } else {
            this.hoveredPos.add(pos);
            const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
            if (el)
              el.classList.add("sr-hovered");
            const t = window.setTimeout(() => {
              this.hoveredPos.delete(pos);
              this.leaveTimers.delete(pos);
              const bubble2 = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
              if (bubble2)
                bubble2.classList.remove("sr-hovered");
            }, 3e3);
            this.leaveTimers.set(pos, t);
          }
        };
        const keepBubble = (e) => {
          if (e.target.closest(".sr-bubble"))
            e.preventDefault();
        };
        const events = [
          ["mousedown", keepBubble, true],
          ["wheel", this.scrollHandler, { passive: false }],
          ["click", this.clickHandler],
          ["dblclick", this.dblclickHandler],
          ["mouseover", this.mouseoverHandler],
          ["mouseout", this.mouseoutHandler],
          ["touchstart", this.touchstartHandler, { passive: true }],
          ["touchmove", this.touchmoveHandler, { passive: false }],
          ["touchend", this.touchendHandler],
          ["touchcancel", this.touchendHandler]
        ];
        for (const [name, fn, options] of events)
          view.dom.addEventListener(name, fn, options);
        this.removeListeners = () => {
          for (const [name, fn, options] of events)
            view.dom.removeEventListener(name, fn, options);
        };
      }
      destroy() {
        this.removeListeners();
        for (const t of this.leaveTimers.values())
          window.clearTimeout(t);
      }
      update(update) {
        const hasRefresh = update.transactions.some(
          (tr) => tr.effects.some((e) => e.is(refreshEffect))
        );
        if (update.docChanged || update.viewportChanged || update.selectionSet || hasRefresh) {
          this.decorations = this.buildDecorations(update.view);
          window.requestAnimationFrame(() => {
            for (const pos of this.hoveredPos) {
              const el = update.view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
              if (el)
                el.classList.add("sr-hovered");
            }
          });
        }
        if (update.docChanged || update.selectionSet) {
          if (cursorInsideEmptyBraces(update.view)) {
            window.requestAnimationFrame(() => showPresetMenu(update.view, {
              customPresets: plugin.customPresets,
              onSave: (preset) => {
                plugin.customPresets.push(preset);
                void plugin.saveState();
              },
              onDelete: (i) => {
                plugin.customPresets.splice(i, 1);
                void plugin.saveState();
              }
            }));
          } else if (!isMenuInFormMode()) {
            dismissPresetMenu();
          }
        }
      }
      buildDecorations(view) {
        const builder = new import_state.RangeSetBuilder();
        const text = view.state.doc.toString();
        const groups = parseSRGroups(text);
        const selection = view.state.selection;
        const filePath = pathOf(plugin, view);
        for (const group of groups) {
          const key = groupKey(group, filePath);
          const cursorInside = selection.ranges.some(
            (r) => r.from <= group.to && r.to >= group.from
          );
          if (cursorInside)
            continue;
          const index = wordIndex(plugin.activeWordState, group, key, filePath, group.from);
          builder.add(
            group.from,
            group.to,
            import_view2.Decoration.replace({
              widget: new SRWidget(index, group.alternatives, key, group.from)
            })
          );
        }
        return builder.finish();
      }
    },
    { decorations: (v) => v.decorations }
  );
}
var ScrollableReplacementPlugin = class extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    this.activeWordState = {};
    this.customPresets = [];
  }
  async onload() {
    try {
      await this.loadState();
      const notify = (msg) => showToast(msg);
      this.registerEditorExtension(
        import_view2.EditorView.inputHandler.of((view, from, to, text) => {
          if (text !== "{")
            return false;
          const charBefore = view.state.doc.sliceString(from - 1, from);
          if (charBefore !== "{")
            return false;
          view.dispatch({
            changes: { from, to, insert: "{}}" },
            selection: { anchor: from + 1 }
          });
          return true;
        })
      );
      this.registerEditorExtension(bubbleExtension(this, notify));
      this.registerMarkdownPostProcessor(
        buildReadingProcessor(this.app, notify, this.activeWordState, () => void this.saveState())
      );
    } catch (e) {
      console.error("Scrollable Replacement failed to load:", e);
      throw e;
    }
  }
  onunload() {
    dismissPresetMenu();
    document.querySelectorAll(".sr-popup, .sr-toast").forEach((el) => el.remove());
    void this.saveState();
  }
  async loadState() {
    var _a, _b;
    const saved = await this.loadData();
    this.activeWordState = (_a = saved == null ? void 0 : saved.activeWordState) != null ? _a : {};
    this.customPresets = (_b = saved == null ? void 0 : saved.customPresets) != null ? _b : [];
  }
  async saveState() {
    await this.saveData({
      activeWordState: this.activeWordState,
      customPresets: this.customPresets
    });
  }
};
