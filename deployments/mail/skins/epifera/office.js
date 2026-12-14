// An optional landing screen. Keep authentication, folder actions and messages in Roundcube.
(() => {
  'use strict';
  if (window.top !== window || !window.HTMLDialogElement?.prototype.showModal) return;

  const $ = selector => document.querySelector(selector);
  const desktop = matchMedia('(min-width: 1025px) and (hover: hover) and (pointer: fine)');
  if (!desktop.matches) return;
  const base = document.currentScript.src;
  const asset = name => new URL('images/' + name + '?v=__EPIFERA_UI_REVISION__', base).href;
  const preference = 'epifera.office';
  const seen = 'epifera.office.visited';
  const dark = () => document.documentElement.classList.contains('dark-mode');
  let enabled = false;
  try { enabled = localStorage.getItem(preference) === 'on'; } catch { /* private browsing */ }

  function remember(value) {
    enabled = value;
    try {
      if (value) localStorage.setItem(preference, 'on');
      else localStorage.removeItem(preference);
    } catch { /* Opening the room still works without persistent storage. */ }
  }

  const paths = {
    check: 'M5 12l4 4L19 6',
    office: 'M3 21h18M5 21V5l10-3v19M15 9h4v12M9 8h2M9 12h2M9 16h2',
    light: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
    dark: 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z',
    inbox: 'M3 6q0-2 2-2h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2ZM3 6l9 7 9-7',
    compose: 'M11 5H5q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-6M17 3q2-2 4 0t0 4L11 17l-5 1 1-5ZM15 5l4 4',
    contacts: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21q0-6 8-6t8 6',
    trash: 'M3 6h18M9 6V3h6v3m-10 0 1 14q0 1 2 1h8q2 0 2-1l1-14M10 10v7m4-7v7',
    junk: 'M8 2h8l6 6v8l-6 6H8l-6-6V8ZM12 7v6m0 4v.1',
    folders: 'M3 7q0-2 2-2h5l2 3h7q2 0 2 2v8q0 2-2 2H5q-2 0-2-2ZM3 11h18',
    sent: 'M2 11 22 2l-8 20-3-8Zm9 3L22 2',
    drafts: 'M5 3h10l4 4v14H5ZM14 3v5h5m-10 4h6m-6 4h4',
    view: 'M2 12q10-15 20 0-10 15-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    hints: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3l-1 1v1m0 3v.1',
    back: 'M20 12H4m7-7-7 7 7 7',
    arrow: 'M4 12h16m-7-7 7 7-7 7',
    close: 'M6 6l12 12m0-12L6 18',
    lamp: 'M5 12a7 7 0 1 1 14 0ZM12 12v8m-4 0h8M3 15v2'
  };

  function element(tag, cls, label) {
    const node = document.createElement(tag);
    node.className = cls;
    if (label) node.textContent = label;
    return node;
  }

  function icon(key) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'ep-symbol');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', paths[key]);
    svg.append(path);
    return svg;
  }

  function button(key, label, action, cls = '') {
    const control = element('button', cls);
    control.type = 'button';
    control.setAttribute('aria-label', label);
    control.append(icon(key), element('span', 'ep-label', label));
    control.addEventListener('click', action);
    return control;
  }

  const theme = $('#taskmenu a.theme');
  function modes(select) {
    const bar = element('div', 'ep-modes');
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Оформление почты');
    const current = enabled ? 'office' : dark() ? 'dark' : 'light';
    for (const [key, name] of [['light', 'Светлая'], ['dark', 'Тёмная'], ['office', 'Офис']]) {
      const item = button(key, name, () => {
        remember(key === 'office');
        for (const option of bar.children) option.setAttribute('aria-pressed', String(option === item));
        select(key);
      });
      item.setAttribute('aria-pressed', String(key === current));
      bar.append(item);
    }
    return bar;
  }

  const login = $('#login-form');
  if (login) {
    try { sessionStorage.removeItem(seen); } catch { /* storage disabled */ }
    const display = key => { login.parentElement.dataset.appearance = key; };
    display(enabled ? 'office' : dark() ? 'dark' : 'light');
    const picker = modes(key => {
      display(key);
      if (key !== 'office') {
        document.documentElement.classList.toggle('dark-mode', key === 'dark');
        window.rcmail?.set_cookie('colorMode', key, false);
      }
    });
    login.prepend(picker);
    desktop.addEventListener('change', () => { picker.hidden = !desktop.matches; });
    return;
  }

  const mail = $('#taskmenu a.mail');
  const list = $('#mailboxlist');
  const layout = $('#layout');
  if (!layout || !mail) return;
  const canOpen = list && $('#messagelist') && document.body.classList.contains('action-none');
  const motion = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frame = element('div', 'ep-frame');
  const desk = button('office', 'К столу', () => {
    if (canOpen) openOffice(true);
    else {
      // Roundcube owns draft protection and any unsaved-change prompt.
      try { sessionStorage.setItem(seen, 'return'); } catch { /* optional */ }
      mail.click();
    }
  });
  frame.append(desk);
  layout.before(frame);
  const work = () => {
    frame.hidden = !enabled || !desktop.matches;
    document.body.classList.toggle('ep-work', !frame.hidden);
    window.dispatchEvent(new Event('resize'));
  };
  // Elastic applies the colour to the editor and reading frames as well as the page.
  let switching = false;
  function applyMode(key) {
    if (key !== 'office' && dark() !== (key === 'dark')) {
      switching = true;
      try { theme?.click(); } finally { switching = false; }
    }
    work();
    // Keep an open draft or settings page in place. The frame offers “К столу”.
    if (key === 'office' && canOpen) openOffice(true);
  }

  if (theme) {
    const title = 'Оформление';
    const togglePicker = () => {
      theme.title = desktop.matches ? title : theme.textContent.trim();
      if (desktop.matches) {
        theme.setAttribute('aria-label', title);
        theme.setAttribute('aria-haspopup', 'dialog');
        theme.setAttribute('aria-expanded', 'false');
      } else {
        for (const attr of ['aria-label', 'aria-haspopup', 'aria-expanded']) theme.removeAttribute(attr);
      }
    };
    togglePicker();
    desktop.addEventListener('change', togglePicker);
    // Keep Roundcube's message-list shortcuts from taking focus on Enter or Space.
    theme.addEventListener('keydown', event => {
      if (!desktop.matches || !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) theme.click();
    }, true);
    theme.addEventListener('click', event => {
      if (!desktop.matches || switching) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const popup = element('dialog', 'ep-picker');
      popup.setAttribute('aria-label', title);
      const bar = modes(key => {
        popup.close();
        applyMode(key);
      });
      const options = Array.from(bar.children);
      for (const option of options) option.append(icon('check'));
      popup.append(bar);
      popup.addEventListener('keydown', e => {
        e.stopPropagation();
        const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const index = options.indexOf(document.activeElement);
        options[(index + step + options.length) % options.length].focus();
      });
      popup.addEventListener('click', e => { if (e.target === popup) popup.close(); });
      const dismiss = () => popup.close();
      popup.addEventListener('close', () => {
        window.removeEventListener('resize', dismiss);
        if (desktop.matches) theme.setAttribute('aria-expanded', 'false');
        popup.remove();
      }, { once: true });
      document.body.append(popup);
      theme.setAttribute('aria-expanded', 'true');
      popup.showModal();
      const anchor = theme.getBoundingClientRect();
      popup.style.left = Math.min(anchor.right + 12, innerWidth - popup.offsetWidth - 10) + 'px';
      popup.style.top = Math.max(10, Math.min(anchor.top + (anchor.height - popup.offsetHeight) / 2,
        innerHeight - popup.offsetHeight - 10)) + 'px';
      bar.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
      window.addEventListener('resize', dismiss);
    }, true);
  }
  desktop.addEventListener('change', () => {
    if (!desktop.matches) {
      document.querySelectorAll('#ep-office dialog[open]').forEach(node => node.close());
      $('#ep-office')?.close();
    }
    const link = $('.ep-office-link');
    if (link) link.hidden = !desktop.matches;
    work();
  });
  frame.hidden = true;
  if (enabled) work();
  if (!canOpen) return;

  const entry = element('a', 'ep-office-link');
  entry.href = '#office';
  entry.title = 'Офис';
  entry.setAttribute('aria-haspopup', 'dialog');
  entry.append(icon('office'), element('span', 'inner', 'Офис'));
  mail.after(entry);
  entry.addEventListener('click', event => {
    event.preventDefault();
    const returning = enabled;
    remember(true);
    work();
    openOffice(returning);
  });

  function openOffice(returning = false) {
    if (!desktop.matches || $('#ep-office')) return;
    const dialog = element('dialog', 'ep-room');
    dialog.id = 'ep-office';
    dialog.setAttribute('aria-label', 'Офис Эпиферы');
    const scroller = element('div', 'ep-scroll');
    const scene = element('div', 'ep-scene');
    const photo = element('img', 'ep-photo');
    photo.alt = 'Кабинет с видом на город и реку в сумерках';
    photo.draggable = false;
    photo.src = asset('office.webp');
    scene.append(photo);
    scroller.append(scene);

    const toolbar = element('div', 'ep-room-bar');
    const hints = button('hints', 'Подсказки', () => {
      hints.setAttribute('aria-pressed', String(dialog.classList.toggle('ep-hints')));
    }, 'ep-glass');
    hints.setAttribute('aria-pressed', 'false');
    hints.title = 'Показать или скрыть подписи';
    toolbar.append(hints, button('office', 'Оформление', appearance, 'ep-glass ep-style'));
    dialog.append(scroller, toolbar);
    const targets = {
      inbox: '#mailboxlist .mailbox.inbox > a',
      sent: '#mailboxlist .mailbox.sent > a',
      drafts: '#mailboxlist .mailbox.drafts > a',
      trash: '#mailboxlist .mailbox.trash > a',
      junk: '#mailboxlist .mailbox.junk > a',
      compose: '#taskmenu a.compose',
      contacts: '#taskmenu a.contacts'
    };
    const labels = {
      inbox: 'Входящие', compose: 'Написать', view: 'Вид из окна', contacts: 'Контакты',
      folders: 'Папки', trash: 'Корзина', junk: 'Спам', drafts: 'Черновики', sent: 'Отправленные'
    };

    // Animate the actual, still-mounted mail layout from the monitor on the desk.
    // Keeping it in place preserves the reading iframe, focus and native menus.
    function enterMonitor() {
      const screen = monitor.getBoundingClientRect();
      const room = scene.getBoundingClientRect();
      resetScreen();
      dialog.close();
      if (!motion() || !layout.animate || !photo.naturalWidth) return;
      const end = layout.getBoundingClientRect();
      const dx = screen.left - end.left;
      const dy = screen.top - end.top;
      const sx = screen.width / end.width;
      const sy = screen.height / end.height;
      const timing = { duration: 470, easing: 'cubic-bezier(.36,.03,.13,1)' };
      // Match the source perspective, then level out as the viewer sits down.
      photo.className = 'ep-fly';
      Object.assign(photo.style, {
        left: room.left + 'px', top: room.top + 'px', width: room.width + 'px', height: room.height + 'px',
        transformOrigin: (screen.left - room.left) + 'px ' + (screen.top - room.top) + 'px'
      });
      layout.before(photo);
      const fly = photo.animate([
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: 'translate(' + -dx + 'px,' + -dy + 'px) scale(' + 1 / sx + ',' + 1 / sy + ')' }
      ], timing);
      fly.onfinish = fly.oncancel = () => photo.remove();
      layout.animate([
        { transformOrigin: '0 0', transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + sx + ',' + sy + ')', opacity: .72 },
        { transformOrigin: '0 0', transform: 'none', opacity: 1 }
      ], timing);
    }

    // Dispatch to the original controls, including localized/custom IMAP folder names.
    function navigate(key) {
      const target = $(targets[key]);
      if (!target) return;
      enterMonitor();
      if (key !== 'inbox' || !list.querySelector('.inbox.selected') || $('#mailsearchform')?.value) target.click();
    }

    function panel(title, cls = '') {
      const sheet = element('dialog', 'ep-room ep-sheet ' + cls);
      sheet.setAttribute('aria-label', title);
      const close = button('close', 'Закрыть', () => sheet.close(), 'ep-dismiss');
      sheet.append(close, element('h2', '', title));
      sheet.addEventListener('close', () => sheet.remove(), { once: true });
      sheet.addEventListener('click', e => {
        if (e.target !== sheet) return;
        const box = sheet.getBoundingClientRect();
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) sheet.close();
      });
      dialog.append(sheet);
      return sheet;
    }

    function folders(bin) {
      const sheet = panel(bin ? 'Корзина и спам' : 'Папки');
      for (const key of bin ? ['trash', 'junk'] : ['inbox', 'sent', 'drafts', 'contacts']) {
        const option = button(key, labels[key], () => { sheet.close(); navigate(key); }, 'ep-option');
        const target = $(targets[key]);
        option.disabled = !target;
        const count = target?.querySelector('.unreadcount')?.textContent.trim();
        if (count) option.append(element('span', 'ep-count', count));
        option.append(icon('arrow'));
        sheet.append(option);
      }
      sheet.showModal();
      const anchor = scene.querySelector(bin ? '.ep-trash' : '.ep-folders').getBoundingClientRect();
      if (anchor.left > 0 && anchor.right < innerWidth && anchor.top > sheet.offsetHeight + 20) {
        const x = Math.max(12, Math.min(innerWidth - sheet.offsetWidth - 12, anchor.left + (anchor.width - sheet.offsetWidth) / 2));
        Object.assign(sheet.style, { margin: '0', left: x + 'px', top: (anchor.top - sheet.offsetHeight - 10) + 'px' });
      }
    }

    function appearance() {
      const sheet = panel('Оформление');
      sheet.append(modes(key => {
        sheet.close();
        if (key !== 'office') {
          dialog.close();
          applyMode(key);
        }
      }));
      sheet.showModal();
    }

    function skyline() {
      const view = element('dialog', 'ep-room ep-sky');
      view.setAttribute('aria-label', labels.view);
      const image = element('img', 'ep-photo');
      image.draggable = false;
      image.alt = 'Городские огни и мост над рекой под розовым небом';
      const back = button('back', 'В офис', () => view.close(), 'ep-glass');
      const status = element('span', 'ep-loading', 'Открываем панораму…');
      status.setAttribute('role', 'status');
      image.onload = () => {
        view.scrollLeft = (view.scrollWidth - view.clientWidth) * .64;
        view.classList.add('ep-ready');
        status.remove();
      };
      image.onerror = () => { status.textContent = 'Не удалось загрузить панораму'; };
      view.append(image, status, back);
      dialog.append(view);
      view.showModal();
      view.addEventListener('close', () => view.remove(), { once: true });
      image.src = asset('skyline.webp');
    }

    const lamp = () => {
      const dim = dialog.classList.toggle('ep-dim');
      const text = dim ? 'Включить свет' : 'Приглушить свет';
      light.setAttribute('aria-label', text);
      light.querySelector('.ep-label').textContent = text;
    };
    const actions = {
      inbox: returning ? enterMonitor : () => navigate('inbox'), compose: () => navigate('compose'),
      contacts: () => navigate('contacts'), lamp, view: skyline,
      folders: () => folders(false), trash: () => folders(true)
    };

    function spot(key, label = labels[key]) {
      const point = button(key, label, actions[key], 'ep-hot ep-' + key);
      scene.append(point);
      return point;
    }
    const monitor = spot('inbox');
    const logo = element('img', 'ep-screen-brand');
    logo.alt = 'Epifera';
    logo.src = asset('epifera.svg');
    monitor.prepend(logo);
    const counter = element('span', 'ep-count');
    monitor.append(counter);
    const update = () => {
      const count = list.querySelector('.inbox .unreadcount')?.textContent.trim();
      counter.textContent = count || '';
      monitor.setAttribute('aria-label', returning ? 'К почте' : count ? 'Входящие, непрочитанных ' + count : 'Входящие');
    };
    const observer = new MutationObserver(update);
    observer.observe(list, { childList: true, subtree: true, characterData: true });
    update();
    spot('compose');
    spot('view');
    spot('folders');
    spot('trash', 'Корзина и спам');
    spot('contacts');
    const light = spot('lamp', 'Приглушить свет');

    // On the way back leave the same live layout behind a cut-out in the
    // picture. The modal makes it inert. No second client, mail copy or polling.
    function resetScreen() {
      layout.style.removeProperty('--ep-screen');
      layout.classList.remove('ep-mini');
    }
    function fitScreen() {
      if (!dialog.open || !desktop.matches) return;
      const x = scene.offsetLeft + monitor.offsetLeft - layout.offsetLeft;
      const y = scene.offsetTop + monitor.offsetTop - layout.offsetTop
        + (monitor.offsetHeight - layout.offsetHeight) / 2;
      // The right edge of the photographed screen is 5/6 as high as its left.
      // Apply that perspective to the live page so the whole toolbar fits.
      const sx = 1.2 * monitor.offsetWidth / layout.offsetWidth;
      const sy = monitor.offsetHeight / layout.offsetHeight;
      const projection = [sx, 0, 0, .2 / layout.offsetWidth, 0, sy, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      layout.style.setProperty('--ep-screen', `translate(${x}px, ${y}px) matrix3d(${projection})`);
      layout.classList.add('ep-mini');
    }
    dialog.addEventListener('close', () => {
      observer.disconnect();
      window.removeEventListener('resize', fitScreen);
      resetScreen();
      dialog.remove();
    }, { once: true });
    dialog.addEventListener('keydown', e => e.stopPropagation());
    dialog.addEventListener('cancel', event => { event.preventDefault(); enterMonitor(); });
    document.body.append(dialog);
    dialog.showModal();
    dialog.focus({ preventScroll: true });
    if (returning) {
      monitor.querySelector('.ep-label').textContent = 'К почте';
      dialog.classList.add('ep-live');
      fitScreen();
      window.addEventListener('resize', fitScreen);
    }
  }

  // Open once per login or new tab, never over a compose window, link to a message or other folder.
  const params = new URLSearchParams(location.search);
  const landing = !params.has('_uid') && !params.has('_search') &&
    (!params.has('_mbox') || params.get('_mbox') === 'INBOX');
  try {
    const visit = sessionStorage.getItem(seen);
    sessionStorage.setItem(seen, '1');
    if (enabled && (visit === 'return' || ((!visit || !location.search) && landing))) openOffice(visit === 'return');
  } catch { /* Storage is optional; the menu always remains usable. */ }
})();
