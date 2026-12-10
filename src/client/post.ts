function initMobileSidenotes(): void {
  const sidenotes = document.querySelectorAll<HTMLElement>('.post .sidenote');
  sidenotes.forEach((sn, idx) => {
    if (sn.dataset.sidenoteBound || sn.querySelector('img')) {return;}
    sn.dataset.sidenoteBound = '1';

    const numEl = sn.querySelector('.sidenote-number');
    const num = numEl ? numEl.textContent?.trim() || '' : '';
    const noteId = sn.id || `sidenote-${idx}`;
    sn.id = noteId;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sidenote-toggle';
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', noteId);
    btn.setAttribute('aria-label', num ? `Toggle sidenote ${num}` : 'Toggle sidenote');
    btn.dataset.sidenoteNum = num;
    btn.textContent = num || 'Note +';
    btn.addEventListener('click', () => {
      const open = sn.classList.toggle('is-open');
      btn.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (!btn.dataset.sidenoteNum) {
        btn.textContent = open ? 'Note −' : 'Note +';
      }
    });

    sn.insertAdjacentElement('beforebegin', btn);
  });
}

function initSignupPopup(): void {
  const popup = document.getElementById('innocuous');
  if (!popup) {return;}

  const closeBtn = document.getElementById('innocuous-close');
  closeBtn?.addEventListener('click', () => {
    popup.style.display = 'none';
    document.cookie =
      'nateberkopecShowSignup=true; expires=Fri, 31 Dec 9999 23:59:59 GMT;SameSite=Strict';
  });

  const cookieRegex = /(?:(?:^|.*;\s*)nateberkopecShowSignup\s*=\s*([^;]*).*$)|^.*$/;
  window.setTimeout(() => {
    const match = document.cookie.match(cookieRegex);
    if (!match || match[1] !== 'true') {
      popup.style.display = 'block';
    }
  }, 60_000);
}

initMobileSidenotes();
initSignupPopup();
