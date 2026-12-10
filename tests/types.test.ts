import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  decodeWindowsPtyArg,
  encodeWindowsPtyArg,
  extractPlaceholderKeys,
  fillCommand,
  windowsPtyInfo
} from '../src/shared/types.ts'

describe('windowsPtyInfo', () => {
  it('derives the backend from the Windows build', () => {
    assert.deepEqual(windowsPtyInfo('win32', '10.0.19045'), { backend: 'conpty', buildNumber: 19045 })
    assert.deepEqual(windowsPtyInfo('win32', '10.0.17763'), { backend: 'winpty', buildNumber: 17763 })
  })
  it('falls back to the first ConPTY build when unparseable', () => {
    assert.deepEqual(windowsPtyInfo('win32', 'garbage'), { backend: 'conpty', buildNumber: 18309 })
  })
  it('is undefined off Windows', () => {
    assert.equal(windowsPtyInfo('darwin', '23.1.0'), undefined)
  })
})

describe('Windows pty argv flag', () => {
  it('round-trips', () => {
    const info = { backend: 'conpty' as const, buildNumber: 22631 }
    assert.deepEqual(decodeWindowsPtyArg(['electron', encodeWindowsPtyArg(info)]), info)
  })
  it('rejects absent or malformed flags', () => {
    assert.equal(decodeWindowsPtyArg(['electron']), undefined)
    assert.equal(decodeWindowsPtyArg(['--grimoire-windows-pty=foo:1']), undefined)
    assert.equal(decodeWindowsPtyArg(['--grimoire-windows-pty=conpty:-5']), undefined)
  })
})

describe('placeholders', () => {
  it('extracts keys in order, once', () => {
    assert.deepEqual(extractPlaceholderKeys('ssh {{user}}@{{ host }} -l {{user}}'), ['user', 'host'])
  })
  it('fills known keys and leaves unknown ones', () => {
    assert.equal(fillCommand('ping {{host}} {{n}}', { host: '10.0.0.1' }), 'ping 10.0.0.1 {{n}}')
  })
})
