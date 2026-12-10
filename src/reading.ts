import { MarkdownPostProcessorContext, App } from "obsidian";
import { parseSRGroups, groupKey, wordIndex } from "./parser";
import { showLockPopup } from "./popup";
import { Notify } from "./replacer";
import { fillWheel } from "./wheel";

const THRESHOLD = 50;

interface Env {
  app: App;
  notify: Notify;
  state: Record<string, number>;
  save: () => void;
  path: string;
  seen: Map<string, number>; // identical {{!...}} groups already passed in this note
}

export function buildReadingProcessor(
  app: App,
  notify: Notify,
  state: Record<string, number>,
  save: () => void
) {
  return function (el: HTMLElement, ctx: MarkdownPostProcessorContext) {
    // Count the local groups above this block so it shares keys with the editor
    const seen = new Map<string, number>();
    const info = ctx.getSectionInfo(el);
    if (info) {
      const above = info.text.split("\n").slice(0, info.lineStart).join("\n");
      for (const g of parseSRGroups(above)) {
        if (g.isLocal) seen.set(g.alternatives.join("|"), g.ordinal + 1);
      }
    }
    processNode(el, { app, notify, state, save, path: ctx.sourcePath, seen });
  };
}

function processNode(root: HTMLElement, env: Env): void {
  // Collect text nodes that contain {{ so we don't mutate while walking
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const targets: Text[] = [];

  let node: Node | null;
  while ((node = walker.nextNode())) {
    if ((node as Text).nodeValue?.includes("{{")) {
      targets.push(node as Text);
    }
  }

  for (const textNode of targets) {
    replaceInTextNode(textNode, env);
  }
}

function replaceInTextNode(textNode: Text, env: Env): void {
  const text = textNode.nodeValue ?? "";
  const groups = parseSRGroups(text);
  if (groups.length === 0) return;

  const parent = textNode.parentNode;
  if (!parent) return;

  const fragment = createFragment();
  let cursor = 0;

  for (const group of groups) {
    // Text before this group
    if (group.from > cursor) {
      fragment.appendChild(document.createTextNode(text.slice(cursor, group.from)));
    }

    if (group.isLocal) {
      const words = group.alternatives.join("|");
      group.ordinal = env.seen.get(words) ?? 0;
      env.seen.set(words, group.ordinal + 1);
    }

    fragment.appendChild(makeBubble(group, env));
    cursor = group.to;
  }

  // Remaining text
  if (cursor < text.length) {
    fragment.appendChild(document.createTextNode(text.slice(cursor)));
  }

  parent.replaceChild(fragment, textNode);
}

function makeBubble(group: ReturnType<typeof parseSRGroups>[number], env: Env): HTMLElement {
  const key = groupKey(group, env.path);
  const count = group.alternatives.length;
  const current = () => wordIndex(env.state, group, key);

  const bubble = createSpan({ cls: "sr-bubble sr-reading-bubble" });
  bubble.setAttribute("data-sr-key", key);
  fillWheel(bubble, group.alternatives, current());

  const step = (direction: number) => {
    if (count < 2) return;
    env.state[key] = (current() + direction + count) % count;
    fillWheel(bubble, group.alternatives, env.state[key]);
    env.save();
  };

  let wheel = 0;
  bubble.addEventListener("wheel", (e) => {
    e.preventDefault();
    e.stopPropagation();
    wheel += e.deltaY;
    if (Math.abs(wheel) < THRESHOLD) return;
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
    if (Math.abs(swipe) < THRESHOLD) return;
    step(swipe > 0 ? 1 : -1);
    swipe = 0;
  }, { passive: false });

  // Hover expand/collapse for reading view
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
      onClose: () => {},
    });
  });

  return bubble;
}
