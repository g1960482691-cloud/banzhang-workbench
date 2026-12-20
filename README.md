# 班长工作台 · Class Monitor Workbench

一个在本地运行的班级荣誉与活动记录中心。把照片拖进网页，自动识别内容并归档，按成员汇总照片，一键导出 Word 档案。

## 功能亮点

- **拖拽即归档**：网页拖拽、按钮选择文件/文件夹、或放入本地「待处理」文件夹三种方式；压缩包自动解压，逐个识别。
- **AI 识别分类**：调用 DeepSeek 多模态模型识图，判断属于「荣誉证书 / 团日活动 / 活动照片-全班 / 活动照片-个人 / 待确认」，并提取一句话描述、人物、日期与置信度。
- **统计看板**：首页展示记录总数、各分类数量、分类统计图、按月新增图。
- **成员档案**：从 Excel 名单导入成员，按人物聚合照片，点击成员只看 TA 的记录；班级简介可从名单自动统计人数、团员数、入党人数。
- **记录库**：按分类、关键词、人物筛选，按日期分组，网格/表格两种视图，支持大图预览、深色模式、自定义背景。
- **Word 导出**：记录库与单个成员档案均可导出为 `.docx`（表格内嵌缩略图），可直接用 WPS/Word 打开。

## 技术栈

- 后端：Node.js（`http` 原生模块），SQLite 数据存储（`data.db`）
- 前端：原生 HTML / CSS / JavaScript，无框架、无构建步骤
- 依赖：`docx`（Word 导出）、`xlsx`（名单导入）、`adm-zip`（压缩包解压）、`image-size`
- AI：DeepSeek `deepseek-flash` 多模态识图（OpenAI 兼容接口）

## 运行方式

1. 安装 [Node.js](https://nodejs.org/)（>= 18）。
2. 双击 `启动.bat`（首次运行会自动 `npm install`），或命令行执行：

   ```bash
   npm install
   npm start
   ```

3. 浏览器打开 `http://localhost:8756`。关闭命令行窗口即停止服务。

「AI 自动识别分类」需要在 `config.json` 的 `api_key` 中填入 DeepSeek API Key；不填也可使用手动上传、成员导入、Word 导出等全部功能。

## 目录结构

```
index.js            入口：初始化记录库、启动文件监听与 HTTP 服务
server.js           HTTP 服务与全部 API
lib/classifier.js   DeepSeek 识图分类
lib/watcher.js      待处理文件夹轮询与自动归档
lib/store.js        SQLite 存储（照片、成员、班级信息）
lib/exporter.js     Word 导出
public/             前端页面与静态资源
data.db             演示数据库（30 位虚构成员）
```

## 说明

本仓库为**对外演示版**：成员姓名、学号、成绩均为虚构数据，不含任何真实个人信息；已去除真实照片；API Key 已替换为占位符。
