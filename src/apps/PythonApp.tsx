import React, { useEffect, useState } from 'react';
import { Play, Save, FolderOpen, Terminal, Sparkles, RotateCcw } from 'lucide-react';
import { VfsNode } from '../os/types';
import { playDingSound } from '../os/sound';

interface PythonAppProps {
  nodes: VfsNode[];
  initialFileId?: string;
  onSaveFile: (parentId: string, name: string, content: string, mimeType?: VfsNode['mimeType']) => void;
  onLogEvent?: (source: string, level: 'info' | 'warning' | 'error', message: string) => void;
}

const SAMPLE_SCRIPTS: Array<{ name: string; code: string }> = [
  {
    name: 'bonjour.py',
    code: `# Bienvenue dans Python 3.12 IDLE (Bureau Virtuel XP)
nom = "Utilisateur"
annee = 2001
print(f"Bonjour {nom} ! Bienvenue en {annee}.")

fruits = ["Pomme", "Banane", "Cerise"]
for i, f in enumerate(fruits):
    print(f"  {i + 1}. {f}")

carres = [x * x for x in range(1, 6)]
print("Carrés :", carres)
print("Somme :", sum(carres))`,
  },
  {
    name: 'fibonacci.py',
    code: `# Suite de Fibonacci en Python
a = 0
b = 1
print("Les 12 premiers nombres de Fibonacci :")
for n in range(12):
    print(f"F({n}) = {a}")
    c = a + b
    a = b
    b = c`,
  },
  {
    name: 'calculs.py',
    code: `import math
import random

rayon = 5
aire = math.pi * rayon * rayon
print("Aire d'un cercle (r=5) :", round(aire, 2))
print("Racine carrée de 144 :", math.sqrt(144))
print("Nombre aléatoire (1..100) :", random.randint(1, 100))`,
  },
];

/** Safe pure-JS Python 3 subset interpreter (zero external deps, works offline instantly) */
export function runPythonMini(code: string): { lines: string[]; error?: string } {
  const output: string[] = [];
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  const env: Record<string, unknown> = {
    True: true,
    False: false,
    None: null,
    math: {
      pi: Math.PI,
      e: Math.E,
      sqrt: Math.sqrt,
      floor: Math.floor,
      ceil: Math.ceil,
      pow: Math.pow,
      sin: Math.sin,
      cos: Math.cos,
      tan: Math.tan,
      abs: Math.abs,
    },
    random: {
      random: () => Math.random(),
      randint: (a: number, b: number) => Math.floor(Math.random() * (b - a + 1)) + a,
      choice: (arr: unknown[]) => arr[Math.floor(Math.random() * arr.length)],
    },
  };
  const funcs: Record<string, { params: string[]; body: string[] }> = {};

  const formatPy = (val: unknown): string => {
    if (val === null || val === undefined) return 'None';
    if (typeof val === 'boolean') return val ? 'True' : 'False';
    if (Array.isArray(val)) return `[${val.map((v) => (typeof v === 'string' ? `'${v}'` : formatPy(v))).join(', ')}]`;
    if (typeof val === 'object') {
      return `{${Object.entries(val as Record<string, unknown>)
        .map(([k, v]) => `'${k}': ${typeof v === 'string' ? `'${v}'` : formatPy(v)}`)
        .join(', ')}}`;
    }
    return String(val);
  };

  const evalExpr = (rawExpr: string, localScope: Record<string, unknown>): unknown => {
    const expr = rawExpr.trim();
    if (!expr) return null;

    // Handle Python list comprehension: [expr for x in range(a, b)] or [expr for x in iterable]
    const compM = expr.match(/^\[(.+?)\s+for\s+([a-zA-Z_]\w*)\s+in\s+(.+)\]$/);
    if (compM) {
      const iterVal = evalExpr(compM[3], localScope);
      if (Array.isArray(iterVal)) {
        return iterVal.map((item) => {
          const child = { ...localScope, [compM[2]]: item };
          return evalExpr(compM[1], child);
        });
      }
    }

    // Handle f-strings: f"...{expr}..."
    let jsExpr = expr.replace(/\bf(["'])((?:\\.|(?!\1).)*)\1/g, (_m, _q, inner) => {
      const conv = String(inner).replace(/\{([^}]+)\}/g, (_em, codePart) => {
        try {
          return String(evalExpr(codePart, localScope));
        } catch {
          return `{${codePart}}`;
        }
      });
      return JSON.stringify(conv);
    });

    // Convert Python operators cleanly
    jsExpr = jsExpr
      .replace(/\bTrue\b/g, 'true')
      .replace(/\bFalse\b/g, 'false')
      .replace(/\bNone\b/g, 'null')
      .replace(/\band\b/g, '&&')
      .replace(/\bor\b/g, '||')
      .replace(/\bnot\s+/g, '!')
      .replace(/(\d+)\s*\/\/\s*(\d+)/g, 'Math.floor($1 / $2)');

    const builtins = {
      print: (...args: unknown[]) => {
        output.push(args.map(formatPy).join(' '));
      },
      len: (x: unknown) =>
        typeof x === 'string' || Array.isArray(x)
          ? x.length
          : x && typeof x === 'object'
            ? Object.keys(x as object).length
            : 0,
      range: (a: number, b?: number, step = 1) => {
        const start = b === undefined ? 0 : a;
        const end = b === undefined ? a : b;
        const out: number[] = [];
        for (let k = start; step > 0 ? k < end : k > end; k += step) {
          out.push(k);
          if (out.length > 5000) break;
        }
        return out;
      },
      enumerate: (arr: unknown[]) => arr.map((v, i) => [i, v]),
      sum: (arr: number[]) => arr.reduce((s, n) => s + Number(n), 0),
      min: (...args: unknown[]) => {
        const flat = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
        return Math.min(...(flat as number[]));
      },
      max: (...args: unknown[]) => {
        const flat = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
        return Math.max(...(flat as number[]));
      },
      abs: Math.abs,
      round: (n: number, d = 0) => Number(Number(n).toFixed(d)),
      int: (x: unknown) => parseInt(String(x), 10),
      float: (x: unknown) => parseFloat(String(x)),
      str: (x: unknown) => formatPy(x),
      list: (x: unknown) => (Array.isArray(x) ? [...x] : typeof x === 'string' ? x.split('') : []),
      sorted: (arr: unknown[]) => [...arr].sort((x, y) => (Number(x) < Number(y) ? -1 : Number(x) > Number(y) ? 1 : 0)),
      type: (x: unknown) =>
        x === null
          ? "<class 'NoneType'>"
          : Array.isArray(x)
            ? "<class 'list'>"
            : typeof x === 'string'
              ? "<class 'str'>"
              : typeof x === 'boolean'
                ? "<class 'bool'>"
                : Number.isInteger(x)
                  ? "<class 'int'>"
                  : "<class 'float'>",
      input: (promptText = '') => {
        if (promptText) output.push(String(promptText));
        return 'XP_Demo';
      },
      ...Object.fromEntries(
        Object.entries(funcs).map(([fname, fdef]) => [
          fname,
          (...callArgs: unknown[]) => {
            const subScope: Record<string, unknown> = { ...localScope };
            fdef.params.forEach((p, idx) => {
              subScope[p] = callArgs[idx];
            });
            return execBlock(fdef.body, subScope);
          },
        ])
      ),
    };

    const scopeKeys = Array.from(new Set([...Object.keys(builtins), ...Object.keys(env), ...Object.keys(localScope)])).filter(
      (k) => /^[a-zA-Z_]\w*$/.test(k) && !['true', 'false', 'null', 'if', 'else', 'for', 'while', 'return', 'def', 'import'].includes(k)
    );
    const scopeVals = scopeKeys.map((k) =>
      k in localScope ? localScope[k] : k in env ? env[k] : (builtins as Record<string, unknown>)[k]
    );

    const fn = new Function(...scopeKeys, `"use strict"; return (${jsExpr});`);
    return fn(...scopeVals);
  };

  let steps = 0;
  const MAX_STEPS = 4000;

  const execBlock = (blockLines: string[], scope: Record<string, unknown>): unknown => {
    let i = 0;
    while (i < blockLines.length && steps < MAX_STEPS) {
      steps++;
      const raw = blockLines[i];
      const stripped = raw.replace(/#.*$/, '').trimEnd();
      const trimmed = stripped.trim();
      if (!trimmed) {
        i++;
        continue;
      }
      const indent = stripped.length - stripped.trimStart().length;

      const collectIndented = (startIdx: number): { body: string[]; nextIdx: number } => {
        const body: string[] = [];
        let j = startIdx;
        while (j < blockLines.length) {
          const lineJ = blockLines[j];
          const tJ = lineJ.trim();
          if (!tJ || tJ.startsWith('#')) {
            j++;
            continue;
          }
          const indJ = lineJ.length - lineJ.trimStart().length;
          if (indJ <= indent) break;
          body.push(lineJ);
          j++;
        }
        return { body, nextIdx: j };
      };

      if (trimmed.startsWith('import ') || trimmed.startsWith('from ')) {
        i++;
        continue;
      }

      const defM = trimmed.match(/^def\s+([a-zA-Z_]\w*)\s*\(([^)]*)\)\s*:$/);
      if (defM) {
        const params = defM[2]
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
        const { body, nextIdx } = collectIndented(i + 1);
        funcs[defM[1]] = { params, body };
        i = nextIdx;
        continue;
      }

      if (trimmed.startsWith('return')) {
        const retExpr = trimmed.slice(6).trim();
        return retExpr ? evalExpr(retExpr, scope) : null;
      }

      const forM = trimmed.match(/^for\s+([a-zA-Z_,\s]+?)\s+in\s+(.+):$/);
      if (forM) {
        const targetVars = forM[1].split(',').map((s) => s.trim());
        const iter = evalExpr(forM[2], scope);
        const { body, nextIdx } = collectIndented(i + 1);
        if (Array.isArray(iter)) {
          for (const item of iter) {
            if (targetVars.length === 1) {
              scope[targetVars[0]] = item;
            } else if (Array.isArray(item)) {
              targetVars.forEach((v, idx) => {
                scope[v] = item[idx];
              });
            }
            const res = execBlock(body, scope);
            if (res !== undefined) return res;
          }
        }
        i = nextIdx;
        continue;
      }

      const whileM = trimmed.match(/^while\s+(.+):$/);
      if (whileM) {
        const { body, nextIdx } = collectIndented(i + 1);
        let guard = 0;
        while (Boolean(evalExpr(whileM[1], scope)) && guard < 600) {
          guard++;
          const res = execBlock(body, scope);
          if (res !== undefined) return res;
        }
        i = nextIdx;
        continue;
      }

      const ifM = trimmed.match(/^if\s+(.+):$/);
      if (ifM) {
        const branches: Array<{ cond: string | null; body: string[] }> = [];
        let cursor = i;
        while (cursor < blockLines.length) {
          const curT = blockLines[cursor].trim();
          const curInd = blockLines[cursor].length - blockLines[cursor].trimStart().length;
          if (cursor > i && curInd !== indent) break;
          if (cursor === i) {
            const b = collectIndented(cursor + 1);
            branches.push({ cond: ifM[1], body: b.body });
            cursor = b.nextIdx;
          } else if (curT.startsWith('elif ') && curT.endsWith(':')) {
            const b = collectIndented(cursor + 1);
            branches.push({ cond: curT.slice(5, -1).trim(), body: b.body });
            cursor = b.nextIdx;
          } else if (curT === 'else:') {
            const b = collectIndented(cursor + 1);
            branches.push({ cond: null, body: b.body });
            cursor = b.nextIdx;
            break;
          } else {
            break;
          }
        }
        for (const br of branches) {
          if (br.cond === null || Boolean(evalExpr(br.cond, scope))) {
            const res = execBlock(br.body, scope);
            if (res !== undefined) return res;
            break;
          }
        }
        i = cursor;
        continue;
      }

      // Compound assignment: x += 1
      const compAssign = trimmed.match(/^([a-zA-Z_]\w*)\s*(\+|-|\*|\/)=\s*(.+)$/);
      if (compAssign) {
        const cur = Number(scope[compAssign[1]] ?? env[compAssign[1]] ?? 0);
        const rhs = Number(evalExpr(compAssign[3], scope));
        const val =
          compAssign[2] === '+'
            ? cur + rhs
            : compAssign[2] === '-'
              ? cur - rhs
              : compAssign[2] === '*'
                ? cur * rhs
                : cur / rhs;
        scope[compAssign[1]] = val;
        i++;
        continue;
      }

      // Assignment: x = expr (avoid ==, !=, <=, >=)
      const assignM = trimmed.match(/^([a-zA-Z_]\w*)\s*=(?!=)\s*(.+)$/);
      if (assignM) {
        scope[assignM[1]] = evalExpr(assignM[2], scope);
        i++;
        continue;
      }

      // Bare print/expression
      evalExpr(trimmed, scope);
      i++;
    }
    return undefined;
  };

  try {
    execBlock(lines, env);
    if (steps >= MAX_STEPS) {
      return { lines: output, error: 'Limite de sécurité atteinte (boucle trop longue).' };
    }
    return { lines: output.length ? output : ['(Exécuté sans sortie console.)'] };
  } catch (err) {
    return {
      lines: output,
      error: err instanceof Error ? `Erreur Python : ${err.message}` : 'Erreur de syntaxe Python.',
    };
  }
}

export function PythonApp({ nodes, initialFileId, onSaveFile, onLogEvent }: PythonAppProps) {
  const initialNode = initialFileId ? nodes.find((n) => n.id === initialFileId) : undefined;
  const [fileName, setFileName] = useState(initialNode?.name || 'bonjour.py');
  const [code, setCode] = useState(initialNode?.content || SAMPLE_SCRIPTS[0].code);
  const [output, setOutput] = useState<string[]>([
    'Python 3.12.4 (Bureau Virtuel XP — Moteur isolé)',
    'Cliquez sur « Exécuter (F5) » pour lancer votre script .py instantanément.',
  ]);
  const [replInput, setReplInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    if (initialNode?.content) {
      setFileName(initialNode.name);
      setCode(initialNode.content);
    }
  }, [initialNode?.id, initialNode?.name, initialNode?.content]);

  const pyFiles = nodes.filter((n) => n.kind === 'file' && !n.trashed && n.name.toLowerCase().endsWith('.py'));

  const handleRun = () => {
    const res = runPythonMini(code);
    setOutput(res.lines);
    setError(res.error || null);
    playDingSound();
    onLogEvent?.('Python XP', res.error ? 'warning' : 'info', `Exécution de ${fileName}`);
  };

  const handleRepl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!replInput.trim()) return;
    const expr = replInput.trim();
    const res = runPythonMini(expr.startsWith('print(') ? expr : `print(${expr})`);
    setOutput((prev) => [...prev, `>>> ${expr}`, ...res.lines, ...(res.error ? [res.error] : [])]);
    setReplInput('');
  };

  const handleSave = () => {
    const clean = fileName.trim().endsWith('.py') ? fileName.trim() : `${fileName.trim() || 'script'}.py`;
    onSaveFile('dir-docs', clean, code, 'text/plain');
    setFileName(clean);
    setSavedMsg(`Enregistré dans C:\\Mes documents\\${clean}`);
    playDingSound();
    window.setTimeout(() => setSavedMsg(''), 2500);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#ece9d8] text-[12px]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#b9b5aa] bg-[#f4f2e8] px-2.5 py-1.5">
        <button
          type="button"
          onClick={handleRun}
          className="xp-classic-btn inline-flex items-center gap-1.5 px-3 py-1 font-bold text-[#15803d]"
        >
          <Play className="h-3.5 w-3.5" />
          <span>Exécuter (F5)</span>
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="xp-classic-btn inline-flex items-center gap-1.5 px-2.5 py-1"
        >
          <Save className="h-3.5 w-3.5 text-[#1d57b8]" />
          <span>Sauvegarder .py</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setOutput(['Python 3.12.4 — Console réinitialisée.']);
            setError(null);
          }}
          className="xp-classic-btn inline-flex items-center gap-1 px-2 py-1"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Effacer</span>
        </button>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {SAMPLE_SCRIPTS.map((s) => (
            <button
              key={s.name}
              type="button"
              onClick={() => {
                setFileName(s.name);
                setCode(s.code);
              }}
              className="xp-classic-btn px-2 py-0.5 text-[11px]"
            >
              {s.name}
            </button>
          ))}
        </div>
      </div>

      {/* File bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#c5c2b8] bg-[#eeebe0] px-3 py-1 text-[11.5px]">
        <Sparkles className="h-3.5 w-3.5 text-[#2563eb]" />
        <span className="font-semibold text-[#1e3a8a]">Fichier :</span>
        <input
          type="text"
          value={fileName}
          onChange={(e) => setFileName(e.target.value)}
          className="w-40 rounded-[2px] border border-[#7f9db9] bg-white px-2 py-0.5 font-mono text-[11.5px]"
        />
        {pyFiles.length > 0 && (
          <label className="flex items-center gap-1 text-[11px] text-[#334155]">
            <FolderOpen className="h-3.5 w-3.5" />
            <select
              defaultValue=""
              onChange={(e) => {
                const hit = pyFiles.find((f) => f.id === e.target.value);
                if (hit) {
                  setFileName(hit.name);
                  setCode(hit.content || '');
                }
              }}
              className="rounded border border-[#7f9db9] bg-white px-1 py-0.5 text-[11px]"
            >
              <option value="">Ouvrir un .py...</option>
              {pyFiles.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {savedMsg && <span className="ml-auto font-semibold text-[#15803d]">{savedMsg}</span>}
      </div>

      {/* Split Editor & Console */}
      <div className="grid min-h-0 flex-1 grid-rows-2 gap-1 bg-[#c5c2b8] p-1 md:grid-cols-2 md:grid-rows-1">
        <textarea
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'F5') {
              e.preventDefault();
              handleRun();
            } else if (e.key === 'Tab') {
              e.preventDefault();
              const start = e.currentTarget.selectionStart;
              const end = e.currentTarget.selectionEnd;
              const next = `${code.slice(0, start)}    ${code.slice(end)}`;
              setCode(next);
              window.setTimeout(() => {
                e.currentTarget.selectionStart = e.currentTarget.selectionEnd = start + 4;
              }, 0);
            }
          }}
          spellCheck={false}
          className="xp-scroll h-full w-full resize-none border border-[#7f9db9] bg-white p-3 font-[var(--font-dos)] text-[12.5px] leading-relaxed text-[#0f172a] focus:outline-none"
        />

        <div className="flex min-h-0 flex-col border border-[#334155] bg-[#0b1220] text-[#e2e8f0]">
          <div className="flex items-center gap-1.5 border-b border-white/10 bg-[#131d31] px-2.5 py-1 text-[11px] text-[#93c5fd]">
            <Terminal className="h-3.5 w-3.5" />
            <span>Console Python 3.12 (isolée)</span>
          </div>
          <div className="xp-scroll min-h-0 flex-1 overflow-y-auto p-3 font-[var(--font-dos)] text-[12px] leading-relaxed">
            {output.map((l, i) => (
              <div key={i} className="whitespace-pre-wrap text-[#86efac]">
                {l}
              </div>
            ))}
            {error && <div className="mt-1 whitespace-pre-wrap text-[#fca5a5]">{error}</div>}
          </div>
          <form onSubmit={handleRepl} className="flex items-center gap-1.5 border-t border-white/10 bg-[#131d31] px-2.5 py-1.5">
            <span className="font-mono text-[12px] font-bold text-[#60a5fa]">&gt;&gt;&gt;</span>
            <input
              type="text"
              value={replInput}
              onChange={(e) => setReplInput(e.target.value)}
              placeholder="2 + 2  ou  sum(range(10))"
              className="w-full min-w-0 bg-transparent font-mono text-[12px] text-white outline-none"
            />
          </form>
        </div>
      </div>
    </div>
  );
}
