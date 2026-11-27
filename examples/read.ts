// Read-only: no wallet, no SOL.   npx tsx examples/read.ts
import { BOND_THRESHOLD_SOL, marketCapAt, openFeeBps } from '../src/index.js'
import { moss } from './_wallet.js'

// 1. the rules, as plain functions
console.log('fee at 0s, 30s, 60s:', [0, 30, 60].map((s) => `${openFeeBps(s) / 100}%`).join(', '))
console.log('market cap halfway to bond:', marketCapAt(0.5).toFixed(1), 'SOL of', BOND_THRESHOLD_SOL.toFixed(2), 'SOL raised')

// 2. is the on-chain config really what the docs say?
for (const c of await moss.verifyConfig()) console.log(c.ok ? 'ok  ' : 'DIFF', c.rule.padEnd(34), c.actual)

// 3. every coin on the config
for (const coin of await moss.getCoins()) console.log(`$${coin.ticker.padEnd(8)} ${coin.stage.padEnd(8)} ${coin.marketCapSol.toFixed(1).padStart(8)} SOL  ${coin.bondProgress.toFixed(1)}% to bond`)
