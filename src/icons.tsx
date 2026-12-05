const paths = {
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.7-7.5 1.1-1.1a5.5 5.5 0 0 0 0-7.8Z M3 11h5l2-3 3 6 2-3h6',
  home: 'm3 10 9-7 9 7 M5 9v11h14V9 M10 20v-6h4v6',
  play: 'm8 5 12 7-12 7z',
  pause: 'M9 5v14 M15 5v14',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4',
  muted: 'M9 6 5 9H2v6h3l4 3z M15 9l6 6 m0-6-6 6',
  phone: 'M7 3H4a1 1 0 0 0-1 1c0 9.4 7.6 17 17 17a1 1 0 0 0 1-1v-3l-5-2-2 2a13 13 0 0 1-7-7l2-2z',
  message: 'M4 4h16v12H9l-5 4z M8 9h8 M8 12h5',
  replay: 'M3 12a9 9 0 1 1 2.5 6.2 M3 5v7h7',
  camera: 'M3 6h13v12H3z m13 4 5-3v10l-5-3',
  people: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M22 21v-2a4 4 0 0 0-3-3.9 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 3a4 4 0 0 1 0 8',
  bluetooth: 'm7 7 10 10-5 4V3l5 4L7 17',
  door: 'M4 21h16 M6 21V4h12v17 M14 13h1',
  coffee: 'M3 8h14v5a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5z M17 9h2a2 2 0 0 1 0 4h-2 M3 21h16 M8 2v3 M12 2v3',
  check: 'm5 12 5 5L20 7',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 6v6l4 2',
  alert: 'm12 3 10 17H2z M12 9v4 M12 16h.01',
  scan: 'M3 9V4h5 M16 4h5v5 M21 15v5h-5 M8 20H3v-5 M8 12h8',
  arrow: 'M5 12h14 m-5-5 5 5-5 5',
  send: 'm3 11 18-7-4 16-5-5-3 3v-5z M9 13l12-9',
  note: 'M4 4h16v11l-5 5H4z M15 20v-5h5 M8 8h8 M8 12h5',
  plus: 'M12 5v14 M5 12h14',
  list: 'M7 6h14 M7 12h14 M7 18h14 M3 6h.01 M3 12h.01 M3 18h.01',
} as const

export type IconName = keyof typeof paths

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
}

export function CardHeading({ icon, title, id, subtitle }: { icon: IconName; title: string; id: string; subtitle: string }) {
  return <>
    <div className={`heading-icon ${icon === 'send' ? 'telegram' : ''}`}><Icon name={icon} size={19} /></div>
    <div className="heading-copy"><h2 id={id}>{title}</h2><p>{subtitle}</p></div>
  </>
}
