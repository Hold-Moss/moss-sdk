import { describe, expect, it } from 'vitest'
import { BOND_THRESHOLD_SOL, RULES, SUPPLY_SOLD_ON_CURVE, marketCapAt, openFeeBps, openFeeSecondsLeft, progressAt, shieldFeeBps, solToBond, splitFee } from '../../src/index.js'

describe('open fee', () => {
  it('starts at 50% and ends at 1%', () => {
    expect(openFeeBps(0)).toBe(5000)
    expect(openFeeBps(60)).toBe(100)
    expect(openFeeBps(3600)).toBe(100)
  })
  it('falls one step per second, in a straight line', () => {
    expect(openFeeBps(0.9)).toBe(5000)
    expect(openFeeBps(1)).toBeCloseTo(5000 - 4900 / 60, 6)
    expect(openFeeBps(30)).toBe(2550)
    for (let s = 1; s <= 60; s++) expect(openFeeBps(s)).toBeLessThan(openFeeBps(s - 1))
  })
  it('treats a time before the open as the open', () => expect(openFeeBps(-5)).toBe(5000))
  it('counts down', () => { expect(openFeeSecondsLeft(0)).toBe(60); expect(openFeeSecondsLeft(45)).toBe(15); expect(openFeeSecondsLeft(90)).toBe(0) })
})

describe('curve', () => {
  it('runs from 30 to 420 SOL of market cap', () => {
    expect(marketCapAt(0)).toBeCloseTo(RULES.initialMarketCapSol, 9)
    expect(marketCapAt(1)).toBeCloseTo(RULES.bondMarketCapSol, 9)
    expect(marketCapAt(2)).toBeCloseTo(RULES.bondMarketCapSol, 9)
  })
  it('matches the on-chain bond threshold of 88.576623265 SOL', () => expect(BOND_THRESHOLD_SOL).toBeCloseTo(88.576623265, 6))
  it('sells 78.9% of supply on the curve', () => expect(SUPPLY_SOLD_ON_CURVE).toBeCloseTo(0.7891, 4))
  it('inverts market cap and progress', () => { for (const p of [0, 0.1, 0.5, 0.9, 1]) expect(progressAt(marketCapAt(p))).toBeCloseTo(p, 9) })
  it('knows how much SOL is left to bond', () => { expect(solToBond(0)).toBeCloseTo(BOND_THRESHOLD_SOL, 9); expect(solToBond(0.75)).toBeCloseTo(BOND_THRESHOLD_SOL / 4, 9); expect(solToBond(1)).toBe(0) })
})

describe('bond shield', () => {
  it('opens at 6% and reaches 1% at 4x the bond price', () => {
    expect(shieldFeeBps(1)).toBe(600)
    expect(shieldFeeBps(4)).toBe(100)
    expect(shieldFeeBps(9)).toBe(100)
  })
  it('steps down as price climbs', () => { expect(shieldFeeBps(2.25)).toBe(350); expect(shieldFeeBps(1.5)).toBeLessThan(600); expect(shieldFeeBps(0.5)).toBe(600) })
  it('expires after 72 hours whatever the price', () => { expect(shieldFeeBps(1, 72 * 3600)).toBe(100); expect(shieldFeeBps(1, 72 * 3600 - 1)).toBe(600) })
})

it('splits a fee', () => expect(splitFee(1, 5000)).toEqual({ fee: 0.5, net: 0.5 }))
