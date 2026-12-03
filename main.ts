import { Plugin } from "obsidian";
import {
  ViewPlugin, EditorView, ViewUpdate,
  Decoration, DecorationSet
} from "@codemirror/view";
import { RangeSetBuilder, StateEffect } from "@codemirror/state";
import { parseSRGroups, groupKey } from "./src/parser";
import { SRWidget } from "./src/widget";
import { showLockPopup } from "./src/popup";
import { buildReadingProcessor } from "./src/reading";
import { showPresetMenu, dismissPresetMenu, cursorInsideEmptyBraces, isMenuInFormMode } from "./src/preset-menu";
import type { CustomPreset } from "./src/preset-menu";
import { showToast } from "./src/toast";

const refreshEffect = StateEffect.define<null>();
const COLLAPSE_DELAY = 250;

export default class ScrollableReplacementPlugin extends Plugin {
  activeWordState: Record<string, number> = {};
  customPresets: CustomPreset[] = [];

  async onload() {
    try {
    await this.loadState();

    const plugin = this;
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
    this.registerEditorExtension(
      ViewPlugin.fromClass(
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
          private accumulated: Record<string, number> = {};
          private readonly THRESHOLD = 50;

          private hoveredPos = new Set<string>();
          private leaveTimers = new Map<string, ReturnType<typeof setTimeout>>();

          // Touch state
          private touchBubble: HTMLElement | null = null;
          private touchKey = "";
          private touchCount = 0;
          private touchPos = "";
          private touchStartY = 0;
          private touchAccum = 0;
          private touchMoved = false;
          private longPressTimer: ReturnType<typeof setTimeout> | null = null;

          constructor(view: EditorView) {
            this.decorations = this.buildDecorations(view);

            // --- Scroll: cycle words ---
            this.scrollHandler = (e: WheelEvent) => {
              const bubble = (e.target as HTMLElement).closest(".sr-bubble") as HTMLElement | null;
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

              const current = plugin.activeWordState[key] ?? 0;
              plugin.activeWordState[key] = (current + direction + count) % count;
              plugin.saveState();

              const pos = bubble.getAttribute("data-sr-from") ?? key;
              this.hoveredPos.add(pos);
              const existing = this.leaveTimers.get(pos);
              if (existing) clearTimeout(existing);

              view.dispatch({ effects: refreshEffect.of(null) });
            };

            const collapseAll = () => {
              for (const pos of this.hoveredPos) {
                const pending = this.leaveTimers.get(pos);
                if (pending) clearTimeout(pending);
                this.leaveTimers.delete(pos);
                const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
                if (el) el.classList.remove("sr-hovered");
              }
              this.hoveredPos.clear();
            };

            // --- Single click: show lock popup ---
            this.clickHandler = (e: MouseEvent) => {
              const bubble = (e.target as HTMLElement).closest(".sr-bubble") as HTMLElement | null;

              if (!bubble) { collapseAll(); return; }

              const key = bubble.getAttribute("data-sr-key");
              if (!key) return;

              const filePath = plugin.app.workspace.getActiveFile()?.path ?? "";
              const text = view.state.doc.toString();
              const groups = parseSRGroups(text);
              const group = groups.find((g) => groupKey(g, filePath, g.from) === key);
              if (!group) return;

              const index = plugin.activeWordState[key] ?? 0;
              const word = group.alternatives[index] ?? group.alternatives[0];

              collapseAll();

              showLockPopup({
                app: plugin.app,
                notify,
                word,
                raw: group.raw,
                instanceFrom: group.from,
                instanceTo: group.to,
                anchorEl: bubble,
                onClose: () => {},
              });
            };

            // --- Double click: dissolve bubble for editing ---
            this.dblclickHandler = (e: MouseEvent) => {
              const bubble = (e.target as HTMLElement).closest(".sr-bubble") as HTMLElement | null;
              if (!bubble) return;

              const key = bubble.getAttribute("data-sr-key");
              if (!key) return;

              const filePath = plugin.app.workspace.getActiveFile()?.path ?? "";
              const text = view.state.doc.toString();
              const groups = parseSRGroups(text);
              const group = groups.find((g) => groupKey(g, filePath, g.from) === key);
              if (!group) return;

              document.querySelector(".sr-popup")?.remove();
              collapseAll();
              view.dispatch({ selection: { anchor: group.from + 2 } });
              view.focus();
            };

            // --- Hover ---
            this.mouseoverHandler = (e: MouseEvent) => {
              const bubble = (e.target as HTMLElement).closest(".sr-bubble") as HTMLElement | null;
              if (!bubble) return;
              const pos = bubble.getAttribute("data-sr-from");
              if (!pos) return;

              const pending = this.leaveTimers.get(pos);
              if (pending) { clearTimeout(pending); this.leaveTimers.delete(pos); }

              for (const otherPos of this.hoveredPos) {
                if (otherPos === pos) continue;
                const pending2 = this.leaveTimers.get(otherPos);
                if (pending2) clearTimeout(pending2);
                this.leaveTimers.delete(otherPos);
                this.hoveredPos.delete(otherPos);
                const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${otherPos}"]`);
                if (el) el.classList.remove("sr-hovered");
              }

              this.hoveredPos.add(pos);
              bubble.classList.add("sr-hovered");
            };

            this.mouseoutHandler = (e: MouseEvent) => {
              const bubble = (e.target as HTMLElement).closest(".sr-bubble") as HTMLElement | null;
              if (!bubble) return;
              const pos = bubble.getAttribute("data-sr-from");
              if (!pos) return;

              const timer = setTimeout(() => {
                this.hoveredPos.delete(pos);
                this.leaveTimers.delete(pos);
                const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
                if (el) el.classList.remove("sr-hovered");
              }, COLLAPSE_DELAY);

              this.leaveTimers.set(pos, timer);
            };

            // --- Touch: tap to expand, swipe to cycle, tap again to lock, double-tap to edit ---
            const collapseAllBubbles = () => {
              for (const p of Array.from(this.hoveredPos)) {
                const pending = this.leaveTimers.get(p);
                if (pending) { clearTimeout(pending); this.leaveTimers.delete(p); }
                this.hoveredPos.delete(p);
                const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${p}"]`);
                if (el) el.classList.remove("sr-hovered");
              }
            };

            this.touchstartHandler = (e: TouchEvent) => {
              const bubble = (e.target as HTMLElement).closest(".sr-bubble") as HTMLElement | null;
              if (!bubble) {
                // Tapped outside any bubble — collapse all and let editor handle it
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
              if (!this.touchKey) return;
              e.preventDefault();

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

              const current = plugin.activeWordState[this.touchKey] ?? 0;
              plugin.activeWordState[this.touchKey] = (current + direction + this.touchCount) % this.touchCount;
              plugin.saveState();
              view.dispatch({ effects: refreshEffect.of(null) });
            };

            this.touchendHandler = (e: TouchEvent) => {
              this.touchBubble = null;

              const pos = this.touchPos;
              const key = this.touchKey;
              if (!key) return;
              this.touchKey = ""; // clear so next non-bubble touch isn't affected
              e.preventDefault(); // suppress synthetic click only when we handled a bubble touch

              if (this.touchMoved) {
                // Keep expanded briefly after swipe, then collapse
                const pending = this.leaveTimers.get(pos);
                if (pending) clearTimeout(pending);
                const t = setTimeout(() => {
                  this.hoveredPos.delete(pos);
                  this.leaveTimers.delete(pos);
                  const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
                  if (el) el.classList.remove("sr-hovered");
                }, 1200);
                this.leaveTimers.set(pos, t);
                return;
              }

              // Tap: toggle expand/collapse — never locks
              if (this.hoveredPos.has(pos)) {
                this.hoveredPos.delete(pos);
                const pending = this.leaveTimers.get(pos);
                if (pending) { clearTimeout(pending); this.leaveTimers.delete(pos); }
                const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
                if (el) el.classList.remove("sr-hovered");
              } else {
                this.hoveredPos.add(pos);
                const el = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
                if (el) el.classList.add("sr-hovered");
                // Auto-collapse after 3s if user doesn't interact
                const t = setTimeout(() => {
                  this.hoveredPos.delete(pos);
                  this.leaveTimers.delete(pos);
                  const bubble2 = view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
                  if (bubble2) bubble2.classList.remove("sr-hovered");
                }, 3000);
                this.leaveTimers.set(pos, t);
              }
            };

            view.dom.addEventListener("wheel", this.scrollHandler, { passive: false });
            view.dom.addEventListener("click", this.clickHandler);
            view.dom.addEventListener("dblclick", this.dblclickHandler);
            view.dom.addEventListener("mouseover", this.mouseoverHandler);
            view.dom.addEventListener("mouseout", this.mouseoutHandler);
            // Use document-level touch listeners so CM6's own editor touch handling is untouched
            document.addEventListener("touchstart", this.touchstartHandler, { passive: true });
            document.addEventListener("touchmove", this.touchmoveHandler, { passive: false });
            document.addEventListener("touchend", this.touchendHandler);
          }

          destroy() {
            document.removeEventListener("touchstart", this.touchstartHandler);
            document.removeEventListener("touchmove", this.touchmoveHandler);
            document.removeEventListener("touchend", this.touchendHandler);
            for (const t of this.leaveTimers.values()) clearTimeout(t);
          }

          update(update: ViewUpdate) {
            const hasRefresh = update.transactions.some((tr) =>
              tr.effects.some((e) => e.is(refreshEffect))
            );
            if (update.docChanged || update.viewportChanged || update.selectionSet || hasRefresh) {
              this.decorations = this.buildDecorations(update.view);
              requestAnimationFrame(() => {
                for (const pos of this.hoveredPos) {
                  const el = update.view.dom.querySelector(`.sr-bubble[data-sr-from="${pos}"]`);
                  if (el) el.classList.add("sr-hovered");
                }
              });
            }

            // Show preset menu when cursor lands inside empty {{|}}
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
            const filePath = plugin.app.workspace.getActiveFile()?.path ?? "";

            for (const group of groups) {
              const key = groupKey(group, filePath, group.from);

              if (!(key in plugin.activeWordState)) {
                plugin.activeWordState[key] = 0;
              }

              const cursorInside = selection.ranges.some(
                (r) => r.from <= group.to && r.to >= group.from
              );
              if (cursorInside) continue;

              const index = plugin.activeWordState[key];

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
      )
    );

    // Reading view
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
    const saved = await this.loadData();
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
