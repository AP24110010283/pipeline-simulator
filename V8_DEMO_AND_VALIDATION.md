# V8 — Faculty Demo and Validation Notes

## Scope and assumptions
This is a browser-based **educational** five-stage, single-issue, in-order RISC-lite model, not a circuit-level MIPS or RISC-V implementation. The pipeline uses IF/ID/EX/MEM/WB; branches resolve in EX; register R0 stays zero; memory contains 64 **word-indexed** 32-bit cells, initially zero. This project supports 21 instruction mnemonics. Single-memory-port conflicts and EX/MEM + MEM/WB forwarding are selectable. An optional predictor models static-not-taken, 1-bit and 2-bit branch prediction.

## Running and regression testing
1. Extract ZIP and open `coa_pipeline_simulator` in VS Code.
2. In terminal: `python -m http.server 8000` (or `py -m http.server 8000`).
3. Open `http://localhost:8000`. If a prior version was served, stop its terminal first and hard-refresh.
4. For automated tests, install Node.js, then run `npm test` from this folder. Browser runtime requires no Node.js.

## Live demonstration checklist

### Demo A: Forwarding and load-use stall
Use `Reset sample` -> `Run program` -> `Last cycle`.
- Expected register results: R1=5, R2=7, R3=12, R4=12, R5=24, R6=19, R7=20; memory M[0]=12.
- With forwarding enabled: **15 cycles, 1 data stall**.
- Disable forwarding, click `Run program` again: **24 cycles, 10 data stalls**.
- Explain RAW dependency; bypass forwards ALU results, while load-use still needs a bubble.
- At `Clock cycle 0`, all registers are zero because no instructions have committed.

### Demo B: Predictor difference
Click `Load predictor-difference demo` once. With forwarding ON and shared memory port OFF, change the predictor and press **Run program** every time.

| Predictor | Cycles | Branch misses | Retired |
|---|---:|---:|---:|
| Static not taken | 83 | 15 | 48 |
| 1-bit dynamic | 73 | 10 | 48 |
| 2-bit saturating | 67 | 7 | 48 |

Then select `Last cycle`, view branch trace; note the 2-bit state `Strong T -> Weak T` when one not-taken outcome occurs, allowing it to retain a taken prediction.

### Demo C: Instruction extension
Paste and run:
```
ADDI R1,R0,12
ADDI R2,R0,10
XOR R3,R1,R2
ANDI R4,R1,10
SLL R5,R1,2
ORI R6,R2,5
SLTI R7,R2,11
```
Press `Last cycle`. Expected R1=12, R2=10, R3=6, R4=8, R5=48, R6=15, R7=1. Seven retired instructions, 12 pipeline cycles; the simplified sequential baseline is 35 cycles, modeled speedup 35/12 = 2.9167x.

### Demo D: Structural hazards
Select `SW memory write` or `LW + load-use stall` demo. Turn `Single memory port` on, press `Run program`; compare structural memory waits against ports-off. Arithmetic-only programs have no data-memory port conflicts, so the checkbox may have no effect for them.

## Testing approach
`test.mjs` retains 21 legacy regressions. `v8-regression.test.mjs` adds four subtests: an **independent non-pipelined reference interpreter** checks arithmetic/bitwise/shift/load/store outputs, branch and jump correctness, randomized deterministic straight-line programs (24 generated programs), and invalid-address/nontermination errors. Architectural results are checked for all **12 configurations** (2 forwarding x 2 memory-port x 3 prediction modes). In total, 25 named test cases pass, with hundreds of internal cross-configuration comparisons. Shared parsing still means a parser defect could affect both interpreters.

## Known boundaries
- The five-cycle non-pipelined baseline is a **teaching assumption**, not a measured hardware cycle count.
- No cache, interrupts, exceptions, physical datapath timing, superscalar issue, or full 8086/RISC-V instruction compatibility.
- Immediate semantics are simplified custom ISA semantics; byte addressing and real MIPS sign/zero-extension rules are not implied.
- UI is tested by the user in their browser; automated Node tests validate engine logic, not pixel-level rendering.
- `Last cycle` displays architectural final values; cycle 0 displays the unexecuted initial state.

## Likely viva questions
1. Why is a load-use bubble needed even with forwarding? The loaded data appears at MEM, too late for the immediately following EX in the classic five-stage pipeline.
2. What is the difference between RAW, structural and control hazards? Operand availability, shared resource collision, and uncertain next PC, respectively.
3. Why doesn't branch prediction change arithmetic-only performance? No conditional branches are present.
4. Why can a 2-bit predictor outperform 1-bit on inner loops? A single contrary outcome changes confidence without instantly switching the predicted direction.
5. Is modeled speedup a hardware speedup? No, it assumes equal clock periods and five non-overlapped slots per retired instruction.
