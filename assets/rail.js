(function () {
  var THEME_KEY = 'field-notes-theme'
  var READING_KEY = 'field-notes-reading-mode'
  var SCALE_KEY = 'field-notes-text-scale'
  var TOC_VIEW_KEY = 'field-notes-toc-view'
  var root = document.documentElement

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  var themeInstantVersion = 0
  function setInstant(name, instant) {
    if (name === 'theme') {
      var version = ++themeInstantVersion
      if (instant) requestAnimationFrame(function () { requestAnimationFrame(function () {
        if (version === themeInstantVersion) root.removeAttribute('data-theme-instant')
      }) })
    }
    if (instant) root.setAttribute('data-' + name + '-instant', 'true')
    else root.removeAttribute('data-' + name + '-instant')
  }

  function storeGet(key) {
    try { return localStorage.getItem(key) } catch (e) { return null }
  }
  function storeSet(key, val) {
    try { localStorage.setItem(key, val) } catch (e) {}
  }
  function storeRemove(key) {
    try { localStorage.removeItem(key) } catch (e) {}
  }
  function sessionSet(key, val) {
    try { sessionStorage.setItem(key, val) } catch (e) {}
  }
  function sessionRemove(key) {
    try { sessionStorage.removeItem(key) } catch (e) {}
  }
  /* Clear any legacy persistent theme override so fresh visits always match the device OS theme */
  storeRemove(THEME_KEY)

  /* Restore persisted reading preferences */
  if (storeGet(READING_KEY) === 'true') root.setAttribute('data-reading-mode', 'true')
  if (storeGet(SCALE_KEY) === 'large') root.setAttribute('data-text-scale', 'large')

  /* Theme: follows device prefers-color-scheme by default, with live OS sync & manual toggle */
  var systemThemeMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
  function osTheme() {
    return systemThemeMQ && systemThemeMQ.matches ? 'dark' : 'light'
  }
  function currentTheme() {
    return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
  }

  function syncThemeMeta(mode) {
    var color = mode === 'dark' ? '#0c0d10' : '#fbfbfb'
    var metas = document.querySelectorAll('meta[name="theme-color"]')
    if (metas.length) {
      metas.forEach(function (m) { m.setAttribute('content', color) })
    } else {
      var meta = document.createElement('meta')
      meta.setAttribute('name', 'theme-color')
      meta.setAttribute('content', color)
      document.head.appendChild(meta)
    }
  }

  function applyTheme(mode, persist) {
    if (mode === 'dark') root.setAttribute('data-theme', 'dark')
    else root.removeAttribute('data-theme')
    if (persist) {
      if (mode === osTheme()) sessionRemove(THEME_KEY)
      else sessionSet(THEME_KEY, mode)
    }
    syncThemeMeta(mode)
    paintToggle()
  }

  function paintToggle() {
    var btn = document.getElementById('theme-toggle')
    if (!btn) return
    var isDark = currentTheme() === 'dark'
    if (!btn.querySelector('.theme-icon')) {
      btn.innerHTML =
        '<span class="theme-icon" aria-hidden="true">' +
          '<svg class="icon-sun" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="2.8"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4"/></svg>' +
          '<svg class="icon-moon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12.8 9.8A5.2 5.2 0 0 1 6.2 3.2a5.4 5.4 0 1 0 6.6 6.6Z"/></svg>' +
        '</span>' +
        '<span class="theme-label"></span>'
    }
    btn.setAttribute('aria-pressed', String(isDark))
    btn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode')
    var label = btn.querySelector('.theme-label')
    if (label) label.textContent = isDark ? 'Light' : 'Dark'
  }

  var toggleBtn = document.getElementById('theme-toggle')
  syncThemeMeta(currentTheme())
  if (toggleBtn) {
    toggleBtn.addEventListener('click', function (e) {
      setInstant('theme', e.detail === 0)
      applyTheme(currentTheme() === 'dark' ? 'light' : 'dark', true)
    })
    paintToggle()
  }

  if (systemThemeMQ) {
    var handleSystemTheme = function (ev) {
      sessionRemove(THEME_KEY)
      setInstant('theme', true)
      applyTheme(ev.matches ? 'dark' : 'light', false)
    }
    if (systemThemeMQ.addEventListener) systemThemeMQ.addEventListener('change', handleSystemTheme)
    else if (systemThemeMQ.addListener) systemThemeMQ.addListener(handleSystemTheme)
  }

  /* Coordinated overlay surfaces (left nav drawer, right sections overlay, reader tray, lightbox) */
  var surfaceClosers = {}
  function closeOtherSurfaces(except) {
    Object.keys(surfaceClosers).forEach(function (name) {
      if (name !== except && typeof surfaceClosers[name] === 'function') {
        surfaceClosers[name](false, true)
      }
    })
  }
  function trapTabKey(container, e) {
    if (e.key !== 'Tab' || !container) return
    var focusables = [].slice.call(container.querySelectorAll('a[href], button, [tabindex]:not([tabindex="-1"])')).filter(function (el) {
      return !el.disabled && el.offsetParent !== null
    })
    if (!focusables.length) return
    var first = focusables[0]
    var last = focusables[focusables.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }
  function focusQuiet(el) {
    if (!el || !el.focus) return
    try { el.focus({ preventScroll: true }) } catch (err) { el.focus() }
  }

  /* Mobile slide-over chapter index drawer (Making Software mobile nav) */
  var topbarEl = document.querySelector('.topbar')
  var indexNav = document.querySelector('nav.index')
  var topbarProgress = null
  if (topbarEl) {
    topbarProgress = document.createElement('div')
    topbarProgress.className = 'topbar-progress'
    topbarProgress.setAttribute('aria-hidden', 'true')
    topbarEl.appendChild(topbarProgress)
  }
  if (topbarEl && indexNav) {
    if (!indexNav.id) indexNav.id = 'site-index'
    var navToggle = document.createElement('button')
    navToggle.type = 'button'
    navToggle.className = 'tool-btn nav-toggle'
    navToggle.setAttribute('aria-label', 'Open chapters menu')
    navToggle.setAttribute('aria-expanded', 'false')
    navToggle.setAttribute('aria-controls', indexNav.id)
    navToggle.title = 'Chapters'
    navToggle.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><line x1="6" y1="2.5" x2="6" y2="13.5"/></svg>'
    topbarEl.insertBefore(navToggle, topbarEl.firstChild)

    var brandEl = indexNav.querySelector('.brand')
    var indexHead = document.createElement('div')
    indexHead.className = 'index-head'
    var indexClose = document.createElement('button')
    indexClose.type = 'button'
    indexClose.className = 'tool-btn index-close'
    indexClose.setAttribute('aria-label', 'Close chapters menu')
    indexClose.title = 'Close chapters'
    indexClose.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>'
    if (brandEl) {
      indexNav.insertBefore(indexHead, brandEl)
      indexHead.appendChild(brandEl)
    } else {
      indexNav.insertBefore(indexHead, indexNav.firstChild)
    }
    indexHead.appendChild(indexClose)

    var navBackdrop = document.createElement('div')
    navBackdrop.className = 'nav-backdrop'
    navBackdrop.setAttribute('aria-hidden', 'true')
    document.body.appendChild(navBackdrop)

    function openNavDrawer(instant) {
      setInstant('nav', instant)
      closeOtherSurfaces('nav')
      root.setAttribute('data-nav-open', 'true')
      navToggle.setAttribute('aria-expanded', 'true')
      indexNav.setAttribute('role', 'dialog')
      indexNav.setAttribute('aria-modal', 'true')
      focusQuiet(indexClose)
    }
    function closeNavDrawer(restoreFocus, instant) {
      if (root.getAttribute('data-nav-open') !== 'true') return
      setInstant('nav', instant)
      root.removeAttribute('data-nav-open')
      navToggle.setAttribute('aria-expanded', 'false')
      indexNav.removeAttribute('role')
      indexNav.removeAttribute('aria-modal')
      if (restoreFocus) focusQuiet(navToggle)
    }
    surfaceClosers.nav = closeNavDrawer

    navToggle.addEventListener('click', function (e) {
      if (root.getAttribute('data-nav-open') === 'true') closeNavDrawer(true, e.detail === 0)
      else openNavDrawer(e.detail === 0)
    })
    indexClose.addEventListener('click', function (e) { closeNavDrawer(true, e.detail === 0) })
    navBackdrop.addEventListener('click', function () { closeNavDrawer(true) })
    indexNav.addEventListener('click', function (e) {
      if (e.target.closest('a')) closeNavDrawer(false, e.detail === 0)
    })
    document.addEventListener('keydown', function (e) {
      if (root.getAttribute('data-nav-open') !== 'true') return
      if (e.key === 'Escape') {
        closeNavDrawer(true, true)
        return
      }
      trapTabKey(indexNav, e)
    })
    if (window.matchMedia) {
      var desktopMQ = window.matchMedia('(min-width: 861px)')
      var handleMQ = function (ev) { if (ev.matches) closeNavDrawer(false) }
      if (desktopMQ.addEventListener) desktopMQ.addEventListener('change', handleMQ)
      else if (desktopMQ.addListener) desktopMQ.addListener(handleMQ)
    }
  }

  window.addEventListener('storage', function (e) {
    if (e.key === THEME_KEY) {
      applyTheme(e.newValue === 'dark' || e.newValue === 'light' ? e.newValue : osTheme(), false)
    }
  })

  /* Collapsible Topbar Reader Controls (Focus mode, Text scale, Recall mask, Sound) */
  var topRight = document.querySelector('.topbar-right')
  if (topRight) {
    var wrap = document.createElement('div')
    wrap.className = 'reader-tools'

    var openBtn = document.createElement('button')
    openBtn.type = 'button'
    openBtn.className = 'tool-btn'
    openBtn.setAttribute('aria-label', 'Open reader controls')
    openBtn.setAttribute('aria-expanded', 'false')
    openBtn.title = 'Reader controls'
    openBtn.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="2" y1="4.5" x2="14" y2="4.5"/><circle cx="5.5" cy="4.5" r="1.5" fill="currentColor"/><line x1="2" y1="11.5" x2="14" y2="11.5"/><circle cx="10.5" cy="11.5" r="1.5" fill="currentColor"/></svg>'

    var tray = document.createElement('div')
    tray.className = 'reader-tray'
    tray.hidden = true

    /* Focus / Reading mode (glasses) */
    var focusBtn = document.createElement('button')
    focusBtn.type = 'button'
    focusBtn.className = 'tool-btn tool-focus'
    focusBtn.title = 'Focus reading mode'
    focusBtn.setAttribute('aria-label', 'Toggle focus reading mode')
    focusBtn.setAttribute('aria-pressed', String(root.getAttribute('data-reading-mode') === 'true'))
    focusBtn.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="6" width="5" height="4" rx="1.5"/><rect x="9.5" y="6" width="5" height="4" rx="1.5"/><path d="M6.5 7.6h3"/></svg>'
    var readingTimer = 0
    focusBtn.addEventListener('click', function (e) {
      setInstant('reading', e.detail === 0)
      var next = root.getAttribute('data-reading-mode') !== 'true'
      clearTimeout(readingTimer)
      root.setAttribute('data-reading-transition', 'true')
      if (next) root.setAttribute('data-reading-mode', 'true')
      else root.removeAttribute('data-reading-mode')
      storeSet(READING_KEY, String(next))
      focusBtn.setAttribute('aria-pressed', String(next))
      readingTimer = setTimeout(function () {
        root.removeAttribute('data-reading-transition')
      }, 280)
      scheduleBuild()
    })

    /* Whole-app text scale (Ab) */
    var scaleBtn = document.createElement('button')
    scaleBtn.type = 'button'
    scaleBtn.className = 'tool-btn'
    scaleBtn.title = 'Toggle whole-app text size'
    scaleBtn.setAttribute('aria-label', 'Toggle larger app text size')
    scaleBtn.setAttribute('aria-pressed', String(root.getAttribute('data-text-scale') === 'large'))
    scaleBtn.textContent = 'Ab'
    scaleBtn.addEventListener('click', function () {
      var next = root.getAttribute('data-text-scale') !== 'large'
      if (next) root.setAttribute('data-text-scale', 'large')
      else root.removeAttribute('data-text-scale')
      storeSet(SCALE_KEY, next ? 'large' : 'default')
      scaleBtn.setAttribute('aria-pressed', String(next))
      setTimeout(scheduleBuild, 230)
    })

    /* Cold-Recall Mask (blur code, rules, scripts until clicked) */
    var maskBtn = document.createElement('button')
    maskBtn.type = 'button'
    maskBtn.className = 'tool-btn'
    maskBtn.title = 'Cold-recall quiz mask (blur answers until clicked)'
    maskBtn.setAttribute('aria-label', 'Toggle cold-recall quiz mask')
    maskBtn.setAttribute('aria-pressed', 'false')
    maskBtn.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 8s2.2-3.5 6-3.5S14 8 14 8s-2.2 3.5-6 3.5S2 8 2 8Z"/><circle cx="8" cy="8" r="1.4"/><line x1="3" y1="13" x2="13" y2="3"/></svg>'
    var recallTargets = [].slice.call(document.querySelectorAll('.code-block pre, .card .out, .spec-v'))
    function setRecallTabbing(enabled) {
      recallTargets.forEach(function (el) {
        if (enabled) {
          el.setAttribute('tabindex', '0')
          el.setAttribute('role', 'button')
          el.setAttribute('aria-pressed', 'false')
          el.setAttribute('aria-label', 'Reveal masked answer')
        } else {
          el.removeAttribute('tabindex')
          el.removeAttribute('role')
          el.removeAttribute('aria-pressed')
          el.removeAttribute('aria-label')
        }
      })
    }
    maskBtn.addEventListener('click', function () {
      var next = root.getAttribute('data-recall-mask') !== 'true'
      if (next) {
        root.setAttribute('data-recall-mask', 'true')
        document.querySelectorAll('[data-unmasked]').forEach(function (el) { el.removeAttribute('data-unmasked') })
      } else {
        root.removeAttribute('data-recall-mask')
      }
      setRecallTabbing(next)
      maskBtn.setAttribute('aria-pressed', String(next))
    })

    /* Close tray button */
    var closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'tool-btn'
    closeBtn.title = 'Close reader controls'
    closeBtn.setAttribute('aria-label', 'Close reader controls')
    closeBtn.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>'

    var topbar = topRight.closest('.topbar')
    function closeTrayImmediate(restoreFocus) {
      if (tray.hidden) return
      if (topbar) topbar.removeAttribute('data-tray-open')
      tray.hidden = true
      openBtn.hidden = false
      openBtn.setAttribute('aria-expanded', 'false')
      if (restoreFocus) focusQuiet(openBtn)
    }
    surfaceClosers.tray = closeTrayImmediate

    openBtn.addEventListener('click', function (e) {
      closeOtherSurfaces('tray')
      if (topbar) topbar.setAttribute('data-tray-open', 'true')
      openBtn.hidden = true
      openBtn.setAttribute('aria-expanded', 'true')
      tray.hidden = false
      if (e.detail === 0) {
        var firstVisible = focusBtn.offsetParent !== null ? focusBtn : scaleBtn
        firstVisible.focus()
      }
    })
    closeBtn.addEventListener('click', function (e) { closeTrayImmediate(e.detail === 0) })

    tray.appendChild(focusBtn)
    tray.appendChild(scaleBtn)
    tray.appendChild(maskBtn)
    tray.appendChild(closeBtn)
    wrap.appendChild(openBtn)
    wrap.appendChild(tray)
    topRight.appendChild(wrap)
  }

  /* Click any blurred element under Cold-Recall Mask to reveal/hide individually */
  function toggleRecallTarget(target) {
    var revealed = target.getAttribute('data-unmasked') !== 'true'
    if (revealed) target.setAttribute('data-unmasked', 'true')
    else target.removeAttribute('data-unmasked')
    target.setAttribute('aria-pressed', String(revealed))
    target.setAttribute('aria-label', revealed ? 'Hide answer' : 'Reveal masked answer')
  }

  document.addEventListener('click', function (e) {
    if (root.getAttribute('data-recall-mask') !== 'true') return
    var target = e.target.closest('.code-block pre, .card .out, .spec-v')
    if (!target || e.target.closest('a, button')) return
    toggleRecallTarget(target)
  })

  document.addEventListener('keydown', function (e) {
    if (root.getAttribute('data-recall-mask') !== 'true') return
    if (e.key !== 'Enter' && e.key !== ' ') return
    var target = e.target.closest('.code-block pre, .card .out, .spec-v')
    if (!target || e.target.closest('a, button')) return
    e.preventDefault()
    toggleRecallTarget(target)
  })

  /* Automatic word count in chapter .meta */
  var sheet = document.querySelector('.sheet')
  var wordBadge = document.querySelector('[data-wordcount]')
  if (sheet && wordBadge) {
    var rawText = (sheet.innerText || '').trim()
    var words = rawText ? rawText.split(/\s+/).length : 0
    wordBadge.textContent = words.toLocaleString() + ' words'
  }

  /* Clickable h2[id] section anchors */
  document.querySelectorAll('.sheet h2[id]').forEach(function (h2) {
    if (h2.querySelector('a.h-anchor')) return
    var a = document.createElement('a')
    a.className = 'h-anchor'
    a.href = '#' + h2.id
    a.textContent = h2.textContent
    h2.textContent = ''
    h2.appendChild(a)
  })

  /* Right-edge scroll ruler + mobile article sections overlay */
  var rail = document.getElementById('rail')
  var track = document.getElementById('track')
  var cursor = document.getElementById('cursor')
  var readout = document.getElementById('readout')
  var heads = [].slice.call(document.querySelectorAll('.sheet h2[id]'))
  var marks = []
  var mobileItems = []
  var headTops = []
  var trackH = 1
  var maxY = 1
  var rafId = 0
  var buildRafId = 0
  var bottomThreshold = 0
  var lastActiveIdx = -1
  var lastReadout = ''

  function cleanHeadingLabel(el) {
    return el.textContent.replace(/^\d+\.\s*/, '').replace(/:$/, '').trim()
  }

  /* Mobile/tablet right-side article sections overlay (<= 1024px, mirrors Making Software) */
  if (rail && heads.length && topRight) {
    var tocToggle = document.createElement('button')
    tocToggle.type = 'button'
    tocToggle.className = 'tool-btn toc-toggle'
    tocToggle.setAttribute('aria-label', 'Open article sections')
    tocToggle.setAttribute('aria-expanded', 'false')
    tocToggle.setAttribute('aria-controls', rail.id)
    tocToggle.title = 'Article sections'
    tocToggle.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3.5h6M2.5 6.5h11M4.5 9.5h7M6 12.5h4"/></svg>'
    var readerToolsEl = topRight.querySelector('.reader-tools')
    if (readerToolsEl) topRight.insertBefore(tocToggle, readerToolsEl)
    else topRight.appendChild(tocToggle)

    var railHead = document.createElement('div')
    railHead.className = 'rail-head'
    var railTitle = document.createElement('span')
    railTitle.className = 'rail-title'
    railTitle.textContent = 'Sections'
    var railClose = document.createElement('button')
    railClose.type = 'button'
    railClose.className = 'tool-btn rail-close'
    railClose.setAttribute('aria-label', 'Close article sections')
    railClose.title = 'Close sections'
    railClose.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>'
    railHead.appendChild(railTitle)
    railHead.appendChild(railClose)
    rail.insertBefore(railHead, rail.firstChild)

    var railList = document.createElement('nav')
    railList.className = 'rail-list'
    railList.setAttribute('aria-label', 'Article sections')
    heads.forEach(function (el) {
      var a = document.createElement('a')
      a.className = 'rail-item'
      a.href = '#' + el.id
      a.textContent = cleanHeadingLabel(el)
      a.addEventListener('click', function (e) {
        e.preventDefault()
        closeTocOverlay(false, e.detail === 0)
        if (history && history.replaceState) {
          try { history.replaceState(null, '', '#' + el.id) } catch (err) {}
        }
        el.scrollIntoView({
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'start'
        })
        var anchor = el.querySelector('a.h-anchor')
        if (anchor) focusQuiet(anchor)
      })
      railList.appendChild(a)
      mobileItems.push(a)
    })
    rail.appendChild(railList)

    var tocBackdrop = document.createElement('div')
    tocBackdrop.className = 'toc-backdrop'
    tocBackdrop.setAttribute('aria-hidden', 'true')
    document.body.appendChild(tocBackdrop)

    function openTocOverlay(instant) {
      setInstant('toc', instant)
      closeOtherSurfaces('toc')
      if (trackH <= 1) build()
      paint()
      rail.setAttribute('role', 'dialog')
      rail.setAttribute('aria-modal', 'true')
      rail.setAttribute('aria-label', 'Article sections')
      rail.setAttribute('tabindex', '-1')
      tocToggle.setAttribute('aria-expanded', 'true')
      var activeLink = railList.querySelector('.rail-item[aria-current="location"]')
      if (activeLink) {
        var targetTop = activeLink.offsetTop - Math.max(0, (railList.clientHeight - activeLink.offsetHeight) / 2)
        railList.scrollTop = Math.max(0, targetTop)
      }
      root.setAttribute('data-toc-open', 'true')
      focusQuiet(instant ? (activeLink || railClose) : rail)
    }
    function closeTocOverlay(restoreFocus, instant) {
      if (root.getAttribute('data-toc-open') !== 'true') return
      setInstant('toc', instant)
      root.removeAttribute('data-toc-open')
      tocToggle.setAttribute('aria-expanded', 'false')
      rail.removeAttribute('role')
      rail.removeAttribute('aria-modal')
      rail.removeAttribute('tabindex')
      rail.setAttribute('aria-label', 'Reading progress and sections')
      if (restoreFocus && instant) focusQuiet(tocToggle)
    }
    surfaceClosers.toc = closeTocOverlay

    tocToggle.addEventListener('click', function (e) {
      if (root.getAttribute('data-toc-open') === 'true') closeTocOverlay(true, e.detail === 0)
      else openTocOverlay(e.detail === 0)
    })
    railClose.addEventListener('click', function (e) { closeTocOverlay(true, e.detail === 0) })
    tocBackdrop.addEventListener('click', function () { closeTocOverlay(true) })
    document.addEventListener('keydown', function (e) {
      if (root.getAttribute('data-toc-open') !== 'true') return
      if (e.key === 'Escape') {
        closeTocOverlay(true, true)
        return
      }
      trapTabKey(rail, e)
    })
    if (window.matchMedia) {
      var railDesktopMQ = window.matchMedia('(min-width: 1025px)')
      var handleRailMQ = function (ev) {
        if (ev.matches) closeTocOverlay(false)
      }
      if (railDesktopMQ.addEventListener) railDesktopMQ.addEventListener('change', handleRailMQ)
      else if (railDesktopMQ.addListener) railDesktopMQ.addListener(handleRailMQ)
    }
  }

  function build() {
    if (!track) return
    trackH = track.clientHeight || 1
    var docH = document.documentElement.scrollHeight
    var viewportH = window.innerHeight
    var scrollY = window.scrollY
    headTops = heads.map(function (el) { return el.getBoundingClientRect().top + scrollY })
    maxY = Math.max(1, docH - viewportH)
    bottomThreshold = Math.max(0, docH - viewportH - 24)
    var doc = Math.max(docH, 1)
    var fragment = document.createDocumentFragment()
    marks = []
    var isCompactViewport = window.matchMedia && window.matchMedia('(max-width: 1024px)').matches
    var i
    for (i = 0; i <= trackH; i += 10) {
      var tick = document.createElement('button')
      tick.type = 'button'
      tick.className = 'tick'
      tick.style.top = i + 'px'
      tick.dataset.y = String(i)
      if (isCompactViewport) {
        tick.tabIndex = -1
        tick.setAttribute('aria-hidden', 'true')
      } else {
        tick.setAttribute('aria-label', 'Jump to ' + Math.round((i / trackH) * 100) + '%')
      }
      fragment.appendChild(tick)
    }

    var minGap = 20
    var lastY = -minGap
    heads.forEach(function (el, idx) {
      var top = headTops[idx]
      var rawY = Math.round(Math.min(trackH - 12, Math.max(8, (top / doc) * trackH)) / 10) * 10
      var y = Math.max(rawY, lastY + minGap)
      y = Math.min(trackH - 10, y)
      lastY = y

      var line = document.createElement('div')
      line.className = 'sec-tick'
      line.style.top = rawY + 'px'
      fragment.appendChild(line)

      var a = document.createElement('a')
      a.className = 'mark'
      a.href = '#' + el.id
      a.style.top = y + 'px'
      a.textContent = cleanHeadingLabel(el)
      if (isCompactViewport) {
        a.tabIndex = -1
        a.setAttribute('aria-hidden', 'true')
      }
      fragment.appendChild(a)
      marks.push(a)
    })
    track.querySelectorAll('.tick, .sec-tick, .mark').forEach(function (n) { n.remove() })
    track.appendChild(fragment)
    if (mobileItems[lastActiveIdx]) mobileItems[lastActiveIdx].removeAttribute('aria-current')
    lastActiveIdx = -1
    lastReadout = ''
  }

  function paint() {
    rafId = 0
    var scrollY = window.scrollY
    var ratio = Math.min(1, Math.max(0, scrollY / maxY))
    if (topbarProgress) {
      topbarProgress.style.transform = 'scaleX(' + ratio.toFixed(4) + ')'
    }
    if (!track || !cursor || !readout) return
    cursor.style.transform = 'translateY(' + (ratio * trackH) + 'px)'
    var value = ratio.toFixed(2)
    if (value !== lastReadout) { readout.textContent = value; lastReadout = value }

    var activeIdx = 0
    if (heads.length && scrollY >= bottomThreshold) {
      activeIdx = heads.length - 1
    } else {
      for (var i = 0; i < headTops.length; i++) {
        if (headTops[i] - scrollY <= 120) activeIdx = i
      }
    }
    if (lastActiveIdx !== activeIdx) {
      ;[marks, mobileItems].forEach(function (items) {
        if (items[lastActiveIdx]) items[lastActiveIdx].removeAttribute('aria-current')
        if (items[activeIdx]) items[activeIdx].setAttribute('aria-current', 'location')
      })
      lastActiveIdx = activeIdx
    }
  }

  function scheduleBuild() {
    if (!buildRafId) buildRafId = window.requestAnimationFrame(function () {
      buildRafId = 0
      build()
      paint()
    })
  }

  function schedulePaint() {
    if (!rafId) rafId = window.requestAnimationFrame(paint)
  }

  if (track) {
    track.addEventListener('click', function (e) {
      var tick = e.target.closest('.tick')
      if (!tick) return
      var ratio = Number(tick.dataset.y) / trackH
      window.scrollTo({
        top: ratio * maxY,
        behavior: prefersReducedMotion() ? 'auto' : 'smooth'
      })
    })

    window.addEventListener('scroll', schedulePaint, { passive: true })
    window.addEventListener('resize', scheduleBuild)
    build()
    paint()
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(scheduleBuild)
    }
  }

  /* Inline numbered glossary links -> right-margin tooltip (fades ruler out on hover/focus) */
  if (rail) {
    var tip = document.createElement('div')
    tip.className = 'gloss-tip'
    tip.setAttribute('role', 'tooltip')
    tip.innerHTML = '<p class="gloss-tip-k"></p><p class="gloss-tip-body"></p>'
    rail.appendChild(tip)
    var tipK = tip.querySelector('.gloss-tip-k')
    var tipBody = tip.querySelector('.gloss-tip-body')
    var showTimer = 0
    var hideTimer = 0
    var warmUntil = 0

    function paintGlossaryTip(refEl) {
      var href = refEl.getAttribute('href') || ''
      if (href.charAt(0) !== '#') return
      var defBox = document.getElementById(href.slice(1))
      if (!defBox) return
      var dt = defBox.querySelector('dt')
      var dd = defBox.querySelector('dd')
      if (!dt || !dd) return
      tipK.textContent = dt.textContent
      tipBody.textContent = dd.textContent
      rail.setAttribute('data-glossary-tooltip-visible', 'true')
      warmUntil = Date.now() + 600
    }

    function showGlossaryTip(refEl, immediate) {
      clearTimeout(hideTimer)
      clearTimeout(showTimer)
      var isWarm = immediate || prefersReducedMotion() || rail.getAttribute('data-glossary-tooltip-visible') === 'true' || Date.now() < warmUntil
      if (isWarm) rail.setAttribute('data-gloss-instant', 'true')
      else rail.removeAttribute('data-gloss-instant')
      if (isWarm) paintGlossaryTip(refEl)
      else showTimer = setTimeout(function () { paintGlossaryTip(refEl) }, 120)
    }

    function hideGlossaryTip(immediate) {
      clearTimeout(showTimer)
      clearTimeout(hideTimer)
      function hide() {
        rail.removeAttribute('data-glossary-tooltip-visible')
        warmUntil = Date.now() + 500
      }
      if (immediate || prefersReducedMotion()) {
        rail.setAttribute('data-gloss-instant', 'true')
        hide()
      } else {
        rail.removeAttribute('data-gloss-instant')
        hideTimer = setTimeout(hide, 120)
      }
    }

    document.querySelectorAll('a.gloss-ref').forEach(function (refEl) {
      refEl.addEventListener('mouseenter', function () {
        if (window.matchMedia && window.matchMedia('(min-width: 1025px) and (hover: hover) and (pointer: fine)').matches) showGlossaryTip(refEl, false)
      })
      refEl.addEventListener('mouseleave', function () { hideGlossaryTip(false) })
      refEl.addEventListener('focus', function () { showGlossaryTip(refEl, true) })
      refEl.addEventListener('blur', function () { hideGlossaryTip(true) })
      refEl.addEventListener('click', function () {
        var href = refEl.getAttribute('href') || ''
        var defBox = href.charAt(0) === '#' ? document.getElementById(href.slice(1)) : null
        if (!defBox) return
        clearTimeout(defBox._flashTimer)
        defBox.classList.add('is-flash')
        defBox._flashTimer = setTimeout(function () { defBox.classList.remove('is-flash') }, 1200)
      })
    })
  }

  /* Click-to-zoom Figure Lightbox on all blueprint .plate SVGs */
  var plateSvgs = [].slice.call(document.querySelectorAll('.plate svg'))
  if (plateSvgs.length) {
    var lb = document.createElement('div')
    lb.className = 'lightbox'
    lb.hidden = true
    lb.setAttribute('role', 'dialog')
    lb.setAttribute('aria-modal', 'true')
    lb.setAttribute('aria-label', 'Enlarged figure')
    lb.innerHTML = '<div class="lightbox-panel"><div class="lightbox-head"><p class="lightbox-title"></p><div class="lightbox-head-actions"><button type="button" class="btn btn-sm lightbox-zoom-btn" data-lb-zoom aria-pressed="false">Zoom</button><button type="button" class="btn btn-sm" data-lb-close>Close<span class="kbd-hint"> (Esc)</span></button></div></div><div class="lightbox-stage"></div><p class="lightbox-caption" hidden></p></div>'
    document.body.appendChild(lb)

    var lbPanel = lb.querySelector('.lightbox-panel')
    var lbTitle = lb.querySelector('.lightbox-title')
    var lbStage = lb.querySelector('.lightbox-stage')
    var lbCaption = lb.querySelector('.lightbox-caption')
    var lbZoom = lb.querySelector('[data-lb-zoom]')
    var lbClose = lb.querySelector('[data-lb-close]')
    var lastTrigger = null
    var openedByKeyboard = false
    var isClosing = false
    var closeTimer = 0
    var openFrame = 0

    function setLightboxZoom(zoomed) {
      if (zoomed) lb.setAttribute('data-zoomed', 'true')
      else lb.removeAttribute('data-zoomed')
      if (lbZoom) {
        lbZoom.setAttribute('aria-pressed', String(zoomed))
        lbZoom.textContent = zoomed ? 'Fit' : 'Zoom'
      }
    }
    if (lbZoom) {
      lbZoom.addEventListener('click', function () {
        setLightboxZoom(lb.getAttribute('data-zoomed') !== 'true')
      })
    }

    function finishLightboxClose(restoreFocus, restoreEl) {
      clearTimeout(closeTimer)
      lb.removeEventListener('transitionend', onLightboxTransitionEnd)
      isClosing = false
      lb.hidden = true
      setLightboxZoom(false)
      root.removeAttribute('data-lightbox-open')
      lbStage.innerHTML = ''
      if (lbCaption) { lbCaption.textContent = ''; lbCaption.hidden = true }
      if (restoreFocus && restoreEl) focusQuiet(restoreEl)
    }
    var closeRestore = false
    var closeTrigger = null
    function onLightboxTransitionEnd(e) {
      if (e.target === lb && e.propertyName === 'opacity' && isClosing) finishLightboxClose(closeRestore, closeTrigger)
    }
    function closeLightbox(restoreFocus, instant) {
      if (lb.hidden) return
      if (openFrame) { cancelAnimationFrame(openFrame); openFrame = 0 }
      clearTimeout(closeTimer)
      lb.removeEventListener('transitionend', onLightboxTransitionEnd)
      isClosing = true
      closeRestore = restoreFocus !== false && openedByKeyboard
      closeTrigger = lastTrigger
      if (instant || prefersReducedMotion() || lb.getAttribute('data-open') !== 'true') {
        lb.setAttribute('data-instant', 'true')
        lb.removeAttribute('data-open')
        finishLightboxClose(closeRestore, closeTrigger)
        return
      }
      lb.removeAttribute('data-instant')
      lb.addEventListener('transitionend', onLightboxTransitionEnd)
      lb.removeAttribute('data-open')
      closeTimer = setTimeout(function () { finishLightboxClose(closeRestore, closeTrigger) }, 200)
    }
    surfaceClosers.lightbox = closeLightbox

    function openLightbox(svg, fromKeyboard) {
      closeOtherSurfaces('lightbox')
      var wasHidden = lb.hidden
      isClosing = false
      clearTimeout(closeTimer)
      lb.removeEventListener('transitionend', onLightboxTransitionEnd)
      if (openFrame) cancelAnimationFrame(openFrame)
      lastTrigger = svg
      openedByKeyboard = Boolean(fromKeyboard)
      if (!openedByKeyboard && svg.blur) svg.blur()
      var plate = svg.closest('.plate')
      var capL = plate ? plate.querySelector('.cap.l') : null
      var capR = plate ? plate.querySelector('.cap.r') : null
      var stepEl = svg.closest('[data-step]')
      var stepStatus = plate ? plate.querySelector('.plate-step-status') : null
      var titleParts = [capL ? capL.textContent : 'Figure', capR ? capR.textContent : '']
      if (stepStatus && stepStatus.textContent) titleParts.push(stepStatus.textContent)
      lbTitle.textContent = titleParts.filter(Boolean).join(' · ')
      var stepNote = stepEl ? stepEl.getAttribute('data-note') : ''
      if (lbCaption) {
        if (stepNote) {
          lbCaption.textContent = stepNote
          lbCaption.hidden = false
        } else {
          lbCaption.textContent = ''
          lbCaption.hidden = true
        }
      }
      setLightboxZoom(false)
      lbStage.innerHTML = ''
      var clone = svg.cloneNode(true)
      clone.removeAttribute('tabindex')
      clone.removeAttribute('role')
      clone.classList.remove('plate-zoomable')
      lbStage.appendChild(clone)
      lb.hidden = false
      root.setAttribute('data-lightbox-open', 'true')
      if (fromKeyboard || prefersReducedMotion()) {
        lb.setAttribute('data-instant', 'true')
        lb.setAttribute('data-open', 'true')
      } else {
        lb.removeAttribute('data-instant')
        function showLightbox() {
          openFrame = 0
          lb.setAttribute('data-open', 'true')
        }
        openFrame = requestAnimationFrame(function () {
          if (wasHidden) openFrame = requestAnimationFrame(showLightbox)
          else showLightbox()
        })
      }
      if (lbClose.focus) {
        try { lbClose.focus({ preventScroll: true }) } catch (err) { lbClose.focus() }
      }
    }

    lbClose.addEventListener('click', function (e) { closeLightbox(true, e.detail === 0) })
    lb.addEventListener('click', function (e) {
      if (e.target === lb) closeLightbox(true, e.detail === 0)
    })
    document.addEventListener('keydown', function (e) {
      if (lb.hidden) return
      if (e.key === 'Escape') {
        closeLightbox(true, true)
        return
      }
      if (e.key === 'Tab') {
        var focusables = [].slice.call(lbPanel.querySelectorAll('button, [href], [tabindex]:not([tabindex="-1"])')).filter(function (el) {
          return !el.disabled && el.offsetParent !== null
        })
        if (!focusables.length) return
        var first = focusables[0]
        var last = focusables[focusables.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    })

    plateSvgs.forEach(function (svg) {
      svg.classList.add('plate-zoomable')
      svg.setAttribute('tabindex', '0')
      svg.setAttribute('title', 'Click to enlarge figure')
      svg.addEventListener('click', function () { openLightbox(svg, false) })
      svg.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          openLightbox(svg, true)
        }
      })
    })
  }

  /* Editorial duotone syntax highlighting for code blocks */
  var CODE_TOKEN_RE = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\b(while|for|if|else|return|break|continue|switch|case|default|const|auto|bool|int|long|short|char|void|double|float|struct|class|typename|template|using|namespace|true|false|nullptr|size_t)\b|([{}()[\];,])/g
  document.querySelectorAll('.code-block pre code').forEach(function (codeEl) {
    if (codeEl.dataset.highlighted === 'true') return
    var src = codeEl.textContent
    var frag = document.createDocumentFragment()
    var last = 0
    var m
    CODE_TOKEN_RE.lastIndex = 0
    while ((m = CODE_TOKEN_RE.exec(src)) !== null) {
      if (m.index > last) frag.appendChild(document.createTextNode(src.slice(last, m.index)))
      var span = document.createElement('span')
      if (m[1]) span.className = 'tok-cm'
      else if (m[2]) span.className = 'tok-str'
      else if (m[3]) span.className = 'tok-kw'
      else if (m[4]) span.className = 'tok-punc'
      span.textContent = m[0]
      frag.appendChild(span)
      last = CODE_TOKEN_RE.lastIndex
    }
    if (last < src.length) frag.appendChild(document.createTextNode(src.slice(last)))
    codeEl.textContent = ''
    codeEl.appendChild(frag)
    codeEl.dataset.highlighted = 'true'
  })

  /* Word wrap toggles for code blocks */
  document.querySelectorAll('.code-block').forEach(function (block) {
    var head = block.querySelector('.code-head')
    if (!head || head.querySelector('[data-wrap-toggle]')) return
    var copyBtn = head.querySelector('[data-copy]')
    var actions = document.createElement('div')
    actions.className = 'code-actions'
    var wrapBtn = document.createElement('button')
    wrapBtn.type = 'button'
    wrapBtn.className = 'btn btn-sm'
    wrapBtn.setAttribute('data-wrap-toggle', '')
    wrapBtn.setAttribute('aria-pressed', 'false')
    wrapBtn.setAttribute('aria-label', 'Enable word wrap')
    wrapBtn.textContent = 'Wrap'
    wrapBtn.addEventListener('click', function () {
      var next = block.getAttribute('data-wrap') !== 'true'
      if (next) block.setAttribute('data-wrap', 'true')
      else block.removeAttribute('data-wrap')
      wrapBtn.setAttribute('aria-pressed', String(next))
      wrapBtn.setAttribute('aria-label', next ? 'Disable word wrap' : 'Enable word wrap')
      scheduleBuild()
    })
    actions.appendChild(wrapBtn)
    if (copyBtn) actions.appendChild(copyBtn)
    head.appendChild(actions)
  })

  /* Copy buttons for code blocks */
  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    var timer = 0
    btn.addEventListener('click', function () {
      var block = btn.closest('.code-block')
      var code = block ? block.querySelector('pre code') : null
      if (!code) return
      var text = code.textContent
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          clearTimeout(timer)
          btn.textContent = 'Copied'
          btn.setAttribute('data-copied', 'true')
          timer = setTimeout(function () {
            btn.textContent = 'Copy'
            btn.removeAttribute('data-copied')
          }, 1400)
        }).catch(function () {
          btn.textContent = 'Select'
        })
      }
    })
  })

  /* Interactive blueprint steppers (data-stepper plates) */
  document.querySelectorAll('[data-stepper]').forEach(function (plate) {
    var steps = [].slice.call(plate.querySelectorAll('[data-step]'))
    var noteEl = plate.querySelector('[data-step-note]')
    var bar = plate.querySelector('.plate-bar')
    var actions = plate.querySelector('.plate-actions')
    var prevBtn = plate.querySelector('[data-step-prev]')
    var nextBtn = plate.querySelector('[data-step-next]')
    var modeBtns = [].slice.call(plate.querySelectorAll('[data-step-jump]'))
    if (!steps.length) return
    var idx = -1
    var statusEl = null

    plate.setAttribute('data-stepper-ready', 'true')
    if (noteEl) {
      noteEl.setAttribute('aria-live', 'polite')
      noteEl.setAttribute('aria-atomic', 'true')
    }
    if (bar && actions) {
      var controls = document.createElement('div')
      controls.className = 'plate-controls'
      statusEl = document.createElement('p')
      statusEl.className = 'plate-step-status'
      statusEl.setAttribute('aria-hidden', 'true')
      controls.appendChild(actions)
      controls.appendChild(statusEl)
      bar.insertBefore(controls, bar.firstChild)
    }

    function render(nextIdx) {
      var target = (nextIdx + steps.length) % steps.length
      if (target === idx) return
      idx = target

      steps.forEach(function (s, i) {
        s.style.display = i === idx ? '' : 'none'
      })

      if (statusEl) {
        statusEl.textContent = 'Step ' + (idx + 1) + ' of ' + steps.length
      }
      if (noteEl) {
        noteEl.textContent = steps[idx].getAttribute('data-note') || ''
        scheduleBuild()
      }
      modeBtns.forEach(function (b, i) {
        b.setAttribute('aria-pressed', i === idx ? 'true' : 'false')
      })
    }

    if (prevBtn) prevBtn.addEventListener('click', function () { render(idx - 1) })
    if (nextBtn) nextBtn.addEventListener('click', function () { render(idx + 1) })
    modeBtns.forEach(function (b, i) {
      b.addEventListener('click', function () { render(i) })
      b.addEventListener('keydown', function (e) {
        var next = -1
        if (e.key === 'ArrowRight') next = Math.min(steps.length - 1, i + 1)
        else if (e.key === 'ArrowLeft') next = Math.max(0, i - 1)
        else if (e.key === 'Home') next = 0
        else if (e.key === 'End') next = steps.length - 1
        if (next >= 0 && next !== i) {
          e.preventDefault()
          render(next)
          modeBtns[next].focus()
        }
      })
    })
    render(0)
  })

  /* Table of Contents LIST / GRID view toggle (notes/index.html) */
  var tocList = document.getElementById('toc-list')
  var tocGrid = document.getElementById('toc-grid')
  var viewBtns = [].slice.call(document.querySelectorAll('[data-toc-view]'))
  if (tocList && tocGrid && viewBtns.length) {
    function setTocView(mode, persist) {
      var isGrid = mode === 'grid'
      tocList.hidden = isGrid
      tocGrid.hidden = !isGrid
      viewBtns.forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.getAttribute('data-toc-view') === mode))
      })
      if (persist) storeSet(TOC_VIEW_KEY, mode)
      scheduleBuild()
    }
    viewBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        setTocView(b.getAttribute('data-toc-view'), true)
      })
    })
    setTocView(storeGet(TOC_VIEW_KEY) === 'grid' ? 'grid' : 'list', false)
  }

  /* Global A-Z Glossary live filter (notes/glossary.html) */
  var glossInput = document.getElementById('gloss-filter')
  var glossCount = document.getElementById('gloss-count')
  var glossEmpty = document.getElementById('gloss-empty')
  if (glossInput) {
    var groups = [].slice.call(document.querySelectorAll('[data-letter-group]'))
    var totalEntries = document.querySelectorAll('[data-gloss-entry]').length

    function filterGlossary() {
      var q = glossInput.value.trim().toLowerCase()
      var shown = 0
      groups.forEach(function (group) {
        var entries = [].slice.call(group.querySelectorAll('[data-gloss-entry]'))
        var groupVisible = 0
        entries.forEach(function (row) {
          var hay = (row.textContent || '').toLowerCase()
          var match = !q || hay.indexOf(q) !== -1
          row.style.display = match ? '' : 'none'
          if (match) {
            groupVisible++
            shown++
          }
        })
        group.style.display = groupVisible ? '' : 'none'
      })
      if (glossCount) {
        glossCount.textContent = shown + ' / ' + totalEntries + ' terms'
      }
      if (glossEmpty) {
        glossEmpty.hidden = shown > 0
      }
      build()
      paint()
    }

    glossInput.addEventListener('input', filterGlossary)
    filterGlossary()
  }
})()
