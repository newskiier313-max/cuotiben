'use strict';
/* 今天、录入、单题、错题库 */
const views = {};

// ==================== 今天 ====================
views.today = {
  render(root) {
    const items = store.all();
    if (!items.length) { this.empty(root); backup.note(root); return; }
    const due = store.due(), inbox = store.inbox();
    const active = items.filter((x) => x.status === 'active');
    const next = active.map((x) => x.due).filter((d) => d > today()).sort()[0];
    const bySubject = SUBJECTS.map((s) => [s.name, due.filter((x) => x.subject === s.id).length]).filter((x) => x[1]);

    const say = due.length
      ? [h('h1', null, h('b', null, String(due.length)), ' 题今天要重做'), h('p', null, bySubject.map(([n, c]) => `${n} ${c}`).join('，')),
        btn('开始重做', () => review.start(due.map((x) => x.id)), 'paper-btn')]
      : [h('h1', null, active.length || items.some((x) => x.status === 'mastered') ? '今天没有要重做的题' : '写完错因，就开始排复习'),
        h('p', null, next ? `下一批在${fromNow(next)}，${active.filter((x) => x.due === next).length} 题。` : inbox.length ? `有 ${inbox.length} 题在等你写错因。` : '每一题都过关了。'),
        btn(inbox.length ? '去写错因' : '录入新错题', () => app.go(inbox.length ? 'q-' + inbox[0].id : 'add'), 'paper-btn')];
    const top = due[0] || inbox[0] || active.sort((a, b) => a.updatedAt < b.updatedAt ? 1 : -1)[0] || items[0];
    root.append(h('section', { class: 'hero ' + (due.length ? 'red' : 'blue') }, h('div', { class: 'wrap' },
      h('div', { class: 'say' }, say),
      h('div', { class: 'stack', 'data-n': String(Math.min(3, due.length || 1)) }, h('div', { class: 'peek', inert: true }, h('p', { class: 'from' }, `${subjectOf(top.subject).name} · ${topicName(top)}`), sheet({ ...top, figures: top.figures.slice(0, 1) }))))));

    root.append(h('div', { class: 'wrap two' },
      h('section', null, h('h2', null, inbox.length ? `${inbox.length} 题待写错因` : '待写错因'),
        inbox.length ? h('ul', { class: 'rows' }, inbox.slice(0, 6).map(row)) : h('p', { class: 'mute' }, '都写完了。录入新题后，会先放在这里等你写错因。'),
        inbox.length > 6 && btn(`看全部 ${inbox.length} 题`, () => { views.bank.f = { ...views.bank.blank, state: 'inbox' }; app.go('bank'); }, 'link')),
      h('section', null, h('h2', null, '接下来 7 天'), active.length ? this.week(active) : h('p', { class: 'mute' }, '写好错因的题会排在这里，每天该重做几题一眼能看到。'))));
    backup.note(root);
  },
  week(active) {
    const days = Array.from({ length: 7 }, (_, i) => addDays(today(), i));
    const n = days.map((d, i) => active.filter((x) => (i ? x.due === d : x.due <= d)).length);
    const max = Math.max(4, ...n);
    return h('ol', { class: 'week' }, days.map((d, i) => h('li', { title: `${niceDay(d)}：${n[i]} 题` },
      h('span', { class: 'num' }, n[i] || ''), h('i', { class: i ? '' : 'now', style: `height:${n[i] ? Math.max(6, n[i] / max * 100) : 0}%` }),
      h('small', null, i ? WEEK[parseDay(d).getDay()] : '今天'))));
  },
  empty(root) {
    root.append(h('section', { class: 'hero red' }, h('div', { class: 'wrap' },
      h('div', { class: 'say' }, h('h1', null, '先收第一道错题'), h('p', null, '贴一张截图，或者放一份做过的 PDF，用红笔把错的题标出来。'),
        h('p', { class: 'btns' }, pickButton('选图片或 PDF', 'paper-btn'), btn('去录入页', () => app.go('add'), 'ghost'))),
      h('div', { class: 'stack', 'data-n': '3' }, h('div', { class: 'peek demo', inert: true },
        h('p', { class: 'from' }, '示例，不会存进错题本'),
        sheet({ stem: 'Which expression is equivalent to \\((x-3)^2\\)?', my: 'A', answer: 'C', choices: [
          { label: 'A', text: '\\(x^2 - 9\\)' }, { label: 'B', text: '\\(x^2 + 9\\)' }, { label: 'C', text: '\\(x^2 - 6x + 9\\)' }, { label: 'D', text: '\\(x^2 - 3x + 9\\)' }] }, { reveal: true }),
        h('p', { class: 'hand' }, '直接把两项分别平方，漏了中间的 −6x'))))),
    h('ol', { class: 'wrap steps' },
      h('li', null, h('b', null, '贴图'), '把图和提示词发给 ChatGPT，再把回答贴回来，题目就填好了'),
      h('li', null, h('b', null, '写错因'), '自己写一句为什么错，也可以再请 ChatGPT 看错在哪一步'),
      h('li', null, h('b', null, '重做原题'), '隔 1、3、7、21 天各来一次，四次都对才算过关')));
  },
};

/** 列表里显示什么：没有题目时显示材料 */
const headline = (it) => it.stem || it.passage;

/** 列表里的一行 */
function row(it) {
  return h('li', null, h('a', { href: '#q-' + it.id, class: 'row' },
    h('span', { class: 'what' }, it.stem || it.passage ? lineText(headline(it), 'stemline') : h('span', { class: 'stemline mute' }, '只有原图，题面还没填'),
      h('small', null, `${subjectOf(it.subject).name} · ${it.point || topicName(it)}`, it.reason ? h('span', { class: 'hand' }, it.reason) : null)),
    h('span', { class: 'end' }, it.status === 'inbox' ? h('small', null, placeText(it)) : [boxes(it), h('small', { class: it.status === 'active' && it.due <= today() ? 'late' : '' }, stateText(it))])));
}
function pickButton(text, cls) {
  const input = h('input', { type: 'file', multiple: true, accept: 'image/png,image/jpeg,image/webp,application/pdf', hidden: true, 'aria-label': text,
    onchange: () => { const fs = [...input.files]; input.value = ''; app.go('add'); cap.addFiles(fs); } });
  return h('span', { class: 'pick' }, input, btn(text, () => input.click(), cls));
}

// ==================== 录入 ====================
views.add = {
  render(root) {
    const has = cap.files.length;
    const wrap = h('div', { class: 'wrap narrow' }, h('h1', null, '录入错题'));
    root.append(wrap);
    this.jobBox = h('div'); wrap.append(this.jobBox); this.jobs();
    wrap.append(h('div', { class: 'drop' + (has ? ' slim' : '') },
      !has && h('div', { class: 'dropmark' }, cross()),
      h('p', null, cap.loading ? '正在打开…' : has ? '还可以继续贴' : matchMedia('(pointer: coarse)').matches ? '从相册选截图，或者选一份 PDF' : h('span', null, '在这里按 ', h('kbd', null, /Mac/.test(navigator.platform) ? '⌘V' : 'Ctrl+V'), ' 粘贴截图，或把图片、PDF 拖进来')),
      !has && !matchMedia('(pointer: coarse)').matches && h('p', { class: 'mute' }, /Mac/.test(navigator.platform) ? '截图：按 ⌃⇧⌘4 框选题目，会直接进剪贴板' : /Win/.test(navigator.platform) ? '截图：按 Win+Shift+S 框选题目，会直接进剪贴板' : null),
      pickButton('选图片或 PDF', has ? '' : 'main')));
    if (cap.notice) wrap.append(h('p', { class: 'note' }, cap.notice));
    cap.files.forEach((f, i) => wrap.append(this.file(f, i)));
    this.bar = h('div', { class: 'bar' });
    if (has) { wrap.append(this.bar); this.foot(); }
    this.watch(root);
  },
  file(f, i) {
    const box = h('section', { class: 'file', id: 'f-' + f.id });
    const role = (r, t) => btn(t, () => { f.role = r; app.rerender('add'); }, f.role === r ? 'on' : '', { 'aria-pressed': String(f.role === r) });
    const joinable = f.kind === 'image' && f.role === 'q' && cap.files.slice(0, i).some((x) => x.kind === 'image' && x.role === 'q');
    box.append(h('header', null, h('h2', null, f.name), h('div', { class: 'seg' }, role('q', '题目'), role('a', '答案')),
      btn('移除', () => { cap.drop(f.id); app.rerender('add'); }, 'link')));
    if (f.role === 'a') { box.append(h('p', { class: 'mute' }, f.kind === 'pdf' ? `${f.pages.length} 页，会用来查正确答案。` : '会用来查正确答案。')); return box; }
    if (f.kind === 'pdf') {
      const input = h('input', { id: 'num-' + f.id, type: 'text', inputmode: 'numeric', placeholder: '3, 7, 12', value: f.numbers, oninput: (e) => { f.numbers = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') mark(); } });
      const mark = () => { const p = cap.markNumbers(f); app.rerender('add'); if (p) $(`p-${f.id}-${p.i}`)?.scrollIntoView({ block: 'center' }); };
      box.append(h('div', { class: 'numbers' }, h('label', { for: 'num-' + f.id }, '做错的题号'), input, btn('标出来', mark)),
        h('p', { class: f.note ? 'note' : 'mute' }, f.note || (f.scanned ? '这份是扫描件，直接在做错的题上点一下，打个红叉。' : '也可以直接在做错的题上点一下，打个红叉。再点一次去掉。')));
    } else {
      box.append(h('p', { class: 'mute' }, f.join && joinable ? '和上一张合起来读。' : '不标就收整张图里的题。只要其中几题，就在题目上点一下。'));
      if (joinable) box.append(h('label', { class: 'check' }, h('input', { id: 'join-' + f.id, type: 'checkbox', ...(f.join && { checked: true }), onchange: (e) => { f.join = e.target.checked; app.rerender('add'); } }), '接着上一张，是同一道题'));
    }
    f.pages.forEach((p) => box.append(this.page(f, p)));
    return box;
  },
  page(f, p) {
    const pins = h('div', { class: 'pins' });
    const paint = () => { pins.replaceChildren(...p.marks.map((m) => h('span', { class: 'pin', style: `left:${m.x * 100}%;top:${m.y * 100}%` }, cross()))); this.foot(); };
    const pic = h('div', { class: 'page mark' + (p.isKey ? ' off' : ''), id: `p-${f.id}-${p.i}`, style: `aspect-ratio:${p.w}/${p.h}`, role: 'button', tabindex: '-1', 'aria-label': `第 ${p.i} 页，点做错的题`,
      onclick: (e) => {
        if (p.isKey || p.all) return;
        const r = pic.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        const near = p.marks.find((m) => Math.hypot((m.x - x) * r.width, (m.y - y) * r.height) < 22);
        if (near) p.marks = p.marks.filter((m) => m !== near); else p.marks.push({ id: uid(), x, y });
        paint();
      } }, p.url ? h('img', { src: p.url, alt: '' }) : null, pins);
    pic._page = p; p.el = pic;
    paint();
    if (f.kind === 'image') return pic;
    const flag = (key, text) => h('label', { class: 'check' }, h('input', { id: `${key}-${f.id}-${p.i}`, type: 'checkbox', ...(p[key] && { checked: true }), onchange: (e) => { p[key] = e.target.checked; if (p[key]) p[key === 'all' ? 'isKey' : 'all'] = false; app.rerender('add'); } }), text);
    return h('div', { class: 'sheetpage' }, h('div', { class: 'pagehead' }, h('b', null, `第 ${p.i} 页`), flag('all', '整页都收'), flag('isKey', '这页是答案')), pic);
  },
  /** 滚到哪页才画哪页，长 PDF 也不卡。 */
  watch(root) {
    this.seen?.disconnect();
    this.seen = new IntersectionObserver((es) => es.forEach(async (e) => {
      if (!e.isIntersecting) return;
      this.seen.unobserve(e.target);
      const p = e.target._page;
      p.view ||= drawPage(p, 1700);
      const c = await p.view.catch(() => null);
      if (!c) return;
      if (e.target.isConnected) e.target.prepend(c);
      // 只留最近看过的十几页，免得占太多内存
      this.live = [...(this.live || []).filter((x) => x !== p), p];
      while (this.live.length > 14) { const old = this.live.shift(); old.view = null; old.el.querySelector('canvas')?.remove(); if (old.el.isConnected) this.seen.observe(old.el); }
    }), { rootMargin: '900px' });
    root.querySelectorAll('.page.mark').forEach((el) => { if (el._page.page) this.seen.observe(el); });
  },
  foot() {
    if (!this.bar) return;
    const units = cap.plan();
    const marks = cap.questions().flatMap((f) => f.pages).reduce((n, p) => n + p.marks.length, 0);
    const whole = units.filter((u) => u.all || (u.image && !(u.pages.length === 1 && u.pages[0].p.marks.length))).length;
    const text = units.length ? '要收 ' + [marks && `${marks} 道标出来的题`, whole && `${whole} 张整页`].filter(Boolean).join('，外加 ') : '先在 PDF 上标出做错的题';
    const sel = this.sel ||= h('select', { id: 'hint', 'aria-label': '科目', onchange: (e) => { cap.hint = e.target.value; } }, h('option', { value: '' }, '科目让 ChatGPT 判断'), SUBJECTS.slice(0, -1).map((s) => h('option', { value: s.id }, s.name)));
    this.bar.replaceChildren(h('span', null, text), sel, btn('下一步', () => { cap.start(); scrollTo(0, 0); }, 'main', { disabled: !units.length }));
  },
  jobs() {
    if (!this.jobBox || this.jobBox.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA') return;
    const jobs = cap.jobs, inbox = store.inbox(), done = jobs.filter((j) => j.state === 'done'), found = done.reduce((n, j) => n + j.found, 0);
    const open = jobs.filter((j) => j.state !== 'done');
    this.jobBox.replaceChildren(...[
      done.length ? h('section', { class: 'jobs', 'aria-live': 'polite' },
        h('header', null, h('h2', null, `收进来 ${found} 题`),
          inbox.length ? btn('去写错因', () => app.go('q-' + (inbox.find((x) => done.some((j) => j.ids?.includes(x.id))) || inbox[0]).id), open.length ? '' : 'main') : null,
          btn('清掉', () => { cap.jobs = open; this.jobs(); }, 'link')),
        h('ul', null, done.map((j) => h('li', null, h('span', null, j.label), h('span', null, `${j.found} 题${j.error ? '。' + j.error : ''}`))))) : null,
      ...open.map((j) => h('section', { class: 'jobs' }, h('header', null, h('h2', null, j.state === 'prep' ? '正在准备图…' : j.label),
        j.state === 'ask' && btn('不收了', () => { cap.jobs = cap.jobs.filter((x) => x !== j); freeJob(j); this.jobs(); app.sync(); }, 'link')),
      j.state === 'ask' && exchange(j, { onDone: () => { document.activeElement?.blur(); this.jobs(); app.sync(); scrollTo(0, 0); }, more: btn('不用 ChatGPT，自己填', () => keepImageOnly(j).catch((e) => app.toast(errorText(e))), 'link') }))),
    ].filter(Boolean));
  },
  update() { this.jobs(); },
};

// ==================== 单题 ====================
views.q = {
  render(root, id) {
    const it = store.get(id);
    if (!it) { root.append(h('div', { class: 'wrap narrow' }, h('h1', null, store.phase === 'loading' ? '正在取这道题…' : '这道题不在了'), btn('回错题库', () => app.go('bank')))); this.id = null; return; }
    this.id = id; this.editing = !it.stem && !it.passage;
    this.slot = Object.fromEntries(['top', 'sheet', 'ans', 'save', 'ai', 'meta', 'log'].map((k) => [k, h('div', { class: 's-' + k })]));
    const S = this.slot;
    this.reason = h('textarea', { id: 'reason', class: 'hand', rows: '3', placeholder: '比如：移项的时候忘了变号', value: it.reason, oninput: () => { this.draft(); this.fillSave(); } });
    root.append(h('div', { class: 'wrap' }, S.top, h('div', { class: 'two detail' },
      h('div', null, S.sheet, S.ans),
      h('div', null, h('section', { class: 'why' }, h('label', { for: 'reason' }, '为什么错'), this.reason, S.save), S.ai, S.meta, S.log))));
    this.fill();
  },
  leave() { clearTimeout(this.timer); this.keep(); this.flush(); },
  draft() { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 700); },
  flush() { const it = store.get(this.id); if (it && this.reason && this.reason.value.trim() !== it.reason) store.patch(this.id, { reason: this.reason.value.trim() }); },
  update() {
    const it = store.get(this.id);
    if (!this.id) return app.render();
    if (!it) return;
    if (document.activeElement !== this.reason && this.reason.value.trim() !== it.reason) this.reason.value = it.reason;
    this.fill();
  },
  fill() {
    const it = store.get(this.id), S = this.slot, busy = document.activeElement;
    if (!it) return;
    for (const k of ['top', 'sheet', 'ans', 'save', 'ai', 'meta', 'log']) {
      if (S[k].contains(busy) && /INPUT|TEXTAREA|SELECT/.test(busy.tagName)) continue;
      if (k === 'sheet' && this.editing && S.sheet.childNodes.length && this.drawnEdit) continue;
      this[k](S[k], it);
    }
  },
  fillSave() { this.save(this.slot.save, store.get(this.id)); },
  set(part) { store.patch(this.id, part); this.fill(); },

  top(el, it) {
    const inbox = store.inbox(), at = inbox.findIndex((x) => x.id === it.id);
    el.replaceChildren(h('div', { class: 'crumb' },
      h('span', null, it.status === 'inbox' ? `待写错因 ${at + 1} / ${inbox.length}` : [boxes(it), ' ', stateText(it)]),
      h('span', { class: 'mute' }, placeText(it)),
      h('span', { class: 'btns' }, it.imgs.length ? btn('看原图', () => showOriginal(it)) : null,
        btn(this.editing ? '改好了' : '改题面', () => { this.keep(); this.editing = !this.editing; this.drawnEdit = false; this.fill(); }),
        btn('删除', () => app.removeItem(it.id), 'danger'))));
  },
  sheet(el, it) {
    if (this.editing) { this.drawnEdit = true; el.replaceChildren(this.editor(it)); return; }
    const notes = it.unsure?.length ? h('div', { class: 'note' }, h('b', null, '对照原图看一眼'), h('ul', null, it.unsure.map((u) => h('li', null, u))),
      btn('没问题了', () => this.set({ unsure: [], passage: settle(it.passage), stem: settle(it.stem), choices: it.choices.map((c) => ({ ...c, text: settle(c.text) })) }))) : '';
    el.replaceChildren(notes, sheet(it, { reveal: true }));
  },
  editor(it) {
    const text = (key, label, rows) => h('label', { class: 'field' }, label, h('textarea', { id: 'e-' + key, rows, value: it[key], oninput: (e) => this.later({ [key]: e.target.value }) }));
    const list = h('div', { class: 'echoices' });
    const now = () => store.get(this.id);
    const drawChoices = () => list.replaceChildren(...now().choices.map((c, i) => h('div', null, h('b', null, c.label),
      h('input', { id: 'e-c' + i, type: 'text', 'aria-label': '选项 ' + c.label, value: c.text, oninput: (e) => { const cs = clone(now().choices); cs[i].text = e.target.value; this.later({ choices: cs }); } }),
      btn('去掉', () => { this.keep(); store.patch(this.id, { choices: now().choices.filter((_, k) => k !== i).map((x, k) => ({ ...x, label: 'ABCDEFGH'[k] })) }); drawChoices(); }, 'link'))),
    now().choices.length < 8 ? btn('加一个选项', () => { this.keep(); const cs = [...now().choices, { label: 'ABCDEFGH'[now().choices.length], text: '' }]; store.patch(this.id, { choices: cs, ...(now().kind === 'free' && { kind: 'choice' }) }); drawChoices(); this.ans(this.slot.ans, now()); }) : '');
    drawChoices();
    const figs = h('div', { class: 'efigs' });
    const drawFigs = () => figs.replaceChildren(...now().figures.map((f, i) => h('figure', null, h('img', { src: store.url(f.asset), alt: '', width: f.w, height: f.h }),
      h('figcaption', null, btn('重新框选', () => cropFigure(now(), (n) => { const old = now().figures[i]; store.patch(this.id, { figures: now().figures.map((x, k) => (k === i ? n : x)) }); store.dropAssets([old.asset]); drawFigs(); })),
        btn('去掉', () => { const old = now().figures[i]; store.patch(this.id, { figures: now().figures.filter((_, k) => k !== i) }); store.dropAssets([old.asset]); drawFigs(); }, 'link')))),
    now().imgs.length ? btn('从原图框一张图', () => cropFigure(now(), (n) => { store.patch(this.id, { figures: [...now().figures, n] }); drawFigs(); })) : '');
    drawFigs();
    return h('div', { class: 'editor' }, h('p', { class: 'mute' }, '公式写在 \\( 和 \\) 之间，比如 \\(x^2\\)。下划线用 <u>…</u>。'),
      text('passage', '材料', 5), text('stem', '题目', 4), figs, list,
      h('label', { class: 'check' }, h('input', { id: 'e-shuffle', type: 'checkbox', ...(it.shuffle && { checked: true }), onchange: (e) => store.patch(this.id, { shuffle: e.target.checked }) }), '重做时打乱选项顺序'));
  },
  later(part) { this.hold = { ...this.hold, ...part }; clearTimeout(this.etimer); this.etimer = setTimeout(() => this.keep(), 500); },
  keep() { clearTimeout(this.etimer); if (this.hold && this.id) store.patch(this.id, this.hold); this.hold = null; },
  ans(el, it) {
    const pick = (key, label) => {
      if (it.choices.length && it.kind !== 'fill' && it.kind !== 'free') return h('div', { class: 'pickrow' }, h('span', null, label), h('div', { class: 'seg' }, it.choices.map((c) => {
        const on = it[key].includes(c.label);
        return btn(c.label, () => {
          const v = it.kind === 'multi' ? (on ? it[key].replace(c.label, '') : [...it[key], c.label].sort().join('')) : on ? '' : c.label;
          this.set({ [key]: v, ...(key === 'answer' && { answerFrom: v ? 'user' : '' }) });
        }, on ? 'on ' + key : '', { 'aria-pressed': String(on) });
      })));
      return h('label', { class: 'pickrow' }, h('span', null, label), h('input', { id: 'a-' + key, type: 'text', value: it[key], onchange: (e) => this.set({ [key]: e.target.value.trim(), ...(key === 'answer' && { answerFrom: e.target.value.trim() ? 'user' : '' }) }) }));
    };
    const flag = it.answer && it.answerFrom === 'ai' ? h('div', { class: 'note' }, h('b', null, 'AI 答案，待核对'), h('p', null, `材料里没有答案，这是 ChatGPT 算的${it.answerSure === false ? '，它自己也没把握' : ''}。`), btn('核对过了', () => this.set({ answerFrom: 'user' })))
      : !it.answer ? h('div', { class: 'note' }, h('p', null, '还没有正确答案。没有答案也能存，重做时由你自己判对错。')) : null;
    el.replaceChildren(h('section', { class: 'answers' }, pick('my', '你当时的答案'), pick('answer', '正确答案'), flag,
      it.ai?.disagree && it.answerFrom !== 'ai' ? h('div', { class: 'note' }, h('p', null, 'ChatGPT 自己算出来的和这个答案不一样，检查一下有没有记错。'), btn('答案没错', () => this.set({ ai: { ...it.ai, disagree: false } }))) : null,
      it.solution ? h('details', { open: it.status !== 'inbox' }, h('summary', null, it.solutionFrom === 'material' ? '解析' : 'ChatGPT 的解析'), richText(it.solution)) : null));
  },
  save(el, it) {
    const text = this.reason.value.trim();
    const kind = h('label', { class: 'pickrow' }, h('span', null, '错误类型'), h('select', { id: 'err-kind', onchange: (e) => this.set({ ai: { ...it.ai, kind: e.target.value } }) }, ['', ...ERROR_KINDS].map((k) => h('option', { value: k, selected: k === (it.ai?.kind || '') }, k || '可以不选'))));
    if (it.status === 'inbox') {
      el.replaceChildren(kind, h('div', { class: 'btns' }, btn('存进错题本', () => this.commit(), 'main', { disabled: !text }),
        store.inbox().length > 1 ? btn('先跳过', () => { const q = store.inbox(), i = q.findIndex((x) => x.id === it.id); app.go('q-' + q[(i + 1) % q.length].id); }, 'link') : null),
      h('p', { class: 'mute' }, text ? '存好后明天第一次重做。' : '写一句自己的话，才能存进错题本。'));
    } else el.replaceChildren(kind);
  },
  commit() {
    clearTimeout(this.timer); this.keep();
    const it = store.get(this.id), reason = this.reason.value.trim();
    if (!reason) return;
    store.put({ ...it, reason, status: 'active', step: 0, due: addDays(today(), GAPS[0]), savedOn: today(), unsure: [], passage: settle(it.passage), stem: settle(it.stem), choices: it.choices.map((c) => ({ ...c, text: settle(c.text) })) });
    const next = store.inbox()[0];
    if (next) { app.go('q-' + next.id); app.toast(`存好了，还剩 ${store.inbox().length} 题`, '看刚才那题', () => app.go('q-' + it.id)); }
    else { const more = needsHelp(); this.fill(); if (more.length) app.toast('都存好了，明天第一次重做', '请 ChatGPT 看错因', () => askHelp(more.map((x) => x.id))); else app.toast('存好了，明天第一次重做'); }
    scrollTo(0, 0);
  },
  ai(el, it) {
    if (it.status === 'inbox') { el.replaceChildren(); return; }
    const ask = (text) => btn(text, () => { this.flush(); askHelp([it.id]); });
    if (!it.ai?.step) { el.replaceChildren(h('section', { class: 'aiside' }, h('h2', null, 'ChatGPT 补充'), h('p', { class: 'mute' }, it.stem || it.passage ? '请它看看你具体错在哪一步。' : '先把题面填上，才能请它看。'), it.stem || it.passage ? ask('请 ChatGPT 看这题') : null)); return; }
    el.replaceChildren(h('section', { class: 'aiside' }, h('h2', null, 'ChatGPT 补充'), richText(it.ai.step),
      it.ai.fix && h('p', { class: 'fix' }, h('b', null, '下次：'), inline(h('span'), it.ai.fix)),
      h('dl', null, h('dt', null, '归纳成'), h('dd', null, h('input', { id: 'ai-pattern', type: 'text', value: it.ai.pattern || '', onchange: (e) => this.set({ ai: { ...it.ai, pattern: e.target.value.trim() } }) }))),
      it.analysed !== it.reason ? ask('按新写的错因再问一次') : null));
  },
  meta(el, it) {
    const s = subjectOf(it.subject);
    const field = (label, node) => [h('dt', null, label), h('dd', null, node)];
    const line = (key) => h('input', { id: 'm-' + key, type: 'text', value: it[key] || '', onchange: (e) => this.set({ [key]: e.target.value.trim() }) });
    el.replaceChildren(h('section', null, h('h2', null, '归类'), h('dl', null,
      field('科目', h('select', { id: 'm-subject', onchange: (e) => this.set({ subject: e.target.value, topic: '' }) }, SUBJECTS.map((x) => h('option', { value: x.id, selected: x.id === it.subject }, x.name)))),
      s.topics.length ? field('知识点', h('select', { id: 'm-topic', onchange: (e) => this.set({ topic: e.target.value }) }, h('option', { value: '' }, '未分知识点'), s.topics.map((t) => h('option', { value: t[0], selected: t[0] === it.topic }, `${t[1]}  ${t[2]}`)))) : null,
      field('考点', line('point')), field('题型', h('select', { id: 'm-kind', onchange: (e) => this.set({ kind: e.target.value }) }, Object.entries(KINDS).map(([k, v]) => h('option', { value: k, selected: k === it.kind }, v)))),
      field('来源', line('source')), field('题号', line('number')))));
  },
  log(el, it) {
    if (it.status === 'inbox') { el.replaceChildren(); return; }
    const list = [...(it.attempts || [])].reverse();
    el.replaceChildren(h('section', null, h('h2', null, '重做记录'),
      list.length ? h('ul', { class: 'log' }, list.map((a) => h('li', null, h('span', { class: 'markbox' }, a.ok && !a.guess ? tick() : cross()), h('span', null, niceDay(a.d), a.guess ? '，蒙对的' : a.ans ? `，答 ${plain(a.ans).slice(0, 40)}` : '', a.note && h('span', { class: 'hand' }, a.note)))))
        : h('p', { class: 'mute' }, `${niceDay(it.savedOn || it.createdAt.slice(0, 10))}存的，还没重做过。`),
      h('div', { class: 'btns' }, btn('现在重做', () => review.start([it.id])), it.status === 'mastered' ? btn('重新排进复习', () => this.set({ status: 'active', step: 0, due: addDays(today(), 1) }), 'link') : null)));
  },
};

// ==================== 错题库 ====================
views.bank = {
  blank: { text: '', subject: '', topic: '', source: '', state: '', days: '', sort: 'new' },
  f: null, shown: 60,
  match() {
    const f = this.f, words = f.text.toLowerCase().split(/\s+/).filter(Boolean), since = f.days ? addDays(today(), -Number(f.days)) : '';
    const list = store.all().filter((x) => (!f.subject || x.subject === f.subject) && (!f.topic || x.topic === f.topic) && (!f.source || x.source === f.source)
      && (!f.state || (f.state === 'due' ? x.status === 'active' && x.due <= today() : x.status === f.state)) && (!since || ymd(new Date(x.createdAt)) >= since)
      && (!f.pattern || x.ai?.pattern === f.pattern) && (!f.kind || x.ai?.kind === f.kind)
      && (!words.length || (() => { const hay = plain([x.stem, x.passage, ...x.choices.map((c) => c.text), x.reason, x.point, topicName(x), topicOf(x)?.[2], subjectOf(x.subject).name, x.source, x.ai?.pattern, x.solution].join(' ')).toLowerCase(); return words.every((w) => hay.includes(w)); })()));
    const wrong = (x) => (x.attempts || []).filter((a) => !a.ok || a.guess).length;
    const by = { new: (a, b) => (a.createdAt < b.createdAt ? 1 : -1), wrong: (a, b) => wrong(b) - wrong(a) || (a.createdAt < b.createdAt ? 1 : -1), due: (a, b) => (a.due || '9') < (b.due || '9') ? -1 : 1 };
    return list.sort(by[f.sort]);
  },
  render(root) {
    this.f ||= { ...this.blank };
    this.shown = 60;
    this.controls = h('div', { class: 'filters' }); this.list = h('div');
    root.append(h('div', { class: 'wrap' }, h('h1', null, '错题库'), this.controls, this.list));
    this.drawControls(); this.drawList();
  },
  update() { if (!this.controls.contains(document.activeElement)) this.drawControls(); this.drawList(); },
  set(part) { Object.assign(this.f, part); this.shown = 60; this.drawControls(); this.drawList(); },
  drawControls() {
    const f = this.f, all = store.all();
    const used = SUBJECTS.filter((s) => all.some((x) => x.subject === s.id));
    const select = (id, label, opts, key = id) => h('select', { id: 'f-' + id, 'aria-label': label, onchange: (e) => this.set({ [key]: e.target.value }) }, opts.map(([v, t]) => h('option', { value: v, selected: v === f[key] }, t)));
    const sources = [...new Set(all.map((x) => x.source).filter(Boolean))].sort();
    const search = this.search ||= h('input', { id: 'f-text', type: 'search', placeholder: '搜题目、错因、知识点', 'aria-label': '搜索', oninput: (e) => { this.f.text = e.target.value; this.shown = 60; this.drawList(); } });
    search.value = f.text;
    const chip = (v, t, n) => btn([t, n != null && h('small', null, String(n))], () => this.set({ subject: v, topic: '' }), f.subject === v ? 'on' : '', { 'aria-pressed': String(f.subject === v) });
    const extra = f.pattern || f.kind;
    this.controls.replaceChildren(...[search,
      h('div', { class: 'chips' }, chip('', '全部', all.length), used.map((s) => chip(s.id, s.name, all.filter((x) => x.subject === s.id).length))),
      h('div', { class: 'selects' }, f.subject && subjectOf(f.subject).topics.length ? select('topic', '知识点', [['', '所有知识点'], ...subjectOf(f.subject).topics.map((t) => [t[0], t[1]])]) : null,
        select('state', '状态', [['', '所有状态'], ['inbox', '待写错因'], ['due', '今天该重做'], ['active', '在练'], ['mastered', '过关']]),
        sources.length > 1 ? select('source', '来源', [['', '所有来源'], ...sources.map((s) => [s, s])]) : null,
        select('days', '录入时间', [['', '全部时间'], ['7', '最近 7 天'], ['30', '最近 30 天'], ['90', '最近 90 天']]),
        select('sort', '排序', [['new', '最近录入在前'], ['wrong', '错得多的在前'], ['due', '快到期的在前']])),
      extra && h('p', { class: 'chips' }, btn([`错因：${extra}`, h('small', null, '✕')], () => this.set({ pattern: '', kind: '' }), 'on'))].filter(Boolean));
  },
  drawList() {
    const list = this.match(), ready = list.filter((x) => x.status !== 'inbox');
    const any = store.all().length;
    this.list.replaceChildren(h('div', { class: 'listhead' }, h('span', { class: 'mute' }, any ? `${list.length} 题` : ''), ready.length ? btn(`重做这 ${ready.length} 题`, () => review.start(ready.map((x) => x.id))) : null),
      list.length ? h('ul', { class: 'rows' }, list.slice(0, this.shown).map(row)) : h('p', { class: 'mute' }, any ? '没有符合的题。' : '还没有题。先去录入。', any ? btn('清空筛选', () => { this.f = { ...this.blank }; this.drawControls(); this.drawList(); }, 'link') : null),
      list.length > this.shown ? btn(`再看 ${Math.min(60, list.length - this.shown)} 题`, () => { this.shown += 60; this.drawList(); }) : '');
  },
};
