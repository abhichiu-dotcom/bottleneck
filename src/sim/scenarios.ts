import type { Goal, Plan, Seg, Zone } from "./types.ts";

const s = (x1: number, y1: number, x2: number, y2: number): Seg => ({ a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });
const exit = (id: string, name: string, x1: number, y1: number, x2: number, y2: number): Goal => ({ id, name, kind: "exit", ...s(x1, y1, x2, y2) });
const zone = (id: string, name: string, x: number, y: number, w: number, h: number, count: number, over: number, goal: string): Zone => ({ id, name, x, y, w, h, count, over, goal });

export interface Scenario { key: string; title: string; story: string; plan: Plan }

export const SCENARIOS: Scenario[] = [
  { key: "club", title: "Nightclub, one way in mind", story: "420 people head for the door they came in by. Two other exits stand unused.",
    plan: { name: "Nightclub", w: 30, h: 20, urgency: 0.6, duration: 150,
      walls: [s(8, 0, 8, 6), s(20, 13, 30, 13), s(12, 9, 16, 9), s(12, 9, 12, 11), s(16, 9, 16, 11), s(12, 11, 16, 11)],
      goals: [exit("main", "Main door", 0, 9, 0, 10.8), exit("side", "Side exit", 23, 0, 25, 0), exit("back", "Back exit", 30, 5, 30, 6.6)],
      zones: [zone("floor", "Dance floor", 10, 1, 17, 7, 300, 0, "main"), zone("bar", "Bar", 17, 9.5, 11, 3, 80, 0, "main"), zone("lounge", "Lounge", 2, 13, 12, 5, 40, 0, "nearest")] } },
  { key: "gate", title: "Temple gate, both directions", story: "Visitors arrive as others leave, and everyone shares one gate.",
    plan: { name: "Temple gate", w: 40, h: 24, urgency: 0.3, duration: 180,
      walls: [s(20, 0, 20, 10.7), s(20, 13.3, 20, 24), s(26, 0, 26, 5), s(26, 19, 26, 24)],
      goals: [exit("shrine", "Shrine", 40, 8, 40, 16), exit("street", "Street", 0, 8, 0, 16)],
      zones: [zone("in", "Arriving", 1, 3, 9, 18, 430, 100, "shrine"), zone("out", "Leaving", 30, 3, 9, 18, 370, 100, "street")] } },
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
];
export const blank = (): Plan => ({ name: "My plan", w: 30, h: 20, urgency: 0.3, duration: 120, walls: [], goals: [], zones: [] });
