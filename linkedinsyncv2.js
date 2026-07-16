javascript/* ============================================================
   LinkedIn Inbox Sync
   Ejecutar en https://www.linkedin.com/messaging/
   Uso:
     liInboxSync();                 // toda la bandeja
     liInboxSync({limit: 20});      // solo las 20 primeras
     liInboxSync({download:false}); // sin descargar archivos
   Resultado disponible en: window.inboxData
   ============================================================ */
(function () {
  const CARD = '.msg-conversation-card';
  const LIST = '.msg-conversations-container__conversations-list';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function selfName() {
    return (document.querySelector('img.global-nav__me-photo')?.alt || '').trim();
  }
  function currentTitle() {
    return document.querySelector('h2.msg-entity-lockup__entity-title')?.textContent.trim() || '';
  }

  // Desplaza la lista hasta cargar todas las conversaciones (lista virtualizada)
  async function loadAll() {
    const sc = document.querySelector(LIST);
    if (!sc) return;
    let prev = -1, stable = 0;
    for (let i = 0; i < 60 && stable < 3; i++) {
      sc.scrollTop = sc.scrollHeight;
      await wait(700);
      const n = document.querySelectorAll(CARD).length;
      if (n === prev) stable++; else { stable = 0; prev = n; }
    }
    sc.scrollTop = 0;
    await wait(400);
  }

  // Abre una conversación y espera a que el hilo cambie y cargue
  async function openCard(card, prevTitle) {
    const clickable = card.querySelector('.msg-conversation-card__content--selectable') || card;
    clickable.click();
    for (let i = 0; i < 30; i++) {
      await wait(200);
      const t = currentTitle();
      const hasMsgs = document.querySelectorAll('.msg-s-event-listitem').length > 0;
      if (t && t !== prevTitle && hasMsgs) return true;
    }
    await wait(500);
    return false;
  }

  // Lee el hilo abierto actualmente
  function parseThread(me) {
    const profLinks = Array.from(document.querySelectorAll('a[href*="/in/"]'))
      .filter((a) => /View .*profile/i.test(a.textContent));
    const headerName = currentTitle();

    const events = document.querySelectorAll('.msg-s-event-listitem');
    let lastSender = null;
    const msgs = [];
    events.forEach((ev) => {
      const nm = ev.querySelector('.msg-s-message-group__name');
      if (nm && nm.textContent.trim()) lastSender = nm.textContent.trim();
      const b = ev.querySelector('.msg-s-event-listitem__body');
      const t = ev.querySelector('time.msg-s-message-group__timestamp');
      if (b) msgs.push({ sender: lastSender, time: t?.textContent.trim() || null, body: b.textContent.trim() });
    });

    const others = [...new Set(msgs.map((m) => m.sender).filter((s) => s && s !== me))];
    let contactName = others[0] || headerName || null;

    let contactUrl = null;
    if (contactName) {
      const fn = contactName.split(' ')[0];
      const meFn = me.split(' ')[0] || '###';
      const match = profLinks.find((a) => a.textContent.includes(fn))
        || profLinks.find((a) => !a.textContent.includes(meFn));
      contactUrl = match?.getAttribute('href')?.split('?')[0] || null;
    }

    const last = msgs[msgs.length - 1] || {};
    return {
      contactName,
      contactUrl,
      theyReplied: msgs.some((m) => m.sender && m.sender !== me),
      lastMessageBy: last.sender === me ? 'You' : (last.sender || null),
      lastMessageTime: last.time || null,
      lastMessageContent: last.body || null,
    };
  }

  function toCSV(rows) {
    const cols = ['contactName', 'contactUrl', 'theyReplied', 'lastMessageDate',
                  'lastMessageTime', 'lastMessageBy', 'lastMessageContent'];
    const esc = (v) => '"' + String(v ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
    return [cols.join(',')].concat(rows.map((r) => cols.map((c) => esc(r[c])).join(','))).join('\n');
  }

  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  window.liInboxSync = async function (opts = {}) {
    const LIMIT = opts.limit || Infinity;
    const doDownload = opts.download !== false;
    const me = selfName();
    console.log('[InboxSync] Usuario detectado:', me, '· cargando conversaciones...');

    await loadAll();
    const total = document.querySelectorAll(CARD).length;
    const n = Math.min(total, LIMIT);
    console.log(`[InboxSync] ${total} conversaciones cargadas. Procesando ${n}...`);

    const results = [];
    let prevTitle = '';
    for (let i = 0; i < n; i++) {
      const card = document.querySelectorAll(CARD)[i];
      if (!card) break;
      const listName = card.querySelector('.msg-conversation-card__participant-names')?.textContent.trim();
      const listDate = card.querySelector('.msg-conversation-card__time-stamp')?.textContent.trim();
      await openCard(card, prevTitle);
      prevTitle = currentTitle();
      const d = parseThread(me);
      results.push({
        contactName: d.contactName || listName || null,
        contactUrl: d.contactUrl,
        theyReplied: d.theyReplied,
        lastMessageDate: listDate || null,
        lastMessageTime: d.lastMessageTime,
        lastMessageBy: d.lastMessageBy,
        lastMessageContent: d.lastMessageContent,
      });
      if ((i + 1) % 10 === 0) console.log(`[InboxSync] ${i + 1}/${n}...`);
    }

    window.inboxData = results;
    console.table(results.map((r) => ({
      contact: r.contactName, replied: r.theyReplied,
      date: r.lastMessageDate, by: r.lastMessageBy,
      last: (r.lastMessageContent || '').slice(0, 40),
    })));

    if (doDownload) {
      const stamp = new Date().toISOString().slice(0, 10);
      download(`linkedin-inbox-${stamp}.json`, JSON.stringify(results, null, 2), 'application/json');
      download(`linkedin-inbox-${stamp}.csv`, toCSV(results), 'text/csv');
    }
    console.log(`[InboxSync] Listo. ${results.length} conversaciones. Datos en window.inboxData`);
    return results;
  };

  console.log('LinkedIn Inbox Sync cargado. Ejecuta: liInboxSync()  (o liInboxSync({limit:20}))');
})();