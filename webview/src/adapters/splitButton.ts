/** Each half retains its own native action, focus and ARIA state. */
export function createSplitButton(primary: HTMLButtonElement, secondary: HTMLButtonElement, layout: 'toolbar' | 'menu') {
  const element = document.createElement('div');
  element.className = 'split-button split-button-' + layout;
  element.append(primary, secondary);
  return element;
}
