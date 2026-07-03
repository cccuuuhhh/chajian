// ============================================================
//  background/background.js — Service Worker（完整实现）
//  职责：全局标记统计、右键菜单、快捷键、消息路由
// ============================================================

// ---------- 安装 / 更新 ----------

chrome.runtime.onInstalled.addListener((details) => {
  console.log('[Scrawl] 扩展已安装/更新:', details.reason);

  // 初始化默认配置
  chrome.storage.sync.get('markerConfig', (data) => {
    if (!data.markerConfig) {
      chrome.storage.sync.set({
        markerConfig: {
          defaultColor: '#FFEB3B',
          defaultOpacity: 0.6,
          enableShortcut: true,
        },
      });
      console.log('[Scrawl] 默认配置已写入');
    }
  });

  // 创建右键菜单
  createContextMenu();
});

// 扩展启动 / Service Worker 唤醒时也尝试创建菜单
chrome.runtime.onStartup.addListener(() => {
  createContextMenu();
});

// ---------- 右键菜单 ----------

function createContextMenu() {
  // 先清除旧菜单，避免重复
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'toggleMarkerMode',
      title: '开启 Scrawl 标记模式',
      contexts: ['page'],
    });

    chrome.contextMenus.create({
      id: 'viewAllMarkers',
      title: '查看本页所有标记',
      contexts: ['page'],
    });

    chrome.contextMenus.create({
      id: 'separator',
      type: 'separator',
      contexts: ['page'],
    });

    chrome.contextMenus.create({
      id: 'clearPageMarkers',
      title: '清除本页标记',
      contexts: ['page'],
    });
  });
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || !tab.id) return;

  switch (info.menuItemId) {
    case 'toggleMarkerMode':
      chrome.tabs.sendMessage(tab.id, { type: 'GET_STATE' }, (resp) => {
        const current = resp ? resp.isActive : false;
        chrome.tabs.sendMessage(tab.id, {
          type: 'TOGGLE_MARKER_MODE',
          payload: !current,
        });
        // 更新菜单标题
        const title = !current ? '关闭 Scrawl 标记模式' : '开启 Scrawl 标记模式';
        chrome.contextMenus.update('toggleMarkerMode', { title });
      });
      break;

    case 'viewAllMarkers':
      // 通知打开 popup（popup 会自动加载当前页标记）
      chrome.action.openPopup();
      break;

    case 'clearPageMarkers':
      chrome.tabs.sendMessage(tab.id, { type: 'CLEAR_MARKERS' }, (resp) => {
        if (resp?.success) {
          console.log('[Scrawl] 右键清除完成:', tab.url);
        }
      });
      break;
  }
});

// ---------- 快捷键 ----------

chrome.commands?.onCommand?.addListener((command, tab) => {
  if (!tab || !tab.id) return;

  switch (command) {
    case 'toggle_marker':
      chrome.tabs.sendMessage(tab.id, { type: 'GET_STATE' }, (resp) => {
        const current = resp ? resp.isActive : false;
        chrome.tabs.sendMessage(tab.id, {
          type: 'TOGGLE_MARKER_MODE',
          payload: !current,
        });
      });
      break;

    case 'clear_all':
      chrome.tabs.sendMessage(tab.id, { type: 'CLEAR_MARKERS' });
      break;

    default:
      break;
  }
});

// ---------- 消息路由 ----------

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('[Scrawl] 收到:', message.type);

  switch (message.type) {
    // --- 心跳 ---
    case 'PING':
      sendResponse({ type: 'PONG', timestamp: Date.now() });
      return true;

    // --- 获取所有标签页的标记统计 ---
    case 'GET_ALL_MARKERS_STATS':
      getAllMarkersStats().then(sendResponse);
      return true;

    // --- 清除所有标签页的标记 ---
    case 'CLEAR_ALL_MARKERS':
      clearAllTabsMarkers().then(sendResponse);
      return true;

    // --- 更新右键菜单状态 ---
    case 'UPDATE_CONTEXT_MENU':
      if (message.isActive !== undefined) {
        const title = message.isActive
          ? '关闭 Scrawl 标记模式'
          : '开启 Scrawl 标记模式';
        chrome.contextMenus.update('toggleMarkerMode', { title });
      }
      sendResponse({ success: true });
      return true;

    default:
      sendResponse({ type: 'UNKNOWN', error: '未知消息类型: ' + message.type });
      return true;
  }
});

// ---------- 全局统计 ----------

/**
 * 遍历所有 storage key，汇总所有页面的标记数量
 */
async function getAllMarkersStats() {
  return new Promise((resolve) => {
    chrome.storage.local.get(null, (data) => {
      const pages = [];
      let total = 0;

      for (const [key, value] of Object.entries(data)) {
        if (key.startsWith('markers_') && Array.isArray(value)) {
          pages.push({ url: key.replace('markers_', ''), count: value.length });
          total += value.length;
        }
      }

      resolve({ pages, total });
    });
  });
}

/**
 * 清除所有存储的标记
 */
async function clearAllTabsMarkers() {
  return new Promise((resolve) => {
    chrome.storage.local.get(null, (data) => {
      const keysToRemove = Object.keys(data).filter((k) =>
        k.startsWith('markers_')
      );
      chrome.storage.local.remove(keysToRemove, () => {
        console.log('[Scrawl] 已清除所有标记，共', keysToRemove.length, '个页面');
        resolve({ success: true, clearedPages: keysToRemove.length });
      });
    });
  });
}

// ---------- 启动日志 ----------

console.log('[Scrawl] Service Worker 已就绪');
