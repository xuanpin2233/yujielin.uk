# yujielin.uk

白鱼的个人主页。静态 HTML 和原生 JavaScript，无需数据库。

## 构建和发布

- 使用 Node.js 24，运行 `pnpm build` 将网页、图片、脚本和 `_headers` 复制到 `dist/`。
- 本地预览可运行 `python3 -m http.server 8080 --bind 127.0.0.1 -d dist`。
- 推送到 `main` 后，Cloudflare Workers Builds 运行 `pnpm build` 和 `npx wrangler deploy`。生产 Worker 为 `yujielin-uk1`。
- 发布后在 Cloudflare 的构建记录中核对提交哈希，再打开根域和 www 检查页面。

## 维护

- `index.html` 包含五个栏目、导航和配色。浅色与深色主题跟随系统，点缀色为 `--accent`。
- `fx.js` 绘制水波和鼠标拖尾。系统开启减少动态效果时停用。
- 留言通过 `mailto:` 打开邮件草稿，由访客确认发送。更换邮箱时同步更新页面里的地址和域名转发规则。
- `robots.txt` 请求爬虫跳过全站，网站仍可公开访问。
- 旧版 BA 主页在 `archive/ba-homepage` 分支。保留 `sw.js` 供旧版离线缓存迁移，新主页无需注册它。
