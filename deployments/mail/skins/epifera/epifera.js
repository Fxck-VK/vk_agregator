// Progressive enhancements for Elastic. Only use text already rendered in the
// envelope, never fetch a photo, parse the message body or cache addresses.
(() => {
  'use strict';

  // Keep the entire optional office (including styles) off phones and message frames.
  if (window.top === window && document.querySelector('#login-form, #taskmenu a.mail')) {
    const desktop = matchMedia('(min-width: 1025px) and (hover: hover) and (pointer: fine)');
    const skin = document.currentScript.src;
    function loadOffice() {
      if (!desktop.matches) return;
      desktop.removeEventListener('change', loadOffice);
      const style = document.createElement('link');
      style.rel = 'stylesheet';
      style.media = desktop.media;
      style.href = new URL('styles/office.css?v=__EPIFERA_UI_REVISION__', skin).href;
      const script = document.createElement('script');
      script.src = new URL('office.js?v=__EPIFERA_UI_REVISION__', skin).href;
      style.onload = () => document.head.append(script);
      document.head.append(style);
    }
    if (desktop.matches) loadOffice();
    else desktop.addEventListener('change', loadOffice);
  }

  function monogram(target, sender) {
    if (!sender || !target) return;
    const name = sender.textContent.trim().split('@')[0];
    const parts = name.match(/[\p{L}\p{N}]+/gu);
    if (!parts) return;
    const initials = parts.slice(0, 2).map(word => Array.from(word)[0]).join('');
    target.dataset.initials = initials.toLocaleUpperCase();
    target.dataset.tone = String(Array.from(name).reduce((n, ch) => n + ch.codePointAt(0), 0) % 6);
  }

  const list = document.querySelector('#messagelist');
  if (list) {
    const decorate = row => {
      const cell = row.querySelector('td.subject');
      if (cell) monogram(cell, cell.querySelector('.fromto .rcmContactAddress, .fromto .adr'));
    };
    list.querySelectorAll('tr.message').forEach(decorate);
    // Roundcube replaces rows on navigation, search and background refresh.
    new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          if (node.matches('tr.message')) decorate(node);
          else node.querySelectorAll('tr.message').forEach(decorate);
        }
      }
    }).observe(list, { childList: true, subtree: true });
  }

  const header = document.querySelector('#message-header > .header');
  const photo = header?.querySelector('img.contactphoto');
  if (photo) {
    const fallback = () => {
      if (photo.src.split('?')[0].endsWith('/contactpic.svg')) {
        monogram(header, header.querySelector('.header-summary .rcmContactAddress'));
      }
    };
    fallback();
    photo.addEventListener('load', fallback);
  }

  const compose = document.querySelector('#taskmenu a.compose .inner');
  if (compose?.textContent.trim().startsWith('Написать ')) compose.textContent = 'Написать';
  const account = document.querySelector('#layout-sidebar .username');
  const mail = document.querySelector('#taskmenu a.mail .inner');
  if (account && mail) account.dataset.section = mail.textContent.trim();
  for (const control of document.querySelectorAll('#taskmenu .special-buttons a')) {
    if (!control.title) control.title = control.textContent.trim();
  }

  const search = document.getElementById('mailsearchform');
  if (!search) return;
  search.setAttribute('aria-keyshortcuts', '/');
  document.addEventListener('keydown', event => {
    if (event.key !== '/' || event.defaultPrevented || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.target.isContentEditable ||
        event.target.closest('input, textarea, select, [role="textbox"], [role="dialog"]') ||
        !search.getClientRects().length || document.querySelector('.ui-widget-overlay, .popover.show')) return;
    event.preventDefault();
    search.focus();
    search.select();
  });
})();
