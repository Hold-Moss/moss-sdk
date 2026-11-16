// Pure functions of the launch rules. No network, no dependencies.
import { RULES } from './rules.js'

/** Trade fee on the bonding curve, in basis points, `elapsedSeconds` after a coin opened. */
export function openFeeBps(elapsedSeconds: number): number {
  const { openFeeStartBps: a, openFeeEndBps: b, openFeeSeconds: T, openFeePeriods: n } = RULES
  if (elapsedSeconds >= T) return b
  const period = Math.floor(Math.max(0, elapsedSeconds) / (T / n))
  return a - ((a - b) * period) / n
}

/** Seconds until the open fee reaches its floor. 0 once it has. */
export const openFeeSecondsLeft = (elapsedSeconds: number) => Math.max(0, RULES.openFeeSeconds - Math.max(0, elapsedSeconds))

const A = Math.sqrt(RULES.initialMarketCapSol)
const B = Math.sqrt(RULES.bondMarketCapSol)

/** Share of the supply sold on the curve (the rest is paired with the raised SOL in the pool). */
export const SUPPLY_SOLD_ON_CURVE = B / (A + B)
/** SOL of buys, net of fees, that fills the curve and bonds the coin. */
export const BOND_THRESHOLD_SOL = SUPPLY_SOLD_ON_CURVE * A * B

/**
 * Market cap in SOL when `progress` (0 to 1) of the bond threshold has been raised.
 * The curve is one constant-liquidity segment, so the square root of price is linear in SOL raised.
 */
export function marketCapAt(progress: number): number {
  const p = Math.min(1, Math.max(0, progress))
  return (A + (B - A) * p) ** 2
}

/** The inverse of {@link marketCapAt}: how far along the curve a market cap is, from 0 to 1. */
export function progressAt(marketCapSol: number): number {
  return Math.min(1, Math.max(0, (Math.sqrt(Math.max(0, marketCapSol)) - A) / (B - A)))
}

/** SOL that still has to come in, net of fees, before a coin at `progress` bonds. */
export const solToBond = (progress: number) => BOND_THRESHOLD_SOL * (1 - Math.min(1, Math.max(0, progress)))

/**
 * Base pool fee after bond, in basis points. It steps down as price climbs to `shieldPriceMultiple` times the
 * bond price, and is at its floor after `shieldSeconds` whatever the price. Meteora's volatility fee can add to it.
 * @param priceMultiple current price divided by the bond price
 * @param secondsSinceBond seconds since the coin bonded
 */
export function shieldFeeBps(priceMultiple: number, secondsSinceBond = 0): number {
  const { shieldStartBps: a, shieldEndBps: b, shieldPeriods: n, shieldPriceMultiple: m, shieldSeconds } = RULES
  if (secondsSinceBond >= shieldSeconds) return b
  const step = (Math.sqrt(m) - 1) / n
  const passed = Math.min(n, Math.max(0, Math.floor((Math.sqrt(Math.max(0, priceMultiple)) - 1) / step + 1e-9)))
  return a - ((a - b) * passed) / n
}

/** What a trade pays in fees, and what is left, for an amount and a fee in basis points. */
export function splitFee(amount: number, feeBps: number): { fee: number; net: number } {
  const fee = (amount * feeBps) / 10_000
  return { fee, net: amount - fee }
}
