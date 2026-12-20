import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from './settings.ts'

// Node 26 has a global localStorage that does not work without a backing file, so each test gets a fake one.
const store = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  },
})
beforeEach(() => store.clear())

const KEY = 'chess-tutor:settings'

test('loadSettings gives the defaults when nothing is stored', () => {
  assert.deepEqual(DEFAULT_SETTINGS, { depth: 'normal', hints: 'first' })
  assert.deepEqual(loadSettings(), DEFAULT_SETTINGS)
})

test('saveSettings stores under chess-tutor:settings and loadSettings reads it back', () => {
  saveSettings({ depth: 'deep', hints: 'answer' })
  assert.deepEqual(JSON.parse(store.get(KEY)!), { depth: 'deep', hints: 'answer' })
  assert.deepEqual(loadSettings(), { depth: 'deep', hints: 'answer' })
  saveSettings({ depth: 'short', hints: 'none' })
  assert.deepEqual(loadSettings(), { depth: 'short', hints: 'none' })
})

test('loadSettings falls back to the default for each missing or unknown value', () => {
  store.set(KEY, JSON.stringify({ depth: 'short' }))
  assert.deepEqual(loadSettings(), { depth: 'short', hints: 'first' })
  store.set(KEY, JSON.stringify({ hints: 'none' }))
  assert.deepEqual(loadSettings(), { depth: 'normal', hints: 'none' })
  store.set(KEY, JSON.stringify({ depth: 'huge', hints: 3 }))
  assert.deepEqual(loadSettings(), DEFAULT_SETTINGS)
  store.set(KEY, JSON.stringify({ depth: 'toString', hints: 'constructor' }))
  assert.deepEqual(loadSettings(), DEFAULT_SETTINGS)
  for (const raw of ['null', '[]', '"deep"', '7', 'not json']) {
    store.set(KEY, raw)
    assert.deepEqual(loadSettings(), DEFAULT_SETTINGS, raw)
  }
})

test('loadSettings returns a fresh object, so changing it does not change the defaults', () => {
  const s = loadSettings()
  s.depth = 'deep'
  assert.equal(DEFAULT_SETTINGS.depth, 'normal')
  assert.equal(loadSettings().depth, 'normal')
})

test('settings survive blocked storage: load gives defaults and save reports failure', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    },
  })
  try {
    assert.deepEqual(loadSettings(), DEFAULT_SETTINGS)
    assert.equal(saveSettings({ depth: 'deep', hints: 'none' }), false)
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, String(v)),
        removeItem: (k: string) => void store.delete(k),
      },
    })
  }
})
