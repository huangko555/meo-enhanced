/** The two magnifiers and the filled fit-to-canvas symbol must survive HTML serialization. */
export function imageViewerIcons(toolbar: Element) {
  const icons = [...toolbar.querySelectorAll('button svg')];
  return icons.length === 6 && icons.every(icon => icon.getBoundingClientRect().width === 18)
    && icons[2].querySelector('circle') !== null && icons[3].querySelector('circle') !== null
    && icons[4].querySelector('path[fill="currentColor"][stroke="none"]') !== null;
}

/** Measure the visible separator as well as both neighbouring click targets. */
export function imageCounterGeometry(counter: Element) {
  const text = document.createTreeWalker(counter, NodeFilter.SHOW_TEXT);
  for (let node = text.nextNode(); node; node = text.nextNode()) {
    const slash = node.textContent!.indexOf('/');
    if (slash < 0) continue;
    const range = document.createRange();
    range.setStart(node, slash);
    range.setEnd(node, slash + 1);
    return {
      previous: counter.previousElementSibling!.getBoundingClientRect().left,
      slash: range.getBoundingClientRect().left,
      next: counter.nextElementSibling!.getBoundingClientRect().left,
      width: counter.parentElement!.getBoundingClientRect().width
    };
  }
  throw new Error('Missing image counter separator');
}
