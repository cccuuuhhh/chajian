// ============================================================
//  popup/popup.js — 弹出面板交互逻辑（完整实现）
//  职责：状态同步、颜色联动、标记列表管理、导入导出
// ============================================================

document.addEventListener('DOMContentLoaded', init);

// ---------- DOM 引用 ----------

let els = {};

// ---------- 本地状态 ----------

let currentColor = '#FFEB3B';
let markerMode = false;
let drawMode = false;
let markers = [];
let selectedTag = '__all__';

// ---------- 初始化 ----------

async function init() {
  cacheDom();

  // 加载配置
  const config = await getConfig();
  currentColor = config.defaultColor || '#FFEB3B';
  highlightColorBtn(currentColor);

  // 同步 content script 状态
  await syncFromContent();

  // 绑定事件
  bindEvents();

  // 加载标记列表
  await refreshMarkerList();
}

function cacheDom() {
  els = {
    toggleMode:    document.getElementById('toggleMode'),
    toggleDraw:    document.getElementById('toggleDraw'),
    colorBtns:     document.querySelectorAll('.color-btn'),
    btnSave:       document.getElementById('btnSave'),
    btnClear:      document.getElementById('btnClear'),
    btnExport:     document.getElementById('btnExport'),
    btnExportPdf:  document.getElementById('btnExportPdf'),
    btnManager:    document.getElementById('btnManager'),
    markerList:    document.getElementById('markerList'),
    markerCount:   document.getElementById('markerCount'),
    tagFilter:     document.getElementById('tagFilter'),
  };
}

// ---------- 状态同步 ----------

/**
 * 从 content script 拉取当前状态
 */
async function syncFromContent() {
  const state = await sendToActiveTab({ type: 'GET_STATE' });
  if (state) {
    markerMode = state.isActive;
    drawMode = state.drawMode || false;
    if (state.currentColor) currentColor = state.currentColor;
    els.toggleMode.checked = markerMode;
    els.toggleDraw.checked = drawMode;
    highlightColorBtn(currentColor);
  }
}

// ---------- 事件绑定 ----------

function bindEvents() {
  // 标记模式开关
  els.toggleMode.addEventListener('change', async (e) => {
    markerMode = e.target.checked;
    const resp = await sendToActiveTab({ type: 'TOGGLE_MARKER_MODE', payload: markerMode });
    if (resp?.success) {
      chrome.runtime.sendMessage({ type: 'UPDATE_CONTEXT_MENU', isActive: markerMode });
    }
    // 关闭标记模式时同步关闭涂鸦开关
    if (!markerMode && drawMode) {
      drawMode = false;
      els.toggleDraw.checked = false;
    }
  });

  // 涂鸦模式开关
  els.toggleDraw.addEventListener('change', async (e) => {
    drawMode = e.target.checked;
    // 涂鸦模式依赖标记模式，自动开启标记模式
    if (drawMode && !markerMode) {
      markerMode = true;
      els.toggleMode.checked = true;
      await sendToActiveTab({ type: 'TOGGLE_MARKER_MODE', payload: true });
      chrome.runtime.sendMessage({ type: 'UPDATE_CONTEXT_MENU', isActive: true });
    }
    await sendToActiveTab({ type: 'TOGGLE_DRAW_MODE', payload: drawMode });
  });

  // 颜色按钮 —— 同步到 content script
  els.colorBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      currentColor = btn.dataset.color;
      highlightColorBtn(currentColor);
      await sendToActiveTab({ type: 'SET_COLOR', payload: currentColor });
    });
  });

  // 保存标记（实际上标记已自动保存，这里是确认 + 刷新）
  els.btnSave.addEventListener('click', async () => {
    await sendToActiveTab({ type: 'SAVE_MARKERS' });
    await refreshMarkerList();
    flashButton(els.btnSave);
  });

  // 清除标记
  els.btnClear.addEventListener('click', async () => {
    if (!markers.length) return;

    const confirmed = confirm(`确定要清除当前页面的 ${markers.length} 条标记吗？`);
    if (!confirmed) return;

    await sendToActiveTab({ type: 'CLEAR_MARKERS' });
    await refreshMarkerList();
  });

  // 导出 PDF
  if (els.btnExportPdf) {
    els.btnExportPdf.addEventListener('click', async () => {
      els.btnExportPdf.textContent = '⏳ 生成中…';
      els.btnExportPdf.disabled = true;
      await sendToActiveTab({ type: 'EXPORT_PDF' });
      els.btnExportPdf.textContent = '📄 导出 PDF';
      els.btnExportPdf.disabled = false;
      window.close(); // 关闭 popup 让用户看到下载
    });
  }

  // 管理页面
  if (els.btnManager) {
    els.btnManager.addEventListener('click', () => {
      const url = chrome.runtime.getURL('manager/manager.html');
      chrome.tabs.create({ url });
    });
  }

  // 导出标记
  if (els.btnExport) {
    els.btnExport.addEventListener('click', exportMarkers);
  }

  // 标记列表点击 —— 跳转定位
  els.markerList.addEventListener('click', (e) => {
    const item = e.target.closest('.marker-item');
    if (!item) return;

    const markerId = item.dataset.id;
    if (markerId) {
      sendToActiveTab({ type: 'SCROLL_TO_MARKER', payload: markerId });
    }
  });
}

// ---------- 标记列表 ----------

async function refreshMarkerList() {
  const response = await sendToActiveTab({ type: 'LOAD_MARKERS' });
  markers = response?.markers || [];

  // 收集所有标签
  const tagSet = new Set();
  markers.forEach((m) => (m.tags || []).forEach((t) => tagSet.add(t)));
  const allTags = [...tagSet].sort();

  // 渲染标签筛选栏
  if (allTags.length > 0) {
    els.tagFilter.style.display = 'flex';
    els.tagFilter.innerHTML =
      `<button class="tag-chip${selectedTag === '__all__' ? ' active' : ''}" data-tag="__all__">全部</button>` +
      allTags
        .map(
          (t) =>
            `<button class="tag-chip${selectedTag === t ? ' active' : ''}" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`
        )
        .join('');
    // 绑定点击
    els.tagFilter.querySelectorAll('.tag-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        selectedTag = chip.dataset.tag;
        refreshMarkerList();
      });
    });
  } else {
    els.tagFilter.style.display = 'none';
  }

  // 按标签筛选
  let filtered = markers;
  if (selectedTag !== '__all__') {
    filtered = markers.filter((m) => (m.tags || []).includes(selectedTag));
  }

  els.markerCount.textContent = filtered.length + (markers.length !== filtered.length ? ` / ${markers.length}` : '');

  if (filtered.length === 0) {
    els.markerList.innerHTML = '<li class="marker-empty">' + (markers.length > 0 ? '无匹配标记' : '暂无标记') + '</li>';
    return;
  }

  // 最新标记在前
  const sorted = [...filtered].reverse();

  els.markerList.innerHTML = sorted
    .map((m) => {
      const typeIcon = m.type === 'underline' ? 'U̲' : '▣';
      const typeTitle = m.type === 'underline' ? '划线' : '高亮';
      const notePreview = m.note
        ? `<span class="marker-item-note">${escapeHtml(m.note.slice(0, 30))}</span>`
        : '';
      const noteClass = m.note ? ' has-note' : '';
      const tagsHtml = (m.tags || []).length
        ? `<span class="marker-item-tags">${m.tags.map((t) => `<span class="marker-tag">${escapeHtml(t)}</span>`).join('')}</span>`
        : '';
      return `
      <li class="marker-item${noteClass}" data-id="${m.id}" title="点击定位到标记位置">
        <span class="marker-item-type" title="${typeTitle}">${typeIcon}</span>
        <span class="marker-item-swatch" style="background:${m.color}"></span>
        <span class="marker-item-body">
          <span class="marker-item-text">${escapeHtml(m.text.slice(0, 50))}</span>
          ${tagsHtml}
          ${notePreview}
        </span>
        <span class="marker-item-del" data-id="${m.id}" title="删除此标记">×</span>
      </li>`;
    })
    .join('');

  // 为删除按钮绑定事件
  els.markerList.querySelectorAll('.marker-item-del').forEach((delBtn) => {
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteMarker(e.target.dataset.id);
    });
  });
}

/**
 * 删除单条标记
 */
async function deleteMarker(markerId) {
  // 从列表中移除
  markers = markers.filter((m) => m.id !== markerId);

  // 移除对应高亮 DOM
  await sendToActiveTab({ type: 'DELETE_MARKER', payload: markerId });

  // 保存并刷新
  await sendToActiveTab({ type: 'SAVE_MARKERS' });
  await refreshMarkerList();
}

// ---------- 导出 ----------

function exportMarkers() {
  if (!markers.length) {
    alert('当前页面无标记可导出');
    return;
  }

  const lines = markers.map((m, i) => {
    const time = new Date(m.timestamp).toLocaleString('zh-CN');
    const typeLabel = m.type === 'underline' ? '[划线]' : '[高亮]';
    const noteLine = m.note ? `\n    批注: ${m.note}` : '';
    return `[${i + 1}] ${typeLabel} ${m.text}\n    颜色: ${m.color} | 时间: ${time}${noteLine}`;
  });

  const text = `网页标记导出 — ${location.href}\n\n` + lines.join('\n\n');

  navigator.clipboard.writeText(text).then(() => {
    showToast('已复制到剪贴板');
  }).catch(() => {
    // 降级：显示在 textarea
    showExportDialog(text);
  });
}

function showExportDialog(text) {
  const existing = document.getElementById('wm-export-dialog');
  if (existing) existing.remove();

  const div = document.createElement('div');
  div.id = 'wm-export-dialog';
  div.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.5);z-index:999999;display:flex;align-items:center;justify-content:center;';
  div.innerHTML = `
    <div style="background:#fff;border-radius:8px;padding:16px;width:90%;max-width:500px;">
      <h3 style="margin:0 0 8px;">导出标记</h3>
      <textarea readonly style="width:100%;height:200px;font-size:12px;border:1px solid #ddd;border-radius:4px;padding:8px;">${escapeHtml(text)}</textarea>
      <button style="margin-top:8px;padding:6px 16px;background:#2196F3;color:#fff;border:none;border-radius:4px;cursor:pointer;" onclick="this.closest('#wm-export-dialog').remove()">关闭</button>
    </div>`;
  document.body.appendChild(div);
}

// ---------- UI 辅助 ----------

function highlightColorBtn(color) {
  els.colorBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.color === color);
  });
}

function flashButton(btn) {
  const orig = btn.textContent;
  btn.textContent = '✓ 已保存';
  btn.style.background = '#4CAF50';
  setTimeout(() => {
    btn.textContent = orig;
    btn.style.background = '';
  }, 1200);
}

function showToast(msg) {
  const toast = document.createElement('div');
  toast.textContent = msg;
  toast.style.cssText = 'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);background:#333;color:#fff;padding:8px 20px;border-radius:20px;font-size:13px;z-index:999999;opacity:0;transition:opacity .3s;';
  document.body.appendChild(toast);
  requestAnimationFrame(() => { toast.style.opacity = '1'; });
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 1800);
}

// ---------- 工具函数 ----------

function getConfig() {
  return new Promise((resolve) => {
    chrome.storage.sync.get('markerConfig', (data) => {
      resolve(data.markerConfig || {});
    });
  });
}

function sendToActiveTab(message) {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs[0] || !tabs[0].id) {
        resolve(null);
        return;
      }
      chrome.tabs.sendMessage(tabs[0].id, message, (response) => {
        if (chrome.runtime.lastError) {
          resolve(null);
        } else {
          resolve(response);
        }
      });
    });
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
