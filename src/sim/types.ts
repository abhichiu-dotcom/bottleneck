export interface Pt { x: number; y: number }
export interface Seg { a: Pt; b: Pt }

/** Somewhere people head for. An exit lets them leave; a stage only draws them closer. */
export interface Goal extends Seg { id: string; kind: "exit" | "stage"; name: string }

export interface Zone {
  id: string; name: string; x: number; y: number; w: number; h: number;
  /** Number of people. */
  count: number;
  /** Seconds over which they appear. 0 means everyone is there at the start. */
  over: number;
  /** A goal id, or "nearest" for whichever exit is closest on foot. */
  goal: string;
}

export interface Plan { name: string; w: number; h: number; walls: Seg[]; goals: Goal[]; zones: Zone[]; urgency: number; duration: number }

export interface Outcome {
  /** Person-seconds spent at or above RISK people per square metre. The main thing to reduce. */
  risk: number;
  /** Highest density held somewhere for at least two seconds. */
  peak: number;
  peakAt: Pt; peakTime: number;
  /** Seconds until 95% of everyone bound for an exit has left, or null if that never happened. */
  clear95: number | null;
  left: number; total: number; exiting: number;
  /** 99th percentile of the largest contact load each person felt, in newtons per metre. */
  load99: number;
  perGoal: Record<string, number>;
}
