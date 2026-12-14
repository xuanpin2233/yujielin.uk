// 白鱼：一条侧身的白色小鱼，酒红色的鳍和尾巴像水彩飘带一样拖在后面。
// 全部用 canvas 现画：身体跟着一条会摆动的"脊线"走，每条飘带沿长度有相位延迟，
// 所以会像在水里一样波动。最后盖一层细颗粒，让红色看起来像纸上的水彩。
;(function () {
  var canvas = document.getElementById('pond')
  if (!canvas || !canvas.getContext) return
  var ctx = canvas.getContext('2d')
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  var darkQ = window.matchMedia('(prefers-color-scheme: dark)')

  var W = 0, H = 0, dpr = 1, left = 0
  var red = [140, 47, 60] // 酒红，会从 CSS 的 --fish 读
  var dark = false
  var L = 240 // 整条鱼（含尾巴）的长度
  var fish = { x: 0, y: 0, vx: -0.6, vy: 0, face: -1, tx: 0, ty: 0, boost: 0, phase: 0 }
  var pointer = { x: -9999, y: -9999, last: -1e9 }
  var trail = []
  var bubbles = []
  var ripples = []
  var grain = null
  var running = false
  var lastT = 0
  var nextBubble = 2000
  var trailDist = 0

  // ---------- 小工具 ----------
  function readColors() {
    var v = getComputedStyle(document.documentElement).getPropertyValue('--fish').trim()
    var m = v.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)
    if (m) red = [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
    dark = darkQ.matches
  }
  function rc(a, k) {
    k = k || 1
    return 'rgba(' + Math.round(red[0] * k) + ',' + Math.round(red[1] * k) + ',' + Math.round(red[2] * k) + ',' + a + ')'
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v }
  function rand(a, b) { return a + Math.random() * (b - a) }

  // 纸纹颗粒：一小块随机斑点，铺在鱼身上
  function makeGrain() {
    var g = document.createElement('canvas')
    g.width = g.height = 96
    var gc = g.getContext('2d')
    var img = gc.createImageData(96, 96)
    for (var i = 0; i < img.data.length; i += 4) {
      var light = Math.random() > 0.3
      img.data[i] = img.data[i + 1] = img.data[i + 2] = light ? 255 : 70
      img.data[i + 3] = Math.random() < 0.4 ? Math.round(light ? rand(20, 70) : rand(6, 22)) : 0
    }
    gc.putImageData(img, 0, 0)
    grain = ctx.createPattern(g, 'repeat')
  }

  // ---------- 画一条鱼（在鱼自己的坐标里：头朝 +x，背朝上） ----------
  // B 是身体长度，头尖在 x = 0.42B，尾柄在 x = -0.58B
  function spine(s, B, ph) {
    // s: 0 头尖 → 1 尾柄
    var x = 0.42 * B - s * B
    var y = B * 0.045 * s * s * Math.sin(ph - s * 2.4)
    return [x, y]
  }
  function halfH(s, B) {
    var Hm = B * 0.16
    if (s < 0.32) return Hm * Math.pow(Math.sin((s / 0.32) * Math.PI / 2), 0.75)
    var t = (s - 0.32) / 0.68
    return Hm * (1 - 0.7 * Math.pow(t, 1.1))
  }
  function bodyPoints(B, ph, n) {
    var top = [], bot = []
    for (var i = 0; i <= n; i++) {
      var s = i / n, p = spine(s, B, ph), h = halfH(s, B)
      top.push([p[0], p[1] - h])
      bot.push([p[0], p[1] + h])
    }
    return { top: top, bot: bot }
  }
  function smooth(c, pts, start) {
    if (start) c.moveTo(pts[0][0], pts[0][1])
    for (var i = 1; i < pts.length - 1; i++) {
      var mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2
      c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my)
    }
    var last = pts[pts.length - 1]
    c.lineTo(last[0], last[1])
  }

  // 一条会摆的曲线：从 p 出发朝 ang，越往后摆得越厉害，末端可以卷起来
  function curve(p, ang, len, ph, lag, sway, curl) {
    var n = 18, out = [], x = p[0], y = p[1], seg = len / n
    for (var j = 0; j <= n; j++) {
      var t = j / n
      out.push([x, y])
      var a = ang + sway * t * Math.sin(ph - t * lag) + curl * Math.pow(t, 2.2)
      x += Math.cos(a) * seg
      y += Math.sin(a) * seg
    }
    return out
  }

  // 一片鳍：前缘和后缘两条曲线，中间填水彩渐变，前缘描一道深色收笔，末端勾一个小卷
  function fin(c, p0, p1, lead, trail, ph, o) {
    var A = curve(p0, lead[0], lead[1], ph, o.lag, o.sway, lead[2])
    var Bc = curve(p1, trail[0], trail[1], ph - 0.35, o.lag, o.sway, trail[2])
    var ta = A[A.length - 1], tb = Bc[Bc.length - 1]
    var mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]
    var tip = [(ta[0] + tb[0]) / 2, (ta[1] + tb[1]) / 2]
    var g = c.createLinearGradient(mid[0], mid[1], tip[0], tip[1])
    g.addColorStop(0, rc(o.a0))
    g.addColorStop(0.45, rc(o.a1))
    g.addColorStop(1, rc(o.a2))
    c.beginPath()
    smooth(c, A, true)
    c.quadraticCurveTo(tip[0] - (tip[0] - mid[0]) * 0.22, tip[1] - (tip[1] - mid[1]) * 0.22, tb[0], tb[1])
    smooth(c, Bc.slice().reverse(), false)
    c.closePath()
    c.fillStyle = g
    c.fill()
    if (o.edge) {
      var ge = c.createLinearGradient(p0[0], p0[1], ta[0], ta[1])
      ge.addColorStop(0, rc(o.edge, 0.8))
      ge.addColorStop(0.75, rc(o.edge * 0.8, 0.8))
      ge.addColorStop(1, rc(o.edge * 0.3, 0.8))
      c.beginPath()
      smooth(c, A, true)
      c.strokeStyle = ge
      c.lineWidth = o.lw
      c.lineCap = 'round'
      c.stroke()
    }
    if (o.hook) {
      // 末端的小卷：一笔越来越细的弧
      var la = Math.atan2(ta[1] - A[A.length - 3][1], ta[0] - A[A.length - 3][0])
      var hk = curve(ta, la, o.hook[0], 0, 0, 0, o.hook[1])
      for (var h = 1; h < hk.length; h++) {
        c.beginPath()
        c.moveTo(hk[h - 1][0], hk[h - 1][1])
        c.lineTo(hk[h][0], hk[h][1])
        c.strokeStyle = rc(o.edge || 0.6, 0.8)
        c.lineWidth = o.lw * 1.3 * (1 - h / hk.length) + 0.25
        c.stroke()
      }
    }
  }

  function drawFish(c, B, ph) {
    var n = 28
    var pts = bodyPoints(B, ph, n)
    var tailP = spine(1, B, ph)
    var hT = halfH(1, B)
    var lw = Math.max(1, B * 0.011)
    function T(s) { return pts.top[Math.round(s * n)] }
    function Bo(s) { return pts.bot[Math.round(s * n)] }
    var PI = Math.PI

    // ---- 身体后面的鳍 ----
    // 每片鳍画两层：外面一层淡、大；里面一层窄、颜色深，叠出水彩的浓淡
    function F(p0, p1, lead, trail, phOff, hook, strength) {
      var k = strength || 1
      fin(c, p0, p1, lead, trail, ph + phOff, { lag: 3, sway: 0.38, a0: 0.78 * k, a1: 0.42 * k, a2: 0.12, edge: 0.85, lw: lw, hook: hook })
      var pm = [(p0[0] * 2 + p1[0]) / 3, (p0[1] * 2 + p1[1]) / 3]
      fin(c, p0, pm, [lead[0], lead[1] * 0.82, lead[2]], [(lead[0] + trail[0]) / 2, lead[1] * 0.55, (lead[2] + trail[2]) / 2], ph + phOff - 0.15, { lag: 3, sway: 0.38, a0: 0.95 * k, a1: 0.55 * k, a2: 0.05 })
    }
    var tx = tailP[0] + B * 0.06
    var tTop = [tx, tailP[1] - hT * 0.95], tMid = [tx, tailP[1]], tBot = [tx, tailP[1] + hT * 0.95]
    // 尾巴：上片往后上方扬起再卷回来，下片往后下方垂，中间一条细长飘带
    F(tTop, tMid, [PI + 0.55, B * 1.25, 0.95], [PI + 0.15, B * 1.08, 0.5], -1.6, [B * 0.3, 3.6])
    F(tBot, tMid, [PI - 0.45, B * 1.1, -0.8], [PI - 0.1, B * 1.0, -0.42], -2.0, [B * 0.26, -3.4])
    fin(c, [tx, tailP[1] - hT * 0.25], [tx, tailP[1] + hT * 0.25], [PI + 0.04, B * 1.45, 0.4], [PI - 0.06, B * 1.38, 0.45], ph - 2.4, { lag: 3.6, sway: 0.5, a0: 0.8, a1: 0.4, a2: 0.1, edge: 0.8, lw: lw * 0.9, hook: [B * 0.2, 3.4] })
    // 背鳍：一面往后上方扬起的帆
    F(T(0.26), T(0.66), [-PI + 0.95, B * 0.7, -0.75], [-PI + 0.3, B * 0.55, -0.25], -0.8, [B * 0.16, -3])
    // 臀鳍：肚子下面往后下方飘
    F(Bo(0.38), Bo(0.82), [PI - 0.9, B * 0.78, 0.7], [PI - 0.35, B * 0.62, 0.35], -1.2, [B * 0.16, 3], 0.9)

    // 鳍的纸纹颗粒（身体不加，保持干净）
    if (grain) {
      c.save()
      c.globalCompositeOperation = 'source-atop'
      c.fillStyle = grain
      c.fillRect(-B * 3, -B * 2, B * 6, B * 4)
      c.restore()
    }

    // ---- 身体：白色，肚子微暖，靠近尾巴慢慢染上一点红 ----
    c.beginPath()
    smooth(c, pts.top, true)
    var botRev = pts.bot.slice().reverse()
    c.lineTo(botRev[0][0], botRev[0][1])
    smooth(c, botRev, false)
    c.closePath()
    var gb = c.createLinearGradient(0, -B * 0.18, 0, B * 0.18)
    gb.addColorStop(0, dark ? '#f7f2ee' : '#fffefb')
    gb.addColorStop(0.65, dark ? '#efe7e2' : '#fbf6f2')
    gb.addColorStop(1, dark ? '#e2d5cf' : '#f0e3de')
    c.fillStyle = gb
    c.fill()
    c.save()
    c.clip()
    var gw = c.createLinearGradient(0, 0, tailP[0], 0)
    gw.addColorStop(0, rc(0))
    gw.addColorStop(0.5, rc(0.1))
    gw.addColorStop(1, rc(0.4))
    c.fillStyle = gw
    c.fillRect(-B, -B, B * 2, B * 2)
    c.restore()

    // 细细的酒红描边，从头到尾慢慢变淡
    var go = c.createLinearGradient(0.42 * B, 0, tailP[0], 0)
    go.addColorStop(0, rc(0.9, 0.85))
    go.addColorStop(0.6, rc(0.55, 0.85))
    go.addColorStop(1, rc(0.15, 0.85))
    c.strokeStyle = go
    c.lineWidth = lw
    c.lineJoin = 'round'
    c.beginPath()
    smooth(c, pts.top, true)
    c.stroke()
    c.beginPath()
    smooth(c, pts.bot, true)
    c.stroke()

    // ---- 身体前面：一片小胸鳍 ----
    var pb = spine(0.27, B, ph)
    fin(c, [pb[0], pb[1] + B * 0.02], [pb[0] - B * 0.05, pb[1] + B * 0.05], [PI - 0.9 + Math.sin(ph * 1.4) * 0.18, B * 0.3, 0.5], [PI - 0.45 + Math.sin(ph * 1.4) * 0.18, B * 0.26, 0.4], ph * 1.4, { lag: 2, sway: 0.2, a0: 0.5, a1: 0.28, a2: 0.1, edge: 0.55, lw: lw * 0.8 })
  }

  // ---------- 场景 ----------
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    W = window.innerWidth
    H = window.innerHeight
    left = W > 860 ? 264 : 0
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    L = clamp(Math.min(W - left, H) * 0.46, 170, 330)
    makeGrain()
  }
  function pickTarget() {
    fish.tx = rand(left + L * 0.5, W - L * 0.5)
    fish.ty = rand(Math.max(L * 0.35, H * 0.08), H * 0.62)
  }
  function place() {
    fish.x = left + (W - left) * 0.68
    fish.y = H * 0.24
    fish.vx = -0.6
    fish.vy = 0.05
    fish.face = -1
    pickTarget()
  }

  function tilt() {
    var a = Math.atan2(fish.vy, Math.abs(fish.vx) + 0.15)
    return clamp(a, -0.4, 0.4)
  }
  function mouth() {
    var B = L * 0.46, a = tilt() * (fish.face < 0 ? -1 : 1)
    var hx = 0.42 * B * fish.face
    return [fish.x + Math.cos(a) * hx, fish.y + Math.sin(a) * hx]
  }

  function step(dt, now) {
    var k = dt / 16.7

    // 游向目标点；到了就换一个
    var dx = fish.tx - fish.x, dy = fish.ty - fish.y
    var dist = Math.sqrt(dx * dx + dy * dy)
    if (dist < L * 0.3) pickTarget()

    // 鼠标/手指：远一点会好奇地游过去，太近就躲开
    var ax = 0, ay = 0
    if (now - pointer.last < 4000) {
      var px = pointer.x - fish.x, py = pointer.y - fish.y
      var pd = Math.sqrt(px * px + py * py) || 1
      if (pd < L * 0.45) { ax -= (px / pd) * 0.08; ay -= (py / pd) * 0.06 }
      else if (pd < L * 2.2) { dx = px; dy = py; dist = pd }
    }
    var sp = 0.85 + fish.boost
    ax += (dx / (dist || 1)) * 0.012 * sp
    ay += (dy / (dist || 1)) * 0.009 * sp

    // 碰到边缘就往回拐
    if (fish.x < left + L * 0.4) ax += 0.04
    if (fish.x > W - L * 0.4) ax -= 0.04
    if (fish.y < L * 0.3) ay += 0.04
    if (fish.y > H - L * 0.3) ay -= 0.04

    fish.vx += ax * k
    fish.vy += ay * k
    var v = Math.sqrt(fish.vx * fish.vx + fish.vy * fish.vy)
    if (v > sp) { fish.vx *= sp / v; fish.vy *= sp / v }
    fish.vy = clamp(fish.vy, -Math.abs(fish.vx) * 0.7 - 0.25, Math.abs(fish.vx) * 0.7 + 0.25)
    fish.x += fish.vx * k
    fish.y += fish.vy * k
    fish.boost *= Math.pow(0.97, k)

    // 转身：朝向在 -1 和 1 之间慢慢过渡
    var want = fish.vx >= 0 ? 1 : -1
    if (Math.abs(fish.vx) > 0.12) fish.face += clamp(want - fish.face, -0.05 * k, 0.05 * k)

    fish.phase += (0.045 + (sp + v) * 0.018) * k

    // 鱼偶尔吐泡泡
    nextBubble -= dt
    if (nextBubble < 0) {
      var m = mouth()
      var cnt = 1 + Math.floor(Math.random() * 3)
      for (var b = 0; b < cnt; b++) bubbles.push({ x: m[0] + rand(-3, 3), y: m[1] - b * 9, r: rand(2, 5.5) * L / 240, life: 0, max: rand(3500, 6000), w: rand(0, 6) })
      nextBubble = rand(3500, 8000)
    }
    for (var i = bubbles.length - 1; i >= 0; i--) {
      var bb = bubbles[i]
      bb.life += dt
      bb.y -= 0.32 * k * (1 + bb.r * 0.05)
      bb.x += Math.sin(bb.life * 0.003 + bb.w) * 0.18 * k
      if (bb.life > bb.max) bubbles.splice(i, 1)
    }
    for (var r = ripples.length - 1; r >= 0; r--) if ((ripples[r].life += dt) > 1600) ripples.splice(r, 1)
    var cut = now - 520
    while (trail.length && trail[0].t < cut) trail.shift()
  }

  function render(now) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)

    // 点水的涟漪
    for (var r = 0; r < ripples.length; r++) {
      var rp = ripples[r], q = rp.life / 1600
      for (var n = 0; n < 3; n++) {
        var qq = q - n * 0.13
        if (qq <= 0) continue
        ctx.beginPath()
        ctx.ellipse(rp.x, rp.y, 4 + qq * 80, 2 + qq * 30, 0, 0, Math.PI * 2)
        ctx.strokeStyle = rc(0.3 * (1 - qq) * (1 - qq))
        ctx.lineWidth = 1
        ctx.stroke()
      }
    }

    // 鼠标拖尾：一笔越来越细、越来越淡的红线
    if (trail.length > 2) {
      ctx.lineCap = 'round'
      for (var j = 1; j < trail.length; j++) {
        var a = trail[j - 1], b = trail[j]
        var f = clamp(1 - (now - b.t) / 520, 0, 1)
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.strokeStyle = rc(0.35 * f)
        ctx.lineWidth = 0.5 + 3 * f * (j / trail.length)
        ctx.stroke()
      }
    }

    // 鱼
    ctx.save()
    ctx.translate(fish.x, fish.y)
    ctx.rotate(tilt() * (fish.face < 0 ? -1 : 1))
    ctx.scale(fish.face, 1)
    drawFish(ctx, L * 0.46, fish.phase)
    ctx.restore()

    // 泡泡
    for (var i = 0; i < bubbles.length; i++) {
      var bb = bubbles[i], p = bb.life / bb.max
      var al = p < 0.1 ? p / 0.1 : 1 - Math.pow(p, 2)
      ctx.beginPath()
      ctx.arc(bb.x, bb.y, bb.r, 0, Math.PI * 2)
      ctx.fillStyle = dark ? 'rgba(255,255,255,' + 0.08 * al + ')' : 'rgba(255,255,255,' + 0.6 * al + ')'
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

  function loop(now) {
    if (!running) return
    var dt = Math.min(48, now - (lastT || now))
    lastT = now
    step(dt, now)
    render(now)
    requestAnimationFrame(loop)
  }
  function start() {
    if (running || reduce.matches || document.hidden) return
    running = true
    lastT = 0
    requestAnimationFrame(loop)
  }
  function stop() { running = false }

  readColors()
  resize()
  place()
  if (reduce.matches) render(performance.now())
  else start()

  window.addEventListener('resize', function () {
    resize()
    if (fish.x > W || fish.y > H || fish.x < left) place()
    if (!running) render(performance.now())
  })
  document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start() })
  if (reduce.addEventListener) reduce.addEventListener('change', function () { if (reduce.matches) { stop(); render(performance.now()) } else start() })
  if (darkQ.addEventListener) darkQ.addEventListener('change', function () { readColors(); if (!running) render(performance.now()) })

  window.addEventListener('pointermove', function (e) {
    var now = performance.now()
    pointer.x = e.clientX
    pointer.y = e.clientY
    pointer.last = now
    if (e.pointerType !== 'mouse' || reduce.matches) return
    var lp = trail[trail.length - 1]
    if (lp) {
      trailDist += Math.hypot(e.clientX - lp.x, e.clientY - lp.y)
      // 划得够远，就在指针后面冒一个小泡泡
      if (trailDist > 140) {
        trailDist = 0
        bubbles.push({ x: e.clientX, y: e.clientY, r: rand(1.6, 3.4), life: 0, max: rand(1800, 2800), w: rand(0, 6) })
      }
    }
    trail.push({ x: e.clientX, y: e.clientY, t: now })
    if (trail.length > 60) trail.shift()
  }, { passive: true })

  // 点一下空白处：水面荡开，鱼受惊游走
  window.addEventListener('pointerdown', function (e) {
    if (e.target.closest && e.target.closest('a, button, textarea, input, form, .card, .tile, .rail, .topbar')) return
    ripples.push({ x: e.clientX, y: e.clientY, life: 0 })
    var dx = fish.x - e.clientX, dy = fish.y - e.clientY
    var d = Math.sqrt(dx * dx + dy * dy) || 1
    if (d < L * 2.5) {
      fish.vx = (dx / d) * 3
      fish.vy = (dy / d) * 1.5
      fish.boost = 2.6
      fish.tx = clamp(fish.x + (dx / d) * L * 2, left + L * 0.5, W - L * 0.5)
      fish.ty = clamp(fish.y + (dy / d) * L, L * 0.35, H * 0.7)
    }
    pointer.last = -1e9
    if (!running) render(performance.now())
  }, { passive: true })

  // 给截图和生成图标用：在任意画布上画一条静止的鱼
  window.__whiteFish = {
    draw: function (c, x, y, len, ph, face) {
      c.save()
      c.translate(x, y)
      c.scale(face || 1, 1)
      drawFish(c, len * 0.46, ph || 0)
      c.restore()
    },
    still: function (x, y, face) { fish.x = x; fish.y = y; fish.face = face; fish.vx = 0.5 * face; fish.vy = 0; bubbles = []; stop(); render(performance.now()) }
  }
})()
