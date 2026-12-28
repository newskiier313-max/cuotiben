'use strict';
/* 页面切换、同步状态、粘贴和拖放、启动 */
const app = {
  view: null, name: '',
  go(name) { if (location.hash === '#' + name) this.route(); else location.hash = name; },
  route() {
    const name = decodeURIComponent(location.hash.slice(1)) || 'today';
    const key = name.startsWith('q-') ? 'q' : views[name] ? name : 'today';
    this.view?.leave?.();
    if (this.closeToast?.brief) this.closeToast();
    this.view = views[key]; this.key = key; this.arg = key === 'q' ? name.slice(2) : '';
    document.querySelectorAll('nav a').forEach((a) => { const on = a.hash.slice(1) === (key === 'q' ? 'bank' : key === 'review' ? 'today' : key); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    this.render(); scrollTo(0, 0);
  },
  render() {
    if (!this.view) return;
    const root = $('main'), keep = document.activeElement?.id, y = scrollY;
    if (store.phase !== 'ready' && this.key !== 'add') { root.replaceChildren(this.waiting()); return; }
    root.replaceChildren(); root.className = 'v-' + this.key;
    this.view.render(root, this.arg);
    if (keep && !root.contains(document.activeElement)) $(keep)?.focus?.({ preventScroll: true });
    scrollTo(0, y);
  },
  waiting() {
    return h('div', { class: 'wrap narrow' }, store.phase === 'none'
      ? [h('h1', null, '这个浏览器存不了错题'), h('p', null, '错题要存在浏览器里。如果开着无痕模式，换普通窗口再打开。')]
      : h('p', { class: 'mute' }, store.note || '正在取你的错题…'));
  },
  rerender(key) { if (this.key === key) this.render(); },
  /** 数据变了：能局部更新的就局部更新，正在打字时不重画。 */
  refresh() {
    if (!this.view) return;
    if (this.shownPhase !== store.phase) { this.shownPhase = store.phase; this.render(); return; }
    if (store.phase !== 'ready') { if (this.key !== 'add') this.render(); return; }
    if (this.view.update) this.view.update();
    else if (!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) this.render();
  },
  jobs() { if (this.key === 'add') views.add.jobs(); this.sync(); },
  sync() {
    const el = $('sync'), n = cap.active(), saving = store.dirty.size + store.busy.size, inbox = store.inbox().length, due = store.due().length;
    const text = store.note || (n ? `${n} 份等你贴回答` : saving ? '正在存' : store.confirmed ? '备份' : '');
    el.textContent = text; el.className = store.note ? 'bad' : n || saving ? 'busy' : '';
    el.disabled = store.phase !== 'ready'; el.title = store.failed.size ? '点一下重新保存' : n ? '去贴回答' : '备份和恢复';
    $('n-today').textContent = due || ''; $('n-bank').textContent = inbox || '';
  },
  removeItem(id) {
    const it = store.get(id);
    if (!it) return;
    const pics = store.assetsOf(it), inbox = store.inbox().filter((x) => x.id !== id);
    store.remove(id);
    let back = false;
    this.go(it.status === 'inbox' && inbox.length ? 'q-' + inbox[0].id : 'bank');
    this.toast('删掉了', '撤销', () => { back = true; store.put(it); this.go('q-' + id); }, () => { if (!back) store.dropAssets(pics); });
  },
  toast(text, action, fn, gone) {
    this.closeToast?.();
    const t = h('div', { class: 'toast', role: 'status' }, h('span', null, text), action && btn(action, () => { fn(); close(); }));
    const close = () => { clearTimeout(timer); t.remove(); if (this.closeToast === close) this.closeToast = null; gone?.(); gone = null; };
    const timer = setTimeout(close, action ? 8000 : 3000);
    close.brief = !action;
    this.closeToast = close; document.body.append(t);
  },
};

// 在任何页面都能粘贴或拖入图片、PDF
const filesFrom = (dt) => [...(dt?.files || [])].filter((f) => f.type.startsWith('image/') || f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
addEventListener('paste', (e) => {
  const fs = filesFrom(e.clipboardData), text = e.clipboardData?.getData('text') || '';
  // 没点输入框就贴回答，也认得
  if (!fs.length && /<question[\s>]/.test(text) && !/INPUT|TEXTAREA/.test(e.target.tagName) && cap.active()) {
    e.preventDefault();
    const j = cap.jobs.find((x) => x.state === 'ask'); j.reply = text; j.error = '';
    j.take(text).catch((x) => { j.error = x?.say || errorText(x); }).finally(() => { app.go('add'); app.sync(); });
    return;
  }
  if (!fs.length) return;
  e.preventDefault(); if (app.key !== 'add') app.go('add');
  cap.addFiles(fs);
});
let dragDepth = 0;
const dragging = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', (e) => { if (dragging(e)) { dragDepth++; document.body.classList.add('dragging'); } });
addEventListener('dragleave', (e) => { if (dragging(e) && --dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
addEventListener('dragover', (e) => { if (dragging(e)) e.preventDefault(); });
addEventListener('drop', (e) => { dragDepth = 0; document.body.classList.remove('dragging'); if (!dragging(e)) return; e.preventDefault(); if (app.key !== 'add') app.go('add'); cap.addFiles(e.dataTransfer.files); });
addEventListener('keydown', (e) => { if (app.key === 'review' && !document.querySelector('dialog[open]')) review.key(e); });
addEventListener('hashchange', () => app.route());
$('sync').addEventListener('click', () => { if (store.failed.size) store.retry(); else if (cap.active()) app.go('add'); else backup.open(); });
// 还有没收的图或没贴回答的，关页面前提醒一下
addEventListener('beforeunload', (e) => { if (cap.files.length || cap.active() || store.dirty.size + store.busy.size) e.preventDefault(); });

// 页面开着过了零点：重新算今天要做的
let lastDay = today();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { app.view?.leave && app.key === 'q' && app.view.leave(); } else if (today() !== lastDay) { lastDay = today(); app.refresh(); app.sync(); } });

app.route(); store.connect();
// 请浏览器别在空间紧张时自动清掉错题
navigator.storage?.persist?.().catch(() => {});
// 走到这里说明脚本都齐了
if (typeof exchange === 'function' && typeof review === 'object') try { sessionStorage.removeItem('retry'); } catch {}
