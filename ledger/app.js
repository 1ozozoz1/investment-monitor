// Life Ledger · 全新前端 v3（统一邮票风）
// 全站统一：宝蓝底 + 米白邮票纸 + 亮黄/粉/绿/青点缀 + 邮票章图标 + 邮戳装饰。
// 首页 = 横向 10 天时间轴 + 当天垂直时间轴；每日记录 = 垂直时间轴（餐次胶囊，不虚构时刻）；
// Analytics = 预算 + 每日总消费折线 + 立体分类饼图。
// 原则：只显示真实数据、不轰炸式刷新、事件一次绑定。
import { iconDefs, useIcon, useFolder, usePostmark, LIFE_ICONS, CATEGORY_ICON, CAT_COLORS, FOLDER_COLORS } from './icons.js';
import { VAULT } from './vault.js';
import { CLOUD_SNAPSHOT } from './cloud-snapshot.js';
import { mountEditor, createSecureStorage } from './editor.js';

const $ = s => document.querySelector(s);
const KEY = 'life-ledger-mvp-v1';
const CATS = ['餐饮', '交通', '购物', '居家', '娱乐', '旅行', '学习资料', '其他'];
const INK = '#1a1c22';
const WEEK_CN = ['一', '二', '三', '四', '五', '六', '日'];
const MONO = 'ui-monospace,Consolas,monospace';

const day = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const money = n => '¥' + (n / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moneyShort = n => '¥' + Math.round(n / 100);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => day(new Date());
const addDays = (dateStr, n) => { const d = new Date(dateStr + 'T12:00:00'); d.setDate(d.getDate() + n); return day(d); };
const catColor = c => CAT_COLORS[CATS.indexOf(c)] ?? CAT_COLORS[6];

// 从备注解析原餐次（旧数据没有时刻，绝不虚构时间）
const mealOf = r => (String(r.note || '').match(/餐次：([^·\s\n]+)/) || [])[1] || '';

// ── 视图状态 ──

let view = 'calendar', selected = today(), month = selected.slice(0, 7), year = selected.slice(0, 4);
let archiveFilter = null, archiveTab = 'all', search = '', syncing = false;

// ── 加密层（AES-GCM + PBKDF2-SHA256）：密码不落盘，只保留派生出的密钥 ──
let cryptoKey = null;                       // 解锁后的 AES-GCM 密钥
const b64enc = buf => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode.apply(null, a.subarray(i, i + 8192)); return btoa(s); };
const b64dec = str => Uint8Array.from(atob(str), c => c.charCodeAt(0));

async function deriveKey(password, saltB64) {
  const km = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: b64dec(saltB64), iterations: VAULT.iter, hash: 'SHA-256' }, km, 256);
  return crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function decryptPayload(key, p) {
  const buf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64dec(p.iv) }, key, b64dec(p.data));
  return JSON.parse(new TextDecoder().decode(buf));
}
async function encryptPayload(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return { v: 1, iv: b64enc(iv), data: b64enc(data) };
}

// ── 状态 ──
// 数据唯一真相源已改为 LedgerStore（见 editor.js）；这里只保留渲染所需快照。
let state = { records: {}, pending: {}, budget: 100 };
let archives = [];              // 真档案实体（有名称/类型/起止日期/预算）
let editor = null, secureStorage = null;
const STORE_KEY = 'life-ledger-store-v1';   // LedgerStore.state 的加密本机存储
const DELETED_IDS = new Set(['533de6cb-be4c-4e7a-9443-dc79b53b46ba', '4a92cb1e-f018-4e25-bcd5-a49d2e06a3a5']);
let localImport = null;

// 用密码解锁：解不开 = 密码错误
async function unlock(password) {
  // ① 本机已有自己的账本（含档案、编辑结果）→ 优先
  const localSalt = localStorage.getItem('life-ledger-salt'), local = localStorage.getItem(STORE_KEY);
  if (localSalt && local) {
    try {
      const k = await deriveKey(password, localSalt);
      const snap = await decryptPayload(k, JSON.parse(local));
      cryptoKey = k; boot(snap);
      return true;
    } catch { return false; }
  }
  // ② 首次打开：用内置密文 vault.js 里的 42 条真实消费建账
  const key = await deriveKey(password, VAULT.salt);
  let arr;
  try { arr = await decryptPayload(key, VAULT); } catch { return false; }
  cryptoKey = key; boot(null, arr);
  return true;
}

// 建账：把 LedgerStore 挂到加密存储之上
function boot(snapshot, seedRecords) {
  // 【必须】首次就要把本机 salt 落定。否则下次解锁时 unlock() 找不到 salt，
  // 会误判为"首次打开"，用内置 seed 重新建账，把本机所有编辑结果覆盖掉。
  if (!localStorage.getItem('life-ledger-salt')) localStorage.setItem('life-ledger-salt', VAULT.salt);
  secureStorage = createSecureStorage({ schedule: schedulePersist });
  if (localImport?.schemaVersion === 3 && localImport.entities?.record) {
    if (!snapshot) snapshot = localImport;
    else {
      for (const type of ['record', 'archive', 'settings']) {
        for (const [id, row] of Object.entries(localImport.entities[type] || {})) {
          if (!Object.hasOwn(snapshot.entities[type], id)) snapshot.entities[type][id] = row;
        }
      }
      if (snapshot.entities.record && localImport.entities.record) {
        for (const [id, row] of Object.entries(localImport.entities.record)) {
          const local = snapshot.entities.record[id];
          if (local && Array.isArray(row.archiveIds)) {
            const set = new Set(Array.isArray(local.archiveIds) ? local.archiveIds : []);
            let changed = false;
            for (const a of row.archiveIds) if (!set.has(a)) { set.add(a); changed = true; }
            if (changed) local.archiveIds = [...set];
          }
        }
      }
    }
  }
  // 退款/撤销的记录：服务器已物理删除，本机加密账本也一并抹掉（刷新即生效，无需 F12）
  if (snapshot?.entities?.record) for (const id of DELETED_IDS) delete snapshot.entities.record[id];
  if (snapshot) secureStorage.adopt(JSON.stringify(snapshot));
  editor = mountEditor({
    storageKey: STORE_KEY,
    storage: secureStorage,
    rawInitial: snapshot ? null : seedRecords,
    onChange: d => {
      state.records = d.records;
      state.budget = d.budget;
      archives = d.archives;
      render();
    },
    getDate: () => selected,
  });
  if (localImport) secureStorage.setItem(STORE_KEY, JSON.stringify(editor.getStore().state));
}

// 落盘：加密 LedgerStore 的完整状态。未解锁不写。
let saveTimer = 0;
function schedulePersist() { clearTimeout(saveTimer); saveTimer = setTimeout(persist, 120); }
async function persist() {
  if (!cryptoKey || !secureStorage) return;
  const raw = secureStorage.snapshot();
  if (!raw) return;
  localStorage.setItem(STORE_KEY, JSON.stringify(await encryptPayload(cryptoKey, JSON.parse(raw))));
}
const records = () => Object.values(state.records).filter(r => !r.deleted);
// 支出口径：老记录没有 kind 字段（undefined），一律按消费算；收入/退款不计入支出
const isExpense = r => r.kind === 'expense' || r.kind == null;
const expenses = () => records().filter(isExpense);
const incomes = () => records().filter(r => r.kind === 'income');
const activities = () => records().filter(r => r.kind === 'activity');
const total = rows => rows.reduce((s, r) => s + (r.cents || 0), 0);
function amountLabel(r) {
  if (r.kind === 'activity') return '<span class="vt-amount act">生活事件</span>';
  if (r.kind === 'income') return '<span class="vt-amount income">+' + money(r.cents) + '</span>';
  if (r.kind === 'refund') return '<span class="vt-amount refund">−' + money(r.cents) + '</span>';
  return '<span class="vt-amount">' + money(r.cents) + '</span>';
}
const rowsOn = date => records().filter(r => r.time.startsWith(date));
const monthExpenses = () => expenses().filter(r => r.time.startsWith(month));
const yearExpenses = () => expenses().filter(r => r.time.startsWith(year));
const spentOn = date => total(expenses().filter(r => r.time.startsWith(date)));

// ── 横向 10 天时间轴（首页日期导航，图2/图3 方向）──
let stripOffset = 0; // 0 = 窗口最后一天是锚点日；10 = 整体往前翻一屏
let stripAnchor = today(); // 翻页窗口锚点：点日期只改选中、不动锚点和窗口，点中的天保持原位高亮
function daysStrip() {
  const end = addDays(stripAnchor, -stripOffset), start = addDays(end, -9);
  const t = today();
  const earliest = records().map(r => r.time.slice(0, 10)).sort()[0] || today();
  const canOlder = start > earliest;
  let items = '';
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const dt = new Date(d + 'T12:00:00');
    const dw = WEEK_CN[(dt.getDay() + 6) % 7];
    const spent = spentOn(d);
    const n = records().filter(r => r.time.startsWith(d)).length;
    const isSel = d === selected, isToday = d === t;
    items += `<button class="day-node${isSel ? ' active' : ''}${isToday ? ' is-today' : ''}" data-act="day" data-day="${d}"
      aria-label="${+d.slice(5, 7)}月${+d.slice(8)}日，${n}条记录，消费${money(spent)}">
      <span class="dw">${dw}</span>
      <span class="dn">${+d.slice(8)}</span>
      <span class="amt">${spent ? moneyShort(spent) : '·'}</span>
      ${n ? '<span class="has-dot"></span>' : ''}
    </button>`;
  }
  return `<div class="days-stamp">
    <button class="strip-arrow" data-act="strip-prev" aria-label="往前翻 10 天"${canOlder ? '' : ' disabled'}>‹</button>
    <div class="days-strip" role="tablist" aria-label="最近 10 天">${items}</div>
    <button class="strip-arrow" data-act="strip-next" aria-label="往后翻 10 天"${stripOffset ? '' : ' disabled'}>›</button>
  </div>`;
}

// ── 垂直时间轴（图4 方向：时间/餐次胶囊 + 彩色连线 + 邮票纸卡片）──
function timeline(date) {
  const rows = rowsOn(date).sort((a, b) => a.time.localeCompare(b.time));
  const spent = total(rows.filter(isExpense));
  const items = rows.map(r => {
    const isAct = r.kind === 'activity';
    const icon = isAct ? (r.icon != null && r.icon !== '' ? +r.icon : (r.trip ? 6 : r.event ? 8 : 7)) : (CATEGORY_ICON[r.category] ?? 15);
    const c = isAct ? '#ffd93b' : catColor(r.category);
    const when = isAct ? '生活事件' : r.kind === 'income' ? '收入' : r.kind === 'refund' ? '退款' : (r.timeKnown ? r.time.slice(11) : (mealOf(r) || '时间未记录'));
    const meta = [r.place, r.trip ? `旅行 · ${r.trip}` : '', r.event ? `事件 · ${r.event}` : ''].filter(Boolean).join(' · ');
    return `<div class="vt-item" style="--c:${c}">
      <span class="vt-when">${esc(when)}</span>
      <span class="vt-rail"><span class="vt-dot"></span></span>
      <article class="vt-card stamp-card" role="button" tabindex="0" aria-label="编辑这条记录" data-act="edit-record" data-id="${r.id}">
        ${useIcon(icon)}
        <span class="vt-body"><span class="vt-title">${esc(r.title)}</span><span class="vt-meta">${esc(meta) || '&nbsp;'}</span></span>
        ${amountLabel(r)}
        <span class="vt-edit" aria-hidden="true">✎</span>
      </article>
    </div>`;
  }).join('');
  return `<section class="day-detail">
    <div class="day-detail-head"><h2>${+date.slice(5, 7)}月${+date.slice(8)}日 · 这一天</h2><strong>${money(spent)}</strong></div>
    <p class="muted">${rows.filter(r => r.kind === 'activity').length} 件生活事件 · ${rows.filter(isExpense).length} 笔消费${rows.some(r => r.kind === 'income') ? ' · ' + rows.filter(r => r.kind === 'income').length + ' 笔收入' : ''}</p>
    ${rows.length ? `<div class="vt">${items}</div>` : `<div class="stamp-card empty-note">这一天还没有记录。</div>`}
  </section>`;
}

// ── 工具条 ──
function toolbarHtml() {
  const [y, m] = month.split('-');
  return `<div class="toolbar">
    <div class="month-group">
      <button data-act="prev" aria-label="上个月">‹</button>
      <span class="month-title">${y}年${+m}月</span>
      <button data-act="next" aria-label="下个月">›</button>
    </div>
    <button class="today-button" data-act="today">今天</button>
    <button class="add-btn" data-act="new-record">＋ 记一笔</button>
  </div>`;
}

// ── 首页：横向 10 天时间轴 + 当天垂直时间轴 ──
function calendarView() {
  const spent = total(monthExpenses());
  const daysWithRecords = new Set([...monthExpenses(), ...activities().filter(r => r.time.startsWith(month))].map(r => r.time.slice(0, 10))).size;
  return `
  <div class="summary-stamp stamp-card">
    <div><small>本月支出</small><strong>${money(spent)}</strong></div>
    <div style="text-align:right"><small>有记录的日子</small><strong>${daysWithRecords} <em>天</em></strong></div>
  </div>
  ${toolbarHtml()}
  ${daysStrip()}
  <p class="muted strip-hint">横向时间轴 · 点任意一天看当天的记录，点中的天不会跳走；‹ › 前后翻页。</p>
  ${timeline(selected)}
  ${usePostmark('deco-postmark')}
  <section class="chart-card stamp-card"><h2>图标一览</h2>
    <p class="muted" style="margin-top:-6px">时间轴与月历使用的邮票章图标系列（真实记录里还没有生活事件，不会虚构图标）。</p>
    <div class="icon-sheet">${LIFE_ICONS.map((ic, i) => `<span>${useIcon(i)}<em>${ic.name}</em></span>`).join('')}</div>
  </section>`;
}

// ── 每日记录页 ──
function dailyView() {
  return `<div class="eyebrow">LIFE LEDGER</div><h1 class="page-title">每日记录</h1>
  <p class="subtitle">按时间收好生活事件与每一笔开销。旧开销只记了餐次，没有具体时刻——胶囊里显示的是真实餐次，不编时间。</p>
  ${toolbarHtml()}${daysStrip()}${timeline(selected)}`;
}

// ── Archives ──
function archiveGroups() {
  const groups = [];
  for (const type of ['place', 'trip', 'event'])
    for (const value of [...new Set(records().map(r => r[type]).filter(Boolean))].sort()) {
      groups.push({ type, value, rr: records().filter(r => r[type] === value) });
    }
  // The same records grouped as both a trip and an event form one travel archive.
  const uniqueGroups = groups.filter(g => g.type !== 'event' || !groups.some(t =>
    t.type === 'trip' && t.value === g.value && t.rr.length === g.rr.length &&
    g.rr.every(r => t.rr.some(x => x.id === r.id))
  ));
  return uniqueGroups.filter(g => (archiveTab === 'all' || g.type === archiveTab) && (!search || g.value.toLowerCase().includes(search.toLowerCase())));
}

function archiveRows(rr) {
  return rr.map(r => {
    const isAct = r.kind === 'activity';
    const icon = isAct ? (r.icon != null && r.icon !== '' ? +r.icon : (r.trip ? 6 : r.event ? 8 : 7)) : (CATEGORY_ICON[r.category] ?? 15);
    const c = isAct ? '#ffd93b' : catColor(r.category);
    const when = isAct ? '生活事件' : r.kind === 'income' ? '收入' : r.kind === 'refund' ? '退款' : (r.timeKnown ? r.time.slice(11) : (mealOf(r) || '时间未记录'));
    return `<div class="vt-item" style="--c:${c}">
      <span class="vt-when">${esc(r.time.slice(0, 10))}</span>
      <span class="vt-rail"><span class="vt-dot"></span></span>
      <article class="vt-card stamp-card" role="button" tabindex="0" aria-label="编辑这条记录" data-act="edit-record" data-id="${r.id}">${useIcon(icon)}
        <span class="vt-body"><span class="vt-title">${esc(r.title)}</span><span class="vt-meta">${esc(when)}${r.place ? ' · ' + esc(r.place) : ''}</span></span>
        ${amountLabel(r)}
        <span class="vt-edit" aria-hidden="true">✎</span>
      </article></div>`;
  }).join('');
}

// 真档案里的记录：一笔消费可挂多个档案
const archiveRecords = id => records().filter(r => (r.archiveIds || []).includes(id));

// 档案文件夹网格：真档案在前，从记录自动发现的在后
function foldersHtml() {
  const real = archives.filter(a => (archiveTab === 'all' || a.type === archiveTab) && (!search || a.name.toLowerCase().includes(search.toLowerCase())));
  const discovered = archiveGroups().filter(g => !real.some(a => a.name === g.value));
  return real.map(a => tile(a.id, a.type, a.name, archiveRecords(a.id), `<button class="folder-edit" data-act="edit-archive" data-id="${a.id}" aria-label="编辑档案">✎</button>`)).join('')
    + discovered.map(g => tile(null, g.type, g.value, g.rr)).join('');
}
function tile(id, type, value, rr, extra = '') {
  const color = FOLDER_COLORS[(value.length + (rr.length || 0)) % FOLDER_COLORS.length];
  const tag = { place: 'PLACES', trip: 'TRAVEL', event: 'EVENTS' }[type];
  return `<div class="folder-wrap">
    <button class="folder-tile" data-act="archive-open" ${id ? `data-id="${id}"` : `data-type="${type}" data-value="${esc(value)}"`}>
      ${useFolder(color)}<span class="folder-tag">${tag}</span>
      <span class="folder-name">${esc(value)}</span>
      <small>${rr.length} 次 · ${money(total(rr.filter(isExpense)))}</small>
    </button>${extra}</div>`;
}

function archivesView() {
  if (archiveFilter) {
    const a = archiveFilter.id ? archives.find(x => x.id === archiveFilter.id) : null;
    const rr = archiveFilter.id
      ? archiveRecords(archiveFilter.id)
      : records().filter(r => r[archiveFilter.type] === archiveFilter.value);
    const sorted = [...rr].sort((x, y) => y.time.localeCompare(x.time));
    const spent = total(sorted.filter(isExpense));
    const dates = sorted.length ? [sorted[sorted.length - 1].time.slice(0, 10), sorted[0].time.slice(0, 10)] : null;
    const range = a && (a.startDate || a.endDate) ? `${a.startDate || '…'} — ${a.endDate || '…'}` : dates ? dates[0] + (dates[0] === dates[1] ? '' : ' — ' + dates[1]) : '';
    const budgetLine = a?.budgetCents ? `<p class="archive-note">档案预算 ${money(a.budgetCents)} · 已用 ${Math.round(spent / a.budgetCents * 100)}%</p>` : '';
    return `<button class="back" data-act="archive-back">← 所有档案</button>
    <div class="eyebrow">ARCHIVE</div><h1 class="page-title">${esc(a?.name || archiveFilter.value)}</h1>
    ${range ? `<p class="subtitle">${esc(range)}</p>` : ''}
    <div class="summary-stamp stamp-card"><div><small>${sorted.length} 条记录</small><strong>${money(spent)}</strong></div></div>
    ${budgetLine}
    ${a ? `<button class="edit-entry" data-act="edit-archive" data-id="${a.id}">编辑这个档案</button>` : ''}
    ${sorted.length ? `<div class="vt">${archiveRows(sorted)}</div>` : '<div class="stamp-card empty-note">档案里还没有记录。可在记录编辑里勾选关联到这个档案。</div>'}`;
  }
  // 真档案（有名称/类型/起止日期/预算）在前，从记录自动发现的在后
  return `<div class="eyebrow">LIFE LEDGER / COLLECTION</div><h1 class="page-title">Archives</h1>
  <p class="subtitle">收藏那些反复出现，或值得记住的生活。一笔消费可以归进多个档案，总账只算一次。</p>
  <input class="archive-search" id="archiveSearch" type="search" placeholder="搜索档案名称" value="${esc(search)}">
  <div class="archive-tabs">${[['all', '全部'], ['place', '常去地点'], ['trip', '旅行'], ['event', '特别事件']].map(([k, l]) => `<button data-act="archive-tab" data-tab="${k}" class="${archiveTab === k ? 'active' : ''}">${l}</button>`).join('')}</div>
  <div class="folders" id="folders">${foldersHtml()}</div>
  ${archives.length ? '' : '<div class="stamp-card empty-note" style="margin-top:14px">还没有自建档案。点下面按钮新建一个，例如「京都赏枫」「每周三的瑜伽」。旧记录没有关联信息，所以先列在上面的是从记录里自动发现的地点/旅行/事件。</div>'}
  <button class="add-archive" data-act="new-archive">＋ 新建档案</button>
  <button class="add-archive ghost" data-act="recycle">回收站</button>
  ${usePostmark('deco-postmark')}`;
}

// ── Analytics：每日总消费折线（面积 + 竖 stems + 宝蓝点 + 横排金额）──
function monthLineSvg(pred, label) {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const per = Array.from({ length: days + 1 }, () => 0);
  for (const r of monthExpenses().filter(pred || (() => true))) per[+r.time.slice(8, 10)] += r.cents;
  const max = Math.max(...per);
  if (!max) return '<p class="muted">这个月还没有消费记录。</p>';
  const W = 340, base = 252, top = 62, L = 10, R = 330;
  const x = d => L + (d - .5) * (R - L) / days;
  const py = v => base - (v / max) * (base - top);
  let area = `M${x(1)} ${base}`, stems = '', dots = '', labels = '', xlabels = '';
  let labSeq = 0;
  for (let d = 1; d <= days; d++) {
    area += ` L${x(d).toFixed(1)} ${py(per[d]).toFixed(1)}`;
    xlabels += `<text x="${x(d).toFixed(1)}" y="${base + 13}" font-size="6.8" fill="#6a6c64" font-family="${MONO}" text-anchor="middle">${d}</text>`;
    if (per[d]) {
      stems += `<line x1="${x(d).toFixed(1)}" y1="${py(per[d]).toFixed(1)}" x2="${x(d).toFixed(1)}" y2="${base}" stroke="${INK}" stroke-width=".9" opacity=".8"/>`;
      const big = per[d] === max;
      dots += `<circle cx="${x(d).toFixed(1)}" cy="${py(per[d]).toFixed(1)}" r="${big ? 5 : 3.2}" fill="#2b3cd8"/>`;
      // 价格横排：锚点居中放在点上方；相邻标签隔行错开，避免互相压字
      const ly = py(per[d]) - (labSeq++ % 2 ? 16.5 : 6.5);
      labels += `<text x="${x(d).toFixed(1)}" y="${ly.toFixed(1)}" font-size="7.4" font-weight="700" fill="#2b3cd8" font-family="${MONO}" text-anchor="middle">${moneyShort(per[d])}</text>`;
    }
  }
  area += ` L${x(days).toFixed(1)} ${base} Z`;
  return `<div class="line-wrap"><svg viewBox="0 0 ${W} 286" role="img" aria-label="每天${label || '总'}消费折线">
    <line x1="${L}" y1="${base}" x2="${R}" y2="${base}" stroke="${INK}" stroke-width="1.4"/>
    <path d="${area}" fill="#a9b7f2"/>
    ${stems}${dots}${labels}${xlabels}
  </svg></div>`;
}

// ── Analytics：其他消费分类柱状图（替代两列色点图例，金额横排在柱顶、隔行错开）──
function otherBarsSvg(rows) {
  const items = CATS.filter(c => c !== '餐饮').map(c => [c, total(rows.filter(r => r.category === c))]).filter(([, v]) => v > 0);
  if (!items.length) return '<p class="muted">本月没有其他分类支出。</p>';
  const max = Math.max(...items.map(([, v]) => v));
  const W = 340, base = 160, top = 30, L = 14, R = 326;
  const step = (R - L) / items.length;
  const bw = Math.min(40, step * .58);
  let bars = '';
  items.forEach(([c, v], i) => {
    const h = Math.max(4, (v / max) * (base - top));
    const cx = L + step * (i + .5);
    const ly = base - h - (i % 2 ? 14.5 : 5.5);
    bars += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${(base - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${catColor(c)}" stroke="${INK}" stroke-width="1.2"><title>${c} ${money(v)}</title></rect>`
      + `<text x="${cx.toFixed(1)}" y="${ly.toFixed(1)}" font-size="7.8" font-weight="800" fill="${INK}" font-family="${MONO}" text-anchor="middle">${money(v)}</text>`
      + `<text x="${cx.toFixed(1)}" y="${base + 14}" font-size="8.4" font-weight="700" fill="${INK}" text-anchor="middle">${c}</text>`;
  });
  return `<div class="bars-wrap"><svg viewBox="0 0 ${W} 184" role="img" aria-label="其他消费分类柱状图">
    <line x1="${L}" y1="${base}" x2="${R}" y2="${base}" stroke="${INK}" stroke-width="1.4"/>${bars}
  </svg></div>`;
}

// ── Analytics：立体分类饼图（图6 方向：等距圆柱 + 标签旗）──
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = v => Math.round(Math.min(255, v * f));
  return `rgb(${c(n >> 16 & 255)},${c(n >> 8 & 255)},${c(n & 255)})`;
}
function pie3dSvg() {
  const vals = CATS.map(c => total(monthExpenses().filter(r => r.category === c)));
  const sum = vals.reduce((a, b) => a + b, 0);
  if (!sum) return '<p class="muted">这个月还没有分类数据。</p>';
  const cx = 165, cy = 148, rx = 96, ry = 47, depth = 38;
  // 采样折线代替 SVG 弧（避免 100% 单一切片或 ≥180° 扇形的弧线退化）
  const arcPts = (a, b, dy = 0) => {
    const n = Math.max(2, Math.ceil(Math.abs(b - a) / 0.1));
    const p = [];
    for (let k = 0; k <= n; k++) {
      const t = a + (b - a) * k / n;
      p.push([(cx + rx * Math.cos(t)).toFixed(1), (cy + dy + ry * Math.sin(t)).toFixed(1)]);
    }
    return p;
  };
  const poly = (pts, dy = 0) => pts.map(p => `L${p[0]} ${(+p[1] + dy).toFixed(1)}`).join(' ');
  let walls = '', tops = '', flags = [];
  let a0 = -Math.PI / 2;
  vals.forEach((v, i) => {
    if (!v) return;
    const a1 = a0 + v / sum * 2 * Math.PI;
    const col = CAT_COLORS[i];
    // 侧面（只画前半圈 sin>0 的部分）
    const s = Math.max(a0, 0.001), e = Math.min(a1, Math.PI - 0.001);
    if (e > s + 0.02) {
      const pts = arcPts(s, e);
      walls += `<path d="M${pts[0][0]} ${pts[0][1]} ${poly(pts)} ${poly([...pts].reverse(), depth)} Z" fill="${shade(col, .68)}" stroke="${INK}" stroke-width="1"/>`;
    }
    // 顶面
    const mid = (a0 + a1) / 2;
    tops += `<path d="M${cx} ${cy} ${poly(arcPts(a0, a1))} Z" fill="${col}" stroke="${INK}" stroke-width="1.2"><title>${CATS[i]} ${money(v)}</title></path>`;
    // 标签旗
    flags.push({ i, v, pct: (v / sum * 100), mid });
    a0 = a1;
  });
  // 标签旗分左右两列，按目标高度排列
  const right = flags.filter(f => Math.cos(f.mid) >= 0).sort((a, b) => Math.sin(a.mid) - Math.sin(b.mid));
  const left = flags.filter(f => Math.cos(f.mid) < 0).sort((a, b) => Math.sin(a.mid) - Math.sin(b.mid));
  const draw = (f, side, ky, kn) => {
    const yy = 58 + (kn === 1 ? .5 : ky / (kn - 1)) * 170;
    const bx = side === 'R' ? 258 : 12;
    const ax = cx + (rx - 6) * Math.cos(f.mid), ay = cy + (ry - 6) * Math.sin(f.mid);
    const px = side === 'R' ? bx : bx + 74;
    flagSvg += `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${px}" y2="${yy + 13}" stroke="${INK}" stroke-width="1"/>
      <rect x="${bx + 3}" y="${yy + 3}" width="74" height="27" fill="${INK}"/>
      <rect x="${bx}" y="${yy}" width="74" height="27" fill="#fffef9" stroke="${INK}" stroke-width="1.4"/>
      <text x="${bx + 6}" y="${yy + 11}" font-size="7.6" font-weight="700" fill="${INK}">${CATS[f.i]}</text>
      <text x="${bx + 6}" y="${yy + 22}" font-size="11.5" font-weight="800" fill="${INK}" font-family="${MONO}">${f.pct.toFixed(1)}%</text>`;
  };
  let flagSvg = '';
  right.forEach((f, k) => draw(f, 'R', k, right.length));
  left.forEach((f, k) => draw(f, 'L', k, left.length));
  return `<div class="pie-wrap"><svg viewBox="0 0 340 330" role="img" aria-label="分类消费立体图">${walls}${tops}${flagSvg}</svg></div>
  <div class="cat-legend">${CATS.map((c, i) => vals[i] ? `<span><i style="background:${CAT_COLORS[i]}"></i>${c}<b>${money(vals[i])}</b></span>` : '').join('')}</div>`;
}

function analyticsView() {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const t = today();
  const elapsed = month === t.slice(0, 7) ? new Date().getDate() : month < t.slice(0, 7) ? days : 0;
  const budget = elapsed * state.budget * 100;
  const monthRows = monthExpenses();
  const spent = total(monthRows);
  // 每日预算只管「餐饮」：进度条/余额/百分比都只跟餐饮支出比，其他分类单独统计
  const foodSpent = total(monthRows.filter(r => r.category === '餐饮'));
  const otherRows = monthRows.filter(r => r.category !== '餐饮');
  const otherSpent = total(otherRows);
  return `<div class="eyebrow">LIFE LEDGER / ${month.replace('-', '.')}</div><h1 class="page-title">Analytics</h1>
  <p class="subtitle">把数字看清楚，也保留生活本来的样子。</p>
  ${toolbarHtml()}
  <div class="metrics">
    <div class="metric stamp-card"><small>本月累计支出（含全部）</small><strong>${money(spent)}</strong></div>
    <div class="metric stamp-card"><small>餐饮预算 · 本月累计</small><strong>${money(budget)}</strong></div>
    <div class="metric stamp-card"><small>${foodSpent > budget ? '餐饮超支' : '餐饮余额'}</small><strong>${money(Math.abs(budget - foodSpent))}</strong></div>
  </div>
  <section class="chart-card stamp-card"><h2>餐饮预算进度</h2>
    <progress max="${Math.max(1, budget)}" value="${foodSpent}"></progress>
    <p class="muted">每天 ¥${state.budget} × ${elapsed} 天 = ${money(budget)} · 本月餐饮 ${money(foodSpent)} · ${budget ? Math.round(foodSpent / budget * 100) : 0}% 已使用</p>
  </section>
  <section class="chart-card stamp-card"><h2>其他消费 · 不计入餐饮预算</h2>
    <p class="muted">本月合计 ${money(otherSpent)}，按分类分开统计</p>
    ${otherBarsSvg(otherRows)}
  </section>
  <section class="chart-card stamp-card"><h2>每天餐饮花了多少 · 折线</h2>${monthLineSvg(r => r.category === '餐饮', '餐饮')}
    <p class="muted">本月餐饮合计 ${money(foodSpent)}，与上方餐饮预算同一口径</p></section>
  <section class="chart-card stamp-card"><h2>每天其他消费 · 折线</h2>${monthLineSvg(r => r.category !== '餐饮', '其他')}
    <p class="muted">本月合计 ${money(otherSpent)}，单独按自己的尺度画，不计入餐饮预算</p></section>
  <section class="chart-card stamp-card"><h2>钱花在哪里 · 立体分类</h2>${pie3dSvg()}</section>
  ${usePostmark('deco-postmark')}`;
}

// ── 渲染 ──
const VIEWS = { calendar: calendarView, daily: dailyView, archives: archivesView, analytics: analyticsView };
function render() {
  document.querySelectorAll('nav button').forEach(b => {
    const active = b.dataset.view === view;
    b.classList.toggle('active', active);
    b.setAttribute('aria-current', active ? 'page' : 'false');
  });
  $('#content').innerHTML = VIEWS[view]();
}

function scrollDayDetail() { requestAnimationFrame(() => document.querySelector('.day-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); }

// ── 事件委托（一次绑定）──
document.querySelector('.app').addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (act === 'day') { selected = el.dataset.day; month = selected.slice(0, 7); year = selected.slice(0, 4); render(); scrollDayDetail(); } // 窗口不动：被点的天本来就在窗口里
  else if (act === 'strip-prev') { stripOffset += 10; render(); }
  else if (act === 'strip-next') { stripOffset = Math.max(0, stripOffset - 10); render(); }
  else if (act === 'prev' || act === 'next') {
    const d = new Date(month + '-01T12:00:00');
    d.setMonth(d.getMonth() + (act === 'next' ? 1 : -1));
    month = day(d).slice(0, 7);
    year = month.slice(0, 4);
    selected = selected.startsWith(month) ? selected : month + '-01';
    stripOffset = 0; stripAnchor = selected;
    render();
  }
  else if (act === 'today') { selected = today(); month = selected.slice(0, 7); year = selected.slice(0, 4); stripOffset = 0; stripAnchor = selected; render(); scrollDayDetail(); }
  else if (act === 'archive-open') { archiveFilter = el.dataset.id ? { id: el.dataset.id } : { type: el.dataset.type, value: el.dataset.value }; render(); }
  else if (act === 'archive-back') { archiveFilter = null; render(); }
  else if (act === 'archive-tab') { archiveTab = el.dataset.tab; render(); }
  else if (act === 'new-archive') editor.newArchive();
  else if (act === 'edit-archive') editor.editArchive(el.dataset.id);
  else if (act === 'new-record') editor.newRecord();
  else if (act === 'edit-record') editor.editRecord(el.dataset.id);
  else if (act === 'recycle') editor.showRecycle();
  else if (act === 'restore-record') editor.restoreRecord(el.dataset.id);
  else if (act === 'close-dialog') el.closest('dialog')?.close();
});

// Esc 之外的关闭：点对话框外部空白处也关闭
document.querySelectorAll('dialog').forEach(d => {
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
});

document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => {
  view = b.dataset.view; archiveFilter = null; render();
}));
$('#brand').addEventListener('click', e => { e.preventDefault(); view = 'calendar'; render(); });

// 搜索：防抖 + 只刷新文件夹区域
let searchTimer = 0;
document.querySelector('.app').addEventListener('input', e => {
  if (e.target.id !== 'archiveSearch') return;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    search = e.target.value;
    const pos = e.target.selectionStart;
    const folders = $('#folders');
    if (folders) folders.innerHTML = foldersHtml();
    e.target.focus(); e.target.setSelectionRange(pos, pos);
  }, 160);
});

// ── 设置（预算 / 导出）──
$('#settings').addEventListener('click', () => { $('#budget').value = state.budget; $('#preferences').showModal(); });
$('#closeSettings').addEventListener('click', () => $('#preferences').close());
$('#saveBudget').addEventListener('click', () => {
  const n = Number($('#budget').value);
  if (n > 0 && n <= 999999) { editor.saveBudget(n); $('#preferences').close(); }
});

// 修改密码功能已移除：账本改为免密打开（见 startUp）。
$('#export').addEventListener('click', () => {
  const payload = editor ? editor.exportData() : { records: [], exportedAt: new Date().toISOString() };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = `life-ledger-${today()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
});

// ── 静默同步：已废弃 ──
// 原实现是从 server.cjs 的 /api 拉取记录，会把本机编辑结果覆盖回去。
// 现在数据唯一真相源是本机加密账本（LedgerStore），不再依赖后端；保留空函数以防有残留引用。
async function pullOnce() { }

// ── 免密启动 ──
// 账本数据仍以 AES-GCM 加密存在本机（别人直接翻 localStorage 看不到明文），
// 但打开即用，不再要求输入密码。
// 云端公开版：密码绝不写进源码。优先从链接片段 #密码 读取，否则用本机上次记住的密码。
// 第一次成功解锁后会把密码记在本机（localStorage），之后从主屏幕打开直接进、不用再输。
let AUTO_PASSWORD = (location.hash.length > 1 ? decodeURIComponent(location.hash.slice(1)) : '')
                    || localStorage.getItem('life-ledger-pw') || '';

async function startUp() {
  try {
    // 云端静态版：解密随站点部署的加密快照，当作「只增不改」的合并源。
    // - 后台新增的记录 → 下次刷新自动补进手机账本
    // - 手机自己记的一笔 → 存本机 localStorage，不会被覆盖
    // - 退款删除 → DELETED_IDS 墓碑照常生效
    if (AUTO_PASSWORD) {
      try {
        const k = await deriveKey(AUTO_PASSWORD, VAULT.salt);
        localImport = await decryptPayload(k, CLOUD_SNAPSHOT);
      } catch (e) { console.warn('云端快照解密失败，改用本机账本', e); }
      if (await unlock(AUTO_PASSWORD)) {
        try { localStorage.setItem('life-ledger-pw', AUTO_PASSWORD); } catch (e) { }  // 永久记住，打开即进
        const s = $('#lockScreen'); if (s) s.remove();
        afterUnlock();
        return;
      }
    }
  } catch (e) { /* 落到下面的兜底 */ }
  // 兜底：本机账本用的是旧的自定密码（改密码功能移除前设过），只需输入这一次
  setupLock('这本账之前设过自定密码。输入一次即可，之后打开都不再需要密码。');
}

// 把本机账本重新用内置密码加密、salt 重置，从此免密打开
async function switchToPasswordless() {
  const local = localStorage.getItem(STORE_KEY);
  let snap = null;
  if (local) { try { snap = await decryptPayload(cryptoKey, JSON.parse(local)); } catch (e) { snap = null; } }
  const k = await deriveKey(AUTO_PASSWORD, VAULT.salt);
  localStorage.setItem('life-ledger-salt', VAULT.salt);
  if (snap) localStorage.setItem(STORE_KEY, JSON.stringify(await encryptPayload(k, snap)));
  cryptoKey = k;   // 之后的 persist() 一律用这把钥匙
}

// ── 解锁屏（兜底，正常情况下不会出现）──
function setupLock(notice) {
  const screen = $('#lockScreen'), form = $('#lockForm'), input = $('#lockPw'), err = $('#lockErr');
  if (!screen) return;
  screen.style.display = 'flex';               // 只有兜底时才显示
  if (!window.isSecureContext) {
    err.textContent = '账本解密需要 HTTPS。127.0.0.1 本机可用，局域网 http:// 地址不行。';
    input.disabled = true;
    return;
  }
  if (notice) err.textContent = notice;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const pw = input.value;
    if (!pw) return;
    err.textContent = '正在解密…';
    form.classList.add('busy');
    try {
      let k;
      try {
        k = await deriveKey(pw, VAULT.salt);
        localImport = await decryptPayload(k, CLOUD_SNAPSHOT);
      } catch (e) { console.warn('云端快照解密失败，用本机账本', e); }
      if (await unlock(pw)) {
        AUTO_PASSWORD = pw;
        try { localStorage.setItem('life-ledger-pw', pw); } catch (e) { }  // 永久记住，以后打开免输
        await switchToPasswordless();
        screen.remove(); afterUnlock();
      }
      else { err.textContent = '密码不对，再试一次。'; input.select(); }
    } catch (e2) {
      err.textContent = '解密失败：' + (e2.message || '未知错误');
    } finally { form.classList.remove('busy'); }
  });
  input.focus();
}

// 解锁成功后的启动流程
// 【已废弃】原 pullOnce 会从 /api 拉服务端数据覆盖本机——有了 LedgerStore 本机账本后这是有害的：
// 会把你的编辑结果改回去。而且目标是能离线独立运行的 App，不依赖后端。
// 现在只在断网恢复/回到前台时把本机数据加密落盘即可。
function afterUnlock() {
  render();
  addEventListener('online', () => $('#sync').textContent = '本机账本 · 已联网');
  addEventListener('offline', () => $('#sync').textContent = '本机账本 · 离线可用');
  $('#sync').textContent = navigator.onLine ? '本机账本 · 已联网' : '本机账本 · 离线可用';
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('./sw.js').catch(() => { });
  installTip();
}

// ── 启动 ──
document.body.insertAdjacentHTML('afterbegin', iconDefs());
startUp();
// ── 安装到手机桌面（PWA 引导：Android/Chrome 一键安装，iOS 给出 Safari 操作指引）──
function installTip() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) return;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  let deferred = null;
  const bar = document.createElement('div');
  bar.className = 'install-bar';
  bar.innerHTML = `<span class="ib-text">${isIOS
    ? '把 Life Ledger 装成 App：点 Safari 底部分享 ⬆️ →「添加到主屏幕」'
    : '把 Life Ledger 装到桌面，像 App 一样全屏使用'}</span>
    ${isIOS ? '' : '<button class="ib-btn" id="installGo">安装</button>'}
    <button class="ib-x" id="installX" aria-label="关闭提示">✕</button>`;
  document.body.appendChild(bar);
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; bar.classList.add('show'); });
  if (isIOS) setTimeout(() => bar.classList.add('show'), 1200);
  bar.addEventListener('click', e => {
    if (e.target.id === 'installGo' && deferred) {
      deferred.prompt();
      deferred.userChoice.finally(() => { deferred = null; bar.classList.remove('show'); });
    }
    if (e.target.id === 'installX') bar.remove();
  });
}
