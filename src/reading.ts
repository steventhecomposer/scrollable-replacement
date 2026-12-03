import { MarkdownPostProcessorContext, App } from "obsidian";
import { parseSRGroups, groupKey } from "./parser";
import { showLockPopup } from "./popup";
import { Notify } from "./replacer";

export function buildReadingProcessor(
  app: App,
  notify: Notify,
  activeWordState: Record<string, number>
) {
  return function (el: HTMLElement, _ctx: MarkdownPostProcessorContext) {
    processNode(el, app, notify, activeWordState);
  };
}

function processNode(
  root: HTMLElement,
  app: App,
  notify: Notify,
  activeWordState: Record<string, number>
): void {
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
    replaceInTextNode(textNode, app, notify, activeWordState);
  }
}

function replaceInTextNode(
  textNode: Text,
  app: App,
  notify: Notify,
  activeWordState: Record<string, number>
): void {
  const text = textNode.nodeValue ?? "";
  const groups = parseSRGroups(text);
  if (groups.length === 0) return;

  const parent = textNode.parentNode;
  if (!parent) return;

  const fragment = document.createDocumentFragment();
  let cursor = 0;

  for (const group of groups) {
    // Text before this group
    if (group.from > cursor) {
      fragment.appendChild(document.createTextNode(text.slice(cursor, group.from)));
    }

    const key = groupKey(group);
    if (!(key in activeWordState)) activeWordState[key] = 0;
    const index = activeWordState[key];
    const word = group.alternatives[index] ?? group.alternatives[0];

    const bubble = document.createElement("span");
    bubble.className = "sr-bubble sr-reading-bubble";
    bubble.setAttribute("data-sr-key", key);
    bubble.setAttribute("data-sr-count", String(group.alternatives.length));

    const count = group.alternatives.length;
    const slots = [
      { offset: -2, cls: "sr-word sr-ghost sr-ghost-far" },
      { offset: -1, cls: "sr-word sr-ghost sr-ghost-near" },
      { offset:  0, cls: "sr-word sr-word-active" },
      { offset:  1, cls: "sr-word sr-ghost sr-ghost-near" },
      { offset:  2, cls: "sr-word sr-ghost sr-ghost-far" },
    ];
    for (const slot of slots) {
      const idx = (index + slot.offset + count * 10) % count;
      const wordEl = document.createElement("span");
      wordEl.className = slot.cls;
      wordEl.textContent = group.alternatives[idx];
      bubble.appendChild(wordEl);
    }

    // Hover expand/collapse for reading view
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
        onClose: () => {},
      });
    });

    fragment.appendChild(bubble);
    cursor = group.to;
  }

  // Remaining text
  if (cursor < text.length) {
    fragment.appendChild(document.createTextNode(text.slice(cursor)));
  }

  parent.replaceChild(fragment, textNode);
}
