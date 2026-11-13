/**
 * The moss launch rules. These are the numbers the on-chain launch config was built from, so they are
 * the same for every coin. `Moss.verifyConfig()` checks them against the config account itself.
 */
export const RULES = {
  /** Fixed supply of every coin, in whole tokens. There is no mint authority. */
  totalSupply: 1_000_000_000,
  decimals: 6,
  /** Market cap a coin opens at, in SOL. */
  initialMarketCapSol: 30,
  /** Market cap at which the bonding curve is full, in SOL. */
  bondMarketCapSol: 420,
  /** Trade fee in a coin's first second, in basis points. */
  openFeeStartBps: 5000,
  /** Trade fee once the open is over, in basis points. */
  openFeeEndBps: 100,
  /** How long the fee takes to fall from start to end, in seconds. */
  openFeeSeconds: 60,
  openFeePeriods: 60,
  /** The dev's share of bonding-curve fees, in percent. */
  creatorCurveFeePercent: 0,
  /** Pool fee right after bond, in basis points. */
  shieldStartBps: 600,
  /** Pool fee once the shield is over, in basis points. */
  shieldEndBps: 100,
  shieldPeriods: 50,
  /** The shield is over when price reaches this multiple of the bond price. */
  shieldPriceMultiple: 4,
  /** ...or after this many seconds, whichever comes first. */
  shieldSeconds: 72 * 3600,
  /** Share of the locked pool's fees that goes to holders, in percent. */
  partnerLockedPercent: 80,
  /** Share of the locked pool's fees that goes to the dev, in percent. */
  creatorLockedPercent: 20,
} as const

export type Rules = typeof RULES

/** Meteora's Dynamic Bonding Curve program. Owns every coin's curve. */
export const BONDING_CURVE_PROGRAM = 'dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN'
/** Meteora's DAMM v2 program. Owns the locked pool a coin trades in after bond. */
export const POOL_PROGRAM = 'cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG'
export const LAMPORTS_PER_SOL = 1_000_000_000
/** Raw units in one token. */
export const TOKEN_UNIT = 10 ** RULES.decimals

export type Cluster = 'mainnet' | 'devnet'
/** The moss launch config on each cluster. A cluster missing here needs `config` passed to the client, or `Moss.connect()`. */
export const MOSS_CONFIG: Partial<Record<Cluster, string>> = {
  devnet: '8tFn5PnDvoFdLWA8tvY1tG36dqNESDJNZCex2noqtH9r',
}
export const API_URL = 'https://api.holdmoss.fun'
