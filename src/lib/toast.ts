type Listener = () => void;

let message = "";
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<Listener>();

function publish(next: string) {
  message = next;
  listeners.forEach((listener) => listener());
}

export function toast(next: string) {
  clearTimeout(timer);
  publish(next);
  timer = setTimeout(() => publish(""), 2600);
}

export const toastStore = {
  get: () => message,
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
