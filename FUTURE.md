# Future features

Ideas that are parked, not planned. Nothing here is decided; an entry only records the idea and
what we know so far.

## Ferries on a leg

Show when a leg involves a ferry, and visualise it somehow (no design yet).

What we know:

- The ORS **matrix** request we use for times only returns numbers – it can't tell whether a
  ferry is involved.
- The ORS **directions** request can: `extra_info: ["waytype"]` marks ferry stretches
  (waytype 9), with their length. Example: Rotterdam → Newcastle came back as 912 km,
  11h 18min, with 42 km ferry – i.e. driving via France and crossing at Dover, *not* the
  IJmuiden–Newcastle overnight ferry.
- Directions is one request per pair, so checking every pair is expensive on the free quota.
  Checking only legs on the planned route (and caching per pair, like the times) would be cheap.
- Ferry times come from OpenStreetMap's typical crossing duration: no waiting, boarding or
  timetables.
- Directions also supports avoiding ferries; the matrix doesn't.
- Visualisation must not rely on colour alone (see AGENTS.md).
