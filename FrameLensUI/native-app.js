const MB = 1 / 1024;

const ic = (name, extra = '') => `<svg class="ic ${extra}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
const esc = (value = '') => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

function formatSize(gb) {
  if (!Number.isFinite(gb) || gb <= 0) return '0 MB';
  if (gb >= 1) return gb.toFixed(2) + ' GB';
  const mb = gb * 1024;
  if (mb >= 100) return Math.round(mb) + ' MB';
  return (Math.round(mb * 10) / 10).toFixed(1).replace(/\.0$/, '') + ' MB';
}

function formatMetric(gb) {
  if (gb >= 1) return { value: gb.toFixed(1), unit: 'GB' };
  return { value: String(Math.round(gb * 1024)), unit: 'MB' };
}

function parseClock(text) {
  const parts = String(text).split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return (parts[0] || 0) * 60 + (parts[1] || 0);
}

function fmtClock(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
}

function segPct(hit, duration) {
  if (!hit || !duration) return { left: 0, width: 0 };
  const [a, b] = hit.split(/[–-]/);
  const total = parseClock(duration);
  const start = parseClock(a);
  const end = parseClock(b);
  if (!total) return { left: 0, width: 0 };
  return { left: clamp((start / total) * 100, 0, 100), width: clamp(((end - start) / total) * 100, 1.5, 100) };
}

function setRangeFill(input) {
  if (!input) return;
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const val = Number(input.value);
  const pct = max === min ? 0 : ((val - min) / (max - min)) * 100;
  input.style.setProperty('--pct', pct + '%');
}

function scoreDims(score) {
  return {
    构图: clamp(Math.round(score + 1), 60, 99),
    色彩: clamp(Math.round(score + 2), 60, 99),
    主体: clamp(Math.max(60, score - 1), 60, 99),
    音频: clamp(Math.round(score + 1), 60, 99)
  };
}

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

const groups=[],assets={},queries={image:[],clip:[]},initialQueue=[],initialTrash=[];
const state = {
  view: 'review',
  review: {
    filter: 'all',
    query: '',
    activeGroupId: 'g1',
    groupChecks: new Set(),
    keepChoice: {},
    cleanup: {},
    resolved: new Set(),
    ignored: new Set(),
    lastScan: '尚未扫描',
    scanning: false
  },
  search: {
    mode: 'image',
    queryIndex: 0,
    scope: 'all',
    threshold: 82,
    dims: new Set(['构图', '主体', '色彩']),
    sort: 'score',
    loading: false,
    duration: '0.38',
    searchToken: 0,
    history: ['qc1', 'qc3', 'qc2', 'qi1']
  },
  queue: initialQueue.map((task) => ({ ...task, items: task.items.slice() })),
  nextTaskId: 1043,
  trash: initialTrash.map((item) => ({ ...item })),
  settings: {
    exact: true,
    visual: true,
    visualThreshold: 90,
    clip: true,
    minClip: 3,
    keepPolicy: 'quality'
  },
  modal: null,
  paletteIndex: 0
};

groups.forEach((g) => {
  const keep = g.items.find((item) => item.rec) || g.items[0];
  state.review.keepChoice[g.id] = keep.id;
  state.review.cleanup[g.id] = new Set(g.items.filter((item) => item.id !== keep.id).map((item) => item.id));
});

/* ------------------------------------------------------------------ */
/* Review                                                              */
/* ------------------------------------------------------------------ */

function getGroup(id) { return groupById.get(id) || null; }
function pendingGroups() { return groups.filter((g) => !state.review.resolved.has(g.id) && !state.review.ignored.has(g.id)); }
function getCleanupIds(g) {
  const keepId = state.review.keepChoice[g.id];
  const set = state.review.cleanup[g.id] || new Set();
  return g.items.filter((item) => !item.protected && item.id !== keepId && set.has(item.id)).map((item) => item.id);
}
function groupFreed(g) {
  const selected = new Set(getCleanupIds(g));
  return g.items.reduce((sum,it)=>sum+(selected.has(it.id)?it.size:0),0);
}
function matchLabel(g) {
  if (g.match === 'exact') return '完全一致';
  if (g.match === 'clip') return '片段重复';
  return `视觉相似 ${g.similarity}%`;
}

function activePendingGroup() {
  const pending = pendingGroups();
  let g = pending.find((item) => item.id === state.review.activeGroupId);
  if (!g && pending.length) {
    g = pending[0];
    state.review.activeGroupId = g.id;
  }
  return g || null;
}

function visibleGroups() {
  let list = pendingGroups();
  if (state.review.filter !== 'all') list = list.filter((g) => g.kind === state.review.filter);
  const q = state.review.query.trim().toLowerCase();
  if (q) list = list.filter((g) => (g.title + ' ' + g.items.map((item) => item.name).join(' ')).toLowerCase().includes(q));
  return list;
}

function updateSidebar() {
  const pending = pendingGroups();
  const reclaim = uniqueStats(pending).size;
  const reviewBadge = $('#nav-review-count');
  reviewBadge.textContent = pending.length;
  reviewBadge.hidden = pending.length === 0;
  const trashBadge = $('#nav-trash-count');
  trashBadge.textContent = state.trash.length;
  trashBadge.hidden = state.trash.length === 0;
  const running = state.queue.filter((t) => t.status === 'running').length;
  const queueBadge = $('#nav-queue-count');
  queueBadge.textContent = running;
  queueBadge.hidden = running === 0;
  const storageFree = $('#storage-free');
  if (storageFree) storageFree.textContent = `待隔离 ${formatSize(reclaim)}`;
}

function renderReviewMetrics() {
  const added = state.queue.filter(t=>t.time==='刚刚');
  const weekly = 12.4 + added.reduce((n,t)=>n+t.freed,0);
  const weeklyCount = 18 + added.reduce((n,t)=>n+t.files,0);
  const pending = pendingGroups();
  const stats=uniqueStats(pending), files=stats.files;
  const cleanupFiles = stats.count;
  const reclaim = stats.size;
  const videos = pending.filter((g) => g.kind === 'video').length;
  const images = pending.length - videos;
  const metric = formatMetric(reclaim);
  const root = $('#review-metrics');
  root.innerHTML = `
    <div class="metric">
      <div class="metric-label">${ic('copy')}待审核分组</div>
      <div class="metric-value">${pending.length}<span class="unit">组</span></div>
      <div class="metric-foot">视频 ${videos} 组 · 图片 ${images} 组</div>
    </div>
    <div class="metric">
      <div class="metric-label">${ic('folder')}涉及文件</div>
      <div class="metric-value">${files}<span class="unit">个</span></div>
      <div class="metric-foot">其中 ${cleanupFiles} 个已勾选清理</div>
    </div>
    <div class="metric accent">
      <div class="metric-label">${ic('drive')}预计隔离量</div>
      <div class="metric-value">${metric.value}<span class="unit">${metric.unit}</span></div>
      <div class="metric-foot">隔离占用空间，未永久删除</div>
    </div>
    <div class="metric">
      <div class="metric-label">${ic('shield')}本周已清理</div>
      <div class="metric-value">${weekly.toFixed(1)}<span class="unit">GB</span></div>
      <div class="metric-foot"><span class="up">${weeklyCount} 个文件</span> · 全部可回溯</div>
    </div>`;
}

function renderGroupChrome() {
  const pending = pendingGroups();
  const videos = pending.filter((g) => g.kind === 'video').length;
  const images = pending.length - videos;
  const note = $('#group-count-note');
  if (note) note.textContent = `${pending.length} 组待审核`;
  const tabs = $('#group-tabs');
  if (!tabs) return;
  $$('.tab', tabs).forEach((tab) => {
    const filter = tab.dataset.filter;
    tab.classList.toggle('active', filter === state.review.filter);
    const em = $('em', tab);
    if (em) em.textContent = filter === 'all' ? pending.length : filter === 'video' ? videos : images;
  });
}

function groupItemHTML(g) {
  const checked = state.review.groupChecks.has(g.id);
  const selected = state.review.activeGroupId === g.id;
  const total = g.items.reduce((n, item) => n + item.size, 0);
  return `
    <div class="group-item ${selected ? 'selected' : ''}" data-group="${g.id}" role="button" tabindex="0" aria-pressed="${selected}">
      <button class="gcheck ${checked ? 'checked' : ''}" data-action="toggle-group-check" data-group="${g.id}" aria-label="选择分组 ${esc(g.title)}" title="选择此分组">${ic('check')}</button>
      <div class="gthumb">
        <div class="scene" data-scene="${g.scene}"></div>
        <div class="scene back" data-scene="${g.items[1] ? g.items[1].scene : g.scene}"></div>
        <span class="gcount">${g.items.length}</span>
      </div>
      <div class="gmain">
        <div class="gtitle" title="${esc(g.title)}">${esc(g.title)}</div>
        <div class="gsub">${g.items.length} 个文件 · 共 ${formatSize(total)}</div>
        <div class="gmeta"><span class="badge ${g.match}">${matchLabel(g)}</span><span class="gtype">${g.kind === 'video' ? '视频' : '图片'}</span></div>
      </div>
      ${ic('chevron-right', 'gchev')}
    </div>`;
}

function updateSelectAllState() {
  const btn = $('#select-all-groups');
  if (!btn) return;
  const visible = visibleGroups();
  const all = visible.length > 0 && visible.every((g) => state.review.groupChecks.has(g.id));
  btn.classList.toggle('active', all);
  btn.title = all ? '取消全选当前列表' : '全选当前列表';
  btn.setAttribute('aria-label', btn.title);
}

function renderGroupList() {
  const list = $('#group-list');
  if (!list) return;
  const scroll = list.scrollTop;
  const visible = visibleGroups();
  if (!visible.length) {
    list.innerHTML = `
      <div class="list-empty">
        ${ic('search')}
        <strong>没有匹配的分组</strong>
        换个关键词，或清除当前筛选条件。<br>
        <button class="link-btn" data-action="clear-group-filter">清除筛选</button>
      </div>`;
  } else {
    list.innerHTML = visible.slice(0,pageLimit).map(groupItemHTML).join('') + (visible.length>pageLimit?'<button class="btn btn-outline" onclick="moreGroups()">加载更多分组</button>':'');
    hydrateScenes(list);
    list.scrollTop = scroll;
  }
  updateSelectAllState();
}

function fileCardHTML(g, item, keepId, cleanupIds) {
  const kept = item.id === keepId;
  const checked = !kept && cleanupIds.includes(item.id);
  const isVideo = g.kind === 'video';
  const specs = isVideo
    ? [['分辨率', item.dims], ['大小', formatSize(item.size)], ['时长', item.duration], ['封装', item.fmt]]
    : [['分辨率', item.dims], ['大小', formatSize(item.size)], ['格式', item.fmt], ['修改', item.date]];
  return `
    <article class="file-card ${kept ? 'kept' : ''} ${checked ? 'checked' : ''}">
      <div class="fc-media">
        <div class="scene" data-scene="${item.scene}"></div>
        <button class="fc-check ${kept ? 'kept-mark' : ''} ${checked ? 'checked' : ''}" data-action="toggle-clean" data-item="${item.id}" ${kept||item.protected ? 'disabled' : ''} aria-label="${kept ? '保留项，不参与清理' : '选择清理 ' + esc(item.name)}" title="${kept ? '保留项，不参与清理' : '选择清理'}">${ic('check')}</button>
        ${kept ? `<span class="fc-flag">${ic('check')}${item.rec ? '建议保留' : '保留项'}</span>` : ''}
        ${isVideo ? `<span class="fc-dur">${item.duration}</span>` : ''}
      </div>
      <div class="fc-body">
        <h3 class="fc-name" title="${esc(item.name)}">${item.protected?'🔒 ':''}${esc(item.name)}</h3>
        <p class="fc-path" title="${esc(item.path)}">${esc(item.path)}</p>
        <div class="fc-specs">
          ${specs.map(([label, value]) => `<div class="fc-spec"><span>${label}</span><strong title="${esc(value)}">${esc(value)}</strong></div>`).join('')}
        </div>
        <div class="fc-foot">
          ${kept
            ? `<button class="keep-btn is-kept" disabled>${ic('check')}保留项</button>`
            : `<button class="keep-btn" data-action="set-keep" data-item="${item.id}">${ic('check')}设为保留</button>`}
          <button class="fc-preview" data-action="preview-item" data-item="${item.id}" aria-label="预览 ${esc(item.name)}" title="预览">${ic('eye')}</button>
        </div>
      </div>
    </article>`;
}

function evidenceHTML(g) {
  let evs = [];
  if (g.match === 'exact') {
    const first = g.items[0];
    evs = [
      { label: '内容指纹 · SHA-256', value: g.hash, mono: true, desc: '所有文件字节级完全一致，与文件名无关' },
      {
        label: g.kind === 'video' ? '分辨率 / 时长 / 码率' : '分辨率 / 格式 / 修改日期',
        value: g.kind === 'video' ? `${first.dims} · ${first.duration}` : `${first.dims} · ${first.fmt}`,
        desc: g.kind === 'video' ? `${first.bitrate} · ${first.fmt} · 文件大小一致` : `${first.date} · 文件大小一致`
      },
      { label: '保留建议', value: g.keepShort, desc: g.keepReason }
    ];
  } else if (g.match === 'similar') {
    evs = [
      { label: '画面相似度', value: g.similarity.toFixed(1) + '%', desc: '依据画面明暗与色彩特征', meter: g.similarity },
      { label: '关键差异', value: g.diffValue, desc: g.diffNote },
      { label: '保留建议', value: g.keepShort, desc: g.keepReason }
    ];
  } else {
    evs = [
      { label: '片段重合范围', value: g.clipRange, mono: true, desc: g.clipNote },
      { label: '音频指纹', value: '一致 · 98.7%', desc: '对白与环境声完全重合', meter: 98.7, green: true },
      { label: '保留建议', value: '保留完整原片', desc: g.keepReason }
    ];
  }
  return `
    <section class="evidence">
      <div class="evidence-head">
        <h3>${ic('shield')}判定依据</h3>
        <span class="evidence-note">${ic('lock')}人工确认后才会执行清理</span>
      </div>
      <div class="evidence-grid">
        ${evs.map((ev) => `
          <div class="ev-item">
            <div class="ev-label">${ev.label}</div>
            <div class="ev-value ${ev.mono ? 'mono' : ''}">${ev.value}</div>
            ${ev.meter ? `<div class="meter ${ev.green ? 'green' : ''}"><i style="width:${Math.min(100, ev.meter)}%"></i></div>` : ''}
            <div class="ev-desc">${ev.desc}</div>
          </div>`).join('')}
      </div>
    </section>`;
}

function renderDetail(resetScroll = true) {
  const panel = $('#detail-panel');
  if (!panel) return;
  const prevScroll = resetScroll ? 0 : ($('.detail-scroll', panel) ? $('.detail-scroll', panel).scrollTop : 0);
  const pending = pendingGroups();
  const g = activePendingGroup();
  if (!g) {
    panel.innerHTML = `
      <div class="detail-empty">
        <div class="empty-icon">${ic('check-circle')}</div>
        <h3>全部重复组已处理完成</h3>
        <p>当前没有待审核的重复文件。已清理的文件会暂存在回收站，可随时恢复。</p>
        <div class="foot-actions">
          <button class="btn btn-outline btn-sm" data-view="queue">${ic('queue')}查看处理队列</button>
          <button class="btn btn-ghost btn-sm" data-view="search">${ic('scan')}去相似检索</button>
        </div>
      </div>`;
    return;
  }
  const idx = pending.findIndex((item) => item.id === g.id) + 1;
  const keepId = state.review.keepChoice[g.id];
  const cleanupIds = getCleanupIds(g);
  const freed = g.items.filter((item) => cleanupIds.includes(item.id)).reduce((sum, item) => sum + item.size, 0);
  const total = g.items.reduce((sum, item) => sum + item.size, 0);
  panel.innerHTML = `
    <div class="detail-scroll">
      <div class="detail-head">
        <div class="detail-kicker">
          <span class="idx">第 ${String(idx).padStart(2, '0')} 组 / 共 ${String(pending.length).padStart(2, '0')} 组</span>
          <span class="badge ${g.match}">${matchLabel(g)}</span>
          <span class="detail-type">${g.kind === 'video' ? '视频' : '图片'}</span>
        </div>
        <h2>${esc(g.title)}</h2>
        <div class="detail-sub"><span>${g.items.length} 个文件</span><span class="sep">·</span><span>共 ${formatSize(total)}</span><span class="sep">·</span><span>${esc(g.desc)}</span></div>
      </div>
      <div class="file-grid">
        ${g.items.map((item) => fileCardHTML(g, item, keepId, cleanupIds)).join('')}
      </div>
      ${evidenceHTML(g)}
    </div>
    <div class="detail-foot">
      <div class="foot-summary">
        ${cleanupIds.length
          ? `<span>将清理 <strong>${cleanupIds.length} 个文件</strong></span><span class="dot-sep"></span><span>保留 <strong>${g.items.length-cleanupIds.length} 个</strong></span><span class="dot-sep"></span><span>预计隔离 <strong class="accent">${formatSize(freed)}</strong></span>`
          : `<span>未勾选清理项，所有文件均保留</span>`}
      </div>
      <div class="foot-actions">
        <button class="btn btn-ghost btn-sm" data-action="ignore-group" data-group="${g.id}">忽略此组</button>
        <button class="btn btn-accent btn-sm" data-action="confirm-current" data-group="${g.id}" ${cleanupIds.length === 0 ? 'disabled' : ''}>${ic('trash')}确认清理 ${cleanupIds.length} 项</button>
      </div>
    </div>`;
  hydrateScenes(panel);
  const scroller = $('.detail-scroll', panel);
  if (scroller) scroller.scrollTop = prevScroll;
}

function renderBatchBar() {
  const bar = $('#batch-bar');
  if (!bar) return;
  const layout = $('.review-layout');
  if (state.view !== 'review') {
    bar.hidden = true;
    bar.innerHTML = '';
    if (layout) layout.classList.remove('batch-active');
    return;
  }
  const selected = pendingGroups().filter((g) => state.review.groupChecks.has(g.id));
  if (!selected.length) {
    bar.hidden = true;
    bar.innerHTML = '';
    if (layout) layout.classList.remove('batch-active');
    return;
  }
  const stats=uniqueStats(selected), files=stats.count;
  const freed = stats.size;
  bar.hidden = false;
  if (layout) layout.classList.add('batch-active');
  bar.innerHTML = `
    <div class="batch-info">
      <span>已选 <strong>${selected.length} 组</strong></span><span class="dot-sep"></span>
      <span>清理 <strong>${files} 个文件</strong></span><span class="dot-sep"></span>
      <span>预计隔离 <strong class="accent">${formatSize(freed)}</strong></span>
    </div>
    <div class="batch-actions">
      <button class="btn btn-ghost btn-sm" data-action="clear-group-checks">取消选择</button>
      <button class="btn btn-accent btn-sm" data-action="confirm-batch" ${files === 0 ? 'disabled' : ''}>${ic('trash')}批量清理 ${selected.length} 组</button>
    </div>`;
}

function renderReview() {
  const pending = pendingGroups();
  if (!pending.some((g) => g.id === state.review.activeGroupId)) {
    state.review.activeGroupId = pending.length ? pending[0].id : null;
  }
  renderReviewMetrics();
  renderGroupChrome();
  renderGroupList();
  renderDetail(true);
  renderBatchBar();
  updateSidebar();
}

function selectGroup(id) {
  if (!pendingGroups().some((g) => g.id === id)) return;
  state.review.activeGroupId = id;
  $$('#group-list .group-item').forEach((el) => {
    const selected = el.dataset.group === id;
    el.classList.toggle('selected', selected);
    el.setAttribute('aria-pressed', String(selected));
  });
  renderDetail(true);
}

function toggleGroupCheck(gid, btn) {
  if (!pendingGroups().some((g) => g.id === gid)) return;
  if (state.review.groupChecks.has(gid)) state.review.groupChecks.delete(gid);
  else state.review.groupChecks.add(gid);
  if (btn) btn.classList.toggle('checked', state.review.groupChecks.has(gid));
  renderBatchBar();
  updateSelectAllState();
}

function toggleSelectAllVisible() {
  const visible = visibleGroups();
  if (!visible.length) return;
  const all = visible.every((g) => state.review.groupChecks.has(g.id));
  visible.forEach((g) => {
    if (all) state.review.groupChecks.delete(g.id);
    else state.review.groupChecks.add(g.id);
  });
  renderGroupList();
  renderBatchBar();
}

function toggleClean(itemId) {
  const g = activePendingGroup();
  if (!g) return;
  if (state.review.keepChoice[g.id] === itemId) return;
  const set = state.review.cleanup[g.id];
  if (set.has(itemId)) set.delete(itemId);
  else set.add(itemId);
  renderReviewMetrics();
  renderBatchBar();
  renderDetail(false);
  updateSidebar();
}

function setKeep(itemId) {
  const g = activePendingGroup();
  if (!g) return;
  const prev = state.review.keepChoice[g.id];
  if (prev === itemId) return;
  if (!g.items.some((item) => item.id === itemId)) return;
  state.review.keepChoice[g.id] = itemId;
  const set = state.review.cleanup[g.id];
  set.delete(itemId);
  if (prev && g.match==='exact' && !g.items.find(i=>i.id===prev)?.protected) set.add(prev);
  renderReviewMetrics();
  renderBatchBar();
  renderDetail(false);
  updateSidebar();
}

function clearGroupFilter() {
  state.review.filter = 'all';
  state.review.query = '';
  const input = $('#group-search');
  if (input) input.value = '';
  renderGroupChrome();
  renderGroupList();
}

function ignoreGroup(gid) {
  const g = getGroup(gid);
  if (!g || !pendingGroups().some((item) => item.id === gid)) return;
  const snapshot = {
    ignored: new Set(state.review.ignored),
    activeGroupId: state.review.activeGroupId,
    groupChecks: new Set(state.review.groupChecks)
  };
  state.review.ignored.add(gid);
  state.review.groupChecks.delete(gid);
  const pending = pendingGroups();
  if (!pending.some((item) => item.id === state.review.activeGroupId)) {
    state.review.activeGroupId = pending.length ? pending[0].id : null;
  }
  renderReview();
  updateSidebar();
  showToast('已忽略此分组，不再提示重复', {
    undo: () => {
      state.review.ignored = snapshot.ignored;recordReview(g);
      state.review.activeGroupId = snapshot.activeGroupId;
      state.review.groupChecks = snapshot.groupChecks;
      renderReview();
      updateSidebar();
    }
  });
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

function currentQuery() {
  const list = queries[state.search.mode] || queries.image;
  return list[state.search.queryIndex] || list[0];
}

function findQueryById(id) {
  for (const mode of ['image', 'clip']) {
    const index = queries[mode].findIndex((q) => q.id === id);
    if (index >= 0) return { query: queries[mode][index], mode, index };
  }
  return null;
}

function computeSearch() {
  const q = currentQuery();
  let list = q.matches.map((m) => ({ ...assets[m.asset], assetId: m.asset, score: m.score, hit: m.hit || null }));
  if (state.search.scope === 'video') list = list.filter((r) => r.type === 'video');
  if (state.search.scope === 'image') list = list.filter((r) => r.type === 'image');
  list = list.filter((r) => r.score >= state.search.threshold);
  if (!list.length) return { all: [], top: null, rest: [] };
  const top = list.slice().sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))[0];
  const rest = list.filter((r) => r.assetId !== top.assetId);
  if (state.search.sort === 'score') rest.sort((a, b) => b.score - a.score);
  else if (state.search.sort === 'new') rest.sort((a, b) => b.date.localeCompare(a.date));
  else if (state.search.sort === 'size') rest.sort((a, b) => b.size - a.size);
  return { all: [top, ...rest], top, rest };
}

function renderHistoryChips() {
  const current = currentQuery();
  const ids = state.search.history.filter((id) => id !== current.id).slice(0, 3);
  const items = ids.map((id) => findQueryById(id)).filter(Boolean);
  if (!items.length) return '<span style="font-size:10.5px;color:var(--faint)">暂无历史记录</span>';
  return items.map(({ query }) => `
    <button class="history-chip" data-action="load-history" data-query="${query.id}" title="${esc(query.file)}">
      ${ic(query.mode === 'clip' ? 'film' : 'image')}<span>${esc(query.short)}</span>
    </button>`).join('');
}

function renderQueryPreview() {
  const q = currentQuery();
  if (state.search.mode !== 'clip') {
    return `
      <div class="query-dropzone">
        <div class="query-media">
          <div class="qm-stage">
            <div class="scene" data-scene="${q.scene}"></div>
            <div class="qm-top">
              <span class="glass-chip">${ic('image')}参考图片</span>
              <button class="btn-glass" data-action="cycle-query">${ic('upload')}替换图片</button>
            </div>
          </div>
          <div class="qm-cap">
            <div class="qm-cap-main"><strong>${esc(q.file)}</strong><span>${esc(q.meta)} · ${esc(q.desc)}</span></div>
            <span class="qm-hint">支持 Ctrl + V 粘贴</span>
          </div>
        </div>
      </div>`;
  }
  const seg = q.segment;
  const left = (seg.start / seg.total) * 100;
  const width = ((seg.end - seg.start) / seg.total) * 100;
  const ticks = [0, Math.round(seg.total / 3), Math.round((seg.total * 2) / 3), seg.total].map(fmtClock);
  const frames = Array.from({ length: 6 }, () => `<div class="scene" data-scene="${q.scene}"></div>`).join('');
  return `
    <div class="query-dropzone">
      <div class="query-media">
        <div class="qm-stage">
          <div class="scene" data-scene="${q.scene}"></div>
          <div class="qm-top">
            <span class="glass-chip">${ic('film')}视频片段</span>
            <button class="btn-glass" data-action="cycle-query">${ic('upload')}替换视频</button>
          </div>
          <button class="qm-play" data-action="open-query-preview" aria-label="预览查询片段">${ic('play')}</button>
        </div>
        <div class="qm-cap">
          <div class="qm-cap-main"><strong>${esc(q.file)}</strong><span>${esc(q.meta)} · ${esc(q.desc)}</span></div>
        </div>
        <div class="clip-editor">
          <div class="clip-labels">
            <span>截取片段</span>
            <strong>${fmtClock(seg.start)} — ${fmtClock(seg.end)}<em>${seg.end - seg.start} 秒</em></strong>
          </div>
          <div class="clip-track">
            <div class="clip-frames">${frames}</div>
            <div class="clip-range" style="left:${left}%;width:${width}%"></div>
          </div>
          <div class="clip-ticks">${ticks.map((t) => `<span>${t}</span>`).join('')}</div>
          <div class="clip-note">${ic('info')}<span>按 ${seg.end - seg.start} 秒片段提取画面特征，可拖动选区两端调整范围。</span></div>
        </div>
      </div>
    </div>`;
}

function syncSearchButton() {
  const btn = $('#run-search-btn');
  if (!btn) return;
  if (state.search.loading) {
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span><span>检索中…</span>`;
  } else {
    btn.disabled = false;
    btn.innerHTML = `${ic('scan')}<span>开始检索</span>`;
  }
}

function renderSearchControls() {
  const s = state.search;
  $$('#query-mode button').forEach(btn=>{
    const active=btn.dataset.mode===s.mode;
    btn.classList.toggle('active',active);
    btn.setAttribute('aria-selected',String(active));
  });
  if(s.mode==='photo')s.scope='image';
  $$('#scope-chips [data-scope]').forEach(btn=>btn.hidden=s.mode==='photo'&&btn.dataset.scope!=='image');
  $$('#scope-chips .chip').forEach((btn) => btn.classList.toggle('active', btn.dataset.scope === s.scope));
  const thresholdVal = $('#threshold-val');
  if (thresholdVal) thresholdVal.textContent = s.threshold + '%';
  const range = $('#threshold-range');
  if (range) {
    range.value = s.threshold;
    setRangeFill(range);
  }
  $$('#dimension-chips .chip').forEach((btn) => {
    const dim = btn.dataset.dim;
    const audio = dim === '音频';
    const active = s.dims.has(dim);
    btn.classList.toggle('active', active);
    btn.classList.toggle('dim-audio', audio);
    btn.classList.toggle('is-disabled', audio && s.mode !== 'clip' && !active);
    btn.title = audio && s.mode !== 'clip' ? '音频维度仅在片段搜片时生效' : '';
  });
  const clipExtra = $('#clip-extra');
  if (clipExtra) clipExtra.hidden = s.mode !== 'clip';
  const preview = $('#query-preview');
  if (preview) {
    preview.innerHTML = renderQueryPreview();
    hydrateScenes(preview);
  }
  const history = $('#history-chips');
  if (history) history.innerHTML = renderHistoryChips();
  const sort = $('#result-sort');
  if (sort && sort.value !== s.sort) sort.value = s.sort;
  syncSearchButton();
}

function dimBar(label, value) {
  return `<div class="tm-dim"><span>${label}<b>${value}%</b></span><div class="meter"><i style="width:${value}%"></i></div></div>`;
}

function topMatchHTML(top, q) {
  const isVideo = top.type === 'video';
  const hasHit = Boolean(top.hit);
  const dims = scoreDims(top.score);
  const pct = hasHit ? segPct(top.hit, top.duration) : null;
  let media = `
    <div class="scene" data-scene="${top.scene}"></div>
    <div class="tm-top">
      <span class="glass-chip">${ic(isVideo ? 'film' : 'image')}${isVideo ? '视频' : '图片'} · ${top.fmt}${isVideo ? ' · ' + top.duration : ''}</span>
      <span class="tm-rank">${hasHit ? '片段命中' : isVideo ? '同源视频' : top.isSelf ? '参考图本身' : top.exact ? '内容完全一致' : '相似图片'}</span>
    </div>`;
  if (hasHit) {
    media += `
      <button class="tm-play" data-action="open-result" data-id="${top.assetId}" aria-label="预览命中片段">${ic('play')}</button>
      <div class="tm-timeline">
        <div class="tm-track"><span class="hit" style="left:${pct.left}%;width:${pct.width}%"></span></div>
        <div class="tm-times"><span>00:00</span><span class="hit-label">命中 ${top.hit}</span><span>${top.duration}</span></div>
      </div>`;
  } else if (isVideo) {
    media += `
      <button class="tm-play" data-action="open-result" data-id="${top.assetId}" aria-label="预览视频">${ic('play')}</button>
      <div class="tm-media-note"><span class="glass-chip">${ic('film')}${top.dims} · ${top.duration}</span></div>`;
  } else {
    media += `
      <button class="tm-play is-eye" data-action="open-result" data-id="${top.assetId}" aria-label="查看大图">${ic('eye')}</button>
      <div class="tm-media-note"><span class="glass-chip">${ic('image')}${top.dims} · ${top.fmt}</span></div>`;
  }

  let body = `<div class="tm-body">
    <div class="tm-kicker">最佳匹配 · TOP MATCH<span class="tm-score"><strong>${top.score}</strong><span>% 相似</span></span></div>
    <h3>${esc(top.title)}</h3>
    <p class="tm-sub">${esc(top.folder)}<br>${top.dims}${isVideo ? ' · ' + top.duration : ''} · ${formatSize(top.size)} · 修改 ${top.date}</p>`;
  body += '<div class="reason-chips"><span class="reason-chip">画面特征匹配</span>' + (hasHit ? '<span class="hit-pill">命中 '+top.hit+'</span>' : '')+'</div>';
  const primaryLabel = hasHit ? '预览命中片段' : isVideo ? '预览视频' : '查看大图';
  body += `
    <div class="tm-actions">
      <button class="btn btn-dark btn-sm" data-action="open-result" data-id="${top.assetId}">${ic(hasHit || isVideo ? 'play' : 'eye')}${primaryLabel}</button>
      ${top.groupId ? `<button class="btn btn-outline btn-sm" data-action="goto-group" data-group="${top.groupId}">${ic('copy')}查看同源组</button>` : ''}
    </div>
  </div>`;
  return `<div class="top-match"><div class="tm-media">${media}</div>${body}</div>`;
}

function resultCardHTML(r) {
  const isVideo = r.type === 'video';
  const isClipQuery = currentQuery().mode === 'clip';
  const pct = r.hit ? segPct(r.hit, r.duration) : null;
  const meta = `${r.dims}${isVideo ? ' · ' + r.duration : ''} · ${formatSize(r.size)} · ${r.fmt}`;
  let footLeft;
  if (r.hit) {
    footLeft = `<span class="rc-hit"><span class="mini-track"><i style="left:${pct.left}%;width:${pct.width}%"></i></span>${r.hit}</span>`;
  } else {
    const tag = isVideo
      ? (isClipQuery ? '画面相似 · 非同一片段' : '画面相似 · 场景接近')
      : (isClipQuery ? '画面相似 · 同场景' : '画面相似 · 构图/色彩');
    footLeft = `<span class="rc-tag">${r.isSelf?'参考图本身':r.exact?'内容完全一致':tag}</span>`;
  }
  return `
    <article class="result-card" data-action="open-result" data-id="${r.assetId}" role="button" tabindex="0" aria-label="预览 ${esc(r.title)}，相似度 ${r.score}%">
      <div class="rc-media">
        <div class="scene" data-scene="${r.scene}"></div>
        <span class="rc-type">${ic(isVideo ? 'film' : 'image')}${isVideo ? '视频' : '图片'}</span>
        <span class="rc-score ${r.score >= 90 ? 'high' : ''}">${r.score}%</span>
        ${isVideo ? `<span class="rc-play">${ic('play')}</span><span class="rc-dur">${r.duration}</span>` : ''}
      </div>
      <div class="rc-body">
        <h4 class="rc-title" title="${esc(r.title)}">${esc(r.title)}</h4>
        <div class="rc-meta">${meta}</div>
        <div class="rc-foot">${footLeft}<span class="rc-open">查看${ic('arrow-up-right')}</span></div>
      </div>
    </article>`;
}

function skeletonHTML() {
  const cards = Array.from({ length: 3 }, () => `
    <div class="sk-card">
      <div class="sk-card-media skeleton"></div>
      <div class="sk-card-body">
        <div class="skeleton sk-line md"></div>
        <div class="skeleton sk-line sm"></div>
        <div class="skeleton sk-line"></div>
      </div>
    </div>`).join('');
  return `
    <div class="sk-top">
      <div class="sk-media skeleton"></div>
      <div class="sk-body">
        <div class="skeleton sk-line sm"></div>
        <div class="skeleton sk-line lg"></div>
        <div class="skeleton sk-line md"></div>
        <div class="skeleton sk-line"></div>
        <div class="skeleton sk-line chips"></div>
        <div class="skeleton sk-line sm"></div>
      </div>
    </div>
    <div class="results-subhead"><h3>其他相似结果</h3><span>比对中…</span></div>
    <div class="results-grid">${cards}</div>`;
}

function renderSearchResults() {
  const s = state.search;
  const summary = $('#results-summary');
  const root = $('#search-results');
  if (!summary || !root) return;
  if (s.loading) {
    summary.textContent = '正在提取画面指纹并比对 本地索引…';
    root.innerHTML = skeletonHTML();
    return;
  }
  const res = computeSearch();
  const total = res.all.length;
  if (!total) {
    summary.textContent = `没有相似度 ≥ ${s.threshold}% 的素材 · 已检索 本地索引`;
    root.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">${ic('scan')}</div>
        <h3>没有符合条件的素材</h3>
        <p>${s.mode==='photo'?'试试降低相似度阈值，或换一张参考图片。':'当前相似度阈值 '+s.threshold+'% 或检索范围过窄。可以降低阈值，或切换为全部素材后重试。'}</p>
        <button class="btn btn-outline btn-sm" data-action="reset-search-filters">${ic('refresh')}重置筛选条件</button>
      </div>`;
    return;
  }
  summary.textContent = `找到 ${total} 个相似结果 · 用时 ${s.duration}s · 已检索 本地索引`;
  root.innerHTML = topMatchHTML(res.top, currentQuery())
    + (res.rest.length
      ? `<div class="results-subhead"><h3>其他相似结果</h3><span>${res.rest.length} 个</span></div><div class="results-grid">${res.rest.map(resultCardHTML).join('')}</div>`
      : `<div class="results-subhead"><h3>其他相似结果</h3><span>当前阈值下没有更多结果</span></div>`);
  hydrateScenes(root);
}

function renderSearch() {
  renderSearchControls();
  renderSearchResults();
}

function runSearch() {
  const s = state.search;
  s.searchToken += 1;
  const token = s.searchToken;
  s.loading = true;
  syncSearchButton();
  renderSearchResults();
  setTimeout(() => {
    if (token !== s.searchToken) return;
    s.loading = false;
    s.duration = (0.34 + Math.random() * 0.12).toFixed(2);
    const q = currentQuery();
    s.history = [q.id, ...s.history.filter((id) => id !== q.id)];
    renderSearchControls();
    renderSearchResults();
  }, 760);
}

function setQueryMode(mode) {
  if (state.search.mode === mode) return;
  state.search.mode = mode;
  state.search.queryIndex = 0;
  state.search.scope = mode === 'photo' ? 'image' : 'all';
  if (mode === 'clip') state.search.dims.add('音频');
  else state.search.dims.delete('音频');
  renderSearchControls();
  runSearch();
}

function cycleQuery() {
  const list = queries[state.search.mode] || queries.image;
  state.search.queryIndex = (state.search.queryIndex + 1) % list.length;
  renderSearchControls();
  runSearch();
}

function loadHistoryQuery(id) {
  const found = findQueryById(id);
  if (!found) return;
  state.search.mode = found.mode;
  state.search.queryIndex = found.index;
  state.search.scope = 'all';
  if (found.mode === 'clip') state.search.dims.add('音频');
  else state.search.dims.delete('音频');
  renderSearchControls();
  runSearch();
}

function resetSearchFilters(showMessage = true) {
  const s = state.search;
  s.scope = s.mode === 'photo' ? 'image' : 'all';
  s.hideSelf = false;
  s.threshold = 82;
  s.sort = 'score';
  s.dims = new Set(s.mode === 'clip' ? ['构图', '主体', '色彩', '音频'] : ['构图', '主体', '色彩']);
  renderSearchControls();
  renderSearchResults();
  if (showMessage) showToast('检索条件已重置为默认值');
}

/* ------------------------------------------------------------------ */
/* Queue / Trash / Settings                                            */
/* ------------------------------------------------------------------ */

function renderQueue() {
  const totalFreed = state.queue.reduce((n, t) => n + t.freed, 0);
  const totalFiles = state.queue.reduce((n, t) => n + t.files, 0);
  const metric = formatMetric(totalFreed);
  const metrics = $('#queue-metrics');
  if (metrics) {
    metrics.innerHTML = `
      <div class="metric">
        <div class="metric-label">${ic('drive')}累计隔离量</div>
        <div class="metric-value">${metric.value}<span class="unit">${metric.unit}</span></div>
        <div class="metric-foot">全部来自人工确认的清理</div>
      </div>
      <div class="metric">
        <div class="metric-label">${ic('copy')}已清理文件</div>
        <div class="metric-value">${totalFiles}<span class="unit">个</span></div>
        <div class="metric-foot">均可查看完整文件明细</div>
      </div>
      <div class="metric">
        <div class="metric-label">${ic('queue')}清理任务</div>
        <div class="metric-value">${state.queue.length}<span class="unit">条</span></div>
        <div class="metric-foot">可回溯操作人与时间</div>
      </div>
      <div class="metric accent">
        <div class="metric-label">${ic('undo')}回收站可恢复</div>
        <div class="metric-value">${state.trash.length}<span class="unit">项</span></div>
        <div class="metric-foot">可随时恢复原目录</div>
      </div>`;
  }
  const note = $('#queue-count-note');
  if (note) note.textContent = `${state.queue.length} 条记录`;
  const body = $('#queue-body');
  if (body) {
    body.innerHTML = state.queue.map((t) => {
      const status = t.status === 'pending' ? '<strong>待核对</strong>' : t.status === 'running'
        ? `<div class="progress-cell"><div class="progress"><i style="width:${t.progress || 0}%"></i></div><span class="mono">${t.progress || 0}%</span></div>`
        : `<span class="status-pill done"><span class="status-dot"></span>已完成</span>`;
      return `
        <tr>
          <td>
            <div class="task-cell">
              <div class="task-ico">${ic(t.status === 'running' ? 'refresh' : 'check-circle')}</div>
              <div class="task-title"><strong title="${esc(t.title)}">${esc(t.title)}</strong><span>${t.id} · ${esc(t.note)}</span></div>
            </div>
          </td>
          <td>${t.files} 个文件</td>
          <td class="freed-cell">${formatSize(t.freed)}</td>
          <td>${esc(t.operator)}</td>
          <td>${esc(t.time)}</td>
          <td>${status}</td>
          <td><button class="btn btn-ghost btn-sm" data-action="view-task" data-task="${t.id}">查看${ic('chevron-right')}</button></td>
        </tr>`;
    }).join('');
  }
  updateSidebar();
}

function renderTrash() {
  const grid = $('#trash-grid');
  if (!grid) return;
  const note = $('#trash-count-note');
  if (note) note.textContent = `${state.trash.length} 个项目`;
  const restoreAll = $('#restore-all-btn');
  if (restoreAll) restoreAll.disabled = state.trash.length === 0;
  if (!state.trash.length) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1">
        <div class="empty-icon">${ic('trash')}</div>
        <h3>回收站是空的</h3>
        <p>经人工确认清理的文件会暂存在这里，可随时恢复到原目录。</p>
        <button class="btn btn-outline btn-sm" data-view="review">${ic('copy')}返回重复审核</button>
      </div>`;
    updateSidebar();
    return;
  }
  grid.innerHTML = state.trash.map((t) => `
    <article class="trash-card">
      <div class="trash-media">
        <div class="scene" data-scene="${t.scene}"></div>
        <span class="glass-chip trash-type">${ic(t.type === 'video' ? 'film' : 'image')}${t.type === 'video' ? '视频' : '图片'}</span>
        <span class="trash-size">${formatSize(t.size)}</span>
      </div>
      <div class="trash-body">
        <h3 title="${esc(t.name)}">${esc(t.name)}</h3>
        <div class="trash-meta">${t.dims} · ${formatSize(t.size)} · 来自${esc(t.from)}</div>
        <div class="trash-expire">${ic('clock')}隔离于 ${esc(t.deletedAt)} · 不会自动清除</div>
        <div class="trash-foot">
          <span class="trash-from">暂存于回收站</span>
          <button class="btn btn-outline btn-sm" data-action="restore-trash" data-id="${t.id}">${ic('undo')}恢复到原目录</button>
        </div>
      </div>
    </article>`).join('');
  hydrateScenes(grid);
  updateSidebar();
}

function restoreTrash(id) {
  const idx = state.trash.findIndex((t) => t.id === id);
  if (idx < 0) return;
  const [item] = state.trash.splice(idx, 1);
  renderTrash();
  renderQueue();
  showToast(`已恢复 ${esc(item.name)} 到原目录`);
}

function restoreAllTrash() {
  if (!state.trash.length) return;
  const count = state.trash.length;
  state.trash = [];
  renderTrash();
  renderQueue();
  showToast(`已恢复 ${count} 个文件到原目录`);
}

function renderSettings() {
  const s = state.settings;
  const root = $('#settings-root');
  if (!root) return;
  const policyText = { quality: '画质优先', earliest: '最早修改', shallow: '目录最浅' }[s.keepPolicy];
  const activeRules = [s.exact ? '内容指纹' : null, s.visual ? '视觉相似' : null, s.clip ? '片段重复' : null].filter(Boolean);
  const policies = [
    ['quality', '画质优先（推荐）', '完全一致时优先最早修改，近似副本按分辨率、时长和估算码率推荐。'],
    ['earliest', '最早修改', '保留修改时间最早的版本，适合需要追溯创作时间的团队。'],
    ['shallow', '目录最浅', '保留路径层级最浅、命名最规范的版本，适合整理归档目录。']
  ];
  root.innerHTML = `
    <div class="settings-grid">
      <div>
        <div class="panel setting-card">
          <div class="setting-head"><h2>判定规则</h2><p>系统会同时运行内容指纹与视觉特征比对，命中任意规则的素材将进入待审核分组。</p></div>
          <div class="setting-row">
            <div class="setting-info"><strong>完全一致检测（SHA-256）</strong><span>识别字节级完全相同的文件，不受文件名与所在目录影响。</span></div>
            <button class="switch ${s.exact ? 'on' : ''}" data-action="toggle-setting" data-key="exact" role="switch" aria-checked="${s.exact}" aria-label="完全一致检测"></button>
          </div>
          <div class="setting-row">
            <div class="setting-info">
              <strong>视觉相似检测</strong><span>识别同一画面经过压缩、裁切、调色或转码后的相似版本。</span>
              <div class="inline-slider">
                <input type="range" id="setting-visual-threshold" min="80" max="99" step="1" value="${s.visualThreshold}" aria-label="视觉相似阈值" ${s.visual ? '' : 'disabled'}>
                <output id="setting-visual-out">${s.visualThreshold}%</output>
              </div>
            </div>
            <button class="switch ${s.visual ? 'on' : ''}" data-action="toggle-setting" data-key="visual" role="switch" aria-checked="${s.visual}" aria-label="视觉相似检测"></button>
          </div>
          <div class="setting-row">
            <div class="setting-info">
              <strong>片段重复检测</strong><span>识别被截取、转码或混剪复用的镜头，同时比对画面与音频指纹。</span>
              <div class="inline-slider">
                <span style="font-size:11px;color:var(--muted)">最短片段时长</span>
                <select id="setting-min-clip" class="mini-select" aria-label="最短片段时长" ${s.clip ? '' : 'disabled'}>
                  ${[2, 3, 4, 5].map((n) => `<option value="${n}" ${s.minClip === n ? 'selected' : ''}>${n} 秒</option>`).join('')}
                </select>
              </div>
            </div>
            <button class="switch ${s.clip ? 'on' : ''}" data-action="toggle-setting" data-key="clip" role="switch" aria-checked="${s.clip}" aria-label="片段重复检测"></button>
          </div>
        </div>
        <div class="panel setting-card">
          <div class="setting-head"><h2>保留与清理策略</h2><p>每个重复组默认保留 1 个版本，其余版本生成清理建议，由你确认后执行。</p></div>
          <div class="radio-cards">
            ${policies.map(([key, title, desc]) => `
              <button class="radio-card ${s.keepPolicy === key ? 'active' : ''}" data-action="set-policy" data-policy="${key}">
                <span class="radio-dot"></span>
                <span><strong>${title}</strong><span>${desc}</span></span>
              </button>`).join('')}
          </div>
        </div>
      </div>
      <div>
        <div class="panel setting-card">
          <div class="setting-head"><h2>安全策略</h2><p>清理动作始终保留人工确认与可恢复缓冲。</p></div>
          <div class="setting-row">
            <div class="setting-info"><strong>清理前必须人工确认</strong><span>系统只生成保留建议与清理清单，不会自动执行删除。</span></div>
            <button class="switch on" disabled role="switch" aria-checked="true" aria-label="清理前必须人工确认"></button>
          </div>
          <div class="setting-row">
            <div class="setting-info"><strong>移入回收站，可随时恢复</strong><span>清理后的文件保留在回收站中，可一键恢复到原目录。</span></div>
            <button class="switch on" disabled role="switch" aria-checked="true" aria-label="移入回收站"></button>
          </div>
        </div>
        <div class="rule-preview">
          <div class="rp-label">当前生效策略预览</div>
          <p>扫描时同时启用 <strong>${activeRules.length ? activeRules.join('、') : '基础扫描'}</strong>${s.visual ? `（相似阈值 ${s.visualThreshold}%）` : ''}${s.clip ? `（最短片段 ${s.minClip} 秒）` : ''}。每组默认保留 <strong>${policyText}</strong> 版本，所有清理均需<strong>人工确认</strong>后移入回收站。</p>
        </div>
        <div class="setting-save"><button class="btn btn-dark" data-action="save-settings">${ic('check')}保存规则</button></div>
      </div>
    </div>`;
  const range = $('#setting-visual-threshold');
  if (range) {
    setRangeFill(range);
    range.addEventListener('input', (e) => {
      state.settings.visualThreshold = Number(e.target.value);
      const out = $('#setting-visual-out');
      if (out) out.textContent = state.settings.visualThreshold + '%';
      setRangeFill(e.target);
    });
  }
  const clipSelect = $('#setting-min-clip');
  if (clipSelect) {
    clipSelect.addEventListener('change', (e) => {
      state.settings.minClip = Number(e.target.value);
    });
  }
}

/* ------------------------------------------------------------------ */
/* Modals, toasts, palette                                             */
/* ------------------------------------------------------------------ */

function openModalRoot(html) {
  const root = $('#modal-root');
  if (!root) return;
  root.innerHTML = html;
  document.body.classList.add('modal-open');
}

function closeModal() {
  const root = $('#modal-root');
  if (root) root.innerHTML = '';
  if (state.modal && state.modal.type !== 'palette') state.modal = null;
  if (!document.querySelector('#palette-root .palette')) document.body.classList.remove('modal-open');
}

function pmBar(label, value) {
  return `<div class="pm-bar-row"><span>${label}</span><div class="meter"><i style="width:${value}%"></i></div><b>${value}%</b></div>`;
}

function openAssetModal(asset, opts = {}) {
  const { score = null, hit = null, isQuery = false } = opts;
  const isVideo = asset.type === 'video';
  const pct = hit ? segPct(hit, asset.duration) : null;
  const dims = score !== null ? scoreDims(score) : null;
  state.modal = { type: 'asset' };

  let media = `<div class="scene" data-scene="${asset.scene}"></div><button class="pm-close" data-action="close-modal" aria-label="关闭预览">${ic('x')}</button>`;
  if (isVideo) media += `<button class="tm-play pm-play" data-action="toggle-play" aria-label="播放或暂停">${ic('play')}</button>`;
  if (hit) {
    media += `
      <div class="pm-media-foot">
        <div class="pm-timeline">
          <div class="tm-track"><span class="hit" style="left:${pct.left}%;width:${pct.width}%"></span></div>
          <div class="tm-times"><span>00:00</span><span class="hit-label">命中 ${hit}</span><span>${asset.duration}</span></div>
        </div>
      </div>`;
  } else {
    media += `<div class="pm-media-foot"><div class="pm-caption"><span class="glass-chip">${ic(isVideo ? 'film' : 'image')}${isVideo ? asset.dims + ' · ' + asset.duration : asset.dims + ' · ' + asset.fmt}</span></div></div>`;
  }

  const metaParts = [asset.dims, isVideo ? asset.duration : null, formatSize(asset.size), asset.fmt, asset.date ? '修改 ' + asset.date : null].filter(Boolean).join(' · ');
  const bars = dims
    ? `<div class="pm-bars">${pmBar('画面构图', dims.构图)}${pmBar('色彩分布', dims.色彩)}${pmBar('主体对象', dims.主体)}${hit ? pmBar('音频指纹', dims.音频) : ''}</div>`
    : '';
  const scoreBlock = score !== null
    ? `<div class="pm-score-row"><div class="pm-score-big">${score}%</div><div class="pm-score-text"><strong>${hit ? '命中片段 ' + hit : '综合相似度'}</strong><span>${hit ? '画面构图、主体与音频指纹均高度一致' : '基于构图、色彩与主体特征计算'}</span></div></div>`
    : '';
  const groupBlock = asset.groupId
    ? `<div class="pm-group-note">${ic('copy')}<span>该素材属于待审核重复组，可前往对照保留项与判定依据。</span></div>`
    : '';
  const actions = [
    asset.groupId ? `<button class="btn btn-dark btn-sm" data-action="goto-group" data-group="${asset.groupId}">${ic('copy')}打开同源审核组</button>` : '',
    isQuery ? `<button class="btn btn-accent btn-sm" data-action="run-search-from-modal">${ic('scan')}${isVideo ? '用此片段检索' : '用此图检索'}</button>` : '',
    `<button class="btn btn-outline btn-sm" data-action="close-modal">关闭预览</button>`
  ].join('');

  openModalRoot(`
    <div class="modal-backdrop" data-close="modal">
      <div class="modal preview-modal" role="dialog" aria-modal="true" aria-label="${esc(asset.title)} 预览">
        <div class="pm-media">${media}</div>
        <div class="pm-body">
          <div class="tm-kicker">${isQuery ? '查询素材 · 示例' : '素材预览'}${score !== null ? `<span class="tm-score"><strong>${score}</strong><span>% 相似</span></span>` : ''}</div>
          <h3>${esc(asset.title)}</h3>
          <div class="pm-meta">${asset.folder ? esc(asset.folder) + '<br>' : ''}${metaParts}</div>
          ${scoreBlock}
          ${bars}
          ${groupBlock}
          <div class="pm-actions">${actions}</div>
        </div>
      </div>
    </div>`);
  hydrateScenes($('#modal-root'));
}

function openQueryPreview() {
  const q = currentQuery();
  const isClip = q.mode === 'clip';
  const seg = q.segment;
  const asset = {
    assetId: q.id,
    title: q.file,
    type: isClip ? 'video' : 'image',
    scene: q.scene,
    duration: isClip ? fmtClock(seg.total) : null,
    dims: q.dims,
    size: q.size,
    fmt: q.fmt,
    date: '刚刚',
    folder: '/检索/参考素材/',
    groupId: null,
    hit: isClip ? `${fmtClock(seg.start)}–${fmtClock(seg.end)}` : null
  };
  openAssetModal(asset, { score: null, hit: asset.hit, isQuery: true });
}

function openResultModal(assetId) {
  const res = computeSearch();
  let item = res.all.find((r) => r.assetId === assetId);
  if (!item) {
    const a = assets[assetId];
    if (!a) return;
    item = { ...a, assetId, score: null, hit: null };
  }
  openAssetModal(item, { score: item.score !== undefined ? item.score : null, hit: item.hit || null, isQuery: false });
}

function openConfirmModal(groupIds) {
  const available=new Map(pendingGroups().map(g=>[g.id,g]));
  const items = [];
  const chosenGroups = [];
  groupIds.forEach((id) => {
    const g = available.get(id);
    if (!g) return;
    const removeIds = getCleanupIds(g);
    if (!removeIds.length) return;
    chosenGroups.push(g);
    removeIds.forEach((itemId) => {
      const it = g.items.find((x) => x.id === itemId);
      if (it) items.push({ ...it, type: g.kind });
    });
  });
  if (!items.length) {
    showToast('所选分组没有需要清理的文件');
    return;
  }
  const freed = items.reduce((n, it) => n + it.size, 0);
  state.modal = { type: 'cleanup', groupIds: chosenGroups.map((g) => g.id) };
  const shown = items;
  const more = items.length - shown.length;
  openModalRoot(`
    <div class="modal-backdrop" data-close="modal">
      <div class="confirm-modal" role="dialog" aria-modal="true" aria-label="确认清理">
        <div class="cm-icon">${ic('trash')}</div>
        <h3>确认清理 ${items.length} 个重复文件？</h3>
        <p>只移动已勾选的文件，所有未勾选版本均保留。请最后核对以下文件。</p>
        <div class="cm-summary">
          <span class="cm-stat">处理分组 <strong>${chosenGroups.length} 组</strong></span>
          <span class="cm-stat">清理文件 <strong>${items.length} 个</strong></span>
          <span class="cm-stat">预计隔离 <strong class="accent">${formatSize(freed)}</strong></span>
        </div>
        <div class="cm-files">
          ${shown.map((it) => `
            <div class="cm-file">
              <div class="cm-thumb"><div class="scene" data-scene="${it.scene}"></div></div>
              <div class="cm-file-info"><strong>${esc(it.name)}</strong><span>${esc(it.path)}</span></div>
              <span class="cm-file-size">${formatSize(it.size)}</span>
            </div>`).join('')}
          ${more > 0 ? `<div class="cm-more">另有 ${more} 个文件，确认后可在处理队列查看完整列表</div>` : ''}
        </div>
        <div class="cm-notice">${ic('shield')}<span>文件只会移入回收站，可随时恢复到原目录；不会立即永久删除。</span></div>
        <div class="cm-actions">
          <button class="btn btn-ghost btn-sm" data-action="close-modal">再核对一下</button>
          <button class="btn btn-accent btn-sm" data-action="confirm-cleanup">${ic('trash')}确认移入回收站</button>
        </div>
      </div>
    </div>`);
  hydrateScenes($('#modal-root'));
}

function confirmCleanup(btn) {
  if (!state.modal || state.modal.type !== 'cleanup' || btn.dataset.busy) return;
  const modalRef = state.modal;
  const ids = modalRef.groupIds.slice();
  btn.dataset.busy = '1';
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner"></span>正在移入回收站…`;
  setTimeout(() => {
    if (state.modal !== modalRef) return;
    closeModal();
    applyCleanup(ids);
  }, 620);
}

function applyCleanup(ids) {
  const snapshot = {
    resolved: new Set(state.review.resolved),
    activeGroupId: state.review.activeGroupId,
    groupChecks: new Set(state.review.groupChecks),
    cleanup: {},
    queue: state.queue.slice(),
    trash: state.trash.slice(),
    nextTaskId: state.nextTaskId
  };
  const removedAll = [];
  const processed = [];
  ids.forEach((gid) => {
    const g = getGroup(gid);
    if (!g) return;
    const removeIds = getCleanupIds(g);
    if (!removeIds.length) return;
    snapshot.cleanup[gid] = new Set(state.review.cleanup[gid] || []);
    removeIds.forEach((itemId) => {
      const it = g.items.find((x) => x.id === itemId);
      if (it) removedAll.push({ ...it, type: g.kind });
    });
    state.review.resolved.add(gid);
    state.review.groupChecks.delete(gid);
    processed.push(g);
  });
  if (!removedAll.length) return;
  const freed = removedAll.reduce((n, it) => n + it.size, 0);
  const stamp = Date.now();
  removedAll.forEach((it, i) => {
    state.trash.unshift({
      id: `tr-${stamp}-${i}`,
      name: it.name,
      type: it.type,
      scene: it.scene,
      size: it.size,
      dims: it.dims,
      deletedAt: '刚刚',
      daysLeft: 30,
      from: '重复审核'
    });
  });
  const taskTitle = processed.length > 1
    ? `${processed.length} 组重复 · 清理 ${removedAll.length} 个文件`
    : removedAll.length === 1
      ? removedAll[0].name
      : `${removedAll[0].name} 等 ${removedAll.length} 个文件`;
  state.queue.unshift({
    id: `T-${state.nextTaskId++}`,
    title: taskTitle,
    note: `${processed.length} 组重复 · 人工确认清理`,
    files: removedAll.length,
    freed,
    operator: '本机用户',
    time: '刚刚',
    status: 'done',
    items: removedAll.map((it) => ({ name: it.name, scene: it.scene, type: it.type, size: it.size, path: it.path }))
  });
  const pending = pendingGroups();
  if (!pending.some((g) => g.id === state.review.activeGroupId)) {
    state.review.activeGroupId = pending.length ? pending[0].id : null;
  }
  renderReview();
  renderQueue();
  renderTrash();
  updateSidebar();
  const msg = processed.length > 1
    ? `已处理 ${processed.length} 组，清理 ${removedAll.length} 个文件，释放 ${formatSize(freed)}`
    : `已清理 ${removedAll.length} 个文件，释放 ${formatSize(freed)}，已移入回收站`;
  showToast(msg, {
    undo: () => {
      state.review.resolved = snapshot.resolved;
      state.review.activeGroupId = snapshot.activeGroupId;
      state.review.groupChecks = snapshot.groupChecks;
      Object.entries(snapshot.cleanup).forEach(([gid, set]) => {
        state.review.cleanup[gid] = new Set(set);
      });
      state.queue = snapshot.queue;
      state.trash = snapshot.trash;
      state.nextTaskId = snapshot.nextTaskId;
      renderReview();
      renderQueue();
      renderTrash();
      updateSidebar();
      showToast('已撤销本次清理，文件回到待审核分组');
    }
  });
}

function openTaskModal(taskId) {
  const task = state.queue.find((t) => t.id === taskId);
  if (!task) return;
  state.modal = { type: 'task' };
  const more = task.files - task.items.length;
  openModalRoot(`
    <div class="modal-backdrop" data-close="modal">
      <div class="confirm-modal task-modal" role="dialog" aria-modal="true" aria-label="清理记录">
        <div class="cm-icon">${ic('check-circle')}</div>
        <h3>${esc(task.title)}</h3>
        <p>${task.id} · ${esc(task.note)} · ${esc(task.time)} 由 ${esc(task.operator)} 执行</p>
        <div class="cm-summary">
          <span class="cm-stat">清理文件 <strong>${task.files} 个</strong></span>
          <span class="cm-stat">隔离大小 <strong class="accent">${formatSize(task.freed)}</strong></span>
          <span class="cm-stat">状态 <strong>已完成</strong></span>
        </div>
        <div class="cm-files">
          ${task.items.map((it) => `
            <div class="cm-file">
              <div class="cm-thumb"><div class="scene" data-scene="${it.scene}"></div></div>
              <div class="cm-file-info"><strong>${esc(it.name)}</strong><span>${esc(it.path || '')}</span></div>
              <span class="cm-file-size">${formatSize(it.size || 0)}</span>
            </div>`).join('')}
          ${more > 0 ? `<div class="cm-more">另有 ${more} 个文件未展开</div>` : ''}
        </div>
        <div class="cm-actions"><button class="btn btn-dark btn-sm" data-action="close-modal">关闭</button></div>
      </div>
    </div>`);
  hydrateScenes($('#modal-root'));
}

function showToast(message, opts = {}) {
  const root = $('#toast-root');
  if (!root) return;
  while (root.children.length >= 3) root.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span class="toast-icon">${ic('check')}</span><span class="toast-msg">${message}</span>${opts.undo ? '<button class="toast-undo" type="button">撤销</button>' : ''}`;
  root.appendChild(el);
  let timer = setTimeout(() => dismissToast(el), opts.duration || 5600);
  function dismissToast(node) {
    if (!node.isConnected) return;
    node.classList.add('out');
    setTimeout(() => node.remove(), 220);
  }
  if (opts.undo) {
    const undoBtn = $('.toast-undo', el);
    if (undoBtn) {
      undoBtn.addEventListener('click', () => {
        clearTimeout(timer);
        opts.undo();
        dismissToast(el);
      });
    }
  }
}

function palettePages() {
  return [
    { view: 'review', title: '重复审核', sub: '逐组对比并确认保留项', icon: 'copy', meta: `${pendingGroups().length} 组`, keywords: '重复 审核 去重 保留 清理 duplicate review' },
    { view: 'search', title: '相似检索', sub: '以图搜图、以图搜片、片段搜片', icon: 'scan', meta: '以图 / 片段', keywords: '相似 检索 以图搜图 以图搜片 图片 片段 search' },
    { view: 'library', title: '视频库', sub: '全部视频、收藏和标签', icon: 'film', meta: '视频', keywords: '视频库 收藏 标签 改名' },
    { view: 'playback', title: '播放记录', sub: '最近播放、搜索和再次播放', icon: 'clock', meta: '视频', keywords: '播放记录 历史 history' },
    { view: 'discover', title: '随机看', sub: '随机挑选本地视频', icon: 'shuffle', meta: '视频', keywords: '随机 观看 播放 封面 random' },
    { view: 'queue', title: '处理队列', sub: '查看清理记录与操作留痕', icon: 'queue', meta: `${state.queue.length} 条`, keywords: '处理 队列 记录 历史 queue' },
    { view: 'trash', title: '回收站', sub: '恢复已隔离的文件', icon: 'trash', meta: `${state.trash.length} 项`, keywords: '回收站 恢复 删除 trash' },
    { view: 'settings', title: '规则与设置', sub: '判定阈值、保留策略与安全策略', icon: 'sliders', meta: '规则', keywords: '规则 设置 阈值 策略 settings' }
  ];
}

function openPalette() {
  if (state.modal) return;
  state.modal = { type: 'palette' };
  state.paletteIndex = 0;
  const root = $('#palette-root');
  root.innerHTML = `
    <div class="modal-backdrop palette-backdrop" data-close="palette">
      <div class="palette" role="dialog" aria-modal="true" aria-label="全局搜索">
        <div class="palette-input">
          ${ic('search')}
          <input id="palette-input" type="text" placeholder="搜索页面、素材或哈希…" autocomplete="off" spellcheck="false">
          <kbd>Esc</kbd>
        </div>
        <div class="palette-list" id="palette-list"></div>
        <div class="palette-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> 选择</span><span><kbd>Enter</kbd> 打开</span><span><kbd>Esc</kbd> 关闭</span></div>
      </div>
    </div>`;
  document.body.classList.add('modal-open');
  renderPaletteList('');
  const input = $('#palette-input');
  if (!input) return;
  input.focus();
  input.addEventListener('input', () => {
    state.paletteIndex = 0;
    renderPaletteList(input.value);
  });
  input.addEventListener('keydown', (e) => {
    const items = $$('#palette-list .palette-item');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      state.paletteIndex = (state.paletteIndex + delta + items.length) % items.length;
      items.forEach((it, i) => it.classList.toggle('active', i === state.paletteIndex));
      items[state.paletteIndex].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const active = $('#palette-list .palette-item.active') || items[0];
      if (active) active.click();
    }
  });
}

function closePalette() {
  const root = $('#palette-root');
  if (root) root.innerHTML = '';
  if (state.modal && state.modal.type === 'palette') state.modal = null;
  if (!$('#modal-root .modal-backdrop')) document.body.classList.remove('modal-open');
}

function renderPaletteList(query) {
  const list = $('#palette-list');
  if (!list) return;
  const q = query.trim().toLowerCase();
  const pages = palettePages().filter((p) => !q || (p.title + ' ' + p.sub + ' ' + p.keywords).toLowerCase().includes(q));
  const assetList = paletteAssets;
  let html = '';
  if (pages.length) {
    html += '<div class="palette-group-label">页面</div>';
    pages.forEach((p) => {
      html += `
        <button class="palette-item" type="button" data-palette-view="${p.view}">
          <span class="pi-ico">${ic(p.icon)}</span>
          <span class="pi-main"><strong>${p.title}</strong><span>${p.sub}</span></span>
          <span class="pi-meta">${p.meta}</span>
        </button>`;
    });
  }
  if (assetList.length) {
    html += '<div class="palette-group-label">素材</div>';
    assetList.forEach((a) => {
      html += `
        <button class="palette-item" type="button" data-palette-asset="${a.id}">
          <span class="pi-ico"><div class="scene" data-scene="${a.scene}"></div></span>
          <span class="pi-main"><strong>${esc(a.title)}</strong><span>${a.type === 'video' ? '视频' : '图片'} · ${a.dims}${a.duration ? ' · ' + a.duration : ''} · ${formatSize(a.size)}</span></span>
          <span class="pi-meta">${a.date.slice(5)}</span>
        </button>`;
    });
  }
  if (!html) html = `<div class="palette-empty">没有找到与「${esc(query)}」相关的内容</div>`;
  list.innerHTML = html;
  hydrateScenes(list);
  const first = $('.palette-item', list);
  if (first) first.classList.add('active');
}

/* ------------------------------------------------------------------ */
/* Actions & navigation                                                */
/* ------------------------------------------------------------------ */

const VIEW_TITLES = { review: '重复审核', search: '相似检索', queue: '处理队列', trash: '回收站', settings: '规则与设置' };

function navigate(view) {
  if (!VIEW_TITLES[view]) return;
  state.view = view;
  $$('.nav-item[data-view]').forEach((btn) => btn.classList.toggle('active', btn.dataset.view === view));
  $$('.view').forEach((sec) => sec.classList.toggle('active', sec.id === 'view-' + view));
  const crumb = $('#crumb-current');
  if (crumb) crumb.textContent = VIEW_TITLES[view];
  renderBatchBar();
  if (view === 'review') renderReview();
  else if (view === 'search') renderSearch();
  else if (view === 'library') loadVideos(); else if (view === 'playback') loadPlayback(); else if (view === 'discover') renderPicks(); else if (view === 'queue') renderQueue();
  else if (view === 'trash') renderTrash();
  else if (view === 'settings') renderSettings();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function gotoGroup(gid) {
  const g = getGroup(gid);
  if (!g) return;
  if (state.review.resolved.has(gid)) {
    closeModal();
    showToast('该分组已完成清理，可在处理队列查看完整记录');
    return;
  }
  if (state.review.ignored.has(gid)) {
    closeModal();
    showToast('该分组已被忽略，不再提示重复');
    return;
  }
  closeModal();
  state.review.filter = 'all';
  state.review.query = '';
  const input = $('#group-search');
  if (input) input.value = '';
  state.review.activeGroupId = gid;
  navigate('review');
  const row = document.querySelector(`.group-item[data-group="${gid}"]`);
  if (row) row.scrollIntoView({ block: 'nearest' });
}

function previewActiveItem(itemId) {
  const g = activePendingGroup();
  if (!g) return;
  const it = g.items.find((x) => x.id === itemId);
  if (!it) return;
  openAssetModal({ ...it, title: it.name, type: g.kind, folder: it.path, groupId: null }, { score: null, hit: null });
}

function toggleMediaPlay(btn) {
  const media = btn.closest('.pm-media');
  if (!media) return;
  const playing = media.classList.toggle('playing');
  btn.innerHTML = ic(playing ? 'pause' : 'play');
  btn.setAttribute('aria-label', playing ? '暂停' : '播放');
}

function rescan() {
  if (state.review.scanning) return;
  const btn = $('#rescan-btn');
  const status = $('#scan-status');
  state.review.scanning = true;
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner"></span><span>扫描中…</span>`;
  if (status) status.textContent = '正在扫描 本地索引…';
  setTimeout(() => {
    state.review.scanning = false;
    state.review.lastScan = '刚刚';
    btn.disabled = false;
    btn.innerHTML = `${ic('refresh')}<span>重新扫描</span>`;
    if (status) status.textContent = '最近扫描：刚刚';
    showToast(`扫描完成，当前待审核 ${pendingGroups().length} 组，未发现新增重复`);
  }, 1500);
}

function handleImport(e) {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  const status = $('#scan-status');
  if (status) status.textContent = `已加入扫描队列 · ${files.length} 个新文件`;
  showToast(`已添加 ${files.length} 个文件到扫描队列，预计 1 分钟内完成（演示）`);
  e.target.value = '';
}

function handleAction(action, el, event) {
  switch (action) {
    case 'set-query-mode':
      setQueryMode(el.dataset.mode);
      break;
    case 'cycle-query':
      cycleQuery();
      break;
    case 'open-query-preview':
      openQueryPreview();
      break;
    case 'set-scope':
      state.search.scope = el.dataset.scope;
      $$('#scope-chips .chip').forEach((btn) => btn.classList.toggle('active', btn.dataset.scope === state.search.scope));
      renderSearchResults();
      break;
    case 'toggle-dim': {
      const dim = el.dataset.dim;
      if (dim === '音频' && state.search.mode !== 'clip') {
        showToast('音频维度仅在「片段搜片」时生效');
        break;
      }
      if (state.search.dims.has(dim)) state.search.dims.delete(dim);
      else state.search.dims.add(dim);
      el.classList.toggle('active', state.search.dims.has(dim));
      el.classList.remove('is-disabled');
      break;
    }
    case 'load-history':
      loadHistoryQuery(el.dataset.query);
      break;
    case 'reset-search-filters':
      resetSearchFilters(false);
      break;
    case 'open-result':
      openResultModal(el.dataset.id);
      break;
    case 'goto-group':
      gotoGroup(el.dataset.group);
      break;
    case 'run-search-from-modal':
      closeModal();
      if (state.view !== 'search') navigate('search');
      runSearch();
      break;
    case 'close-modal':
      closeModal();
      break;
    case 'toggle-play':
      toggleMediaPlay(el);
      break;
    case 'toggle-group-check':
      toggleGroupCheck(el.dataset.group, el);
      break;
    case 'clear-group-filter':
      clearGroupFilter();
      break;
    case 'clear-group-checks':
      state.review.groupChecks.clear();
      renderGroupList();
      renderBatchBar();
      break;
    case 'confirm-batch':
      openConfirmModal(Array.from(state.review.groupChecks));
      break;
    case 'confirm-current':
      openConfirmModal([el.dataset.group || state.review.activeGroupId]);
      break;
    case 'toggle-clean':
      toggleClean(el.dataset.item);
      break;
    case 'set-keep':
      setKeep(el.dataset.item);
      break;
    case 'preview-item':
      previewActiveItem(el.dataset.item);
      break;
    case 'ignore-group':
      ignoreGroup(el.dataset.group);
      break;
    case 'confirm-cleanup':
      confirmCleanup(el);
      break;
    case 'view-task':
      openTaskModal(el.dataset.task);
      break;
    case 'restore-trash':
      restoreTrash(el.dataset.id);
      break;
    case 'toggle-setting':
      state.settings[el.dataset.key] = !state.settings[el.dataset.key];
      renderSettings();
      break;
    case 'set-policy':
      state.settings.keepPolicy = el.dataset.policy;
      renderSettings();
      break;
    case 'save-settings':
      saveRules();
      break;
    default:
      break;
  }
}

function onDocumentClick(e) {
  const viewBtn = e.target.closest('[data-view]');
  if (viewBtn) {
    navigate(viewBtn.dataset.view);
    return;
  }
  const paletteView = e.target.closest('[data-palette-view]');
  if (paletteView) {
    const view = paletteView.dataset.paletteView;
    closePalette();
    navigate(view);
    return;
  }
  const paletteAsset = e.target.closest('[data-palette-asset]');
  if (paletteAsset) {
    const id = paletteAsset.dataset.paletteAsset;
    closePalette();
    const a = assets[id];
    if (a) openAssetModal(a, { score: null, hit: null });
    return;
  }
  if (e.target.matches && e.target.matches('[data-close="modal"]')) {
    closeModal();
    return;
  }
  if (e.target.matches && e.target.matches('[data-close="palette"]')) {
    closePalette();
    return;
  }
  const actEl = e.target.closest('[data-action]');
  if (actEl) handleAction(actEl.dataset.action, actEl, e);
}

function onDocumentKeydown(e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (!state.modal) openPalette();
    return;
  }
  if (e.key === 'Escape') {
    if (state.modal && state.modal.type === 'palette') closePalette();
    else if (state.modal) closeModal();
    return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.classList && e.target.classList.contains('result-card')) {
    e.preventDefault();
    e.target.click();
  }
}

function bindEvents() {
  const groupSearch = $('#group-search');
  if (groupSearch) {
    groupSearch.addEventListener('input', (e) => {
      state.review.query = e.target.value;
      renderGroupList();
    });
  }
  const tabs = $('#group-tabs');
  if (tabs) {
    tabs.addEventListener('click', (e) => {
      const tab = e.target.closest('.tab');
      if (!tab) return;
      state.review.filter = tab.dataset.filter;
      renderGroupChrome();
      const visible = visibleGroups();
      if (visible.length && !visible.some((g) => g.id === state.review.activeGroupId)) {
        state.review.activeGroupId = visible[0].id;
        renderDetail(true);
      }
      renderGroupList();
    });
  }
  const selectAll = $('#select-all-groups');
  if (selectAll) selectAll.addEventListener('click', toggleSelectAllVisible);

  const list = $('#group-list');
  if (list) {
    list.addEventListener('click', (e) => {
      if (e.target.closest('[data-action]')) return;
      const item = e.target.closest('.group-item');
      if (item) selectGroup(item.dataset.group);
    });
    list.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.target.closest('[data-action]')) return;
      const item = e.target.closest('.group-item');
      if (item) {
        e.preventDefault();
        selectGroup(item.dataset.group);
      }
    });
  }

  const rescanBtn = $('#rescan-btn');
  if (rescanBtn) rescanBtn.addEventListener('click', rescan);
  const importBtn = $('#top-import-btn');
  const importInput = $('#import-input');
  if (importBtn && importInput) {
    importBtn.addEventListener('click', () => foldersDialog());
    importInput.addEventListener('change', handleImport);
  }
  const paletteBtn = $('#open-palette');
  if (paletteBtn) paletteBtn.addEventListener('click', openPalette);
  const notif = $('#notif-btn');
  if (notif) notif.addEventListener('click', () => navigate('queue'));
  const workspace = $('#workspace-btn');
  if (workspace) workspace.addEventListener('click', () => workspacesDialog());
  const userMore = $('#user-more-btn');
  if (userMore) userMore.addEventListener('click', () => bridge.reveal(''));

  const runBtn = $('#run-search-btn');
  if (runBtn) runBtn.addEventListener('click', runSearch);
  const threshold = $('#threshold-range');
  if (threshold) {
    threshold.addEventListener('input', (e) => {
      state.search.threshold = Number(e.target.value);
      const out = $('#threshold-val');
      if (out) out.textContent = state.search.threshold + '%';
      setRangeFill(e.target);
      renderSearchResults();
    });
  }
  const sort = $('#result-sort');
  if (sort) {
    sort.addEventListener('change', (e) => {
      state.search.sort = e.target.value;
      renderSearchResults();
    });
  }
  const clearQuery = $('#clear-query-btn');
  if (clearQuery) clearQuery.addEventListener('click', () => resetSearchFilters(true));
  const exportBtn = $('#export-log-btn');
  if (exportBtn) exportBtn.addEventListener('click', () => exportLog());
  const restoreAll = $('#restore-all-btn');
  if (restoreAll) restoreAll.addEventListener('click', restoreAllTrash);

  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onDocumentKeydown);
}

function init() {
  bindEvents();
  renderReview();
  renderSearch();
  renderQueue();
  renderTrash();
  renderSettings();
  navigate('review');
}


