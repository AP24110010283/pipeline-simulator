// Educational five-stage, in-order RISC pipeline. One cycle is an atomic state transition.
export const SAMPLE = `# Data dependency + load-use stall + taken branch
ADDI R1, R0, 5
ADDI R2, R0, 7
ADD R3, R1, R2
SW R3, 0(R0)
LW R4, 0(R0)
ADD R5, R4, R3
BEQ R5, R0, end
SUB R6, R5, R1
end: ADDI R7, R6, 1`;
const reg = x => { const m = /^R([0-7])$/i.exec(x?.trim() || ''); if (!m) throw Error(`Invalid register: ${x} (use R0–R7)`); return Number(m[1]); };
export function parse(source) {
  const labels = {}, raw = [];
  source.split(/\r?\n/).forEach((line, i) => {
    let s = line.replace(/[#;].*/, '').trim();
    if (!s) return;
    while (/^[A-Za-z_]\w*:/.test(s)) { const m = /^([A-Za-z_]\w*):/.exec(s); if (labels[m[1]] !== undefined) throw Error(`Duplicate label ${m[1]} (line ${i+1})`); labels[m[1]] = raw.length; s = s.slice(m[0].length).trim(); }
    if (s) raw.push({text:s, line:i+1});
  });
  if (raw.length > 100) throw Error('Limit: 100 instructions');
  return raw.map(({text,line}, id) => {
    const [op0,...tail] = text.split(/\s+/); const op=op0.toUpperCase();
    const args=tail.join(' ').split(',').map(x=>x.trim()).filter(Boolean);
    const fail=()=>{ throw Error(`Line ${line}: invalid ${op} operands`); };
    let ins={id,op,text,src:[],dst:null,imm:0,target:null};
    try {
      if (['ADD','SUB','AND','OR','XOR','NOR','SLT'].includes(op)) { if(args.length!==3) fail(); ins.dst=reg(args[0]);ins.src=[reg(args[1]),reg(args[2])]; }
      else if(['ADDI','ANDI','ORI','SLTI'].includes(op)) {if(args.length!==3)fail();ins.dst=reg(args[0]);ins.src=[reg(args[1])];ins.imm=int(args[2]);}
      else if(['SLL','SRL','SRA'].includes(op)) {if(args.length!==3)fail();ins.dst=reg(args[0]);ins.src=[reg(args[1])];ins.imm=int(args[2]);if(ins.imm<0||ins.imm>31)throw Error('Shift amount must be 0–31');}
      else if(op==='LUI') {if(args.length!==2)fail();ins.dst=reg(args[0]);ins.imm=int(args[1]);if(ins.imm<0||ins.imm>65535)throw Error('LUI immediate must be 0–65535');}
      else if(['LW','SW'].includes(op)) {if(args.length!==2)fail();const m=/^(-?\d+)\((R[0-7])\)$/i.exec(args[1]);if(!m)fail();ins.imm=int(m[1]);ins.src=op==='LW'?[reg(m[2])]:[reg(args[0]),reg(m[2])];if(op==='LW')ins.dst=reg(args[0]);}
      else if(['BEQ','BNE'].includes(op)){if(args.length!==3)fail();ins.src=[reg(args[0]),reg(args[1])];ins.target=target(args[2],labels);}
      else if(op==='J'){if(args.length!==1)fail();ins.target=target(args[0],labels);}
      else if(op==='NOP'){if(args.length)fail();}
      else throw Error(`Line ${line}: unsupported instruction ${op}`);
    }catch(e){if(!e.message.startsWith('Line '))throw Error(`Line ${line}: ${e.message}`);throw e;}
    return ins;
  }).map(ins=>{if(ins.target!==null&&(ins.target<0||ins.target>=raw.length))throw Error(`Line ${raw[ins.id].line}: branch target outside program`);return ins;});
}
function int(v){if(!/^-?\d+$/.test(v)) throw Error(`Invalid integer: ${v}`);const n=Number(v);if(!Number.isSafeInteger(n))throw Error(`Integer out of supported range: ${v}`);return n;}
function target(v,labels){if(labels[v]!==undefined)return labels[v];if(/^\d+$/.test(v))return Number(v);throw Error(`Undefined branch label ${v}`);}
const clone=p=>p?{...p}:null;
const reads=(ins,r)=>ins?.src.includes(r);
const writes=ins=>ins && ins.dst!==null && ins.dst!==0;
export function simulate(source,{forwarding=true,branchPrediction="not-taken",singleMemoryPort=false,maxCycles=500}={}){
  if(!["not-taken","one-bit","two-bit"].includes(branchPrediction)) throw Error("Invalid branch predictor");
  const predictor = new Map();
  const branchTrace = [];
  const program=parse(source),regs=Array(8).fill(0),memory=Array(64).fill(0);
  let pc=0,IF=null,ID=null,EX=null,MEM=null,WB=null,cycle=0;
  const history=[],events={stalls:0,forwardings:0,flushes:0,structuralStalls:0,mispredictions:0,branches:0};let retired=0;
  const snap=(hazards=[],transfers=[],datapath={})=>history.push({cycle,pc,regs:[...regs],memory:[...memory],stages:{IF:clone(IF),ID:clone(ID),EX:clone(EX),MEM:clone(MEM),WB:clone(WB)},hazards,transfers,datapath,retired,...events});
  snap();
  while((pc<program.length||IF||ID||EX||MEM||WB)&&cycle<maxCycles){
    cycle++;
    const hazards=[],transfers=[];
    const datapath={executed:null,memAccess:null,writeback:null};
    // WB commits at the beginning of the cycle. Decode reads see committed values.
    if(WB){if(writes(WB.ins)) regs[WB.ins.dst]=WB.value|0;retired++;datapath.writeback={instruction:WB.ins.text,register:writes(WB.ins)?`R${WB.ins.dst}`:null,value:writes(WB.ins)?regs[WB.ins.dst]:null};}
    let nextWB=MEM?clone(MEM):null;
    if(MEM){const p=MEM.ins;if(p.op==='LW') {checkAddress(MEM.address);nextWB.value=memory[MEM.address];datapath.memAccess={kind:'read',address:MEM.address,value:nextWB.value,instruction:p.text};} else if(p.op==='SW'){checkAddress(MEM.address);memory[MEM.address]=MEM.storeValue|0;datapath.memAccess={kind:'write',address:MEM.address,value:MEM.storeValue|0,instruction:p.text};}}
    let nextMEM=EX?clone(EX):null;
    let redirected=null;
    let branchResult=null;
    if(EX){
      const p=EX.ins;
      const operands=[];
      const val=r=>{
        if(forwarding&&MEM&&writes(MEM.ins)&&MEM.ins.dst===r&&MEM.ins.op!=='LW'){events.forwardings++;transfers.push(`EX/MEM → EX: R${r}`);operands.push({register:`R${r}`,value:MEM.value,from:'EX/MEM'});return MEM.value;}
        if(forwarding&&WB&&writes(WB.ins)&&WB.ins.dst===r){events.forwardings++;transfers.push(`MEM/WB → EX: R${r}`);operands.push({register:`R${r}`,value:WB.value,from:'MEM/WB'});return WB.value;}
        operands.push({register:`R${r}`,value:regs[r],from:'Register file'});return regs[r];
      };
      const a=p.src.map(val);
      switch(p.op){
        case 'ADD':nextMEM.value=(a[0]+a[1])|0;break;
        case 'SUB':nextMEM.value=(a[0]-a[1])|0;break;
        case 'AND':nextMEM.value=a[0]&a[1];break;
        case 'OR':nextMEM.value=a[0]|a[1];break;
        case 'XOR':nextMEM.value=a[0]^a[1];break;
        case 'NOR':nextMEM.value=~(a[0]|a[1]);break;
        case 'ANDI':nextMEM.value=a[0]&p.imm;break;
        case 'ORI':nextMEM.value=a[0]|p.imm;break;
        case 'SLTI':nextMEM.value=Number(a[0]<p.imm);break;
        case 'SLL':nextMEM.value=a[0]<<p.imm;break;
        case 'SRL':nextMEM.value=a[0]>>>p.imm;break;
        case 'SRA':nextMEM.value=a[0]>>p.imm;break;
        case 'LUI':nextMEM.value=p.imm<<16;break;
        case 'SLT':nextMEM.value=Number(a[0]<a[1]);break;
        case 'ADDI':nextMEM.value=(a[0]+p.imm)|0;break;
        case 'LW':nextMEM.address=a[0]+p.imm;break;
        case 'SW':nextMEM.address=a[1]+p.imm;nextMEM.storeValue=a[0];break;
        case 'BEQ':branchResult=a[0]===a[1];break;
        case 'BNE':branchResult=a[0]!==a[1];break;
        case 'J':branchResult=true;break;
      }
      datapath.executed={instruction:p.text,operation:p.op,operands,immediate:p.imm,result:nextMEM.value??null,address:nextMEM.address??null,storeValue:nextMEM.storeValue??null,branchResult};
    }
    if(EX && branchResult!==null){
      events.branches++;
      const p=EX.ins;
      const correctNext=branchResult?p.target:p.id+1;
      const predictedNext=EX.predictedNext??p.id+1;
      if(p.op==='BEQ'||p.op==='BNE'){
        const stateBefore=EX.predictorState??(branchPrediction==='two-bit'?1:0);
        branchTrace.push({cycle, instruction:p.text, line:p.id+1, predicted:predictedNext===p.target, actual:branchResult, correct:correctNext===predictedNext, stateBefore, stateAfter:null});
      }
      if(branchPrediction!=='not-taken' && p.op!=='J'){
        const old=predictor.get(p.id)??(branchPrediction==='two-bit'?1:0);
        const updated=branchPrediction==='one-bit'?Number(branchResult):Math.max(0,Math.min(3,old+(branchResult?1:-1)));
        predictor.set(p.id,updated);
      }
      if((p.op==='BEQ'||p.op==='BNE')&&branchTrace.length){
        branchTrace.at(-1).stateAfter=branchPrediction==='not-taken'?null:predictor.get(p.id);
      }
      if(correctNext!==predictedNext){redirected=correctNext;events.mispredictions++;}
      else hazards.push(`Branch prediction correct: ${branchResult?'taken':'not taken'}`);
    }
    let stall=false;
    if(ID&&EX&&writes(EX.ins)&&ID.ins.src.includes(EX.ins.dst)) {
      if(!forwarding||EX.ins.op==='LW')stall=true;
    }
    if(ID&&MEM&&writes(MEM.ins)&&ID.ins.src.includes(MEM.ins.dst)&&!forwarding)stall=true;
    if(stall&&! (redirected!==null)){events.stalls++;hazards.push('RAW hazard: ID held; bubble inserted in EX');}
    let nextEX=stall?null:ID?clone(ID):null;
    let nextID=stall?clone(ID):IF?clone(IF):null;
    let nextIF=stall?clone(IF):null;
    if(redirected!==null){
      if(redirected<0||redirected>program.length)throw Error(`Branch target out of range: ${redirected}`);
      events.flushes+=(nextEX?1:0)+(nextID?1:0);
      hazards.push(`Taken branch → instruction ${redirected+1}; younger instructions flushed`);
      nextEX=null;nextID=null;nextIF=null;pc=redirected;
    }
    const memoryConflict=singleMemoryPort&&MEM&&['LW','SW'].includes(MEM.ins.op);
    if(!stall&&memoryConflict&&pc<program.length){events.structuralStalls++;hazards.push('Structural hazard: MEM uses the single memory port; IF waits');}
    if(!stall&&!memoryConflict&&pc<program.length){
      const ins=program[pc];let predictedNext=pc+1;
      const predictorState=predictor.get(ins.id)??(branchPrediction==='two-bit'?1:0);
      if(ins.op==='J')predictedNext=ins.target;
      else if(['BEQ','BNE'].includes(ins.op)&&branchPrediction!=='not-taken'){
        const state=predictor.get(ins.id)??(branchPrediction==='two-bit'?1:0);
        const predictTaken=branchPrediction==='one-bit'?state===1:state>=2;
        if(predictTaken)predictedNext=ins.target;
      }
      nextIF={ins,predictedNext,predictorState};pc=predictedNext;
    }
    [IF,ID,EX,MEM,WB]=[nextIF,nextID,nextEX,nextMEM,nextWB];
    snap(hazards,transfers,datapath);
  }
  if(cycle>=maxCycles && (pc<program.length||IF||ID||EX||MEM||WB))throw Error(`Stopped after ${maxCycles} cycles (possible infinite loop)`);
  return {program,history,final:history.at(-1),cycles:cycle,retired,branchTrace,...events,cpi:retired?cycle/retired:0,regs,memory};
}
function checkAddress(a){if(!Number.isInteger(a)||a<0||a>=64)throw Error(`Memory address ${a} outside 0–63`);}


// Educational non-overlapped baseline: each *retired* instruction uses all five
// stage slots in sequence (IF, ID, EX, MEM, WB), one cycle each.
// This is a comparison model, not a measurement of a physical unpipelined CPU.
export function performanceBaseline(run, stages=5) {
  if (!Number.isInteger(stages) || stages < 1) throw Error('Stage count must be a positive integer');
  const sequentialCycles=run.retired*stages;
  const pipelinedCycles=run.cycles;
  return {sequentialCycles,pipelinedCycles,
    sequentialCpi:run.retired?stages:0,
    pipelinedCpi:run.cpi,
    speedup:pipelinedCycles>0?sequentialCycles/pipelinedCycles:0,
    savedCycles:sequentialCycles-pipelinedCycles,
    equivalentRetiredInstructions:run.retired};
}
