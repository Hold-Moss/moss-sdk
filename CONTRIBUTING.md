# Contributing

```bash
npm install --legacy-peer-deps
npm run typecheck
npm test            # unit tests: no network
npm run test:devnet # reads the real devnet config and coins; sends nothing
npm run build
```

## The full-lifecycle test

`npm run test:local` launches a coin, trades it, fills its curve, moves it to its pool and trades it there.
It needs SOL it can mint freely, so it runs against a local validator with Meteora's programs and the devnet
moss config cloned in:

```bash
solana-test-validator --reset --url devnet \
  --clone-upgradeable-program dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN \
  --clone-upgradeable-program cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG \
  --clone-upgradeable-program metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s \
  --clone-upgradeable-program LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn \
  --clone 8tFn5PnDvoFdLWA8tvY1tG36dqNESDJNZCex2noqtH9r \
  --clone 7F6dnUcRuyM2TwR8myT1dYypFXpPSxqwKNSFNkxyNESd --clone 2nHK1kju6XjphBLbNxpM5XRGFj7p9U8vvNzyZiha1z6k \
  --clone Hv8Lmzmnju6m7kcokVKvwqz7QPmdX9XfKjJsXz8RXcjp --clone 2c4cYd4reUYVRAB9kUUkrq55VPyy2FNQ3FDL4o12JXmq \
  --clone AkmQWebAwFvWk55wBoCr5D62C6VVDTzi84NJuD9H7cFD --clone DbCRBj8McvPYHJG1ukj8RE15h2dCNUdTAESG49XpQ44u \
  --clone A8gMrEPJkacWkcb3DGwtJwTe16HktSEfvwtuDh2MCtck

MOSS_LOCAL_RPC=http://127.0.0.1:8899 npm run test:local
```

The test refuses to run against anything that is not localhost.

## README images

The images in `assets/` are drawn by `scripts/assets.mjs` from the built SDK, so their numbers always match the
code. After changing a rule or a picture: `npm run build && npm run assets`.
