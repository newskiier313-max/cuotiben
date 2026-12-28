'use strict';
/* 各页面共用的零件：红叉蓝勾、四格进度、题纸、原图窗口、框选图。 */

function svg(paths, cls, box = '0 0 24 24') {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', box); el.setAttribute('class', cls); el.setAttribute('aria-hidden', 'true');
  for (const d of paths) { const p = document.createElementNS(el.namespaceURI, 'path'); p.setAttribute('d', d); el.append(p); }
  return el;
}
const cross = () => svg(['M4.5 4.2C8.6 8 14.2 14.4 20 20.4', 'M19.6 3.6C15.8 8.6 9.4 15 4 19.8'], 'pen cross');
const tick = () => svg(['M3.4 13.2C5.6 14.8 7.6 17.4 8.9 20.2C11.4 13.4 15.6 7.2 21.4 3.4'], 'pen tick');

/** 四格进度：做对一次勾一格 */
function boxes(it) {
  const n = it.status === 'mastered' ? 4 : it.step || 0;
  return h('span', { class: 'boxes', role: 'img', 'aria-label': `四次里做对了 ${n} 次` }, [0, 1, 2, 3].map((i) => h('i', null, i < n ? tick() : null)));
}
const stateText = (it) => it.status === 'inbox' ? '待写错因' : it.status === 'mastered' ? '过关' : fromNow(it.due) + (it.due <= today() ? '该重做' : '重做');
const placeText = (it) => [it.source, it.page ? `第 ${it.page} 页` : '', it.number ? `题 ${it.number}` : ''].filter(Boolean).join(' · ');
const btn = (text, onclick, cls = '', more = {}) => h('button', { type: 'button', class: cls, onclick, ...more }, text);

/** 题纸。order 是选项显示顺序；reveal 时标出对错；picked 是这次选的。 */
function sheet(it, { reveal = false, order = null, picked = '', mine = it.my, onpick = null, figTools = null } = {}) {
  const el = h('article', { class: 'sheet', lang: 'en' });
  if (it.passage) el.append(richText(it.passage, 'passage'));
  (it.figures || []).forEach((f, i) => el.append(h('figure', null,
    h('img', { src: store.url(f.asset), alt: '题目里的图', width: f.w, height: f.h, loading: 'lazy' }), figTools?.(f, i))));
  if (it.stem) el.append(richText(it.stem, 'stem'));
  if (it.choices?.length) {
    const list = h('ol', { class: 'choices' });
    for (const k of order || it.choices.map((_, i) => i)) {
      const c = it.choices[k];
      const right = reveal && it.answer.includes(c.label), wrong = reveal && !right && mine.includes(c.label), on = !reveal && picked.includes(c.label);
      const body = [h('span', { class: 'dot' }, right ? tick() : wrong ? cross() : reveal || !onpick ? c.label : ''), inline(h('span', { class: 'ctext' }), c.text)];
      const said = right ? '正确答案' : wrong ? '你选的' : '';
      list.append(h('li', { class: [right && 'right', wrong && 'wrong', on && 'on'].filter(Boolean).join(' ') },
        onpick ? h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => onpick(c.label) }, body) : h('div', null, body, said && h('small', null, `${reveal ? c.label + ' ' : ''}${said}`))));
    }
    el.append(list);
  }
  return el;
}

// ---------- 原图 ----------
function openDialog(cls, ...kids) {
  const d = h('dialog', { class: cls, onclose: () => d.remove() }, kids);
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  document.body.append(d); d.showModal();
  return d;
}
function showOriginal(it) {
  const pages = it.imgs.map((im, i) => h('div', { class: 'page' },
    h('img', { src: store.url(im.asset), alt: `原图 ${i + 1}`, width: im.w, height: im.h }),
    i === 0 && it.mark ? h('span', { class: 'pin', style: `left:${it.mark.x * 100}%;top:${it.mark.y * 100}%` }, cross()) : null));
  const d = openDialog('viewer', h('header', null, h('b', null, placeText(it) || '原图'), btn('关闭', () => d.close())), h('div', { class: 'scroller' }, pages));
  const pin = d.querySelector('.pin');
  const go = () => pin?.scrollIntoView({ block: 'center' });
  go(); d.querySelector('img')?.addEventListener('load', go);
}
/** 在原图上拖一个框，返回裁好的图。 */
function cropFigure(it, done) {
  let at = 0, box = null, from = null;
  const frame = h('div', { class: 'page crop' }), sel = h('span', { class: 'sel', hidden: true }), img = h('img', { alt: '原图', draggable: 'false' });
  const save = btn('用这一块', async () => {
    save.disabled = true; save.textContent = '正在裁图…';
    try {
      const bmp = await createImageBitmap(await (await fetch(store.url(it.imgs[at].asset))).blob());
      const cut = await cropBlob(bmp, box);
      done({ asset: await store.upload(cut.blob), w: cut.w, h: cut.h, img: at, box });
      d.close();
    } catch (e) { tip.textContent = errorText(e); save.disabled = false; save.textContent = '用这一块'; }
  }, 'main', { disabled: true });
  const tip = h('span', { class: 'tip' }, '在原图上拖一个框，把图和坐标轴都框进去');
  const pos = (e) => { const r = frame.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height].map((v) => Math.min(1, Math.max(0, v))); };
  const draw = () => { sel.hidden = !box; if (box) sel.style.cssText = `left:${box[0] * 100}%;top:${box[1] * 100}%;width:${(box[2] - box[0]) * 100}%;height:${(box[3] - box[1]) * 100}%`; save.disabled = !box; };
  frame.addEventListener('pointerdown', (e) => { from = pos(e); box = null; frame.setPointerCapture(e.pointerId); draw(); e.preventDefault(); });
  frame.addEventListener('pointermove', (e) => { if (!from) return; const p = pos(e); box = [Math.min(from[0], p[0]), Math.min(from[1], p[1]), Math.max(from[0], p[0]), Math.max(from[1], p[1])]; draw(); });
  const end = () => { from = null; if (box && (box[2] - box[0] < 0.02 || box[3] - box[1] < 0.01)) { box = null; draw(); } };
  frame.addEventListener('pointerup', end); frame.addEventListener('pointercancel', end);
  const show = (i) => { at = i; box = null; img.src = store.url(it.imgs[i].asset); draw(); };
  add(frame, [img, sel]);
  const tabs = it.imgs.length > 1 ? it.imgs.map((_, i) => btn(`第 ${i + 1} 张`, () => show(i))) : null;
  const d = openDialog('viewer', h('header', null, tip, tabs, btn('取消', () => d.close()), save), h('div', { class: 'scroller' }, frame));
  show(0);
}

/** 填空题：数值相同就算对，其余由你自己判。 */
function sameAnswer(a, b) {
  const norm = (s) => settle(String(s)).toLowerCase().replace(/\\[()[\]]/g, '').replace(/\\d?frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)').replace(/\\(left|right|,|;|!)/g, '')
    .replace(/[\s$,{}]/g, '').replace(/^[a-z]=/, '').replace(/%$/, '').replace(/\.$/, '');
  const num = (s) => { const m = /^\(?(-?\d*\.?\d+)\)?(?:\/\(?(-?\d*\.?\d+)\)?)?$/.exec(s); return m ? Number(m[1]) / (m[2] ? Number(m[2]) : 1) : NaN; };
  const x = norm(a);
  if (!x) return false;
  return String(b).split(/\s+or\s+/i).some((one) => {
    const y = norm(one), p = num(x), q = num(y);
    return x === y || (Number.isFinite(p) && Number.isFinite(q) && Math.abs(p - q) < (Number.isInteger(q) ? 1e-9 : 6e-4));
  });
}
