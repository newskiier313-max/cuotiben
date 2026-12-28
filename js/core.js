'use strict';
/* 基础：小工具、科目与知识点、日期、复习间隔、存储。 */

const $ = (id) => document.getElementById(id);

/** h('div', {class:'x', onclick: fn}, 'text', node) */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const k of [kids].flat(4)) if (k != null && k !== false) el.append(k);
  return el;
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = (x) => JSON.parse(JSON.stringify(x));

// ---------- 日期（一律用本地日期） ----------
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => ymd(new Date());
const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return ymd(d); };
const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5);
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const niceDay = (s) => { const d = parseDay(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
function fromNow(s) {
  const n = daysBetween(today(), s);
  if (n < 0) return `晚了 ${-n} 天`;
  return n === 0 ? '今天' : n === 1 ? '明天' : n === 2 ? '后天' : `${n} 天后`;
}

// ---------- 科目与知识点 ----------
// 按美国初高中的常见课程分，每门课的单元取通用的说法。
const SUBJECTS = [
  { id: 'math-ms', name: '初中数学', topics: [
    ['number', '有理数运算', 'Rational numbers and integers'], ['ratio', '比和比例', 'Ratios and proportions'], ['percent', '百分数', 'Percents'],
    ['expr', '代数式', 'Expressions'], ['eq', '方程与不等式', 'Equations and inequalities'], ['exp', '指数与根号', 'Exponents and radicals'],
    ['fn', '函数入门', 'Introduction to functions'], ['geo', '面积、体积与角', 'Area, volume, and angles'], ['pyth', '勾股定理', 'Pythagorean theorem'],
    ['trans', '图形变换', 'Transformations'], ['stat', '统计与概率', 'Statistics and probability']] },
  { id: 'algebra1', name: 'Algebra 1', topics: [
    ['lin-eq', '一次方程', 'Linear equations'], ['ineq', '不等式', 'Inequalities'], ['lin-fn', '一次函数与图像', 'Linear functions and graphs'],
    ['systems', '方程组', 'Systems of equations'], ['exp', '指数法则与指数函数', 'Exponents and exponential functions'], ['poly', '多项式与因式分解', 'Polynomials and factoring'],
    ['quad', '二次方程与函数', 'Quadratics'], ['rad', '根式', 'Radicals'], ['data', '数据分析', 'Data analysis'], ['word', '应用题列式', 'Modeling word problems']] },
  { id: 'geometry', name: 'Geometry', topics: [
    ['logic', '推理与证明', 'Reasoning and proof'], ['lines', '平行线与角', 'Parallel lines and angles'], ['cong', '全等三角形', 'Triangle congruence'],
    ['prop', '三角形性质', 'Properties of triangles'], ['sim', '相似', 'Similarity'], ['trig', '直角三角形与三角', 'Right triangles and trigonometry'],
    ['quad', '四边形与多边形', 'Quadrilaterals and polygons'], ['circle', '圆', 'Circles'], ['area', '面积与体积', 'Area and volume'],
    ['coord', '坐标几何', 'Coordinate geometry'], ['trans', '图形变换', 'Transformations']] },
  { id: 'algebra2', name: 'Algebra 2', topics: [
    ['fn', '函数与变换', 'Functions and transformations'], ['quad', '二次函数与复数', 'Quadratics and complex numbers'], ['poly', '多项式函数', 'Polynomial functions'],
    ['rat', '有理函数', 'Rational functions'], ['rad', '根式函数', 'Radical functions'], ['log', '指数与对数', 'Exponentials and logarithms'],
    ['seq', '数列与级数', 'Sequences and series'], ['trig', '三角函数', 'Trigonometric functions'], ['prob', '概率与统计', 'Probability and statistics']] },
  { id: 'precalc', name: 'Precalculus', topics: [
    ['fn', '函数', 'Functions'], ['poly', '多项式与有理函数', 'Polynomial and rational functions'], ['log', '指数与对数', 'Exponential and logarithmic functions'],
    ['trig', '三角函数', 'Trigonometric functions'], ['id', '三角恒等式与方程', 'Trigonometric identities and equations'], ['polar', '极坐标与向量', 'Polar coordinates and vectors'],
    ['conic', '圆锥曲线', 'Conic sections'], ['seq', '数列与级数', 'Sequences and series'], ['limit', '极限入门', 'Introduction to limits']] },
  { id: 'science-ms', name: '初中科学', topics: [
    ['life', '生命科学', 'Life science'], ['matter', '物质与化学变化', 'Matter and chemical changes'], ['force', '力与运动', 'Forces and motion'],
    ['energy', '能量与波', 'Energy and waves'], ['earth', '地球科学', 'Earth science'], ['space', '天文', 'Space science'], ['method', '实验方法', 'Scientific method']] },
  { id: 'biology', name: 'Biology', topics: [
    ['chem', '生命的化学', 'Chemistry of life'], ['cell', '细胞结构与运输', 'Cell structure and transport'], ['energy', '光合与呼吸', 'Photosynthesis and respiration'],
    ['div', '细胞分裂', 'Mitosis and meiosis'], ['gene', '遗传', 'Genetics'], ['dna', 'DNA 与蛋白质合成', 'DNA and protein synthesis'],
    ['evo', '进化', 'Evolution'], ['eco', '生态', 'Ecology'], ['body', '人体系统', 'Human body systems']] },
  { id: 'chemistry', name: 'Chemistry', topics: [
    ['atom', '原子结构', 'Atomic structure'], ['table', '元素周期律', 'Periodic trends'], ['bond', '化学键', 'Chemical bonding'],
    ['react', '化学方程式', 'Chemical reactions'], ['stoich', '化学计量', 'Moles and stoichiometry'], ['gas', '气体定律', 'Gas laws'],
    ['sol', '溶液与浓度', 'Solutions and concentration'], ['heat', '热化学', 'Thermochemistry'], ['rate', '速率与平衡', 'Kinetics and equilibrium'],
    ['acid', '酸碱', 'Acids and bases'], ['redox', '氧化还原', 'Redox']] },
  { id: 'physics', name: 'Physics', topics: [
    ['kin', '运动学', 'Kinematics'], ['force', '力与牛顿定律', "Forces and Newton's laws"], ['energy', '功与能', 'Work and energy'],
    ['mom', '动量', 'Momentum'], ['circ', '圆周运动与引力', 'Circular motion and gravitation'], ['wave', '波与声', 'Waves and sound'],
    ['light', '光学', 'Light and optics'], ['elec', '电与电路', 'Electricity and circuits'], ['mag', '磁', 'Magnetism']] },
  { id: 'english', name: 'English', topics: [
    ['main', '主旨与细节', 'Main idea and details'], ['infer', '推断与证据', 'Inference and evidence'], ['lit', '文学手法', 'Literary devices'],
    ['char', '人物、情节与主题', 'Character, plot, and theme'], ['vocab', '词汇', 'Vocabulary'], ['gram', '语法与标点', 'Grammar and punctuation'],
    ['write', '写作与论证', 'Writing and argument']] },
  { id: 'us-history', name: 'US History', topics: [
    ['colony', '殖民地与独立', 'Colonies and Revolution'], ['const', '宪法与建国', 'Constitution and early republic'], ['expand', '西进与内战前', 'Expansion and sectional conflict'],
    ['civil', '内战与重建', 'Civil War and Reconstruction'], ['indus', '工业化与进步时代', 'Industrialization and Progressive Era'], ['wars', '两次大战与大萧条', 'World wars and Depression'],
    ['modern', '冷战至今', 'Cold War to present']] },
  { id: 'world-history', name: 'World History', topics: [
    ['ancient', '古代文明', 'Ancient civilizations'], ['medieval', '中世纪', 'Medieval world'], ['ren', '文艺复兴与宗教改革', 'Renaissance and Reformation'],
    ['explore', '探索与殖民', 'Exploration and colonization'], ['rev', '革命与工业化', 'Revolutions and industrialization'], ['wars', '两次世界大战', 'World wars'],
    ['modern', '当代世界', 'Contemporary world']] },
  { id: 'civics', name: 'Government / Econ', topics: [
    ['gov', '政府结构', 'Structure of government'], ['rights', '权利与法院', 'Rights and courts'], ['elect', '选举与政党', 'Elections and parties'],
    ['micro', '供需与市场', 'Supply, demand, and markets'], ['macro', '宏观经济', 'Macroeconomics'], ['money', '个人理财', 'Personal finance']] },
  { id: 'language', name: '外语', topics: [
    ['vocab', '词汇', 'Vocabulary'], ['verb', '动词变位', 'Verb conjugation'], ['gram', '语法', 'Grammar'], ['read', '阅读', 'Reading'], ['listen', '听力', 'Listening']] },
  { id: 'other', name: '其他', topics: [] },
];
const subjectOf = (id) => SUBJECTS.find((s) => s.id === id) || SUBJECTS[SUBJECTS.length - 1];
const topicOf = (it) => subjectOf(it.subject).topics.find((t) => t[0] === it.topic) || null;
const topicName = (it) => topicOf(it)?.[1] || '未分知识点';
const KINDS = { choice: '单选', multi: '多选', fill: '填空', free: '解答' };
const ERROR_KINDS = ['概念不清', '审题偏差', '方法选错', '计算失误', '记忆模糊', '粗心看错', '掉进陷阱选项', '时间不够'];

// ---------- 复习间隔 ----------
const GAPS = [1, 3, 7, 21];

/** 做完一次后的新状态。没到期就做对的，不改变原来的安排。 */
function afterAttempt(item, { ok, guess = false, ans = '', note = '' }, day = today()) {
  const it = clone(item);
  const pass = ok && !guess;
  it.attempts = [...(it.attempts || []), { d: day, ok, ...(guess && { guess }), ...(ans && { ans }), ...(note && { note }) }].slice(-60);
  if (!pass) { it.status = 'active'; it.step = 0; it.due = addDays(day, GAPS[0]); delete it.masteredOn; }
  else if (it.status === 'active' && it.due <= day) {
    it.step = (it.step || 0) + 1;
    if (it.step >= GAPS.length) { it.status = 'mastered'; it.due = ''; it.masteredOn = day; }
    else it.due = addDays(day, GAPS[it.step]);
  }
  return it;
}

// ---------- 存储 ----------
const store = {
  items: new Map(), col: null, urls: new Map(),
  phase: 'loading',                       // loading | ready | none
  dirty: new Set(), busy: new Set(), failed: new Set(), confirmed: false, note: '',

  all() { return [...this.items.values()]; },
  get(id) { return this.items.get(id); },
  inbox() { return this.all().filter((x) => x.status === 'inbox').sort((a, b) => a.createdAt < b.createdAt ? -1 : 1); },
  due(day = today()) {
    return this.all().filter((x) => x.status === 'active' && x.due && x.due <= day)
      .sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : a.id < b.id ? -1 : 1);
  },
  put(item) {
    item.updatedAt = new Date().toISOString();
    this.items.set(item.id, item);
    this.queue(item.id);
    return item;
  },
  patch(id, part) {
    const it = this.items.get(id);
    return it ? this.put({ ...it, ...part }) : null;
  },
  remove(id) { this.items.delete(id); this.queue(id); },
  queue(id) { this.dirty.add(id); this.failed.delete(id); this.flush(id); app.sync(); },
  // 每个文档同一时间只写一次；写的过程中又改了，就接着写最新的那份。
  async flush(id) {
    if (this.busy.has(id) || !this.col) return;
    this.busy.add(id);
    let retried = false;
    while (this.dirty.has(id)) {
      this.dirty.delete(id);
      const it = this.items.get(id);
      const ref = this.col.doc('q-' + id);
      try { await (it ? ref.set(clone(it)) : ref.delete()); this.note = ''; }
      catch (e) {
        if (e?.code !== 'quota_exceeded' && !retried) { retried = true; this.dirty.add(id); await new Promise((r) => setTimeout(r, 900 + Math.random() * 900)); continue; }
        this.failed.add(id);
        this.note = e?.code === 'quota_exceeded' ? '存储满了，先删掉一些旧题' : '有内容没存上';
      }
    }
    this.busy.delete(id);
    this.tell();
    app.sync();
  },
  retry() { const ids = [...this.failed]; this.failed.clear(); ids.forEach((id) => this.queue(id)); },
  pendingLocal(id) { return this.dirty.has(id) || this.busy.has(id) || this.failed.has(id); },

  /** 全部存在这台电脑的浏览器里（IndexedDB）：items 是题，blobs 是图。 */
  async connect() {
    try {
      const db = this.db = await new Promise((ok, no) => {
        const r = indexedDB.open('cuotiben', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('items'); r.result.createObjectStore('blobs'); };
        r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
      });
      this.col = { doc: (key) => ({ set: (v) => this.tx('items', (s) => s.put(v, key)), delete: () => this.tx('items', (s) => s.delete(key)) }) };
      db.onversionchange = () => db.close();
      await this.load();
      this.phase = 'ready'; this.confirmed = true;
    } catch { this.phase = 'none'; }
    app.sync(); app.refresh();
    // 同时开着两个标签页时，一边存了，另一边跟着更新
    try { this.chan = new BroadcastChannel('cuotiben'); this.chan.onmessage = () => this.load().then(() => { app.sync(); app.refresh(); }).catch(() => {}); } catch {}
  },
  tell() { this.chan?.postMessage(1); },
  tx(name, fn, mode = 'readwrite') {
    return new Promise((ok, no) => {
      const t = this.db.transaction(name, mode), r = fn(t.objectStore(name));
      const bad = () => no({ code: t.error?.name === 'QuotaExceededError' ? 'quota_exceeded' : 'unavailable' });
      t.oncomplete = () => ok(r.result); t.onerror = bad; t.onabort = bad;
    });
  },
  async load() {
    const [items, keys, blobs] = await Promise.all([this.tx('items', (s) => s.getAll(), 'readonly'), this.tx('blobs', (s) => s.getAllKeys(), 'readonly'), this.tx('blobs', (s) => s.getAll(), 'readonly')]);
    if (keys.length === blobs.length) keys.forEach((k, i) => { if (!this.urls.has(k)) this.urls.set(k, URL.createObjectURL(blobs[i])); });
    const next = new Map(items.filter((x) => !this.pendingLocal(x.id)).map((x) => [x.id, x]));
    for (const [id, it] of this.items) if (this.pendingLocal(id)) next.set(id, it);
    this.items = next;
  },

  // 图片
  async upload(blob, id = uid()) {
    await this.tx('blobs', (s) => s.put(blob, id));
    this.urls.set(id, URL.createObjectURL(blob));
    return id;
  },
  url(id) { return this.urls.get(id) || ''; },
  assetsOf: (it) => [...(it.imgs || []), ...(it.figures || [])].map((x) => x.asset),
  /** 删掉没有别的题还在用的图片。 */
  dropAssets(ids) {
    const used = new Set(this.all().flatMap((x) => this.assetsOf(x)));
    for (const id of new Set(ids)) if (id && !used.has(id)) this.tx('blobs', (s) => s.delete(id)).then(() => { URL.revokeObjectURL(this.urls.get(id)); this.urls.delete(id); }).catch(() => {});
  },
};
