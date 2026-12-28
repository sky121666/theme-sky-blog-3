import { writable } from 'svelte/store';

let nextToastId = 1;
export const toastItems = writable([]);

function pushToast(type, message, duration = 3500) {
  const text = String(message ?? '').trim();
  if (!text) return 0;
  const id = nextToastId++;
  toastItems.update((items) => [...items.slice(-3), { id, type, message: text }]);
  if (duration > 0 && typeof setTimeout === 'function') {
    setTimeout(() => dismissToast(id), duration);
  }
  return id;
}

export function dismissToast(id) {
  toastItems.update((items) => items.filter((item) => item.id !== id));
}

export const toast = {
  success: (message, opts) => pushToast('success', message, opts?.duration),
  error: (message, opts) => pushToast('error', message, opts?.duration ?? 4500),
  info: (message, opts) => pushToast('info', message, opts?.duration),
  warning: (message, opts) => pushToast('warning', message, opts?.duration ?? 4000),
  dismiss: dismissToast,
};

export default toast;
