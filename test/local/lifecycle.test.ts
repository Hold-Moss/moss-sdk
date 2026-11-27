// The whole life of a coin through the SDK: launch, trade on the curve, fill it, move to the pool, trade there.
// Runs against a local validator with Meteora's programs and the devnet moss config cloned in (see CONTRIBUTING.md):
//   MOSS_LOCAL_RPC=http://127.0.0.1:8899 npm run test:local
import { beforeAll, describe, expect, it } from 'vitest'
import { Connection, Keypair, LAMPORTS_PER_SOL, type PublicKey, sendAndConfirmTransaction } from '@solana/web3.js'
import { deriveDbcPoolAuthority } from '@meteora-ag/dynamic-bonding-curve-sdk'
import { BOND_THRESHOLD_SOL, Moss } from '../../src/index.js'

const rpc = process.env.MOSS_LOCAL_RPC
const run = rpc && /127\.0\.0\.1|localhost/.test(rpc) ? describe : describe.skip

run('a coin, start to finish', () => {
  const connection = new Connection(rpc!, 'confirmed')
  const moss = new Moss({ connection, cluster: 'devnet' })
  const dev = Keypair.generate(), alice = Keypair.generate(), whale = Keypair.generate()
  const drop = async (k: PublicKey, sol: number) => connection.confirmTransaction(await connection.requestAirdrop(k, sol * LAMPORTS_PER_SOL), 'confirmed')
  const sol = async (k: PublicKey) => (await connection.getBalance(k)) / LAMPORTS_PER_SOL
  let mint: string

  beforeAll(async () => {
    await Promise.all([drop(dev.publicKey, 5), drop(alice.publicKey, 10), drop(whale.publicKey, 300), drop(deriveDbcPoolAuthority(), 2)])
  }, 60_000)

  it('launches', async () => {
    const before = await sol(dev.publicKey)
    const launch = await moss.launch({ creator: dev.publicKey, name: 'SDK Test', symbol: 'SDKT', uri: 'https://example.com/sdkt.json' })
    await sendAndConfirmTransaction(connection, launch.transaction, [dev, ...launch.signers])
    mint = launch.mint.publicKey.toBase58()
    const coin = await moss.getCoin(mint)
    expect(coin).toMatchObject({ name: 'SDK Test', ticker: 'SDKT', stage: 'curve', creator: dev.publicKey.toBase58(), poolAddress: null })
    expect(coin.marketCapSol).toBeCloseTo(30, 3)
    expect(coin.solToBond).toBeCloseTo(BOND_THRESHOLD_SOL, 3)
    expect(coin.tradeFeeBps).toBeGreaterThan(100) // still inside the first minute
    expect(before - (await sol(dev.publicKey))).toBeLessThan(0.03)
    expect(await moss.isMossCoin(mint)).toBe(true)
  }, 60_000)

  it('quotes and buys on the curve, and gets what was quoted', async () => {
    const { transaction, quote } = await moss.buy({ mint, owner: alice.publicKey, sol: 1 })
    expect(quote).toMatchObject({ venue: 'curve', side: 'buy', amountIn: 1, fillsCurve: false, refundSol: 0 })
    expect(quote.feeBps).toBeGreaterThan(100)
    await sendAndConfirmTransaction(connection, transaction, [alice])
    const got = await moss.balance(mint, alice.publicKey)
    expect(got).toBeGreaterThanOrEqual(quote.minimumAmountOut)
    expect(got).toBeGreaterThan(0)
    expect((await moss.getCoin(mint)).bondProgress).toBeGreaterThan(0)
  }, 60_000)

  it('sells part, then all', async () => {
    const held = await moss.balance(mint, alice.publicKey)
    const part = await moss.sell({ mint, owner: alice.publicKey, tokens: held / 4 })
    expect(part.quote.side).toBe('sell')
    const before = await sol(alice.publicKey)
    await sendAndConfirmTransaction(connection, part.transaction, [alice])
    expect((await sol(alice.publicKey)) - before).toBeGreaterThanOrEqual(part.quote.minimumAmountOut - 0.001)
    const rest = await moss.sell({ mint, owner: alice.publicKey, all: true })
    await sendAndConfirmTransaction(connection, rest.transaction, [alice])
    expect(await moss.balance(mint, alice.publicKey)).toBe(0)
    await expect(moss.sell({ mint, owner: alice.publicKey, all: true })).rejects.toMatchObject({ code: 'invalid_amount' })
  }, 60_000)

  it('a buy bigger than the curve fills it and keeps the change', async () => {
    const before = await sol(whale.publicKey)
    const { transaction, quote } = await moss.buy({ mint, owner: whale.publicKey, sol: 250 })
    expect(quote.fillsCurve).toBe(true)
    expect(quote.refundSol).toBeGreaterThan(0)
    expect(quote.amountIn + quote.refundSol).toBeCloseTo(250, 6)
    await sendAndConfirmTransaction(connection, transaction, [whale])
    // inside the first minute the fee is still falling, so by the time it lands the buy costs a little less than quoted
    const spent = before - (await sol(whale.publicKey))
    expect(spent).toBeLessThanOrEqual(quote.amountIn + 0.01)
    expect(spent).toBeGreaterThan(quote.amountIn * 0.9)
    const coin = await moss.getCoin(mint)
    expect(coin.stage).toBe('bonding')
    expect(coin.bondProgress).toBe(100)
    await expect(moss.quote({ mint, side: 'buy', amount: 1 })).rejects.toMatchObject({ code: 'bonding' })
  }, 60_000)

  it('moves to a locked pool', async () => {
    const m = await moss.migrate({ mint, payer: whale.publicKey })
    await sendAndConfirmTransaction(connection, m.transaction, [whale, ...m.signers])
    await expect(moss.migrate({ mint, payer: whale.publicKey })).rejects.toMatchObject({ code: 'invalid_launch' })
    const after = await moss.getCoin(mint)
    expect(after.stage).toBe('pool')
    expect(after.poolAddress).toBeTruthy()
    expect(after.marketCapSol).toBeGreaterThan(400)
    const positions = await moss.lockedPositions(mint)
    expect(positions).toHaveLength(2)
    expect(positions.every((p) => p.unlockedLiquidity === '0' && p.lockedLiquidity !== '0')).toBe(true)
    expect(positions.map((p) => p.owner).sort()).toEqual(['dev', 'holders'])
    const [h, d] = ['holders', 'dev'].map((o) => Number(positions.find((p) => p.owner === o)!.lockedLiquidity))
    expect(h / (h + d)).toBeCloseTo(0.8, 6)
  }, 60_000)

  it('trades in the pool with the same calls', async () => {
    const buy = await moss.buy({ mint, owner: alice.publicKey, sol: 2 })
    expect(buy.quote.venue).toBe('pool')
    expect(buy.quote.feeBps).toBeGreaterThanOrEqual(500) // the bond shield: about 6% right after bond
    await sendAndConfirmTransaction(connection, buy.transaction, [alice])
    const got = await moss.balance(mint, alice.publicKey)
    expect(got).toBeGreaterThanOrEqual(buy.quote.minimumAmountOut)
    const sell = await moss.sell({ mint, owner: alice.publicKey, all: true })
    expect(sell.quote.venue).toBe('pool')
    await sendAndConfirmTransaction(connection, sell.transaction, [alice])
    expect(await moss.balance(mint, alice.publicKey)).toBe(0)
  }, 60_000)
})
