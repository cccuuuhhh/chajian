// ============================================================
//  manager/manager.js — 标记管理仪表盘
// ============================================================

document.addEventListener('DOMContentLoaded', init);

// ---------- 状态 ----------

let allData = [];         // [{ url, markers: [...] }, ...]
let selectedUrl = null;
let selectedTag = '__all__';
let allTags = [];

// ---------- DOM ----------

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const els = {};

// ---------- 初始化 ----------

async function init() {
  cacheDom();
  bindEvents();
  await loadAllMarkers();
  buildTagPanel();
  renderSiteList();
  updateStats();
}

function cacheDom() {
  els.siteList = $('#siteList');
  els.detail = $('#detail');
  els.detailPlaceholder = $('.detail-placeholder');
  els.detailContent = $('#detailContent');
  els.detailHeader = $('#detailHeader');
  els.detailList = $('#detailList');
  els.searchInput = $('#searchInput');
  els.statPages = $('#statPages');
  els.statTotal = $('#statTotal');
  els.statNotes = $('#statNotes');
  els.btnExportAll = $('#btnExportAll');
  els.btnClearAll = $('#btnClearAll');
  els.modalOverlay = $('#modalOverlay');
  els.modalMsg = $('#modalMsg');
  els.modalCancel = $('#modalCancel');
  els.modalConfirm = $('#modalConfirm');
  els.tagPanel = $('#tagPanel');
  els.tagChips = $('#tagChips');
}

// ---------- 事件 ----------

function bindEvents() {
  els.searchInput.addEventListener('input', renderSiteList);
  els.btnExportAll.addEventListener('click', exportAll);
  els.btnClearAll.addEventListener('click', () => {
    showConfirm('确定要删除所有页面的全部标记吗？此操作不可恢复。', async () => {
      await clearAll();
    });
  });
  els.modalCancel.addEventListener('click', hideModal);
  els.modalOverlay.addEventListener('click', (e) => {
    if (e.target === els.modalOverlay) hideModal();
  });
}

// ---------- 数据加载 ----------

function loadAllMarkers() {
  return new Promise((resolve) => {
    chrome.storage.local.get(null, (data) => {
      allData = [];
      for (const [key, value] of Object.entries(data)) {
        if (key.startsWith('markers_') && Array.isArray(value) && value.length > 0) {
          allData.push({
            url: key.replace('markers_', ''),
            markers: value,
          });
        }
      }
      // 按最新标记时间降序
      allData.sort((a, b) => {
        const ta = a.markers.reduce((max, m) => Math.max(max, m.timestamp || 0), 0);
        const tb = b.markers.reduce((max, m) => Math.max(max, m.timestamp || 0), 0);
        return tb - ta;
      });
      resolve();
    });
  });
}

// ---------- 标签面板 ----------

function buildTagPanel() {
  const tagSet = new Set();
  allData.forEach((item) => {
    item.markers.forEach((m) => (m.tags || []).forEach((t) => tagSet.add(t)));
  });
  allTags = [...tagSet].sort();

  if (allTags.length === 0) {
    els.tagPanel.style.display = 'none';
    return;
  }

  els.tagPanel.style.display = '';
  els.tagChips.innerHTML =
    `<button class="tag-chip${selectedTag === '__all__' ? ' active' : ''}" data-tag="__all__">全部</button>` +
    allTags
      .map((t) => `<button class="tag-chip${selectedTag === t ? ' active' : ''}" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`)
      .join('');

  els.tagChips.querySelectorAll('.tag-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      selectedTag = chip.dataset.tag;
      buildTagPanel();
      renderSiteList();
      updateStats();
      selectedUrl = null;
      els.detailPlaceholder.style.display = '';
      els.detailContent.style.display = 'none';
    });
  });
}

// ---------- 站点列表 ----------

function renderSiteList() {
  const query = els.searchInput.value.trim().toLowerCase();
  let filtered = allData;
  // 按标签过滤
  if (selectedTag !== '__all__') {
    filtered = filtered.filter((item) =>
      item.markers.some((m) => (m.tags || []).includes(selectedTag))
    );
  }
  // 按搜索词过滤
  if (query) {
    filtered = allData.filter((item) => {
      const matchUrl = item.url.toLowerCase().includes(query);
      const matchText = item.markers.some((m) => m.text && m.text.toLowerCase().includes(query));
      const matchNote = item.markers.some((m) => m.note && m.note.toLowerCase().includes(query));
      return matchUrl || matchText || matchNote;
    });
  }

  if (filtered.length === 0) {
    els.siteList.innerHTML = '<li class="site-empty">' + (query ? '无匹配结果' : '暂无标记页面') + '</li>';
    return;
  }

  els.siteList.innerHTML = filtered
    .map((item) => {
      const count = item.markers.length;
      const hasNote = item.markers.some((m) => m.note);
      const lastTime = item.markers.reduce((max, m) => Math.max(max, m.timestamp || 0), 0);
      const timeStr = lastTime ? formatTime(lastTime) : '';
      const activeClass = selectedUrl === item.url ? ' active' : '';
      const noteDot = hasNote ? ' <span class="note-dot" title="含批注">💬</span>' : '';
      const host = getHost(item.url);

      return `
        <li class="site-item${activeClass}" data-url="${escapeHtml(item.url)}">
          <div class="site-main">
            <span class="site-host">${escapeHtml(host)}</span>
            <span class="site-count">${count}</span>
            ${noteDot}
          </div>
          <div class="site-meta">
            <span class="site-url" title="${escapeHtml(item.url)}">${escapeHtml(truncateUrl(item.url, 50))}</span>
            <span class="site-time">${timeStr}</span>
          </div>
          <button class="site-del" title="删除此页面全部标记">×</button>
        </li>`;
    })
    .join('');

  // 绑定点击事件
  els.siteList.querySelectorAll('.site-item').forEach((li) => {
    li.addEventListener('click', (e) => {
      if (e.target.closest('.site-del')) return; // 不触发删除
      const url = li.dataset.url;
      selectSite(url);
    });
  });

  // 绑定删除按钮
  els.siteList.querySelectorAll('.site-del').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const url = btn.closest('.site-item').dataset.url;
      deleteSite(url);
    });
  });
}

function selectSite(url) {
  selectedUrl = url;
  // 高亮
  els.siteList.querySelectorAll('.site-item').forEach((li) => {
    li.classList.toggle('active', li.dataset.url === url);
  });
  renderDetail(url);
}

// ---------- 详情面板 ----------

function renderDetail(url) {
  const item = allData.find((d) => d.url === url);
  if (!item) {
    els.detailPlaceholder.style.display = '';
    els.detailContent.style.display = 'none';
    return;
  }

  els.detailPlaceholder.style.display = 'none';
  els.detailContent.style.display = '';

  els.detailHeader.innerHTML = `
    <div class="detail-url-info">
      <a class="detail-url-link" href="${escapeHtml(url)}" target="_blank" title="打开原页面">🔗 ${escapeHtml(getHost(url))}</a>
      <span class="detail-url-full">${escapeHtml(url)}</span>
    </div>
    <span class="detail-count">${item.markers.length} 条标记</span>
  `;

  const sorted = [...item.markers].reverse();  // 新的在前

  els.detailList.innerHTML = sorted
    .map((m, i) => {
      const typeIcon = m.type === 'underline' ? 'U̲' : '▣';
      const typeLabel = m.type === 'underline' ? '划线' : '高亮';
      const timeStr = m.timestamp ? formatTime(m.timestamp) : '';
      const noteHtml = m.note
        ? `<div class="marker-note">💬 ${escapeHtml(m.note)}</div>`
        : '';
      const tagsHtml = (m.tags || []).length
        ? `<div class="marker-detail-tags">${m.tags.map((t) => `<span class="marker-tag">${escapeHtml(t)}</span>`).join('')}</div>`
        : '';
      return `
        <li class="marker-detail-item" data-id="${m.id}">
          <div class="marker-detail-top">
            <span class="marker-type-badge" style="color:${m.color}" title="${typeLabel}">${typeIcon}</span>
            <span class="marker-detail-text">${escapeHtml(m.text)}</span>
            <span class="marker-detail-time">${timeStr}</span>
            <button class="marker-detail-del" title="删除">×</button>
          </div>
          ${tagsHtml}
          ${noteHtml}
        </li>`;
    })
    .join('');

  // 删除单条事件
  els.detailList.querySelectorAll('.marker-detail-del').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.closest('.marker-detail-item').dataset.id;
      deleteSingleMarker(url, id);
    });
  });
}

// ---------- 删除操作 ----------

async function deleteSingleMarker(siteUrl, markerId) {
  const item = allData.find((d) => d.url === siteUrl);
  if (!item) return;
  item.markers = item.markers.filter((m) => m.id !== markerId);
  await saveSite(item);
  renderDetail(siteUrl);
  renderSiteList();
  updateStats();
}

async function deleteSite(siteUrl) {
  const item = allData.find((d) => d.url === siteUrl);
  if (!item) return;
  const count = item.markers.length;
  showConfirm(`确定删除「${getHost(siteUrl)}」的全部 ${count} 条标记吗？`, async () => {
    allData = allData.filter((d) => d.url !== siteUrl);
    await chrome.storage.local.remove('markers_' + siteUrl);
    if (selectedUrl === siteUrl) {
      selectedUrl = null;
      els.detailPlaceholder.style.display = '';
      els.detailContent.style.display = 'none';
    }
    renderSiteList();
    updateStats();
  });
}

async function clearAll() {
  const keys = allData.map((d) => 'markers_' + d.url);
  await chrome.storage.local.remove(keys);
  allData = [];
  selectedUrl = null;
  els.detailPlaceholder.style.display = '';
  els.detailContent.style.display = 'none';
  renderSiteList();
  updateStats();
}

async function saveSite(item) {
  if (item.markers.length === 0) {
    await chrome.storage.local.remove('markers_' + item.url);
    allData = allData.filter((d) => d.url !== item.url);
  } else {
    await chrome.storage.local.set({ ['markers_' + item.url]: item.markers });
  }
}

// ---------- 导出 ----------

function exportAll() {
  if (allData.length === 0) { alert('无标记可导出'); return; }

  let text = '📝 网页标记 · 全部导出\n' + '='.repeat(50) + '\n\n';
  allData.forEach((item, pi) => {
    text += `## ${pi + 1}. ${item.url}\n\n`;
    item.markers.forEach((m, mi) => {
      const type = m.type === 'underline' ? '[划线]' : '[高亮]';
      const time = m.timestamp ? new Date(m.timestamp).toLocaleString('zh-CN') : '';
      text += `  ${mi + 1}. ${type} ${m.text}\n`;
      text += `     颜色: ${m.color} | 时间: ${time}\n`;
      if (m.note) text += `     批注: ${m.note}\n`;
    });
    text += '\n';
  });

  navigator.clipboard.writeText(text).then(() => {
    showToast('已复制全部标记到剪贴板');
  }).catch(() => {
    const blob = new Blob([text], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '网页标记_全部_' + new Date().toISOString().slice(0, 10) + '.txt';
    a.click();
  });
}

// ---------- 统计 ----------

function updateStats() {
  let totalMarkers = 0;
  let totalNotes = 0;
  let totalPages = 0;
  allData.forEach((item) => {
    const filtered = selectedTag === '__all__'
      ? item.markers
      : item.markers.filter((m) => (m.tags || []).includes(selectedTag));
    if (filtered.length > 0) totalPages++;
    totalMarkers += filtered.length;
    totalNotes += filtered.filter((m) => m.note).length;
  });
  els.statPages.textContent = totalPages;
  els.statTotal.textContent = totalMarkers;
  els.statNotes.textContent = totalNotes;
}

// ---------- Modal ----------

let modalCallback = null;

function showConfirm(msg, cb) {
  els.modalMsg.textContent = msg;
  els.modalOverlay.style.display = 'flex';
  modalCallback = cb;
  els.modalConfirm.addEventListener('click', async () => {
    hideModal();
    if (modalCallback) await modalCallback();
  }, { once: true });
}

function hideModal() {
  els.modalOverlay.style.display = 'none';
  modalCallback = null;
}

// ---------- 工具函数 ----------

function getHost(url) {
  try { return new URL(url).hostname; } catch (e) { return url; }
}

function truncateUrl(url, max) {
  return url.length > max ? url.slice(0, max) + '…' : url;
}

function formatTime(ts) {
  const d = new Date(ts);
  const now = new Date();
  const diff = now - d;
  if (diff < 86400000) {
    return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function showToast(msg) {
  const toast = document.createElement('div');
  toast.textContent = msg;
  toast.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#333;color:#fff;padding:10px 24px;border-radius:20px;font-size:14px;z-index:9999;opacity:0;transition:opacity .3s;';
  document.body.appendChild(toast);
  requestAnimationFrame(() => { toast.style.opacity = '1'; });
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 2000);
}
