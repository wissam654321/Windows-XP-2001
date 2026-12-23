import React, { useState } from 'react';
import { ZoomIn, ZoomOut, RotateCw, ChevronLeft, ChevronRight, Image as ImageIcon } from 'lucide-react';
import { VfsNode } from '../os/types';

interface ImageViewerAppProps {
  nodes: VfsNode[];
  initialFileId?: string;
}

export function ImageViewerApp({ nodes, initialFileId }: ImageViewerAppProps) {
  const images = nodes.filter(
    (n) => !n.trashed && (n.mimeType === 'image/jpeg' || n.mimeType === 'image/png') && n.content
  );
  const startIdx = Math.max(0, images.findIndex((i) => i.id === initialFileId));
  const [idx, setIdx] = useState(startIdx);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  const current = images[idx];

  if (!current) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 bg-[#eef2f8] text-[#4b5563]">
        <ImageIcon className="h-12 w-12 opacity-40" />
        <p className="text-[13px]">Aucune image disponible dans C:\Mes images.</p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#eef2f8]">
      <div className="flex flex-1 items-center justify-center overflow-hidden bg-[#1e2430] p-4">
        <img
          src={current.content}
          alt={current.name}
          referrerPolicy="no-referrer"
          style={{
            transform: `scale(${zoom}) rotate(${rotation}deg)`,
            transition: 'transform 160ms ease',
          }}
          className="max-h-full max-w-full rounded object-contain shadow-xl"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#c5c2b8] bg-[#ece9d8] px-3 py-2 text-[12px]">
        <span className="truncate font-medium text-[#1f2937]">
          {current.name} ({idx + 1}/{images.length})
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className="xp-classic-btn p-1"
            onClick={() => setIdx((i) => (i - 1 + images.length) % images.length)}
            title="Précédente"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="xp-classic-btn p-1"
            onClick={() => setIdx((i) => (i + 1) % images.length)}
            title="Suivante"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="xp-classic-btn p-1"
            onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
            title="Zoom arrière"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="xp-classic-btn p-1"
            onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))}
            title="Zoom avant"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="xp-classic-btn p-1"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            title="Pivoter 90°"
          >
            <RotateCw className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
