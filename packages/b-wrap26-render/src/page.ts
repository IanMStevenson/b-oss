// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The cards' own look (not the site's): one 432×768 CSS pixel page per card.

export const CARD_WIDTH = 432;
export const CARD_HEIGHT = 768;
/** Brings a card to 1080×1920. */
export const SCALE = 2.5;

export const STYLE = `
:root{--ink:#f4f1ea;--score:#c8f43c}
*{box-sizing:border-box;min-width:0}
html,body{margin:0;width:${CARD_WIDTH}px;height:${CARD_HEIGHT}px;overflow:hidden;background:#000}
body{container-type:inline-size;font:16px/1.5 Inter,'Noto Sans',sans-serif}
h1,h2,p,ol,ul,figure{margin:0;padding:0}
.slide{width:100%;height:100%;position:relative;overflow:hidden;color:#111;display:flex;flex-direction:column}
.c-ink{background:#0b0b0c}.c-slate{background:#161618}.c-score{background:var(--score)}.c-violet{background:#8f7bff}
.c-views{background:#ff5a36}.c-stars{background:#ffc83d}.c-hearts{background:#ff6fa3}.c-comments{background:#62c3ff}
.c-blipfoto{background:#212121}
.c-mint{background:#3ddc97}.c-teal{background:#17c3b2}.c-cream{background:#f4f1ea}
.slide.dark{color:var(--ink)}
.band{flex:none;height:56px;background:#212121;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px 0;position:relative;z-index:4;font-size:15px;font-weight:600}
.band .logo{height:26px;width:auto;flex:none;color:#fff}
.band .who{display:flex;min-width:0}
.band .n{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.band .y{flex:none;white-space:pre}
.intro .mosaic{top:56px}
.brand{position:absolute;top:22px;left:16px;right:16px;z-index:3;font-size:15px;font-weight:600;display:flex;justify-content:space-between;gap:12px;color:#fff;text-shadow:0 1px 4px rgba(0,0,0,.5)}
.brand span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.brand span:last-child{flex:none}
.light .brand{color:#111;text-shadow:none}
.pad{padding:56px 26px 30px;display:flex;flex-direction:column;flex:1;min-height:0;position:relative}
.pad.centred{justify-content:center}
.kick{font-weight:800;font-size:20px;margin-bottom:8px}
.accent{color:var(--score)}
.big,h1,h2,.stats b,.srow b,.wd b,.fans em,.fans .n,.tops figcaption b,.total b,.cloud{font-family:Anton,Impact,'Noto Sans',sans-serif;font-weight:400}
.big{font-size:clamp(70px,22cqw,150px);line-height:.95;white-space:nowrap}
h2{font-size:clamp(30px,10cqw,52px);line-height:1.05;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;overflow:hidden;flex:none}
h2.huge{font-size:clamp(40px,15cqw,76px);-webkit-line-clamp:3}
.lead{font-size:clamp(17px,4.9cqw,21px);font-weight:600;line-height:1.3;overflow-wrap:anywhere}
h2 + .lead{margin-top:8px}
.foot{margin-top:auto}
.gap{margin-top:12px}
.big + .lead{margin-top:8px}
.photo{flex:1 1 auto;min-height:0;position:relative;background:#111}
.photo img,.tops img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.cap{padding:18px 24px 26px;flex:none}
.cap .row{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.cap .big{font-size:clamp(60px,19cqw,120px)}
.cap .big.mid{font-size:clamp(52px,16cqw,100px)}
.cap .unit{font-weight:800;font-size:19px}
.cap h2{font-size:clamp(24px,8cqw,40px);margin-top:4px;-webkit-line-clamp:2}
.cap.winner h2{font-size:clamp(32px,11cqw,58px)}
.meta{font-size:16px;margin-top:4px;opacity:.8}
.mosaic{position:absolute;inset:0;display:grid;grid-template-columns:repeat(9,1fr);gap:3px;opacity:.55;align-content:start}
.t{aspect-ratio:1;background:#222;overflow:hidden}
.t img{display:block;width:100%;height:100%;object-fit:cover}
.intro .pad{z-index:2;justify-content:flex-end;background:linear-gradient(transparent 30%,rgba(33,33,33,.92) 70%)}
h1{font-size:clamp(50px,17cqw,96px);line-height:1;margin-bottom:14px;overflow-wrap:anywhere}
.cal{display:grid;grid-template-columns:repeat(12,1fr);gap:4px;margin-top:22px;align-items:start}
.cal div{display:grid;grid-auto-rows:6px;gap:2px}
.cal span{background:#111;border-radius:1px}
.cal span.off{background:rgba(0,0,0,.12)}
.ml{display:grid;grid-template-columns:repeat(12,1fr);gap:4px;font-size:15px;font-weight:600;text-align:center;margin-top:6px}
.wd{display:grid;gap:7px;margin-top:auto}
.wd div{display:grid;grid-template-columns:3em minmax(0,1fr) 3em;gap:8px;align-items:center;font-size:17px;font-weight:600}
.wd i{display:block;height:18px;background:rgba(0,0,0,.22);border-radius:2px}
.wd .best i{background:#111}
.wd b{font-size:20px;text-align:right}
.cloud{display:flex;flex-wrap:wrap;align-items:baseline;align-content:center;gap:4px 14px;margin:18px 0;flex:1;min-height:0;overflow:hidden;line-height:1.1}
.cloud span:nth-child(3n+2){opacity:.7}
.rule{border-top:2px solid #111;padding-top:10px;margin-top:14px}
.kitlist{list-style:none;margin-top:16px;display:grid;gap:6px;font-size:18px;font-weight:600}
.kitlist li{display:flex;justify-content:space-between;gap:10px;border-bottom:1px solid rgba(0,0,0,.25);padding-bottom:5px}
.kitlist span:first-child{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.stats{display:grid;grid-template-columns:1fr 1fr;gap:18px 14px;margin-top:auto}
.stats div{border-top:2px solid currentColor;padding-top:6px}
.stats b{font-size:clamp(28px,9cqw,44px);display:block;line-height:1.1}
.stats span{font-size:17px;font-weight:600;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.kit .stats{gap:12px 14px;padding-top:12px}
.kit .stats b{font-size:32px}
.fans{list-style:none;margin-top:20px;display:grid;gap:10px}
.circle .fans{margin-top:0;gap:3px;line-height:1.3}
.circle .lead + .kick{margin-top:18px}
.circle .fans + .kick{margin-top:16px}
.fans li{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:10px;align-items:center;font-size:20px;font-weight:600}
.fans li span:nth-child(2){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fans em{font-style:normal;font-size:26px}
.fans .n{font-size:22px}
.total{margin-top:auto;border-top:2px solid currentColor;padding-top:10px}
.total b{font-size:clamp(28px,9cqw,44px);line-height:1.1}
.months{display:grid;grid-template-columns:repeat(12,1fr);gap:4px;align-items:end;height:38%;margin-top:auto}
.months div{background:rgba(0,0,0,.25);border-radius:2px 2px 0 0}
.months div.best{background:#111}
.blurred{position:absolute;inset:-40px;width:calc(100% + 80px);height:calc(100% + 80px);object-fit:cover;filter:blur(28px) brightness(.45)}
.closing .pad{padding-top:52px}
.closing h2{font-size:clamp(28px,9cqw,44px)}
.tops{display:grid;gap:8px;margin:12px 0;flex:1;min-height:0}
.tops.n1{grid-template-rows:1fr}.tops.n2{grid-template-rows:1fr 1fr}
.tops.n3{grid-template-columns:1fr 1fr;grid-template-rows:1.2fr 1fr}
.tops.n3 figure:first-child{grid-column:span 2}
.tops figure{position:relative;background:#111;overflow:hidden;border-radius:4px;min-height:0}
.tops figcaption{position:absolute;left:0;right:0;bottom:0;padding:22px 10px 8px;color:#fff;background:linear-gradient(transparent,rgba(0,0,0,.85));font-size:15px;font-weight:600;line-height:1.3}
.tops figcaption b{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font-size:20px;line-height:1.1}
.tops figcaption span{display:block;font-weight:800;color:var(--score)}
.srow{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;font-size:16px;font-weight:600}
.winner .srow{margin-top:14px}
.srow b{display:block;font-size:22px;line-height:1.15}

.ad .pad{align-items:center;text-align:center}
.ad h2{position:absolute;top:24%;left:0;right:0;font-size:10.5cqw;white-space:nowrap;display:block;color:#fff}
.ad .logo{width:78%;height:auto;margin-bottom:22px;color:#fff}
.ad .lead{color:#fff;opacity:.85;font-size:clamp(18px,5.5cqw,24px)}
.ad .url{position:absolute;left:0;right:0;bottom:34px;text-align:center;font-weight:600;font-size:19px;color:#fff;letter-spacing:.02em}
`;

const FONT_SHEETS = ['anton/400.css', 'inter/400.css', 'inter/600.css', 'inter/800.css'];

export function cardDocument(section: string): string {
  const fonts = FONT_SHEETS.map((f) => `<link rel="stylesheet" href="/fonts/${f}">`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${fonts}<style>${STYLE}</style></head><body>${section}</body></html>`;
}
