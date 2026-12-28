'use strict';
/* 录入：贴图、拖文件、PDF 上用红笔标题目 → 准备好图和提示词，请 ChatGPT 读 → 进“待写错因”。 */

const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
let pdfReady = null;
const loadScript = (src) => new Promise((ok, no) => document.head.append(h('script', { src, onload: ok, onerror: () => no({ code: 'bad_file' }) })));
// 浏览器不让从别的网站起 Worker，所以把解析代码也用 <script> 载入，在主线程跑。
const loadPdf = () => (pdfReady ||= loadScript(CDN + 'pdf.min.js').then(() => loadScript(CDN + 'pdf.worker.min.js')).then(() => window.pdfjsLib).catch((e) => { pdfReady = null; throw e; }));

const cap = {
  files: [],      // {id, name, kind:'image'|'pdf', role:'q'|'a', pages:[…], pdf, numbers, note}
  jobs: [],       // {id, label, state:'prep'|'ask'|'done'|'fail', pics, prompt, take(text)}
  hint: '', notice: '',

  async addFiles(list) {
    const files = [...list].filter(Boolean);
    if (!files.length) return;
    this.notice = ''; this.loading = true; app.rerender('add');
    for (const f of files) {
      const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');
      const name = f.name && !/^image\.(png|jpe?g)$/i.test(f.name) ? f.name.replace(/\.\w+$/, '') : `截图 ${niceDay(today())}`;
      try {
        if (isPdf) await this.addPdf(f, name);
        else if (f.type.startsWith('image/')) await this.addImage(f, name);
        else this.notice = `“${f.name}”不是图片或 PDF，没有加进来`;
      } catch { this.notice = `“${f.name || name}”打不开，换一份试试`; }
    }
    this.loading = false; app.rerender('add');
  },
  async addImage(f, name) { this.files.push(await this.image(f, name)); },
  async image(f, name) {
    const bmp = await createImageBitmap(f).catch(() => { throw { code: 'bad_file' }; });
    return { id: uid(), name, kind: 'image', role: 'q', join: false,
      pages: [{ i: 1, w: bmp.width, h: bmp.height, marks: [], bmp, url: URL.createObjectURL(f) }] };
  },
  async addPdf(f, name) {
    const lib = await loadPdf();
    const pdf = await lib.getDocument({ data: await f.arrayBuffer(), isEvalSupported: false }).promise;
    const file = { id: uid(), name, kind: 'pdf', role: /answer|key|答案|解析|solution/i.test(name) ? 'a' : 'q', pdf, pages: [], numbers: '' };
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      const lines = await readLines(page, vp);
      file.pages.push({ i, w: vp.width, h: vp.height, marks: [], page, lines, isKey: looksLikeKey(lines) });
    }
    file.scanned = file.pages.every((p) => p.lines.length < 3);
    this.files.push(file);
  },
  drop(id) {
    const f = this.files.find((x) => x.id === id);
    f?.pages.forEach((p) => p.url && URL.revokeObjectURL(p.url));
    f?.pdf?.destroy?.();
    this.files = this.files.filter((x) => x.id !== id);
  },

  /** 按题号在 PDF 上自动标叉。 */
  markNumbers(file) {
    const wanted = [...new Set((file.numbers.match(/\d+\s*[-–~到]\s*\d+|\d+/g) || []).flatMap((t) => {
      const [a, b] = t.match(/\d+/g).map(Number);
      return b && b >= a && b - a < 60 ? Array.from({ length: b - a + 1 }, (_, k) => a + k) : [a];
    }))];
    if (!wanted.length) { file.note = '写上题号，比如 3, 7, 12'; return; }
    if (file.scanned) { file.note = '这份 PDF 是扫描件，读不出题号。直接在题目上点一下'; return; }
    const missing = [], several = [];
    let first = null;
    for (const n of wanted) {
      const hits = findNumber(file, n);
      if (!hits.length) missing.push(n);
      if (hits.length > 1) several.push(n);
      for (const { page, x, y } of hits) {
        if (!page.marks.some((m) => m.n === n && Math.abs(m.y - y) < 0.02)) page.marks.push({ id: uid(), x, y, n });
        first ??= page;
      }
    }
    file.note = [
      `标好了 ${wanted.length - missing.length} 题，往下看一眼标得对不对`,
      several.length && `第 ${several.join('、')} 题找到不止一处，都标上了，点红叉去掉多的`,
      missing.length && `第 ${missing.join('、')} 题没找到，在页面上点一下`,
    ].filter(Boolean).join('。');
    file.numbers = '';
    return first;
  },

  questions(files = this.files) { return files.filter((f) => f.role === 'q'); },
  /** 按现在的标记，一共要读哪些页。 */
  plan(files) {
    const units = [];
    for (const f of this.questions(files)) {
      if (f.kind === 'image') {
        const last = units[units.length - 1];
        if (f.join && last?.image) last.pages.push({ f, p: f.pages[0] });
        else units.push({ image: true, f, pages: [{ f, p: f.pages[0] }] });
      } else for (const p of f.pages) if (!p.isKey && (p.marks.length || p.all)) units.push({ f, pages: [{ f, p }], all: p.all && !p.marks.length });
    }
    return units;
  },

  /** 把要读的页分成几批，每批最多 BATCH 张图，一批和 ChatGPT 来回一次。 */
  start() {
    const files = this.files, units = this.plan(files);
    if (!units.length) return;
    const job = { id: uid(), label: '', state: 'prep', found: 0, error: '' };
    this.jobs = [job, ...this.jobs]; this.files = [];
    app.rerender('add'); app.sync();
    const hint = this.hint;
    makeJobs(units, collectKey(files), hint).then((jobs) => {
      this.jobs = this.jobs.flatMap((j) => (j === job ? jobs : [j]));
    }).catch(() => { this.files = [...files, ...this.files]; this.notice = '有一页画不出来，移除它再试'; this.jobs = this.jobs.filter((j) => j !== job); })
      .finally(() => { app.rerender('add'); app.sync(); });
  },
  active() { return this.jobs.filter((j) => j.state === 'ask').length; },
};

// ---------- PDF 文字层 ----------
async function readLines(page, vp) {
  const { items } = await page.getTextContent();
  const rows = [];
  for (const it of items) {
    if (!it.str.trim()) continue;
    const [, , , , x, y0] = it.transform;
    const size = Math.hypot(it.transform[2], it.transform[3]) || 10;
    const [vx, vy] = vp.convertToViewportPoint(x, y0);
    const row = rows.find((r) => Math.abs(r.y - vy) < size * 0.45);
    if (row) row.parts.push({ x: vx, w: it.width, s: it.str, size }); else rows.push({ y: vy, parts: [{ x: vx, w: it.width, s: it.str, size }] });
  }
  rows.sort((a, b) => a.y - b.y);
  const lines = [];
  for (const r of rows) {
    r.parts.sort((a, b) => a.x - b.x);
    let cur = null;
    for (const p of r.parts) {
      const gap = cur ? p.x - cur.end : 0;
      if (!cur || gap > p.size * 3) lines.push(cur = { x: p.x / vp.width, y: (r.y - p.size * 0.35) / vp.height, text: p.s, end: p.x + p.w });
      else { cur.text += (gap > p.size * 0.2 ? ' ' : '') + p.s; cur.end = p.x + p.w; }
    }
  }
  return lines;
}
const KEY_LINE = /^\s*\d{1,3}\s*[.):、]?\s*\(?[A-E]\)?\s*$/;
const looksLikeKey = (lines) => lines.filter((l) => KEY_LINE.test(l.text)).length >= 3 || lines.slice(0, 4).some((l) => /^\s*(answer key|answers?( and explanations)?|solutions?|答案|参考答案)\b/i.test(l.text) || /^\s*(参考)?答案/.test(l.text));
function findNumber(file, n) {
  const strong = [], weak = [];
  for (const page of file.pages) {
    if (page.isKey) continue;
    for (const l of page.lines) {
      if (KEY_LINE.test(l.text)) continue;
      if (new RegExp(`^\\s*(question|q)?\\s*#?${n}\\s*[.):、．]`, 'i').test(l.text) || new RegExp(`^\\s*(question|q)\\s*#?${n}\\b`, 'i').test(l.text)) strong.push({ page, x: l.x, y: l.y });
      else if (new RegExp(`^\\s*${n}(\\s|$)`).test(l.text) && l.y > 0.06 && l.y < 0.94) weak.push({ page, x: l.x, y: l.y });
    }
  }
  return strong.length ? strong : weak;
}
/** 答案来源：标成“答案”的文件，加上题目文件里看着像答案的页。 */
function collectKey(files) {
  const text = [], scans = [];
  for (const f of files) for (const p of f.pages) {
    if (f.role !== 'a' && !p.isKey) continue;
    if (p.lines?.length >= 3) text.push(`[${f.name}, page ${p.i}]\n` + p.lines.map((l) => l.text).join('\n'));
    else scans.push({ f, p });
  }
  return { text: text.join('\n\n'), scans };
}

// ---------- 画图 ----------
const canvas = (w, hh) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(hh); return c; };
const toBlob = (c, q = 0.86) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no({ code: 'bad_file' })), 'image/jpeg', q));
async function drawPage(p, longSide = 2000) {
  const k = p.bmp ? Math.min(1, longSide / Math.max(p.w, p.h, 1) * (p.h > p.w * 1.9 ? 2 : 1)) : longSide / Math.max(p.w, p.h);
  const c = canvas(p.w * k, p.h * k);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  if (p.bmp) g.drawImage(p.bmp, 0, 0, c.width, c.height);
  else await p.page.render({ canvasContext: g, viewport: p.page.getViewport({ scale: k }) }).promise;
  return c;
}
/** 在给 ChatGPT 看的副本上画红圈和编号；存下来的原图保持干净。 */
function withRings(src, marks, first = 1) {
  const c = canvas(src.width, src.height), g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  const r = Math.max(16, src.width * 0.018);
  g.lineWidth = r * 0.24; g.strokeStyle = g.fillStyle = '#e00020'; g.font = `700 ${r * 1.5}px sans-serif`; g.textBaseline = 'middle';
  marks.forEach((m, i) => {
    const x = m.x * c.width, y = m.y * c.height;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
    const left = x > r * 3.4;
    g.textAlign = left ? 'right' : 'left';
    g.fillText(String(first + i), left ? x - r * 1.35 : x + r * 1.35, y - r * 1.1);
  });
  return c;
}
/** 特别长的截图切成几段再给 ChatGPT，免得缩小后看不清。返回每段对应原图的上下范围。 */
function slices(c) {
  if (c.height <= c.width * 1.9) return [{ c, top: 0, bottom: 1 }];
  const part = c.width * 1.35, over = c.width * 0.12, out = [];
  for (let y = 0; y < c.height - over; y += part - over) {
    const hh = Math.min(part, c.height - y), s = canvas(c.width, hh);
    s.getContext('2d').drawImage(c, 0, -y);
    out.push({ c: s, top: y / c.height, bottom: (y + hh) / c.height });
    if (y + hh >= c.height) break;
  }
  return out;
}
/** 把框的四条边挪到最近的空白处，免得切到半行字。附近没有空白就保持原样。 */
function snapBox(src, box) {
  const g = src.getContext('2d'), W = src.width, H = src.height, reach = Math.round(Math.max(W, H) * 0.018);
  let [x0, y0, x1, y1] = [box[0] * W, box[1] * H, box[2] * W, box[3] * H].map(Math.round);
  const clamp = (v, max) => Math.min(max, Math.max(0, v));
  const edge = (at, max, row) => {
    const from = clamp(at - reach, max - 1), n = clamp(at + reach, max) - from;
    if (n < 3) return at;
    const len = row ? x1 - x0 : y1 - y0;
    const px = row ? g.getImageData(x0, from, len, n).data : g.getImageData(from, y0, n, len).data;
    const blank = Array.from({ length: n }, (_, k) => {
      let lo = 255, hi = 0;
      for (let i = 0; i < len; i++) { const o = (row ? k * len + i : i * n + k) * 4, v = (px[o] * 3 + px[o + 1] * 6 + px[o + 2]) / 10; if (v < lo) lo = v; if (v > hi) hi = v; }
      return hi - lo < 26;
    });
    let best = -1;
    for (let k = 1; k < n - 1; k++) if (blank[k - 1] && blank[k] && blank[k + 1] && (best < 0 || Math.abs(from + k - at) < Math.abs(from + best - at))) best = k;
    return best < 0 ? at : from + best;
  };
  y0 = edge(y0, H, true); y1 = edge(y1, H, true); x0 = edge(x0, W, false); x1 = edge(x1, W, false);
  return x1 - x0 > 20 && y1 - y0 > 14 ? [x0 / W, y0 / H, x1 / W, y1 / H] : box;
}
async function cropBlob(src, box) {
  const [x0, y0, x1, y1] = box;
  const w = Math.max(8, (x1 - x0) * src.width), hh = Math.max(8, (y1 - y0) * src.height);
  const c = canvas(w, hh);
  c.getContext('2d').drawImage(src, -x0 * src.width, -y0 * src.height);
  return { blob: await toBlob(c, 0.9), w: c.width, h: c.height };
}

// ---------- 一批：准备图和提示词 → 收回答 ----------
const BATCH = 4;
async function makeJobs(units, key, hint) {
  const ready = [];
  for (const u of units) {
    const sources = [];                              // 要存的原图
    for (const { p } of u.pages) sources.push({ c: await drawPage(p), marks: [...p.marks].sort((a, b) => a.y - b.y || a.x - b.x) });
    const marks = sources.flatMap((s, k) => s.marks.map((m) => ({ ...m, src: k })));
    const only = u.pages[0], next = !u.image && (u.all || marks.some((m) => m.y > 0.5)) ? only.f.pages[only.p.i] : null;   // 页码从 1 开始，所以这就是下一页
    const count = sources.reduce((n, s) => n + slices(s.c).length, 0) + (next && !next.isKey ? 1 : 0);
    ready.push({ u, sources, marks, next: next && !next.isKey ? next : null, count });
  }
  const scans = await Promise.all(key.scans.slice(0, 2).map(({ p }) => drawPage(p, 1600)));
  const groups = [];
  for (const r of ready) {
    const last = groups[groups.length - 1];
    if (last && last.reduce((n, x) => n + x.count, 0) + r.count <= BATCH) last.push(r); else groups.push([r]);
  }
  return Promise.all(groups.map((g, i) => makeJob(g, scans, key.text, hint, Date.now() + i * 1000)));
}
async function makeJob(group, scans, answerText, hint, at) {
  const pics = [], rings = [];
  for (const r of group) {
    const base = pics.length + 1;
    for (const [k, s] of r.sources.entries()) {
      const first = rings.length + 1;
      s.marks.forEach((m) => rings.push({ r, m }));
      const seen = s.marks.length ? withRings(s.c, s.marks, first) : s.c;
      for (const v of slices(seen)) pics.push({ c: v.c, role: pics.length + 1 === base ? 'q' : 'part', of: base, r, src: k, top: v.top, bottom: v.bottom, all: !r.marks.length,
        rings: s.marks.map((m, i) => ({ y: m.y, n: first + i })).filter((x) => x.y >= v.top && x.y <= v.bottom).map((x) => x.n), text: r.u.image ? '' : r.u.pages[0].p.lines?.map((l) => l.text).join('\n') });
    }
    if (r.next) pics.push({ c: await drawPage(r.next, 1600), role: 'next', of: base, rings: [] });
  }
  scans.forEach((c) => pics.push({ c, role: 'key', rings: [] }));
  for (const p of pics) { p.blob = await new Promise((ok, no) => p.c.toBlob((b) => (b ? ok(b) : no({ code: 'bad_file' })), 'image/png')); p.url = URL.createObjectURL(p.blob); p.c = null; }
  const names = [...new Set(group.map(({ u }) => (u.image ? u.f.name : `${u.f.name} 第 ${u.pages[0].p.i} 页`)))];
  const job = { id: uid(), label: names.length > 2 ? `${names[0]} 等 ${names.length} 份` : names.join('、'), state: 'ask', found: 0, error: '', pics, group, prompt: readPrompt({ pics, answerText, hint }) };
  job.take = (text) => takeRead(job, rings, at, text);
  return job;
}
/** 把贴回来的回答变成题。认不出来就抛出说明，什么都不存。 */
async function takeRead(job, rings, at, text) {
  const found = parseQuestions(text);
  if (!found.length) throw { say: /<question/.test(text) ? '回答没有复制完整，回 ChatGPT 重新复制一次' : /<none\s*\/>/.test(text) ? 'ChatGPT 说图里没有找到题目，看看图是不是都贴过去了' : '没认出题目。要复制 ChatGPT 回答里那个代码块，点它右上角的复制' };
  const { pics, group } = job;
  // 没写红圈编号，但题数和红圈数一样：按顺序对上
  if (rings.length && rings.length === found.length && found.some((q) => !rings[q.mark - 1])) found.forEach((q, i) => { q.mark = i + 1; });
  const saved = new Map();
  const originals = async (r) => {
    if (!saved.has(r)) saved.set(r, await Promise.all(r.sources.map(async (s) => ({ asset: await store.upload(await toBlob(s.c)), w: s.c.width, h: s.c.height }))));
    return saved.get(r);
  };
  const made = [];
  for (const [k, { mark, image, ...q }] of found.entries()) {
    const ring = rings[mark - 1], r = ring?.r || pics[image - 1]?.r || group[0];
    const figures = [];
    for (const f of q.figures) {
      const v = pics[f.image - 1];
      if (!v || v.r !== r) continue;                 // 图在下一页：留给手动框选
      const span = v.bottom - v.top, pad = 0.003, lim = (n) => Math.min(1, Math.max(0, n));
      const src = r.sources[v.src].c;
      const box = snapBox(src, [lim(f.box[0] / 1000 - pad), lim(v.top + (f.box[1] / 1000) * span - pad), lim(f.box[2] / 1000 + pad), lim(v.top + (f.box[3] / 1000) * span + pad)]);
      const cut = await cropBlob(src, box);
      figures.push({ asset: await store.upload(cut.blob), w: cut.w, h: cut.h, img: v.src, box });
    }
    if (q.figures.length > figures.length) q.unsure.push('有一张图没有裁下来。点“改题面”，从原图框一张');
    else if (figures.length) q.unsure.push('图是自动裁的，看看有没有裁歪。要改就点“改题面”，重新框选');
    made.push(newItem({ ...q, figures, imgs: await originals(r), source: r.u.f.name, page: r.u.image ? 0 : r.u.pages[0].p.i, mark: ring && r.sources.length === 1 ? { x: ring.m.x, y: ring.m.y } : null,
      createdAt: new Date(at + k).toISOString() }));
  }
  made.forEach((it) => store.put(it));
  job.state = 'done'; job.found = made.length; job.ids = made.map((x) => x.id);
  job.error = rings.length > made.length ? `标了 ${rings.length} 题，只读出 ${made.length} 题` : '';
  freeJob(job);
}
function freeJob(job) { job.pics?.forEach((p) => URL.revokeObjectURL(p.url)); job.pics = job.group = job.take = null; }
/** 不经过 ChatGPT：只存原图，题面自己填。 */
async function keepImageOnly(job) {
  const made = [];
  for (const r of job.group) {
    const imgs = [];
    for (const s of r.sources) imgs.push({ asset: await store.upload(await toBlob(s.c)), w: s.c.width, h: s.c.height });
    for (const m of r.marks.length ? r.marks : [null]) made.push(newItem({ imgs, source: r.u.f.name, page: r.u.image ? 0 : r.u.pages[0].p.i, subject: cap.hint || 'other', mark: m && !m.src ? { x: m.x, y: m.y } : null }));
  }
  made.forEach((it) => store.put(it));
  cap.jobs = cap.jobs.filter((j) => j !== job); freeJob(job);
  app.go('q-' + made[0].id);
}
function newItem(part) {
  return {
    v: 1, id: uid(), status: 'inbox', createdAt: new Date().toISOString(), subject: 'other', topic: '', point: '', kind: 'free', number: '',
    source: '', page: 0, passage: '', stem: '', choices: [], shuffle: true, figures: [], imgs: [], mark: null,
    my: '', answer: '', answerFrom: '', solution: '', solutionFrom: '', unsure: [], reason: '', ai: null, step: 0, due: '', attempts: [], ...part,
  };
}
