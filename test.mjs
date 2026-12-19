import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulate,SAMPLE,performanceBaseline} from './engine.mjs';
test('sample executes and memory stores/loads correctly',()=>{for(const forwarding of [true,false]) {const r=simulate(SAMPLE,{forwarding});assert.equal(r.regs[3],12);assert.equal(r.regs[4],12);assert.equal(r.regs[5],24);assert.equal(r.regs[6],19);assert.equal(r.regs[7],20);assert.equal(r.memory[0],12);}});
test('forwarding avoids ALU dependency stalls',()=>{const src='ADDI R1,R0,3\nADD R2,R1,R1\nADD R3,R2,R1';const a=simulate(src,{forwarding:true}),b=simulate(src,{forwarding:false});assert.deepEqual(a.regs,b.regs);assert.equal(a.stalls,0);assert(b.stalls>0);assert(a.cycles<b.cycles);});
test('load use needs a stall even with forwarding',()=>{const r=simulate('ADDI R1,R0,9\nSW R1,0(R0)\nLW R2,0(R0)\nADD R3,R2,R1');assert.equal(r.regs[3],18);assert.equal(r.stalls,1);});
test('branch flushes wrong-path instructions',()=>{const r=simulate('ADDI R1,R0,1\nBEQ R1,R1,skip\nADDI R2,R0,99\nskip: ADDI R3,R0,4');assert.equal(r.regs[2],0);assert.equal(r.regs[3],4);assert(r.flushes>0);});
test('zero register is constant',()=>{const r=simulate('ADDI R0,R0,44\nADD R1,R0,R0');assert.equal(r.regs[0],0);assert.equal(r.regs[1],0);});
test('one-bit and two-bit prediction preserve loop execution',()=>{
  const src='ADDI R1,R0,0\nADDI R2,R0,6\nloop: ADDI R1,R1,1\nBNE R1,R2,loop\nSW R1,4(R0)';
  for(const branchPrediction of ['not-taken','one-bit','two-bit']){
    const x=simulate(src,{branchPrediction});
    assert.equal(x.regs[1],6);assert.equal(x.memory[4],6);assert.equal(x.retired,15);
  }
});
test('dynamic predictors can reduce mispredictions for repeated taken loop',()=>{
  const src='ADDI R1,R0,0\nADDI R2,R0,10\nloop: ADDI R1,R1,1\nBNE R1,R2,loop';
  const baseline=simulate(src,{branchPrediction:'not-taken'});
  for(const branchPrediction of ['one-bit','two-bit']){
    const dynamic=simulate(src,{branchPrediction});
    assert.deepEqual(dynamic.regs,baseline.regs);
    assert(dynamic.mispredictions<baseline.mispredictions);
  }
});
test('one shared memory port causes fetch waits but keeps output identical',()=>{
  const src='ADDI R1,R0,5\nSW R1,0(R0)\nLW R2,0(R0)\nADD R3,R2,R1\nADDI R4,R0,8\nADDI R5,R0,9';
  const a=simulate(src),b=simulate(src,{singleMemoryPort:true});
  assert.deepEqual(a.regs,b.regs);assert.deepEqual(a.memory,b.memory);
  assert(b.structuralStalls>0);assert(b.cycles>=a.cycles);
});
test('branch not taken stays on sequential path',()=>{
 const src='ADDI R1,R0,5\nBEQ R1,R0,skip\nADDI R2,R0,42\nskip: ADDI R3,R0,9';
 for(const branchPrediction of ['not-taken','one-bit','two-bit']){
   const x=simulate(src,{branchPrediction});assert.equal(x.regs[2],42);assert.equal(x.regs[3],9);
 }
});

test('predictor inspector trace and repeated-loop demo differentiate 1-bit and 2-bit',()=>{
 const src=`ADDI R2,R0,4
ADDI R4,R0,0
ADDI R5,R0,4
outer: ADDI R1,R0,0
inner: ADDI R1,R1,1
BNE R1,R2,inner
ADDI R4,R4,1
BNE R4,R5,outer
ADDI R6,R4,1`;
 const staticRun=simulate(src,{branchPrediction:'not-taken'});
 const one=simulate(src,{branchPrediction:'one-bit'});
 const two=simulate(src,{branchPrediction:'two-bit'});
 assert.deepEqual(one.regs,two.regs);
 assert.equal(two.regs[6],5);
 assert(staticRun.mispredictions>one.mispredictions);
 assert(one.mispredictions>two.mispredictions);
 for(const run of [staticRun,one,two]){
  assert.equal(run.branchTrace.length,run.branches);
  assert.equal(run.branchTrace.filter(b=>!b.correct).length,run.mispredictions);
  assert(run.branchTrace.every(b=>typeof b.cycle==='number'&&typeof b.actual==='boolean'));
 }
});

test('V4 exposes actual forwarded operand values and source for datapath', () => {
  const x=simulate('ADDI R1, R0, 5\nADD R2, R1, R1');
  const traces=x.history.flatMap(h=>h.datapath?.executed?[h.datapath.executed]:[]);
  const add=traces.find(t=>t.instruction==='ADD R2, R1, R1');
  assert.ok(add);
  assert.equal(add.result,10);
  assert.equal(add.operands.length,2);
  assert.ok(add.operands.every(o=>o.value===5));
  assert.ok(add.operands.some(o=>o.from==='EX/MEM'||o.from==='MEM/WB'));
});

test('V4 reports real memory and write-back operations', () => {
  const x=simulate('ADDI R1, R0, 12\nSW R1, 0(R0)\nLW R2, 0(R0)');
  const accesses=x.history.flatMap(h=>h.datapath?.memAccess?[h.datapath.memAccess]:[]);
  assert.ok(accesses.some(a=>a.kind==='write'&&a.address===0&&a.value===12));
  assert.ok(accesses.some(a=>a.kind==='read'&&a.address===0&&a.value===12));
  const writebacks=x.history.flatMap(h=>h.datapath?.writeback?[h.datapath.writeback]:[]);
  assert.ok(writebacks.some(a=>a.register==='R2'&&a.value===12));
});


test('V6 baseline uses exactly five non-overlapping slots per retired instruction',()=>{
 const x=simulate('ADDI R1,R0,2\nADD R2,R1,R1\nSW R2,0(R0)');
 const b=performanceBaseline(x);
 assert.equal(x.retired,3);
 assert.equal(b.sequentialCycles,15);
 assert.equal(b.pipelinedCycles,x.cycles);
 assert.equal(b.speedup,15/x.cycles);
 assert.equal(b.equivalentRetiredInstructions,3);
});
test('V6 same architectural outcome with forwarding disabled, modeled speedup changes',()=>{
 const source='ADDI R1,R0,3\nADD R2,R1,R1\nADD R3,R2,R1';
 const fast=simulate(source,{forwarding:true}),slow=simulate(source,{forwarding:false});
 assert.deepEqual(fast.regs,slow.regs);
 assert.equal(fast.retired,slow.retired);
 assert(performanceBaseline(fast).speedup>performanceBaseline(slow).speedup);
});
test('V6 zero retired instructions has zero speedup, no division by zero',()=>{
 const x=simulate('');const b=performanceBaseline(x);
 assert.equal(x.cycles,0);assert.equal(b.speedup,0);assert.equal(b.sequentialCycles,0);
});

test('V7 extended ALU instructions calculate correct 32-bit values',()=>{
 const src=`ADDI R1,R0,12
ADDI R2,R0,10
XOR R3,R1,R2
NOR R4,R1,R2
ANDI R5,R1,10
ORI R6,R2,5
SLTI R7,R2,11`;
 for(const forwarding of [true,false]){
  const r=simulate(src,{forwarding});
  assert.deepEqual(r.regs,[0,12,10,6,-15,8,15,1]);
 }
});
test('V7 shifts have distinct signed and unsigned semantics',()=>{
 const src=`ADDI R1,R0,-8
SRA R2,R1,2
SRL R3,R1,2
SLL R4,R1,2
SLL R5,R0,31
LUI R6,65535
ORI R7,R0,255`;
 const r=simulate(src);
 assert.deepEqual(r.regs,[0,-8,-2,1073741822,-32,0,-65536,255]);
});
test('V7 ALU operations are forwarded with correct producer precedence',()=>{
 const src='ADDI R1,R0,1\nADDI R1,R1,4\nXOR R2,R1,R1\nORI R3,R1,8\nADD R4,R3,R1';
 const fast=simulate(src,{forwarding:true}),slow=simulate(src,{forwarding:false});
 assert.deepEqual(fast.regs,slow.regs);
 assert.equal(fast.regs[1],5);assert.equal(fast.regs[2],0);assert.equal(fast.regs[3],13);assert.equal(fast.regs[4],18);
 assert(fast.cycles<slow.cycles);
});
test('V7 memory store/load and branch outcomes remain identical under all configurations',()=>{
 const src=`ADDI R1,R0,3
SLL R2,R1,2
SW R2,1(R0)
LW R3,1(R0)
SLTI R4,R3,15
BNE R4,R0,skip
ORI R5,R3,1
skip: XOR R6,R3,R1`;
 const runs=[];
 for(const forwarding of [true,false])for(const singleMemoryPort of [true,false])for(const branchPrediction of ['not-taken','one-bit','two-bit'])runs.push(simulate(src,{forwarding,singleMemoryPort,branchPrediction}));
 for(const run of runs){assert.equal(run.memory[1],12);assert.equal(run.regs[3],12);assert.equal(run.regs[4],1);assert.equal(run.regs[5],0);assert.equal(run.regs[6],15);}
});
test('V7 rejects malformed shift, immediate, branch and label operands',()=>{
 for(const src of ['SLL R1,R2,32','SRA R1,R2,-1','LUI R1,65536','ADDI R1,R0,9007199254740993','J 500','BEQ R1,R2,999','bad: NOP\nbad: NOP'])assert.throws(()=>simulate(src));
});
test('V7 arithmetic overflow stays 32-bit and R0 remains immutable',()=>{
 const src='LUI R1,32767\nORI R1,R1,65535\nADDI R2,R1,1\nADDI R0,R0,99\nSUB R3,R0,R2';
 const r=simulate(src);assert.equal(r.regs[1],2147483647);assert.equal(r.regs[2],-2147483648);assert.equal(r.regs[0],0);assert.equal(r.regs[3],-2147483648);
});
