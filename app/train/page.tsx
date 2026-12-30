"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  FLOPS,
  GtoFlop,
  GtoNode,
  RANKS,
  SPOTS,
  Spot,
  actionLabel,
  gridStrategy,
  parseCards,
  pickHand,
  rangeEquity,
  rangeFreq,
} from "@/lib/gto";

const SUIT: Record<string, { ch: string; cls: string }> = {
  s: { ch: "♠", cls: "bg-zinc-800" },
  h: { ch: "♥", cls: "bg-red-700" },
  d: { ch: "♦", cls: "bg-blue-700" },
  c: { ch: "♣", cls: "bg-green-700" },
};

function Cards({ cards, big }: { cards: string; big?: boolean }) {
  return (
    <div className="flex gap-1.5">
      {parseCards(cards).map((c, i) => (
        <div
          key={i}
          className={`flex flex-col items-center justify-center rounded-lg font-bold text-white shadow ${SUIT[c.s].cls} ${
            big ? "h-20 w-14 text-2xl" : "h-16 w-11 text-xl"
          }`}
        >
          <span>{c.r}</span>
          <span className="-mt-1 text-base">{SUIT[c.s].ch}</span>
        </div>
      ))}
    </div>
  );
}

// 先頭(チェック/フォールド)・コール・ベット/レイズの色
function colorOf(a: string, i: number): string {
  if (a.startsWith("Fold")) return "#3b82f6";
  if (a.startsWith("Check") || a.startsWith("Call")) return "#22c55e";
  return ["#fb923c", "#ef4444", "#b91c1c", "#7f1d1d"][Math.min(3, Math.max(0, i - 1))];
}

function Bar({ freqs, actions }: { freqs: number[]; actions: string[] }) {
  return (
    <div className="flex h-3 w-full overflow-hidden rounded bg-black/40">
      {freqs.map((f, i) => (
        <div key={i} style={{ width: `${f * 100}%`, background: colorOf(actions[i], i) }} />
      ))}
    </div>
  );
}

function Grid({ node }: { node: GtoNode }) {
  const g = gridStrategy(node);
  return (
    <div className="grid grid-cols-13 gap-px text-[9px] leading-none sm:text-[10px]" style={{ gridTemplateColumns: "repeat(13, minmax(0, 1fr))" }}>
      {RANKS.split("").map((r1, i) =>
        RANKS.split("").map((r2, j) => {
          const name = i === j ? r1 + r2 : i < j ? r1 + r2 + "s" : r2 + r1 + "o";
          const cell = g[name];
          let bg = "#18181b";
          if (cell) {
            let acc = 0;
            const stops = cell.f.map((f, k) => {
              const from = acc;
              acc += f * 100;
              return `${colorOf(node.actions[k], k)} ${from}% ${acc}%`;
            });
            bg = `linear-gradient(to right, ${stops.join(", ")})`;
          }
          return (
            <div
              key={name}
              className={`flex aspect-square items-center justify-center rounded-sm font-semibold ${cell ? "text-white" : "text-zinc-600"}`}
              style={{ background: bg }}
            >
              {name}
            </div>
          );
        })
      )}
    </div>
  );
}

type Q = { data: GtoFlop; type: string; spot: Spot; node: GtoNode; j: number };

export default function Train() {
  const [spot, setSpot] = useState<Spot | "all">("cb");
  const [q, setQ] = useState<Q | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [stats, setStats] = useState({ n: 0, ok: 0, loss: 0 });
  const cache = useRef<Record<string, GtoFlop | null>>({});

  const next = useCallback(async (sp: Spot | "all") => {
    setPicked(null);
    setErr(null);
    for (let tries = 0; tries < 30; tries++) {
      const f = FLOPS[Math.floor(Math.random() * FLOPS.length)];
      if (!(f.flop in cache.current)) {
        try {
          const res = await fetch(`/gto/${f.flop}.json`);
          cache.current[f.flop] = res.ok ? ((await res.json()) as GtoFlop) : null;
        } catch {
          cache.current[f.flop] = null;
        }
      }
      const data = cache.current[f.flop];
      if (!data) continue;
      const s: Spot = sp === "all" ? SPOTS[Math.floor(Math.random() * SPOTS.length)].id : sp;
      const node = data.nodes[s];
      if (!node) continue;
      setQ({ data, type: f.type, spot: s, node, j: pickHand(node) });
      return;
    }
    setQ(null);
    setErr("ソルバーのデータ (public/gto/*.json) が見つかりません。");
  }, []);

  useEffect(() => {
    next(spot);
  }, [next, spot]);

  function answer(i: number) {
    if (!q || picked !== null) return;
    const evs = q.node.ev.map((r) => r[q.j]);
    const loss = Math.max(...evs) - evs[i];
    const ok = q.node.strat[i][q.j] >= 0.05;
    setPicked(i);
    setStats((s) => ({ n: s.n + 1, ok: s.ok + (ok ? 1 : 0), loss: s.loss + (ok ? 0 : loss) }));
  }

  const hero = q ? SPOTS.find((s) => s.id === q.spot)!.hero : "";
  const pot = q?.data.pot ?? 5.5;
  const facing = q && q.spot !== "cb" ? Number(q.node.line.match(/\((\d+)\)/)?.[1] ?? 0) / 10 : 0;

  let verdict: { text: string; cls: string } | null = null;
  let evs: number[] = [];
  let freqs: number[] = [];
  if (q && picked !== null) {
    evs = q.node.ev.map((r) => r[q.j]);
    freqs = q.node.strat.map((r) => r[q.j]);
    const loss = Math.max(...evs) - evs[picked];
    const f = freqs[picked];
    if (f >= Math.max(...freqs) - 1e-6) verdict = { text: "ベスト：最も頻度の高いアクションです", cls: "text-emerald-300" };
    else if (f >= 0.05) verdict = { text: `正解：GTOも${Math.round(f * 100)}%で選ぶ混合戦略です`, cls: "text-emerald-300" };
    else if (loss < 0.15) verdict = { text: `不正確：EVロス ${loss.toFixed(2)}bb（GTOではほぼ選びません）`, cls: "text-amber-300" };
    else verdict = { text: `ミス：EVロス ${loss.toFixed(2)}bb`, cls: "text-red-400" };
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <header className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">フロップ練習</h1>
          <p className="mt-1 text-xs text-zinc-300">
            BTNオープン(2.5bb) vs BBコール・100bb・レーキなし。ソルバーで事前に解いた結果と照合します。
          </p>
        </div>
        <Link href="/" className="btn-secondary shrink-0">
          スクショ解説へ
        </Link>
      </header>

      <div className="mb-4 flex flex-wrap gap-2">
        {[...SPOTS, { id: "all" as const, label: "ミックス" }].map((s) => (
          <button
            key={s.id}
            onClick={() => setSpot(s.id)}
            className={`rounded-lg border px-3 py-1.5 text-sm transition ${
              spot === s.id ? "border-emerald-400 bg-emerald-500/20 text-emerald-200" : "border-white/20 text-zinc-300 hover:bg-white/5"
            }`}
          >
            {s.label}
          </button>
        ))}
        <div className="ml-auto self-center text-xs text-zinc-400">
          {stats.n}問 / 正解率 {stats.n ? Math.round((stats.ok / stats.n) * 100) : 0}% / EVロス計 {stats.loss.toFixed(2)}bb
        </div>
      </div>

      {err && <div className="card text-sm text-red-300">{err}</div>}

      {q && (
        <>
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="label">ボード（{q.type}）</div>
                <div className="mt-2">
                  <Cards cards={q.data.flop} big />
                </div>
              </div>
              <div>
                <div className="label">あなた（{hero}）</div>
                <div className="mt-2">
                  <Cards cards={q.node.hands[q.j]} big />
                </div>
              </div>
            </div>
            <p className="mt-4 text-sm text-zinc-200">
              ポット {pot}bb・有効スタック {q.data.stack}bb。
              {q.spot === "cb"
                ? "BBがチェックしました。どうしますか？"
                : `あなたがチェック、BTNが ${facing}bb（${Math.round((facing / pot) * 100)}%）ベット。どうしますか？`}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {q.node.actions.map((a, i) => (
                <button
                  key={i}
                  onClick={() => answer(i)}
                  disabled={picked !== null}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold text-white shadow transition disabled:cursor-default ${
                    picked === null ? "hover:brightness-110" : picked === i ? "ring-2 ring-white" : "opacity-50"
                  }`}
                  style={{ background: colorOf(a, i) }}
                >
                  {actionLabel(a, pot)}
                </button>
              ))}
            </div>
          </section>

          {picked !== null && verdict && (
            <section className="card mt-4 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <p className={`font-semibold ${verdict.cls}`}>{verdict.text}</p>
                <button className="btn-primary shrink-0" onClick={() => next(spot)}>
                  次の問題
                </button>
              </div>

              <div>
                <div className="label mb-2">この手のGTO戦略</div>
                <table className="w-full text-sm">
                  <tbody>
                    {q.node.actions.map((a, i) => (
                      <tr key={i} className={picked === i ? "font-semibold text-white" : "text-zinc-300"}>
                        <td className="w-44 py-1">
                          <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: colorOf(a, i) }} />
                          {actionLabel(a, pot)}
                        </td>
                        <td className="py-1">
                          <div className="h-2.5 rounded bg-black/40">
                            <div className="h-full rounded" style={{ width: `${freqs[i] * 100}%`, background: colorOf(a, i) }} />
                          </div>
                        </td>
                        <td className="w-14 py-1 text-right tabular-nums">{(freqs[i] * 100).toFixed(0)}%</td>
                        <td className="w-24 py-1 text-right tabular-nums">EV {evs[i].toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-zinc-400">
                  この手のエクイティ {(q.node.eq[q.j] * 100).toFixed(0)}% / {hero}のレンジ平均 {(rangeEquity(q.node) * 100).toFixed(0)}%。EVの単位はbb。
                </p>
              </div>

              <div>
                <div className="label mb-2">{hero}のレンジ全体の頻度</div>
                <Bar freqs={rangeFreq(q.node)} actions={q.node.actions} />
                <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-zinc-300">
                  {rangeFreq(q.node).map((f, i) => (
                    <span key={i}>
                      {actionLabel(q.node.actions[i], pot)} {(f * 100).toFixed(0)}%
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <div className="label mb-2">レンジ表</div>
                <Grid node={q.node} />
              </div>
            </section>
          )}
        </>
      )}

      <p className="mt-6 text-xs leading-relaxed text-zinc-400">
        注意：プリフロップのレンジは近似で、ベットサイズもフロップ33%/75%、ターン・リバー66%に絞っています。
        このため頻度はGTO Wizardなどの数値と数%ずれます。BBのドンクベットは無しとしています。
      </p>
    </main>
  );
}
