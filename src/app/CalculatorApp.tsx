import React, { useState } from 'react';

export function CalculatorApp() {
  const [display, setDisplay] = useState('0');
  const [acc, setAcc] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [fresh, setFresh] = useState(true);
  const [memory, setMemory] = useState(0);

  const inputDigit = (d: string) => {
    if (fresh) {
      setDisplay(d === '.' ? '0.' : d);
      setFresh(false);
    } else if (d === '.' && display.includes('.')) {
      return;
    } else {
      setDisplay(display === '0' && d !== '.' ? d : display + d);
    }
  };

  const applyOp = (nextOp: string) => {
    const val = parseFloat(display);
    if (acc === null) {
      setAcc(val);
    } else if (op && !fresh) {
      const res = compute(acc, val, op);
      setAcc(res);
      setDisplay(String(Number(res.toFixed(10))));
    }
    setOp(nextOp);
    setFresh(true);
  };

  const compute = (a: number, b: number, operator: string) => {
    switch (operator) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return b === 0 ? 0 : a / b;
      default: return b;
    }
  };

  const equals = () => {
    if (acc === null || !op) return;
    const val = parseFloat(display);
    const res = compute(acc, val, op);
    setDisplay(String(Number(res.toFixed(10))));
    setAcc(null);
    setOp(null);
    setFresh(true);
  };

  const clearAll = () => {
    setDisplay('0');
    setAcc(null);
    setOp(null);
    setFresh(true);
  };

  return (
    <div className="flex h-full flex-col gap-2.5 bg-[#ece9d8] p-3 text-[12px]">
      <div className="xp-bevel-in flex flex-col items-end justify-center bg-white px-2.5 py-2">
        <span className="h-3.5 text-[10px] text-[#6b7280] tabular-nums">
          {memory !== 0 ? `M=${memory} ` : ''}
          {acc !== null && op ? `${acc} ${op}` : ''}
        </span>
        <span className="w-full truncate text-right font-[var(--font-dos)] text-[22px] font-bold tabular-nums text-[#111]">
          {display}
        </span>
      </div>

      <div className="grid grid-cols-5 gap-1.5">
        <button type="button" onClick={() => setMemory(0)} className="xp-classic-btn py-1.5 text-[#991b1b]">MC</button>
        <button type="button" onClick={() => { setDisplay(String(memory)); setFresh(true); }} className="xp-classic-btn py-1.5 text-[#991b1b]">MR</button>
        <button type="button" onClick={() => setMemory(parseFloat(display))} className="xp-classic-btn py-1.5 text-[#991b1b]">MS</button>
        <button type="button" onClick={() => setDisplay(String(display.length > 1 ? display.slice(0, -1) : '0'))} className="xp-classic-btn py-1.5">⌫</button>
        <button type="button" onClick={clearAll} className="xp-classic-btn py-1.5 font-bold text-[#c9361e]">C</button>

        {['7', '8', '9'].map((n) => (
          <button key={n} type="button" onClick={() => inputDigit(n)} className="xp-classic-btn py-2 font-bold text-[#1d4ed8]">{n}</button>
        ))}
        <button type="button" onClick={() => applyOp('/')} className="xp-classic-btn py-2 font-bold text-[#c9361e]">÷</button>
        <button type="button" onClick={() => { const v = parseFloat(display); setDisplay(String(Number(Math.sqrt(Math.max(0, v)).toFixed(8)))); setFresh(true); }} className="xp-classic-btn py-2">√</button>

        {['4', '5', '6'].map((n) => (
          <button key={n} type="button" onClick={() => inputDigit(n)} className="xp-classic-btn py-2 font-bold text-[#1d4ed8]">{n}</button>
        ))}
        <button type="button" onClick={() => applyOp('*')} className="xp-classic-btn py-2 font-bold text-[#c9361e]">×</button>
        <button type="button" onClick={() => { const v = parseFloat(display); setDisplay(String(Number((v / 100).toFixed(8)))); setFresh(true); }} className="xp-classic-btn py-2">%</button>

        {['1', '2', '3'].map((n) => (
          <button key={n} type="button" onClick={() => inputDigit(n)} className="xp-classic-btn py-2 font-bold text-[#1d4ed8]">{n}</button>
        ))}
        <button type="button" onClick={() => applyOp('-')} className="xp-classic-btn py-2 font-bold text-[#c9361e]">−</button>
        <button type="button" onClick={equals} className="xp-classic-btn row-span-2 py-2 text-[16px] font-bold text-[#1d4ed8]">=</button>

        <button type="button" onClick={() => inputDigit('0')} className="xp-classic-btn col-span-2 py-2 font-bold text-[#1d4ed8]">0</button>
        <button type="button" onClick={() => inputDigit('.')} className="xp-classic-btn py-2 font-bold text-[#1d4ed8]">.</button>
        <button type="button" onClick={() => applyOp('+')} className="xp-classic-btn py-2 font-bold text-[#c9361e]">+</button>
      </div>
    </div>
  );
}
