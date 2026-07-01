// ============================================================
//  utils/storage.js — Chrome Storage API Promise 封装
//  提供对 chrome.storage.sync / local 的统一异步访问
// ============================================================

/**
 * 存储工具 —— 默认使用 sync（跨设备同步），大数据用 local
 *
 * 使用示例：
 *   const storage = StorageUtils.sync;
 *   await storage.set({ markerConfig: { ... } });
 *   const data = await storage.get('markerConfig');
 *   await storage.remove('markerConfig');
 */

const StorageUtils = (function () {
  'use strict';

  /**
   * 基于指定存储区域的 Promise 化封装
   * @param {'sync'|'local'} area - chrome.storage 区域
   */
  function createStorage(area) {
    const store = chrome.storage[area];

    return {
      /**
       * 读取一个或多个 key
       * @param {string|string[]|object} keys - key 名 / key 数组 / 默认值对象
       * @returns {Promise<object>} { key: value, ... }
       */
      get(keys) {
        return new Promise((resolve, reject) => {
          try {
            store.get(keys, (result) => {
              if (chrome.runtime.lastError) {
                reject(chrome.runtime.lastError);
              } else {
                resolve(result);
              }
            });
          } catch (err) {
            reject(err);
          }
        });
      },

      /**
       * 写入键值对
       * @param {object} items - 要写入的 { key: value, ... }
       * @returns {Promise<void>}
       */
      set(items) {
        return new Promise((resolve, reject) => {
          try {
            store.set(items, () => {
              if (chrome.runtime.lastError) {
                reject(chrome.runtime.lastError);
              } else {
                resolve();
              }
            });
          } catch (err) {
            reject(err);
          }
        });
      },

      /**
       * 删除一个或多个 key
       * @param {string|string[]} keys
       * @returns {Promise<void>}
       */
      remove(keys) {
        return new Promise((resolve, reject) => {
          try {
            store.remove(keys, () => {
              if (chrome.runtime.lastError) {
                reject(chrome.runtime.lastError);
              } else {
                resolve();
              }
            });
          } catch (err) {
            reject(err);
          }
        });
      },

      /**
       * 清空整个存储区域
       * @returns {Promise<void>}
       */
      clear() {
        return new Promise((resolve, reject) => {
          try {
            store.clear(() => {
              if (chrome.runtime.lastError) {
                reject(chrome.runtime.lastError);
              } else {
                resolve();
              }
            });
          } catch (err) {
            reject(err);
          }
        });
      },

      /**
       * 获取当前存储的总字节数（仅 sync 有效，local 返回 -1）
       * @returns {Promise<number>}
       */
      getBytesInUse() {
        return new Promise((resolve, reject) => {
          try {
            if (store.getBytesInUse) {
              store.getBytesInUse((bytes) => resolve(bytes));
            } else {
              resolve(-1);
            }
          } catch (err) {
            reject(err);
          }
        });
      },

      /**
       * 监听存储变化（同区域）
       * @param {(changes: object, areaName: string) => void} callback
       */
      onChange(callback) {
        const listener = (changes, areaName) => {
          if (areaName === area) {
            callback(changes, areaName);
          }
        };
        chrome.storage.onChanged.addListener(listener);
        // 返回取消监听的函数
        return () => chrome.storage.onChanged.removeListener(listener);
      },
    };
  }

  // ---------- 导出 ----------

  return {
    sync: createStorage('sync'),
    local: createStorage('local'),
  };
})();
