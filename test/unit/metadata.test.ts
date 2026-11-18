import { describe, expect, it } from 'vitest'
import { MossError, buildMetadata, validateLaunch } from '../../src/index.js'

const ok = { name: 'Tiny Ants', symbol: 'ANTS', uri: 'https://example.com/ants.json' }
const code = (fn: () => void) => { try { fn() } catch (e) { return (e as MossError).code } return null }

describe('validateLaunch', () => {
  it('accepts a normal launch', () => expect(code(() => validateLaunch(ok))).toBeNull())
  it('rejects what the chain would reject', () => {
    expect(code(() => validateLaunch({ ...ok, name: '' }))).toBe('invalid_launch')
    expect(code(() => validateLaunch({ ...ok, name: 'x'.repeat(33) }))).toBe('invalid_launch')
    expect(code(() => validateLaunch({ ...ok, symbol: 'ELEVENCHARS' }))).toBe('invalid_launch')
    expect(code(() => validateLaunch({ ...ok, uri: `https://example.com/${'a'.repeat(200)}` }))).toBe('invalid_launch')
  })
  it('counts bytes, not characters', () => expect(code(() => validateLaunch({ ...ok, name: '苔'.repeat(11) }))).toBe('invalid_launch'))
  it('rejects a $ in the symbol and a non-https link', () => {
    expect(code(() => validateLaunch({ ...ok, symbol: '$ANTS' }))).toBe('invalid_launch')
    expect(code(() => validateLaunch({ ...ok, uri: 'http://example.com/a.json' }))).toBe('invalid_launch')
  })
})

it('builds a metadata file', () => {
  expect(buildMetadata({ name: ' Tiny Ants ', symbol: 'ants', image: 'https://example.com/a.png' })).toEqual({ name: 'Tiny Ants', symbol: 'ANTS', description: '', image: 'https://example.com/a.png' })
  expect(code(() => buildMetadata({ name: 'a', symbol: 'b', image: 'ipfs://x' }))).toBe('invalid_launch')
})
