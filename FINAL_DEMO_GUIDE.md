# Faculty Demonstration & Viva Guide — COA Pipeline Simulator (V12)

## Launch
Run `python -m http.server 8000` in this folder and open http://localhost:8000 in Chrome or any modern browser.

## Step-by-Step Viva Demo Sequence

1. **Default Sample Program**:
   - Click **Run simulation** and click **Last cycle ⇥** (or step with **Next cycle →**).
   - Verify metrics: **15 cycles**, **9 retired instructions**, **1 stall cycle**, **7 forwarded operands**, **CPI = 1.67**.
   - Check architectural state at Cycle 15: `R1=5`, `R2=7`, `R3=12`, `R4=12`, `R5=24`, `R6=19`, `R7=20` and `M[0]=12`.

2. **Data Forwarding Demonstration**:
   - Uncheck **Enable data forwarding** (with Auto-run ON).
   - Observe stall cycles increase as RAW dependencies require full bubble insertion in ID/EX.
   - Click the **ALU** demo button under Quick Load Examples; step through cycles to observe green dashed bypass routes in the datapath.

3. **Load-Use Hazard Stall**:
   - Click the **Load-Use** demo button (`LW` followed immediately by dependent `ADD`).
   - Step to Cycle 4/5: observe that even with forwarding enabled, a 1-cycle stall bubble must be inserted in EX because memory data is only available at the end of the MEM stage.

4. **Memory Store & Read-Back**:
   - Click the **Store** demo button (`SW` followed by `LW`).
   - Run to final cycle: inspect the **Data Memory** panel showing `M[2] = 17` with green modification highlight.

5. **Branch Resolution & Pipeline Flushing**:
   - Click the **Branch** demo button (`BEQ` taken).
   - Step through the branch resolution in EX: observe red flush indicators on younger instructions in IF and ID, and PC redirect.

6. **Branch Predictor Comparison (Viva Highlight)**:
   - Click the **Loop Demo** button (4 rounds of `T T T N`).
   - Compare predictor options from the dropdown:
     - **Static (Predict Not Taken)**: 83 cycles, 15 branch mispredictions.
     - **Dynamic (1-Bit Predictor)**: 73 cycles, 10 branch mispredictions.
     - **Dynamic (2-Bit Saturating Predictor)**: 67 cycles, 7 branch mispredictions (hysteresis avoids double penalty on loop exits).
   - Inspect the **Branch Predictions** trace table to observe 2-bit state transitions (`Strong NT` → `Weak NT` → `Weak T` → `Strong T`).

7. **Structural Hazard (Shared Memory Port)**:
   - Check **Use shared memory port** for a program with memory accesses.
   - Observe that IF waits whenever MEM accesses data memory, modeling a single unified memory bus.

8. **Auto-Run vs. Manual Mode**:
   - Uncheck **Update results automatically**.
   - Change predictor or configuration: observe the amber *"Changes pending"* banner while existing simulation metrics remain visible.
   - Click **Run simulation** to apply.

9. **Non-Pipelined Sequential Baseline**:
   - Inspect the **Non-Pipelined Performance Comparison** card:
   - For default sample: `9 retired × 5 slots = 45 sequential cycles` vs. `15 pipelined cycles` yielding a **3.00× modeled speedup** (`30 cycles saved`).

## Educational Architecture Notes
- Single-issue in-order 5-stage RISC pipeline (IF, ID, EX, MEM, WB).
- Word-addressed data memory (64 cells).
- Register `R0` is architecturally hardwired to 0.
- All 25 automated CPU engine regression tests pass via `node --test test.mjs v8-regression.test.mjs`.
