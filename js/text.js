'use strict';
/* 题面文字的显示：\( … \) 是公式，<u><b><i><sup><sub> 是样式，⟦ … ⟧ 是 AI 拿不准的地方。
   题面来自图片识别，一律当作文字处理，从不拼成 HTML。 */

const INLINE = /\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]|⟦([\s\S]*?)⟧|<(u|b|i|sup|sub)>([\s\S]*?)<\/\4>/;

function inline(target, str) {
  let rest = String(str ?? '');
  for (let m; (m = INLINE.exec(rest));) {
    if (m.index) target.append(rest.slice(0, m.index));
    let end = m.index + m[0].length;
    if (m[2] != null) target.append(mathNode(m[2], true));
    else if (m[1] != null) {                       // 公式后面的标点不能单独掉到下一行
      const dot = /^[.,;:?!)，。；：？！）]+/.exec(rest.slice(end))?.[0] || '';
      target.append(dot ? h('span', { class: 'glue' }, mathNode(m[1]), dot) : mathNode(m[1]));
      end += dot.length;
    }
    else if (m[3] != null) target.append(inline(h('mark', { title: 'AI 拿不准，请对照原图' }), m[3]));
    else target.append(inline(h(m[4]), m[5]));
    rest = rest.slice(end);
  }
  if (rest) target.append(rest);
  return target;
}
function mathNode(tex, display) {
  const el = h('span', { class: display ? 'math block' : 'math' });
  try { katex.render(tex.trim(), el, { throwOnError: false, displayMode: !!display, trust: false, strict: false }); }
  catch { el.textContent = tex; }
  return el;
}
/** 多段文字 → 段落和列表 */
function richText(str, cls = '') {
  const box = h('div', { class: ('rich ' + cls).trim() });
  for (const para of String(str ?? '').trim().split(/\n\s*\n/)) {
    let list = null, p = null;
    for (const line of para.split('\n')) {
      const b = /^\s*[-•*]\s+(.*)/.exec(line);
      if (b) { p = null; if (!list) box.append(list = h('ul')); list.append(inline(h('li'), b[1])); }
      else if (line.trim()) { list = null; if (!p) box.append(p = h('p')); else p.append(h('br')); inline(p, line); }
    }
  }
  return box;
}
const lineText = (str, cls) => inline(h('span', { class: cls }), String(str ?? '').replace(/\s*\n\s*/g, ' '));
const plain = (str) => String(str ?? '').replace(/<\/?(u|b|i|sup|sub)>|\\[()[\]]|[⟦⟧]/g, '').replace(/\s+/g, ' ').trim();
const settle = (str) => String(str ?? '').replace(/[⟦⟧]/g, '');
