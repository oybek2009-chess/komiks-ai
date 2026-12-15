export function toast(message, kind = 'info') {
  let box = document.getElementById('toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.textContent = message;
  box.appendChild(el);
  setTimeout(() => el.remove(), kind === 'error' ? 6000 : 3500);
}

export function confirmDialog(title, message, okLabel = 'OK', { danger = true } = {}) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    const box = document.createElement('div');
    box.className = 'dialog';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    const h = document.createElement('h2');
    h.textContent = title;
    h.id = `dlg-${Date.now().toString(36)}`;
    box.setAttribute('aria-labelledby', h.id);
    const p = document.createElement('p');
    p.textContent = message;
    const row = document.createElement('div');
    row.className = 'actions';
    const cancel = document.createElement('button');
    cancel.textContent = 'Bekor qilish';
    const ok = document.createElement('button');
    ok.className = 'primary';
    ok.textContent = okLabel;
    row.append(cancel, ok);
    box.append(h, p, row);
    overlay.appendChild(box);
    const done = (v) => { document.removeEventListener('keydown', onKey); overlay.remove(); resolve(v); };
    const onKey = (e) => {
      if (e.key === 'Escape') done(false);
      else if (e.key === 'Tab') { // keep focus inside the dialog
        e.preventDefault();
        (document.activeElement === ok ? cancel : ok).focus();
      }
    };
    cancel.onclick = () => done(false);
    ok.onclick = () => done(true);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) done(false); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
    (danger ? cancel : ok).focus();
  });
}

// A dialog with a <select>: resolves with the chosen value, or null when cancelled.
// options: [[value, label]].
export function chooseDialog(title, message, options, okLabel = 'OK') {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    const box = document.createElement('div');
    box.className = 'dialog';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    const h = document.createElement('h2');
    h.textContent = title;
    h.id = `dlg-${Date.now().toString(36)}`;
    box.setAttribute('aria-labelledby', h.id);
    const label = document.createElement('label');
    label.className = 'field';
    const span = document.createElement('span');
    span.textContent = message;
    const select = document.createElement('select');
    for (const [v, t] of options) {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = t;
      select.append(o);
    }
    label.append(span, select);
    const row = document.createElement('div');
    row.className = 'actions';
    const cancel = document.createElement('button');
    cancel.textContent = 'Bekor qilish';
    const ok = document.createElement('button');
    ok.className = 'primary';
    ok.textContent = okLabel;
    row.append(cancel, ok);
    box.append(h, label, row);
    overlay.appendChild(box);
    const done = (v) => { document.removeEventListener('keydown', onKey); overlay.remove(); resolve(v); };
    const onKey = (e) => {
      if (e.key === 'Escape') done(null);
      else if (e.key === 'Tab') { // keep focus inside the dialog
        const list = [select, cancel, ok];
        const i = list.indexOf(document.activeElement);
        e.preventDefault();
        list[(i + (e.shiftKey ? list.length - 1 : 1)) % list.length].focus();
      }
    };
    cancel.onclick = () => done(null);
    ok.onclick = () => done(select.value);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) done(null); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
    select.focus();
  });
}
