// Web 客户端界面：官方 Web UI 以及 DSH Go 的「远程 → 网页界面」模式。
// 只在浏览器端运行；数据与操作通过宿主插件注册的 /api/dsh-go-adb-link/panel
// 精确 Fetch 路由获取（由 client-connection 鉴权，仅 owner Peer 可达）。
// 原生 DSH Go 的 ctx.inject(['dshGo']) 面板不受影响，两套界面共用同一套
// 状态读取与安全闸门逻辑。
window.__ModuleLoader__.load({
  id: '@zzchen/dsh-go-adb-link',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback } = React

    const API_ROUTE = 'api/dsh-go-adb-link/panel'

    const TEXT = {
      zh: {
        title: 'ADB 连接',
        open: '打开 ADB 连接面板',
        close: '关闭',
        loading: '正在读取状态…',
        working: '正在处理：',
        copyFailed: '复制失败，请手动复制',
        offline: '无法连接插件接口：',
        empty: '暂无数据',
      },
      en: {
        title: 'ADB link',
        open: 'Open ADB link panel',
        close: 'Close',
        loading: 'Loading status…',
        working: 'Working: ',
        copyFailed: 'Copy failed, copy manually',
        offline: 'Cannot reach the plugin endpoint: ',
        empty: 'No data',
      },
    }

    const locale = () => {
      try {
        return String(globalThis.navigator?.language ?? '').toLowerCase().startsWith('en') ? 'en' : 'zh'
      } catch {
        return 'zh'
      }
    }
    const text = () => TEXT[locale()]

    const TONE = {
      good: 'var(--dsw-alias-state-success-primary, #389e0d)',
      warn: 'var(--dsw-alias-state-warning-primary, #d48806)',
      bad: 'var(--dsw-alias-state-error-primary, #d4380d)',
      info: 'var(--dsw-alias-state-business-primary, #4b7bec)',
      muted: 'var(--dsw-alias-label-tertiary)',
    }
    const toneColor = (tone) => TONE[tone] || TONE.info

    const S = {
      dock: {
        display: 'inline-flex', alignItems: 'center', gap: '5px',
        padding: '2px 8px', borderRadius: '999px',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'transparent', color: 'var(--dsw-alias-label-secondary)',
        font: 'inherit', fontSize: '12px', lineHeight: '18px',
        cursor: 'pointer', maxWidth: '100%', minWidth: 0,
      },
      dot: { width: '6px', height: '6px', borderRadius: '50%', flex: '0 0 auto' },
      dockText: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      modalBackdrop: {
        position: 'fixed', inset: '0', zIndex: 1000,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '20px', background: 'var(--dsw-alias-bg-mask-1)',
      },
      modalPanel: {
        width: 'min(440px, 100%)', boxSizing: 'border-box',
        maxHeight: 'min(78vh, 680px)', overflowY: 'auto',
        padding: '16px', borderRadius: '14px',
        background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)',
        border: 0, boxShadow: 'var(--dsw-elevation-panel)',
        display: 'flex', flexDirection: 'column', gap: '10px',
      },
      header: {
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: '8px', minWidth: 0,
      },
      headerTitle: { margin: 0, fontSize: '14px', fontWeight: 600 },
      closeBtn: {
        border: 0, background: 'transparent', color: 'var(--dsw-alias-label-tertiary)',
        fontSize: '20px', lineHeight: 1, cursor: 'pointer', padding: '0 4px', borderRadius: '6px',
      },
      view: { display: 'flex', flexDirection: 'column', gap: '10px', minWidth: 0 },
      callout: {
        padding: '7px 10px', borderRadius: '8px', fontSize: '12.5px',
        lineHeight: 1.5, color: 'var(--dsw-alias-label-secondary)',
        background: 'var(--dsw-alias-bg-layer-1)',
        borderLeft: '3px solid var(--dsw-alias-state-business-primary, #4b7bec)',
      },
      kv: { display: 'flex', flexDirection: 'column', gap: '4px', padding: '2px 0' },
      kvRow: {
        display: 'grid', gridTemplateColumns: '72px minmax(0, 1fr)',
        gap: '8px', fontSize: '12.5px', lineHeight: 1.5, alignItems: 'baseline',
      },
      kvLabel: { color: 'var(--dsw-alias-label-tertiary)' },
      kvValue: { color: 'var(--dsw-alias-label-primary)', wordBreak: 'break-all' },
      actionsRow: { display: 'flex', flexWrap: 'wrap', gap: '6px' },
      btnPrimary: {
        font: 'inherit', fontSize: '12px', padding: '5px 11px', borderRadius: '8px',
        border: '1px solid transparent', cursor: 'pointer',
        background: 'var(--dsw-alias-state-business-primary, #4b7bec)', color: '#fff',
      },
      btnSecondary: {
        font: 'inherit', fontSize: '12px', padding: '5px 11px', borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l2)', cursor: 'pointer',
        background: 'transparent', color: 'var(--dsw-alias-label-primary)',
      },
      text: {
        margin: 0, fontSize: '12px', lineHeight: 1.55,
        color: 'var(--dsw-alias-label-tertiary)', whiteSpace: 'pre-wrap', wordBreak: 'break-all',
      },
      error: {
        fontSize: '12px', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-all',
        color: 'var(--dsw-alias-state-error-primary, #d4380d)',
      },
      toast: {
        padding: '6px 10px', borderRadius: '8px', fontSize: '12px', lineHeight: 1.5,
        background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
        borderLeft: '3px solid var(--dsw-alias-state-success-primary, #389e0d)',
        wordBreak: 'break-all',
      },
      busy: { fontSize: '12px', color: 'var(--dsw-alias-state-business-primary, #4b7bec)' },
      loading: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' },
    }

    // 面板状态存放在模块级 store 里：composer dock 上的状态条与 shell.overlay
    // 上的弹窗都需要读取它。多个会话切换时状态条会重新挂载，store 保持最近结果。
    const store = (() => {
      let state = {
        open: false, view: null, data: null, strip: null,
        busy: null, busyLabel: null, toast: null, error: null, loaded: false,
      }
      const listeners = new Set()
      const emit = () => {
        for (const listener of [...listeners]) {
          try { listener() } catch {}
        }
      }
      return {
        get: () => state,
        set(patch) {
          const next = typeof patch === 'function' ? patch(state) : { ...state, ...patch }
          if (next === state) return
          state = next
          emit()
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    })()

    let toastTimer = null
    function showToast(message) {
      clearTimeout(toastTimer)
      store.set((state) => ({ ...state, toast: message }))
      toastTimer = setTimeout(() => {
        toastTimer = null
        store.set((state) => ({ ...state, toast: null }))
      }, 4500)
      toastTimer.unref?.()
    }

    async function callPanel(action, signal) {
      const url = new URL(API_ROUTE, document.baseURI)
      const carrier = globalThis.__DSH_TRANSPORT__?.fetch
      const init = {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, locale: locale() }),
        signal,
      }
      const response = carrier === undefined
        ? await fetch(url.href, init)
        : await carrier(url.href, init)
      if (!response.ok) {
        let detail = ''
        try { detail = await response.text() } catch {}
        throw new Error(`HTTP ${response.status}${detail ? ' — ' + detail.slice(0, 160) : ''}`)
      }
      const body = await response.json()
      if (body === null || typeof body !== 'object' || body.ok !== true) {
        throw new Error(typeof body?.error === 'string' ? body.error : 'invalid response')
      }
      return body
    }

    function applyResponse(response, withToast) {
      const next = { loaded: true, error: null }
      if (response.strip) next.strip = response.strip
      if (response.view) next.view = response.view
      if (response.data) next.data = response.data
      store.set((state) => ({ ...state, ...next }))
      if (withToast && typeof response.toast === 'string' && response.toast !== '') {
        showToast(response.toast)
      }
    }

    async function refresh(silent) {
      try {
        const response = await callPanel('state')
        applyResponse(response, false)
      } catch (error) {
        if (!silent) {
          store.set((state) => ({ ...state, loaded: true, error: String(error?.message ?? error) }))
        }
      }
    }

    async function copyText(value) {
      try {
        if (globalThis.navigator?.clipboard?.writeText) {
          await globalThis.navigator.clipboard.writeText(value)
          return true
        }
      } catch {}
      try {
        const area = document.createElement('textarea')
        area.value = value
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.top = '-1000px'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const ok = typeof document.execCommand === 'function' && document.execCommand('copy')
        area.remove()
        return ok === true
      } catch {
        return false
      }
    }

    async function runActionInternal(action, label) {
      if (store.get().busy !== null) return
      store.set((state) => ({
        ...state, busy: action, busyLabel: label || action, error: null, toast: null,
      }))
      try {
        const response = await callPanel(action)
        let copied = true
        if (action === 'copy' && typeof response.copy === 'string' && response.copy !== '') {
          copied = await copyText(response.copy)
        }
        applyResponse(response, copied)
        if (action === 'copy' && !copied) showToast(text().copyFailed)
      } catch (error) {
        store.set((state) => ({ ...state, error: String(error?.message ?? error) }))
      } finally {
        store.set((state) => ({ ...state, busy: null, busyLabel: null }))
      }
    }

    function resolveField(value, data) {
      if (value !== null && typeof value === 'object' && typeof value.$ === 'string' && value.$.startsWith('data.')) {
        const resolved = data ? data[value.$.slice(5)] : undefined
        return resolved === undefined || resolved === null ? '' : String(resolved)
      }
      return value === undefined || value === null ? '' : String(value)
    }

    function renderView(node, data, busy, runAction, key) {
      if (node === null || typeof node !== 'object') return null
      const field = (value) => resolveField(value, data)
      switch (node.type) {
        case 'stack': {
          const children = Array.isArray(node.children) ? node.children : []
          return h('div', { key, style: S.view },
            ...children.map((child, index) => renderView(child, data, busy, runAction, `node-${index}`)))
        }
        case 'callout':
          return h('div', {
            key,
            style: { ...S.callout, borderLeftColor: toneColor(field(node.tone)) },
          }, field(node.text))
        case 'keyValue': {
          const items = Array.isArray(node.items) ? node.items : []
          return h('div', { key, style: S.kv },
            ...items.map((item, index) => h('div', { key: `kv-${index}`, style: S.kvRow },
              h('span', { style: S.kvLabel }, field(Array.isArray(item) ? item[0] : '')),
              h('span', { style: S.kvValue }, field(Array.isArray(item) ? item[1] : '')))))
        }
        case 'actions': {
          const items = Array.isArray(node.items) ? node.items : []
          return h('div', { key, style: S.actionsRow },
            ...items.map((item, index) => h('button', {
              key: `action-${index}`,
              type: 'button',
              disabled: busy !== null,
              style: {
                ...(item.style === 'primary' ? S.btnPrimary : S.btnSecondary),
                opacity: busy !== null && busy === item.action ? 0.55 : 1,
              },
              onClick: () => runAction(item.action, typeof item.label === 'string' ? item.label : ''),
            }, typeof item.label === 'string' ? item.label : '')))
        }
        case 'text':
          return h('div', {
            key,
            style: { ...S.text, color: field(node.tone) === 'muted' ? 'var(--dsw-alias-label-tertiary)' : toneColor(field(node.tone)) },
          }, field(node.text))
        default:
          return null
      }
    }

    function useStore() {
      const [state, setState] = useState(() => store.get())
      useEffect(() => {
        setState(store.get())
        return store.subscribe(() => setState(store.get()))
      }, [])
      return state
    }

    /** 输入框上方状态条：显示当前 ADB 连接状态，点击打开面板。 */
    function AdbDock() {
      const state = useStore()
      useEffect(() => {
        refresh(false)
        const timer = setInterval(() => {
          if (store.get().busy === null) refresh(true)
        }, 12000)
        return () => clearInterval(timer)
      }, [])
      const strip = state.strip
      const tone = strip ? strip.tone : 'muted'
      const label = strip && typeof strip.text === 'string' && strip.text !== ''
        ? strip.text
        : (locale() === 'en' ? 'ADB' : 'ADB')
      return h('button', {
        type: 'button',
        style: S.dock,
        title: text().open,
        'aria-haspopup': 'dialog',
        'aria-expanded': state.open ? 'true' : 'false',
        onClick: () => store.set({ open: true }),
      },
        h('span', { style: { ...S.dot, background: toneColor(tone) } }),
        h('span', { style: S.dockText }, label))
    }

    /** 面板浮层：挂在 shell.overlay 根级插槽，居中显示。 */
    function AdbPanel() {
      const state = useStore()
      const open = state.open
      useEffect(() => {
        if (!open) return undefined
        refresh(false)
        const timer = setInterval(() => {
          if (store.get().busy === null) refresh(true)
        }, 6000)
        const onKey = (event) => {
          if (event.key === 'Escape') store.set({ open: false })
        }
        document.addEventListener('keydown', onKey)
        return () => {
          clearInterval(timer)
          document.removeEventListener('keydown', onKey)
        }
      }, [open])
      const runAction = useCallback((action, label) => {
        void runActionInternal(action, label)
      }, [])
      if (!open) return null
      const t = text()
      const busy = state.busy
      const children = [
        h('div', { key: 'header', style: S.header },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 } },
            h('span', {
              style: {
                ...S.dot,
                background: toneColor(state.strip ? state.strip.tone : 'muted'),
              },
            }),
            h('h2', { style: S.headerTitle }, t.title)),
          h('button', {
            type: 'button',
            style: S.closeBtn,
            'aria-label': t.close,
            title: t.close,
            onClick: () => store.set({ open: false }),
          }, '×')),
      ]
      if (state.error) children.push(h('div', { key: 'error', style: S.error }, t.offline + state.error))
      if (state.toast) children.push(h('div', { key: 'toast', style: S.toast }, state.toast))
      if (busy !== null) {
        children.push(h('div', { key: 'busy', style: S.busy }, t.working + (state.busyLabel || busy)))
      }
      if (state.view) {
        children.push(renderView(state.view, state.data || {}, busy, runAction, 'view'))
      } else if (!state.loaded) {
        children.push(h('div', { key: 'loading', style: S.loading }, t.loading))
      } else if (!state.error) {
        children.push(h('div', { key: 'empty', style: S.loading }, t.empty))
      }
      return h('div', {
        style: S.modalBackdrop,
        onClick: (event) => {
          if (event.target === event.currentTarget) store.set({ open: false })
        },
      }, h('div', {
        style: S.modalPanel,
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t.title,
      }, ...children))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'adb-link-web-dock',
          order: 30,
        }, AdbDock))
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'adb-link-web-panel',
          order: 90,
        }, AdbPanel))
      },
    }
  },
})
