import React, { useState } from 'react';
import { Send, Zap } from 'lucide-react';
import { playDingSound, playWarningSound } from '../os/sound';

interface Contact {
  id: string;
  name: string;
  status: 'online' | 'busy' | 'away';
  tagline: string;
  replies: string[];
}

const CONTACTS: Contact[] = [
  {
    id: 'clippy',
    name: 'Clippy 98',
    status: 'online',
    tagline: 'Il semble que vous exploriez Windows XP !',
    replies: [
      'Avez-vous essayé de glisser un fichier sur un dossier dans l’Explorateur ?',
      'Astuce : tapez « regedit » ou « services.msc » dans Exécuter...',
      'Pensez à défragmenter votre disque C: de temps en temps !',
      'N’oubliez pas : Windows Defender veille sur C:\\ en temps réel.',
    ],
  },
  {
    id: 'sysadmin',
    name: 'Admin_Reseau_2001',
    status: 'online',
    tagline: 'Modem 56k connecté — ne décrochez pas le téléphone !',
    replies: [
      'Tous les paquets réseau sortent via le relais isolé, RAS.',
      'J’ai vérifié le fichier hosts dans C:\\WINDOWS\\System32\\drivers\\etc\\.',
      'Si tu coupes AudioSrv dans Services, plus aucun son XP ne sortira !',
    ],
  },
  {
    id: 'gamer',
    name: 'PixelGamer99',
    status: 'away',
    tagline: 'En train de jouer à CubeCraft 3D',
    replies: [
      'Mon record au Démineur est de 42 secondes, tu peux faire mieux ?',
      'Importe un fichier nommé Minecraft.exe pour lancer CubeCraft 3D direct !',
      'Rejoins-moi sur Serpent 98 ou Tétrablocs 95 !',
    ],
  },
];

interface Msg {
  from: string;
  text: string;
  time: string;
  isSystem?: boolean;
}

export function MessengerApp({ username }: { username: string }) {
  const [selectedId, setSelectedId] = useState(CONTACTS[0].id);
  const [myStatus, setMyStatus] = useState<'En ligne' | 'Occupé' | 'Absent'>('En ligne');
  const [input, setInput] = useState('');
  const [shaking, setShaking] = useState(false);
  const [threads, setThreads] = useState<Record<string, Msg[]>>({
    clippy: [
      {
        from: 'Clippy 98',
        text: 'Bienvenue sur XP Messenger ! Envoyez un message ou testez le bouton Wizz !',
        time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      },
    ],
    sysadmin: [],
    gamer: [],
  });

  const contact = CONTACTS.find((c) => c.id === selectedId) || CONTACTS[0];
  const msgs = threads[selectedId] || [];

  const sendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = input.trim();
    if (!clean) return;
    const now = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    setThreads((prev) => ({
      ...prev,
      [selectedId]: [...(prev[selectedId] || []), { from: username, text: clean, time: now }],
    }));
    setInput('');
    window.setTimeout(() => {
      playDingSound();
      const reply = contact.replies[Math.floor(Math.random() * contact.replies.length)];
      setThreads((prev) => ({
        ...prev,
        [selectedId]: [
          ...(prev[selectedId] || []),
          {
            from: contact.name,
            text: reply,
            time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
          },
        ],
      }));
    }, 600);
  };

  const triggerWizz = () => {
    playWarningSound();
    setShaking(true);
    window.setTimeout(() => setShaking(false), 450);
    setThreads((prev) => ({
      ...prev,
      [selectedId]: [
        ...(prev[selectedId] || []),
        {
          from: 'Système',
          text: 'Vous venez d’envoyer un Wizz !',
          time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
          isSystem: true,
        },
      ],
    }));
  };

  return (
    <div
      className={`flex h-full min-h-0 bg-[#eef4fb] text-[12px] ${
        shaking ? 'animate-bounce' : ''
      }`}
    >
      {/* Contacts Sidebar */}
      <aside className="flex w-[195px] shrink-0 flex-col border-r border-[#9cb9df] bg-gradient-to-b from-[#d8e8fa] to-[#edf4fc]">
        <div className="border-b border-[#9cb9df] bg-[#1e5cb8] p-2.5 text-white">
          <div className="truncate font-bold">{username}</div>
          <select
            value={myStatus}
            onChange={(e) => setMyStatus(e.target.value as 'En ligne' | 'Occupé' | 'Absent')}
            className="mt-1 w-full rounded bg-white/90 px-1.5 py-0.5 text-[11px] font-medium text-[#1e3a8a]"
          >
            <option>En ligne</option>
            <option>Occupé</option>
            <option>Absent</option>
          </select>
        </div>

        <div className="xp-scroll flex-1 space-y-1 overflow-y-auto p-1.5">
          <div className="px-1.5 pt-1 text-[10.5px] font-bold uppercase text-[#475569]">
            Contacts ({CONTACTS.length})
          </div>
          {CONTACTS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedId(c.id)}
              className={`flex w-full items-start gap-2 rounded px-2 py-2 text-left transition-colors ${
                selectedId === c.id ? 'bg-[#cfe0fc] font-bold text-[#0c2d5c]' : 'hover:bg-white/70'
              }`}
            >
              <span
                className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                  c.status === 'online' ? 'bg-[#22c55e]' : c.status === 'away' ? 'bg-[#f59e0b]' : 'bg-[#ef4444]'
                }`}
              />
              <div className="min-w-0">
                <div className="truncate text-[12px]">{c.name}</div>
                <div className="truncate text-[10px] font-normal text-[#475569]">{c.tagline}</div>
              </div>
            </button>
          ))}
        </div>
      </aside>

      {/* Conversation */}
      <div className="flex min-w-0 flex-1 flex-col bg-white">
        <div className="flex items-center justify-between border-b border-[#cbd5e1] bg-[#f1f6fc] px-3 py-2">
          <div className="min-w-0">
            <div className="truncate font-bold text-[#0c2d5c]">{contact.name}</div>
            <div className="truncate text-[10.5px] text-[#64748b]">{contact.tagline}</div>
          </div>
          <button
            type="button"
            onClick={triggerWizz}
            className="xp-classic-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#b45309]"
            title="Envoyer un Wizz !"
          >
            <Zap className="h-3.5 w-3.5" /> Wizz !
          </button>
        </div>

        <div className="xp-scroll min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {msgs.length === 0 ? (
            <div className="py-10 text-center text-[11.5px] text-[#94a3b8]">
              Dites bonjour à {contact.name} ! (Messagerie locale hors-ligne)
            </div>
          ) : (
            msgs.map((m, i) => (
              <div key={i} className={m.isSystem ? 'text-center text-[11px] font-semibold text-[#b45309] italic' : ''}>
                {m.isSystem ? (
                  <span>— {m.text} ({m.time}) —</span>
                ) : (
                  <div>
                    <div className="text-[11px] text-[#64748b]">
                      <strong className={m.from === username ? 'text-[#1d4ed8]' : 'text-[#15803d]'}>{m.from}</strong>{' '}
                      <span className="tabular-nums">({m.time})</span>
                    </div>
                    <div className="pl-2 text-[12.5px] text-[#0f172a]">{m.text}</div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <form onSubmit={sendMessage} className="flex gap-2 border-t border-[#cbd5e1] bg-[#eef4fb] p-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Écrire à ${contact.name}...`}
            className="flex-1 rounded border border-[#7f9db9] bg-white px-2.5 py-1.5 text-[12px] focus:border-[#2563eb] focus:outline-none"
          />
          <button type="submit" className="xp-classic-btn inline-flex items-center gap-1 px-3.5 py-1.5 font-bold">
            <Send className="h-3.5 w-3.5 text-[#1d57b8]" /> Envoyer
          </button>
        </form>
      </div>
    </div>
  );
}
