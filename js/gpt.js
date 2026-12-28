'use strict';
/* 和 ChatGPT 来回一趟的界面：左边把图和提示词带过去，右边把回答贴回来。录入页和“补充分析”共用。 */
const CHATGPT = 'https://chatgpt.com/';

/** 点一下复制，按钮上直接说结果。 */
function copyButton(text, make, cls = '') {
  const b = btn(text, async () => {
    try { await navigator.clipboard.write([make()]); b.textContent = '复制好了'; b.classList.add('copied'); }
    catch { b.textContent = '没复制上，再点一次'; }
    clearTimeout(b.timer); b.timer = setTimeout(() => { b.textContent = text; }, 2500);
  }, cls);
  return b;
}
const copyText = (text, get, cls) => copyButton(text, () => new ClipboardItem({ 'text/plain': new Blob([get()], { type: 'text/plain' }) }), cls);
const copyImage = (text, blob) => copyButton(text, () => new ClipboardItem({ 'image/png': blob }));

/** job: {pics:[{blob,url}], prompt, reply, take(text)}。take 认不出来时抛出 {say}。 */
function exchange(job, { onDone, more = null }) {
  const n = job.pics.length;
  const say = h('p', { class: 'bad', role: 'alert' }, job.error || '');
  const box = h('textarea', { id: 'reply-' + job.id, rows: 5, spellcheck: 'false', placeholder: '把 ChatGPT 的回答贴在这里', value: job.reply || '', oninput: () => { job.reply = box.value; go.disabled = !box.value.trim(); if (job.error) { job.error = ''; say.textContent = ''; } } });
  const go = btn('收进来', async () => {
    if (go.disabled) return;
    go.disabled = true; job.error = ''; say.textContent = '';
    try { await job.take(box.value); onDone(); }
    catch (e) { job.error = e?.say || errorText(e); say.textContent = job.error; go.disabled = false; }
  }, 'main', { disabled: !box.value.trim() });
  // 贴进来就直接认，不用再点一次
  box.addEventListener('paste', (e) => { if (!box.value.trim() && e.clipboardData?.getData('text')) setTimeout(() => go.click()); });
  return h('div', { class: 'swap' },
    h('div', { class: 'step' }, h('h3', null, h('b', null, '1'), n ? '把图和提示词贴给 ChatGPT' : '把提示词贴给 ChatGPT'),
      n ? h('ul', { class: 'pics' }, job.pics.map((p, i) => h('li', null, h('img', { src: p.url, alt: `第 ${i + 1} 张图` }), copyImage(n > 1 ? `复制图 ${i + 1}` : '复制图', p.blob)))) : null,
      n > 1 ? h('p', { class: 'mute' }, '按编号顺序贴，全部放进同一条消息。') : null,
      h('div', { class: 'btns' }, copyText('复制提示词', () => job.prompt), h('a', { class: 'button', href: CHATGPT, target: '_blank', rel: 'noopener' }, '打开 ChatGPT'))),
    h('div', { class: 'step' }, h('h3', null, h('b', null, '2'), '把回答贴回来'),
      h('p', { class: 'mute' }, '等它写完，点代码块右上角的复制。'), box, say, h('div', { class: 'btns' }, go, more)));
}

/** 请 ChatGPT 看看错在哪一步。一次最多 HELP_MAX 题。 */
async function askHelp(ids) {
  const items = ids.map((id) => store.get(id)).filter((x) => x && x.reason).slice(0, HELP_MAX);
  if (!items.length) return;
  const pics = [];
  for (const it of items) for (const f of it.figures) {
    if (pics.length >= BATCH) break;
    try {
      const bmp = await createImageBitmap(await (await fetch(store.url(f.asset))).blob()), c = canvas(bmp.width, bmp.height);
      c.getContext('2d').drawImage(bmp, 0, 0);
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
      if (blob) pics.push({ blob, url: URL.createObjectURL(blob), item: it.id });
    } catch { /* 图取不到就只发文字 */ }
  }
  const job = { id: 'help', pics, prompt: helpPrompt(items, pics), error: '', got: 0 };
  job.take = async (text) => {
    job.got = takeHelp(text, items.map((x) => x.id));
    if (!job.got) throw { say: /<review/.test(text) ? '回答没有复制完整，回 ChatGPT 重新复制一次' : '没认出来。要复制 ChatGPT 回答里那个代码块，点它右上角的复制' };
  };
  const d = openDialog('viewer help', h('header', null, h('b', null, `请 ChatGPT 看错因，${items.length} 题`), btn('关闭', () => d.close())),
    h('div', { class: 'scroller' }, exchange(job, { onDone: () => { d.close(); app.refresh(); if (app.key === 'q') views.q.fill(); app.toast(job.got < items.length ? `补充了 ${job.got} 题，还有 ${items.length - job.got} 题没认出来` : `${job.got} 题都补充好了`); } })));
  d.addEventListener('close', () => pics.forEach((p) => URL.revokeObjectURL(p.url)));
}

// ==================== 备份 ====================
const backup = {
  last() { try { return localStorage.getItem('backup-day') || ''; } catch { return ''; } },
  /** 有新内容，而且两周没备份了。 */
  stale() {
    const all = store.all(); if (all.length < 5) return false;
    const from = this.last() || all.map((x) => ymd(new Date(x.createdAt))).sort()[0];
    return daysBetween(from, today()) >= (this.last() ? 14 : 3);
  },
  async save() {
    const items = store.all(), ids = [...new Set(items.flatMap((x) => store.assetsOf(x)))];
    const parts = [`{"app":"cuotiben","v":1,"at":"${new Date().toISOString()}","items":${JSON.stringify(items)},"blobs":{`];
    let first = true;
    for (const id of ids) {
      const url = store.url(id); if (!url) continue;
      const blob = await (await fetch(url)).blob();
      const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
      parts.push(`${first ? '' : ','}${JSON.stringify(id)}:${JSON.stringify(data)}`); first = false;
    }
    parts.push('}}');
    const url = URL.createObjectURL(new Blob(parts, { type: 'application/json' }));
    h('a', { href: url, download: `错题本备份 ${today()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    try { localStorage.setItem('backup-day', today()); } catch {}
    return items.length;
  },
  /** 合并进来：同一道题留改得晚的那份，不会删掉现有的题。 */
  async load(file) {
    let data; try { data = JSON.parse(await file.text()); } catch { throw { say: '这个文件读不出来，选“错题本备份”开头的那个' }; }
    if (data?.app !== 'cuotiben' || !Array.isArray(data.items)) throw { say: '这不是错题本的备份文件' };
    let n = 0;
    for (const raw of data.items) {
      if (!raw || typeof raw.id !== 'string' || !/^[\w-]{1,40}$/.test(raw.id)) continue;
      const mine = store.get(raw.id);
      if (mine && (mine.updatedAt || '') >= (raw.updatedAt || '')) continue;
      const it = newItem(raw);
      for (const id of store.assetsOf(it)) {
        const src = data.blobs?.[id];
        if (store.url(id) || typeof src !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/.test(src)) continue;
        await store.upload(await (await fetch(src)).blob(), id);
      }
      store.items.set(it.id, it); store.queue(it.id); n++;
    }
    return n;
  },
  open() {
    const say = h('p', { role: 'status' }), last = this.last();
    const input = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': '选备份文件', onchange: async () => {
      const f = input.files[0]; input.value = ''; if (!f) return;
      say.textContent = '正在恢复…';
      try { const n = await this.load(f); say.textContent = n ? `恢复了 ${n} 题` : '备份里的题这里都有了，没有要加的'; app.refresh(); } catch (e) { say.textContent = e?.say || errorText(e); }
    } });
    const save = btn('下载备份', async () => {
      save.disabled = true; say.textContent = '正在打包…';
      try { say.textContent = `${await this.save()} 题已经放进备份文件，在“下载”文件夹里`; } catch (e) { say.textContent = errorText(e); }
      save.disabled = false; app.refresh();
    }, 'main', { disabled: !store.all().length });
    const d = openDialog('viewer small', h('header', null, h('b', null, '备份和恢复'), btn('关闭', () => d.close())), h('div', { class: 'scroller' },
      h('p', null, '错题只存在这台电脑的这个浏览器里。清除浏览数据、换浏览器或换电脑，题就不在了，所以隔一阵下载一份备份。'),
      h('p', { class: 'mute' }, last ? `上次备份：${niceDay(last)}` : '还没有备份过'),
      h('div', { class: 'btns' }, save, input, btn('从备份恢复', () => input.click())), say));
  },
  note(root) {
    if (!this.stale()) return;
    root.querySelector('.hero').after(h('div', { class: 'wrap deskwrap' }, h('section', { class: 'desk' }, h('div', null, h('b', null, this.last() ? '两周没备份了' : '还没有备份过'), h('p', { class: 'mute' }, '题只存在这个浏览器里，下载一份备份更稳妥。')), h('div', { class: 'btns' }, btn('去备份', () => this.open(), 'main')))));
  },
};
