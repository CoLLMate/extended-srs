import { lean, type LeanBlock } from 'leanfran';
import { model } from 'leanfran/verify';
import * as spec from './_lean/stock.ts';

// The specs are the executable Lean function of ../lean/StockExec.lean, by name: the chain proves
// StockExec refines the Quint spec, and leanfran proves these TypeScript functions refine StockExec.
export const block: LeanBlock = lean(
  'spec',
  String.raw`
def reserveSpec (onHand reserved q : Int) : Option Int := StockExec.reserveQty onHand reserved q

def releaseSpec (reserved q : Int) : Option Int := StockExec.releaseQty reserved q
`,
  { imports: ['StockExec'] },
);

export function reserve(onHand: bigint, reserved: bigint, q: bigint): bigint | null {
  if (q <= 0n || q > 3n) {
    return null;
  }
  if (reserved + q > onHand) {
    return null;
  }
  return reserved + q;
}

export function release(reserved: bigint, q: bigint): bigint | null {
  if (q <= 0n || q > 3n || q > reserved) {
    return null;
  }
  return reserved - q;
}

model(reserve, { refines: spec.reserveSpec });
model(release, { refines: spec.releaseSpec });

export { spec };
