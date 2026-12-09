import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { restorableBounds } from '../src/main/windowBounds.ts'

const one = [{ x: 0, y: 0, width: 1920, height: 1040 }]
const two = [...one, { x: 1920, y: 0, width: 2560, height: 1400 }]

describe('restorableBounds', () => {
  it('uses the default size with nothing (or garbage) saved', () => {
    assert.deepEqual(restorableBounds({}, one), { width: 1280, height: 800 })
    assert.deepEqual(restorableBounds({ x: 1, y: 1, width: 50 }, one), { width: 1280, height: 800 })
  })
  it('restores a position that is on screen', () => {
    const saved = { x: 100, y: 80, width: 1000, height: 700 }
    assert.deepEqual(restorableBounds(saved, one), saved)
  })
  it('keeps the size but drops the position of an unplugged monitor', () => {
    const saved = { x: 2200, y: 100, width: 1200, height: 800 }
    assert.deepEqual(restorableBounds(saved, one), { width: 1200, height: 800 })
    assert.deepEqual(restorableBounds(saved, two), saved)
  })
  it('needs a grabbable strip of the title bar on screen', () => {
    assert.deepEqual(restorableBounds({ x: -850, y: 50, width: 1000, height: 600 }, one), {
      x: -850,
      y: 50,
      width: 1000,
      height: 600
    })
    assert.deepEqual(restorableBounds({ x: -950, y: 50, width: 1000, height: 600 }, one), {
      width: 1000,
      height: 600
    })
    assert.deepEqual(restorableBounds({ x: 100, y: -200, width: 1000, height: 600 }, one), {
      width: 1000,
      height: 600
    })
  })
  it('never opens larger than the biggest screen', () => {
    assert.deepEqual(restorableBounds({ x: 0, y: 0, width: 5000, height: 3000 }, one), {
      x: 0,
      y: 0,
      width: 1920,
      height: 1040
    })
  })
})
