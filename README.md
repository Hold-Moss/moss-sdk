<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.svg">
    <img src="assets/banner-light.svg" alt="moss sdk: launch, trade and read moss coins on Solana" width="100%">
  </picture>
</p>

<p align="center">
  <a href="https://holdmoss.fun/docs"><img alt="docs" src="https://img.shields.io/badge/docs-holdmoss.fun-0c9f52?style=flat-square"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-0c9f52?style=flat-square"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-0c9f52?style=flat-square">
  <img alt="ESM and CommonJS" src="https://img.shields.io/badge/ESM%20%2B%20CJS-typed-0c9f52?style=flat-square">
  <img alt="Solana" src="https://img.shields.io/badge/Solana-web3.js%201.x-0c9f52?style=flat-square">
</p>

<p align="center">
  <b><a href="#quick-start">Quick start</a></b> ·
  <b><a href="#launch-a-coin">Launch</a></b> ·
  <b><a href="#trade">Trade</a></b> ·
  <b><a href="#the-rules-as-functions">Rules</a></b> ·
  <b><a href="#after-bond">After bond</a></b> ·
  <b><a href="#api-client">API</a></b> ·
  <b><a href="#reference">Reference</a></b>
</p>

---

**moss** is a Solana launchpad where every coin gets the same rules, written into one on-chain config that nobody
can edit: sniping the open costs up to 50%, liquidity locks for good at bond, the dev earns nothing until the coin
has bonded, and the fees go back to holders.

This SDK is the whole thing in TypeScript. One client launches a coin, prices and builds trades on the curve and in
the pool, checks the rules against the chain, and reads holder payouts.

```ts
const { transaction, mint, signers } = await moss.launch({ creator, name: 'Tiny Ants', symbol: 'ANTS', uri })
const { transaction: buy, quote }    = await moss.buy({ mint: mint.publicKey, owner, sol: 0.5 })
```

## Install

```bash
npm install github:Hold-Moss/moss-sdk @solana/web3.js
```

Node 18 or newer. Ships ESM and CommonJS with full types. `@solana/web3.js` 1.x is a peer dependency.

## Quick start

```ts
import { Connection } from '@solana/web3.js'
import { Moss } from '@holdmoss/sdk'

const connection = new Connection('https://api.devnet.solana.com', 'confirmed')
const moss = new Moss({ connection, cluster: 'devnet' })

// every coin on moss, read straight from Solana
for (const coin of await moss.getCoins()) {
  console.log(`$${coin.ticker}`, coin.stage, `${coin.marketCapSol.toFixed(1)} SOL`, `${coin.bondProgress.toFixed(1)}% to bond`)
}

// price a 0.1 SOL buy right now, fee included
const quote = await moss.quote({ mint, side: 'buy', amount: 0.1 })
console.log(quote.amountOut, 'tokens for', quote.amountIn, 'SOL, fee', quote.feeBps / 100, '%')
```

The devnet launch config is built in. For any other network, let the SDK read the config address from the moss API,
or pass it yourself:

```ts
const moss = await Moss.connect(connection)             // asks api.holdmoss.fun which config is live
const moss = new Moss({ connection, config: '8tFn…H9r' }) // or name the config yourself
```

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/lifecycle-dark.svg">
    <img src="assets/lifecycle-light.svg" alt="Life of a coin: launch in one transaction, trade on the curve from a 30 to a 420 SOL market cap, bond at 88.58 SOL raised, then trade in a locked pool" width="100%">
  </picture>
</p>

## Launch a coin

A launch is one transaction. You choose the name, the ticker and the metadata file; the config decides everything
else, so there is nothing to misconfigure.

```ts
import { sendAndConfirmTransaction } from '@solana/web3.js'
import { buildMetadata } from '@holdmoss/sdk'

// 1. the metadata file. Upload this JSON anywhere that serves https, and keep it there:
//    the link is written on-chain and can never be changed.
const metadata = buildMetadata({ name: 'Tiny Ants', symbol: 'ANTS', description: 'Small, many, patient.', image: 'https://example.com/ants.png' })

// 2. the launch
const { transaction, mint, signers } = await moss.launch({
  creator: wallet.publicKey, // recorded as the dev; holds the dev's fee rights after bond
  name: 'Tiny Ants',
  symbol: 'ANTS',
  uri: 'https://example.com/ants.json',
})

const signature = await sendAndConfirmTransaction(connection, transaction, [wallet, ...signers])
console.log('live at', mint.publicKey.toBase58())
```

| | |
|---|---|
| **Cost** | about 0.025 SOL of account rent. moss charges no launch fee. |
| **Signers** | your wallet, and the new mint keypair in `signers`. The mint key has no power over the coin afterwards. |
| **Limits** | name up to 32 bytes, symbol up to 10 bytes, uri up to 200 bytes and `https`. `launch()` checks these before you sign. |
| **Opens** | the moment the transaction lands. No delay, no presale. |

Want the dev to buy in the same transaction? Add `firstBuySol: 0.5`. It is a trade like any other: it happens at
second 0, so it pays the full 50% open fee.

In a browser, sign with the mint first, then hand the transaction to the wallet:

```ts
transaction.feePayer = wallet.publicKey
transaction.recentBlockhash = (await connection.getLatestBlockhash()).blockhash
transaction.partialSign(...signers)
const signature = await wallet.sendTransaction(transaction, connection)
```

## Trade

`buy()` and `sell()` quote first, build the transaction, and hand you both. The same two calls work before and
after bond: the SDK sends the trade to the curve or to the locked pool, wherever the coin is.

```ts
const { transaction, quote } = await moss.buy({ mint, owner: wallet.publicKey, sol: 0.5, slippageBps: 100 })

quote.venue            // 'curve' or 'pool'
quote.amountOut        // tokens you should get
quote.minimumAmountOut // the least you will accept; the trade fails instead of filling below this
quote.feeBps           // what this trade pays, in basis points

await sendAndConfirmTransaction(connection, transaction, [wallet])

// sell an amount, or everything
await moss.sell({ mint, owner: wallet.publicKey, tokens: 1_000_000 })
await moss.sell({ mint, owner: wallet.publicKey, all: true })
```

**The last buy just works.** A curve holds a fixed amount of SOL, and a plain swap for more than what is left
fails. `buy()` always sends a partial fill, so the buy that fills the curve goes through and the SOL it could not
spend never leaves your wallet:

```ts
const { quote } = await moss.buy({ mint, owner, sol: 250 })
quote.fillsCurve // true: this buy bonds the coin
quote.amountIn   // what it will actually spend
quote.refundSol  // what stays with you
```

> **Quote close to sending.** In a coin's first minute the fee drops every second, so a quote a few seconds old is
> already stale. `buy()` and `sell()` quote at the moment you call them.

## The rules, as functions

Every number in the launch config is exported, along with the math, as plain functions with no network calls. Use
them for charts, bots and UIs.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/charts-dark.svg">
    <img src="assets/charts-light.svg" alt="Two charts: the open fee falling from 50% to 1% over 60 seconds, and the bonding curve rising from a 30 to a 420 SOL market cap as 88.58 SOL comes in, with 78.9% of supply sold on the curve" width="100%">
  </picture>
</p>

```ts
import { RULES, BOND_THRESHOLD_SOL, openFeeBps, marketCapAt, progressAt, solToBond, shieldFeeBps } from '@holdmoss/sdk'

openFeeBps(0)       // 5000  -> 50% in the first second
openFeeBps(30)      // 2550  -> 25.5% half a minute in
openFeeBps(60)      // 100   -> 1% from then on

marketCapAt(0)      // 30    SOL, where every coin opens
marketCapAt(1)      // 420   SOL, where the curve is full
progressAt(150)     // 0.45  how far along a 150 SOL market cap is
BOND_THRESHOLD_SOL  // 88.576623265, the SOL of buys that bonds a coin
solToBond(0.75)     // 22.14 SOL still to come

shieldFeeBps(1)     // 600   -> 6% pool fee right at bond
shieldFeeBps(4)     // 100   -> 1% once price is 4x the bond price
```

You do not have to take these on trust. `verifyConfig()` reads the launch config account and compares it with the
rules this package ships:

```ts
for (const check of await moss.verifyConfig()) console.log(check.ok ? 'ok' : 'DIFFERENT', check.rule, check.actual)
// ok  open fee starts at (bps)          5000
// ok  bond threshold (lamports)         885766
// ok  dev share of curve fees (%)       0
// ok  locked liquidity for holders (%)  80
// ok  mint and metadata authority       immutable
// ...
```

And `isMossCoin(mint)` tells you whether a coin was really created from that config, and so carries every rule.

## After bond

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/after-bond-dark.svg">
    <img src="assets/after-bond-light.svg" alt="After bond: the pool fee steps down from 6% to 1% as price climbs to four times the bond price, and fees split with holders getting 80% of pool fees and the dev 20%" width="100%">
  </picture>
</p>

When 88.58 SOL has come in, the curve closes and the coin moves into a Meteora DAMM v2 pool whose liquidity is
locked permanently. Nothing changes in your code: `getCoin()` reports `stage: 'pool'`, and `quote()`, `buy()` and
`sell()` trade against the pool.

```ts
const coin = await moss.getCoin(mint)
coin.stage       // 'curve' | 'bonding' | 'pool'
coin.poolAddress // the locked pool, once bonded

// proof of the lock: two positions, nothing unlocked
await moss.lockedPositions(mint)
// [ { owner: 'holders', lockedLiquidity: '6365…', unlockedLiquidity: '0' },
//   { owner: 'dev',     lockedLiquidity: '1591…', unlockedLiquidity: '0' } ]
```

Moving a full curve into its pool is one permissionless transaction. Meteora's keepers normally send it within
moments; `moss.migrate({ mint, payer })` builds it if you want to send it yourself.

## API client

`MossApi` is a typed client for the public REST API: read-only, no key, usable from a browser. It is the better
choice for long lists, search and holder payouts, which are not on-chain state.

```ts
import { MossApi } from '@holdmoss/sdk'

const api = new MossApi()

const { coins, total } = await api.coins({ stage: 'curve', sort: 'new', limit: 20 })
for await (const coin of api.allCoins({ original: true })) { /* every coin, page by page */ }

const fund = await api.fund()                 // what holders have been paid, per coin
const mine = await api.fundCoin(mint, wallet) // what one wallet received, and what it is still owed
```

Full reference with live examples: **[holdmoss.fun/docs/api](https://holdmoss.fun/docs/api)**.

## Reference

### `Moss`

| Method | Returns | What it does |
|---|---|---|
| `new Moss({ connection, cluster?, config? })` | `Moss` | A client for one network. |
| `Moss.connect(connection)` | `Promise<Moss>` | A client using the config the moss API reports. |
| `getCoin(mint)` | `Coin` | One coin: stage, price, market cap, bond progress, fee, addresses. |
| `getCoins()` | `Coin[]` | Every coin launched from the config. |
| `isMossCoin(mint)` | `boolean` | Whether a mint was created from the moss config. |
| `launch(params)` | `{ transaction, mint, signers }` | Builds the launch transaction. |
| `quote({ mint, side, amount, slippageBps? })` | `Quote` | Prices a trade on the curve or in the pool. |
| `buy({ mint, owner, sol, slippageBps? })` | `{ transaction, quote }` | Builds a buy. Fills the curve if the buy is bigger than what is left. |
| `sell({ mint, owner, tokens \| all, slippageBps? })` | `{ transaction, quote }` | Builds a sell. |
| `balance(mint, owner)` | `number` | Tokens a wallet holds. |
| `verifyConfig()` | `ConfigCheck[]` | Compares the on-chain config with the shipped rules. |
| `lockedPositions(mint)` | `LockedPosition[]` | The locked liquidity of a bonded coin. |
| `migrate({ mint, payer })` | `{ transaction, signers }` | Moves a full curve into its pool. |
| `.curve` / `.pool` | Meteora clients | The underlying SDKs, for anything not wrapped here. |

Amounts are plain numbers in whole units: SOL for SOL, tokens for tokens. Exact integer amounts are on
`quote.raw` as `BN`. Transactions come back unsigned, so they work with a keypair, a wallet adapter or a multisig.

### Errors

Everything the SDK throws on purpose is a `MossError` with a stable `code`:

| Code | When |
|---|---|
| `no_config` | No launch config is known for the network. Use `Moss.connect()` or pass `config`. |
| `not_found` | No coin with that mint. |
| `not_moss` | The coin exists but was not launched from the moss config. |
| `invalid_launch` | A name, symbol or uri the chain would reject. |
| `invalid_amount` | An amount that is zero, negative or too small. |
| `bonding` | The curve is full and the coin is moving to its pool. Retry in a moment. |
| `api` | The moss API answered with an error; `status` has the HTTP code. |

```ts
import { MossError } from '@holdmoss/sdk'

try { await moss.getCoin(mint) } catch (e) {
  if (e instanceof MossError && e.code === 'not_moss') console.log('not one of ours')
}
```

## Examples

Runnable scripts in [`examples/`](examples), set up for devnet:

```bash
npx tsx examples/read.ts                         # rules, config check, coin list. No wallet needed.
npx tsx examples/launch.ts                       # launch a coin with your Solana CLI keypair
MINT=<mint> SOL=0.01 npx tsx examples/trade.ts   # quote, buy, sell
```

## Tested against the chain

- **Unit tests** cover the fee and curve math, launch validation and the API client.
- **Devnet tests** read the real launch config and check it against the shipped rules, field by field.
- **A lifecycle test** runs a coin through everything on a local validator with Meteora's programs cloned in:
  launch, buy, sell, the buy that fills the curve, the move to the pool, the locked 80/20 positions, and trading in
  the pool.

See [CONTRIBUTING.md](CONTRIBUTING.md) to run them.

## Links

[Website](https://holdmoss.fun) · [Docs](https://holdmoss.fun/docs) · [API reference](https://holdmoss.fun/docs/api) · [Risk disclosure](https://holdmoss.fun/risks)

Coins launched on moss are speculative and can lose all their value. This SDK builds transactions; you decide what
to sign. MIT licensed.
