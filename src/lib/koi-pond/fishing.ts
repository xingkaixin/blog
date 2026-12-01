import { KOI_COUNT, type KoiSchool, type PondBounds } from "./koi";

export enum FishingPhase {
  Idle = "idle",
  Waiting = "waiting",
  Nibble = "nibble",
  Bite = "bite",
  Reeling = "reeling",
}

export interface Point {
  x: number;
  y: number;
}

// 下标即锦鲤配色编号，品种名按同样顺序放在 homeMessages.koi.species
export const KOI_SPECIES = [
  { min: 42, max: 58 },
  { min: 38, max: 52 },
  { min: 45, max: 62 },
  { min: 40, max: 55 },
  { min: 43, max: 60 },
  { min: 39, max: 56 },
] as const;

export type Catch = { kind: "koi"; palette: number; length: number } | { kind: "bottle" };

export interface KoiCatchMotion {
  readonly kind: "koi";
  readonly duration: number;
  readonly apex: number;
  readonly sideCurve: number;
  readonly startAngle: number;
  readonly thrashFreq1: number;
  readonly thrashFreq2: number;
  readonly thrashPhase: number;
  readonly burstTime: number;
}

export interface BottleCatchMotion {
  readonly kind: "bottle";
  readonly duration: number;
  readonly apex: number;
  readonly sideCurve: number;
  readonly baseYaw: number;
  readonly yawDrift: number;
  readonly swingFreq: number;
  readonly swingPhase: number;
  readonly swingAmp: number;
}

export type CatchMotion = KoiCatchMotion | BottleCatchMotion;

export type FishingState =
  | { phase: FishingPhase.Idle }
  | { phase: FishingPhase.Waiting; delay: number }
  | { phase: FishingPhase.Nibble | FishingPhase.Bite; fish: number }
  | {
      phase: FishingPhase.Reeling;
      fish: number;
      catch: Catch;
      origin: Point;
      motion: CatchMotion;
    };

export interface FishingStatus {
  phase: FishingPhase;
  caught: number;
  catch?: Catch;
  missed?: boolean;
}

const BOTTLE_CHANCE = 0.25;

export class Fishing {
  private current: FishingState = { phase: FishingPhase.Idle };
  private age = 0;
  private caught = 0;
  private aim: Point = { x: 0, y: 0 };
  readonly bobber: Point = { x: 0, y: 0 };

  constructor(
    private readonly koi: KoiSchool,
    private readonly addRipple: (x: number, y: number, maxR: number, golden?: boolean) => void,
    private readonly onSplash: (x: number, y: number) => void,
    private readonly onChange: (status: FishingStatus) => void,
  ) {}

  get state(): Readonly<FishingState> {
    return this.current;
  }

  get stateTime(): number {
    return this.age;
  }

  private transition(state: FishingState, missed = false): void {
    this.current = state;
    this.age = 0;
    this.onChange({
      phase: state.phase,
      caught: this.caught,
      catch: state.phase === FishingPhase.Reeling ? state.catch : undefined,
      missed,
    });
  }

  setActive(active: boolean): void {
    if (active === (this.current.phase !== FishingPhase.Idle)) {
      return;
    }
    this.aim = { ...this.bobber };
    this.transition(
      active ? { phase: FishingPhase.Waiting, delay: 0.4 } : { phase: FishingPhase.Idle },
    );
    if (active) {
      this.addRipple(this.bobber.x, this.bobber.y, 22, false);
    }
  }

  move(x: number, y: number, bounds: PondBounds): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return;
    }
    if (this.current.phase === FishingPhase.Waiting) {
      const limitX = Math.max(12, bounds.halfX * 0.88);
      const limitY = Math.max(10, bounds.halfY * 0.84);
      this.aim = {
        x: Math.max(-limitX, Math.min(limitX, x)),
        y: Math.max(-limitY, Math.min(limitY, y)),
      };
    }
  }

  constrain(bounds: PondBounds): void {
    const limitX = Math.max(12, bounds.halfX * 0.88);
    const limitY = Math.max(10, bounds.halfY * 0.84);
    this.aim.x = Math.max(-limitX, Math.min(limitX, this.aim.x));
    this.aim.y = Math.max(-limitY, Math.min(limitY, this.aim.y));
    this.bobber.x = Math.max(-limitX, Math.min(limitX, this.bobber.x));
    this.bobber.y = Math.max(-limitY, Math.min(limitY, this.bobber.y));
  }

  strike(): void {
    if (this.current.phase !== FishingPhase.Bite) {
      return;
    }
    const fishIndex = this.current.fish;
    const origin = { ...this.bobber };
    const sign = Math.random() < 0.5 ? -1 : 1;

    // 第一竿总是鱼；之后偶尔提上来的是漂流瓶，咬钩的鱼松口游走
    if (this.caught > 0 && Math.random() < BOTTLE_CHANCE) {
      this.transition({
        phase: FishingPhase.Reeling,
        fish: -1,
        catch: { kind: "bottle" },
        origin,
        motion: {
          kind: "bottle",
          duration: 1.55 + Math.random() * 0.22,
          apex: 52 + Math.random() * 16,
          sideCurve: (Math.random() - 0.5) * 24,
          baseYaw: (Math.random() - 0.5) * 1.1,
          yawDrift: sign * (0.45 + Math.random() * 0.7),
          swingFreq: 7.5 + Math.random() * 2.4,
          swingPhase: Math.random() * Math.PI * 2,
          swingAmp: 0.42 + Math.random() * 0.16,
        },
      });
      this.addRipple(origin.x, origin.y, 34, true);
      this.onSplash(origin.x, origin.y);
      return;
    }

    const fish = this.koi.fishes[fishIndex];
    const species = KOI_SPECIES[fish.palette];
    this.transition({
      phase: FishingPhase.Reeling,
      fish: fishIndex,
      catch: {
        kind: "koi",
        palette: fish.palette,
        length: Math.round(species.min + Math.random() * (species.max - species.min)),
      },
      origin,
      motion: {
        kind: "koi",
        duration: 1.28 + Math.random() * 0.2,
        apex: 62 + Math.random() * 16,
        sideCurve: (Math.random() - 0.5) * 26,
        startAngle: fish.angle,
        thrashFreq1: 19 + Math.random() * 6,
        thrashFreq2: 31 + Math.random() * 9,
        thrashPhase: Math.random() * Math.PI * 2,
        burstTime: 0.28 + Math.random() * 0.24,
      },
    });
    this.addRipple(origin.x, origin.y, 34, true);
    this.onSplash(origin.x, origin.y);
  }

  private distanceToMouth(index: number): number {
    const mouth = this.koi.mouth(index);
    return Math.hypot(this.bobber.x - mouth.x, this.bobber.y - mouth.y);
  }

  private nearestFish(attractRadius: number): number {
    let nearest = -1;
    let best = attractRadius;
    for (let i = 0; i < KOI_COUNT; i++) {
      const dist = this.distanceToMouth(i);
      if (dist < best) {
        best = dist;
        nearest = i;
      }
    }
    return nearest;
  }

  update(t: number, dt: number, bounds: PondBounds): void {
    const previousAge = this.age;
    this.age += dt;
    const state = this.current;

    if (state.phase === FishingPhase.Waiting) {
      const blend = 1 - Math.exp(-dt * 9);
      const dx = (this.aim.x - this.bobber.x) * blend;
      const dy = (this.aim.y - this.bobber.y) * blend;
      this.bobber.x += dx;
      this.bobber.y += dy;
      if (Math.hypot(dx, dy) > 1.8) {
        this.addRipple(this.bobber.x, this.bobber.y, 12, false);
      }
    }

    const attractRadius = Math.max(46, Math.min(bounds.halfX, bounds.halfY) * 0.72);
    const fish =
      "fish" in state
        ? state.fish
        : state.phase === FishingPhase.Waiting && this.age >= state.delay
          ? this.nearestFish(attractRadius)
          : -1;
    const underwater = fish >= 0 && state.phase !== FishingPhase.Reeling;

    this.koi.update(
      t,
      dt,
      bounds,
      underwater
        ? {
            index: fish,
            x: this.bobber.x,
            y: this.bobber.y,
            biting: state.phase === FishingPhase.Bite,
          }
        : undefined,
      state.phase === FishingPhase.Reeling ? fish : -1,
    );

    switch (state.phase) {
      case FishingPhase.Waiting:
        if (fish >= 0 && this.distanceToMouth(fish) < 13) {
          this.transition({ phase: FishingPhase.Nibble, fish });
          this.addRipple(this.bobber.x, this.bobber.y, 18, false);
        }
        break;
      case FishingPhase.Nibble:
        if (this.age >= 0.95) {
          this.transition({ phase: FishingPhase.Bite, fish });
          this.addRipple(this.bobber.x, this.bobber.y, 28, true);
        }
        break;
      case FishingPhase.Bite:
        if (Math.floor(this.age / 0.24) > Math.floor(previousAge / 0.24)) {
          this.addRipple(this.bobber.x, this.bobber.y, 22, true);
        }
        if (this.age >= 2.2) {
          this.transition({ phase: FishingPhase.Waiting, delay: 2.6 }, true);
          this.addRipple(this.bobber.x, this.bobber.y, 24, false);
        }
        break;
      case FishingPhase.Reeling:
        if (this.age >= state.motion.duration) {
          if (state.catch.kind === "koi") {
            this.caught++;
          }
          this.transition({ phase: FishingPhase.Waiting, delay: 2.6 });
          this.addRipple(this.bobber.x, this.bobber.y, 22, false);
        }
        break;
      case FishingPhase.Idle:
        break;
    }
  }
}
