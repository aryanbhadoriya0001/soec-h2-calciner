/** Errors and warnings raised by the engine. Errors stop a calculation; warnings travel with results. */
export class SimError extends Error {
  constructor(public readonly where: string, message: string) {
    super(`[${where}] ${message}`);
    this.name = "SimError";
  }
}

export type Severity = "info" | "warning" | "error";
export interface SimWarning {
  where: string;
  severity: Severity;
  message: string;
}

export function assertFinite(where: string, name: string, v: number): void {
  if (!Number.isFinite(v)) throw new SimError(where, `${name} is not finite (${v})`);
}

export function assertNonNegative(where: string, name: string, v: number, tol = 1e-12): void {
  if (!(v >= -tol)) throw new SimError(where, `${name} is negative (${v}). Negative flows are not physical.`);
}

export function assertRange(where: string, name: string, v: number, lo: number, hi: number, unit = ""): void {
  if (!(v >= lo && v <= hi)) throw new SimError(where, `${name} = ${v}${unit} outside allowed range [${lo}, ${hi}]${unit}`);
}
