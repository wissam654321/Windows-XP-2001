import React, { useEffect, useRef, useState } from 'react';
import { Pencil, Eraser, Trash2, Save, Download, Square, Circle, Minus } from 'lucide-react';

interface PaintAppProps {
  onSaveImage: (name: string, dataUrl: string) => void;
}

const PALETTE = [
  '#000000', '#7f7f7f', '#880015', '#ed1c24', '#ff7f27', '#fff200', '#22b14c',
  '#00a2e8', '#3f48cc', '#a349a4', '#ffffff', '#c3c3c3', '#b97a57', '#ffaec9',
  '#ffc90e', '#efe4b0', '#b5e61d', '#99d9ea', '#7092be', '#c8bfe7',
];

type Tool = 'brush' | 'eraser' | 'line' | 'rect' | 'circle';

export function PaintApp({ onSaveImage }: PaintAppProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const snapshotRef = useRef<ImageData | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const drawingRef = useRef(false);

  const [tool, setTool] = useState<Tool>('brush');
  const [color, setColor] = useState('#000000');
  const [size, setSize] = useState(4);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }, []);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = getCoords(e);
    drawingRef.current = true;
    startRef.current = p;
    snapshotRef.current = ctx.getImageData(0, 0, canvas.width, canvas.height);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = tool === 'eraser' ? '#ffffff' : color;
    ctx.lineWidth = tool === 'eraser' ? size * 2.5 : size;

    if (tool === 'brush' || tool === 'eraser') {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + 0.1, p.y + 0.1);
      ctx.stroke();
    }
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !startRef.current) return;
    const p = getCoords(e);

    if (tool === 'brush' || tool === 'eraser') {
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    } else if (snapshotRef.current) {
      ctx.putImageData(snapshotRef.current, 0, 0);
      ctx.strokeStyle = color;
      ctx.lineWidth = size;
      ctx.beginPath();
      if (tool === 'line') {
        ctx.moveTo(startRef.current.x, startRef.current.y);
        ctx.lineTo(p.x, p.y);
      } else if (tool === 'rect') {
        ctx.rect(
          startRef.current.x,
          startRef.current.y,
          p.x - startRef.current.x,
          p.y - startRef.current.y
        );
      } else if (tool === 'circle') {
        const rx = Math.abs(p.x - startRef.current.x) / 2;
        const ry = Math.abs(p.y - startRef.current.y) / 2;
        const cx = (startRef.current.x + p.x) / 2;
        const cy = (startRef.current.y + p.y) / 2;
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      }
      ctx.stroke();
    }
  };

  const handleUp = () => {
    drawingRef.current = false;
    startRef.current = null;
    snapshotRef.current = null;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  const handleSaveVm = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const name = `Dessin_${new Date().getHours()}h${String(new Date().getMinutes()).padStart(2, '0')}.png`;
    onSaveImage(name, canvas.toDataURL('image/png'));
    setSavedMsg(`Enregistré : Mes images\\${name}`);
    window.setTimeout(() => setSavedMsg(''), 2600);
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = 'dessin_xp.png';
    a.click();
  };

  const tools: Array<{ id: Tool; icon: React.ReactNode; label: string }> = [
    { id: 'brush', icon: <Pencil className="h-4 w-4" />, label: 'Crayon' },
    { id: 'eraser', icon: <Eraser className="h-4 w-4" />, label: 'Gomme' },
    { id: 'line', icon: <Minus className="h-4 w-4 -rotate-45" />, label: 'Ligne' },
    { id: 'rect', icon: <Square className="h-4 w-4" />, label: 'Rectangle' },
    { id: 'circle', icon: <Circle className="h-4 w-4" />, label: 'Ellipse' },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#ece9d8] text-[12px]">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#b9b5aa] bg-[#f4f2e8] px-2 py-1.5">
        {tools.map((t) => (
          <button
            key={t.id}
            type="button"
            title={t.label}
            onClick={() => setTool(t.id)}
            className={`xp-classic-btn flex h-7 w-7 items-center justify-center ${
              tool === t.id ? 'bg-[#cfe0fc] ring-1 ring-[#0054e3]' : ''
            }`}
          >
            {t.icon}
          </button>
        ))}

        <div className="mx-1 h-5 w-px bg-[#c9c6bc]" />

        <label className="flex items-center gap-1.5 text-[11px]">
          <span>Trait</span>
          <input
            type="range"
            min={1}
            max={18}
            value={size}
            onChange={(e) => setSize(Number(e.target.value))}
            className="w-20 accent-[#0054e3]"
          />
          <span className="w-4 tabular-nums">{size}</span>
        </label>

        <div className="mx-1 h-5 w-px bg-[#c9c6bc]" />

        <button
          type="button"
          onClick={handleClear}
          className="xp-classic-btn inline-flex items-center gap-1 px-2 py-1"
        >
          <Trash2 className="h-3.5 w-3.5 text-[#c9361e]" />
          <span>Effacer</span>
        </button>
        <button
          type="button"
          onClick={handleSaveVm}
          className="xp-classic-btn inline-flex items-center gap-1 px-2.5 py-1 font-medium"
        >
          <Save className="h-3.5 w-3.5 text-[#1d57b8]" />
          <span>Sauver (VM)</span>
        </button>
        <button
          type="button"
          onClick={handleDownload}
          className="xp-classic-btn inline-flex items-center gap-1 px-2 py-1"
          title="Exporter en PNG"
        >
          <Download className="h-3.5 w-3.5" />
        </button>
        {savedMsg && <span className="text-[11px] font-medium text-[#238f1a]">{savedMsg}</span>}
      </div>

      <div className="xp-scroll flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[#808080] p-3">
        <canvas
          ref={canvasRef}
          width={680}
          height={420}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          className="max-h-full max-w-full cursor-crosshair bg-white shadow-md touch-none"
        />
      </div>

      {/* Classic Bottom Color Palette */}
      <div className="flex flex-wrap items-center gap-2 border-t border-[#b9b5aa] bg-[#ece9d8] px-3 py-2">
        <div
          className="xp-bevel-in h-7 w-7 shrink-0"
          style={{ backgroundColor: color }}
          title={`Couleur active : ${color}`}
        />
        <div className="flex flex-wrap gap-1">
          {PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={`Couleur ${c}`}
              className={`h-5 w-5 border ${
                color === c ? 'border-[#0054e3] ring-1 ring-[#0054e3]' : 'border-[#7b7b7b]'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
