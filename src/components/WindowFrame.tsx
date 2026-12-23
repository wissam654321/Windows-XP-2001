import React, { useEffect, useRef, useState } from 'react';
import { Minus, Square, X, Copy, MousePointerClick, MousePointer } from 'lucide-react';
import { WindowState, XpThemeId } from '../os/types';
import { XpIcon } from './XpIcons';

interface WindowFrameProps {
  win: WindowState;
  isActive: boolean;
  isMobile: boolean;
  theme: XpThemeId;
  mouseLockEnabled?: boolean;
  onToggleMouseLock?: () => void;
  onFocus: () => void;
  onClose: () => void;
  onMinimize: () => void;
  onMaximize: () => void;
  onMove: (x: number, y: number) => void;
  onResize: (width: number, height: number) => void;
  children: React.ReactNode;
}

export function WindowFrame({
  win,
  isActive,
  isMobile,
  theme,
  mouseLockEnabled,
  onToggleMouseLock,
  onFocus,
  onClose,
  onMinimize,
  onMaximize,
  onMove,
  onResize,
  children,
}: WindowFrameProps) {
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const resizeRef = useRef<{ startX: number; startY: number; origW: number; origH: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (dragRef.current) {
        const dx = e.clientX - dragRef.current.startX;
        const dy = e.clientY - dragRef.current.startY;
        const nextX = Math.max(-win.width + 100, Math.min(window.innerWidth - 80, dragRef.current.origX + dx));
        const nextY = Math.max(0, Math.min(window.innerHeight - 68, dragRef.current.origY + dy));
        onMove(nextX, nextY);
      } else if (resizeRef.current) {
        const dx = e.clientX - resizeRef.current.startX;
        const dy = e.clientY - resizeRef.current.startY;
        onResize(
          Math.max(win.minWidth, Math.min(window.innerWidth - win.x, resizeRef.current.origW + dx)),
          Math.max(win.minHeight, Math.min(window.innerHeight - win.y - 34, resizeRef.current.origH + dy))
        );
      }
    };
    const handleUp = () => {
      dragRef.current = null;
      resizeRef.current = null;
      setDragging(false);
    };
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [onMove, onResize, win.minHeight, win.minWidth, win.width, win.x, win.y]);

  const isMaximized = win.isMaximized || isMobile;
  const roundedClass = theme === 'classic98' || isMaximized ? 'rounded-none' : 'rounded-t-[7px]';
  const titleTextClass = theme === 'silver' ? 'text-[#1c2333]' : 'text-white';

  const frameStyle: React.CSSProperties = isMaximized
    ? {
        left: 0,
        top: 0,
        width: '100%',
        height: 'calc(100% - var(--xp-taskbar-h))',
        zIndex: win.isMinimized ? -1 : win.zIndex,
      }
    : {
        left: win.x,
        top: win.y,
        width: win.width,
        height: win.height,
        zIndex: win.isMinimized ? -1 : win.zIndex,
      };

  return (
    <section
      role="dialog"
      aria-label={win.title}
      aria-hidden={win.isMinimized || undefined}
      style={{
        ...frameStyle,
        backgroundColor: 'var(--xp-surface)',
        borderColor: isActive ? 'var(--xp-frame)' : 'var(--xp-frame-inactive)',
        ...(win.isMinimized ? { visibility: 'hidden', pointerEvents: 'none', opacity: 0 } : {}),
      }}
      onMouseDown={onFocus}
      className={`xp-window-frame xp-window-enter fixed flex flex-col overflow-hidden border-[3px] ${roundedClass} ${
        dragging ? 'cursor-grabbing' : ''
      }`}
    >
      {/* Title Bar */}
      <div
        onMouseDown={(e) => {
          if (isMaximized || (e.target as HTMLElement).closest('button')) return;
          onFocus();
          setDragging(true);
          dragRef.current = { startX: e.clientX, startY: e.clientY, origX: win.x, origY: win.y };
        }}
        onDoubleClick={() => {
          if (!isMobile) onMaximize();
        }}
        style={{
          background: isActive ? 'var(--xp-title-active)' : 'var(--xp-title-inactive)',
        }}
        className={`flex h-8 shrink-0 items-center justify-between gap-2 px-2 select-none ${
          !isMaximized ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="flex shrink-0 items-center justify-center">
            {win.iconDataUrl ? (
              <img src={win.iconDataUrl} alt="" className="h-[17px] w-[17px] rounded-[2px] object-contain" />
            ) : (
              <XpIcon name={win.iconType || win.appId} size={17} />
            )}
          </div>
          <span
            className={`truncate text-[13px] font-bold tracking-tight ${titleTextClass}`}
            style={{
              textShadow: theme === 'silver' ? '0 1px 0 rgba(255,255,255,0.65)' : '0 1px 1px rgba(0,0,0,0.55)',
            }}
          >
            {win.title}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {onToggleMouseLock && (
            <button
              type="button"
              title={
                mouseLockEnabled
                  ? 'Capture de souris 3D active — cliquer pour libérer la souris (menus, inventaire)'
                  : 'Souris libre (capture bloquée) — cliquer pour réactiver la souris 3D'
              }
              aria-label={mouseLockEnabled ? 'Désactiver la capture de souris' : 'Activer la capture de souris'}
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.stopPropagation();
                onToggleMouseLock();
              }}
              className={`flex h-[22px] w-[22px] items-center justify-center rounded-[3px] border border-white/70 text-white shadow-sm hover:brightness-110 active:brightness-90 ${
                mouseLockEnabled
                  ? 'bg-gradient-to-b from-[#4ade80] to-[#15803d]'
                  : 'bg-gradient-to-b from-[#f59e0b] to-[#b45309]'
              }`}
            >
              {mouseLockEnabled ? (
                <MousePointerClick className="h-3.5 w-3.5 stroke-[2.4]" />
              ) : (
                <MousePointer className="h-3.5 w-3.5 stroke-[2.4]" />
              )}
            </button>
          )}
          <button
            type="button"
            title="Réduire"
            aria-label="Réduire"
            onClick={(e) => {
              e.stopPropagation();
              onMinimize();
            }}
            className="flex h-[22px] w-[22px] items-center justify-center rounded-[3px] border border-white/70 bg-gradient-to-b from-[#6ca7fb] to-[#1e5ad7] text-white shadow-sm hover:brightness-110 active:brightness-90"
          >
            <Minus className="h-3.5 w-3.5 stroke-[2.75]" />
          </button>
          {!isMobile && (
            <button
              type="button"
              title={win.isMaximized ? 'Restaurer' : 'Agrandir'}
              aria-label={win.isMaximized ? 'Restaurer' : 'Agrandir'}
              onClick={(e) => {
                e.stopPropagation();
                onMaximize();
              }}
              className="flex h-[22px] w-[22px] items-center justify-center rounded-[3px] border border-white/70 bg-gradient-to-b from-[#6ca7fb] to-[#1e5ad7] text-white shadow-sm hover:brightness-110 active:brightness-90"
            >
              {win.isMaximized ? <Copy className="h-3 w-3 stroke-[2.5]" /> : <Square className="h-3 w-3 stroke-[2.5]" />}
            </button>
          )}
          <button
            type="button"
            title="Fermer"
            aria-label="Fermer"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="flex h-[22px] w-[22px] items-center justify-center rounded-[3px] border border-white/70 bg-gradient-to-b from-[#f08365] to-[#c9361e] text-white shadow-sm hover:brightness-110 active:brightness-90"
          >
            <X className="h-3.5 w-3.5 stroke-[2.75]" />
          </button>
        </div>
      </div>

      {/* Window Content */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#ece9d8] text-[#111827]">
        {children}
      </div>

      {/* Bottom-right Resize Handle */}
      {!isMaximized && (
        <div
          aria-hidden="true"
          onMouseDown={(e) => {
            e.stopPropagation();
            onFocus();
            resizeRef.current = { startX: e.clientX, startY: e.clientY, origW: win.width, origH: win.height };
          }}
          className="absolute right-0 bottom-0 h-3.5 w-3.5 cursor-nwse-resize"
          style={{
            background:
              'linear-gradient(135deg, transparent 45%, rgba(0,0,0,0.3) 46%, rgba(0,0,0,0.3) 55%, transparent 56%, transparent 68%, rgba(0,0,0,0.3) 69%, rgba(0,0,0,0.3) 78%, transparent 79%)',
          }}
        />
      )}
    </section>
  );
}
