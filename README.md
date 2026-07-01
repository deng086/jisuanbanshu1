# 托盘装载计算器

粘贴货物信息或拖入图片，自动计算托盘板数量，并匹配小车/大车限界。

## 在线使用（GitHub Pages）

部署完成后访问：

```
https://你的用户名.github.io/jisuanbanshu/
```

## 部署到 GitHub Pages

1. 在 GitHub 新建仓库，名称例如 `jisuanbanshu`
2. 在本文件夹执行：

```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/你的用户名/jisuanbanshu.git
git push -u origin main
```

3. 打开仓库 **Settings → Pages**
4. **Source** 选 `Deploy from a branch`
5. **Branch** 选 `main`，文件夹选 `/ (root)`，保存
6. 等 1～2 分钟，用 Pages 给出的网址访问

## 本地运行

双击 `start-server.bat`，或：

```bash
python -m http.server 8765 --bind 0.0.0.0
```

## 说明

- 纯静态页面，无需服务器后端
- 图片 OCR 首次使用需联网加载模型（jsDelivr CDN）
- 标准托盘板：1.2m × 1.0m × 2.0m
