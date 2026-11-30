// Draws the README images into assets/, in a dark and a light version. Every number comes from the built SDK,
// so the pictures cannot disagree with the code.   npm run build && npm run assets
import fs from 'node:fs'
import path from 'node:path'
import { BOND_THRESHOLD_SOL, RULES, SUPPLY_SOLD_ON_CURVE, marketCapAt, openFeeBps, shieldFeeBps } from '../dist/index.js'

const OUT = path.resolve(import.meta.dirname, '../assets')
fs.mkdirSync(OUT, { recursive: true })

const THEMES = {
  dark: { bg: '#090b0a', panel: '#101311', inset: '#070908', line: '#232823', line2: '#2e352f', text: '#f2f4f1', dim: '#9aa09a', faint: '#4b504c', green: '#3df58a', greenHi: '#beffd7', gMid: '#1f6b43', gDim: 'rgba(61,245,138,0.10)', stone: '255,255,255', amber: '#f3b54a', dot: 'rgba(255,255,255,0.05)' },
  light: { bg: '#f4f5f2', panel: '#ffffff', inset: '#eceeeb', line: '#dfe3dd', line2: '#cdd3cc', text: '#0d1410', dim: '#5d665f', faint: '#a4aba5', green: '#0c9f52', greenHi: '#06783c', gMid: '#86d3a7', gDim: 'rgba(12,159,82,0.10)', stone: '10,20,14', amber: '#b9770a', dot: 'rgba(10,20,14,0.07)' },
}
const SANS = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif`
const MONO = `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace`
const pct = (bps) => `${bps / 100}%`
const f = (n) => Number(n.toFixed(2))

/** A small seeded random generator, so the images are the same on every run. */
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }
const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n) }

const GLYPHS = {
  m: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'], o: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  s: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'], d: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  k: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'], ' ': ['000', '000', '000', '000', '000', '000', '000'],
}
/** Text on a dot-matrix board. Returns the rects and the width used. */
function dotText(text, x0, y0, cell, gap, on, off) {
  let x = x0, out = ''
  for (const ch of text) {
    const g = GLYPHS[ch]
    for (let r = 0; r < 7; r++) for (let c = 0; c < g[0].length; c++) out += `<rect x="${f(x + c * (cell + gap))}" y="${f(y0 + r * (cell + gap))}" width="${cell}" height="${cell}" fill="${g[r][c] === '1' ? on : off}"/>`
    x += g[0].length * (cell + gap) + cell
  }
  return { svg: out, width: x - x0 - cell }
}

/** The moss stone: a boulder of dots with a cap of moss, the way the site draws it. */
function stone(t, cx, cy, rx, ry, cell, seed) {
  const rand = rng(seed), pitch = cell + 2
  let body = '', moss = '', sparks = ''
  for (let y = cy - ry - pitch * 3; y <= cy + ry + pitch * 3; y += pitch) {
    for (let x = cx - rx - pitch * 4; x <= cx + rx + pitch * 4; x += pitch) {
      const nx = (x - cx) / rx, ny = (y - cy) / ry
      const wob = 1 + 0.07 * Math.sin(nx * 5.1 + 1.3) * Math.cos(ny * 3.7)
      const d = Math.hypot(nx, ny) / wob
      const r = rand()
      if (d > 1) { if (d < 1.22 && ny > 0.1 && r < 0.035) body += `<rect x="${f(x)}" y="${f(y)}" width="${cell * 0.6}" height="${cell * 0.6}" fill="rgba(${t.stone},0.35)"/>`; continue }
      // the moss line dips and rises across the stone
      const line = -0.18 + 0.2 * Math.sin(nx * 3.4 + 0.6) + 0.1 * Math.sin(nx * 9.1) + (hash(Math.round(x / pitch), 3) - 0.5) * 0.16
      if (ny < line) {
        const deep = (line - ny)
        if (deep < 0.1 && r < 0.35) continue // ragged lower edge
        const hi = r > 0.9
        const cls = hi ? ' class="tw"' : ''
        if (hi) sparks += `<rect${cls} style="animation-delay:${f(rand() * 4)}s" x="${f(x)}" y="${f(y)}" width="${cell}" height="${cell}" fill="${t.greenHi}"/>`
        else moss += `<rect x="${f(x)}" y="${f(y)}" width="${cell}" height="${cell}" fill="${t.green}" opacity="${f(0.55 + 0.45 * r + Math.min(0.2, deep * 0.3))}"/>`
      } else {
        // lit from the upper left, so cells get smaller and fainter toward the lower right
        const light = 0.75 - 0.42 * (nx * 0.55 + ny * 0.85) + (r - 0.5) * 0.3
        if (light < 0.18) continue
        const size = cell * Math.min(1, 0.45 + light * 0.6)
        body += `<rect x="${f(x + (cell - size) / 2)}" y="${f(y + (cell - size) / 2)}" width="${f(size)}" height="${f(size)}" fill="rgba(${t.stone},${f(Math.min(0.85, 0.18 + light * 0.6))})"/>`
      }
    }
  }
  return body + moss + sparks
}

const frame = (t, w, h, inner, extraDefs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img">
<defs>
  <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><rect x="10" y="10" width="1.6" height="1.6" fill="${t.dot}"/></pattern>
  <clipPath id="card"><rect width="${w}" height="${h}" rx="22"/></clipPath>
  <style>
    .tw { animation: tw 3.2s ease-in-out infinite; } @keyframes tw { 0%, 100% { opacity: 1 } 50% { opacity: 0.25 } }
    .run { animation: run 1.6s linear infinite; } @keyframes run { to { stroke-dashoffset: -22 } }
    text { font-family: ${SANS}; } .mono { font-family: ${MONO}; }
    @media (prefers-reduced-motion: reduce) { .tw, .run { animation: none } }
  </style>${extraDefs}
</defs>
<g clip-path="url(#card)">
  <rect width="${w}" height="${h}" fill="${t.bg}"/>
  <rect width="${w}" height="${h}" fill="url(#dots)"/>
  ${inner}
</g>
<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="21.5" fill="none" stroke="${t.line}"/>
</svg>`

const kicker = (t, x, y, label) => `<rect x="${x}" y="${y - 7}" width="6" height="6" fill="${t.green}"/><text class="mono" x="${x + 14}" y="${y}" font-size="11" letter-spacing="1.6" fill="${t.green}">${label}</text>`

// ---- banner -----------------------------------------------------------------------------------------------------
function banner(t) {
  const W = 1280, H = 440
  const word = dotText('moss', 76, 128, 12, 3, t.text, 'none')
  const sdk = dotText('sdk', 76 + word.width + 28, 128, 12, 3, t.green, 'none')
  const glow = `<radialGradient id="glow" cx="80%" cy="52%" r="42%"><stop offset="0" stop-color="${t.green}" stop-opacity="0.2"/><stop offset="1" stop-color="${t.green}" stop-opacity="0"/></radialGradient>`
  const pill = (x, y, w, label, value) => `<rect x="${x}" y="${y}" width="${w}" height="44" rx="12" fill="${t.panel}" stroke="${t.line2}"/><text class="mono" x="${x + 16}" y="${y + 27}" font-size="13" fill="${t.dim}">${label} <tspan fill="${t.text}" font-weight="600">${value}</tspan></text>`
  return frame(t, W, H, `
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  ${stone(t, 1022, 226, 196, 128, 6, 7)}
  ${kicker(t, 76, 96, 'THE LAUNCHPAD BUILT FOR WHAT HAPPENS AFTER BOND')}
  ${word.svg}${sdk.svg}
  <text x="76" y="278" font-size="21" fill="${t.dim}" letter-spacing="-0.3">Launch, trade and read moss coins on Solana,</text>
  <text x="76" y="306" font-size="21" fill="${t.dim}" letter-spacing="-0.3">in a few lines of TypeScript.</text>
  ${pill(76, 340, 316, '$', 'npm i github:Hold-Moss/moss-sdk')}
  ${pill(404, 340, 208, 'fee', `${pct(RULES.openFeeStartBps)} → ${pct(RULES.openFeeEndBps)} in ${RULES.openFeeSeconds}s`)}
  ${pill(624, 340, 196, 'liquidity', '100% locked')}`, glow)
}

// ---- lifecycle --------------------------------------------------------------------------------------------------
function lifecycle(t) {
  const W = 1280, H = 300, x0 = 76, step = (W - 152) / 4
  const stages = [
    ['LAUNCH', '1 tx', 'moss.launch()', 'you sign, with a new mint key'],
    ['CURVE', `${RULES.initialMarketCapSol} → ${RULES.bondMarketCapSol}`, 'moss.buy() · moss.sell()', `SOL market cap · fee ${pct(RULES.openFeeStartBps)} → ${pct(RULES.openFeeEndBps)}`],
    ['BOND', `${BOND_THRESHOLD_SOL.toFixed(2)} SOL`, 'quote.fillsCurve', 'of buys fills the curve'],
    ['POOL', `${pct(RULES.shieldStartBps)} → ${pct(RULES.shieldEndBps)}`, 'same calls, new venue', `locked for good · fees ${RULES.partnerLockedPercent} / ${RULES.creatorLockedPercent}`],
  ]
  return frame(t, W, H, `
  ${kicker(t, x0, 58, 'LIFE OF A COIN')}
  <line class="run" x1="${x0 + 8}" y1="103" x2="${W - 190}" y2="103" stroke="${t.green}" stroke-width="4" stroke-dasharray="4 7" opacity="0.6"/>
  ${stages.map(([k, big, call, sub], i) => { const x = x0 + i * step; return `
    <rect x="${x}" y="94" width="18" height="18" fill="${t.panel}" stroke="${t.green}"/><rect class="tw" style="animation-delay:${i * 0.5}s" x="${x + 5}" y="99" width="8" height="8" fill="${t.green}"/>
    <text class="mono" x="${x}" y="146" font-size="11" letter-spacing="1.6" fill="${t.green}">0${i + 1} · ${k}</text>
    <text x="${x}" y="188" font-size="32" font-weight="600" letter-spacing="-1.4" fill="${t.text}">${big}</text>
    <text x="${x}" y="214" font-size="13.5" fill="${t.dim}">${sub}</text>
    <rect x="${x}" y="232" width="${call.length * 7.7 + 22}" height="28" rx="8" fill="${t.panel}" stroke="${t.line2}"/><text class="mono" x="${x + 11}" y="251" font-size="12" fill="${t.text}">${call}</text>` }).join('')}`)
}

// ---- charts -----------------------------------------------------------------------------------------------------
function charts(t) {
  const W = 1280, H = 420, pw = 548, ph = 300, py = 76
  // open fee
  const ax = 76, n = RULES.openFeeSeconds
  const bw = (pw - 40) / (n + 1)
  const bars = Array.from({ length: n + 1 }, (_, s) => { const h = (openFeeBps(s) / RULES.openFeeStartBps) * 170; return `<rect x="${f(ax + 20 + s * bw + 1)}" y="${f(py + 232 - h)}" width="${f(bw - 2)}" height="${f(h)}" rx="1.5" fill="${s === 0 ? t.green : t.gMid}"/>` }).join('')
  // curve
  const bx = 656, L = bx + 56, R = bx + pw - 22, T = py + 62, B = py + 232
  const X = (p) => L + p * (R - L), Y = (cap) => B - (cap / RULES.bondMarketCapSol) * (B - T)
  const pts = Array.from({ length: 41 }, (_, i) => i / 40)
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${f(X(p))},${f(Y(marketCapAt(p)))}`).join(' ')
  const panel = (x, title, note) => `<rect x="${x}" y="${py}" width="${pw}" height="${ph}" rx="16" fill="${t.inset}" stroke="${t.line}"/><text x="${x + 20}" y="${py + 32}" font-size="15" font-weight="600" fill="${t.text}">${title}</text><text class="mono" x="${x + pw - 20}" y="${py + 32}" font-size="11" text-anchor="end" fill="${t.faint}">${note}</text>`
  const sold = SUPPLY_SOLD_ON_CURVE
  return frame(t, W, H, `
  ${kicker(t, 76, 48, 'THE RULES, AS NUMBERS')}
  ${panel(ax, 'Open fee', 'openFeeBps(seconds)')}
  ${bars}
  <line x1="${ax + 20}" x2="${ax + pw - 20}" y1="${py + 234}" y2="${py + 234}" stroke="${t.line2}"/>
  <text class="mono" x="${ax + 20}" y="${py + 256}" font-size="11" fill="${t.dim}">0s · ${pct(RULES.openFeeStartBps)}</text>
  <text class="mono" x="${ax + pw / 2}" y="${py + 256}" font-size="11" text-anchor="middle" fill="${t.dim}">${n / 2}s · ${pct(openFeeBps(n / 2))}</text>
  <text class="mono" x="${ax + pw - 20}" y="${py + 256}" font-size="11" text-anchor="end" fill="${t.dim}">${n}s · ${pct(RULES.openFeeEndBps)}</text>
  <text x="${ax + 20}" y="${py + 282}" font-size="12.5" fill="${t.dim}">A bot in the first block pays half its buy in fees. Wait a minute and you pay ${pct(RULES.openFeeEndBps)}.</text>
  ${panel(bx, 'Bonding curve', 'marketCapAt(progress)')}
  ${[RULES.initialMarketCapSol, 150, 300, RULES.bondMarketCapSol].map((c) => `<line x1="${L}" x2="${R}" y1="${f(Y(c))}" y2="${f(Y(c))}" stroke="${t.line}" stroke-dasharray="2 5"/><text class="mono" x="${L - 8}" y="${f(Y(c) + 4)}" font-size="10.5" text-anchor="end" fill="${t.faint}">${c}</text>`).join('')}
  <path d="${line} L${R},${B} L${L},${B} Z" fill="${t.gDim}"/><path d="${line}" fill="none" stroke="${t.green}" stroke-width="3" stroke-linejoin="round"/>
  <circle cx="${L}" cy="${f(Y(RULES.initialMarketCapSol))}" r="5" fill="${t.panel}" stroke="${t.green}" stroke-width="2.5"/><circle class="tw" cx="${R}" cy="${f(Y(RULES.bondMarketCapSol))}" r="5" fill="${t.green}"/>
  <text x="${L + 14}" y="${f(Y(RULES.initialMarketCapSol) + 6)}" font-size="12" font-weight="600" fill="${t.text}" dy="-30">opens at ${RULES.initialMarketCapSol} SOL</text>
  <text x="${R - 14}" y="${f(Y(RULES.bondMarketCapSol) + 5)}" font-size="12" font-weight="600" text-anchor="end" fill="${t.text}">bonds at ${RULES.bondMarketCapSol} SOL</text>
  <rect x="${L}" y="${py + 246}" width="${f((R - L) * sold - 2)}" height="34" rx="8" fill="${t.green}"/><rect x="${f(L + (R - L) * sold + 2)}" y="${py + 246}" width="${f((R - L) * (1 - sold) - 2)}" height="34" rx="8" fill="${t.gMid}"/>
  <text class="mono" x="${L + 12}" y="${py + 268}" font-size="12" font-weight="600" fill="${t.bg}">${(sold * 100).toFixed(1)}% sold on the curve · ${BOND_THRESHOLD_SOL.toFixed(2)} SOL raised</text>
  <text class="mono" x="${R - 10}" y="${py + 268}" font-size="12" font-weight="600" text-anchor="end" fill="${t.text}">${((1 - sold) * 100).toFixed(1)}% pool</text>`)
}

// ---- after bond -------------------------------------------------------------------------------------------------
function afterBond(t) {
  const W = 1280, H = 330
  // shield steps
  const sx = 76, sw = 540, sy = 96, sh = 150
  const m = (i) => 1 + (i / 60) * (RULES.shieldPriceMultiple * 1.12 - 1)
  let d = ''
  for (let i = 0; i <= 60; i++) { const px = sx + (i / 60) * sw, py = sy + sh - (shieldFeeBps(m(i)) / RULES.shieldStartBps) * sh; d += `${i ? ' H' + f(px) + ' V' : 'M' + f(px) + ','}${f(py)}` }
  const hx = 690, hw = W - 76 - hx
  const row = (y, label, parts) => { let x = hx; return `<text x="${hx}" y="${y - 10}" font-size="12.5" font-weight="600" fill="${t.dim}">${label}</text>` + parts.map(([v, k, share, fill, ink]) => { const w = hw * share - 4; const s = `<rect x="${f(x)}" y="${y}" width="${f(w)}" height="48" rx="10" fill="${fill}" ${fill === 'none' ? `stroke="${t.line2}" stroke-dasharray="4 4"` : ''}/><text class="mono" x="${f(x + 12)}" y="${y + 22}" font-size="15" font-weight="600" fill="${ink}">${v}</text><text x="${f(x + 12)}" y="${y + 38}" font-size="11" fill="${ink}" opacity="0.8">${k}</text>`; x += hw * share; return s }).join('') }
  return frame(t, W, H, `
  ${kicker(t, 76, 48, 'AFTER BOND')}
  <text x="${sx}" y="80" font-size="15" font-weight="600" fill="${t.text}">Bond shield: pool fee fades as price climbs</text>
  <path d="${d} V${sy + sh} H${sx} Z" fill="${t.gDim}"/><path d="${d}" fill="none" stroke="${t.green}" stroke-width="2.5"/>
  <line x1="${sx}" x2="${sx + sw}" y1="${sy + sh}" y2="${sy + sh}" stroke="${t.line2}"/>
  ${[1, 2, 3, 4].map((k) => { const px = sx + ((k - 1) / (RULES.shieldPriceMultiple * 1.12 - 1)) * sw; return `<text class="mono" x="${f(px)}" y="${sy + sh + 20}" font-size="11" text-anchor="${k === 1 ? 'start' : 'middle'}" fill="${t.dim}">${k}× · ${pct(shieldFeeBps(k))}</text>` }).join('')}
  <text x="${sx}" y="${sy + sh + 48}" font-size="12.5" fill="${t.dim}">Dumping the bond is the expensive trade. Back to ${pct(RULES.shieldEndBps)} at ${RULES.shieldPriceMultiple}× the bond price, or after ${RULES.shieldSeconds / 3600} hours.</text>
  <text x="${hx}" y="80" font-size="15" font-weight="600" fill="${t.text}">Where the fees go</text>
  ${row(118, 'Trades on the curve', [['holders', 'everything after the protocol cut', 0.72, t.green, t.bg], ['cut', 'Meteora', 0.16, t.line2, t.text], ['0%', 'dev', 0.12, 'none', t.dim]])}
  ${row(206, 'Trades in the locked pool', [[`${RULES.partnerLockedPercent}%`, 'holders, paid in SOL', RULES.partnerLockedPercent / 100, t.green, t.bg], [`${RULES.creatorLockedPercent}%`, 'dev', RULES.creatorLockedPercent / 100, t.text, t.bg]])}
  <text x="${hx}" y="${sy + sh + 48}" font-size="12.5" fill="${t.dim}">100% of liquidity is locked at bond. Nobody can withdraw it, including moss.</text>`)
}

for (const [name, t] of Object.entries(THEMES)) {
  for (const [file, draw] of [['banner', banner], ['lifecycle', lifecycle], ['charts', charts], ['after-bond', afterBond]]) fs.writeFileSync(path.join(OUT, `${file}-${name}.svg`), draw(t))
}
console.log('wrote', fs.readdirSync(OUT).length, 'files to', OUT)
