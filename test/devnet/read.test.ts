// Reads the real devnet launch config and coins. Needs network; sends nothing.
import { describe, expect, it } from 'vitest'
import { Connection } from '@solana/web3.js'
import { Moss } from '../../src/index.js'

const moss = new Moss({ connection: new Connection(process.env.RPC_URL ?? 'https://api.devnet.solana.com', 'confirmed'), cluster: 'devnet' })

describe('devnet', () => {
  it('the config account matches the rules the SDK ships', async () => {
    const checks = await moss.verifyConfig()
    expect(checks.filter((c) => !c.ok)).toEqual([])
    expect(checks.length).toBeGreaterThan(10)
  }, 60_000)
  it('lists coins and prices a buy', async () => {
    const coins = await moss.getCoins()
    expect(coins.length).toBeGreaterThan(0)
    const coin = coins.find((c) => c.stage === 'curve')!
    expect(await moss.isMossCoin(coin.mint)).toBe(true)
    const q = await moss.quote({ mint: coin.mint, side: 'buy', amount: 0.1 })
    expect(q.venue).toBe('curve')
    expect(q.amountOut).toBeGreaterThan(0)
    expect(q.minimumAmountOut).toBeLessThan(q.amountOut)
    expect(q.feeBps).toBeGreaterThanOrEqual(100)
    expect(q.fillsCurve).toBe(false)
  }, 60_000)
  it('says when a mint is not a moss coin', async () => {
    expect(await moss.isMossCoin('So11111111111111111111111111111111111111112')).toBe(false)
    await expect(moss.getCoin('So11111111111111111111111111111111111111112')).rejects.toMatchObject({ code: 'not_found' })
  }, 60_000)
})
