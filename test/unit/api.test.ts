import { describe, expect, it } from 'vitest'
import { Connection } from '@solana/web3.js'
import { Moss, MossApi, MossError } from '../../src/index.js'

const fake = (handler: (url: string) => { status?: number; body: unknown }) => {
  const calls: string[] = []
  const f = (async (url: string) => { calls.push(url); const r = handler(url); return new Response(JSON.stringify(r.body), { status: r.status ?? 200 }) }) as unknown as typeof fetch
  return { f, calls }
}

describe('MossApi', () => {
  it('builds query strings and skips empty filters', async () => {
    const { f, calls } = fake(() => ({ body: { total: 0, coins: [] } }))
    await new MossApi({ baseUrl: 'https://x.test/', fetch: f }).coins({ stage: 'curve', sort: 'new', q: 'tiny ants', original: true, limit: 5 })
    expect(calls[0]).toBe('https://x.test/v1/coins?stage=curve&sort=new&q=tiny%20ants&original=true&limit=5')
    await new MossApi({ baseUrl: 'https://x.test', fetch: f }).coins({ original: false })
    expect(calls[1]).toBe('https://x.test/v1/coins')
  })
  it('turns API errors into MossError', async () => {
    const { f } = fake(() => ({ status: 404, body: { error: { code: 'not_found', message: 'no moss coin with that mint' } } }))
    const err = await new MossApi({ fetch: f }).coin('abc').catch((e) => e)
    expect(err).toBeInstanceOf(MossError)
    expect(err.code).toBe('not_found')
    expect(err.status).toBe(404)
    expect(err.message).toBe('no moss coin with that mint')
  })
  it('pages through every coin', async () => {
    const all = Array.from({ length: 450 }, (_, i) => ({ mint: `m${i}` }))
    const { f, calls } = fake((url) => { const o = Number(new URL(url).searchParams.get('offset') ?? 0); return { body: { total: all.length, coins: all.slice(o, o + 200) } } })
    const seen: string[] = []
    for await (const c of new MossApi({ fetch: f }).allCoins()) seen.push(c.mint)
    expect(seen).toHaveLength(450)
    expect(calls).toHaveLength(3)
  })
})

describe('Moss', () => {
  const connection = new Connection('http://127.0.0.1:1')
  it('knows the devnet config', () => expect(new Moss({ connection, cluster: 'devnet' }).config.toBase58()).toBe('8tFn5PnDvoFdLWA8tvY1tG36dqNESDJNZCex2noqtH9r'))
  it('says so when a cluster has no built-in config', () => expect(() => new Moss({ connection, cluster: 'mainnet' })).toThrowError(/Moss\.connect/))
  it('reads the config from the API', async () => {
    const { f } = fake(() => ({ body: { network: 'devnet', live: true, config: '8tFn5PnDvoFdLWA8tvY1tG36dqNESDJNZCex2noqtH9r' } }))
    const moss = await Moss.connect(connection, { api: new MossApi({ fetch: f }) })
    expect(moss.cluster).toBe('devnet')
  })
  it('refuses a bad launch before building anything', async () => {
    const moss = new Moss({ connection, cluster: 'devnet' })
    await expect(moss.launch({ creator: moss.config, name: 'x'.repeat(40), symbol: 'X', uri: 'https://e.com/x.json' })).rejects.toMatchObject({ code: 'invalid_launch' })
    await expect(moss.quote({ mint: moss.config, side: 'buy', amount: 0 })).rejects.toMatchObject({ code: 'invalid_amount' })
  })
})
