# 随机几何图实验室

在单位圆盘或单位球内采样，观察恰好含有 k 个顶点的连通分量。可以选择泊松点数或固定点数，查看单次随机实现、重复实验的统计分布，以及在不同样本规模下边界与内部的贡献。重复实验和尺度对比支持导出 CSV。

## 在 Windows 上打开

1. 解压 ZIP。在 VS Code 中点击 **文件 → 打开文件夹**，选中直接包含 `index.html` 的文件夹。
2. 在 VS Code 的「扩展」中安装 Microsoft 发布的 **Live Preview**（扩展 ID 为 `ms-vscode.live-server`）。
3. 打开 `index.html`，点击编辑器右上角的预览按钮。页面加载后，默认会生成一张三维随机图。

[Microsoft Live Preview 使用说明](https://marketplace.visualstudio.com/items?itemName=ms-vscode.live-server)

装有 Python 3 时，也可以在 VS Code 点 **终端 → 新建终端** 并运行下面的命令。保持终端开启，在 Edge 或 Chrome 打开 [本地预览](http://127.0.0.1:8000/)。

```powershell
py -3 -m http.server --bind 127.0.0.1 8000
```

直接双击 `index.html` 会显示启动说明。完整页面通过本地 HTTP 地址加载 JavaScript 模块和 Worker。[MDN 本地测试服务器说明](https://developer.mozilla.org/en-US/docs/Learn_web_development/Howto/Tools_and_setup/set_up_a_local_testing_server)

## 从单文件扩展时怎样拆

| 文件 | 负责的工作 |
| --- | --- |
| `index.html` | 页面结构、参数输入框、实验标签页和画布 |
| `styles.css` | 排版、颜色、移动端样式 |
| `simulation.js` | 采样、半径邻居搜索、并查集、簇计数与孤立点期望 |
| `charts.js` | 点云、分布图和尺度曲线 |
| `app.js` | 读取参数、绑定界面事件、启动 Worker、更新结果和导出 CSV |
| `worker.js` | 在浏览器后台执行模拟，并把进度和结果发回页面 |

先把原文件中 `<style>` 里的内容移到 `styles.css`。把 JavaScript 入口移到 `app.js`。在 `index.html` 的 `<head>` 中加载这两个文件。

```html
<link rel="stylesheet" href="./styles.css">
<script type="module" src="./app.js"></script>
```

再把采样与簇计数提取成 `simulation.js` 的函数，用 `export` 导出。绘图函数移到 `charts.js`。入口脚本通过 `import` 加载所需功能。当前源码里，`app.js` 把实验参数发给 `worker.js`，Worker 调用 `simulation.js`，回传结果后由 `app.js` 调用相应的绘图函数。

从孤立点扩展到任意 k 时，检查距离不超过 r 的边，把两个端点所在的集合合并。所有边处理完以后，大小恰等于 k 的集合就是目标连通分量。只要该分量有一个点距边界不超过 r，就计入边界层。

[MDN JavaScript 模块](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules) · [MDN Web Workers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API)

## 发布到 GitHub Pages

1. 在 GitHub 创建仓库。如使用 GitHub Free，可创建一个公开仓库，例如 `rgg-cluster-lab`。
2. 在仓库页面点 **Add file → Upload files**，上传解压出来的文件并提交到 `main`。让 `index.html`、CSS 和四个 JS 文件直接出现在仓库首页的文件列表里。
3. 进入 **Settings → Pages**，在 **Source** 选择 **Deploy from a branch**，再选 **main** 和 **/(root)**，点击 **Save**。
4. 部署完成后，在同一页面点击 **Visit site**。以后提交源文件的更新，GitHub Pages 会重新发布。

网页使用相对路径加载样式、脚本和 Worker，可以运行在 GitHub Pages 的仓库子路径下。

[GitHub 上传文件](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository) · [GitHub Pages 发布设置](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
