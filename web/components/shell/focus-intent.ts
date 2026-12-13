type Intent = "heading" | "keep";

let intent: Intent = "heading";
let navigated = false;

export function setFocusIntent(next: Intent) {
  intent = next;
}

export function consumeFocusIntent(): boolean {
  const first = !navigated;
  navigated = true;
  const current = intent;
  intent = "heading";
  return !first && current === "heading";
}
