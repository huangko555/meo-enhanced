import { createElement, X } from 'lucide';

export function reviewButton(text: string, className = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = text;
  return button;
}

export function createReviewDialog(name: string, icon: typeof X, title: string, cancelLabel: string, cancel: () => void) {
  const dialog = document.createElement('dialog');
  dialog.classList.add('meo-review', name);
  const header = document.createElement('header');
  const heading = document.createElement('h2');
  heading.id = name + '-heading';
  heading.textContent = title;
  dialog.setAttribute('aria-labelledby', heading.id);
  const close = reviewButton('', 'format-button');
  close.setAttribute('aria-label', cancelLabel);
  close.append(createElement(X, { width: 16, height: 16, 'aria-hidden': 'true' }));
  header.append(createElement(icon, { width: 19, height: 19, 'aria-hidden': 'true' }), heading, close);
  const body = document.createElement('div');
  body.classList.add('meo-review-body', name + '-body');
  const footer = document.createElement('footer');
  dialog.append(header, body, footer);
  // Like toolbar buttons, commands should not move the document's native range.
  dialog.addEventListener('mousedown', event => {
    if (event.target instanceof Element && event.target.closest('button')) event.preventDefault();
  });
  close.addEventListener('click', cancel);
  dialog.addEventListener('cancel', event => { event.preventDefault(); cancel(); });
  return {
    dialog, body, footer, heading, close,
    show() { document.body.append(dialog); dialog.showModal(); },
    dispose() { dialog.close(); dialog.remove(); }
  };
}

/** The caller owns its rows and selection model, including virtualized matches. */
export function createSelectionReviewDialog(name: string, icon: typeof X, cancel: () => void) {
  const modal = createReviewDialog(name, icon, '', '', cancel);
  modal.dialog.classList.add('meo-selection-review');
  const note = document.createElement('p');
  modal.body.append(note);
  const allLabel = document.createElement('label');
  allLabel.className = 'meo-review-all';
  const all = document.createElement('input');
  all.type = 'checkbox';
  all.autofocus = true;
  const label = document.createTextNode('');
  allLabel.append(all, label);
  const status = document.createElement('small');
  status.setAttribute('role', 'status');
  const back = reviewButton('');
  back.addEventListener('click', cancel);
  const confirm = reviewButton('');
  confirm.dataset.emphasis = 'primary';
  modal.footer.append(allLabel, status, back, confirm);
  return {
    ...modal, all, confirm,
    setLabels(labels: { title: string; note: string; selectAll: string; cancel: string; confirm: string; close?: string }) {
      modal.heading.textContent = labels.title;
      modal.close.setAttribute('aria-label', labels.close ?? labels.cancel);
      note.textContent = labels.note;
      note.hidden = !labels.note;
      label.data = labels.selectAll;
      back.textContent = labels.cancel;
      confirm.textContent = labels.confirm;
    },
    updateSelection(selected: number, total: number, text: string) {
      all.checked = selected > 0 && selected === total;
      all.indeterminate = selected > 0 && selected < total;
      status.textContent = text;
      confirm.disabled = selected === 0;
    }
  };
}
