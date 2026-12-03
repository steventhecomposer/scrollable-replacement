export function showToast(msg: string): void {
  document.querySelector(".sr-toast")?.remove();

  const toast = document.createElement("div");
  toast.className = "sr-toast";
  toast.textContent = msg;
  document.body.appendChild(toast);

  // Trigger enter animation
  requestAnimationFrame(() => toast.classList.add("sr-toast-visible"));

  setTimeout(() => {
    toast.classList.remove("sr-toast-visible");
    setTimeout(() => toast.remove(), 300);
  }, 5000);
}
