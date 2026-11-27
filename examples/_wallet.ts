// Shared by the examples: a devnet connection and the keypair that signs.
//   KEYPAIR=~/.config/solana/id.json RPC_URL=https://api.devnet.solana.com npx tsx examples/launch.ts
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Connection, Keypair } from '@solana/web3.js'
import { Moss } from '../src/index.js'

export const connection = new Connection(process.env.RPC_URL ?? 'https://api.devnet.solana.com', 'confirmed')
export const moss = new Moss({ connection, cluster: 'devnet' })
export const wallet = () => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync((process.env.KEYPAIR ?? path.join(os.homedir(), '.config/solana/id.json')).replace(/^~/, os.homedir()), 'utf8'))))
