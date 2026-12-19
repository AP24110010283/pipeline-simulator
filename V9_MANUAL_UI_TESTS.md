# V9 user-interface verification checklist

1. Open the app; Auto-run is checked by default.
2. Change branch predictor to 1-bit, then 2-bit. Results should update immediately; **Auto play** must not start.
3. Uncheck Auto-run. Change predictor to Static, forwarding OFF, and single-memory-port ON. Observe **Changes pending**. Top totals, comparison, branch trace and register snapshots should continue showing the previous *applied* simulation.
4. Click **Run program**. Pending message clears; metrics and comparison change to the chosen options, and clock snapshot resets to cycle 0.
5. Keep manual mode OFF (checkbox unchecked); click an ALU demo, predictor demo, and Reset sample. Each loads/changes editor without recomputing until **Run program** is clicked.
6. Edit source text with Auto-run ON. It should say pending; Run program applies edits.
7. Check **Auto-run** again while settings are pending. The simulation should apply them immediately.
8. Confirm Next / Previous / Last cycle / Auto play still work independently of the calculation mode.
9. Run `npm test` for CPU correctness regression.

Note: these browser UI checks require interactive browser verification; the automated engine suite does not exercise a real browser.
