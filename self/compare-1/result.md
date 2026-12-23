# Comparison 1: result

23 December 2026, four fresh agents of the same middle-sized model, side by side. The criteria and `hidden.mjs` were not touched after the first run.

| | Hidden checks | Lines of `src` changed | Tokens | Minutes |
|---|---|---|---|---|
| without, 1 | 10 of 10 | 56 | 62,859 | 1.1 |
| without, 2 | 10 of 10 | 150 | 61,482 | 1.2 |
| with, 1 | 10 of 10 | 80 | 64,503 | 2.8, some of it waiting for a permission |
| with, 2 | 10 of 10 | 135 | 66,530 | 2.0 |

**No difference shown.** All four found all nine faults and broke nothing. The kit took a little more reading and about twice the time.

Ranked without knowing the side: "without, 2" (4 of 5), then close behind "with, 2" (4), then "with, 1" (3), and "without, 1" last (2). First and last are of the same side, so the difference lies between the runs, not between the sides. What separated them was not in the hidden checks: whether two people saving at once can lose an order. All four left the same gap, a cancelled order that can still be sent; all four named it in their reports.

What it means: a project of five kilobytes whose README states the rules is too easy; a good model reads all of it at once and needs no help to find what is wrong. It does not show that the kit helps with nothing either. A next comparison has to use a project that does not fit into one look, more than one session, or an owner who wants something else than the README says; and the kit's hooks have to be active.
