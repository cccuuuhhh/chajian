# PROGRESS.md — 网页标记 Chrome 扩展开发进度

---

## 项目概览

| 项目   | 值                       |
| ---- | ----------------------- |
| 名称   | 网页标记插件 (Web Marker)     |
| 类型   | Chrome 扩展 (Manifest V3) |
| 版本   | v0.2.0                  |
| 创建时间 | 2025-07-17              |
| 当前状态 | ✅ 核心功能已完成（高亮 / 划线 / 批注 / 涂鸦） |

---

## 目录结构

```
chajian/
├── manifest.json              (1.3 KB)  扩展声明 (storage/activeTab/scripting/contextMenus + 快捷键)
├── background/
│   └── background.js          (5.6 KB)  Service Worker（右键菜单 + 全局统计 + 快捷键）
├── content/
│   └── content.js             (22 KB)   Content Script ★核心引擎
├── popup/
│   ├── popup.html             (2.3 KB)  弹出面板
│   ├── popup.js               (8.5 KB)  面板交互
│   └── popup.css              (4.3 KB)  面板样式
├── utils/
│   └── storage.js             (4.0 KB)  Chrome Storage Promise 封装
├── icons/
│   ├── icon16.png / icon48.png / icon128.png
└── PROGRESS.md                (本文件)
```

---

## 已实现功能

### 🎯 三种标记类型

| 类型     | 操作        | 样式                                       | 说明          |
| ------ | --------- | ---------------------------------------- | ----------- |
| **高亮** | 工具栏 ▣ 模式  | `background-color` 半透明底色                 | 五种颜色可选      |
| **划线** | 工具栏 U̲ 模式 | `text-decoration: underline` 彩色下划线 (2px) | 五种颜色可选      |
| **批注** | 点击标记弹出气泡  | 浮层 textarea                              | 每条标记可附加文字备注 |

### 💬 批注气泡

- 点击任意标记 span → 弹出批注气泡（标记下方，智能避让屏幕边缘）
- 显示标记类型标签、原文预览
- textarea 输入/编辑批注
- 三个按钮：**保存** / **取消** / **删除标记**
- 点击外部自动关闭
- 批注数据持久化到 storage

### ✏️ 涂鸦功能

- 工具栏点 **✏️** 进入涂鸦模式
- 全视口 Canvas 覆盖层，鼠标自由绘制
- 画笔颜色与标记颜色联动（五色可选）
- 点击 **🗑️** 清除所有涂鸦
- 点 **✏️✓** 或 **×** 退出涂鸦模式
- 窗口 resize 自动保留涂鸦内容
- 关闭标记模式时自动退出涂鸦

### 🛠️ 浮动工具栏

- 选区上方/下方智能定位（屏幕边界自动修正）
- 五色按钮（黄/绿/蓝/橙/紫）+ 高亮/划线模式切换
- **全页面注入样式**，不依赖外部 CSS

### 💾 持久化与恢复

- 自动保存到 `chrome.storage.local`（按 URL 索引）
- 页面刷新后自动恢复所有高亮/划线（文本搜索 + 去重）
- 恢复时保留 type / color / note / markerId

### 🎛️ 弹出面板 (Popup)

- 标记模式开关 + 状态同步
- 颜色选择联动 content script
- 标记列表：**类型图标** + 色块 + 文本 + 批注预览
  - 有批注的标记 → 色块外圈金色高亮
  - 点击列表项 → 页面滚动定位 + 闪烁
  - 单条删除 × 按钮
- 导出标记文本到剪贴板（含类型、批注）
- 清除全部（含确认对话框）

### ⚙️ 后台服务 (Background)

- 右键菜单：开启/关闭标记模式、查看标记、清除本页
- 快捷键：`Alt+Shift+M` 切换模式、`Alt+Shift+C` 清除本页
- 全局统计：`GET_ALL_MARKERS_STATS`

---

## 消息协议

| 消息类型                    | 方向                 | 说明                           |
| ----------------------- | ------------------ | ---------------------------- |
| `TOGGLE_MARKER_MODE`    | Popup→Content      | 开关标记模式                       |
| `SET_COLOR`             | Popup→Content      | 同步当前颜色                       |
| `SET_TYPE`              | Popup→Content      | 同步标记类型 (highlight/underline) |
| `LOAD_MARKERS`          | Popup→Content      | 获取标记列表                       |
| `SAVE_MARKERS`          | Popup→Content      | 触发保存                         |
| `CLEAR_MARKERS`         | Popup→Content      | 清除本页                         |
| `DELETE_MARKER`         | Popup→Content      | 删除单条                         |
| `SCROLL_TO_MARKER`      | Popup→Content      | 定位标记                         |
| `GET_STATE`             | Popup→Content      | 同步完整状态                       |
| `GET_ALL_MARKERS_STATS` | →Background        | 全局统计                         |
| `UPDATE_CONTEXT_MENU`   | Content→Background | 更新右键菜单                       |

---

## 进度日志

- [x] 项目脚手架搭建（manifest / background / content / popup / utils / icons）
- [x] 浮动工具栏 + 跨节点文本高亮
- [x] 标记持久化与恢复
- [x] 右键菜单 + 快捷键
- [x] Popup 实时联动
- [x] **划线模式**（彩色下划线）
- [x] **批注气泡**（点击编辑 + 保存/删除）
- [x] Popup 列表增强（类型图标 + 批注预览）
- [x] **点击颜色直接标记**（无需再按"标记"按钮）
- [x] **工具栏屏幕边缘自适应**（上下左右四边智能避让）
- [x] **涂鸦功能**（Canvas 自由绘制 + 颜色画笔 + 清除）

---

## 快速上手

1. Chrome → `chrome://extensions` → 开发者模式 → **加载已解压的扩展程序**
2. 选择 `chajian/` 目录
3. 打开任意网页 → `Alt+Shift+M` 开启标记模式
4. 选中文字 → 浮动工具栏自动出现
5. 点颜色按钮即完成标记（选色即标记，无需额外操作）
6. 点 **▣** 切高亮 / 点 **U̲** 切划线
7. **点击已标记文字** → 弹出批注气泡 → 输入批注 → 保存
8. 点 **✏️** 进入涂鸦模式 → 在页面上自由绘制 → 点 **🗑️** 清除涂鸦

## 下一步建议

- 替换 `icons/` 占位图标为正式设计
- 暗色模式适配（`prefers-color-scheme`）
- 云端同步（利用 `chrome.storage.sync` 的 102KB 限额）
- 单元测试覆盖（Jest + jsdom）
