import BN from 'bn.js'
import { Connection, Keypair, PublicKey, type Transaction } from '@solana/web3.js'
import { NATIVE_MINT, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import {
  ActivationType, DAMM_V2_MIGRATION_FEE_ADDRESS, DynamicBondingCurveClient, METAPLEX_PROGRAM_ID, SwapMode,
  deriveDammV2PoolAddress, getCurrentPoint, getPriceFromSqrtPrice,
} from '@meteora-ag/dynamic-bonding-curve-sdk'
import { CpAmm, getPriceFromSqrtPrice as poolPriceFromSqrt } from '@meteora-ag/cp-amm-sdk'
import { MossApi, type Stage } from './api.js'
import { MossError } from './errors.js'
import { BOND_THRESHOLD_SOL, openFeeBps } from './math.js'
import { validateLaunch } from './metadata.js'
import { LAMPORTS_PER_SOL, MOSS_CONFIG, RULES, TOKEN_UNIT, type Cluster } from './rules.js'

type Address = PublicKey | string
const pk = (a: Address) => (typeof a === 'string' ? new PublicKey(a) : a)
/** A decimal amount as an integer number of smallest units, without floating-point drift. */
function toRaw(amount: number, decimals: number, what: string): BN {
  if (!Number.isFinite(amount) || amount <= 0) throw new MossError('invalid_amount', `${what} must be a positive number`)
  const [whole, frac = ''] = amount.toFixed(decimals).split('.')
  const raw = new BN(whole + frac.padEnd(decimals, '0'))
  if (raw.isZero()) throw new MossError('invalid_amount', `${what} is too small`)
  return raw
}
const fromRaw = (raw: BN | bigint | string, decimals: number) => Number(raw.toString()) / 10 ** decimals

/** A moss coin, read from Solana. */
export interface Coin {
  /** The coin's mint address. */
  mint: string
  name: string
  ticker: string
  metadataUri: string
  /** Wallet that launched the coin. */
  creator: string
  /** curve: trading on the bonding curve. bonding: the curve is full and the coin is moving to its pool. pool: trading in its locked pool. */
  stage: Stage
  /** When trading opened, in Unix seconds. */
  openedAt: number
  /** When the curve filled, in Unix seconds. */
  bondedAt: number | null
  /** Price of one token in SOL. */
  priceSol: number
  marketCapSol: number
  /** How full the curve is, from 0 to 100. */
  bondProgress: number
  /** SOL that still has to come in, net of fees, before the coin bonds. */
  solToBond: number
  /** Base trade fee right now on the curve, in basis points. null once the coin has left the curve. */
  tradeFeeBps: number | null
  /** All trading fees the coin has paid on its curve, in SOL. */
  curveFeesSol: number
  /** Curve fees waiting to be paid to holders, in SOL. */
  fundUnclaimedSol: number
  /** The bonding curve account. */
  curveAddress: string
  /** The locked pool the coin trades in after bond. */
  poolAddress: string | null
}

export interface Quote {
  mint: string
  side: 'buy' | 'sell'
  /** Where the trade happens. */
  venue: 'curve' | 'pool'
  /** What you put in: SOL for a buy, tokens for a sell. On the last buy of a curve this can be less than you asked for. */
  amountIn: number
  /** What you get: tokens for a buy, SOL for a sell. */
  amountOut: number
  /** The least you will accept after slippage. The trade fails instead of filling below this. */
  minimumAmountOut: number
  /** Fee taken by this trade, in SOL. */
  feeSol: number
  /** The fee as a share of the SOL side of the trade, in basis points. */
  feeBps: number
  /** SOL returned because the curve had less room than you asked for. 0 unless this buy fills the curve. */
  refundSol: number
  /** true when this buy fills the curve and bonds the coin. */
  fillsCurve: boolean
  slippageBps: number
  /** Exact integer amounts, for building the transaction. */
  raw: { amountIn: BN; amountOut: BN; minimumAmountOut: BN }
}

export interface LaunchParams {
  /** Wallet that becomes the coin's creator. It holds the dev's fee rights after bond. */
  creator: Address
  /** Wallet that pays the rent. Defaults to the creator. */
  payer?: Address
  name: string
  /** The ticker, without the $. */
  symbol: string
  /** https link to the metadata file (see `buildMetadata`). */
  uri: string
  /** The keypair whose public key becomes the coin's address. Generated when left out. */
  mint?: Keypair
  /** Have the creator buy this much SOL of the coin in the launch transaction. It pays the full open fee. */
  firstBuySol?: number
  /** Least tokens to accept for the first buy, in whole tokens. Default 0. */
  firstBuyMinTokens?: number
}
export interface LaunchResult {
  transaction: Transaction
  /** The new coin's mint keypair. Its public key is the coin's address. It must sign the transaction. */
  mint: Keypair
  /** Keypairs that must sign besides the payer and creator wallets. */
  signers: Keypair[]
}

export interface TradeResult { transaction: Transaction; quote: Quote }
export interface ConfigCheck { rule: string; expected: string; actual: string; ok: boolean }
export interface LockedPosition { address: string; owner: 'holders' | 'dev' | 'other'; lockedLiquidity: string; unlockedLiquidity: string }

export interface MossOptions {
  connection: Connection
  /** Which cluster the connection points at. Default 'mainnet'. */
  cluster?: Cluster
  /** The moss launch config. Needed when the SDK has none built in for the cluster; `Moss.connect()` finds it for you. */
  config?: Address
  /** API client, for the methods that read the payout ledger. */
  api?: MossApi
}

export class Moss {
  readonly connection: Connection
  readonly cluster: Cluster
  /** The launch config every moss coin is created from. */
  readonly config: PublicKey
  readonly api: MossApi
  /** Meteora's bonding curve client, for anything this SDK does not wrap. */
  readonly curve: DynamicBondingCurveClient
  /** Meteora's pool client, for anything this SDK does not wrap. */
  readonly pool: CpAmm
  private poolConfig?: Awaited<ReturnType<DynamicBondingCurveClient['state']['getPoolConfig']>>
  private names = new Map<string, { name: string; ticker: string; uri: string }>()

  constructor(opts: MossOptions) {
    this.connection = opts.connection
    this.cluster = opts.cluster ?? 'mainnet'
    const config = opts.config ?? MOSS_CONFIG[this.cluster]
    if (!config) throw new MossError('no_config', `no moss launch config is built in for ${this.cluster}. Pass { config }, or use Moss.connect() to read it from the API.`)
    this.config = pk(config)
    this.api = opts.api ?? new MossApi()
    this.curve = new DynamicBondingCurveClient(this.connection, 'confirmed')
    this.pool = new CpAmm(this.connection)
  }

  /** Creates a client using the launch config the moss API reports for its network. */
  static async connect(connection: Connection, opts: { api?: MossApi } = {}): Promise<Moss> {
    const api = opts.api ?? new MossApi()
    const status = await api.status()
    if (!status.config) throw new MossError('no_config', 'the moss API reports no launch config for its network yet')
    return new Moss({ connection, cluster: status.network === 'devnet' ? 'devnet' : 'mainnet', config: status.config, api })
  }

  // ---- reading -------------------------------------------------------------------------------------------------------

  private async cfg() {
    this.poolConfig ??= await this.curve.state.getPoolConfig(this.config)
    if (!this.poolConfig) throw new MossError('no_config', `launch config ${this.config.toBase58()} was not found on this cluster`)
    return this.poolConfig
  }

  private async loadNames(mints: PublicKey[]) {
    const missing = mints.filter((m) => !this.names.has(m.toBase58()))
    for (let i = 0; i < missing.length; i += 100) {
      const batch = missing.slice(i, i + 100)
      const pdas = batch.map((m) => PublicKey.findProgramAddressSync([Buffer.from('metadata'), METAPLEX_PROGRAM_ID.toBytes(), m.toBytes()], METAPLEX_PROGRAM_ID)[0])
      const infos = await this.connection.getMultipleAccountsInfo(pdas)
      infos.forEach((info, k) => {
        if (!info) return
        try {
          const d = info.data
          const read = (at: number): [string, number] => { const len = d.readUInt32LE(at); return [d.subarray(at + 4, at + 4 + len).toString('utf8').replace(/\0/g, '').trim(), at + 4 + len] }
          const [name, a] = read(65)
          const [ticker, b] = read(a)
          const [uri] = read(b)
          this.names.set(batch[k].toBase58(), { name, ticker, uri })
        } catch { /* malformed metadata: the coin stays unnamed */ }
      })
    }
  }

  private dammAddress(cfg: NonNullable<Moss['poolConfig']>, mint: PublicKey) {
    return deriveDammV2PoolAddress(DAMM_V2_MIGRATION_FEE_ADDRESS[cfg.migrationFeeOption], mint, cfg.quoteMint)
  }

  private async toCoin(curveAddress: PublicKey, s: Awaited<ReturnType<Moss['findPool']>>['state']['poolState'], cfg: NonNullable<Moss['poolConfig']>): Promise<Coin> {
    const mint = s.baseMint.toBase58()
    const named = this.names.get(mint)
    const migrated = s.isMigrated !== 0
    const bondedAt = Number(s.finishCurveTimestamp.toString())
    const openedAt = Number(s.activationPoint.toString())
    const stage: Stage = migrated ? 'pool' : bondedAt > 0 ? 'bonding' : 'curve'
    let priceSol = Number(getPriceFromSqrtPrice(s.sqrtPrice, RULES.decimals, 9).toString())
    let poolAddress: string | null = null
    if (migrated) {
      const damm = this.dammAddress(cfg, s.baseMint)
      poolAddress = damm.toBase58()
      // after bond the curve's price is frozen; the pool has the live one
      priceSol = Number(poolPriceFromSqrt((await this.pool.fetchPoolState(damm)).sqrtPrice, RULES.decimals, 9).toString())
    }
    const progress = Math.min(1, Number(s.quoteReserve.toString()) / Number(cfg.migrationQuoteThreshold.toString()))
    return {
      mint, name: named?.name || 'Unnamed', ticker: named?.ticker || '?', metadataUri: named?.uri ?? '',
      creator: s.creator.toBase58(), stage, openedAt, bondedAt: bondedAt || null,
      priceSol, marketCapSol: priceSol * RULES.totalSupply,
      bondProgress: progress * 100, solToBond: stage === 'curve' ? BOND_THRESHOLD_SOL * (1 - progress) : 0,
      tradeFeeBps: stage === 'curve' ? openFeeBps(Date.now() / 1000 - openedAt) : null,
      curveFeesSol: fromRaw(s.metrics.totalTradingQuoteFee, 9), fundUnclaimedSol: fromRaw(s.partnerQuoteFee, 9),
      curveAddress: curveAddress.toBase58(), poolAddress,
    }
  }

  /** The coin's curve account, checked to be a moss coin. */
  private async findPool(mint: Address) {
    const found = await this.curve.state.getPoolByBaseMint(pk(mint))
    if (!found) throw new MossError('not_found', `no bonding curve coin with mint ${pk(mint).toBase58()}`)
    if (!found.account.poolState.config.equals(this.config)) throw new MossError('not_moss', `${pk(mint).toBase58()} was not launched from the moss config`)
    return { address: found.publicKey, state: found.account }
  }

  /** One coin, read from Solana. Throws `not_found` or `not_moss`. */
  async getCoin(mint: Address): Promise<Coin> {
    const [{ address, state }, cfg] = await Promise.all([this.findPool(mint), this.cfg()])
    await this.loadNames([pk(mint)])
    return this.toCoin(address, state.poolState, cfg)
  }

  /** Every coin launched from the moss config, read from Solana. For large lists, filters and paging, use `moss.api.coins()`. */
  async getCoins(): Promise<Coin[]> {
    const [pools, cfg] = await Promise.all([this.curve.state.getPoolsByConfig(this.config), this.cfg()])
    await this.loadNames(pools.map((p) => p.account.poolState.baseMint))
    return Promise.all(pools.map((p) => this.toCoin(p.publicKey, p.account.poolState, cfg)))
  }

  /** true when the mint is a coin launched from the moss config, and so carries every moss rule. */
  async isMossCoin(mint: Address): Promise<boolean> {
    const found = await this.curve.state.getPoolByBaseMint(pk(mint)).catch(() => null)
    return !!found && found.account.poolState.config.equals(this.config)
  }

  /**
   * Reads the launch config account and compares it with the rules this SDK ships.
   * Every entry should be `ok`. If one is not, the config on this cluster is not the one these docs describe.
   */
  async verifyConfig(): Promise<ConfigCheck[]> {
    const c = await this.cfg()
    const fee = c.poolFees.baseFee
    const check = (rule: string, expected: string | number, actual: unknown): ConfigCheck => ({ rule, expected: String(expected), actual: String(actual), ok: String(expected) === String(actual) })
    return [
      check('open fee starts at (bps)', RULES.openFeeStartBps, Number(fee.cliffFeeNumerator.toString()) / 100_000),
      check('open fee steps', RULES.openFeePeriods, fee.firstFactor),
      check('seconds per step', RULES.openFeeSeconds / RULES.openFeePeriods, fee.secondFactor.toString()),
      check('open fee ends at (bps)', RULES.openFeeEndBps, Math.round((Number(fee.cliffFeeNumerator.toString()) - Number(fee.thirdFactor.toString()) * Number(fee.firstFactor)) / 100_000)),
      check('bond threshold (lamports)', Math.round(BOND_THRESHOLD_SOL * LAMPORTS_PER_SOL).toString().slice(0, 6), c.migrationQuoteThreshold.toString().slice(0, 6)),
      check('dev share of curve fees (%)', RULES.creatorCurveFeePercent, c.creatorTradingFeePercentage),
      check('locked liquidity for holders (%)', RULES.partnerLockedPercent, c.partnerPermanentLockedLiquidityPercentage),
      check('locked liquidity for the dev (%)', RULES.creatorLockedPercent, c.creatorPermanentLockedLiquidityPercentage),
      check('unlocked liquidity (%)', 0, c.partnerLiquidityPercentage + c.creatorLiquidityPercentage),
      check('token decimals', RULES.decimals, c.tokenDecimal),
      check('supply (raw units)', new BN(RULES.totalSupply).mul(new BN(TOKEN_UNIT)).toString(), c.preMigrationTokenSupply.toString()),
      check('mint and metadata authority', 'immutable', c.tokenUpdateAuthority === 1 ? 'immutable' : `option ${c.tokenUpdateAuthority}`),
      check('priced in', NATIVE_MINT.toBase58(), c.quoteMint.toBase58()),
      check('pool fee at bond (bps)', RULES.shieldStartBps, c.migratedPoolFeeBps),
    ]
  }

  /** The locked liquidity positions of a bonded coin. Unlocked liquidity is 0 on every moss coin. */
  async lockedPositions(mint: Address): Promise<LockedPosition[]> {
    const [coin, cfg] = await Promise.all([this.getCoin(mint), this.cfg()])
    if (!coin.poolAddress) return []
    const positions = await this.pool.getAllPositionsByPool(new PublicKey(coin.poolAddress))
    const holders = cfg.feeClaimer.toBase58()
    const owners = await Promise.all(positions.map(async (p) => {
      const largest = await this.connection.getTokenLargestAccounts(p.account.nftMint).catch(() => null)
      const acct = largest?.value[0]?.address
      if (!acct) return null
      const info = await this.connection.getParsedAccountInfo(acct)
      return (info.value?.data as { parsed?: { info?: { owner?: string } } } | undefined)?.parsed?.info?.owner ?? null
    }))
    return positions.map((p, i) => ({
      address: p.publicKey.toBase58(),
      owner: owners[i] === holders ? 'holders' : owners[i] === coin.creator ? 'dev' : 'other',
      lockedLiquidity: p.account.permanentLockedLiquidity.toString(), unlockedLiquidity: p.account.unlockedLiquidity.toString(),
    }))
  }

  // ---- launching -----------------------------------------------------------------------------------------------------

  /**
   * Builds the transaction that launches a coin. Sign it with the payer, the creator and `result.mint`, then send it.
   * The name, symbol and uri are written on-chain and can never be edited.
   */
  async launch(params: LaunchParams): Promise<LaunchResult> {
    validateLaunch(params)
    const mint = params.mint ?? Keypair.generate()
    const creator = pk(params.creator), payer = pk(params.payer ?? params.creator)
    const createPoolParam = { name: params.name.trim(), symbol: params.symbol.trim(), uri: params.uri, payer, poolCreator: creator, config: this.config, baseMint: mint.publicKey }
    const transaction = params.firstBuySol
      ? await this.curve.creator.createPoolWithFirstBuy({
        createPoolParam,
        firstBuyParam: { buyer: creator, buyAmount: toRaw(params.firstBuySol, 9, 'firstBuySol'), minimumAmountOut: params.firstBuyMinTokens ? toRaw(params.firstBuyMinTokens, RULES.decimals, 'firstBuyMinTokens') : new BN(0), referralTokenAccount: null },
      })
      : await this.curve.creator.createPool(createPoolParam)
    return { transaction, mint, signers: [mint] }
  }

  /**
   * Builds the transaction that moves a coin whose curve is full into its locked pool. Anyone can send it; `payer` pays the rent.
   * Sign with the payer and `result.signers`. On mainnet Meteora's keepers normally do this within moments of the curve filling.
   */
  async migrate(params: { mint: Address; payer: Address }): Promise<{ transaction: Transaction; signers: Keypair[] }> {
    const { address, state } = await this.findPool(params.mint)
    if (state.poolState.isMigrated !== 0) throw new MossError('invalid_launch', 'this coin is already in its pool')
    if (Number(state.poolState.finishCurveTimestamp.toString()) === 0) throw new MossError('invalid_launch', 'the curve is not full yet')
    const m = await this.curve.migration.migrateToDammV2({ payer: pk(params.payer), pool: address } as Parameters<DynamicBondingCurveClient['migration']['migrateToDammV2']>[0])
    return { transaction: m.transaction, signers: [m.firstPositionNftKeypair, m.secondPositionNftKeypair] }
  }

  // ---- trading -------------------------------------------------------------------------------------------------------

  /**
   * Prices a trade right now, wherever the coin trades: on its curve before bond, in its locked pool after.
   * A buy that is larger than the room left on the curve is quoted as a partial fill: it fills the curve and the rest of the SOL stays with you.
   */
  async quote(params: { mint: Address; side: 'buy' | 'sell'; /** SOL to spend (buy) or tokens to sell (sell). */ amount: number; /** Default 100 (1%). */ slippageBps?: number }): Promise<Quote> {
    const { side } = params
    const slippageBps = params.slippageBps ?? 100
    const mint = pk(params.mint)
    const amountIn = toRaw(params.amount, side === 'buy' ? 9 : RULES.decimals, 'amount')
    const [{ address, state }, cfg] = await Promise.all([this.findPool(mint), this.cfg()])
    const s = state.poolState
    const dIn = side === 'buy' ? 9 : RULES.decimals, dOut = side === 'buy' ? RULES.decimals : 9
    const base = { mint: mint.toBase58(), side, slippageBps }

    if (s.isMigrated !== 0) {
      const poolState = await this.pool.fetchPoolState(this.dammAddress(cfg, mint))
      const slot = await this.connection.getSlot()
      const time = await this.connection.getBlockTime(slot).catch(() => null)
      const q = this.pool.getQuote({ inAmount: amountIn, inputTokenMint: side === 'buy' ? NATIVE_MINT : mint, slippage: slippageBps / 100, poolState, currentTime: time ?? Math.floor(Date.now() / 1000), currentSlot: slot, tokenADecimal: RULES.decimals, tokenBDecimal: 9 })
      const feeSol = fromRaw(q.totalFee, 9)
      const solSide = side === 'buy' ? fromRaw(amountIn, 9) : fromRaw(q.swapOutAmount, 9) + feeSol
      return {
        ...base, venue: 'pool', amountIn: fromRaw(amountIn, dIn), amountOut: fromRaw(q.swapOutAmount, dOut), minimumAmountOut: fromRaw(q.minSwapOutAmount, dOut),
        feeSol, feeBps: solSide > 0 ? Math.round((feeSol / solSide) * 10_000) : 0, refundSol: 0, fillsCurve: false,
        raw: { amountIn, amountOut: q.swapOutAmount, minimumAmountOut: q.minSwapOutAmount },
      }
    }
    if (Number(s.finishCurveTimestamp.toString()) > 0) throw new MossError('bonding', 'the curve is full and the coin is moving to its pool. Try again in a moment.')

    const virtualPool = await this.curve.state.getPool(address)
    if (!virtualPool) throw new MossError('not_found', 'the coin\'s curve account disappeared')
    const currentPoint = await getCurrentPoint(this.connection, ActivationType.Timestamp)
    const q = this.curve.pool.swapQuote2({ virtualPool, config: cfg, swapBaseForQuote: side === 'sell', hasReferral: false, currentPoint, slippageBps, swapMode: side === 'buy' ? SwapMode.PartialFill : SwapMode.ExactIn, amountIn })
    const used = side === 'buy' ? q.includedFeeInputAmount : amountIn
    const feeSol = fromRaw(q.tradingFee.add(q.protocolFee).add(q.referralFee), 9)
    const solSide = side === 'buy' ? fromRaw(used, 9) : fromRaw(q.outputAmount, 9) + feeSol
    // what a partial fill could not spend. (The program's own amountLeft is net of fees, so it is not the refund.)
    const left = side === 'buy' ? amountIn.sub(used) : new BN(0)
    return {
      ...base, venue: 'curve', amountIn: fromRaw(used, dIn), amountOut: fromRaw(q.outputAmount, dOut), minimumAmountOut: fromRaw(q.minimumAmountOut, dOut),
      feeSol, feeBps: solSide > 0 ? Math.round((feeSol / solSide) * 10_000) : 0, refundSol: fromRaw(left, 9), fillsCurve: !left.isZero(),
      raw: { amountIn, amountOut: q.outputAmount, minimumAmountOut: q.minimumAmountOut },
    }
  }

  private async swap(owner: PublicKey, quote: Quote): Promise<Transaction> {
    const mint = new PublicKey(quote.mint)
    const sell = quote.side === 'sell'
    if (quote.venue === 'curve') {
      const { address } = await this.findPool(mint)
      const common = { owner, pool: address, swapBaseForQuote: sell, referralTokenAccount: null, amountIn: quote.raw.amountIn, minimumAmountOut: quote.raw.minimumAmountOut }
      // buys are partial fills, so the buy that fills the curve goes through and returns what it could not spend
      return sell ? this.curve.pool.swap2({ ...common, swapMode: SwapMode.ExactIn }) : this.curve.pool.swap2({ ...common, swapMode: SwapMode.PartialFill })
    }
    const damm = this.dammAddress(await this.cfg(), mint)
    const p = await this.pool.fetchPoolState(damm)
    return this.pool.swap({
      payer: owner, pool: damm, inputTokenMint: sell ? mint : NATIVE_MINT, outputTokenMint: sell ? NATIVE_MINT : mint,
      amountIn: quote.raw.amountIn, minimumAmountOut: quote.raw.minimumAmountOut,
      tokenAMint: p.tokenAMint, tokenBMint: p.tokenBMint, tokenAVault: p.tokenAVault, tokenBVault: p.tokenBVault,
      tokenAProgram: TOKEN_PROGRAM_ID, tokenBProgram: TOKEN_PROGRAM_ID, referralTokenAccount: null,
    })
  }

  /** Builds a buy. Quotes first, and returns the quote the transaction was built from. `owner` signs. */
  async buy(params: { mint: Address; owner: Address; /** SOL to spend. */ sol: number; slippageBps?: number }): Promise<TradeResult> {
    const quote = await this.quote({ mint: params.mint, side: 'buy', amount: params.sol, slippageBps: params.slippageBps })
    return { transaction: await this.swap(pk(params.owner), quote), quote }
  }

  /** Builds a sell. Pass `tokens`, or `all: true` to sell the owner's whole balance. `owner` signs. */
  async sell(params: { mint: Address; owner: Address; tokens?: number; all?: boolean; slippageBps?: number }): Promise<TradeResult> {
    const tokens = params.all ? await this.balance(params.mint, params.owner) : params.tokens
    if (!tokens) throw new MossError('invalid_amount', params.all ? 'this wallet holds none of the coin' : 'pass tokens, or all: true')
    const quote = await this.quote({ mint: params.mint, side: 'sell', amount: tokens, slippageBps: params.slippageBps })
    return { transaction: await this.swap(pk(params.owner), quote), quote }
  }

  /** How many tokens of a coin a wallet holds, across all its token accounts. */
  async balance(mint: Address, owner: Address): Promise<number> {
    const res = await this.connection.getParsedTokenAccountsByOwner(pk(owner), { mint: pk(mint) })
    return res.value.reduce((a, t) => a + Number((t.account.data as { parsed: { info: { tokenAmount: { amount: string } } } }).parsed.info.tokenAmount.amount), 0) / TOKEN_UNIT
  }
}
