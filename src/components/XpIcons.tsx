import React from 'react';
import { AppId } from '../os/types';

export function XpLogoFlag({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 5.2C5.2 3.7 8.4 3.8 11.2 5.2L9.7 11.2C7.1 10 4.2 10 1 11.3L2 5.2Z" fill="#F25022" />
      <path d="M12.6 5.6C15.6 7 18.6 7.1 22 5.6L20.8 11.6C17.8 12.9 14.9 12.8 11.1 11.5L12.6 5.6Z" fill="#7FBA00" />
      <path d="M0.9 12.9C4 11.5 7 11.5 9.5 12.8L8.1 18.7C5.4 17.4 2.8 17.5 0 18.8L0.9 12.9Z" fill="#00A4EF" />
      <path d="M10.9 13.1C14.1 14.6 17.4 14.6 20.5 13.2L19.1 19.2C16.1 20.5 13 20.4 9.5 19L10.9 13.1Z" fill="#FFB900" />
    </svg>
  );
}

export function XpIcon({
  name,
  size = 36,
  full = false,
}: {
  name: AppId | 'folder' | 'text' | 'html' | 'image' | 'setup' | 'drive' | 'computer' | 'shield' | 'matrix';
  size?: number;
  full?: boolean;
}) {
  switch (name) {
    case 'vscode':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <defs>
            <linearGradient id="vscBg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1E3A5F" />
              <stop offset="50%" stopColor="#0F172A" />
              <stop offset="100%" stopColor="#091326" />
            </linearGradient>
            <linearGradient id="vscRibbon" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#0284C7" />
            </linearGradient>
            <linearGradient id="vscRight" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22D3EE" />
              <stop offset="100%" stopColor="#0369A1" />
            </linearGradient>
            <linearGradient id="vscGloss" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect x="3" y="4" width="42" height="40" rx="9" fill="url(#vscBg)" stroke="#38BDF8" strokeWidth="1.6" />
          <path d="M5 12C5 8 8 6 12 6H36C40 6 43 8 43 12V19C31 15 17 15 5 19V12Z" fill="url(#vscGloss)" />
          {/* Iconic VS Code folded ribbon */}
          <path d="M31.5 9.5L39 13.2V34.8L31.5 38.5V9.5Z" fill="url(#vscRight)" />
          <path d="M31.5 9.5L11.5 28L8.5 25.5L13 21.5L31.5 9.5Z" fill="#0EA5E9" opacity="0.92" />
          <path d="M31.5 38.5L11.5 20L8.5 22.5L13 26.5L31.5 38.5Z" fill="#0284C7" opacity="0.9" />
          <path d="M31.5 9.5L16.2 24L31.5 38.5V31.2L23.5 24L31.5 16.8V9.5Z" fill="url(#vscRibbon)" />
          <path d="M9 17.5L11.5 15.6L19.5 24L11.5 32.4L9 30.5L15.2 24L9 17.5Z" fill="#7DD3FC" />
          {/* Small XP spark badge */}
          <circle cx="38.5" cy="10.5" r="4" fill="#22C55E" stroke="#FFFFFF" strokeWidth="1.2" />
          <path d="M36.7 10.5L38 11.8L40.4 9.2" fill="none" stroke="#FFFFFF" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'store':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <defs>
            <linearGradient id="msBag" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#DCE8F8" />
            </linearGradient>
            <linearGradient id="msHandle" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#60A5FA" />
              <stop offset="100%" stopColor="#1D4ED8" />
            </linearGradient>
          </defs>
          {/* Shopping bag handle */}
          <path d="M16 15V12C16 7.8 19.6 5 24 5C28.4 5 32 7.8 32 12V15" fill="none" stroke="url(#msHandle)" strokeWidth="3.8" strokeLinecap="round" />
          {/* Bag body */}
          <rect x="6" y="13" width="36" height="30" rx="5" fill="url(#msBag)" stroke="#1E40AF" strokeWidth="2" />
          {/* Glossy top sheen */}
          <path d="M8 17C8 15.5 9 14.5 10.5 14.5H37.5C39 14.5 40 15.5 40 17V21C30 18.5 18 18.5 8 21V17Z" fill="#93C5FD" opacity="0.45" />
          {/* Classic 4-color Microsoft Store tiles */}
          <rect x="15" y="21" width="8" height="8" rx="1.2" fill="#F25022" />
          <rect x="25" y="21" width="8" height="8" rx="1.2" fill="#7FBA00" />
          <rect x="15" y="31" width="8" height="8" rx="1.2" fill="#00A4EF" />
          <rect x="25" y="31" width="8" height="8" rx="1.2" fill="#FFB900" />
        </svg>
      );

    case 'customApp':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <defs>
            <linearGradient id="caFrame" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#1E3A8A" />
            </linearGradient>
          </defs>
          <rect x="4" y="6" width="40" height="36" rx="5" fill="#F8FAFC" stroke="#1E40AF" strokeWidth="1.8" />
          <rect x="4" y="6" width="40" height="10" rx="4" fill="url(#caFrame)" />
          <circle cx="38" cy="11" r="2" fill="#EF4444" />
          <circle cx="32.5" cy="11" r="2" fill="#FACC15" />
          <path d="M18 22L24 18.5L30 22V29L24 32.5L18 29V22Z" fill="#2563EB" stroke="#1E3A8A" strokeWidth="1.4" />
          <path d="M18 22L24 25.5L30 22M24 25.5V32.5" fill="none" stroke="#BFDBFE" strokeWidth="1.4" />
        </svg>
      );

    case 'folder':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <path d="M4 12C4 9.8 5.8 8 8 8H18L22 13H40C42.2 13 44 14.8 44 17V36C44 38.2 42.2 40 40 40H8C5.8 40 4 38.2 4 36V12Z" fill="#D99B26" />
          <path d="M5 17C5 15.3 6.3 14 8 14H40C41.7 14 43 15.3 43 17V36C43 37.7 41.7 39 40 39H8C6.3 39 5 37.7 5 36V17Z" fill="#FFDC73" stroke="#B7791F" strokeWidth="1.2" />
          <path d="M6 17H42V21H6Z" fill="#FFEAA3" opacity="0.7" />
        </svg>
      );

    case 'computer':
    case 'explorer':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="6" y="7" width="36" height="25" rx="2.5" fill="#DCE5F2" stroke="#4D617D" strokeWidth="2" />
          <rect x="10" y="11" width="28" height="17" rx="1" fill="#1C6ED6" />
          <path d="M10 22C16 18 26 20 38 17V28H10V22Z" fill="#48A83A" />
          <path d="M12 13H24L18 20H12V13Z" fill="#7AC3FF" opacity="0.5" />
          <rect x="19" y="32" width="10" height="4" fill="#9AA9BE" stroke="#4D617D" strokeWidth="1.2" />
          <path d="M11 36H37L41 42H7L11 36Z" fill="#E3E8F0" stroke="#4D617D" strokeWidth="1.5" />
          <rect x="28" y="38.5" width="7" height="1.8" fill="#5CB85C" />
        </svg>
      );

    case 'drive':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <path d="M6 26L14 14H34L42 26V36C42 37.7 40.7 39 39 39H9C7.3 39 6 37.7 6 36V26Z" fill="#D5DCE6" stroke="#53647D" strokeWidth="1.8" />
          <path d="M6 26H42V35C42 36.7 40.7 38 39 38H9C7.3 38 6 36.7 6 35V26Z" fill="#BCC6D6" />
          <rect x="10" y="29" width="20" height="3" rx="1" fill="#4B5B73" />
          <rect x="33" y="29" width="5" height="3" rx="1" fill="#51C144" />
        </svg>
      );

    case 'browser':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <circle cx="24" cy="24" r="17" fill="#1C8DF2" stroke="#0C4A91" strokeWidth="2" />
          <ellipse cx="24" cy="24" rx="17" ry="7" fill="none" stroke="#96D4FF" strokeWidth="1.8" />
          <ellipse cx="24" cy="24" rx="7" ry="17" fill="none" stroke="#96D4FF" strokeWidth="1.6" />
          <path d="M8 31C12 18 33 8 41 15C45 18 40 24 28 30C17 35 6 36 8 31Z" fill="none" stroke="#FFC83D" strokeWidth="4.2" strokeLinecap="round" />
          <text x="24" y="31" textAnchor="middle" fill="#FFFFFF" fontSize="22" fontWeight="bold" fontFamily="Georgia, serif">e</text>
        </svg>
      );

    case 'terminal':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="5" y="8" width="38" height="32" rx="3" fill="#1A1A1A" stroke="#4D6A9E" strokeWidth="2" />
          <rect x="5" y="8" width="38" height="7" rx="1.5" fill="#1C60CE" />
          <circle cx="38" cy="11.5" r="1.8" fill="#E65239" />
          <text x="10" y="27" fill="#52F276" fontSize="13" fontWeight="bold" fontFamily="monospace">C:\&gt;</text>
          <rect x="10" y="31" width="12" height="3" fill="#D5D5D5" />
        </svg>
      );

    case 'media':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <circle cx="24" cy="24" r="18" fill="#1C5EC9" stroke="#0B3B8C" strokeWidth="2" />
          <circle cx="24" cy="24" r="12" fill="#F2952C" />
          <path d="M12 24A12 12 0 0 1 24 12V24Z" fill="#7AC83B" />
          <path d="M24 24L36 24A12 12 0 0 1 24 36Z" fill="#2CB5E8" />
          <circle cx="24" cy="24" r="7" fill="#0B3B8C" />
          <path d="M22 19L30 24L22 29V19Z" fill="#FFFFFF" />
        </svg>
      );

    case 'games':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="6" y="13" width="36" height="24" rx="8" fill="#ECEEF2" stroke="#4D5B70" strokeWidth="2" />
          <path d="M16 20V30M11 25H21" stroke="#303C4F" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="32" cy="22" r="2.5" fill="#E04338" />
          <circle cx="36" cy="26" r="2.5" fill="#3273DC" />
          <circle cx="28" cy="26" r="2.5" fill="#34A853" />
          <circle cx="32" cy="30" r="2.5" fill="#F4B400" />
        </svg>
      );

    case 'notepad':
    case 'text':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="10" y="6" width="28" height="36" rx="2" fill="#FFFFFF" stroke="#536885" strokeWidth="1.8" />
          <rect x="10" y="6" width="28" height="7" fill="#5CB5F2" />
          <line x1="15" y1="19" x2="33" y2="19" stroke="#8BA1BC" strokeWidth="2" />
          <line x1="15" y1="24" x2="33" y2="24" stroke="#8BA1BC" strokeWidth="2" />
          <line x1="15" y1="29" x2="29" y2="29" stroke="#8BA1BC" strokeWidth="2" />
          <line x1="15" y1="34" x2="25" y2="34" stroke="#8BA1BC" strokeWidth="2" />
        </svg>
      );

    case 'paint':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <path d="M24 8C14 8 6 15 6 24C6 33 13 40 22 40C25 40 27 38 27 35.5C27 33.8 26 32.5 27.5 31.5C29 30.5 33 31 36 29C40 26.5 42 22 41 18C39.5 12 32.5 8 24 8Z" fill="#FFF3CF" stroke="#9C7A33" strokeWidth="1.8" />
          <circle cx="15" cy="21" r="3.2" fill="#E03E36" />
          <circle cx="21" cy="14" r="3.2" fill="#3273DC" />
          <circle cx="30" cy="15" r="3.2" fill="#46A832" />
          <circle cx="34" cy="22" r="3.2" fill="#F2B824" />
          <circle cx="15" cy="30" r="3" fill="#8C52FF" />
        </svg>
      );

    case 'installer':
    case 'setup':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="8" y="13" width="32" height="27" rx="2.5" fill="#E5EFFA" stroke="#2D5DA8" strokeWidth="2" />
          <path d="M8 13L15 6H33L40 13H8Z" fill="#B5D0F5" stroke="#2D5DA8" strokeWidth="1.6" />
          <path d="M24 18V32M18 26L24 32L30 26" stroke="#2A8F27" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'control':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="6" y="8" width="36" height="32" rx="3" fill="#ECEEF2" stroke="#4D617D" strokeWidth="2" />
          <rect x="11" y="15" width="26" height="4" rx="2" fill="#BAC5D4" />
          <circle cx="19" cy="17" r="4.5" fill="#2A6ED6" stroke="#FFFFFF" strokeWidth="1.5" />
          <rect x="11" y="27" width="26" height="4" rx="2" fill="#BAC5D4" />
          <circle cx="30" cy="29" r="4.5" fill="#3FA13B" stroke="#FFFFFF" strokeWidth="1.5" />
        </svg>
      );

    case 'calculator':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="10" y="6" width="28" height="36" rx="3" fill="#DCE2EA" stroke="#4A5B73" strokeWidth="2" />
          <rect x="14" y="10" width="20" height="8" rx="1" fill="#C4DFD0" stroke="#4A5B73" strokeWidth="1.2" />
          <rect x="14" y="22" width="5" height="4" fill="#FFFFFF" stroke="#6E7F96" />
          <rect x="21.5" y="22" width="5" height="4" fill="#FFFFFF" stroke="#6E7F96" />
          <rect x="29" y="22" width="5" height="4" fill="#F2952C" stroke="#A65E14" />
          <rect x="14" y="28.5" width="5" height="4" fill="#FFFFFF" stroke="#6E7F96" />
          <rect x="21.5" y="28.5" width="5" height="4" fill="#FFFFFF" stroke="#6E7F96" />
          <rect x="29" y="28.5" width="5" height="10" fill="#2F71DB" stroke="#184390" />
          <rect x="14" y="34.5" width="12.5" height="4" fill="#FFFFFF" stroke="#6E7F96" />
        </svg>
      );

    case 'viewer':
    case 'image':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="6" y="10" width="36" height="28" rx="2" fill="#FFFFFF" stroke="#4E6687" strokeWidth="2" />
          <rect x="10" y="14" width="28" height="20" fill="#70B8F5" />
          <circle cx="17" cy="20" r="3" fill="#FFE45E" />
          <path d="M10 34L19 23L26 30L31 25L38 34H10Z" fill="#46A13C" />
        </svg>
      );

    case 'recycle':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <ellipse cx="24" cy="11" rx="13" ry="3.5" fill="#B5C5D9" stroke="#536885" strokeWidth="1.6" />
          <path d="M11 11L14 39C14 41 18.5 42.5 24 42.5C29.5 42.5 34 41 34 39L37 11" fill="#DCE8F5" stroke="#536885" strokeWidth="1.6" />
          {full && (
            <>
              <circle cx="20" cy="11" r="4.5" fill="#FFFDF5" stroke="#A6A6A6" />
              <circle cx="27" cy="10" r="4" fill="#E8F0FF" stroke="#8F9FB8" />
            </>
          )}
          <path d="M24 20L28 27H20L24 20Z" fill="none" stroke="#2F8E37" strokeWidth="2.3" strokeLinejoin="round" />
        </svg>
      );

    case 'shield':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <path d="M24 5L40 11V24C40 34 32 41 24 44C16 41 8 34 8 24V11L24 5Z" fill="#2E8B57" stroke="#185433" strokeWidth="2" />
          <path d="M17 24L22 29L32 18" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'matrix':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="6" y="8" width="36" height="32" rx="3" fill="#0B1F0F" stroke="#267335" strokeWidth="2" />
          <text x="12" y="21" fill="#4CFF70" fontSize="10" fontFamily="monospace">0110</text>
          <text x="12" y="32" fill="#2BD44E" fontSize="10" fontFamily="monospace">1001</text>
        </svg>
      );

    case 'cubecraft':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <polygon points="24,6 42,15 24,24 6,15" fill="#63B83B" stroke="#2F6E17" strokeWidth="1.5" />
          <polygon points="6,15 24,24 24,42 6,33" fill="#8C5B32" stroke="#4D2F16" strokeWidth="1.5" />
          <polygon points="42,15 24,24 24,42 42,33" fill="#6E4423" stroke="#3D2411" strokeWidth="1.5" />
          <polygon points="6,15 24,24 24,29 19,26 14,25 6,20" fill="#4C9E29" />
          <polygon points="42,15 24,24 24,29 30,25 36,24 42,20" fill="#3D8220" />
        </svg>
      );

    case 'exeRunner':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="7" y="9" width="34" height="30" rx="2.5" fill="#ECE9D8" stroke="#1E4B9E" strokeWidth="2" />
          <rect x="7" y="9" width="34" height="8" rx="1.5" fill="#1F63D1" />
          <rect x="13" y="22" width="22" height="11" rx="1.5" fill="#222C3D" />
          <text x="24" y="30.5" textAnchor="middle" fill="#63F084" fontSize="8.5" fontWeight="bold" fontFamily="monospace">.EXE</text>
        </svg>
      );

    case 'defender':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <path d="M24 4L41 10.5V24.5C41 35 33 41.5 24 44.5C15 41.5 7 35 7 24.5V10.5L24 4Z" fill="#0B5ED7" stroke="#083B8A" strokeWidth="2" />
          <path d="M24 7.5V41C16.8 38.4 10.5 33 10.5 24.3V12.8L24 7.5Z" fill="#2D8CFF" />
          <path d="M24 7.5H24V24H10.5V12.8L24 7.5Z" fill="#5CB3FF" opacity="0.6" />
          <path d="M24 24H37.5C37.5 33 31.2 38.4 24 41V24Z" fill="#084298" opacity="0.55" />
          <path d="M17.5 24.5L22 29L31.5 19" fill="none" stroke="#FFFFFF" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'taskmgr':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="6" y="9" width="36" height="30" rx="2.5" fill="#0D1F14" stroke="#4D617D" strokeWidth="2" />
          <path d="M10 29L16 25L20 30L25 16L29 27L34 22L38 25" fill="none" stroke="#4ADE80" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="6" y1="24" x2="42" y2="24" stroke="#22C55E" strokeOpacity="0.25" strokeWidth="1" />
        </svg>
      );

    case 'clock':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <circle cx="24" cy="24" r="18" fill="#FFFFFF" stroke="#1E52A8" strokeWidth="3" />
          <circle cx="24" cy="24" r="14" fill="none" stroke="#CBD5E1" strokeWidth="1" />
          <line x1="24" y1="24" x2="24" y2="14" stroke="#1E293B" strokeWidth="2.6" strokeLinecap="round" />
          <line x1="24" y1="24" x2="32" y2="27" stroke="#1D57B8" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="24" cy="24" r="2.2" fill="#DC2626" />
        </svg>
      );

    case 'regedit':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="8" y="8" width="12" height="12" rx="1.5" fill="#2563EB" stroke="#1E3A8A" strokeWidth="1.5" />
          <rect x="24" y="8" width="12" height="12" rx="1.5" fill="#60A5FA" stroke="#1E3A8A" strokeWidth="1.5" />
          <rect x="14" y="24" width="12" height="12" rx="1.5" fill="#3B82F6" stroke="#1E3A8A" strokeWidth="1.5" />
          <rect x="29" y="27" width="11" height="11" rx="1.5" fill="#F59E0B" stroke="#92400E" strokeWidth="1.5" />
        </svg>
      );

    case 'services':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <circle cx="19" cy="20" r="10" fill="#CBD5E1" stroke="#475569" strokeWidth="2.2" />
          <circle cx="19" cy="20" r="4" fill="#FFFFFF" stroke="#475569" strokeWidth="1.5" />
          <circle cx="32" cy="30" r="9" fill="#93C5FD" stroke="#1E40AF" strokeWidth="2.2" />
          <circle cx="32" cy="30" r="3.5" fill="#FFFFFF" stroke="#1E40AF" strokeWidth="1.5" />
        </svg>
      );

    case 'eventvwr':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="8" y="7" width="32" height="34" rx="2.5" fill="#F8FAFC" stroke="#475569" strokeWidth="2" />
          <rect x="8" y="7" width="32" height="8" fill="#1D4ED8" />
          <circle cx="14" cy="22" r="2.6" fill="#2563EB" />
          <line x1="20" y1="22" x2="34" y2="22" stroke="#64748B" strokeWidth="2" />
          <circle cx="14" cy="29" r="2.6" fill="#F59E0B" />
          <line x1="20" y1="29" x2="32" y2="29" stroke="#64748B" strokeWidth="2" />
          <circle cx="14" cy="36" r="2.6" fill="#DC2626" />
          <line x1="20" y1="36" x2="35" y2="36" stroke="#64748B" strokeWidth="2" />
        </svg>
      );

    case 'defrag':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="6" y="12" width="36" height="24" rx="2" fill="#FFFFFF" stroke="#475569" strokeWidth="2" />
          <rect x="9" y="16" width="6" height="16" fill="#2563EB" />
          <rect x="16" y="16" width="4" height="16" fill="#DC2626" />
          <rect x="21" y="16" width="7" height="16" fill="#2563EB" />
          <rect x="29" y="16" width="5" height="16" fill="#16A34A" />
          <rect x="35" y="16" width="4" height="16" fill="#E2E8F0" />
        </svg>
      );

    case 'devmgmt':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="12" y="12" width="24" height="24" rx="3" fill="#1E293B" stroke="#64748B" strokeWidth="2" />
          <rect x="18" y="18" width="12" height="12" rx="1" fill="#38BDF8" />
          <path d="M18 6V12M24 6V12M30 6V12M18 36V42M24 36V42M30 36V42M6 18H12M6 24H12M6 30H12M36 18H42M36 24H42M36 30H42" stroke="#94A3B8" strokeWidth="2.4" />
        </svg>
      );

    case 'messenger':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <circle cx="19" cy="18" r="6" fill="#3B82F6" stroke="#1E3A8A" strokeWidth="1.5" />
          <path d="M9 36C9 29 14 25 19 25C24 25 29 29 29 36Z" fill="#60A5FA" stroke="#1E3A8A" strokeWidth="1.5" />
          <circle cx="31" cy="20" r="5" fill="#22C55E" stroke="#14532D" strokeWidth="1.5" />
          <path d="M23 36C23 30.5 27 27 31 27C35 27 39 30.5 39 36Z" fill="#4ADE80" stroke="#14532D" strokeWidth="1.5" />
        </svg>
      );

    case 'archiver':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <rect x="10" y="6" width="28" height="36" rx="2" fill="#FDE68A" stroke="#92400E" strokeWidth="2" />
          <rect x="21" y="6" width="6" height="36" fill="#B45309" opacity="0.25" />
          <rect x="20" y="10" width="8" height="4" fill="#78350F" />
          <rect x="20" y="17" width="8" height="4" fill="#78350F" />
          <rect x="20" y="24" width="8" height="4" fill="#78350F" />
          <rect x="18" y="31" width="12" height="7" rx="1.5" fill="#374151" />
        </svg>
      );

    case 'python':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <path d="M24 6C16 6 16.5 9.5 16.5 9.5L16.5 14H24.5V16H13C13 16 7 15.3 7 24C7 32.7 12.2 32 12.2 32H15.5V27.8C15.5 27.8 15.3 22.5 20.6 22.5H28.4C28.4 22.5 32.5 22.6 32.5 18.5V10.8C32.5 10.8 33.2 6 24 6Z" fill="#3776AB" />
          <circle cx="20.2" cy="10.8" r="1.8" fill="#FFFFFF" />
          <path d="M24 42C32 42 31.5 38.5 31.5 38.5V34H23.5V32H35C35 32 41 32.7 41 24C41 15.3 35.8 16 35.8 16H32.5V20.2C32.5 20.2 32.7 25.5 27.4 25.5H19.6C19.6 25.5 15.5 25.4 15.5 29.5V37.2C15.5 37.2 14.8 42 24 42Z" fill="#FFD43B" />
          <circle cx="27.8" cy="37.2" r="1.8" fill="#FFFFFF" />
        </svg>
      );

    case 'html':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
          <path d="M10 6H30L38 14V42H10V6Z" fill="#FFFFFF" stroke="#2563EB" strokeWidth="2" />
          <path d="M30 6V14H38" fill="#DBEAFE" stroke="#2563EB" strokeWidth="2" />
          <circle cx="24" cy="27" r="9" fill="#3B82F6" />
          <path d="M15 27H33M24 18C27 21 27 33 24 36M24 18C21 21 21 33 24 36" fill="none" stroke="#FFFFFF" strokeWidth="1.4" />
        </svg>
      );
  }
}
