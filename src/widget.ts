import { WidgetType } from "@codemirror/view";

export class SRWidget extends WidgetType {
  constructor(
    readonly activeIndex: number,
    readonly alternatives: string[],
    readonly groupKey: string,
    readonly from: number   // document position — unique identity per instance
  ) {
    super();
  }

  eq(other: SRWidget) {
    return other.activeIndex === this.activeIndex && other.from === this.from;
  }

  toDOM(): HTMLElement {
    const count = this.alternatives.length;
    const i = this.activeIndex;

    const wrap = document.createElement("span");
    wrap.className = "sr-bubble";
    wrap.setAttribute("data-sr-key", this.groupKey);
    wrap.setAttribute("data-sr-from", String(this.from));
    wrap.setAttribute("data-sr-count", String(count));

    // Always render drum words — CSS controls visibility on hover
    const slots = [
      { offset: -2, cls: "sr-word sr-ghost sr-ghost-far" },
      { offset: -1, cls: "sr-word sr-ghost sr-ghost-near" },
      { offset:  0, cls: "sr-word sr-word-active" },
      { offset:  1, cls: "sr-word sr-ghost sr-ghost-near" },
      { offset:  2, cls: "sr-word sr-ghost sr-ghost-far" },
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
}
