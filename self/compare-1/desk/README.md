# desk
Keeps the orders of a small shop in one file. Three people use it all day from the command line.

```
desk add "Ada Lovelace" "Lamp:49.90:2" "Bulb:3.50:4" --discount 10
desk list [--customer ada] [--open]
desk send 3
desk cancel 3
desk month 2026-03
desk export orders.csv
```

- The discount is a percentage. It is taken off the goods, and 20 % tax is added to what is left. Amounts are rounded to cents once, at the end.
- An order that was sent cannot be cancelled.
- Searching for a customer ignores capital letters.
- `month` adds up what was sold in a month. Cancelled orders do not count.
- `export` writes a table that a spreadsheet can open.
- Orders are in `orders.json` in the current folder, or where `DESK_FILE` says.
