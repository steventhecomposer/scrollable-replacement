import { Plugin, editorInfoField } from "obsidian";
import {
  ViewPlugin, EditorView, ViewUpdate,
  Decoration, DecorationSet
} from "@codemirror/view";
import { RangeSetBuilder, StateEffect } from "@codemirror/state";
import { parseSRGroups, groupKey, wordIndex } from "./src/parser";
import { SRWidget } from "./src/widget";
import { showLockPopup } from "./src/popup";
import { buildReadingProcessor } from "./src/reading";
import { showPresetMenu, dismissPresetMenu, cursorInsideEmptyBraces, isMenuInFormMode } from "./src/preset-menu";
import type { CustomPreset } from "./src/preset-menu";
import { showToast } from "./src/toast";

const refreshEffect = StateEffect.define<null>();
const COLLAPSE_DELAY = 250;

// The note shown in this editor, which is not always the active one (split panes).
function pathOf(plugin: ScrollableReplacementPlugin, view: EditorView): string {
  const info = editorInfoField ? view.state.field(editorInfoField, false) : undefined;
  return info?.file?.path ?? plugin.app.workspace.getActiveFile()?.path ?? "";
}

function findGroup(plugin: ScrollableReplacementPlugin, view: EditorView, bubble: HTMLElement) {
  const from = Number(bubble.getAttribute("data-sr-from"));
  const group = parseSRGroups(view.state.doc.toString()).find((g) => g.from === from);
  if (!group) return null;
  const path = pathOf(plugin, view);
  const key = groupKey(group, path);
  return { group, key, index: wordIndex(plugin.activeWordState, group, key, path, from) };
}

function bubbleExtension(plugin: ScrollableReplacementPlugin, notify: (msg: string) => void) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      private scrollHandler: (e: WheelEvent) => void;
      private clickHandler: (e: MouseEvent) => void;
      private dblclickHandler: (e: MouseEvent) => void;
      private mouseoverHandler: (e: MouseEvent) => void;
      private mouseoutHandler: (e: MouseEvent) => void;
      private touchstartHandler: (e: TouchEvent) => void;
      private touchmoveHandler: (e: TouchEvent) => void;
      private touchendHandler: (e: TouchEvent) => void;
      private removeListeners: () => void;
      private accumulated: Record<string, number> = {};
      private readonly THRESHOLD = 50;

      private hoveredPos = new Set<string>();
      private leaveTimers = new Map<string, number>();

      // Touch state
      private touchBubble: HTMLElement | null = null;
      private touchKey = "";
      private touchCount = 0;
      private touchPos = "";
      private touchStartY = 0;
      private touchAccum = 0;
      private touchMoved = false;
      private longPressTimer: number | null = null;

      constructor(view: EditorView) {
        this.decorations = this.buildDecorations(view);

        // --- Scroll: cycle words ---
        this.scrollHandler = (e: WheelEvent) => {
          const bubble = (e.target as HTMLElement).closest<HTMLElement>(".sr-bubble");
          if (!bubble) return;

          e.preventDefault();
          e.stopPropagation();

          const key = bubble.getAttribute("data-sr-key");
          const count = parseInt(bubble.getAttribute("data-sr-count") ?? "1", 10);
          if (!key || count < 2) return;

          this.accumulated[key] = (this.accumulated[key] ?? 0) + e.deltaY;
          if (Math.abs(this.accumulated[key]) < this.THRESHOLD) return;

          const direction = this.accumulated[key] < 0 ? -1 : 1;
          this.accumulated[key] = 0;

          const found = findGroup(plugin, view, bubble);
          if (!found) return;
          plugin.activeWordState[key] = (found.index + direction + count) % count;
          void plugin.saveState();

          const pos = bubble.getAttribute("data-sr-from") ?? key;
          this.hoveredPos.add(pos);
          const existing = this.leaveTimers.get(pos);
          if (existing) window.clearTimeout(existing);

          view.dispatch({ effects: refreshEffect.of(null) });
        };

        const collapseAll = () => {
          for (const pos of this.hoveredPos) {
            const pending = this.leaveTimers.get(pos);
            if (pending) window.clearTimeout(pending);
            this.leaveTimers.delete(pos);
            const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
            if (el) el.classList.remove("sr-hovered");
          }
          this.hoveredPos.clear();
        };

        // --- Single click: show lock popup ---
        const openPopup = (bubble: HTMLElement) => {
          const found = findGroup(plugin, view, bubble);
          if (!found) return;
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
            onClose: () => {},
          });
        };

        this.clickHandler = (e: MouseEvent) => {
          const bubble = (e.target as HTMLElement).closest<HTMLElement>(".sr-bubble");
          if (!bubble) { collapseAll(); return; }
          openPopup(bubble);
        };

        // --- Double click: dissolve bubble for editing ---
        this.dblclickHandler = (e: MouseEvent) => {
          const bubble = (e.target as HTMLElement).closest<HTMLElement>(".sr-bubble");
          if (!bubble) return;

          const group = findGroup(plugin, view, bubble)?.group;
          if (!group) return;

          document.querySelector(".sr-popup")?.remove();
          collapseAll();
          view.dispatch({ selection: { anchor: group.from + 2 } });
          view.focus();
        };

        // --- Hover ---
        this.mouseoverHandler = (e: MouseEvent) => {
          const bubble = (e.target as HTMLElement).closest<HTMLElement>(".sr-bubble");
          if (!bubble) return;
          const pos = bubble.getAttribute("data-sr-from");
          if (!pos) return;

          const pending = this.leaveTimers.get(pos);
          if (pending) { window.clearTimeout(pending); this.leaveTimers.delete(pos); }

          for (const otherPos of this.hoveredPos) {
            if (otherPos === pos) continue;
            const pending2 = this.leaveTimers.get(otherPos);
            if (pending2) window.clearTimeout(pending2);
            this.leaveTimers.delete(otherPos);
            this.hoveredPos.delete(otherPos);
            const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${otherPos}"]`);
            if (el) el.classList.remove("sr-hovered");
          }

          this.hoveredPos.add(pos);
          bubble.classList.add("sr-hovered");
        };

        this.mouseoutHandler = (e: MouseEvent) => {
          const bubble = (e.target as HTMLElement).closest<HTMLElement>(".sr-bubble");
          if (!bubble) return;
          const pos = bubble.getAttribute("data-sr-from");
          if (!pos) return;

          const timer = window.setTimeout(() => {
            this.hoveredPos.delete(pos);
            this.leaveTimers.delete(pos);
            const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
            if (el) el.classList.remove("sr-hovered");
          }, COLLAPSE_DELAY);

          this.leaveTimers.set(pos, timer);
        };

        // --- Touch: tap to expand, swipe to cycle, tap again to lock ---
        const collapseAllBubbles = () => {
          for (const p of Array.from(this.hoveredPos)) {
            const pending = this.leaveTimers.get(p);
            if (pending) { window.clearTimeout(pending); this.leaveTimers.delete(p); }
            this.hoveredPos.delete(p);
            const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${p}"]`);
            if (el) el.classList.remove("sr-hovered");
          }
        };

        this.touchstartHandler = (e: TouchEvent) => {
          const bubble = (e.target as HTMLElement).closest<HTMLElement>(".sr-bubble");
          if (!bubble) {
            // Tapped outside any bubble — collapse all and let editor handle it
            this.touchKey = "";
            collapseAllBubbles();
            return;
          }
          this.touchBubble = bubble;
          this.touchKey   = bubble.getAttribute("data-sr-key") ?? "";
          this.touchCount = parseInt(bubble.getAttribute("data-sr-count") ?? "1", 10);
          this.touchPos   = bubble.getAttribute("data-sr-from") ?? "";
          this.touchStartY = e.touches[0].clientY;
          this.touchAccum = 0;
          this.touchMoved = false;
        };

        this.touchmoveHandler = (e: TouchEvent) => {
          if (!this.touchKey || !this.touchBubble) return;
          e.preventDefault();
          e.stopPropagation(); // keep Obsidian's pull-down and sidebar swipes out of it

          const deltaY = this.touchStartY - e.touches[0].clientY; // swipe up = forward
          this.touchAccum += deltaY;
          this.touchStartY = e.touches[0].clientY;

          if (Math.abs(this.touchAccum) < this.THRESHOLD) return;
          this.touchMoved = true;

          const direction = this.touchAccum > 0 ? 1 : -1;
          this.touchAccum = 0;
          if (this.touchCount < 2) return;

          // Expand bubble while swiping
          if (this.touchPos && !this.hoveredPos.has(this.touchPos)) {
            this.hoveredPos.add(this.touchPos);
            const liveBubble = view.dom.querySelector(`.sr-bubble[data-sr-from="${this.touchPos}"]`);
            if (liveBubble) liveBubble.classList.add("sr-hovered");
          }

          const found = findGroup(plugin, view, this.touchBubble);
          if (!found) return;
          plugin.activeWordState[this.touchKey] = (found.index + direction + this.touchCount) % this.touchCount;
          void plugin.saveState();
          view.dispatch({ effects: refreshEffect.of(null) });
        };

        this.touchendHandler = (e: TouchEvent) => {
          const bubble = this.touchBubble;
          this.touchBubble = null;

          const pos = this.touchPos;
          const key = this.touchKey;
          if (!key) return;
          this.touchKey = ""; // clear so next non-bubble touch isn't affected
          e.preventDefault(); // suppress synthetic click only when we handled a bubble touch

          if (this.touchMoved) {
            // Keep expanded briefly after swipe, then collapse
            const pending = this.leaveTimers.get(pos);
            if (pending) window.clearTimeout(pending);
            const t = window.setTimeout(() => {
              this.hoveredPos.delete(pos);
              this.leaveTimers.delete(pos);
              const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
              if (el) el.classList.remove("sr-hovered");
            }, 1200);
            this.leaveTimers.set(pos, t);
            return;
          }

          if (e.type === "touchcancel") return;

          // First tap opens the bubble, a second tap offers to lock the word
          if (this.hoveredPos.has(pos)) {
            if (bubble) openPopup(bubble);
          } else {
            this.hoveredPos.add(pos);
            const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
            if (el) el.classList.add("sr-hovered");
            // Auto-collapse after 3s if user doesn't interact
            const t = window.setTimeout(() => {
              this.hoveredPos.delete(pos);
              this.leaveTimers.delete(pos);
              const bubble2 = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
              if (bubble2) bubble2.classList.remove("sr-hovered");
            }, 3000);
            this.leaveTimers.set(pos, t);
          }
        };

        // Listen on this editor only. Document-wide listeners ran once per open
        // tab, so one swipe moved the word several steps.
        // Without this, pressing the mouse puts the cursor beside the bubble, which
        // turns it back into raw text before the click arrives. Must run first.
        const keepBubble = (e: Event) => {
          if ((e.target as HTMLElement).closest(".sr-bubble")) e.preventDefault();
        };

        const events: [string, EventListener, (AddEventListenerOptions | boolean)?][] = [
          ["mousedown", keepBubble, true],
          ["wheel", this.scrollHandler as EventListener, { passive: false }],
          ["click", this.clickHandler as EventListener],
          ["dblclick", this.dblclickHandler as EventListener],
          ["mouseover", this.mouseoverHandler as EventListener],
          ["mouseout", this.mouseoutHandler as EventListener],
          ["touchstart", this.touchstartHandler as EventListener, { passive: true }],
          ["touchmove", this.touchmoveHandler as EventListener, { passive: false }],
          ["touchend", this.touchendHandler as EventListener],
          ["touchcancel", this.touchendHandler as EventListener],
        ];
        for (const [name, fn, options] of events) view.dom.addEventListener(name, fn, options);
        this.removeListeners = () => {
          for (const [name, fn, options] of events) view.dom.removeEventListener(name, fn, options);
        };
      }

      destroy() {
        this.removeListeners();
        for (const t of this.leaveTimers.values()) window.clearTimeout(t);
      }

      update(update: ViewUpdate) {
        const hasRefresh = update.transactions.some((tr) =>
          tr.effects.some((e) => e.is(refreshEffect))
        );
        if (update.docChanged || update.viewportChanged || update.selectionSet || hasRefresh) {
          this.decorations = this.buildDecorations(update.view);
          window.requestAnimationFrame(() => {
            for (const pos of this.hoveredPos) {
              const el = update.view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
              if (el) el.classList.add("sr-hovered");
            }
          });
        }

        // Show preset menu when cursor lands inside empty {{|}}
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
              },
            }));
          } else if (!isMenuInFormMode()) {
            dismissPresetMenu();
          }
        }
      }

      buildDecorations(view: EditorView): DecorationSet {
        const builder = new RangeSetBuilder<Decoration>();
        const text = view.state.doc.toString();
        const groups = parseSRGroups(text);
        const selection = view.state.selection;
        const filePath = pathOf(plugin, view);

        for (const group of groups) {
          const key = groupKey(group, filePath);

          const cursorInside = selection.ranges.some(
            (r) => r.from <= group.to && r.to >= group.from
          );
          if (cursorInside) continue;

          const index = wordIndex(plugin.activeWordState, group, key, filePath, group.from);

          builder.add(
            group.from,
            group.to,
            Decoration.replace({
              widget: new SRWidget(index, group.alternatives, key, group.from),
            })
          );
        }

        return builder.finish();
      }
    },
    { decorations: (v) => v.decorations }
  );
}

interface SavedData {
  activeWordState: Record<string, number>;
  customPresets: CustomPreset[];
}

export default class ScrollableReplacementPlugin extends Plugin {
  activeWordState: Record<string, number> = {};
  customPresets: CustomPreset[] = [];

  async onload() {
    try {
    await this.loadState();

    const notify = (msg: string) => showToast(msg);

    // Auto-close {{ to {{|}}
    this.registerEditorExtension(
      EditorView.inputHandler.of((view, from, to, text) => {
        if (text !== "{") return false;
        const charBefore = view.state.doc.sliceString(from - 1, from);
        if (charBefore !== "{") return false;
        view.dispatch({
          changes: { from, to, insert: "{}}" },
          selection: { anchor: from + 1 },
        });
        return true;
      })
    );

    // Main ViewPlugin: decorations + scroll + click + hover
    this.registerEditorExtension(bubbleExtension(this, notify));

    // Reading view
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
    const saved = (await this.loadData()) as Partial<SavedData> | null;
    this.activeWordState = saved?.activeWordState ?? {};
    this.customPresets   = saved?.customPresets   ?? [];
  }

  async saveState() {
    await this.saveData({
      activeWordState: this.activeWordState,
      customPresets:   this.customPresets,
    });
  }
}
