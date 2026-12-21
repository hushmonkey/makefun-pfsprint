// pump.fun paper trader for make.fun "Pump.fun 6H Paper Sprint (Dec 21)"
// Terms this build works on: hello batch orders slot.
// Deterministic: no clock, no env, no Math.random; any randomness is seeded from state.hello.seed.
import { runBot, LAMPORTS_PER_SOL } from './vendor/makefun-bot.ts';

const BUY_LAMPORTS = 10_000_000n; // 0.01 SOL = min round-trip buy size
const MAX_SLIPPAGE_BPS = 500;
const MAX_ORDERS_PER_BATCH = 16;
const MAX_POSITIONS = 5;

const mem = {
  seed: 0n,
  batch: 0,
  rounds: 0,
  bought = new Set<string>(),
  held = new Set<string>(),
  discovered = new Set<string>(),
};

await runBot({
  onHello(state) {
    mem.seed = BigInt(state.hello.seed);
  },
  onBatch(state, batch) {
    mem.batch++;
    const slot = batch.slot;
    const orders = [];

    // SELL: round-trip positions already held, freeing cash and open slots.
    for (const [mint, holding] of state.positions) {
      if (orders.length >= MAX_ORDERS_PER_BATCH) break;
      if (mem.held.has(mint)) {
        orders.push({ side: 'sell', mint, token_amount: holding.token_amount.toString(), max_slippage_bps: MAX_SLIPPAGE_BPS });
        mem.held.delete(mint);
      }
    }

    // Remember newly created coins (hello universe) so we can trade them once they have a real reserve.
    for (const e of batch.events) {
      if (e.event === 'CreateEvent') mem.discovered.add(e.mint);
    }

    // BUY: a fixed 0.01 SOL on each discovered coin that now has a tradable reserve, within caps.
    for (const mint of mem.discovered) {
      if (orders.length >= MAX_ORDERS_PER_BATCH) break;
      if (state.committedPositionCount() >= MAX_POSITIONS) break;
      if (mem.bought.has(mint) || mem.held.has(mint)) continue;
      if (state.maxBuyLamports(mint) < BUY_LAMPORTS) continue;
      const fee = state.txFeeLamports();
      if (state.freeCashLamports() < BUY_LAMPORTS + fee) break;
      orders.push({ side: 'buy', mint, quote_lamports: BUY_LAMPORTS.toString(), max_slippage_bps: MAX_SLIPPAGE_BPS });
      mem.bought.add(mint);
      mem.held.add(mint);
    }

    // slot is the current replay slot; orders decided here fill at slot + latency_slots.
    void slot;
    return orders;
  },
  onDone(state, done) {
    // The harness flattens every remaining position; nothing to reply.
    void state;
    void done;
  },
});
