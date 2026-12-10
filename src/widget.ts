import { WidgetType } from "@codemirror/view";
import { fillWheel } from "./wheel";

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
    return other.activeIndex === this.activeIndex
      && other.from === this.from
      && other.groupKey === this.groupKey
      && other.alternatives.join("|") === this.alternatives.join("|");
  }

  toDOM(): HTMLElement {
    const wrap = createSpan({ cls: "sr-bubble" });
    this.updateDOM(wrap);
    return wrap;
  }

  updateDOM(dom: HTMLElement): boolean {
    dom.setAttribute("data-sr-key", this.groupKey);
    dom.setAttribute("data-sr-from", String(this.from));
    fillWheel(dom, this.alternatives, this.activeIndex);
    return true;
  }

  ignoreEvent() {
    return false;
  }
}
