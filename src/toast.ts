export function showToast(msg: string): void {
  document.querySelector(".sr-toast")?.remove();

  const toast = createDiv({ cls: "sr-toast", text: msg });
  document.body.appendChild(toast);

  // Trigger enter animation
  window.requestAnimationFrame(() => toast.classList.add("sr-toast-visible"));

  window.setTimeout(() => {
    toast.classList.remove("sr-toast-visible");
    window.setTimeout(() => toast.remove(), 300);
  }, 5000);
}
