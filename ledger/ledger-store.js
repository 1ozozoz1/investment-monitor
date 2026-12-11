export const SETTINGS_ID = '00000000-0000-4000-a000-000000000001';
const TYPES = ['record', 'archive', 'settings'];
const clone = value => JSON.parse(JSON.stringify(value));
const validDay = text => { if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false; const [y,m,d] = text.split('-').map(Number), date = new Date(0); date.setUTCFullYear(y,m-1,d); return y > 0 && date.getUTCFullYear() === y && date.getUTCMonth() === m-1 && date.getUTCDate() === d; };
export function checkEntity(type, record) {
  if (!TYPES.includes(type) || !record || !/^[a-f0-9-]{36}$/i.test(record.id)) throw Error('记录标识无效');
  if (typeof record.deleted !== 'boolean') throw Error('记录状态无效');
  if (type === 'record') {
    if (!Number.isSafeInteger(record.cents) || record.cents < 0 || record.cents > 9999999900) throw Error('请填写有效金额');
    if (!record.title?.trim() || record.title.length > 100 || !['expense', 'activity', 'income', 'refund'].includes(record.kind)) throw Error('请填写名称和记录类型');
    if (!['餐饮', '交通', '购物', '居家', '娱乐', '旅行', '学习资料', '其他'].includes(record.category)) throw Error('消费分类无效');
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(record.time) || !validDay(record.time.slice(0,10)) || Number(record.time.slice(11,13))>23 || Number(record.time.slice(14))>59) throw Error('日期无效');
    if (record.kind === 'activity' && (record.cents !== 0 || !Number.isInteger(record.icon) || record.icon < 0 || record.icon > 15)) throw Error('生活事件图标无效');
    for (const field of ['place', 'event', 'trip', 'note']) if (typeof record[field] !== 'string' || record[field].length > (field === 'note' ? 2000 : 100)) throw Error('记录内容过长或格式无效');
    if (!Array.isArray(record.archiveIds) || record.archiveIds.length > 30 || record.archiveIds.some(id => !/^[a-f0-9-]{36}$/i.test(id))) throw Error('档案关联无效');
  }
  if (type === 'archive') {
    if (!record.name?.trim() || record.name.length > 100 || !['place', 'trip', 'event'].includes(record.type)) throw Error('请填写档案名称和类型');
    for (const k of ['startDate', 'endDate']) if (record[k] && !validDay(record[k])) throw Error('档案日期无效');
    if (record.startDate && record.endDate && record.startDate > record.endDate) throw Error('结束日期不能早于开始日期');
    if (!Number.isSafeInteger(record.budgetCents) || record.budgetCents < 0 || record.budgetCents > 9999999900) throw Error('档案预算无效');
  }
  if (type === 'settings' && (record.id !== SETTINGS_ID || !Number.isInteger(record.budgetCents) || record.budgetCents < 1 || record.budgetCents > 9999999900)) throw Error('预算无效');
  return record;
}

export class LedgerStore {
  constructor({ storage, key, transport = null, onChange = () => {}, uuid = () => crypto.randomUUID() }) {
    this.storage = storage; this.key = key; this.transport = transport; this.onChange = onChange; this.uuid = uuid;
    const raw = storage.getItem(key);
    this.state = raw ? JSON.parse(raw) : { schemaVersion: 3, entities: { record: {}, archive: {}, settings: {} }, pending: {}, conflicts: {}, cursor: 0 };
    if (this.state.schemaVersion !== 3 || !this.state.entities || !this.state.pending) throw Error('本机账本格式无法读取，请先导出备份');
    this.status = transport ? 'idle' : 'demo'; this.busy = false; this.error = '';
  }
  commit(next) { this.storage.setItem(this.key, JSON.stringify(next)); this.state = next; this.onChange(this); }
  rows(type, deleted = false) { return Object.values(this.state.entities[type]).filter(r => deleted || !r.deleted); }
  get(type, id) { return this.state.entities[type][id]; }
  queue(type, input) {
    const record = checkEntity(type, clone(input));
    const next = clone(this.state), k = `${type}:${record.id}`, old = next.entities[type][record.id], previous = next.pending[k];
    if (next.conflicts[k]) throw Error('请先处理这条记录的同步冲突');
    record.revision = old?.revision || 0;
    next.entities[type][record.id] = record;
    if (this.transport) next.pending[k] = { entity_type: type, record, base_revision: previous?.base_revision ?? old?.revision ?? 0, op_id: this.uuid() };
    this.commit(next);
    return record;
  }
  resolve(k, choice) {
    const next = clone(this.state), conflict = next.conflicts[k];
    if (!conflict || !next.pending[k]) return;
    const { entity_type: type, record } = next.pending[k];
    if (choice === 'remote') {
      if (conflict.remote) next.entities[type][record.id] = conflict.remote;
      else delete next.entities[type][record.id];
      delete next.pending[k];
    } else {
      next.pending[k].base_revision = conflict.remote?.revision || 0;
      next.pending[k].op_id = this.uuid();
      next.entities[type][record.id].revision = next.pending[k].base_revision;
    }
    delete next.conflicts[k]; this.commit(next);
  }
  async sync() {
    if (!this.transport || this.busy) return;
    this.busy = true; this.status = 'syncing'; this.error = ''; this.onChange(this);
    try {
      // Create archives before sending any records that reference them.
      const operations = Object.entries(this.state.pending).sort((a, b) => (a[1].entity_type === 'archive' ? -1 : 0) - (b[1].entity_type === 'archive' ? -1 : 0));
      for (const [k, operation] of operations) {
        if (this.state.conflicts[k]) continue;
        const result = await this.transport.push(clone(operation));
        const next = clone(this.state), current = next.pending[k];
        if (!current) continue;
        if (result.conflict) next.conflicts[k] = { remote: result.record || null };
        else if (current.op_id === operation.op_id) {
          next.entities[operation.entity_type][operation.record.id] = result.record; delete next.pending[k];
        } else {
          current.base_revision = result.record.revision;
          next.entities[operation.entity_type][operation.record.id].revision = result.record.revision;
        }
        this.commit(next);
      }
      let more = true, pages = 0;
      while (more && ++pages <= 100) {
        const result = await this.transport.pull(this.state.cursor), next = clone(this.state);
        for (const item of result.items) {
          const k = `${item.entity_type}:${item.record.id}`;
          if (!next.pending[k]) next.entities[item.entity_type][item.record.id] = item.record;
          else if (next.conflicts[k]) next.conflicts[k].remote = item.record;
        }
        next.cursor = result.cursor; more = result.hasMore; this.commit(next);
      }
      this.status = Object.keys(this.state.conflicts).length ? 'conflict' : Object.keys(this.state.pending).length ? 'pending' : 'saved';
    } catch (e) { this.status = e.status === 401 || e.status === 403 ? 'auth' : e.status && e.status < 500 ? 'error' : 'offline'; this.error = e.message || '连接失败'; }
    finally { this.busy = false; this.onChange(this); }
  }
  export() { return { ...clone(this.state), exportedAt: new Date().toISOString(), mode: this.transport ? 'cloud' : 'demo' }; }
}

