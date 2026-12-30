# Bottleneck

[![Test and deploy](https://github.com/abhichiu-dotcom/bottleneck/actions/workflows/deploy.yml/badge.svg)](https://github.com/abhichiu-dotcom/bottleneck/actions/workflows/deploy.yml)

Draw a venue, watch where its crowd gets dangerous, and find the single change that helps most.

**[Open the live app](https://abhichiu-dotcom.github.io/bottleneck/)**. It runs entirely in your browser. There's no account, and nothing is uploaded.

![A nightclub where 420 people head for one door](docs/nightclub.png)

> This is a learning tool. It can't certify that a venue is safe. For a real event, use qualified crowd-safety professionals and your local rules.

## What it does

- **Simulates every person separately**, 100 times a second. Jams and lanes come from people reacting to each other and are not scripted.
- **Shows the danger** as crowd density over time, with the worst moment and place marked.
- **Tests fixes for you**: wider doors, new exits, barriers, better directions and staggered arrivals.
- **Lets you draw your own plan** and share it as a link. The whole plan is stored in the link.

It comes with seven example venues:

| Venue | What goes wrong |
|---|---|
| Nightclub | Everyone heads for the door they came in by |
| Church | One service lets out as the next one arrives |
| Concert | People at the back press towards the stage |
| Stadium | 1,100 people leave a stand at once |
| Subway | Two trains empty towards the same stairs |
| School hallway | Four streams of students cross in one place |
| Black Friday | A whole line goes for the same table of TVs |

The layouts and crowd sizes are made up to show different problems. They aren't real places.

![A church where one service lets out as the next arrives](docs/church.png)

## Choosing a fix fairly

Trying many changes and keeping the best one makes luck look like improvement. Bottleneck treats the search as an experiment:

1. Each change is tried on the same simulated people as the original plan, so a difference comes from the change and not from who turned up.
2. The best six are tried on more crowds.
3. The winner is judged on **eight new crowds** that had no part in choosing it, with a 95% interval from a paired t-test. If the improvement could be luck, the app says so.

A change that stops people getting out is thrown away, even if it looks calm.

![Widening the main door, before and after, on eight new crowds](docs/fix.png)

In the nightclub, widening the main door by 1 m cut the time people spent in danger by 85%. Sending everyone to their nearest exit cut it by about 54%, with no building work.

## Checked against real measurements

People walking through a narrowing, compared with [laboratory experiments](https://arxiv.org/abs/0911.4350):

| Door width | People per second, model | Measured | Queue density (people/m²), model | Measured |
|---|---|---|---|---|
| 0.9 m | 1.45 | 1.71 | 5.8 | 5.5 |
| 1.2 m | 1.78 | 2.28 | 5.7 | – |
| 1.6 m | 2.72 | 3.04 | 5.6 | 4.8 |
| 2 m | 3.75 | 3.80 | 5.4 | – |
| 2.5 m | 4.76 | 4.75 | 5.1 | 3.5 |

Where it is weaker:

- Flow through narrow doors is up to 22% too low.
- Queues at wide doors are packed too tightly.
- Speed is right in open space, but people walk too fast in moderately dense moving crowds (0.89 m/s against a reference of 0.47 m/s at 2.4 people/m²).
- It leaves out falls, stairs, slopes, wheelchairs, children, and groups who stay together.
- It tests one change at a time, never combinations.

Run `npm run validate` to repeat these checks.

## How it works

| Part | Approach |
|---|---|
| Contact between people | The model of [Helbing, Farkas and Vicsek (2000)](https://arxiv.org/abs/cond-mat/0009448), plus pace matching, a stride limit and side-stepping |
| Finding the way | Fast-marching travel times on a 25 cm grid |
| Speed | Web Workers run many crowds at once |
| Danger | 6 people per square metre or more, averaged over about one square metre |
| Interface | React, TypeScript and Canvas |

```
src/sim/   simulation, example venues, fix search, workers
src/ui/    plan editor, timeline, results
tests/     physics, fix search and share-link tests
scripts/   comparison with measurements
```

## Run it yourself

You need Node 22.18 or newer.

```bash
npm install
npm run dev
npm test
```

Every push to `main` is tested, built and published to GitHub Pages.

## Related work

Several good crowd simulators already exist, including [Vadere](https://www.vadere.org) and [JuPedSim](https://www.jupedsim.org) for research. Bottleneck is much simpler. Its focus is comparing fixes fairly and explaining the result.

Built with AI assistance.
