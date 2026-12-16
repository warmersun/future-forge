# Personal quests

A personal quest is a playable tile with `focus: "personal"`. It is about one fictive person whose work is changing because emerging technologies are getting cheaper and more capable. It is not an instance of a global problem. World quests omit `focus` and keep `local` / `global` / `support`.

Set `focus` on the tile or under `mission`.

## The person

`character` is required. A world tile must not carry it (`character_unexpected`).

| Field | Cap | |
| --- | --- | --- |
| `name` | 80 | |
| `role` | job title, 80 | |
| `standing` | `worker`, `lead`, or `manager` | |
| `skills` | 280 | what they can already do |
| `interests` | 280 | what they want the work to be |
| `situation` | 500 | savings, who decides, what happens if they do nothing |

`mission.place` is the workplace or the kitchen table. If `mission.stakeholder` is empty, the game fills it from name and role.

Standing is the buy-in prior:

- `worker` — an in-house move eases buy-in only when it fits work they already do, or the situation names a champion. A company-wide program can worsen buy-in.
- `lead` — a pilot inside their team can ease buy-in.
- `manager` — a pilot they can fund or allow inside their authority can ease buy-in.

## Meters

Use only `livelihood`, `fulfillment`, and `buyIn`. Mixing these with `local`, `global`, or `support` fails `pressure_mixed_focus`. Omit a key to leave that meter off.

| Key | New-tile clock | Meaning |
| --- | --- | --- |
| `livelihood` | 3, rise 1, hold at 1 | Personal runway. At 5 they cannot cover necessities. |
| `fulfillment` | 2, rise 0, hold at 1 | Match to skills and interests. Rise above 0 warns `pressure_fulfillment_rises`. |
| `buyIn` | 2, rise 0, hold at 1 | Whether this move can get a yes at work. Rise above 0 warns `pressure_buyin_rises`. |

Livelihood should start hotter than the other meters (`pressure_livelihood_not_hotter`). Each meter needs a `description`.

The learner does not pick Stay or Side-gig first. The pathway is the choice, including a hybrid. Livelihood and fulfillment always count. Buy-in counts only when the move needs the employer. An independent move can win without moving buy-in. Any meter at 5 ends the run: out of money, the work is unbearable, or the workplace shuts it down.

## Brief and grounding

Required brief headings: **The person**, **The place**, **What's changing**. Optional: **Your job**. A **The bigger problem** heading warns `personal_bigger_problem` and fails the shape check.

Grounding headings: **The work**, **Technologies**, **Standing**, **Honest limits**. Honest limits stay inside the first 3000 characters. World headings warn `grounding_unknown_heading`.

`spotlight.techId` stays required. It is the capability arriving at the job, not the move the learner must use. `suggestedWhy` names a meter label on this tile (Runway, Fit, The company, or whatever you labeled).

## Companion

`pressureLinks` on a personal quest use `livelihood`, `fulfillment`, and `buyIn`. A world link fails `exploration_unknown_pressure`.

Worked tile: `test/fixtures/quests/personal-night-shift.json`.
