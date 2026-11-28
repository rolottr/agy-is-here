/**
 * Timing primitives the cutscenes are written with.
 *
 * A scene script is an ordinary async function: `await director.tween(...)`,
 * `await director.wait(...)`. Every promise is driven by the render loop's clock
 * (not timers), and every one rejects with `Cancelled` when the scene is torn
 * down, so an abandoned script unwinds instead of running on against a dead stage.
 */

export const TAU = Math.PI * 2;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Frame-rate independent approach of `current` toward `target`. */
export const approach = (current: number, target: number, rate: number, dt: number) =>
  target + (current - target) * Math.exp(-rate * dt);

export type Ease = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  in: (t: number) => t * t,
  out: (t: number) => 1 - (1 - t) * (1 - t),
  inOut: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inCubic: (t: number) => t * t * t,
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t: number) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
  /** Constant speed with a short ramp at each end: a walk that neither lurches nor skates. */
  glide: (t: number) => {
    const a = 0.12;
    if (t < a) return (t * t) / (2 * a * (1 - a));
    if (t > 1 - a) return 1 - ((1 - t) * (1 - t)) / (2 * a * (1 - a));
    return (t - a / 2) / (1 - a);
  },
  outElastic: (t: number) =>
    t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1,
} satisfies Record<string, Ease>;

/** Deterministic random numbers, so procedural art looks the same on every load. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Cancelled extends Error {
  constructor() {
    super("scene cancelled");
  }
}

type NumericKey<T> = { [K in keyof T]: T[K] extends number ? K : never }[keyof T];

interface Job {
  /** Returns true when finished. */
  step(dt: number): boolean;
  resolve(): void;
  reject(error: Error): void;
  /** Optional target + keys so a newer tween on the same property cleanly replaces an older one. */
  target?: object;
  keys?: Set<string>;
}

export interface Gate<T> {
  promise: Promise<T>;
  open(value: T): void;
}

export class Director {
  time = 0;
  cancelled = false;
  private jobs = new Set<Job>();
  private gates = new Set<(error: Error) => void>();

  update(dt: number) {
    if (this.cancelled) return;
    this.time += dt;
    for (const job of [...this.jobs]) {
      if (job.step(dt)) {
        this.jobs.delete(job);
        job.resolve();
      }
    }
  }

  private add(step: (dt: number) => boolean, target?: object, keys?: string[]): Promise<void> {
    if (target && keys?.length) {
      for (const job of [...this.jobs]) {
        if (job.target === target && job.keys && keys.some((k) => job.keys!.has(k))) {
          for (const k of keys) job.keys.delete(k);
          if (job.keys.size === 0) {
            this.jobs.delete(job);
            job.resolve();
          }
        }
      }
    }
    const promise = this.cancelled
      ? Promise.reject<void>(new Cancelled())
      : new Promise<void>((resolve, reject) => {
          this.jobs.add({ step, resolve, reject, target, keys: keys ? new Set(keys) : undefined });
        });
    promise.catch(() => {});
    return promise;
  }

  wait(seconds: number): Promise<void> {
    let left = seconds;
    return this.add((dt) => (left -= dt) <= 0);
  }

  until(test: () => boolean): Promise<void> {
    return this.add(() => test());
  }

  tween<T extends object>(
    target: T,
    to: Partial<Record<NumericKey<T>, number>>,
    seconds: number,
    easing: Ease = ease.inOut,
  ): Promise<void> {
    const keys = Object.keys(to) as NumericKey<T>[];
    let from: number[] | null = null;
    let elapsed = 0;
    return this.add(
      (dt) => {
        from ??= keys.map((key) => target[key] as number);
        elapsed += dt;
        const t = seconds <= 0 ? 1 : clamp(elapsed / seconds, 0, 1);
        const k = easing(t);
        keys.forEach((key, i) => {
          (target[key] as number) = lerp(from![i], to[key] as number, k);
        });
        return t >= 1;
      },
      target,
      keys as string[],
    );
  }

  /** A promise resolved from outside the clock (a click, a key press). */
  gate<T = void>(): Gate<T> {
    let open!: (value: T) => void;
    const promise = new Promise<T>((resolve, reject) => {
      if (this.cancelled) return reject(new Cancelled());
      const onCancel = (error: Error) => reject(error);
      this.gates.add(onCancel);
      open = (value) => {
        this.gates.delete(onCancel);
        resolve(value);
      };
    });
    promise.catch(() => {});
    return { promise, open };
  }

  /** Runs a scene script, swallowing the cancellation that ends it early. */
  run(script: () => Promise<void>) {
    script().catch((error) => {
      if (!(error instanceof Cancelled)) console.error(error);
    });
  }

  cancel() {
    if (this.cancelled) return;
    this.cancelled = true;
    const error = new Cancelled();
    for (const job of this.jobs) job.reject(error);
    for (const reject of this.gates) reject(error);
    this.jobs.clear();
    this.gates.clear();
  }
}
