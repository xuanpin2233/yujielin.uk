// 页面上的两个小动效，画在一张铺满屏幕的透明画布上：
// 1. 点一下空白处，水面荡开三圈圆形的涟漪
// 2. 用鼠标的时候，指针后面拖一道淡淡的酒红色尾巴，划得远了会冒个小泡泡
// 没有东西要画的时候就停下，不占电。
;(function () {
  var canvas = document.getElementById('pond')
  if (!canvas || !canvas.getContext) return
  var ctx = canvas.getContext('2d')
  if (!ctx) return
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  var darkQ = window.matchMedia('(prefers-color-scheme: dark)')

  var W = 0, H = 0, dpr = 1
  var red = [158, 42, 60] // 从 CSS 的 --fish 读
  var dark = false
  var ripples = []
  var trail = []
  var bubbles = []
  var trailDist = 0
  var running = false
  var lastT = 0

  var RIPPLE_MS = 850
  var TRAIL_MS = 520

  function readColors() {
    var v = getComputedStyle(document.documentElement).getPropertyValue('--fish').trim()
    var m = v.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)
    if (m) red = [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
    dark = darkQ.matches
  }
  function rc(a) { return 'rgba(' + red[0] + ',' + red[1] + ',' + red[2] + ',' + a + ')' }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v }
  function rand(a, b) { return a + Math.random() * (b - a) }

  function resize() {
    var ratio = Math.min(window.devicePixelRatio || 1, 2)
    if (W === window.innerWidth && H === window.innerHeight && dpr === ratio) return
    dpr = ratio
    W = window.innerWidth
    H = window.innerHeight
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
  }

  function step(dt, now) {
    var k = dt / 16.7
    for (var r = ripples.length - 1; r >= 0; r--) if ((ripples[r].life += dt) > RIPPLE_MS) ripples.splice(r, 1)
    for (var i = bubbles.length - 1; i >= 0; i--) {
      var b = bubbles[i]
      b.life += dt
      b.y -= 0.32 * k
      b.x += Math.sin(b.life * 0.003 + b.w) * 0.18 * k
      if (b.life > b.max) bubbles.splice(i, 1)
    }
    var cut = now - TRAIL_MS
    while (trail.length && trail[0].t < cut) trail.shift()
  }

  function render(now) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)

    // 涟漪：三圈细线，一圈接一圈往外荡，越远越淡
    for (var r = 0; r < ripples.length; r++) {
      var rp = ripples[r], q = rp.life / RIPPLE_MS
      for (var n = 0; n < 3; n++) {
        var qq = q - n * 0.12
        if (qq <= 0) continue
        ctx.beginPath()
        ctx.arc(rp.x, rp.y, 4 + qq * 72, 0, Math.PI * 2)
        ctx.strokeStyle = rc((dark ? 0.4 : 0.28) * (1 - qq) * (1 - qq))
        ctx.lineWidth = 1
        ctx.stroke()
      }
    }

    // 拖尾：越往后越细、越淡
    if (trail.length > 2) {
      ctx.lineCap = 'round'
      for (var j = 1; j < trail.length; j++) {
        var a = trail[j - 1], b = trail[j]
        var f = clamp(1 - (now - b.t) / TRAIL_MS, 0, 1)
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.strokeStyle = rc(0.35 * f)
        ctx.lineWidth = 0.5 + 3 * f * (j / trail.length)
        ctx.stroke()
      }
    }

    // 泡泡
    for (var i = 0; i < bubbles.length; i++) {
      var bb = bubbles[i], p = bb.life / bb.max
      var al = p < 0.1 ? p / 0.1 : 1 - p * p
      ctx.beginPath()
      ctx.arc(bb.x, bb.y, bb.r, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255,255,255,' + (dark ? 0.08 : 0.6) * al + ')'
      ctx.fill()
      ctx.strokeStyle = rc(0.5 * al)
      ctx.lineWidth = 0.9
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(bb.x - bb.r * 0.35, bb.y - bb.r * 0.35, bb.r * 0.22, 0, Math.PI * 2)
      ctx.fillStyle = rc(0.35 * al)
      ctx.fill()
    }
  }

  function busy() { return ripples.length || trail.length || bubbles.length }
  function loop(now) {
    var dt = Math.min(48, now - (lastT || now))
    lastT = now
    step(dt, now)
    render(now)
    if (busy() && !document.hidden) requestAnimationFrame(loop)
    else running = false
  }
  function kick() {
    if (running) return
    resize()
    running = true
    lastT = 0
    requestAnimationFrame(loop)
  }

  readColors()
  // 初次互动时才分配全屏画布，空闲时无需跟随地址栏或键盘更新尺寸。
  window.addEventListener('resize', function () { if (running) resize() })
  function reset() {
    if (!busy()) return
    ripples.length = trail.length = bubbles.length = trailDist = 0
    ctx.clearRect(0, 0, W, H)
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) reset() })
  if (reduce.addEventListener) reduce.addEventListener('change', function () { if (reduce.matches) reset() })
  if (darkQ.addEventListener) darkQ.addEventListener('change', readColors)

  // 鼠标拖尾（只对鼠标，手指和触控笔不画）
  window.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse' || reduce.matches) return
    var now = performance.now()
    var lp = trail[trail.length - 1]
    if (lp) {
      trailDist += Math.hypot(e.clientX - lp.x, e.clientY - lp.y)
      if (trailDist > 140) {
        trailDist = 0
        bubbles.push({ x: e.clientX, y: e.clientY, r: rand(1.6, 3.4), life: 0, max: rand(1800, 2800), w: rand(0, 6) })
      }
    }
    trail.push({ x: e.clientX, y: e.clientY, t: now })
    if (trail.length > 60) trail.shift()
    kick()
  }, { passive: true })

  // 点空白处荡开涟漪（点在按钮、链接、卡片上不算）
  window.addEventListener('pointerdown', function (e) {
    if (reduce.matches) return
    if (e.target.closest && e.target.closest('a, button, textarea, input, form, .card, .tile, .rail, .topbar, .tabbar')) return
    ripples.push({ x: e.clientX, y: e.clientY, life: 0 })
    kick()
  }, { passive: true })
})()
