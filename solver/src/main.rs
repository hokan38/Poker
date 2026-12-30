// BTN open (2.5bb) vs BB call, 100bb. Solves each flop and dumps the flop decision nodes as JSON.
// usage: gen <out_dir> <flop> [<flop> ...]   e.g. gen ../public/gto As7d2c Kd8s3c
use postflop_solver::*;
use std::fmt::Write as _;

const BTN: &str = "22+,A2s+,K2s+,Q4s+,J6s+,T6s+,96s+,85s+,75s+,64s+,54s,43s,A4o+,K8o+,Q9o+,J9o+,T8o+,98o";
const BB: &str = "JJ:0.25,TT:0.5,99-22,AJs:0.5,ATs:0.6,A9s-A6s,A5s:0.5,A4s:0.5,A3s-A2s,KQs:0.3,KJs:0.5,KTs:0.6,K9s-K2s,QJs:0.6,QTs:0.7,Q9s-Q2s,JTs:0.6,J9s-J4s,T9s:0.7,T8s-T5s,98s:0.8,97s-95s,87s:0.8,86s-84s,76s:0.8,75s-74s,65s:0.8,64s-63s,54s:0.8,53s,43s,AQo:0.4,AJo:0.8,ATo-A4o,KQo:0.6,KJo-K8o,QJo-Q9o,JTo-J9o,T9o-T8o,98o,87o";
const POT: i32 = 55; // 1bb = 10 chips
const STACK: i32 = 975;

fn arr(v: &[f32]) -> String {
    let s: Vec<String> = v.iter().map(|x| format!("{:.3}", x)).collect();
    format!("[{}]", s.join(","))
}

fn node(game: &mut PostFlopGame, id: &str, line: &str) -> String {
    game.cache_normalized_weights();
    let p = game.current_player();
    let hands = holes_to_strings(game.private_cards(p)).unwrap();
    let n = hands.len();
    let acts = game.available_actions();
    let strat = game.strategy();
    let ev = game.expected_values_detail(p);
    let eq = game.equity(p);
    let w = game.weights(p).to_vec();
    let mut s = String::new();
    write!(s, "\"{}\":{{\"player\":{},\"line\":\"{}\",\"actions\":[", id, p, line).unwrap();
    let a: Vec<String> = acts.iter().map(|x| format!("\"{:?}\"", x)).collect();
    write!(s, "{}],\"hands\":[", a.join(",")).unwrap();
    let h: Vec<String> = hands.iter().map(|x| format!("\"{}\"", x)).collect();
    write!(s, "{}],\"w\":{},\"eq\":{},\"strat\":[", h.join(","), arr(&w), arr(&eq)).unwrap();
    let st: Vec<String> = (0..acts.len()).map(|i| arr(&strat[i * n..(i + 1) * n])).collect();
    write!(s, "{}],\"ev\":[", st.join(",")).unwrap();
    let e: Vec<String> = (0..acts.len())
        .map(|i| arr(&ev[i * n..(i + 1) * n].iter().map(|x| x / 10.0).collect::<Vec<_>>()))
        .collect();
    write!(s, "{}]}}", e.join(",")).unwrap();
    s
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let out = &args[1];
    for flop in &args[2..] {
        let t = std::time::Instant::now();
        let card_config = CardConfig {
            range: [BB.parse().unwrap(), BTN.parse().unwrap()],
            flop: flop_from_str(flop).unwrap(),
            turn: NOT_DEALT,
            river: NOT_DEALT,
        };
        let oop_flop = BetSizeOptions::try_from(("", "60%")).unwrap();
        let ip_flop = BetSizeOptions::try_from(("33%, 75%", "60%")).unwrap();
        let later = BetSizeOptions::try_from(("66%", "60%")).unwrap();
        let tree_config = TreeConfig {
            initial_state: BoardState::Flop,
            starting_pot: POT,
            effective_stack: STACK,
            rake_rate: 0.0,
            rake_cap: 0.0,
            flop_bet_sizes: [oop_flop, ip_flop],
            turn_bet_sizes: [later.clone(), later.clone()],
            river_bet_sizes: [later.clone(), later],
            turn_donk_sizes: None,
            river_donk_sizes: None,
            add_allin_threshold: 1.5,
            force_allin_threshold: 0.15,
            merging_threshold: 0.1,
        };
        let tree = ActionTree::new(tree_config).unwrap();
        let mut game = PostFlopGame::with_config(card_config, tree).unwrap();
        let (m, mc) = game.memory_usage();
        eprintln!("{} mem {:.2}GB / compressed {:.2}GB", flop, m as f64 / 1e9, mc as f64 / 1e9);
        game.allocate_memory(true);
        let expl = solve(&mut game, 400, POT as f32 * 0.005, false);

        let mut nodes = Vec::new();
        game.back_to_root();
        let root = game.available_actions();
        eprintln!("root {:?}", root);
        game.play(0); // BB check
        let ip = game.available_actions();
        eprintln!("ip {:?}", ip);
        nodes.push(node(&mut game, "cb", "BB check"));
        for i in 1..ip.len() {
            game.back_to_root();
            game.play(0);
            game.play(i);
            let id = format!("vs{}", i);
            let line = format!("BB check, BTN {:?}", ip[i]);
            nodes.push(node(&mut game, &id, &line));
        }
        let json = format!(
            "{{\"flop\":\"{}\",\"pot\":{},\"stack\":{},\"expl\":{:.3},\"nodes\":{{{}}}}}",
            flop, POT as f32 / 10.0, STACK as f32 / 10.0, expl / 10.0, nodes.join(",")
        );
        std::fs::write(format!("{}/{}.json", out, flop), json).unwrap();
        eprintln!("{} done expl {:.2} chips in {:.0}s", flop, expl, t.elapsed().as_secs_f32());
    }
}
