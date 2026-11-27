// Launch a coin on devnet. Costs about 0.025 SOL of rent.
import { sendAndConfirmTransaction } from '@solana/web3.js'
import { connection, moss, wallet } from './_wallet.js'

const me = wallet()
const { transaction, mint, signers } = await moss.launch({
  creator: me.publicKey,
  name: process.env.NAME ?? 'Tiny Ants',
  symbol: process.env.SYMBOL ?? 'ANTS',
  uri: process.env.URI ?? 'https://example.com/ants.json', // the metadata file; see buildMetadata()
})

const signature = await sendAndConfirmTransaction(connection, transaction, [me, ...signers])
console.log('live:', mint.publicKey.toBase58())
console.log('tx:  ', signature)
console.log(await moss.getCoin(mint.publicKey))
