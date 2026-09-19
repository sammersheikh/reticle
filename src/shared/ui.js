/* Shared UI helpers: motion orchestration for the recipes in theme.css.
   Every helper is no-op safe and respects prefers-reduced-motion (the CSS
   guards handle that; JS only toggles classes/attributes). */
(function () {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function dur(token, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(token);
    return parseFloat(v) || fallback;
  }

  /* ── Switch ─────────────────────────────────────────────── */

  function initSwitch(el, onChange) {
    const on = el.getAttribute('data-on') === 'true';
    el.setAttribute('role', 'switch');
    el.setAttribute('aria-checked', String(on));
    el.addEventListener('click', () => {
      el.classList.add('is-init');
      const next = el.getAttribute('data-on') !== 'true';
      el.setAttribute('data-on', String(next));
      el.setAttribute('aria-checked', String(next));
      if (onChange) onChange(next);
    });
    return {
      set(value) {
        el.setAttribute('data-on', String(value));
        el.setAttribute('aria-checked', String(value));
      },
      get() {
        return el.getAttribute('data-on') === 'true';
      },
    };
  }

  /* ── Segmented control with sliding pill ────────────────── */

  function initSegmented(el, onChange) {
    const pill = el.querySelector('.segmented__pill');
    const items = Array.from(el.querySelectorAll('.segmented__item'));

    function place(target, animate) {
      if (!pill || !target) return;
      const bar = el.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      if (animate === false) pill.style.transition = 'none';
      pill.style.width = rect.width + 'px';
      pill.style.transform = 'translateX(' + (rect.left - bar.left - 3) + 'px)';
      if (animate === false) {
        void pill.offsetWidth;
        pill.style.transition = '';
      }
    }

    function select(target) {
      items.forEach((item) => item.setAttribute('aria-selected', String(item === target)));
      place(target, true);
      if (onChange) onChange(target.dataset.value, target);
    }

    items.forEach((item) => {
      item.addEventListener('click', () => select(item));
    });
    requestAnimationFrame(() => {
      const active = items.find((i) => i.getAttribute('aria-selected') === 'true') || items[0];
      place(active, false);
    });
    window.addEventListener('resize', () => {
      const active = items.find((i) => i.getAttribute('aria-selected') === 'true');
      place(active, false);
    });
    return { select: (value) => { const t = items.find((i) => i.dataset.value === value); if (t) select(t); } };
  }

  /* ── Text states swap ───────────────────────────────────── */

  function swapText(el, text) {
    if (!el) return;
    if (reduceMotion.matches) {
      el.textContent = text;
      return;
    }
    el.classList.add('t-text-swap', 'is-out');
    setTimeout(() => {
      el.textContent = text;
      el.classList.remove('is-out');
      el.classList.add('is-in');
      requestAnimationFrame(() => {
        requestAnimationFrame(() => el.classList.remove('is-in'));
      });
    }, dur('--text-swap-dur', 150));
  }

  /* ── Icon swap ──────────────────────────────────────────── */

  function iconSwap(el, svg) {
    if (!el) return;
    const current = el.querySelector('svg');
    if (!current) {
      el.innerHTML = svg;
      return;
    }
    if (reduceMotion.matches) {
      el.innerHTML = svg;
      return;
    }
    el.classList.add('t-icon-swap');
    current.classList.add('is-out');
    const next = document.createElement('span');
    next.innerHTML = svg;
    const nextSvg = next.firstElementChild;
    nextSvg.classList.add('is-in');
    el.appendChild(nextSvg);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => nextSvg.classList.remove('is-in'));
    });
    setTimeout(() => current.remove(), dur('--icon-swap-dur', 250) + 60);
  }

  /* ── Shake ──────────────────────────────────────────────── */

  function shake(el) {
    if (!el) return;
    el.classList.remove('t-shake');
    void el.offsetWidth;
    el.classList.add('t-shake');
    setTimeout(() => el.classList.remove('t-shake'), 300);
  }

  /* ── Toast ──────────────────────────────────────────────── */

  function showToast(el) {
    if (!el) return;
    el.classList.add('is-open');
  }
  function hideToast(el) {
    if (!el) return;
    el.classList.remove('is-open');
  }

  /* ── Layer open/close (dropdown + modal recipes) ────────── */

  function openLayer(el) {
    if (!el) return;
    el.classList.remove('is-closing');
    el.classList.add('is-open');
  }
  function closeLayer(el, done) {
    if (!el) return;
    el.classList.remove('is-open');
    el.classList.add('is-closing');
    setTimeout(() => {
      el.classList.remove('is-closing');
      if (done) done();
    }, dur('--dropdown-close-dur', 150));
  }

  /* ── Staggered text reveal ──────────────────────────────── */

  function stagger(el) {
    if (!el) return;
    Array.from(el.children).forEach((child, i) => {
      child.style.setProperty('--stagger-i', String(i));
    });
    requestAnimationFrame(() => el.classList.add('is-shown'));
  }

  function resetStagger(el) {
    if (!el) return;
    el.classList.remove('is-shown');
  }

  /* ── Accelerator formatting ─────────────────────────────── */

  const MAC_SYMBOLS = { CommandOrControl: '\u2318', Command: '\u2318', Control: '\u2303', Alt: '\u2325', Option: '\u2325', Shift: '\u21e7', Cmd: '\u2318' };

  function formatAccelerator(accel) {
    if (!accel) return [];
    return String(accel).split('+').map((part) => MAC_SYMBOLS[part] || part.toUpperCase());
  }

  function kbd(accel) {
    const keys = formatAccelerator(accel);
    if (!keys.length) return '';
    return '<span class="kbd-group">' + keys.map((k) => '<span class="kbd">' + k + '</span>').join('') + '</span>';
  }

  window.ReticleUI = {
    initSwitch,
    initSegmented,
    swapText,
    iconSwap,
    shake,
    showToast,
    hideToast,
    openLayer,
    closeLayer,
    stagger,
    resetStagger,
    formatAccelerator,
    kbd,
    reduceMotion,
  };
})();
