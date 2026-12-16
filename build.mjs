// 静态页面没有构建步骤：把静态文件原样复制到 dist，供 wrangler 部署
import { cpSync, mkdirSync, rmSync } from 'node:fs'

rmSync('dist', { recursive: true, force: true })
mkdirSync('dist')
for (const file of ['index.html', 'favicon.png', 'apple-touch-icon.png', 'fx.js', 'sw.js', 'robots.txt', '_headers']) cpSync(file, `dist/${file}`)
cpSync('img', 'dist/img', { recursive: true })
console.log('dist ready')
