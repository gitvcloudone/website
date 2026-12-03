// The engine as the Pro app sees it. Today it runs here in the browser; a server-side engine (for example on AWS Lambda, to keep the
// sizing code private) would be another adapter with the same shape, and nothing else in the app would change.
import type { Design } from "../design.ts";
import type { Result } from "../engine.ts";
import { design as evaluate } from "../engine.ts";

export interface EngineAdapter {
  name: string;
  /** size a design (the local engine answers at once; a remote one would answer after a round trip) */
  evaluate(d: Design): Result | Promise<Result>;
}
export const local: EngineAdapter = { name: "in this browser", evaluate };
