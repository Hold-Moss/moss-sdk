import { MossError } from './errors.js'

/** The off-chain metadata file a coin's mint points to. Host it anywhere that serves https. */
export interface CoinMetadata {
  name: string
  symbol: string
  description: string
  image: string
}

const bytes = (s: string) => new TextEncoder().encode(s).length
/** Limits of the on-chain token metadata. */
export const LIMITS = { nameBytes: 32, symbolBytes: 10, uriBytes: 200 } as const

/**
 * Checks what a launch writes on-chain. None of it can be edited afterwards, so this throws before you sign.
 * @throws MossError with code `invalid_launch`
 */
export function validateLaunch(input: { name: string; symbol: string; uri: string }): void {
  const name = input.name.trim(), symbol = input.symbol.trim()
  const fail = (m: string) => { throw new MossError('invalid_launch', m) }
  if (!name) fail('name is empty')
  if (bytes(name) > LIMITS.nameBytes) fail(`name is ${bytes(name)} bytes; the limit is ${LIMITS.nameBytes}`)
  if (!symbol) fail('symbol is empty')
  if (symbol.startsWith('$')) fail('symbol must not start with $')
  if (bytes(symbol) > LIMITS.symbolBytes) fail(`symbol is ${bytes(symbol)} bytes; the limit is ${LIMITS.symbolBytes}`)
  if (!/^https:\/\//.test(input.uri)) fail('uri must be an https link to the metadata file')
  if (bytes(input.uri) > LIMITS.uriBytes) fail(`uri is ${bytes(input.uri)} bytes; the limit is ${LIMITS.uriBytes}`)
}

/** Builds the JSON for a coin's metadata file. Upload the result and pass its link as `uri` when you launch. */
export function buildMetadata(input: { name: string; symbol: string; description?: string; image: string }): CoinMetadata {
  if (!/^https:\/\//.test(input.image)) throw new MossError('invalid_launch', 'image must be an https link')
  return { name: input.name.trim(), symbol: input.symbol.trim().toUpperCase(), description: (input.description ?? '').trim(), image: input.image }
}
