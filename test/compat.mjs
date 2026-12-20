// 原生确认、Web 面板路由与客户端注册的离线测试（不依赖真实 adbd）。
import assert from 'node:assert/strict'
import { __test } from '../lib/index.js'
import { loadState, saveState, resetStateCache } from '../lib/state.js'

let failures = 0
async function check(label, fn) {
  try {
    await fn()
    console.log(`ok   ${label}`)
  } catch (error) {
    failures++
    console.log(`FAIL ${label} — ${error?.message ?? error}`)
  }
}

function reset() {
  __test.resetRuntime()
  saveState({ alwaysAllowConfirm: false, port: null, addr: '', authorized: false, auto: true, lastError: '' })
  resetStateCache()
}

const LABELS = ['允许一次', '本次会话中始终允许', '始终允许', '拒绝']

function fakeCtx(answer, { withService = true, throwError } = {}) {
  const state = { requests: [] }
  const ctx = {
    get(name) {
      if (name !== 'userQuestions' || !withService) return undefined
      return {
        async ask(request) {
          state.requests.push(request)
          if (throwError) throw throwError
          if (answer && typeof answer === 'function') return answer(request)
          return { answers: [{ id: 'adb-link-confirm', selected: [answer] }] }
        },
      }
    },
  }
  return { ctx, state }
}

await check('native confirm asks four options', async () => {
  reset()
  const { ctx, state } = fakeCtx('允许一次')
  const exec = { agent: { id: 'agent-1' }, callId: 'call-1', signal: new AbortController().signal }
  const result = await __test.askNativeConfirmation(ctx, exec, 'adb install /sdcard/x.apk')
  assert.equal(result, 'allowed')
  assert.equal(state.requests.length, 1)
  assert.deepEqual(state.requests[0].questions[0].options.map((item) => item.label), LABELS)
})

await check('native confirm maps each option', async () => {
  const exec = { agent: { id: 'agent-1' }, callId: 'call-1' }
  for (const [label, expected] of [['允许一次', 'allowed'], ['本次会话中始终允许', 'session'], ['始终允许', 'always'], ['拒绝', 'rejected']]) {
    const { ctx } = fakeCtx(label)
    assert.equal(await __test.askNativeConfirmation(ctx, exec, 'adb install x'), expected)
  }
})

await check('native confirm rejects malformed answers', async () => {
  const exec = { agent: { id: 'agent-1' }, callId: 'call-1' }
  const cases = [
    { answers: [] },
    { answers: [{ id: 'other', selected: ['允许一次'] }] },
    { answers: [{ id: 'adb-link-confirm', selected: ['允许一次'], custom: 'write' }] },
    { answers: [{ id: 'adb-link-confirm', selected: ['允许一次', '拒绝'] }] },
    { answers: [{ id: 'adb-link-confirm', selected: [] }] },
  ]
  for (const reply of cases) {
    const { ctx } = fakeCtx(() => reply)
    assert.equal(await __test.askNativeConfirmation(ctx, exec, 'adb install x'), 'rejected')
  }
})

await check('native confirm error and fallback mapping', async () => {
  const exec = { agent: { id: 'agent-1' }, callId: 'call-1', signal: new AbortController().signal }
  const cancelled = Object.assign(new Error('cancelled'), { code: 'ASK_CANCELLED' })
  const aborted = Object.assign(new Error('aborted'), { code: 'ASK_ABORTED' })
  assert.equal(await __test.askNativeConfirmation(fakeCtx(null, { throwError: cancelled }).ctx, exec, 'x'), 'rejected')
  assert.equal(await __test.askNativeConfirmation(fakeCtx(null, { throwError: aborted }).ctx, exec, 'x'), 'cancelled')
  assert.equal(await __test.askNativeConfirmation(fakeCtx(null, { throwError: new Error('web') }).ctx, exec, 'x'), 'fallback')
  assert.equal(await __test.askNativeConfirmation(fakeCtx(null, { withService: false }).ctx, exec, 'x'), 'fallback')
  assert.equal(await __test.askNativeConfirmation(fakeCtx('允许一次').ctx, {}, 'x'), 'fallback')
})

const execFor = (args, extra = {}) => ({
  name: 'adb',
  arguments: { args },
  agent: { id: 'agent-1' },
  callId: 'call-1',
  signal: new AbortController().signal,
  ...extra,
})

await check('pre-execute allows read-only without asking', async () => {
  reset()
  const { ctx, state } = fakeCtx('允许一次')
  let nextCalls = 0
  const result = await __test.preExecuteAdb(ctx, execFor(['devices']), () => { nextCalls++; return 'next' })
  assert.equal(result, 'next')
  assert.equal(nextCalls, 1)
  assert.equal(state.requests.length, 0)
})

await check('pre-execute allow once grants only the current call', async () => {
  reset()
  const { ctx } = fakeCtx('允许一次')
  let nextCalls = 0
  const result = await __test.preExecuteAdb(ctx, execFor(['install', '/sdcard/x.apk']), () => { nextCalls++; return 'next' })
  assert.equal(result, 'next')
  assert.equal(nextCalls, 1)
  assert.equal(__test.hasNativeGrant('call-1'), true)
  assert.equal(__test.hasNativeGrant('call-2'), false)
  assert.equal(__test.consumeNativeGrant('call-1'), true)
  assert.equal(__test.hasNativeGrant('call-1'), false)
})

await check('pre-execute session allow is scoped to the session', async () => {
  reset()
  const { ctx, state } = fakeCtx(() => ({ answers: [{ id: 'adb-link-confirm', selected: ['本次会话中始终允许'] }] }))
  const first = execFor(['install', '/sdcard/x.apk'], { agent: { id: 'other', session: { id: 'sess-A' } } })
  assert.equal(await __test.preExecuteAdb(ctx, first, () => 'next'), 'next')
  assert.equal(__test.hasStandingAllow({ id: 'other', session: { id: 'sess-A' } }), true)
  assert.equal(__test.hasStandingAllow({ id: 'other', session: { id: 'sess-B' } }), false)
  let nextCalls = 0
  assert.equal(await __test.preExecuteAdb(ctx, execFor(['settings', 'put', 'global', 'x', '1'], { agent: { id: 'other', session: { id: 'sess-A' } }, callId: 'call-2' }), () => { nextCalls++; return 'next' }), 'next')
  assert.equal(nextCalls, 1)
  assert.equal(state.requests.length, 1)
})

await check('pre-execute always allow persists until cleared', async () => {
  reset()
  const { ctx } = fakeCtx(() => ({ answers: [{ id: 'adb-link-confirm', selected: ['始终允许'] }] }))
  assert.equal(await __test.preExecuteAdb(ctx, execFor(['install', '/sdcard/x.apk']), () => 'next'), 'next')
  assert.equal(loadState().alwaysAllowConfirm, true)
  assert.equal(__test.hasStandingAllow({ id: 'agent-2' }), true)
  assert.equal(__test.hasAnyStandingAllow(), true)
  __test.clearAutoAllowHandler(undefined, { locale: 'zh' })
  assert.equal(loadState().alwaysAllowConfirm, false)
  assert.equal(__test.hasStandingAllow({ id: 'agent-2' }), false)
})

await check('pre-execute reject and cancel stop the call', async () => {
  reset()
  const { ctx } = fakeCtx('拒绝')
  let nextCalls = 0
  const denied = await __test.preExecuteAdb(ctx, execFor(['install', '/sdcard/x.apk']), () => { nextCalls++; return 'next' })
  assert.equal(denied.kind, 'deny')
  assert.match(denied.reason, /用户拒绝/)
  assert.equal(nextCalls, 0)
  const aborted = Object.assign(new Error('aborted'), { code: 'ASK_ABORTED' })
  const cancelledCtx = fakeCtx(null, { throwError: aborted }).ctx
  const cancelled = await __test.preExecuteAdb(cancelledCtx, execFor(['install', '/sdcard/x.apk']), () => 'next')
  assert.equal(cancelled.kind, 'cancel')
  assert.equal(nextCalls, 0)
})

await check('pre-execute falls back to panel pending without userQuestions', async () => {
  reset()
  const { ctx } = fakeCtx(null, { withService: false })
  const result = await __test.preExecuteAdb(ctx, execFor(['install', '/sdcard/x.apk']), () => 'next')
  assert.equal(result.kind, 'deny')
  assert.match(result.reason, /允许一次/)
  assert.ok(__test.runtimeState().pending)
})

await check('state sanitizes alwaysAllowConfirm', async () => {
  reset()
  assert.equal(loadState().alwaysAllowConfirm, false)
  saveState({ alwaysAllowConfirm: true })
  resetStateCache()
  assert.equal(loadState().alwaysAllowConfirm, true)
  saveState({ alwaysAllowConfirm: 'yes' })
  resetStateCache()
  assert.equal(loadState().alwaysAllowConfirm, false)
})

await check('buildView shows clear action only with standing allow', async () => {
  reset()
  assert.ok(!JSON.stringify(__test.buildView('zh')).includes('clearAutoAllow'))
  saveState({ alwaysAllowConfirm: true })
  const view = JSON.stringify(__test.buildView('zh'))
  assert.ok(view.includes('clearAutoAllow'))
  assert.ok(view.includes('"icon":"refresh"'))
})

await check('web panel rejects malformed requests', async () => {
  reset()
  const badJson = await __test.webPanelHandler(new Request('http://localhost/api/dsh-go-adb-link/panel', { method: 'POST', body: 'not-json' }))
  assert.equal(badJson.status, 400)
  assert.equal((await badJson.json()).error, 'invalid-json')
  const badPayload = await __test.webPanelHandler(new Request('http://localhost/api/dsh-go-adb-link/panel', { method: 'POST', body: '[]' }))
  assert.equal(badPayload.status, 400)
  assert.equal((await badPayload.json()).error, 'invalid-payload')
  const unknown = await __test.webPanelHandler(new Request('http://localhost/api/dsh-go-adb-link/panel', { method: 'POST', body: JSON.stringify({ action: 'nope' }) }))
  assert.equal(unknown.status, 400)
  assert.equal((await unknown.json()).error, 'unknown-action')
})

await check('web panel returns view/data/strip for state', async () => {
  reset()
  __test.seedSnapshot({
    kind: 'connected', port: 3455, serial: '127.0.0.1:3455', device: 'Pixel_7', adb: '/usr/bin/adb',
    at: Date.now(), auto: true, authorized: true, busy: null, lastError: '',
  })
  const response = await __test.webPanelHandler(new Request('http://localhost/api/dsh-go-adb-link/panel', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'state', locale: 'en' }),
  }))
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.ok, true)
  assert.equal(body.action, 'state')
  assert.equal(body.locale, 'en')
  assert.equal(body.data.port, '3455')
  assert.ok(body.strip.text.includes('3455'))
  assert.ok(JSON.stringify(body.view).includes('data.pendingNote'))
})

await check('web client module registers dock and overlay slots', async () => {
  let registered
  globalThis.window = { __ModuleLoader__: { load(definition) { registered = definition } } }
  await import('../lib/client.js?compat-test')
  assert.equal(registered.id, '@zzchen/dsh-go-adb-link')
  const React = { createElement: () => null, useState: () => [null, () => {}], useEffect: () => {}, useCallback: (fn) => fn }
  const mod = registered.factory((name) => {
    if (name === 'react') return React
    throw new Error(`unexpected require: ${name}`)
  })
  assert.deepEqual(mod.inject, ['slots'])
  const slots = []
  mod.apply({
    slots: {
      inject(slot, callback) { callback() },
      register(options) { slots.push(options); return () => {} },
    },
  })
  assert.deepEqual(slots.map((item) => item.name), ['conversation.composer.dock', 'shell.overlay'])
})

console.log(failures === 0 ? '\nall compat checks passed' : `\n${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
