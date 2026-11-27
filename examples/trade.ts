// Quote, buy, then sell everything.   MINT=<mint> SOL=0.01 npx tsx examples/trade.ts
import { sendAndConfirmTransaction } from '@solana/web3.js'
import { connection, moss, wallet } from './_wallet.js'

const me = wallet()
const mint = process.env.MINT
if (!mint) throw new Error('set MINT to a moss coin')

const buy = await moss.buy({ mint, owner: me.publicKey, sol: Number(process.env.SOL ?? 0.01), slippageBps: 300 })
console.log(`buying on the ${buy.quote.venue}: ${buy.quote.amountIn} SOL -> about ${buy.quote.amountOut} tokens, fee ${buy.quote.feeBps / 100}%`)
console.log('bought:', await sendAndConfirmTransaction(connection, buy.transaction, [me]))

const sell = await moss.sell({ mint, owner: me.publicKey, all: true, slippageBps: 300 })
console.log(`selling ${sell.quote.amountIn} tokens -> about ${sell.quote.amountOut} SOL`)
console.log('sold:  ', await sendAndConfirmTransaction(connection, sell.transaction, [me]))
