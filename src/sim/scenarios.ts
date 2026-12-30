import type { Goal, Plan, Seg, Zone } from "./types.ts";

const r = (v: number) => Math.round(v * 100) / 100;
const s = (x1: number, y1: number, x2: number, y2: number): Seg => ({ a: { x: r(x1), y: r(y1) }, b: { x: r(x2), y: r(y2) } });
const exit = (id: string, name: string, x1: number, y1: number, x2: number, y2: number): Goal => ({ id, name, kind: "exit", ...s(x1, y1, x2, y2) });
const zone = (id: string, name: string, x: number, y: number, w: number, h: number, count: number, over: number, goal: string): Zone => ({ id, name, x, y, w, h, count, over, goal });

const box = (x: number, y: number, w: number, h: number): Seg[] => [s(x, y, x + w, y), s(x + w, y, x + w, y + h), s(x + w, y + h, x, y + h), s(x, y + h, x, y)];
/** Rows of pews, each one a line from y1 to y2. */
const pews = (x: number, rows: number, gap: number, y1: number, y2: number): Seg[] => Array.from({ length: rows }, (_, i) => s(x + i * gap, y1, x + i * gap, y2));

export interface Scenario { key: string; title: string; story: string; plan: Plan }

export const SCENARIOS: Scenario[] = [
  { key: "club", title: "Nightclub, one way in mind", story: "420 people head for the door they came in by. Two other exits stand unused.",
    plan: { name: "Nightclub", w: 30, h: 20, urgency: 0.6, duration: 150,
      walls: [s(8, 0, 8, 6), s(20, 13, 30, 13), s(12, 9, 16, 9), s(12, 9, 12, 11), s(16, 9, 16, 11), s(12, 11, 16, 11)],
      goals: [exit("main", "Main door", 0, 9, 0, 10.8), exit("side", "Side exit", 23, 0, 25, 0), exit("back", "Back exit", 30, 5, 30, 6.6)],
      zones: [zone("floor", "Dance floor", 10, 1, 17, 7, 300, 0, "main"), zone("bar", "Bar", 17, 9.5, 11, 3, 80, 0, "main"), zone("lounge", "Lounge", 2, 13, 12, 5, 40, 0, "nearest")] } },
  { key: "church", title: "Church, between services", story: "The first service is letting out as people arrive for the next one. Everyone uses the same front doors.",
    plan: { name: "Church", w: 42, h: 24, urgency: 0.3, duration: 180,
      walls: [s(9, 0, 9, 10.7), s(9, 13.3, 9, 24), ...pews(17, 9, 1.8, 2.5, 10.4), ...pews(17, 9, 1.8, 13.6, 21.5)],
      goals: [exit("street", "Street", 0, 7, 0, 17), exit("hall", "Fellowship hall", 42, 10, 42, 14)],
      zones: [zone("left", "Left pews", 16, 2.5, 17, 7.9, 190, 60, "street"), zone("right", "Right pews", 16, 13.6, 17, 7.9, 190, 60, "street"), zone("next", "Next service", 1, 2, 6, 20, 260, 75, "hall")] } },
  { key: "concert", title: "Concert, front of stage", story: "People keep arriving at the back and pressing towards the stage. Those in front can't feel it coming.",
    plan: { name: "Concert", w: 36, h: 28, urgency: 0.6, duration: 130,
      walls: [s(6, 3, 11, 3), s(25, 3, 30, 3)],
      goals: [{ id: "stage", kind: "stage", name: "Stage", ...s(11, 3, 25, 3) }],
      zones: [zone("front", "Early crowd", 9, 5, 18, 7, 300, 0, "stage"), zone("back", "Late arrivals", 3, 22, 30, 5, 520, 80, "stage")] } },
  { key: "stadium", title: "Stadium, final whistle", story: "1,100 people leave a stand at once through a funnel-shaped concourse.",
    plan: { name: "Stadium", w: 48, h: 30, urgency: 0.4, duration: 240,
      walls: [s(0, 18, 14, 18), s(14, 18, 19, 25), s(48, 18, 33, 18), s(33, 18, 28, 25), s(19, 25, 19, 30), s(28, 25, 28, 30)],
      goals: [exit("tunnel", "Tunnel", 21.5, 30, 25.5, 30), exit("west", "West stairs", 0, 6, 0, 8)],
      zones: [zone("stand", "Stand", 4, 2, 40, 13, 1100, 0, "nearest")] } },
  { key: "subway", title: "Subway platform, train just in", story: "Two trains' worth of riders head for the stairs they know. Nobody uses the far ones.",
    plan: { name: "Subway", w: 60, h: 14, urgency: 0.4, duration: 180,
      walls: [...[10, 18, 26, 34, 42, 50].flatMap((x) => box(x, 6.5, 1, 1)), s(52, 3.5, 60, 3.5), s(52, 10.5, 60, 10.5)],
      goals: [exit("main", "Main stairs", 60, 5.6, 60, 8.4), exit("far", "Far stairs", 0, 5.6, 0, 8.4)],
      zones: [zone("up", "Uptown train", 3, 0.5, 46, 2.5, 340, 0, "main"), zone("down", "Downtown train", 3, 11, 46, 2.5, 340, 12, "main")] } },
  { key: "school", title: "School hallway, bell just rang", story: "Four streams of students cross in one place, all with somewhere else to be.",
    plan: { name: "School hallway", w: 48, h: 32, urgency: 0.4, duration: 150,
      walls: [s(0, 14, 22, 14), s(22, 14, 22, 0), s(26, 0, 26, 14), s(26, 14, 48, 14), s(0, 18, 22, 18), s(22, 18, 22, 32), s(26, 32, 26, 18), s(26, 18, 48, 18)],
      goals: [exit("west", "Gym", 0, 14.2, 0, 17.8), exit("east", "Cafeteria", 48, 14.2, 48, 17.8), exit("north", "Science wing", 22.2, 0, 25.8, 0), exit("south", "Buses", 22.2, 32, 25.8, 32)],
      zones: [zone("w", "From the gym", 1, 14.3, 14, 3.4, 160, 45, "east"), zone("e", "From lunch", 33, 14.3, 14, 3.4, 160, 45, "west"), zone("n", "From science", 22.3, 1, 3.4, 9, 110, 45, "south"), zone("s", "From the buses", 22.3, 22, 3.4, 9, 110, 45, "north")] } },
  { key: "store", title: "Store, Black Friday", story: "The doors open and the whole line goes for the same table of TVs.",
    plan: { name: "Black Friday", w: 40, h: 24, urgency: 0.7, duration: 120,
      walls: [s(14, 0, 14, 10.4), s(14, 13.6, 14, 24), ...[3, 7, 17, 21].map((y) => s(19, y, 29, y)), s(39, 8, 40, 8), s(39, 16, 40, 16)],
      goals: [{ id: "deals", kind: "stage", name: "TV deals", ...s(39, 8, 39, 16) }],
      zones: [zone("line", "In line", 5, 6, 8, 12, 330, 0, "deals"), zone("late", "Still arriving", 0.5, 2, 3.5, 20, 170, 60, "deals")] } },
];
export const blank = (): Plan => ({ name: "My plan", w: 30, h: 20, urgency: 0.3, duration: 120, walls: [], goals: [], zones: [] });
