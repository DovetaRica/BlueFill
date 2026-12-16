# BlueFill 蓝填

Fill flat PDF forms locally in Chinese or English. Click a printed cell, line or checkbox, adjust the text and export a printable PDF. The editor uses PDF.js for vector detection and pdf-lib for writing. There is no upload service.

在本机填写没有交互字段的 PDF。点击表格、横线或勾选框即可填写，支持中英混排、移动、缩放、撤销和导出工程。首页提供两份原创练习表格。

| Workshop registration | Event checklist |
| --- | --- |
| ![Registration form](public/previews/workshop.jpg) | ![Checklist](public/previews/checklist.jpg) |

## Run locally

Use Node.js 24 and npm. From this folder run

```sh
npm ci
npm run dev
```

Open the loopback address printed by Vite. Try a sample, add text and select **Save PDF**. To run a production build, use `npm run build` then `npm start`. On Windows use `npm run electron` after building, or `npm run dist:win` to make an unsigned portable x64 application.

## Practical limits

- Added text becomes vector outlines. It prints consistently but cannot be searched as text. Export a project to edit it later.
- Page detection needs vector geometry. Place text manually on scans. Saving edits to rotated pages is unsupported.
- The editor overlays the document and does not populate existing AcroForm fields. It is not a redaction tool.
- Drafts in browser storage and exported project files can contain the entire PDF. Use a private browser profile on shared machines and clear site data when finished.

代码采用 [MIT](LICENSE)。内置 Noto Sans SC 字体遵循 [SIL OFL 1.1](public/fonts/OFL.txt)。导出文字为矢量轮廓，不能直接搜索。草稿及工程文件可能包含原始 PDF，请妥善保管。
