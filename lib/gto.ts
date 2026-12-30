// ソルバー出力 (public/gto/<flop>.json) の型とユーティリティ

export type GtoNode = {
  player: number; // 0 = BB (OOP), 1 = BTN (IP)
  line: string;
  actions: string[]; // "Check" | "Bet(18)" | "Fold" | "Call" | "Raise(54)" | "AllIn(975)"
  hands: string[]; // "AsKs"
  w: number[]; // レンジ内の重み
  eq: number[]; // エクイティ 0-1
  strat: number[][]; // [action][hand]
  ev: number[][]; // [action][hand] (bb)
};

export type GtoFlop = {
  flop: string;
  pot: number; // bb
  stack: number; // bb
  expl: number; // bb
  nodes: Record<string, GtoNode>;
};

export type Spot = "cb" | "vs1" | "vs2";

export const SPOTS: { id: Spot; label: string; hero: string }[] = [
  { id: "cb", label: "BTN：CBを打つか", hero: "BTN" },
  { id: "vs1", label: "BB：33%CBを受ける", hero: "BB" },
  { id: "vs2", label: "BB：75%CBを受ける", hero: "BB" },
];

// 事前計算するフロップ (solver/flops.txt と同じ並び)
export const FLOPS: { flop: string; type: string }[] = [
  { flop: "As7d2c", type: "Aハイ・ドライ" },
  { flop: "Ah9h5c", type: "Aハイ・ツートーン" },
  { flop: "AsKdTc", type: "ブロードウェイ" },
  { flop: "Kd8s3c", type: "Kハイ・ドライ" },
  { flop: "KhJh6c", type: "Kハイ・ツートーン" },
  { flop: "KsQdJc", type: "ブロードウェイ" },
  { flop: "Qs7d4c", type: "Qハイ・ドライ" },
  { flop: "QhTh5s", type: "Qハイ・ツートーン" },
  { flop: "Jd6s2c", type: "Jハイ・ドライ" },
  { flop: "JsTd4h", type: "Jハイ・コネクト" },
  { flop: "Ts9s8d", type: "ミドル・コネクト" },
  { flop: "Td7c3h", type: "Tハイ・ドライ" },
  { flop: "9h8d7c", type: "ミドル・コネクト" },
  { flop: "9s5d2c", type: "ロー・ドライ" },
  { flop: "8d6s4c", type: "ロー・コネクト" },
  { flop: "7s6s5d", type: "ロー・コネクト" },
  { flop: "6h5d3c", type: "ロー・コネクト" },
  { flop: "Kd7s7c", type: "ペアボード" },
  { flop: "7h7d2c", type: "ペアボード" },
  { flop: "Ah8s8d", type: "ペアボード" },
  { flop: "Ks8s3s", type: "モノトーン" },
  { flop: "Td7d4d", type: "モノトーン" },
];

export const RANKS = "AKQJT98765432";

export function parseCards(s: string): { r: string; s: string }[] {
  const out = [];
  for (let i = 0; i + 1 < s.length; i += 2) out.push({ r: s[i], s: s[i + 1] });
  return out;
}

// "AsKs" -> "AKs", "7h7d" -> "77", "AsKd" -> "AKo"
export function handClass(h: string): string {
  let [a, b] = parseCards(h);
  if (RANKS.indexOf(a.r) > RANKS.indexOf(b.r)) [a, b] = [b, a];
  if (a.r === b.r) return a.r + b.r;
  return a.r + b.r + (a.s === b.s ? "s" : "o");
}

// アクション名を日本語ラベルに。toCall = 直前のベット額(チップ)
export function actionLabel(a: string, pot: number): string {
  const m = a.match(/^(\w+)(?:\((\d+)\))?$/);
  if (!m) return a;
  const bb = m[2] ? Number(m[2]) / 10 : 0;
  switch (m[1]) {
    case "Check":
      return "チェック";
    case "Fold":
      return "フォールド";
    case "Call":
      return "コール";
    case "Bet":
      return `ベット ${Math.round((bb / pot) * 100)}% (${bb}bb)`;
    case "Raise":
      return `レイズ ${bb}bb`;
    case "AllIn":
      return `オールイン ${bb}bb`;
    default:
      return a;
  }
}

// レンジ全体の頻度 (重み付き)
export function rangeFreq(node: GtoNode): number[] {
  const tot = node.w.reduce((a, b) => a + b, 0) || 1;
  return node.strat.map((row) => row.reduce((acc, f, j) => acc + f * node.w[j], 0) / tot);
}

export function rangeEquity(node: GtoNode): number {
  const tot = node.w.reduce((a, b) => a + b, 0) || 1;
  return node.eq.reduce((acc, e, j) => acc + e * node.w[j], 0) / tot;
}

// 13x13 グリッド用: ハンドクラスごとの平均戦略
export function gridStrategy(node: GtoNode): Record<string, { w: number; f: number[] }> {
  const g: Record<string, { w: number; f: number[] }> = {};
  node.hands.forEach((h, j) => {
    const w = node.w[j];
    if (w <= 0) return;
    const c = handClass(h);
    const cell = (g[c] ??= { w: 0, f: node.actions.map(() => 0) });
    cell.w += w;
    node.strat.forEach((row, i) => (cell.f[i] += row[j] * w));
  });
  for (const c of Object.values(g)) c.f = c.f.map((x) => x / c.w);
  return g;
}

export function pickHand(node: GtoNode): number {
  const tot = node.w.reduce((a, b) => a + b, 0);
  let r = Math.random() * tot;
  for (let j = 0; j < node.w.length; j++) {
    r -= node.w[j];
    if (r <= 0) return j;
  }
  return node.w.length - 1;
}
