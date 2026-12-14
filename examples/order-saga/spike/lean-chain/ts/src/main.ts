import { release, reserve, spec } from './stock.ts';

// The host function and the Lean function it refines, compiled to TypeScript by leanfran, side by side.
console.log(reserve(5n, 3n, 2n), spec.reserveSpec(5n, 3n, 2n));
console.log(reserve(5n, 4n, 2n), spec.reserveSpec(5n, 4n, 2n));
console.log(release(3n, 2n), spec.releaseSpec(3n, 2n));
console.log(release(1n, 2n), spec.releaseSpec(1n, 2n));
