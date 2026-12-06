/**
 * TIMIX ENERGY landing interactions
 * - Header scroll state
 * - Mobile navigation
 * - Gallery switcher
 * - Scroll reveal animations
 * - Order form validation + submit feedback
 */
(() => {
  const header = document.getElementById('header');
  const navToggle = document.getElementById('navToggle');
  const navMenu = document.getElementById('navMenu');

  // ---------- Header scroll ----------
  const onScroll = () => {
    if (!header) return;
    header.classList.toggle('scrolled', window.scrollY > 20);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // ---------- Mobile nav ----------
  const closeNav = () => {
    if (!navMenu || !navToggle) return;
    navMenu.classList.remove('open');
    navToggle.classList.remove('active');
    navToggle.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('nav-open');
  };

  const openNav = () => {
    if (!navMenu || !navToggle) return;
    navMenu.classList.add('open');
    navToggle.classList.add('active');
    navToggle.setAttribute('aria-expanded', 'true');
    document.body.classList.add('nav-open');
  };

  if (navToggle && navMenu) {
    navToggle.addEventListener('click', () => {
      const isOpen = navMenu.classList.contains('open');
      if (isOpen) closeNav();
      else openNav();
    });

    navMenu.querySelectorAll('a[href^="#"]').forEach((link) => {
      link.addEventListener('click', () => closeNav());
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 760) closeNav();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeNav();
    });
  }

  // ---------- Smooth anchor fallback offset for fixed header ----------
  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const id = anchor.getAttribute('href');
      if (!id || id === '#') return;
      const target = document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      const headerH = header ? header.offsetHeight : 0;
      const top = target.getBoundingClientRect().top + window.scrollY - headerH - 16;
      window.scrollTo({ top: Math.max(top, 0), behavior: 'smooth' });
      history.pushState(null, '', id);
    });
  });

  // ---------- Gallery ----------
  const showcaseImage = document.getElementById('showcaseImage');
  const showcaseCaption = document.getElementById('showcaseCaption');
  const thumbs = Array.from(document.querySelectorAll('.showcase-thumb'));

  const setActiveThumb = (btn) => {
    if (!btn || !showcaseImage) return;
    const src = btn.getAttribute('data-src');
    const caption = btn.getAttribute('data-caption') || '';
    if (!src) return;

    thumbs.forEach((t) => t.classList.toggle('is-active', t === btn));

    // Smooth swap
    showcaseImage.classList.add('swap');
    const next = new Image();
    next.onload = () => {
      showcaseImage.src = src;
      showcaseImage.alt = 'TIMIX ENERGY — ' + caption.toLowerCase();
      if (showcaseCaption) showcaseCaption.textContent = caption;
      // allow paint then fade in
      requestAnimationFrame(() => {
        showcaseImage.classList.remove('swap');
      });
    };
    next.src = src;
  };

  thumbs.forEach((btn) => {
    btn.addEventListener('click', () => setActiveThumb(btn));
  });

  // ---------- Reveal on scroll ----------
  const revealItems = Array.from(document.querySelectorAll('.reveal'));
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const showAll = () => {
    revealItems.forEach((el) => el.classList.add('visible'));
  };

  if (prefersReduced || !('IntersectionObserver' in window)) {
    showAll();
  } else {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

    revealItems.forEach((el) => observer.observe(el));
  }

  // ---------- Order form ----------
  const form = document.getElementById('orderForm');
  const formError = document.getElementById('formError');
  const formSuccess = document.getElementById('formSuccess');
  const successText = document.getElementById('successText');
  const newOrderBtn = document.getElementById('newOrderBtn');

  const showError = (msg) => {
    if (!formError) return;
    formError.textContent = msg;
    formError.classList.toggle('show', Boolean(msg));
  };

  const clearErrors = () => {
    showError('');
    if (!form) return;
    form.querySelectorAll('.input.error').forEach((el) => el.classList.remove('error'));
  };

  const normalizePhone = (value) => value.replace(/[^\d+]/g, '');

  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      clearErrors();

      const nameInput = form.elements.namedItem('name');
      const phoneInput = form.elements.namedItem('phone');
      const qtyInput = form.elements.namedItem('qty');
      const commentInput = form.elements.namedItem('comment');

      const name = String(nameInput && nameInput.value || '').trim();
      const phoneRaw = String(phoneInput && phoneInput.value || '').trim();
      const phone = normalizePhone(phoneRaw);
      const qty = String(qtyInput && qtyInput.value || '1');
      const comment = String(commentInput && commentInput.value || '').trim();

      let firstInvalid = null;

      if (name.length < 2) {
        if (nameInput) { nameInput.classList.add('error'); firstInvalid = firstInvalid || nameInput; }
      }
      const digits = phone.replace(/\D/g, '');
      if (digits.length < 10) {
        if (phoneInput) { phoneInput.classList.add('error'); firstInvalid = firstInvalid || phoneInput; }
      }

      if (firstInvalid) {
        showError('Пожалуйста, укажите имя и корректный номер телефона.');
        firstInvalid.focus();
        return;
      }

      // Build order summary (shown to user) and a mailto fallback link.
      const summary = `Имя: ${name}\nТелефон: ${phoneRaw}\nКоличество: ${qty} шоу-бокс(ов)\nКомментарий: ${comment || '-'}`;
      const subject = encodeURIComponent('Заявка на TIMIX ENERGY');
      const body = encodeURIComponent(summary + '\n\n(Заявка отправлена с промо-лендинга TIMIX ENERGY)');
      const mailto = `mailto:order@timix-energy.example?subject=${subject}&body=${body}`;

      // Save locally as a lightweight "working" form action for demo.
      try {
        const orders = JSON.parse(localStorage.getItem('timix_orders') || '[]');
        orders.push({ name, phone: phoneRaw, qty, comment, createdAt: new Date().toISOString() });
        localStorage.setItem('timix_orders', JSON.stringify(orders.slice(-20)));
      } catch (_) {
        // ignore storage errors
      }

      if (successText) {
        successText.innerHTML = 'Спасибо, <strong>' + escapeHtml(name) + '</strong>! Мы приняли заявку на ' +
          escapeHtml(qty) + ' шоу-бокс(ов). Свяжемся с вами по номеру ' + escapeHtml(phoneRaw) + '.' +
          '<br><br><a class="link-mail" href="' + mailto + '" style="color:#7af2e8;text-decoration:underline;">Дублировать заявку на почту</a>';
      }

      form.style.display = 'none';
      if (formSuccess) formSuccess.classList.add('show');
    });
  }

  if (newOrderBtn && form) {
    newOrderBtn.addEventListener('click', () => {
      form.reset();
      clearErrors();
      form.style.display = '';
      if (formSuccess) formSuccess.classList.remove('show');
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
})();
