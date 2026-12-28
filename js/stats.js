'use strict';
/* 错题分析：哪些知识点错得最多，哪些错因反复出现。全部按已存的记录计算。 */
views.stats = {
  subject: '', days: '',
  render(root) {
    const since = this.days ? addDays(today(), -Number(this.days)) : '';
    const all = store.all().filter((x) => x.status !== 'inbox');
    const wrap = h('div', { class: 'wrap stats' }); root.append(wrap);
    if (!all.length) { add(wrap, [h('h1', null, '错题分析'), h('p', { class: 'mute' }, '存进错题本的题满几道之后，这里会告诉你哪些知识点错得最多、哪些错因反复出现。'), btn('去录入', () => app.go('add'), 'main')]); return; }
    const pool = all.filter((x) => (!this.subject || x.subject === this.subject) && (!since || ymd(new Date(x.createdAt)) >= since));
    const group = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); if (k) (m.get(k) || m.set(k, []).get(k)).push(x); } return [...m].sort((a, b) => b[1].length - a[1].length); };
    const topics = group(pool, (x) => (x.topic ? x.subject + '|' + x.topic : ''));
    const patterns = group(pool, (x) => x.ai?.pattern).filter(([, l]) => l.length > 1);
    const kinds = group(pool, (x) => x.ai?.kind);
    const tries = pool.flatMap((x) => x.attempts || []).filter((a) => a.d > addDays(today(), -30));
    const right = tries.filter((a) => a.ok && !a.guess).length;
    const open = pool.filter((x) => x.status === 'active').length, done = pool.length - open;

    const [topKey, topList] = topics[0] || [];
    const head = !pool.length ? '这个范围里还没有错题' : topList?.length > 1 ? `错得最多的是${topicName(topList[0])}，${topList.length} 题` : '还看不出集中错在哪里';
    const used = SUBJECTS.filter((s) => all.some((x) => x.subject === s.id));
    const chip = (v, t) => btn(t, () => { this.subject = v; app.render(); }, this.subject === v ? 'on' : '', { 'aria-pressed': String(this.subject === v) });
    add(wrap, [h('h1', null, head),
      h('div', { class: 'filters' }, h('div', { class: 'chips' }, chip('', '全部科目'), used.map((s) => chip(s.id, s.name))),
        h('div', { class: 'selects' }, h('select', { id: 's-days', 'aria-label': '录入时间', onchange: (e) => { this.days = e.target.value; app.render(); } }, [['', '全部时间'], ['7', '最近 7 天录入'], ['30', '最近 30 天录入'], ['90', '最近 90 天录入']].map(([v, t]) => h('option', { value: v, selected: v === this.days }, t)))))]);
    if (!pool.length) return;
    wrap.append(h('dl', { class: 'figures' }, [['在练', open, '题'], ['过关', done, '题'], ['近 30 天重做', tries.length ? Math.round(right / tries.length * 100) + '%' : '—', tries.length ? `${tries.length} 次里对了 ${right} 次` : '还没重做过']]
      .map(([k, v, n]) => h('div', null, h('dt', null, k), h('dd', null, h('b', null, String(v)), h('small', null, n))))));

    const ask = needsHelp();
    if (ask.length) wrap.append(h('section', { class: 'desk' }, h('div', null, h('b', null, `${ask.length} 题还没请 ChatGPT 看过`), h('p', { class: 'mute' }, `它会指出错在哪一步，并把同类错误归到一起。一次最多 ${HELP_MAX} 题。`)), h('div', { class: 'btns' }, btn('请它看', () => askHelp(ask.map((x) => x.id)), 'main'))));

    const max = topics[0]?.[1].length || 1;
    const goBank = (part) => { views.bank.f = { ...views.bank.blank, ...part }; app.go('bank'); };
    wrap.append(h('section', null, h('h2', null, '错在哪些知识点'),
      h('p', { class: 'legend' }, h('span', null, h('i', { class: 'red' }), '在练'), h('span', null, h('i', { class: 'blue' }), '过关')),
      topics.length ? h('ul', { class: 'bars' }, topics.slice(0, 12).map(([k, l]) => {
        const a = l.filter((x) => x.status === 'active').length, b = l.length - a, x = l[0];
        return h('li', null, h('button', { type: 'button', title: `在练 ${a} 题，过关 ${b} 题`, onclick: () => goBank({ subject: x.subject, topic: x.topic }) },
          h('span', { class: 'name' }, topicName(x), h('small', null, subjectOf(x.subject).name)),
          h('span', { class: 'track' }, h('span', { class: 'fillbar', style: `--w:${l.length / max}` }, a ? h('i', { class: 'red', style: `flex:${a}` }) : null, b ? h('i', { class: 'blue', style: `flex:${b}` }) : null), h('b', null, String(l.length)))));
      })) : h('p', { class: 'mute' }, '这些题还没分知识点。')));

    wrap.append(h('div', { class: 'two' },
      h('section', null, h('h2', null, '反复出现的错因'), patterns.length ? h('ul', { class: 'patterns' }, patterns.slice(0, 8).map(([p, l]) => h('li', null,
        h('button', { type: 'button', onclick: () => goBank({ pattern: p }) }, h('b', null, `${l.length} 次`), h('span', null, p)),
        l.slice(0, 2).map((x) => h('p', { class: 'hand' }, x.reason)))))
        : h('p', { class: 'mute' }, '还没有哪种错误出现两次以上。请 ChatGPT 看错因时，它会把同一种错误归到一起。')),
      h('section', null, h('h2', null, '错误类型'), kinds.length ? h('ul', { class: 'bars small' }, kinds.map(([k, l]) => h('li', null, h('button', { type: 'button', title: `${k} ${l.length} 题`, onclick: () => goBank({ kind: k }) },
        h('span', { class: 'name' }, k), h('span', { class: 'track' }, h('span', { class: 'fillbar', style: `--w:${l.length / kinds[0][1].length}` }, h('i', { class: 'ink', style: 'flex:1' })), h('b', null, String(l.length)))))))
        : h('p', { class: 'mute' }, '写错因时选一下错误类型，这里就会统计。'))));
  },
};
