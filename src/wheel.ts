// The five slots of the drum, top to bottom. A slot is only shown when there are
// enough words to fill it without showing the same word twice.
const SLOTS = [
  { offset: -2, min: 5, cls: "sr-word sr-ghost sr-ghost-far" },
  { offset: -1, min: 3, cls: "sr-word sr-ghost sr-ghost-near" },
  { offset:  0, min: 1, cls: "sr-word sr-word-active" },
  { offset:  1, min: 2, cls: "sr-word sr-ghost sr-ghost-near" },
  { offset:  2, min: 4, cls: "sr-word sr-ghost sr-ghost-far" },
];

// Fills a bubble in place. Reusing the same elements matters: a scroll or swipe
// stays attached to the element it started on, so replacing it ends the gesture.
export function fillWheel(bubble: HTMLElement, words: string[], index: number): void {
  const count = words.length;
  while (bubble.children.length < SLOTS.length) bubble.createSpan();
  SLOTS.forEach((slot, i) => {
    const span = bubble.children[i] as HTMLElement;
    span.className = count >= slot.min ? slot.cls : `${slot.cls} sr-unused`;
    span.textContent = words[(index + slot.offset + count * 10) % count];
  });
  bubble.setAttribute("data-sr-count", String(count));
}
