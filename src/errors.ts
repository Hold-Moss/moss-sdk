export type MossErrorCode =
  | 'no_config' // no launch config known for this cluster
  | 'not_found' // no moss coin with that mint
  | 'not_moss' // the coin exists but was not created from the moss config
  | 'invalid_launch' // a launch input would be rejected or is not allowed
  | 'invalid_amount' // an amount is zero, negative or not a number
  | 'bonding' // the curve is full and the coin is moving to its pool; nothing can trade for a moment
  | 'api' // the moss API answered with an error

/** Every error this SDK throws on purpose. `code` is stable; `message` is for people. */
export class MossError extends Error {
  readonly code: MossErrorCode
  /** HTTP status, for `api` errors. */
  readonly status?: number
  constructor(code: MossErrorCode, message: string, status?: number) {
    super(message)
    this.name = 'MossError'
    this.code = code
    this.status = status
  }
}
