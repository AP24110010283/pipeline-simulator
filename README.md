# Pipeline Lab — Final Submission (V10)

# Pipeline Lab V10 — Auto-run and Manual-run controls

## What's new in V10

- **Auto-run when settings change** is checked by default. Changing the predictor, forwarding, or single-memory-port option immediately recomputes the program. It does **not** start animation.
- Uncheck **Auto-run** for manual mode. Settings changes (and loading built-in demos/resetting the sample) remain pending until **Run program** is clicked. Metrics, comparison table, diagram, register snapshots, and trace continue showing the *last applied run* in the meantime.
- Editing the assembly editor is always applied via **Run program**, even in auto-run mode, so incomplete code is not simulated on every keystroke.
- The status below the toggle explicitly shows when changes are pending.
- **Auto play** is a separate clock-cycle animation control and does not alter auto-run behavior.

## Run on Windows

Extract the ZIP, open `coa_pipeline_simulator` in VS Code, and run `python -m http.server 8000` in its terminal. Open http://localhost:8000 in Chrome. If port 8000 is in use, stop the previous server with Ctrl+C.

## Tests

`npm test` (requires Node.js) runs the existing 25 automated CPU engine / regression tests. Browser UI state should additionally be checked manually using the checklist in `V10_MANUAL_UI_TESTS.md`.

---

# Pipeline Lab — CSE 305 COA Mini Project

A standalone browser-based five-stage CPU pipeline visualizer. **No npm install or cloud account required.**

## Start

1. Install Python 3 (or use any static HTTP server).
2. Open a terminal inside this folder.
3. Run `python -m http.server 8000` (on Windows, `py -m http.server 8000` also works).
4. Visit http://localhost:8000 in Chrome/Edge.

For automated tests, run `node --test test.mjs` (requires Node.js 18+).

## Features completed

- Five in-order stages: IF, ID, EX, MEM, WB; cycle snapshots and timing diagram
- 8 architectural registers (R0 always zero), 64 word-addressed data cells
- ADD, SUB, AND, OR, SLT, ADDI, LW, SW, BEQ, BNE, J, NOP
- Labels, editable assembly input, error messages
- Optional EX/MEM and MEM/WB ALU forwarding; load-use stall; RAW stalls without forwarding
- Static predict-not-taken, branches resolved in EX, younger-stage flushing
- Cycle stepping, seeking, autoplay, register/memory view, CPI and stalls/forwarding totals

## Architecture notes / limitations

This is a conceptual model, not an actual 8086 or complete MIPS emulator. Memory is word-indexed and uses one-cycle latency; there is no caching, structural-memory-port hazard, branch predictor toggle, separate per-stage control-signal viewer, or backward pipeline time travel with memory side effects (snapshots are used for display). CPI is cycles / retired instructions; flushing counts wrong-path instructions. All results are 32-bit signed integers. Static predict-not-taken branch penalty is shown as flushing IF and ID when a branch resolves in EX. Stalls hold IF and ID while inserting an EX bubble. Forwarding is resolved at EX at the operand-use point.

## Course alignment

CSE 305: Unit 1 instruction set and performance; Unit 2 instruction flow and datapath; Unit 3 instruction pipeline, RAW hazards, data forwarding, stalls, branches, CPI. The exact choice of the classical 5-stage pipeline and RISC-lite ISA follows the supplied project proposal, rather than requiring 8086 instruction compatibility.

## Next improvements

Add a separate structural hazard scenario, selectable branch prediction policy, side-by-side run comparison, animated forwarding paths, test coverage for all opcodes and branching edge cases, and a faculty-ready demo/report.

## Version 2 — additional demo features

- Select static predict-not-taken, one-bit predictor or two-bit saturating predictor. Predictors are indexed by instruction address, initially not-taken, updated at branch resolution in EX. Incorrect predictions flush younger work and redirect PC.
- Optional **single shared memory port** makes instruction fetch wait when MEM accesses data memory (structural hazard). Data operations still complete in MEM.
- **Configuration comparison** table for chosen settings, forwarding off, static baseline, and separate-port mode.
- Color-coded hazard and forwarding event messages plus a viva demo guide.
- 9 automated tests verifying loop predictions and structural contention in addition to original tests.

### Sample for branch prediction experiments

```asm
ADDI R1, R0, 0
ADDI R2, R0, 10
loop: ADDI R1, R1, 1
BNE R1, R2, loop
```

Choose each branch predictor from dropdown. The prediction counters differ (a static predictor repeatedly misses taken branches).

### Educational limitations

This is a **software illustration** of the classic 5-stage RISC pipeline, not a physical CPU, cycle-accurate MIPS implementation, or 8086 emulator. Branch policy comparison uses a basic per-instruction predictor, a branch resolution at EX, and no advanced speculation. The structural-hazard setting models one port for both instruction fetch and data memory. Performance comparisons are most meaningful when instruction retirement counts and final architectural outputs agree. Timing-diagram instruction rows identify program addresses; loops reusing an address may appear as one row rather than distinct dynamic instruction instances. Test the UI in the browser after extraction.


## Version 3: Branch Prediction Inspector
Click **Load predictor-difference demo** and select Static, 1-bit, or 2-bit predictor.
For the included repeated inner loop (pattern T T T N per round), the results with forwarding enabled and separate ports are:
- Static: 83 cycles, 15 branch misses
- 1-bit: 73 cycles, 10 branch misses
- 2-bit: 67 cycles, 7 branch misses
Use **Next** / **Last cycle** to inspect each resolved branch, its predicted and actual outcome, and the predictor state before and after resolution.

Run tests: `node --test test.mjs`.

## V4: Interactive CPU datapath

The V4 datapath panel, above the timing diagram, depicts IF, ID, EX/ALU, MEM and WB with four inter-stage register blocks (IF/ID, ID/EX, EX/MEM, MEM/WB). Blue blocks and wires show occupied stages; green dashed bypasses show actual forwarded operands that the EX operation used in the selected clock transition. Its detail strip reports operand values and sources, ALU results, memory reads/writes, and register commits. The pipeline register inspection cards show instruction identity in each inter-stage register.

**Timing convention:** occupancy boxes show post-edge stage state for the selected snapshot. ALU/MEM/WB action details are operations performed during that edge using the previous stage state. These are intentionally not the same instruction in all cases. This is an educational flow diagram rather than transistor-level hardware wiring.

Run `node test.mjs` to verify 12 automated engine tests including two V4 datapath tests. Start a local webserver using `python -m http.server 8000` and open `http://localhost:8000`.

## V5 — instruction-aware datapath

Four demo buttons above the datapath load small ALU/forwarding, load-use, store, and taken-branch programs. The datapath has a fixed hardware topology, while highlights change by selected clock: purple EX ALU paths, green load/store memory path, amber branch PC redirect, dashed green data bypasses, and a red stall/flush status label. The colored badges describe the instructions/events processed on that clock edge. Use **Next** from cycle zero to inspect active cycles; the final drained cycle is intentionally quiet. The diagram is a schematic educational visualization rather than an electrically complete datapath circuit.


## V6 — correctness review and non-pipelined baseline

The **Non-pipelined baseline and speedup** panel models each *retired* instruction executing sequentially through five slots (5 cycles/instruction), with no overlapping stages, and reports theoretical comparison cycles, selected pipeline cycles, saved cycles and speedup. It is explicitly a **teaching model**, not a measured CPU or a physically realistic non-pipelined latency estimate; it assumes equal clock periods. Formula: `(retired instructions × 5) / pipelined cycles`. Even SW/branches/NOP pay five slots for consistent comparison.

Verification additions: numerical baseline formula, output equivalence across forwarding settings, and empty-program handling. Important remaining limitations: dynamic loop instances share rows in the timing diagram; simplified memory and predictor timing; real processor clock frequencies and cache delays are not represented.

## Version 7 — ISA expansion and verification (2026-10-24)

V7 retains the previous datapath visualization, branch predictor inspector,
structural/data/control hazards, configuration comparisons, and educational
5-cycle non-pipelined baseline.

### Supported 21 instruction mnemonics

- Register operations: `ADD`, `SUB`, `AND`, `OR`, `XOR`, `NOR`, `SLT`
- Immediate operations: `ADDI`, `ANDI`, `ORI`, `SLTI`, `LUI`
- Shift operations: `SLL`, `SRL`, `SRA`
- Memory operations: `LW`, `SW`
- Control: `BEQ`, `BNE`, `J`, `NOP`

`SLL R3, R1, 2` shifts `R1` left by 2 bits into `R3`.
`SRL` is logical unsigned right shift; `SRA` is arithmetic signed right shift.
`LUI R3, 65535` writes `0xFFFF0000` (displayed as signed -65536).
This is an **educational custom RISC-lite ISA**, not full MIPS/RISC-V.
Immediate values are interpreted as JavaScript-safe integers; the simulator
stores signed 32-bit results. Memory addresses are word indices 0–63.

V7 adds validation for shift bounds, LUI immediate bounds, unsafe immediate
integers and out-of-program jump/branch targets.

Run the complete regression suite with:

```sh
npm test
```

The suite contains 21 tests, including the previous 15 regression cases and
6 new cases: ALU operations, signed/unsigned shift behavior, forwarding
precedence, config-equivalent outcomes, invalid operands, and overflow/R0.

Caveats: the baseline is deliberately simplified; branch handling assumes
EX-stage resolution and one-cycle memory. The suite provides coverage, not a
formal proof or measured hardware performance. Browser UI verification should
also be completed before submission.

## V8 validation and viva pack

V8 retains all previous features, adds clearer cycle-state guidance by the
register/memory panels, and expands engine validation with a separate
architectural reference interpreter. Run `npm test` for **25 automated tests**
(21 legacy + 4 new). The generated tests compare 24 seeded straight-line
programs with a reference interpreter under 12 processor configurations.
See `V8_DEMO_AND_VALIDATION.md` for demo programs, known limitations,
expected numbers, and viva Q&A. Current rendered UI panel headings say V8.

## Final UI simplification

The static sidebar Viva demo guide and Instructions panels were removed; they do not affect simulation. The simulator retains program input, configuration toggles, branch demo, run/reset, step navigation, autoplay, cycle seeking, instruction-type demo buttons, stage/datapath/branch inspector, comparison and baseline metrics, register and memory views.

## Manual-run contract

With auto-run unchecked, changing settings does not recompute results until Run program is clicked. Branch Inspector uses the last applied predictor selection, not the pending choice. Edited source always needs Run program.

## V11 – Minimal interface refresh

V11 simplifies the visual hierarchy, typography, contrast, buttons, cards and responsive layout without changing the simulator's CPU engine or user controls. All V10 features are retained. Launch `python -m http.server 8000` inside this folder and open `http://localhost:8000`. Automated engine regression tests: `npm test` (25 tests).

## V12 – Academic UI Redesign

V12 introduces a clean, minimalist developer tool interface tailored for university/academic project submission:
- Light neutral theme with white panels, subtle borders, restrained color palette, and dark charcoal typography.
- Explicit visual status for all 5 pipeline stages: Active, Stalled (RAW / Port contention), Flushed, Committed, and Empty/Bubble.
- Enhanced hardware datapath schematic with high-contrast operand bypass routes, stage occupancies, and latched pipeline registers.
- Reorganized layout prioritizing cycle execution, stages, and timeline above theoretical metrics.
- Preserved 100% of simulator engine logic, test suites (25/25 automated tests pass), and Auto-run / Manual-run contracts.
