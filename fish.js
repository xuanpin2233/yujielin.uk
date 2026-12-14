// 水墨鱼：一条酒红色的锦鲤，从上往下看，在页面底下慢慢游
// 身体是一串"脊椎点"：头往前游，后面的点依次跟着，摆尾就自然出来了。
// 墨的晕染用 canvas 的阴影模糊叠出来，所有浏览器都支持。
;(function () {
  var canvas = document.getElementById('pond')
  if (!canvas || !canvas.getContext) return
  var ctx = canvas.getContext('2d')
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  var darkQ = window.matchMedia('(prefers-color-scheme: dark)')

  var W = 0, H = 0, dpr = 1, left = 0
  var ink = [122, 31, 46]
  var N = 24 // 脊椎点数
  var L = 200 // 鱼身长度（像素）
  var MAXBEND = 0.2 // 相邻两节最多弯多少
  var pts = []
  var head = { x: 0, y: 0 }
  var ang = Math.PI
  var speed = 0.75
  var boost = 0
  var phase = 0
  var seed = Math.random() * 1000
  var pointer = { x: -9999, y: -9999, last: -1e9 }
  var blooms = []
  var ripples = []
  var running = false
  var lastT = 0

  function readInk() {
    var v = getComputedStyle(document.documentElement).getPropertyValue('--fish').trim()
    var m = v.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)
    if (m) ink = [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
  }
  function rgba(a, k) {
    k = k || 1
    return 'rgba(' + Math.round(ink[0] * k) + ',' + Math.round(ink[1] * k) + ',' + Math.round(ink[2] * k) + ',' + a + ')'
  }
  function angDiff(a, b) {
    var d = a - b
    while (d > Math.PI) d -= Math.PI * 2
    while (d < -Math.PI) d += Math.PI * 2
    return d
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    W = window.innerWidth
    H = window.innerHeight
    left = W > 860 ? 264 : 0
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    L = Math.max(150, Math.min(260, Math.min(W - left, H) * 0.42))
  }

  function place() {
    head.x = left + (W - left) * 0.7
    head.y = H * 0.2
    ang = Math.PI * 0.92
    var seg = L / N
    pts = []
    for (var i = 0; i <= N; i++) pts.push({ x: head.x - Math.cos(ang) * seg * i, y: head.y - Math.sin(ang) * seg * i })
  }

  // 平滑的随机转向：几条慢正弦叠起来，不会抖
  function wander(time) {
    return Math.sin(time * 0.0006 + seed) * 0.8 + Math.sin(time * 0.0011 + seed * 2) * 0.5 + Math.sin(time * 0.0027 + seed * 3) * 0.2
  }

  function step(dt, now) {
    var k = dt / 16.7
    var turn = wander(now) * 0.009

    // 离边太近就慢慢拐回中间
    var margin = L * 0.7
    if (head.x < left + margin || head.x > W - margin || head.y < margin * 0.8 || head.y > H - margin * 0.8) {
      var toC = Math.atan2(H / 2 - head.y, left + (W - left) / 2 - head.x)
      turn += angDiff(toC, ang) * 0.022
    }

    // 手指/鼠标：远处好奇地靠过去，太近就躲开
    if (now - pointer.last < 5000) {
      var dx = pointer.x - head.x, dy = pointer.y - head.y
      var d = Math.sqrt(dx * dx + dy * dy)
      var toP = Math.atan2(dy, dx)
      if (d < L * 0.6) turn += angDiff(toP + Math.PI, ang) * 0.05
      else if (d < L * 2.4) turn += angDiff(toP, ang) * 0.012
    }

    turn = Math.max(-0.035, Math.min(0.035, turn))
    ang += turn * k
    boost *= Math.pow(0.975, k)
    var v = (speed + boost) * k
    phase += (0.06 + (speed + boost) * 0.045) * k
    var wob = Math.sin(phase) * 0.09
    head.x += Math.cos(ang + wob) * v
    head.y += Math.sin(ang + wob) * v

    // 身体跟着头走，每节弯曲有上限，就不会折成钩子
    pts[0].x = head.x
    pts[0].y = head.y
    var seg = L / N
    var prev = ang + Math.PI
    for (var i = 1; i <= N; i++) {
      var p = pts[i], q = pts[i - 1]
      var c = Math.atan2(p.y - q.y, p.x - q.x)
      var lim = MAXBEND * (i < 4 ? 0.5 : 1)
      var dd = Math.max(-lim, Math.min(lim, angDiff(c, prev)))
      c = prev + dd
      p.x = q.x + Math.cos(c) * seg
      p.y = q.y + Math.sin(c) * seg
      prev = c
    }

    // 尾巴后面偶尔晕开一点淡墨
    if (Math.random() < 0.012 * k * (1 + boost)) {
      var tp = pts[N]
      blooms.push({ x: tp.x, y: tp.y, life: 0 })
    }
    for (var b = blooms.length - 1; b >= 0; b--) if ((blooms[b].life += dt) > 4000) blooms.splice(b, 1)
    for (var r = ripples.length - 1; r >= 0; r--) if ((ripples[r].life += dt) > 1800) ripples.splice(r, 1)
  }

  // 身体宽度：头圆钝、前四分之一最宽、往尾柄慢慢收细
  function width(u) {
    var s = u < 0.25 ? 0.62 + 0.38 * Math.sin((u / 0.25) * Math.PI / 2) : 0.13 + 0.87 * Math.pow(0.5 + 0.5 * Math.cos(Math.PI * (u - 0.25) / 0.75), 0.75)
    return L * 0.15 * s
  }

  function frame(i) {
    var a = pts[Math.max(0, i - 1)], b = pts[Math.min(N, i + 1)]
    var dx = a.x - b.x, dy = a.y - b.y
    var len = Math.sqrt(dx * dx + dy * dy) || 1
    return { tx: dx / len, ty: dy / len, nx: -dy / len, ny: dx / len }
  }

  // 身体轮廓；shift 让轮廓往一侧偏（画背上的深色）
  function bodyPath(scale, shift) {
    shift = shift || 0
    var Ls = [], Rs = []
    for (var i = 0; i <= N; i++) {
      var f = frame(i), w = width(i / N) * scale, o = width(i / N) * shift
      Ls.push([pts[i].x + f.nx * (w + o), pts[i].y + f.ny * (w + o)])
      Rs.push([pts[i].x - f.nx * (w - o), pts[i].y - f.ny * (w - o)])
    }
    var f0 = frame(0), hw = width(0) * scale * 1.25
    ctx.moveTo(Ls[0][0], Ls[0][1])
    for (var j = 1; j <= N; j++) ctx.lineTo(Ls[j][0], Ls[j][1])
    for (var k = N; k >= 0; k--) ctx.lineTo(Rs[k][0], Rs[k][1])
    // 圆圆的鱼头
    ctx.bezierCurveTo(Rs[0][0] + f0.tx * hw, Rs[0][1] + f0.ty * hw, Ls[0][0] + f0.tx * hw, Ls[0][1] + f0.ty * hw, Ls[0][0], Ls[0][1])
    ctx.closePath()
  }

  // 一片叶子形：鳍和尾都用它
  function leaf(x, y, a, len, wid, side) {
    var cx = Math.cos(a), cy = Math.sin(a), px = -cy * side, py = cx * side
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(x + cx * len * 0.45 + px * wid, y + cy * len * 0.45 + py * wid, x + cx * len, y + cy * len)
    ctx.quadraticCurveTo(x + cx * len * 0.55 - px * wid * 0.25, y + cy * len * 0.55 - py * wid * 0.25, x, y)
    ctx.closePath()
  }

  function fins() {
    var i = Math.round(N * 0.22), f = frame(i), w = width(i / N)
    var back = Math.atan2(-f.ty, -f.tx)
    for (var s = -1; s <= 1; s += 2) {
      var flap = Math.sin(phase * 0.8 + (s > 0 ? 0 : 1.3)) * 0.28
      leaf(pts[i].x + f.nx * w * 0.8 * s, pts[i].y + f.ny * w * 0.8 * s, back - s * (1.0 + flap), L * 0.24, L * 0.11, -s)
    }
    // 腹鳍，小一点
    var j = Math.round(N * 0.55), g = frame(j), w2 = width(j / N)
    var back2 = Math.atan2(-g.ty, -g.tx)
    for (var t = -1; t <= 1; t += 2) {
      var flap2 = Math.sin(phase * 0.8 + 2 + t) * 0.2
      leaf(pts[j].x + g.nx * w2 * 0.7 * t, pts[j].y + g.ny * w2 * 0.7 * t, back2 - t * (0.7 + flap2), L * 0.12, L * 0.05, -t)
    }
  }

  function tail() {
    var e = pts[N], f = frame(N)
    var back = Math.atan2(-f.ty, -f.tx)
    var wag = Math.sin(phase - 2.4) * 0.3
    var out = []
    for (var s = -1; s <= 1; s += 2) {
      out.push({ x: e.x, y: e.y, a: back + s * 0.42 + wag, len: L * (0.36 + 0.03 * Math.sin(phase * 0.6 + s)), s: s })
    }
    return out
  }

  // 用阴影做模糊：形状画在画布外，只让模糊的影子落进来
  function soft(build, alpha, blur, k) {
    var off = W + 600
    ctx.save()
    ctx.translate(-off, 0)
    ctx.beginPath()
    build()
    ctx.restore()
    ctx.save()
    ctx.shadowOffsetX = off * dpr
    ctx.shadowBlur = blur * dpr
    ctx.shadowColor = rgba(alpha, k)
    ctx.fillStyle = '#000'
    ctx.fill()
    ctx.restore()
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)

    // 墨在水里慢慢化开
    blooms.forEach(function (b) {
      var p = b.life / 4000
      soft(function () { ctx.arc(b.x, b.y, L * (0.03 + p * 0.16), 0, Math.PI * 2) }, 0.06 * (1 - p), 10 + p * 20)
    })
    // 点水的涟漪
    ripples.forEach(function (rp) {
      var q = rp.life / 1800
      for (var n = 0; n < 3; n++) {
        var qq = q - n * 0.14
        if (qq <= 0) continue
        ctx.beginPath()
        ctx.arc(rp.x, rp.y, 4 + qq * 90, 0, Math.PI * 2)
        ctx.strokeStyle = rgba(0.25 * (1 - qq) * (1 - qq))
        ctx.lineWidth = 1
        ctx.stroke()
      }
    })

    var lobes = tail()
    function tailShape() { lobes.forEach(function (l) { leaf(l.x, l.y, l.a, l.len, L * 0.22, -l.s) }) }

    // 1. 外圈淡淡的洇墨
    soft(function () { bodyPath(1.25); tailShape(); fins() }, 0.09, 16)
    // 2. 鳍和尾：半透明的淡墨
    soft(function () { fins() }, 0.34, 2.5)
    soft(function () { tailShape() }, 0.34, 3)
    // 3. 身体：先整体一层，再背上一层深的
    soft(function () { bodyPath(1) }, 0.5, 2.2)
    soft(function () { bodyPath(0.55, 0.1) }, 0.42, 5, 0.85)
    soft(function () { bodyPath(0.22) }, 0.45, 2.5, 0.6)
    // 4. 锦鲤身上的深色斑
    var spots = [[0.2, 0.3, 0.42], [0.48, -0.25, 0.32]]
    spots.forEach(function (sp) {
      var i = Math.round(sp[0] * N), f = frame(i), w = width(sp[0])
      soft(function () {
        ctx.ellipse(pts[i].x + f.nx * w * sp[1], pts[i].y + f.ny * w * sp[1], w * sp[2] * 1.6, w * sp[2], Math.atan2(f.ty, f.tx), 0, Math.PI * 2)
      }, 0.32, 6, 0.6)
    })
    // 5. 尾鳍上的干笔丝
    ctx.lineCap = 'round'
    lobes.forEach(function (l) {
      for (var s = 0; s < 6; s++) {
        var fa = l.a + l.s * (0.22 - s * 0.075)
        var ln = l.len * (0.62 + 0.3 * Math.abs(Math.sin(s * 1.9)))
        ctx.beginPath()
        ctx.moveTo(l.x, l.y)
        ctx.quadraticCurveTo(l.x + Math.cos(fa + l.s * 0.08) * ln * 0.5, l.y + Math.sin(fa + l.s * 0.08) * ln * 0.5, l.x + Math.cos(fa) * ln, l.y + Math.sin(fa) * ln)
        ctx.strokeStyle = rgba(0.2, 0.8)
        ctx.lineWidth = 0.8
        ctx.stroke()
      }
    })
    // 6. 眼睛
    var f2 = frame(1), ew = width(0.04) * 0.62
    for (var e = -1; e <= 1; e += 2) {
      ctx.beginPath()
      ctx.arc(pts[1].x + f2.nx * ew * e, pts[1].y + f2.ny * ew * e, Math.max(1.5, L * 0.012), 0, Math.PI * 2)
      ctx.fillStyle = rgba(0.9, 0.35)
      ctx.fill()
    }
  }

  function loop(now) {
    if (!running) return
    var dt = Math.min(48, now - (lastT || now))
    lastT = now
    step(dt, now)
    render()
    requestAnimationFrame(loop)
  }
  function start() {
    if (running || reduce.matches || document.hidden) return
    running = true
    lastT = 0
    requestAnimationFrame(loop)
  }
  function stop() { running = false }
  function still() { render() }

  readInk()
  resize()
  place()
  for (var warm = 0; warm < 90; warm++) step(16, warm * 16) // 先游几步，让身形自然
  blooms = []
  if (reduce.matches) still()
  else start()

  window.addEventListener('resize', function () {
    resize()
    if (head.x > W || head.y > H || head.x < left) place()
    if (!running) still()
  })
  document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start() })
  if (reduce.addEventListener) reduce.addEventListener('change', function () { if (reduce.matches) { stop(); still() } else start() })
  if (darkQ.addEventListener) darkQ.addEventListener('change', function () { readInk(); if (!running) still() })

  window.addEventListener('pointermove', function (e) {
    pointer.x = e.clientX
    pointer.y = e.clientY
    pointer.last = performance.now()
  }, { passive: true })

  // 点一下空白处：水面荡开，鱼受惊游走
  window.addEventListener('pointerdown', function (e) {
    if (e.target.closest && e.target.closest('a, button, textarea, input, form, .card, .tile, .rail, .topbar')) return
    ripples.push({ x: e.clientX, y: e.clientY, life: 0 })
    var dx = head.x - e.clientX, dy = head.y - e.clientY
    if (dx * dx + dy * dy < L * L * 6) {
      ang += angDiff(Math.atan2(dy, dx), ang) * 0.5
      boost = 3
    }
    pointer.last = -1e9
    if (!running) still()
  }, { passive: true })

  // 给测试和截图用：让鱼摆出固定姿势
  window.__fishPose = function (n) { for (var i = 0; i < n; i++) step(16, i * 16); render() }
})()
