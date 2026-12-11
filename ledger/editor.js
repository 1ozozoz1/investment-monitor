// 编辑器层：把 LedgerStore 的能力接到新界面上
// 【重要改动】原 mobile.js 里有 setInterval(sync, 15000)，每 15 秒全量轮询——这正是最初"非常缓慢"的同类病根。
// 这里改为：仅在用户点同步 / 回到前台 / 网络恢复时同步，不做定时轰炸。
import { LedgerStore, SETTINGS_ID } from './ledger-store.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stamp = date => `${date}T${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;

// 真实历史记录没有 kind / archiveIds 字段，旧校验器会拒绝。补默认值，不动任何真实数据。
export function normalizeRecord(r) {
  return {
    ...r,
    kind: ['activity', 'income', 'refund'].includes(r.kind) ? r.kind : 'expense',
    archiveIds: Array.isArray(r.archiveIds) ? r.archiveIds : [],
    deleted: !!r.deleted,
  };
}

// ── 加密存储适配器 ──
// LedgerStore 只认 storage.getItem/setItem（同步调用），而 WebCrypto 是异步的。
// 解法：内存里留明文，后台异步加密落盘；本机永远只存密文。
export function createSecureStorage({ schedule }) {
  let raw = null;
  return {
    adopt(v) { raw = v; },                      // 灌入已解密的明文（解锁后调用一次）
    getItem() { return raw; },                  // 同步读：LedgerStore 构造时会立刻调用
    setItem(_k, v) { raw = v; schedule(v); },   // 写内存 + 通知外层异步加密落盘
    removeItem() { raw = null; },
    snapshot() { return raw; },
  };
}

export function mountEditor({ storageKey, storage, rawInitial, onChange, getDate }) {
  let store = null;

  if (rawInitial) {
    // 首次：把 42 条真实记录灌成 LedgerStore 的状态结构
    const entities = { record: {}, archive: {}, settings: {} };
    for (const r of rawInitial) entities.record[r.id] = normalizeRecord(r);
    const next = { schemaVersion: 3, entities, pending: {}, conflicts: {}, cursor: 0 };
    storage.setItem(storageKey, JSON.stringify(next));
  }

  store = new LedgerStore({
    storage, key: storageKey, transport: null, uuid: () => crypto.randomUUID(),
    onChange: s => { push(s); },
  });
  store.status = 'local';

  function push(s) {
    onChange({
      records: Object.fromEntries(s.rows('record', true).map(r => [r.id, r])),
      archives: s.rows('archive'),
      budget: (s.get('settings', SETTINGS_ID)?.budgetCents ?? 10000) / 100,
      pending: s.state.pending,
    });
  }

  function showError(msg) { const el = $('#editError'); if (el) el.textContent = msg; }
  function ensure() { if (!store) throw Error('账本尚未就绪'); return store; }

  // ── 记录编辑 ──
  function openRecord(id) {
    const s = ensure(), r = id ? s.get('record', id) : null, form = $('#recordForm');
    form.reset(); $('#recordError').textContent = '';
    form.elements.id.value = r?.id || '';
    for (const k of ['title', 'place', 'event', 'trip', 'note']) form.elements[k].value = r?.[k] || '';
    form.elements.time.value = r?.time || stamp(getDate());
    form.elements.timeUnknown.checked = r?.timeKnown === false;
    form.elements.kind.value = r?.kind || 'expense';
    form.elements.category.value = r?.category || '餐饮';
    form.elements.amount.value = r ? (r.cents / 100).toFixed(2) : '';
    form.elements.icon.value = r?.icon ?? 0;
    const archives = s.rows('archive');
    $('#archiveChoices').innerHTML = archives.length
      ? archives.map(a => `<label class="check"><input type="checkbox" name="archiveIds" value="${a.id}" ${(r?.archiveIds || []).includes(a.id) ? 'checked' : ''}><span>${esc(a.name)}</span></label>`).join('')
      : '<p class="muted">还没有档案。可先在 Archives 页新建。</p>';
    $('#recordDelete').hidden = !r;
    updateKind();
    $('#recordEditor').showModal();
  }

  function updateKind() {
    const f = $('#recordForm').elements, isAct = f.kind.value === 'activity';
    $('#recordAmount').hidden = isAct; $('#recordIcon').hidden = !isAct;
    f.amount.required = !isAct;
  }

  function save(type, obj) {
    const s = ensure(); s.queue(type, obj);
    push(s);
  }

  $('#recordForm').elements.kind.onchange = updateKind;
  $('#recordForm').onsubmit = e => {
    e.preventDefault();
    const f = e.target.elements;
    try {
      const old = f.id.value ? store.get('record', f.id.value) : null;
      const rec = {
        ...old,
        id: old?.id || crypto.randomUUID(),
        kind: f.kind.value,
        cents: f.kind.value === 'activity' ? 0 : Math.round(Number(f.amount.value) * 100),
        category: f.category.value,
        icon: f.kind.value === 'activity' ? Number(f.icon.value) : null,
        time: f.time.value,
        timeKnown: !f.timeUnknown.checked,
        deleted: false,
        archiveIds: new FormData(e.target).getAll('archiveIds'),
      };
      for (const k of ['title', 'place', 'event', 'trip', 'note']) rec[k] = f[k].value.trim();
      save('record', rec);
      $('#recordEditor').close();
    } catch (err) { $('#recordError').textContent = err.message; }
  };

  $('#recordDelete').onclick = () => {
    const r = store.get('record', $('#recordForm').elements.id.value);
    try { save('record', { ...r, deleted: true }); $('#recordEditor').close(); }
    catch (err) { $('#recordError').textContent = err.message; }
  };

  // ── 档案编辑 ──
  function openArchive(id) {
    const s = ensure(), a = id ? s.get('archive', id) : null, form = $('#archiveForm');
    form.reset();
    for (const k of ['id', 'name', 'startDate', 'endDate']) form.elements[k].value = a?.[k] || '';
    form.elements.type.value = a?.type || 'trip';
    form.elements.budget.value = (a?.budgetCents || 0) / 100;
    $('#archiveDelete').hidden = !a;
    $('#archiveError').textContent = '';
    $('#archiveEditor').showModal();
  }

  $('#archiveForm').onsubmit = e => {
    e.preventDefault();
    const f = e.target.elements;
    try {
      save('archive', {
        id: f.id.value || crypto.randomUUID(),
        name: f.name.value.trim(),
        type: f.type.value,
        startDate: f.startDate.value,
        endDate: f.endDate.value,
        budgetCents: Math.round(Number(f.budget.value || 0) * 100),
        deleted: false,
      });
      $('#archiveEditor').close();
    } catch (err) { $('#archiveError').textContent = err.message; }
  };

  $('#archiveDelete').onclick = () => {
    const a = store.get('archive', $('#archiveForm').elements.id.value);
    try { save('archive', { ...a, deleted: true }); $('#archiveEditor').close(); }
    catch (err) { $('#archiveError').textContent = err.message; }
  };

  // ── 回收站 ──
  function showRecycle() {
    const rows = ensure().rows('record', true).filter(r => r.deleted);
    $('#recycleItems').innerHTML = rows.length
      ? rows.map(r => `<div class="recycle-item"><span>${esc(r.title)} · ¥${(r.cents / 100).toFixed(2)}</span><button data-act="restore-record" data-id="${r.id}">恢复</button></div>`).join('')
      : '<p class="muted">回收站是空的。</p>';
    if (!$('#recycleEditor').open) $('#recycleEditor').showModal();
  }

  push(store);
  return {
    newRecord: () => openRecord(null),
    editRecord: id => openRecord(id),
    newArchive: () => openArchive(null),
    editArchive: id => openArchive(id),
    showRecycle,
    restoreRecord: id => { save('record', { ...store.get('record', id), deleted: false }); showRecycle(); },
    saveBudget: v => save('settings', { id: SETTINGS_ID, budgetCents: Math.round(v * 100), deleted: false }),
    getStore: () => store,
    exportData: () => store.export(),
  };
}
