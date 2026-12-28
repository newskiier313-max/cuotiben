'use strict';
/* 原题重做：先遮住答案做，再对照上次写的错因。每答一题就存，随时可以退出。 */
const review = {
  s: null,          // {ids, i, done:[{id, ok, guess}]}
  cur: null,        // 这一题：{order, picked, typed, shown, before, result}

  start(ids) { this.s = { ids: [...ids], i: 0, done: [] }; this.cur = null; app.go('review'); },
  item() { return this.s ? store.get(this.s.ids[this.s.i]) : null; },
  begin(it) {
    const idx = it.choices.map((_, i) => i);
    if (it.shuffle && it.choices.length > 1) {
      for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    }
    this.cur = { id: it.id, order: idx, picked: '', typed: '', shown: false, before: null, result: null };
  },
  byChoice: (it) => it.choices.length > 1 && (it.kind === 'choice' || it.kind === 'multi'),
  /** 有选项和答案、或填空有答案，才能自动判；其余自己判。 */
  auto(it) { return !!it.answer && (this.byChoice(it) || it.kind === 'fill'); },

  submit() {
    const it = this.item(), c = this.cur;
    if (!it || c.shown) return;
    const ans = this.byChoice(it) ? c.picked : c.typed.trim();
    if (this.auto(it)) {
      if (!ans) return;
      this.record({ ok: this.byChoice(it) ? ans === it.answer : sameAnswer(ans, it.answer), ans });
    }
    c.shown = true; app.render();
  },
  record(res) {
    const c = this.cur;
    c.before ||= clone(this.item());
    c.result = { ...c.result, ...res };
    store.put(afterAttempt(c.before, c.result));
    const d = { id: c.id, ok: c.result.ok && !c.result.guess };
    this.s.done = [...this.s.done.filter((x) => x.id !== c.id), d];
  },
  judge(part) { this.record(part); app.render(); },
  next() {
    if (!this.cur?.result) return;
    this.saveNote();
    this.s.i++; this.cur = null; app.render(); scrollTo(0, 0);
  },
  saveNote() { const n = this.noteBox?.value.trim(); if (n && this.cur?.result && n !== this.cur.result.note) this.record({ note: n }); this.noteBox = null; },
  key(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || /TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const it = this.item(), c = this.cur;
    if (!it || !c) return;
    if (e.key === 'Enter' && !e.isComposing && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (c.shown) this.next(); else this.submit(); return; }
    if (e.target.tagName === 'INPUT' || c.shown || !this.byChoice(it)) return;
    const n = Number(e.key);
    if (n >= 1 && n <= it.choices.length) { e.preventDefault(); this.pick(it.choices[c.order[n - 1]].label); }
  },
  pick(label) {
    const it = this.item(), c = this.cur;
    c.picked = it.kind === 'multi' ? (c.picked.includes(label) ? c.picked.replace(label, '') : [...c.picked, label].sort().join('')) : label;
    app.render();
  },
};

views.review = {
  render(root) {
    const s = review.s;
    if (!s) {
      const due = store.due();
      root.append(h('div', { class: 'wrap narrow' }, h('h1', null, due.length ? `${due.length} 题今天要重做` : '今天没有要重做的题'), due.length ? btn('开始重做', () => review.start(due.map((x) => x.id)), 'main') : btn('回今天', () => app.go('today'))));
      return;
    }
    while (s.i < s.ids.length && !store.get(s.ids[s.i])) s.i++;
    if (s.i >= s.ids.length) return this.finish(root);
    const it = review.item();
    if (review.cur?.id !== it.id) review.begin(it);
    const c = review.cur, choice = review.byChoice(it), auto = review.auto(it);

    root.append(h('div', { class: 'wrap narrow review' },
      h('div', { class: 'progress' }, h('span', null, `${s.i + 1} / ${s.ids.length}`), h('i', null, h('b', { style: `width:${(s.i + (c.shown ? 1 : 0)) / s.ids.length * 100}%` })), btn('先到这里', () => { review.saveNote(); s.ids.length = s.i + (c.result ? 1 : 0); if (s.ids.length) { s.i = s.ids.length; app.render(); } else { review.s = null; app.go('today'); } }, 'link')),
      h('p', { class: 'mute' }, c.shown ? `${subjectOf(it.subject).name} · ${it.point || topicName(it)}` : `${subjectOf(it.subject).name}${it.kind === 'multi' ? ' · 多选' : ''}`),
      sheet(it, { reveal: c.shown && !!it.answer, order: c.shown ? null : c.order, picked: c.picked, mine: c.picked, onpick: choice && !c.shown ? (l) => review.pick(l) : null }),
      c.shown ? this.after(it, c, auto, choice) : this.before(it, c, auto, choice)));
    if (!choice && !c.shown) $('typed')?.focus({ preventScroll: true });
  },
  before(it, c, auto, choice) {
    const go = btn(auto ? '确定' : '看答案', () => review.submit(), 'main', { id: 'submit', disabled: auto && !(choice ? c.picked : c.typed.trim()) });
    const field = choice ? null : h(it.kind === 'free' ? 'textarea' : 'input', { id: 'typed', ...(it.kind === 'free' ? { rows: 4 } : { type: 'text', autocomplete: 'off' }), placeholder: it.kind === 'free' ? '写关键步骤和结果，或者在纸上做完再看答案' : '你的答案', value: c.typed, oninput: (e) => { c.typed = e.target.value; go.disabled = auto && !c.typed.trim(); } });
    return h('div', { class: 'act' }, field, h('div', { class: 'btns' }, go, choice && h('span', { class: 'mute keys' }, '按 1 到 ', String(it.choices.length), ' 选，回车确定')));
  },
  after(it, c, auto, choice) {
    const r = c.result, pass = r?.ok && !r.guess, was = c.before || it;
    const when = () => { const n = store.get(it.id); return n.status === 'mastered' ? (was.status === 'mastered' ? '还是过关。' : '四次都对，这题过关了。') : was.due > today() && pass ? `还没到期，原来的安排不变，${fromNow(n.due)}再做。` : `${fromNow(n.due)}再来一次。`; };
    const parts = [];
    if (!choice || !it.answer) parts.push(h('div', { class: 'compare' }, h('div', null, h('small', null, '你这次'), richText((choice ? c.picked : c.typed) || '（写在纸上）')), h('div', null, h('small', null, it.answerFrom === 'ai' ? '正确答案（AI 算的，待核对）' : '正确答案'), it.answer ? richText(it.answer) : h('p', null, '没有记录'))));
    else if (it.answerFrom === 'ai') parts.push(h('p', { class: 'note' }, '这个正确答案是 ChatGPT 算的，还没核对。'));
    if (!r) parts.push(h('div', { class: 'btns verdict' }, h('b', null, '自己对一下：'), btn('做对了', () => review.judge({ ok: true, ans: choice ? c.picked : c.typed.trim() }), 'main'), btn('没做对', () => review.judge({ ok: false, ans: choice ? c.picked : c.typed.trim() }))));
    else parts.push(h('div', { class: 'result ' + (pass ? 'ok' : 'no'), role: 'status' }, pass ? tick() : cross(),
      h('p', null, h('b', null, r.guess ? '蒙对的，不算' : pass ? '做对了' : '没做对'), when()), boxes(store.get(it.id))));
    const undo = r && (r.ok ? btn(r.guess ? '其实是会的' : '其实是蒙的', () => review.judge({ guess: !r.guess }), 'link') : !choice || !auto ? btn('判错了，算我对', () => review.judge({ ok: true }), 'link') : null);
    if (it.reason) parts.push(h('section', { class: 'last' }, h('h2', null, '你上次写的错因'), h('p', { class: 'hand' }, it.reason), it.ai?.fix && h('p', { class: 'fix' }, h('b', null, '下次：'), inline(h('span'), it.ai.fix))));
    if (it.solution) parts.push(h('details', { open: r && !pass }, h('summary', null, it.solutionFrom === 'material' ? '解析' : 'ChatGPT 的解析'), richText(it.solution)));
    if (r && !pass) parts.push(h('label', { class: 'field' }, r.guess ? '哪里没把握（可以不写）' : '这次又错在哪（可以不写）', review.noteBox = h('textarea', { id: 'again', class: 'hand', rows: '2', value: r.note || '' })));
    if (r) parts.push(h('div', { class: 'btns bottom' }, btn(review.s.i + 1 < review.s.ids.length ? '下一题' : '做完了', () => review.next(), 'main', { id: 'next' }), undo, btn('看这道题', () => { review.saveNote(); app.go('q-' + it.id); }, 'link')));
    return h('div', { class: 'act' }, parts);
  },
  finish(root) {
    const s = review.s, ok = s.done.filter((d) => d.ok).length, no = s.done.length - ok;
    const list = s.done.map((d) => store.get(d.id)).filter(Boolean);
    const tomorrow = store.all().filter((x) => x.status === 'active' && x.due === addDays(today(), 1)).length, left = store.due().length;
    root.append(h('div', { class: 'wrap narrow' }, h('h1', null, !s.done.length ? '这次没有做题' : no ? `做对 ${ok} 题，还有 ${no} 题没过` : `${ok} 题全对`),
      h('p', { class: 'mute' }, [left ? `今天还剩 ${left} 题。` : '今天的都做完了。', tomorrow ? `明天有 ${tomorrow} 题。` : ''].join('')),
      list.length ? h('ul', { class: 'rows' }, list.map(row)) : null,
      h('div', { class: 'btns' }, left ? btn('接着做', () => review.start(store.due().map((x) => x.id)), 'main') : btn('回今天', () => { review.s = null; app.go('today'); }, 'main'))));
  },
  update() { /* 做题时不因为同步而重画 */ if (!review.s) app.render(); },
  leave() { review.saveNote(); if (review.s && review.s.i >= review.s.ids.length) review.s = null; },
};
