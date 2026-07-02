# 网页标记 (Web Marker)

一个功能丰富的 Chrome 浏览器扩展，支持在任意网页上自由高亮标记、批注和涂鸦。

## ✨ 功能

### 🎯 两种标记方式

| 类型 | 操作 | 样式 |
|------|------|------|
| **高亮** | 选中文字 → 点击颜色 | 半透明彩色底色 |
| **批注** | 点击已有标记弹出气泡 | 可编辑文字备注 |

### ✏️ 涂鸦

- 全视口 Canvas 覆盖层，鼠标自由绘制
- 画笔颜色与标记颜色联动，五色可选
- 涂鸦时页面仍可正常滚动
- 一键清除涂鸦内容

### 🛠️ 智能工具栏

- 选区上方 / 下方智能定位，屏幕边界自动避让
- 五色按钮（黄 / 绿 / 蓝 / 橙 / 紫）快速切换颜色

### 💾 持久化与恢复

- 标记自动保存至 Chrome 本地存储（按 URL 索引）
- 页面刷新后自动恢复所有标记
- 支持按条删除、批量清除

### 🎛️ 弹出面板

- 标记模式总开关
- 标记列表管理（色块 + 文本 + 批注预览）
- 点击列表项页面自动滚动定位并闪烁
- 导出标记文本到剪贴板
- 单条删除 / 一键清空

### ⚙️ 快捷操作

- 键盘快捷键：`Alt+Shift+M` 切换模式、`Alt+Shift+C` 清除本页
- 右键菜单：快速开关标记模式、查看标记、清除本页

## 🚀 快速上手

1. 打开 Chrome，访问 `chrome://extensions`
2. 开启「开发者模式」→ 点击「加载已解压的扩展程序」
3. 选择本项目目录
4. 打开任意网页 → `Alt+Shift+M` 开启标记模式
5. 选中文字 → 浮动工具栏自动出现 → 点击颜色即完成标记
6. 点击已标记文字 → 弹出批注气泡 → 输入批注 → 保存

## 📁 项目结构

```
├── manifest.json          # 扩展声明 (Manifest V3)
├── background/
│   └── background.js      # Service Worker
├── content/
│   └── content.js         # Content Script 核心引擎
├── popup/
│   ├── popup.html         # 弹出面板
│   ├── popup.js           # 面板交互逻辑
│   └── popup.css          # 面板样式
├── utils/
│   └── storage.js         # Chrome Storage 封装
└── icons/                 # 扩展图标
```

## 🛠️ 技术栈

- Chrome Extension Manifest V3
- Vanilla JavaScript (ES6+)
- Chrome Storage API
- Canvas API（涂鸦功能）

## 📝 许可

MIT License
