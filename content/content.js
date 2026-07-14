// ============================================================
//  content/content.js — 完整实现
//  功能：标记 + 批注气泡 + 持久化恢复 + 涂鸦绘制
// ============================================================

(function () {
  'use strict';

  const MARKER_CLASS = 'web-marker-highlight';
  const TOOLBAR_ID = 'web-marker-toolbar';
  const NOTE_ID = 'web-marker-note-bubble';

  // ===================== 状态 =====================

  const state = {
    markers: [],
    config: null,
    isActive: false,
    selectedRange: null,
    currentColor: '#FFEB3B',
    markType: 'highlight',          // 'highlight' | 'underline'
    toolbarEl: null,
    processing: false,
    // 涂鸦模式
    drawMode: false,
    isDrawing: false,
    drawCanvas: null,
    drawCtx: null,
  };

  // ===================== 初始化 =====================

  async function init() {
    console.log('[Scrawl] 注入:', location.href);
    await loadConfig();
    state.currentColor = state.config.defaultColor;
    state.markType = state.config.defaultType || 'highlight';

    injectToolbar();
    initDrawCanvas();
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('mousemove', onDrawMove);
    document.addEventListener('mouseleave', onDrawEnd);
    document.addEventListener('click', onGlobalClick, true);
    document.addEventListener('keydown', onKeyDown);
    chrome.runtime.onMessage.addListener(handleMessage);

    await restoreMarkers();
  }

  function loadConfig() {
    return new Promise((resolve) => {
      chrome.storage.sync.get('markerConfig', (data) => {
        state.config = data.markerConfig || {
          defaultColor: '#FFEB3B',
          defaultOpacity: 0.6,
          defaultType: 'highlight',
        };
        resolve();
      });
    });
  }

  // ===================== 工具栏 =====================

  function injectToolbar() {
    if (document.getElementById(TOOLBAR_ID)) return;

    const toolbar = document.createElement('div');
    toolbar.id = TOOLBAR_ID;
    toolbar.innerHTML = `
      <div class="wm-colors">
        <button data-color="#FFEB3B" class="wm-color active" style="background:#FFEB3B" title="明黄"></button>
        <button data-color="#4CAF50" class="wm-color" style="background:#4CAF50" title="翠绿"></button>
        <button data-color="#2196F3" class="wm-color" style="background:#2196F3" title="天蓝"></button>
        <button data-color="#FF5722" class="wm-color" style="background:#FF5722" title="橙红"></button>
        <button data-color="#9C27B0" class="wm-color" style="background:#9C27B0" title="紫色"></button>
      </div>
      <div class="wm-actions">
        <button class="wm-btn-draw" title="涂鸦模式">✏️</button>
        <button class="wm-btn-clear-draw" title="清除涂鸦" style="display:none">🗑️</button>
        <button class="wm-btn-cancel">×</button>
      </div>
    `;

    const style = document.createElement('style');
    style.textContent = `
      #${TOOLBAR_ID} {
        position:absolute;z-index:2147483647;
        display:none;align-items:center;gap:8px;
        padding:6px 10px;
        background:#fff;border:1px solid #ddd;
        border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.15);
        font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
        user-select:none;white-space:nowrap;
      }
      #${TOOLBAR_ID} .wm-colors{display:flex;gap:6px;}
      #${TOOLBAR_ID} .wm-color{
        width:22px;height:22px;border:2px solid transparent;
        border-radius:50%;cursor:pointer;padding:0;outline:none;
        transition:transform .12s,border-color .12s;
      }
      #${TOOLBAR_ID} .wm-color:hover{transform:scale(1.2);}
      #${TOOLBAR_ID} .wm-color.active{
        border-color:#333;box-shadow:0 0 0 1px #fff,0 0 0 3px #333;
      }
      #${TOOLBAR_ID} .wm-actions{display:flex;gap:4px;}
      #${TOOLBAR_ID} .wm-btn-cancel{
        width:26px;height:26px;font-size:18px;line-height:1;
        background:transparent;color:#999;border:none;border-radius:50%;
        cursor:pointer;transition:background .12s;
      }
      #${TOOLBAR_ID} .wm-btn-cancel:hover{background:#f0f0f0;color:#333;}

      #${TOOLBAR_ID} .wm-btn-draw{
        width:30px;height:26px;font-size:14px;
        background:transparent;color:#999;border:1px solid #ddd;
        border-radius:4px;cursor:pointer;padding:0;outline:none;
        transition:background .12s,color .12s;
      }
      #${TOOLBAR_ID} .wm-btn-draw:hover{background:#fff3e0;color:#ff9800;}
      #${TOOLBAR_ID} .wm-btn-draw.active{
        background:#fff3e0;color:#ff9800;border-color:#ff9800;
      }
      #${TOOLBAR_ID} .wm-btn-clear-draw{
        width:30px;height:26px;font-size:14px;
        background:transparent;color:#999;border:1px solid #ddd;
        border-radius:4px;cursor:pointer;padding:0;outline:none;
        transition:background .12s,color .12s;
      }
      #${TOOLBAR_ID} .wm-btn-clear-draw:hover{background:#ffebee;color:#f44336;}

      .${MARKER_CLASS}{cursor:pointer;border-radius:2px;transition:filter .12s;position:relative;}
      .${MARKER_CLASS}[data-type="highlight"]:hover{filter:brightness(.85);}
      .${MARKER_CLASS}[data-type="underline"]:hover{filter:brightness(.9);}
      /* 批注指示器：右上角小三角 */
      .${MARKER_CLASS}[data-has-note="true"]::after{
        content:'';position:absolute;top:0;right:0;
        width:0;height:0;
        border-style:solid;
        border-width:0 8px 8px 0;
        border-color:transparent #FF9800 transparent transparent;
        pointer-events:none;
      }

      #${NOTE_ID} {
        position:absolute;z-index:2147483646;
        display:none;flex-direction:column;gap:6px;
        width:260px;padding:10px;
        background:#fff;border:1px solid #ddd;
        border-radius:8px;box-shadow:0 4px 20px rgba(0,0,0,.18);
        font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
        font-size:13px;
      }
      #${NOTE_ID} textarea{
        width:100%;height:64px;resize:vertical;
        border:1px solid #e0e0e0;border-radius:4px;padding:6px 8px;
        font-size:13px;font-family:inherit;outline:none;
      }
      #${NOTE_ID} textarea:focus{border-color:#2196F3;}
      #${NOTE_ID} .wm-note-actions{display:flex;justify-content:flex-end;gap:6px;}
      #${NOTE_ID} .wm-note-actions button{
        padding:4px 12px;font-size:12px;font-weight:600;
        border:none;border-radius:4px;cursor:pointer;
      }
      #${NOTE_ID} .wm-note-save{background:#2196F3;color:#fff;}
      #${NOTE_ID} .wm-note-save:hover{background:#1976D2;}
      #${NOTE_ID} .wm-note-cancel{background:#f5f5f5;color:#666;}
      #${NOTE_ID} .wm-note-cancel:hover{background:#eee;}
      #${NOTE_ID} .wm-note-delete{background:#fff;color:#f44336;border:1px solid #f44336 !important;}
      #${NOTE_ID} .wm-note-delete:hover{background:#ffebee;}
    `;

    document.body.appendChild(style);
    document.body.appendChild(toolbar);
    state.toolbarEl = toolbar;

    // 事件绑定
    toolbar.querySelector('.wm-btn-cancel').addEventListener('click', () => {
      if (state.drawMode) {
        toggleDrawMode();
      } else {
        hideToolbar();
      }
    });
    toolbar.querySelectorAll('.wm-color').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.currentColor = btn.dataset.color;
        toolbar.querySelectorAll('.wm-color').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        // 点击颜色后直接标记选中文字，无需再按"标记"按钮
        doMark();
      });
    });
    // 涂鸦按钮事件
    const drawBtn = toolbar.querySelector('.wm-btn-draw');
    if (drawBtn) {
      drawBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleDrawMode();
      });
    }
    const clearDrawBtn = toolbar.querySelector('.wm-btn-clear-draw');
    if (clearDrawBtn) {
      clearDrawBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        clearDrawings();
      });
    }
  }

  function showToolbar(range) {
    if (!state.toolbarEl || !state.isActive) return;
    const rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) { hideToolbar(); return; }

    const scrollX = window.scrollX, scrollY = window.scrollY;
    const vw = window.innerWidth, vh = window.innerHeight;
    const tw = state.toolbarEl.offsetWidth, th = state.toolbarEl.offsetHeight;
    const gap = 10, edgePad = 8;

    // 默认：选区上方居中
    let top = rect.top + scrollY - th - gap;
    let left = rect.left + scrollX + rect.width / 2 - tw / 2;

    // —— 垂直边缘自适应 ——
    // 上方空间不足 → 放到选区下方
    if (top < scrollY + edgePad) {
      top = rect.bottom + scrollY + gap;
    }
    // 下方空间也不足 → 贴视口底部
    if (top + th > scrollY + vh - edgePad) {
      top = scrollY + vh - th - edgePad;
    }
    // 兜底：不超出视口顶部
    if (top < scrollY + edgePad) {
      top = scrollY + edgePad;
    }

    // —— 水平边缘自适应 ——
    // 右边缘超出 → 贴右边缘
    if (left + tw > scrollX + vw - edgePad) {
      left = scrollX + vw - tw - edgePad;
    }
    // 左边缘超出 → 贴左边缘
    if (left < scrollX + edgePad) {
      left = scrollX + edgePad;
    }

    state.toolbarEl.style.top = top + 'px';
    state.toolbarEl.style.left = left + 'px';
    state.toolbarEl.style.display = 'flex';
  }

  function hideToolbar() {
    if (state.toolbarEl) state.toolbarEl.style.display = 'none';
  }

  // ===================== 涂鸦功能 =====================

  /**
   * 初始化涂鸦画布（全视口覆盖层）
   */
  function initDrawCanvas() {
    const canvas = document.createElement('canvas');
    canvas.id = 'wm-draw-canvas';
    canvas.width = document.documentElement.scrollWidth || window.innerWidth;
    canvas.height = document.documentElement.scrollHeight || window.innerHeight;
    canvas.style.cssText = `
      position:absolute;top:0;left:0;
      z-index:2147483645;
      pointer-events:none;cursor:crosshair;
      display:none;
    `;
    document.body.appendChild(canvas);
    state.drawCanvas = canvas;
    state.drawCtx = canvas.getContext('2d');
    state.drawCtx.lineCap = 'round';
    state.drawCtx.lineJoin = 'round';
    state.drawCtx.lineWidth = 3;

    // 绘图事件绑定在 document 上，画布保持 pointer-events:none，不拦截滚动
    window.addEventListener('resize', onDrawResize);
  }

  /**
   * 切换涂鸦模式
   */
  function toggleDrawMode() {
    state.drawMode = !state.drawMode;
    const canvas = state.drawCanvas;
    const drawBtn = state.toolbarEl?.querySelector('.wm-btn-draw');
    const clearDrawBtn = state.toolbarEl?.querySelector('.wm-btn-clear-draw');
    if (state.drawMode) {
      // 进入涂鸦模式：先刷新画布尺寸（文档可能已变化），再激活
      const newW = document.documentElement.scrollWidth || window.innerWidth;
      const newH = document.documentElement.scrollHeight || window.innerHeight;
      if (canvas.width !== newW || canvas.height !== newH) {
        const oldW = canvas.width, oldH = canvas.height;
        const imageData = state.drawCtx.getImageData(0, 0, oldW, oldH);
        canvas.width = newW;
        canvas.height = newH;
        state.drawCtx.lineCap = 'round';
        state.drawCtx.lineJoin = 'round';
        state.drawCtx.lineWidth = 3;
        state.drawCtx.putImageData(imageData, 0, 0);
      }
      canvas.style.display = 'block';
      document.body.style.userSelect = 'none';
      if (drawBtn) { drawBtn.classList.add('active'); drawBtn.textContent = '✏️✓'; }
      if (clearDrawBtn) clearDrawBtn.style.display = '';
      // 工具栏固定到右上角
      showDrawToolbar();
    } else {
      // 退出涂鸦模式
      canvas.style.display = 'none';
      document.body.style.userSelect = '';
      if (drawBtn) { drawBtn.classList.remove('active'); drawBtn.textContent = '✏️'; }
      if (clearDrawBtn) clearDrawBtn.style.display = 'none';
      hideToolbar();
      state.isDrawing = false;
    }
  }

  /**
   * 键盘事件：Esc 键快速退出涂鸦模式
   */
  function onKeyDown(e) {
    if (e.key === 'Escape' && state.drawMode) {
      e.preventDefault();
      toggleDrawMode();
    }
  }

  /**
   * 清除所有涂鸦
   */
  function clearDrawings() {
    if (state.drawCanvas && state.drawCtx) {
      state.drawCtx.clearRect(0, 0, state.drawCanvas.width, state.drawCanvas.height);
    }
  }

  /**
   * 涂鸦模式下工具栏固定在右上角
   */
  function showDrawToolbar() {
    if (!state.toolbarEl) return;
    const edgePad = 8;
    const scrollX = window.scrollX, scrollY = window.scrollY;
    // 先显示再测量尺寸，确保 offsetWidth 有效
    state.toolbarEl.style.visibility = 'hidden';
    state.toolbarEl.style.display = 'flex';
    const tw = state.toolbarEl.offsetWidth;
    const top = scrollY + edgePad;
    const left = scrollX + window.innerWidth - tw - edgePad;
    state.toolbarEl.style.top = top + 'px';
    state.toolbarEl.style.left = left + 'px';
    state.toolbarEl.style.visibility = '';
  }

  // --- 绘制事件处理 ---

  function onDrawStart(e) {
    if (!state.drawMode) return;
    e.preventDefault();
    state.isDrawing = true;
    // 使用 pageX/pageY（文档坐标），因为画布是 position:absolute 覆盖整个文档
    const x = e.pageX;
    const y = e.pageY;
    state.drawCtx.strokeStyle = state.currentColor;
    state.drawCtx.beginPath();
    state.drawCtx.moveTo(x, y);
  }

  function onDrawMove(e) {
    if (!state.isDrawing || !state.drawMode) return;
    e.preventDefault();
    const x = e.pageX;
    const y = e.pageY;
    state.drawCtx.lineTo(x, y);
    state.drawCtx.stroke();
    state.drawCtx.beginPath();
    state.drawCtx.moveTo(x, y);
  }

  function onDrawEnd(e) {
    if (!state.drawMode) return;
    e.preventDefault();
    state.isDrawing = false;
    state.drawCtx.beginPath();
  }

  /**
   * 窗口 resize 时保留涂鸦内容
   */
  function onDrawResize() {
    if (!state.drawCanvas || !state.drawCtx) return;
    const oldW = state.drawCanvas.width;
    const oldH = state.drawCanvas.height;
    const imageData = state.drawCtx.getImageData(0, 0, oldW, oldH);
    const newW = document.documentElement.scrollWidth || window.innerWidth;
    const newH = document.documentElement.scrollHeight || window.innerHeight;
    state.drawCanvas.width = newW;
    state.drawCanvas.height = newH;
    state.drawCtx.lineCap = 'round';
    state.drawCtx.lineJoin = 'round';
    state.drawCtx.lineWidth = 3;
    state.drawCtx.putImageData(imageData, 0, 0);
  }

  // ===================== 选区事件 =====================

  function onMouseUp(e) {
    // 涂鸦模式下不触发文字标记
    if (state.drawMode) { onDrawEnd(e); return; }
    setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !state.isActive) return;
      const range = sel.getRangeAt(0);
      if (state.toolbarEl && state.toolbarEl.contains(range.commonAncestorContainer)) return;
      state.selectedRange = range;
      showToolbar(range);
    }, 10);
  }

  function onMouseDown(e) {
    // 涂鸦模式下不隐藏工具栏（除非点击的是取消按钮）
    if (state.drawMode) {
      if (state.toolbarEl && state.toolbarEl.contains(e.target)) return;
      // 涂鸦模式下通过 document 开始绘制（画布不拦截事件，保证页面可滚动）
      onDrawStart(e);
      return;
    }
    if (state.toolbarEl && state.toolbarEl.style.display === 'flex' && !state.toolbarEl.contains(e.target)) {
      hideToolbar();
    }
    // 隐藏批注气泡（点击外部）
    const noteBubble = document.getElementById(NOTE_ID);
    if (noteBubble && noteBubble.style.display === 'flex' && !noteBubble.contains(e.target)) {
      hideNoteBubble();
    }
  }

  // ===================== 标记核心 =====================

  /**
   * 解除与给定 Range 重叠的所有旧标记 span，
   * 同时从 state.markers 中移除对应记录，防止嵌套标记破坏 DOM。
   */
  function unwrapOverlappingMarkers(range) {
    const overlapping = [];
    document.querySelectorAll('.' + MARKER_CLASS + '[data-marker-id]').forEach((el) => {
      if (range.intersectsNode(el)) overlapping.push(el);
    });
    if (overlapping.length === 0) return false;

    const removedIds = new Set();
    overlapping.forEach((el) => {
      const id = el.dataset.markerId;
      if (!id) return;
      removedIds.add(id);
      const parent = el.parentNode;
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
      parent.normalize();
    });

    state.markers = state.markers.filter((m) => !removedIds.has(m.id));
    saveMarkersToStorage();
    console.log('[Scrawl] 解除重叠旧标记:', removedIds.size, '条');
    return true;
  }

  function doMark() {
    if (state.processing) return;
    let range = state.selectedRange;
    if (!range || range.collapsed) return;
    state.processing = true;

    try {
      const text = range.toString().trim();
      if (!text) return;

      // 解除与新选区重叠的旧标记，防止 DOM 嵌套破坏
      const hadOverlap = unwrapOverlappingMarkers(range);

      // DOM 变更后刷新选区，避免 range 失效
      if (hadOverlap) {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed) {
          range = sel.getRangeAt(0);
          state.selectedRange = range;
        } else {
          // 选区已失效，放弃本次标记
          return;
        }
      }

      const marker = {
        id: 'wm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
        text,
        type: state.markType,
        color: state.currentColor,
        opacity: state.config.defaultOpacity,
        note: '',
        tags: [],
        url: location.href,
        timestamp: Date.now(),
      };

      highlightRange(range, marker);
      state.markers.push(marker);

      // 打 marker id
      const allSpans = document.querySelectorAll('.' + MARKER_CLASS + ':not([data-marker-id])');
      if (allSpans.length > 0) allSpans[allSpans.length - 1].dataset.markerId = marker.id;

      saveMarkersToStorage();
      window.getSelection().removeAllRanges();
      hideToolbar();
      console.log('[Scrawl] 已标记:', text.slice(0, 30));
    } catch (err) {
      console.error('[Scrawl] 标记失败:', err);
    } finally {
      state.processing = false;
    }
  }

  function highlightRange(range, marker) {
    if (range.startContainer === range.endContainer && range.startContainer.nodeType === Node.TEXT_NODE) {
      const span = createMarkerSpan(marker);
      range.surroundContents(span);
      return;
    }
    const textNodes = getTextNodesInRange(range);
    for (const { node, startOffset, endOffset } of textNodes) {
      if (startOffset === endOffset) continue;
      const splitNode = node.splitText(startOffset);
      const targetNode = splitNode.splitText(endOffset - startOffset);
      if (!targetNode.textContent) continue;
      const span = createMarkerSpan(marker);
      targetNode.parentNode.replaceChild(span, targetNode);
      span.appendChild(targetNode);
    }
  }

  function getTextNodesInRange(range) {
    const result = [];
    const sNode = range.startContainer, eNode = range.endContainer;
    const sOff = range.startOffset, eOff = range.endOffset;
    if (sNode === eNode && sNode.nodeType === Node.TEXT_NODE) {
      result.push({ node: sNode, startOffset: sOff, endOffset: eOff });
      return result;
    }
    const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => range.intersectsNode(n) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
    });
    let node;
    while ((node = walker.nextNode())) {
      const s = node === sNode ? sOff : 0;
      const e = node === eNode ? eOff : node.textContent.length;
      if (s < e) result.push({ node, startOffset: s, endOffset: e });
    }
    return result;
  }

  function createMarkerSpan(marker) {
    const span = document.createElement('span');
    span.className = MARKER_CLASS;
    span.dataset.type = marker.type;
    span.dataset.color = marker.color;
    span.dataset.hasNote = marker.note ? 'true' : 'false';

    if (marker.type === 'underline') {
      span.style.textDecoration = 'underline';
      span.style.textDecorationColor = marker.color;
      span.style.textDecorationThickness = '2px';
      span.style.textUnderlineOffset = '2px';
    } else {
      span.style.backgroundColor = hexToRgba(marker.color, marker.opacity || state.config.defaultOpacity);
    }
    return span;
  }

  function hexToRgba(hex, alpha) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  // ===================== 批注气泡 =====================

  let currentNoteMarkerId = null;

  function onGlobalClick(e) {
    // 涂鸦模式下，仅允许工具栏按钮的点击通过
    if (state.drawMode) {
      if (!(state.toolbarEl && state.toolbarEl.contains(e.target))) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
    const markerEl = e.target.closest('.' + MARKER_CLASS);
    if (!markerEl) return;
    if (!markerEl.dataset.markerId) return;
    // 避免工具栏内误触发
    if (state.toolbarEl && state.toolbarEl.contains(e.target)) return;

    e.stopPropagation();
    currentNoteMarkerId = markerEl.dataset.markerId;
    showNoteBubble(markerEl);
  }

  function showNoteBubble(markerEl) {
    removeNoteBubble();

    const marker = state.markers.find((m) => m.id === currentNoteMarkerId);
    if (!marker) return;

    const rect = markerEl.getBoundingClientRect();
    const scrollX = window.scrollX, scrollY = window.scrollY;

    const bubble = document.createElement('div');
    bubble.id = NOTE_ID;

    // 显示标记类型标签
    const typeLabel = marker.type === 'underline' ? '划线' : '高亮';
    bubble.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:12px;color:#999;">${typeLabel} · 批注</span>
        <span style="font-size:11px;color:#bbb;">${escapeHtml(marker.text.slice(0, 20))}</span>
      </div>
      <textarea id="wm-note-textarea" placeholder="添加批注…">${escapeHtml(marker.note || '')}</textarea>
      <input type="text" id="wm-tags-input" placeholder="标签，用逗号分隔…" value="${escapeHtml((marker.tags || []).join(', '))}" style="width:100%;padding:5px 8px;border:1px solid #e0e0e0;border-radius:4px;font-size:12px;outline:none;">
      <div class="wm-note-actions">
        <button class="wm-note-delete" id="wm-note-delete">删除标记</button>
        <button class="wm-note-cancel" id="wm-note-cancel">取消</button>
        <button class="wm-note-save" id="wm-note-save">保存</button>
      </div>
    `;

    document.body.appendChild(bubble);

    // 定位：默认在标记下方居中，自适应四边边缘
    const vw = window.innerWidth, vh = window.innerHeight;
    const bw = 280, bh = 210; // 气泡大致宽高（用于边缘检测）
    const edgePad = 8, gap = 6;

    let top = rect.bottom + scrollY + gap;
    let left = rect.left + scrollX + rect.width / 2 - bw / 2;

    // 下方空间不足 → 翻到上方
    if (top + bh > scrollY + vh - edgePad) {
      top = rect.top + scrollY - bh - gap;
    }
    // 上方空间也不足 → 贴视口底部
    if (top < scrollY + edgePad) {
      top = scrollY + vh - bh - edgePad;
    }
    // 兜底
    if (top < scrollY + edgePad) {
      top = scrollY + edgePad;
    }

    // 水平边缘自适应
    if (left < scrollX + edgePad) {
      left = scrollX + edgePad;
    }
    if (left + bw > scrollX + vw - edgePad) {
      left = scrollX + vw - bw - edgePad;
    }

    bubble.style.top = top + 'px';
    bubble.style.left = left + 'px';
    bubble.style.display = 'flex';

    // 事件绑定
    document.getElementById('wm-note-save').addEventListener('click', saveNote);
    document.getElementById('wm-note-cancel').addEventListener('click', hideNoteBubble);
    document.getElementById('wm-note-delete').addEventListener('click', deleteMarkerFromBubble);

    // 自动聚焦
    setTimeout(() => {
      const ta = document.getElementById('wm-note-textarea');
      if (ta) ta.focus();
    }, 50);
  }

  function saveNote() {
    const textarea = document.getElementById('wm-note-textarea');
    const tagsInput = document.getElementById('wm-tags-input');
    if (!textarea) return;
    const note = textarea.value.trim();
    const tags = tagsInput
      ? tagsInput.value.split(',').map((t) => t.trim()).filter(Boolean)
      : [];

    const marker = state.markers.find((m) => m.id === currentNoteMarkerId);
    if (marker) {
      marker.note = note;
      marker.tags = tags;
      saveMarkersToStorage();
      const el = document.querySelector('.' + MARKER_CLASS + '[data-marker-id="' + currentNoteMarkerId + '"]');
      if (el) el.dataset.hasNote = note ? 'true' : 'false';
      console.log('[网页标记] 批注+标签已保存');
    }
    hideNoteBubble();
  }

  function hideNoteBubble() {
    removeNoteBubble();
    currentNoteMarkerId = null;
  }

  function removeNoteBubble() {
    const existing = document.getElementById(NOTE_ID);
    if (existing) existing.remove();
  }

  function deleteMarkerFromBubble() {
    const id = currentNoteMarkerId;
    removeNoteBubble();

    // 移除高亮 DOM
    const el = document.querySelector('.' + MARKER_CLASS + '[data-marker-id="' + id + '"]');
    if (el) {
      const parent = el.parentNode;
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
      parent.normalize();
    }
    state.markers = state.markers.filter((m) => m.id !== id);
    saveMarkersToStorage();
    currentNoteMarkerId = null;
    console.log('[Scrawl] 已删除标记');
  }

  // ===================== 持久化 =====================

  function getStorageKey() {
    return 'markers_' + location.href;
  }

  function saveMarkersToStorage() {
    chrome.storage.local.set({ [getStorageKey()]: state.markers }, () => {
      console.log('[Scrawl] 已保存', state.markers.length, '条');
    });
  }

  async function restoreMarkers() {
    return new Promise((resolve) => {
      chrome.storage.local.get(getStorageKey(), (data) => {
        const saved = data[getStorageKey()] || [];
        if (saved.length === 0) { resolve(); return; }
        console.log('[Scrawl] 恢复', saved.length, '条');
        state.markers = saved;
        restoreHighlight(saved);
        resolve();
      });
    });
  }

  function restoreHighlight(markers) {
    const sorted = [...markers].sort((a, b) => b.text.length - a.text.length);
    const usedRanges = [];
    for (const marker of sorted) {
      const found = findAndHighlightText(marker, usedRanges);
      if (!found) console.warn('[Scrawl] 无法恢复:', marker.text.slice(0, 30));
    }
  }

  function findAndHighlightText(marker, usedRanges) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        if (n.parentElement?.closest?.('script,style,noscript,textarea,.' + MARKER_CLASS + ',#' + TOOLBAR_ID + ',#' + NOTE_ID))
          return NodeFilter.FILTER_REJECT;
        return n.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    const searchText = marker.text;
    let node;
    while ((node = walker.nextNode())) {
      const content = node.textContent;
      let idx = content.indexOf(searchText);
      while (idx !== -1) {
        const overlaps = usedRanges.some((r) => r.node === node && idx < r.end && idx + searchText.length > r.start);
        if (!overlaps) {
          try {
            const range = document.createRange();
            range.setStart(node, idx);
            range.setEnd(node, idx + searchText.length);
            const span = createMarkerSpan(marker);
            span.dataset.markerId = marker.id;
            range.surroundContents(span);
            usedRanges.push({ node, start: idx, end: idx + searchText.length });
            return true;
          } catch (e) { /* continue */ }
        }
        idx = content.indexOf(searchText, idx + 1);
      }
    }
    return false;
  }

  function clearAllHighlights() {
    document.querySelectorAll('.' + MARKER_CLASS).forEach((el) => {
      const parent = el.parentNode;
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
    });
    document.body.normalize();
  }

  // ===================== PDF 导出引擎 =====================

  let libsLoaded = false;

  /**
   * 动态加载 html2canvas + jspdf
   */
  function ensureLibs() {
    return new Promise((resolve, reject) => {
      if (libsLoaded && window.html2canvas && window.jspdf) {
        resolve();
        return;
      }
      let loaded = 0;
      function onLoad() { loaded++; if (loaded === 2) { libsLoaded = true; resolve(); } }
      function onErr(e) { reject(e); }

      if (!window.html2canvas) {
        const s1 = document.createElement('script');
        s1.src = chrome.runtime.getURL('lib/html2canvas.min.js');
        s1.onload = onLoad;
        s1.onerror = onErr;
        document.head.appendChild(s1);
      } else { onLoad(); }

      if (!window.jspdf) {
        const s2 = document.createElement('script');
        s2.src = chrome.runtime.getURL('lib/jspdf.umd.min.js');
        s2.onload = onLoad;
        s2.onerror = onErr;
        document.head.appendChild(s2);
      } else { onLoad(); }
    });
  }

  /**
   * 导出 PDF：html2canvas 截图 → jspdf 生成 → 下载
   */
  async function exportToPdf() {
    // 隐藏 UI 元素
    const toolbar = document.getElementById(TOOLBAR_ID);
    const noteBubble = document.getElementById(NOTE_ID);
    const origToolbarDisplay = toolbar ? toolbar.style.display : '';
    const origNoteDisplay = noteBubble ? noteBubble.style.display : '';
    if (toolbar) toolbar.style.display = 'none';
    if (noteBubble) noteBubble.style.display = 'none';

    // 给有批注的 span 添加脚注提示
    const noteSpans = document.querySelectorAll('.' + MARKER_CLASS + '[data-has-note="true"]');
    const tempNotes = [];
    noteSpans.forEach((span) => {
      const markerId = span.dataset.markerId;
      const marker = state.markers.find((m) => m.id === markerId);
      if (marker && marker.note) {
        const sup = document.createElement('sup');
        sup.className = 'wm-pdf-note-ref';
        sup.textContent = '📝';
        sup.style.cssText = 'font-size:10px;margin-left:2px;';
        span.appendChild(sup);
        tempNotes.push({ sup, span, note: marker.note, color: marker.color, type: marker.type, text: marker.text });
      }
    });

    try {
      await ensureLibs();

      const { jsPDF } = window.jspdf;
      const body = document.body;
      const totalH = Math.max(
        body.scrollHeight, body.offsetHeight,
        document.documentElement.scrollHeight, document.documentElement.offsetHeight
      );
      const vpW = window.innerWidth;
      const vpH = window.innerHeight;

      // A4 比例：210×297 mm
      const pdf = new jsPDF({ orientation: vpW > vpH ? 'landscape' : 'portrait', unit: 'px', format: [vpW, vpH] });
      const pdfW = pdf.internal.pageSize.getWidth();
      const pdfH = pdf.internal.pageSize.getHeight();
      const pages = Math.ceil(totalH / vpH);

      for (let page = 0; page < pages; page++) {
        if (page > 0) pdf.addPage();

        const scrollY = page * vpH;
        const canvas = await window.html2canvas(body, {
          x: 0,
          y: scrollY,
          width: vpW,
          height: Math.min(vpH, totalH - scrollY),
          windowWidth: vpW,
          windowHeight: vpH,
          scrollX: 0,
          scrollY: -scrollY,
          scale: 2,
          useCORS: true,
          logging: false,
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.92);
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH, undefined, 'FAST');
      }

      // 追加批注汇总页
      if (tempNotes.length > 0) {
        pdf.addPage();
        pdf.setFontSize(14);
        pdf.setTextColor('#333');
        pdf.text('批注汇总', 20, 20);
        pdf.setFontSize(10);
        let y = 32;
        const maxW = pdfW - 40;
        tempNotes.forEach((item, i) => {
          const typeLabel = item.type === 'underline' ? '[划线]' : '[高亮]';
          const line = `${i + 1}. ${typeLabel} "${item.text.slice(0, 60)}"`;
          pdf.setTextColor(item.color);
          pdf.text(line, 20, y);
          if (item.note) {
            pdf.setTextColor('#555');
            const noteLines = pdf.splitTextToSize(`   批注: ${item.note}`, maxW);
            noteLines.forEach((nl) => { y += 5; pdf.text(nl, 24, y); });
          }
          y += 8;
          if (y > pdfH - 20) { pdf.addPage(); y = 20; }
        });
      }

      // 生成文件名
      const title = document.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 40) || '网页标记';
      const date = new Date().toISOString().slice(0, 10);
      pdf.save(`${title}_${date}.pdf`);

      console.log('[网页标记] PDF 导出完成,', pages, '页');
    } catch (err) {
      console.error('[网页标记] PDF 导出失败:', err);
      alert('导出失败: ' + err.message);
    } finally {
      // 恢复 UI
      if (toolbar) toolbar.style.display = origToolbarDisplay;
      if (noteBubble) noteBubble.style.display = origNoteDisplay;
      // 移除临时脚注
      tempNotes.forEach(({ sup }) => { if (sup.parentNode) sup.parentNode.removeChild(sup); });
    }
  }

  // ===================== 消息处理 =====================

  function handleMessage(message, sender, sendResponse) {
    switch (message.type) {
      case 'TOGGLE_MARKER_MODE':
        state.isActive = message.payload;
        if (!state.isActive) {
          hideToolbar();
          // 关闭标记模式时同时退出涂鸦模式
          if (state.drawMode) toggleDrawMode();
        }
        sendResponse({ success: true });
        break;

      case 'TOGGLE_DRAW_MODE':
        // 涂鸦模式切换（来自 popup）
        if (message.payload && !state.drawMode) {
          if (!state.isActive) state.isActive = true;
          toggleDrawMode();
        } else if (!message.payload && state.drawMode) {
          toggleDrawMode();
        }
        sendResponse({ success: true });
        break;

      case 'LOAD_MARKERS':
        sendResponse({ markers: state.markers });
        break;

      case 'SAVE_MARKERS':
        saveMarkersToStorage();
        sendResponse({ success: true, count: state.markers.length });
        break;

      case 'CLEAR_MARKERS':
        clearAllHighlights();
        removeNoteBubble();
        state.markers = [];
        chrome.storage.local.remove(getStorageKey());
        sendResponse({ success: true });
        break;

      case 'DELETE_MARKER': {
        const id = message.payload;
        const el = document.querySelector('.' + MARKER_CLASS + '[data-marker-id="' + id + '"]');
        if (el) {
          const parent = el.parentNode;
          while (el.firstChild) parent.insertBefore(el.firstChild, el);
          parent.removeChild(el);
          parent.normalize();
        }
        state.markers = state.markers.filter((m) => m.id !== id);
        sendResponse({ success: true });
        break;
      }

      case 'SCROLL_TO_MARKER': {
        const target = document.querySelector('.' + MARKER_CLASS + '[data-marker-id="' + message.payload + '"]');
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          target.style.transition = 'filter .15s';
          target.style.filter = 'brightness(.5)';
          setTimeout(() => { target.style.filter = ''; }, 600);
          sendResponse({ success: true });
        } else {
          sendResponse({ success: false, error: '标记未找到' });
        }
        break;
      }

      case 'SET_COLOR':
        state.currentColor = message.payload;
        // 涂鸦模式下同步更新画笔颜色
        if (state.drawMode && state.drawCtx) {
          state.drawCtx.strokeStyle = state.currentColor;
        }
        sendResponse({ success: true });
        break;

      case 'SET_TYPE':
        state.markType = message.payload;
        sendResponse({ success: true });
        break;

      case 'GET_STATE':
        sendResponse({
          isActive: state.isActive,
          currentColor: state.currentColor,
          markType: state.markType,
          markerCount: state.markers.length,
          drawMode: state.drawMode,
        });
        break;

      case 'EXPORT_PDF':
        exportToPdf().then(() => sendResponse({ success: true }));
        return true;  // 异步响应

      default:
        sendResponse(null);
        break;
    }
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ===================== 启动 =====================

  init();
})();
