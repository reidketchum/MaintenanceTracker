# Fill Line Shift Toolkit: prototype and port plan

`fill-line-toolkit.html` is a standalone simulator (open it in any browser). It shows the supervisor tools working together on a simulated 10-hour shift before anything is built into the app.

## Tools

| Tool | What the supervisor does | What it feeds |
|---|---|---|
| Downtime Logger | Taps a reason when the line stops, then taps "Line running again" | Availability loss by reason, Pareto, timeline |
| Time Study | Lists job steps, marks each "line stopped" or "line running", then times with a lap stopwatch | Average, min, max, inconsistency flag, standard time, SMED savings per shift |
| Turret speed check | Times one turret revolution of a marked valve | Actual BPM vs rated, bottles lost per hour and per shift |
| Counter speed check | Reads the counter, waits 60 s, reads again | Same as above |
| Micro-stop tally | One tap per short stop | Performance loss |
| Reject tally | +1 / +10 per reject reason | Quality loss |
| Fill weight check | Enters gross weights | Net mL, σ, giveaway L and $ per shift and year, underfill compliance flags, suggested set point (label + 2σ) |
| Shift Board | Read-only | OEE, A/P/Q, projected cases vs target, loss breakdown, hour-by-hour board |
| What-If | Sliders for % recovery per loss | Added cases, $ per shift, week and year, new OEE |

## OEE model (`calc()` in the HTML is the reference implementation)

- Planned production time (PPT) = elapsed − planned breaks
- Availability = run time ÷ PPT. Counts stops ≥ micro-stop cutoff (default 2 min).
- Performance = total count ÷ (run time × rated BPM). Counts short stops and slow running.
- Quality = good ÷ total
- OEE = A × P × Q = good ÷ (PPT × rated)
- Loss in bottles: downtime min × rated; micro = (short stops + tapped micro-stop time) × rated; speed = ideal − total − micro; quality = rejects.
- **Invariant:** good + Σ losses = PPT × rated. Unit-test this.

Audit results on the simulator: the invariant holds to 0 bottles over a full 600-min shift; A×P×Q matches good ÷ capacity; the hourly bucket sum equals the total count.

## Proposed Supabase tables (all FK `line_id → production_lines.id`)

```
shift_runs              id, line_id, sku, shift_start timestamptz, shift_hours, rated_bpm, target_oee,
                        breaks jsonb, supervisor_id → users.id
downtime_events         id, shift_id, reason_code, started_at, ended_at, note, observation_id → observations.id (nullable)
micro_stops             id, shift_id, at, seconds
reject_counts           id, shift_id, reason_code, qty, at
speed_checks            id, shift_id, at, method ('turret'|'counter'), bpm
fill_samples            id, shift_id, at, gross_g, tare_g, sg, valve_no (nullable)
time_studies            id, line_id, name, allowance_pct, created_by
time_study_steps        id, study_id, seq, name, type ('internal'|'external')
time_study_observations id, study_id, step_id, run_no, seconds (nullable = skipped)
downtime_reasons        code, label, category ('changeover'|'breakdown'|'flow'|'support')   -- editable per site
```

Production count should come from the filler PLC counter when available. Manual counter entry is the fallback.

## Port steps

1. `src/utils/oee.ts`: port `calc()`, `evDur()` and `brkOv()` as pure functions, plus tests for the invariant.
2. Migration for the tables above, with RLS matching the existing `observations` policies.
3. Add a `production` tab to `ProductionLinePage.tsx` containing: ShiftBoard, DowntimeLogger, TimeStudy, SpeedCheck, QualityCheck, WhatIf.
4. Downtime events in the breakdown category get a "Create work order" button that inserts into `observations`.
5. Use Supabase realtime on `downtime_events` so the board updates on every tablet on the line.

## Engineering notes

- The fill set-point suggestion (label + 2σ) is a starting point only. Confirm it against your net-contents requirements (e.g. NIST HB 133 average and MAV rules) before adjusting.
- Before counting What-If gains, check that the downstream packer and palletizer can absorb the higher rate.
- The micro-stop cutoff is set per site. Keep it the same across lines so OEE stays comparable.
