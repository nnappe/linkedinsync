/**
 * LinkedIn Inbox Extractor
 * ------------------------
 * Reviews and documents YOUR OWN LinkedIn messaging inbox.
 * Run from the browser console while logged in, on https://www.linkedin.com/messaging/
 *
 * NOTE: Relies on LinkedIn's current DOM class names, which LinkedIn changes
 * periodically. If it returns 0 results, update the selectors in SELECTORS below.
 * Last verified: 2026-07-16
 *
 * Usage:
 *   const data = await runInboxExport();          // loads all + extracts
 *   copy(toCSV(data));                            // CSV on clipboard
 *   copy(JSON.stringify(data, null, 2));          // JSON on clipboard
 */

const SELECTORS = {
  list: '.msg-conversations-container__conversations-list',
  item: 'li',
  name: '.msg-conversation-listitem__participant-names, h3',
  time: '.msg-conversation-listitem__time-stamp, time',
  snippet: '.msg-conversation-card__message-snippet',
  loadMoreText: /load more conversations/i,
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Scroll the conversation list until no new items load (handles lazy loading). */
async function loadAllConversations({ maxIterations = 300, settleMs = 700, stableLimit = 4 } = {}) {
  const list = document.querySelector(SELECTORS.list);
  if (!list) throw new Error('Conversation list not found. Are you on linkedin.com/messaging/ ?');

  let lastCount = 0, stableRounds = 0, i = 0;
  while (i++ < maxIterations) {
    list.scrollTop = list.scrollHeight;
    const btn = Array.from(document.querySelectorAll('button'))
      .find(b => SELECTORS.loadMoreText.test(b.textContent || ''));
    if (btn) { try { btn.click(); } catch (_) {} }
    await sleep(settleMs);

    const count = list.querySelectorAll(SELECTORS.item).length;
    if (count === lastCount) {
      if (++stableRounds >= stableLimit) break;
    } else {
      stableRounds = 0;
      lastCount = count;
    }
  }
  return list.querySelectorAll(SELECTORS.item).length;
}

/**
 * Strip URLs, emails, and query-string fragments so exported previews stay clean
 * and free of tracking/token data.
 */
function clean(s) {
  return (s || '')
    .replace(/https?:\/\/\S+/gi, '[link]')
    .replace(/www\.\S+/gi, '[link]')
    .replace(/[\w.-]+@[\w.-]+\.\w+/gi, '[email]')
    .replace(/[\w-]+\.(com|org|net|io|ar|co|es|dev)[\w/.?=&%-]*/gi, '[link]')
    .replace(/[?&][\w]+=[^\s&]*/g, ' ')      // strip ?key=value tracking params
    .replace(/<[^>]+>/g, '')                 // strip stray HTML tags
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Infer who sent the last message from the preview prefix:
 *   "You:" / "You sent"  -> you sent last  (awaiting reply)
 *   "Name: ..."          -> the contact sent last (they replied/wrote last)
 *   anything else        -> system notification / InMail / undetermined
 */
function classifySender(snippet) {
  if (/^You:/i.test(snippet) || /^You sent/i.test(snippet)) {
    return { lastSender: 'You', replied: false };
  }
  if (/^([^:]{1,40}):\s/.test(snippet)) {
    return { lastSender: 'Contact', replied: true };
  }
  return { lastSender: 'System/InMail', replied: null };
}

/** Extract structured rows from all currently-loaded conversation items. */
function extractConversations() {
  const list = document.querySelector(SELECTORS.list);
  if (!list) throw new Error('Conversation list not found.');

  const rows = [];
  list.querySelectorAll(SELECTORS.item).forEach(li => {
    const nameEl = li.querySelector(SELECTORS.name);
    const timeEl = li.querySelector(SELECTORS.time);
    const snipEl = li.querySelector(SELECTORS.snippet);

    const name = nameEl ? nameEl.innerText.replace(/\s+/g, ' ').trim() : '';
    const date = timeEl ? timeEl.innerText.trim() : '';
    const rawSnippet = snipEl ? snipEl.innerText.replace(/\s+/g, ' ').trim() : '';
    if (!name && !rawSnippet) return; // skip placeholder/spacer <li>s

    const { lastSender, replied } = classifySender(rawSnippet);
    rows.push({
      name,
      lastContact: date,
      lastSender,
      replied,                        // true | false | null
      lastMessage: clean(rawSnippet),
    });
  });
  return rows;
}

/** Convert rows to CSV (Excel/Sheets friendly, quotes escaped). */
function toCSV(rows) {
  const headers = ['name', 'lastContact', 'lastSender', 'replied', 'lastMessage'];
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [headers.join(',')];
  rows.forEach(r => lines.push(headers.map(h => esc(r[h])).join(',')));
  return lines.join('\n');
}

/** Print a quick summary to the console. */
function summarize(rows) {
  const you = rows.filter(r => r.lastSender === 'You').length;
  const them = rows.filter(r => r.lastSender === 'Contact').length;
  const sys = rows.filter(r => r.lastSender === 'System/InMail').length;
  console.log(`Total: ${rows.length} | You sent last: ${you} | They wrote last: ${them} | System/InMail: ${sys}`);
  return { total: rows.length, youSentLast: you, theyWroteLast: them, systemOrInMail: sys };
}

/** One-shot: load everything, extract, summarize. Returns the rows. */
async function runInboxExport() {
  const loaded = await loadAllConversations();
  console.log(`Loaded ${loaded} conversation items.`);
  const rows = extractConversations();
  summarize(rows);
  return rows;
}

// Auto-run if pasted directly into the console:
 runInboxExport().then(rows => { window.__inbox = rows; console.table(rows.slice(0, 10)); });