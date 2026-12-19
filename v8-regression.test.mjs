import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parse,simulate,performanceBaseline} from './engine.mjs';

// Independent architectural (non-pipelined) reference interpreter.
// It intentionally shares only the parser, not pipeline execution logic.
function reference(source) {
 const code=parse(source), r=Array(8).fill(0), m=Array(64).fill(0);
 let pc=0,retired=0;
 while(pc<code.length) {
  if(retired++>1000) throw Error('Reference execution limit');
  const i=code[pc],a=i.src.map(x=>r[x]);let v=null,d=i.dst,next=pc+1;
  switch(i.op) {
   case 'ADD':v=a[0]+a[1];break;case 'SUB':v=a[0]-a[1];break;
   case 'AND':v=a[0]&a[1];break;case 'OR':v=a[0]|a[1];break;
   case 'XOR':v=a[0]^a[1];break;case 'NOR':v=~(a[0]|a[1]);break;
   case 'SLT':v=Number(a[0]<a[1]);break;case 'ADDI':v=a[0]+i.imm;break;
   case 'ANDI':v=a[0]&i.imm;break;case 'ORI':v=a[0]|i.imm;break;
   case 'SLTI':v=Number(a[0]<i.imm);break;case 'SLL':v=a[0]<<i.imm;break;
   case 'SRL':v=a[0]>>>i.imm;break;case 'SRA':v=a[0]>>i.imm;break;
   case 'LUI':v=i.imm<<16;break;
   case 'LW': {const addr=a[0]+i.imm;if(addr<0||addr>=64)throw Error('address');v=m[addr];break;}
   case 'SW': {const addr=a[1]+i.imm;if(addr<0||addr>=64)throw Error('address');m[addr]=a[0]|0;break;}
   case 'BEQ':if(a[0]===a[1])next=i.target;break;
   case 'BNE':if(a[0]!==a[1])next=i.target;break;
   case 'J':next=i.target;break;
   case 'NOP':break;
   default:throw Error('reference opcode');
  }
  if(d!==null&&d!==0)r[d]=v|0;
  pc=next;
 }
 return {regs:r,memory:m,retired};
}
const config=[];
for(const forwarding of [false,true])for(const branchPrediction of ['not-taken','one-bit','two-bit'])for(const singleMemoryPort of [false,true])config.push({forwarding,branchPrediction,singleMemoryPort});
function compareEveryConfig(source) {
 const truth=reference(source);
 for(const opts of config){const run=simulate(source,opts);assert.deepEqual(run.regs,truth.regs,JSON.stringify(opts));assert.deepEqual(run.memory,truth.memory,JSON.stringify(opts));assert.equal(run.retired,truth.retired,JSON.stringify(opts));assert.equal(run.final.cycle,run.cycles);assert.equal(run.history.length,run.cycles+1);assert.equal(run.final.retired,run.retired);assert.equal(run.branchTrace.filter(x=>!x.correct).length,run.mispredictions);const baseline=performanceBaseline(run);assert.equal(baseline.sequentialCycles,run.retired*5);}
}
test('V8 independent oracle: each ISA family and chained register writes across twelve configurations',()=>{
 compareEveryConfig(`ADDI R1,R0,-8
ADDI R2,R0,5
ADD R3,R1,R2
SUB R4,R3,R2
AND R5,R4,R2
OR R6,R4,R2
XOR R7,R6,R5
NOR R3,R7,R2
SLT R4,R1,R2
SLTI R5,R2,3
ANDI R6,R7,255
ORI R7,R6,128
SLL R3,R1,2
SRL R4,R3,3
SRA R5,R3,3
LUI R6,32768
ADDI R0,R6,5
SW R3,0(R0)
LW R2,0(R0)
ADD R1,R2,R5
NOP`);
});
test('V8 independent oracle: loop, wrong-path stores, load-use and jump under every setting',()=>{
 compareEveryConfig(`ADDI R1,R0,0
ADDI R2,R0,4
loop: ADDI R1,R1,1
BNE R1,R2,loop
BEQ R1,R2,skip
SW R2,3(R0)
skip: SW R1,1(R0)
LW R3,1(R0)
ADD R4,R3,R1
J final
SW R3,2(R0)
final: ADDI R7,R4,1`);
});
test('V8 deterministic generated straight-line programs match independent reference (12 configurations)',()=>{
 let seed=23821;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 const regs=['R0','R1','R2','R3','R4','R5','R6','R7'];
 const ops=['ADD','SUB','AND','OR','XOR','NOR','SLT','ADDI','ANDI','ORI','SLTI','SLL','SRL','SRA','LUI','LW','SW'];
 for(let trial=0;trial<24;trial++){
  const lines=['ADDI R1,R0,2','ADDI R2,R0,-3'];
  for(let j=0;j<24;j++){
   const op=ops[random(ops.length)],d=regs[random(8)],a=regs[random(8)],b=regs[random(8)];
   if(['LW','SW'].includes(op))lines.push(`${op} ${d},${random(8)}(R0)`);
   else if(op==='LUI')lines.push(`LUI ${d},${random(65536)}`);
   else if(['SLL','SRL','SRA'].includes(op))lines.push(`${op} ${d},${a},${random(32)}`);
   else if(['ADDI','ANDI','ORI','SLTI'].includes(op))lines.push(`${op} ${d},${a},${random(30)-15}`);
   else lines.push(`${op} ${d},${a},${b}`);
  }
  compareEveryConfig(lines.join('\n'));
 }
});
test('V8 rejects invalid addresses and nontermination explicitly',()=>{
 assert.throws(()=>simulate('LW R1,64(R0)'),/outside 0–63/);
 assert.throws(()=>simulate('SW R1,-1(R0)'),/outside 0–63/);
 assert.throws(()=>simulate('loop: J loop',{maxCycles:40}),/possible infinite loop/);
});
