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
  const groups = [];
  let match;
  SR_REGEX.lastIndex = 0;
  while ((match = SR_REGEX.exec(text)) !== null) {
    const isLocal = match[1] === "!";
    const inner = match[2];
    const alternatives = inner.split("|").map((s) => s.trim()).filter((s) => s.length > 0);
    if (alternatives.length < 1)
      continue;
    groups.push({
      from: match.index,
      to: match.index + match[0].length,
      alternatives,
      raw: match[0],
      isLocal
    });
  }
  return groups;
}
function groupKey(group, filePath, position) {
  if (group.isLocal && filePath !== void 0 && position !== void 0) {
    return `local::${filePath}::${position}`;
  }
  return group.alternatives.join("|");
}

// src/widget.ts
var import_view = require("@codemirror/view");
var SRWidget = class extends import_view.WidgetType {
  constructor(activeIndex, alternatives, groupKey2, from) {
    super();
    this.activeIndex = activeIndex;
    this.alternatives = alternatives;
    this.groupKey = groupKey2;
    this.from = from;
  }
  eq(other) {
    return other.activeIndex === this.activeIndex && other.from === this.from;
  }
  toDOM() {
    const count = this.alternatives.length;
    const i = this.activeIndex;
    const wrap = document.createElement("span");
    wrap.className = "sr-bubble";
    wrap.setAttribute("data-sr-key", this.groupKey);
    wrap.setAttribute("data-sr-from", String(this.from));
    wrap.setAttribute("data-sr-count", String(count));
    const slots = [
      { offset: -2, cls: "sr-word sr-ghost sr-ghost-far" },
      { offset: -1, cls: "sr-word sr-ghost sr-ghost-near" },
      { offset: 0, cls: "sr-word sr-word-active" },
      { offset: 1, cls: "sr-word sr-ghost sr-ghost-near" },
      { offset: 2, cls: "sr-word sr-ghost sr-ghost-far" }
    ];
    for (const slot of slots) {
      const idx = (i + slot.offset + count * 10) % count;
      const word = document.createElement("span");
      word.className = slot.cls;
      word.textContent = this.alternatives[idx];
      wrap.appendChild(word);
    }
    return wrap;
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
async function checkVaultMatches(app, raw) {
  const activeFile = app.workspace.getActiveFile();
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
  const popup = document.createElement("div");
  popup.className = "sr-popup";
  const wordEl = document.createElement("div");
  wordEl.className = "sr-popup-word";
  wordEl.textContent = `"${opts.word}"`;
  popup.appendChild(wordEl);
  const actions = document.createElement("div");
  actions.className = "sr-popup-actions";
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
      if (others.length > 0)
        showVaultConfirm(opts, others);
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
  setTimeout(() => {
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("touchstart", onOutside);
    document.addEventListener("keydown", onKey);
  }, 50);
}
function showVaultConfirm(opts, otherFiles) {
  var _a;
  (_a = document.querySelector(".sr-popup-confirm")) == null ? void 0 : _a.remove();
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
  try {
    positionPopup(confirm, opts.anchorEl);
  } catch (_) {
  }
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
  setTimeout(() => {
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
  }, 50);
}
function makeBtn(label, cls, onClick) {
  const btn = document.createElement("button");
  btn.className = `sr-popup-btn ${cls}`;
  btn.textContent = label;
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
function buildReadingProcessor(app, notify, activeWordState) {
  return function(el, _ctx) {
    processNode(el, app, notify, activeWordState);
  };
}
function processNode(root, app, notify, activeWordState) {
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
    replaceInTextNode(textNode, app, notify, activeWordState);
  }
}
function replaceInTextNode(textNode, app, notify, activeWordState) {
  var _a, _b;
  const text = (_a = textNode.nodeValue) != null ? _a : "";
  const groups = parseSRGroups(text);
  if (groups.length === 0)
    return;
  const parent = textNode.parentNode;
  if (!parent)
    return;
  const fragment = document.createDocumentFragment();
  let cursor = 0;
  for (const group of groups) {
    if (group.from > cursor) {
      fragment.appendChild(document.createTextNode(text.slice(cursor, group.from)));
    }
    const key = groupKey(group);
    if (!(key in activeWordState))
      activeWordState[key] = 0;
    const index = activeWordState[key];
    const word = (_b = group.alternatives[index]) != null ? _b : group.alternatives[0];
    const bubble = document.createElement("span");
    bubble.className = "sr-bubble sr-reading-bubble";
    bubble.setAttribute("data-sr-key", key);
    bubble.setAttribute("data-sr-count", String(group.alternatives.length));
    const count = group.alternatives.length;
    const slots = [
      { offset: -2, cls: "sr-word sr-ghost sr-ghost-far" },
      { offset: -1, cls: "sr-word sr-ghost sr-ghost-near" },
      { offset: 0, cls: "sr-word sr-word-active" },
      { offset: 1, cls: "sr-word sr-ghost sr-ghost-near" },
      { offset: 2, cls: "sr-word sr-ghost sr-ghost-far" }
    ];
    for (const slot of slots) {
      const idx = (index + slot.offset + count * 10) % count;
      const wordEl = document.createElement("span");
      wordEl.className = slot.cls;
      wordEl.textContent = group.alternatives[idx];
      bubble.appendChild(wordEl);
    }
    bubble.addEventListener("mouseenter", () => bubble.classList.add("sr-hovered"));
    bubble.addEventListener("mouseleave", () => setTimeout(() => bubble.classList.remove("sr-hovered"), 250));
    bubble.addEventListener("click", () => {
      showLockPopup({
        app,
        notify,
        word,
        raw: group.raw,
        instanceFrom: -1,
        instanceTo: -1,
        anchorEl: bubble,
        onClose: () => {
        }
      });
    });
    fragment.appendChild(bubble);
    cursor = group.to;
  }
  if (cursor < text.length) {
    fragment.appendChild(document.createTextNode(text.slice(cursor)));
  }
  parent.replaceChild(fragment, textNode);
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
function showPresetMenu(view, cb) {
  const existing = document.getElementById("sr-preset-menu");
  if ((existing == null ? void 0 : existing.dataset.mode) === "form")
    return;
  dismissPresetMenu();
  const menu = document.createElement("div");
  menu.id = "sr-preset-menu";
  menu.className = "sr-preset-menu";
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
      const del = document.createElement("button");
      del.className = "sr-preset-delete";
      del.textContent = "\xD7";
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
      showPresetMenu(view, { ...cb, customPresets: [...cb.customPresets, preset] });
    });
  });
  menu.appendChild(addItem);
  document.body.appendChild(menu);
  positionMenu(menu, view);
  attachKeyboard(menu, cb, view);
}
function makeItem(label, detail, custom, onClick) {
  const item = document.createElement("div");
  item.className = "sr-preset-item" + (custom ? " sr-preset-custom" : "");
  const labelEl = document.createElement("span");
  labelEl.className = "sr-preset-label";
  labelEl.textContent = label;
  const detailEl = document.createElement("span");
  detailEl.className = "sr-preset-detail";
  detailEl.textContent = detail;
  item.appendChild(labelEl);
  item.appendChild(detailEl);
  item.addEventListener("mousedown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    onClick();
  });
  return item;
}
function makeDivider(label) {
  const div = document.createElement("div");
  div.className = "sr-preset-divider";
  if (label)
    div.textContent = label;
  return div;
}
function showAddForm(menu, onSave) {
  menu.dataset.mode = "form";
  menu.replaceChildren();
  const title = document.createElement("div");
  title.className = "sr-preset-divider";
  title.textContent = "New preset";
  menu.appendChild(title);
  const labelInput = makeInput("Name  e.g. A / B / C");
  const altsInput = makeInput("Options  e.g. A | B | C");
  menu.appendChild(labelInput);
  menu.appendChild(altsInput);
  const toggleRow = document.createElement("div");
  toggleRow.className = "sr-preset-toggle-row";
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.id = "sr-local-toggle";
  checkbox.checked = true;
  const toggleLabel = document.createElement("label");
  toggleLabel.htmlFor = "sr-local-toggle";
  toggleLabel.textContent = "Per page (independent per note)";
  toggleRow.appendChild(checkbox);
  toggleRow.appendChild(toggleLabel);
  menu.appendChild(toggleRow);
  const btnRow = document.createElement("div");
  btnRow.className = "sr-preset-btn-row";
  const saveBtn = document.createElement("button");
  saveBtn.className = "sr-preset-save-btn mod-cta";
  saveBtn.textContent = "Save";
  const cancelBtn = document.createElement("button");
  cancelBtn.className = "sr-preset-cancel-btn";
  cancelBtn.textContent = "Cancel";
  btnRow.appendChild(saveBtn);
  btnRow.appendChild(cancelBtn);
  menu.appendChild(btnRow);
  labelInput.focus();
  saveBtn.addEventListener("mousedown", (e) => {
    e.preventDefault();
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
  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = placeholder;
  input.className = "sr-preset-input";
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
  menu._cleanup = () => {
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
  var _a;
  const menu = document.getElementById("sr-preset-menu");
  if (!menu)
    return;
  (_a = menu._cleanup) == null ? void 0 : _a.call(menu);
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
  const toast = document.createElement("div");
  toast.className = "sr-toast";
  toast.textContent = msg;
  document.body.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add("sr-toast-visible"));
  setTimeout(() => {
    toast.classList.remove("sr-toast-visible");
    setTimeout(() => toast.remove(), 300);
  }, 5e3);
}

// main.ts
var refreshEffect = import_state.StateEffect.define();
var COLLAPSE_DELAY = 250;
var ScrollableReplacementPlugin = class extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    this.activeWordState = {};
    this.customPresets = [];
  }
  async onload() {
    try {
      await this.loadState();
      const plugin = this;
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
      this.registerEditorExtension(
        import_view2.ViewPlugin.fromClass(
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
                var _a, _b, _c, _d;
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
                const current = (_c = plugin.activeWordState[key]) != null ? _c : 0;
                plugin.activeWordState[key] = (current + direction + count) % count;
                plugin.saveState();
                const pos = (_d = bubble.getAttribute("data-sr-from")) != null ? _d : key;
                this.hoveredPos.add(pos);
                const existing = this.leaveTimers.get(pos);
                if (existing)
                  clearTimeout(existing);
                view.dispatch({ effects: refreshEffect.of(null) });
              };
              const collapseAll = () => {
                for (const pos of this.hoveredPos) {
                  const pending = this.leaveTimers.get(pos);
                  if (pending)
                    clearTimeout(pending);
                  this.leaveTimers.delete(pos);
                  const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
                  if (el)
                    el.classList.remove("sr-hovered");
                }
                this.hoveredPos.clear();
              };
              this.clickHandler = (e) => {
                var _a, _b, _c, _d;
                const bubble = e.target.closest(".sr-bubble");
                if (!bubble) {
                  collapseAll();
                  return;
                }
                const key = bubble.getAttribute("data-sr-key");
                if (!key)
                  return;
                const filePath = (_b = (_a = plugin.app.workspace.getActiveFile()) == null ? void 0 : _a.path) != null ? _b : "";
                const text = view.state.doc.toString();
                const groups = parseSRGroups(text);
                const group = groups.find((g) => groupKey(g, filePath, g.from) === key);
                if (!group)
                  return;
                const index = (_c = plugin.activeWordState[key]) != null ? _c : 0;
                const word = (_d = group.alternatives[index]) != null ? _d : group.alternatives[0];
                collapseAll();
                showLockPopup({
                  app: plugin.app,
                  notify,
                  word,
                  raw: group.raw,
                  instanceFrom: group.from,
                  instanceTo: group.to,
                  anchorEl: bubble,
                  onClose: () => {
                  }
                });
              };
              this.dblclickHandler = (e) => {
                var _a, _b, _c;
                const bubble = e.target.closest(".sr-bubble");
                if (!bubble)
                  return;
                const key = bubble.getAttribute("data-sr-key");
                if (!key)
                  return;
                const filePath = (_b = (_a = plugin.app.workspace.getActiveFile()) == null ? void 0 : _a.path) != null ? _b : "";
                const text = view.state.doc.toString();
                const groups = parseSRGroups(text);
                const group = groups.find((g) => groupKey(g, filePath, g.from) === key);
                if (!group)
                  return;
                (_c = document.querySelector(".sr-popup")) == null ? void 0 : _c.remove();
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
                  clearTimeout(pending);
                  this.leaveTimers.delete(pos);
                }
                for (const otherPos of this.hoveredPos) {
                  if (otherPos === pos)
                    continue;
                  const pending2 = this.leaveTimers.get(otherPos);
                  if (pending2)
                    clearTimeout(pending2);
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
                const timer = setTimeout(() => {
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
                    clearTimeout(pending);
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
                var _a;
                if (!this.touchKey)
                  return;
                e.preventDefault();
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
                const current = (_a = plugin.activeWordState[this.touchKey]) != null ? _a : 0;
                plugin.activeWordState[this.touchKey] = (current + direction + this.touchCount) % this.touchCount;
                plugin.saveState();
                view.dispatch({ effects: refreshEffect.of(null) });
              };
              this.touchendHandler = (e) => {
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
                    clearTimeout(pending);
                  const t = setTimeout(() => {
                    this.hoveredPos.delete(pos);
                    this.leaveTimers.delete(pos);
                    const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
                    if (el)
                      el.classList.remove("sr-hovered");
                  }, 1200);
                  this.leaveTimers.set(pos, t);
                  return;
                }
                if (this.hoveredPos.has(pos)) {
                  this.hoveredPos.delete(pos);
                  const pending = this.leaveTimers.get(pos);
                  if (pending) {
                    clearTimeout(pending);
                    this.leaveTimers.delete(pos);
                  }
                  const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
                  if (el)
                    el.classList.remove("sr-hovered");
                } else {
                  this.hoveredPos.add(pos);
                  const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
                  if (el)
                    el.classList.add("sr-hovered");
                  const t = setTimeout(() => {
                    this.hoveredPos.delete(pos);
                    this.leaveTimers.delete(pos);
                    const bubble2 = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
                    if (bubble2)
                      bubble2.classList.remove("sr-hovered");
                  }, 3e3);
                  this.leaveTimers.set(pos, t);
                }
              };
              view.dom.addEventListener("wheel", this.scrollHandler, { passive: false });
              view.dom.addEventListener("click", this.clickHandler);
              view.dom.addEventListener("dblclick", this.dblclickHandler);
              view.dom.addEventListener("mouseover", this.mouseoverHandler);
              view.dom.addEventListener("mouseout", this.mouseoutHandler);
              document.addEventListener("touchstart", this.touchstartHandler, { passive: true });
              document.addEventListener("touchmove", this.touchmoveHandler, { passive: false });
              document.addEventListener("touchend", this.touchendHandler);
            }
            destroy() {
              document.removeEventListener("touchstart", this.touchstartHandler);
              document.removeEventListener("touchmove", this.touchmoveHandler);
              document.removeEventListener("touchend", this.touchendHandler);
              for (const t of this.leaveTimers.values())
                clearTimeout(t);
            }
            update(update) {
              const hasRefresh = update.transactions.some(
                (tr) => tr.effects.some((e) => e.is(refreshEffect))
              );
              if (update.docChanged || update.viewportChanged || update.selectionSet || hasRefresh) {
                this.decorations = this.buildDecorations(update.view);
                requestAnimationFrame(() => {
                  for (const pos of this.hoveredPos) {
                    const el = update.view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
                    if (el)
                      el.classList.add("sr-hovered");
                  }
                });
              }
              if (update.docChanged || update.selectionSet) {
                if (cursorInsideEmptyBraces(update.view)) {
                  requestAnimationFrame(() => showPresetMenu(update.view, {
                    customPresets: plugin.customPresets,
                    onSave: (preset) => {
                      plugin.customPresets.push(preset);
                      plugin.saveState();
                    },
                    onDelete: (i) => {
                      plugin.customPresets.splice(i, 1);
                      plugin.saveState();
                    }
                  }));
                } else if (!isMenuInFormMode()) {
                  dismissPresetMenu();
                }
              }
            }
            buildDecorations(view) {
              var _a, _b;
              const builder = new import_state.RangeSetBuilder();
              const text = view.state.doc.toString();
              const groups = parseSRGroups(text);
              const selection = view.state.selection;
              const filePath = (_b = (_a = plugin.app.workspace.getActiveFile()) == null ? void 0 : _a.path) != null ? _b : "";
              for (const group of groups) {
                const key = groupKey(group, filePath, group.from);
                if (!(key in plugin.activeWordState)) {
                  plugin.activeWordState[key] = 0;
                }
                const cursorInside = selection.ranges.some(
                  (r) => r.from <= group.to && r.to >= group.from
                );
                if (cursorInside)
                  continue;
                const index = plugin.activeWordState[key];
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
        )
      );
      this.registerMarkdownPostProcessor(
        buildReadingProcessor(this.app, notify, this.activeWordState)
      );
    } catch (e) {
      console.error("Scrollable Replacement failed to load:", e);
      throw e;
    }
  }
  async onunload() {
    dismissPresetMenu();
    document.querySelectorAll(".sr-popup, .sr-toast").forEach((el) => el.remove());
    await this.saveState();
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
