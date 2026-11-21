// A typed client for the public moss API. Read-only, no key. Works in Node 18+ and in browsers.
import { MossError } from './errors.js'
import { API_URL, type Rules } from './rules.js'

export type Stage = 'curve' | 'bonding' | 'pool'

export interface ApiCoin {
  mint: string
  name: string
  ticker: string
  image: string | null
  description: string | null
  metadataUri: string
  creator: string
  stage: Stage
  original: boolean
  openedAt: number
  bondedAt: number | null
  priceSol: number
  marketCapSol: number
  bondProgress: number
  tradeFeeBps: number | null
  curveFeesSol: number
  fundUnclaimedSol: number
  curveAddress: string
  poolAddress: string | null
}
export interface ApiStatus { network: string; live: boolean; config: string | null; feeWallet: string | null; coins: number; bonded: number; time: number }
export interface ApiPayout { id: string; at: number; paidSol: number; fromCurveSol: number; fromPoolSol: number; wallets: number; holders: number; snapshots: number; claimTxs: string[]; payoutTxs: string[] }
export interface ApiFundCoin { mint: string; paidSol: number; owedSol: number; lastPayoutAt: number | null; payouts: ApiPayout[] }
export interface ApiFund { paidSol: number; payouts: number; updatedAt: number; coins: ApiFundCoin[] }
export interface ApiWallet { address: string; owedSol: number; received: { payout: string; at: number; sol: number; tx: string | null }[] }
export interface CoinQuery {
  stage?: Stage
  sort?: 'marketcap' | 'new' | 'bond' | 'fees'
  /** Matches name, ticker or mint. */
  q?: string
  creator?: string
  /** Leave out copies of an earlier ticker. */
  original?: boolean
  /** 1 to 200. Default 50. */
  limit?: number
  offset?: number
}

export class MossApi {
  readonly baseUrl: string
  private readonly fetcher: typeof fetch
  constructor(opts: { baseUrl?: string; fetch?: typeof fetch } = {}) {
    this.baseUrl = (opts.baseUrl ?? API_URL).replace(/\/$/, '')
    this.fetcher = opts.fetch ?? globalThis.fetch.bind(globalThis)
  }

  private async get<T>(path: string, query: Record<string, string | number | boolean | undefined> = {}): Promise<T> {
    const qs = Object.entries(query).filter(([, v]) => v !== undefined && v !== false).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')
    const res = await this.fetcher(`${this.baseUrl}${path}${qs ? `?${qs}` : ''}`, { headers: { accept: 'application/json' } })
    const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null
    if (!res.ok) throw new MossError(res.status === 404 ? 'not_found' : 'api', body?.error?.message ?? `the moss API answered ${res.status}`, res.status)
    return body as T
  }

  /** Network, launch config address and coin counts. */
  status() { return this.get<ApiStatus>('/v1') }
  /** The launch rules, as the API serves them. */
  rules() { return this.get<{ rules: Rules; config: string | null }>('/v1/rules') }
  /** Coins, filtered, sorted and paged. */
  coins(query: CoinQuery = {}) { return this.get<{ total: number; coins: ApiCoin[] }>('/v1/coins', { ...query }) }
  /** One coin, with what its holder fund has paid. */
  coin(mint: string) { return this.get<ApiCoin & { fund: { paidSol: number; payouts: number; lastPayoutAt: number | null } }>(`/v1/coins/${mint}`) }
  /** Holder fund totals and the latest payouts per coin. */
  fund() { return this.get<ApiFund>('/v1/fund') }
  /** One coin's payouts. Pass a wallet to see what it received and what it is still owed. */
  fundCoin(mint: string, wallet?: string) { return this.get<ApiFundCoin & { wallet?: ApiWallet }>(`/v1/fund/${mint}`, { wallet }) }

  /** Every coin matching a query, fetched page by page. */
  async *allCoins(query: Omit<CoinQuery, 'limit' | 'offset'> = {}): AsyncGenerator<ApiCoin> {
    for (let offset = 0; ; offset += 200) {
      const page = await this.coins({ ...query, limit: 200, offset })
      yield* page.coins
      if (offset + page.coins.length >= page.total || page.coins.length === 0) return
    }
  }
}
