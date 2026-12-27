// Wochenküche – Oberfläche nach dem Design-Entwurf „Wochenküche: App-Entwurf“ (alle Bildschirme). Zustand und Aktionen kommen aus viewModel.js.
import { Fragment } from 'react';

export default function View({ v, children }) {
  return (
    <div className="wk-app">
    {v.isPlan && (
      <div className="wk-col" style={{ flex: 1, minHeight: '0', overflowY: 'auto', scrollbarWidth: 'none', padding: '28px 16px 24px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <div style={{ paddingLeft: '4px' }}>
            <h1 style={{ margin: '0', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 800, fontSize: '32px', lineHeight: 1.1 }}>{v.week.title}</h1>
            <div style={{ color: '#4A5B53', marginTop: '4px' }}>{v.week.range}</div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" aria-label="Vorherige Woche" disabled={v.atStart} onClick={v.prevWeek} style={{ width: '48px', height: '48px', border: '0', borderRadius: '24px', background: '#DDE4E0', color: '#16261F', padding: '0', display: 'grid', placeItems: 'center' }}><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg></button>
            <button type="button" aria-label="Nächste Woche" disabled={v.atEnd} onClick={v.nextWeek} style={{ width: '48px', height: '48px', border: '0', borderRadius: '24px', background: '#DDE4E0', color: '#16261F', padding: '0', display: 'grid', placeItems: 'center' }}><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg></button>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
          <button type="button" onClick={v.goShop} style={{ flex: 1, minWidth: '0', minHeight: '64px', border: '0', borderRadius: '20px', background: '#16261F', color: '#FFFFFF', padding: '11px 16px', display: 'flex', alignItems: 'center', gap: '14px', textAlign: 'left', font: 'inherit' }}><svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#F4C443" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9h16l-1.6 10.2a1 1 0 0 1-1 .8H6.600a1 1 0 0 1-1-.8zM8 9l3-5M16 9l-3-5" /></svg><span style={{ flex: 1 }}><span style={{ display: 'block', fontWeight: 700, fontSize: '18px' }}>{v.shopTitle}</span><span style={{ display: 'block', color: '#C5D1CB', fontSize: '15px' }}>{v.shopLine}</span></span><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg></button>
          {v.canRollAll && (<button type="button" aria-label="Offene Tage neu würfeln" onClick={v.repropose} style={{ width: '64px', minHeight: '64px', flex: 'none', border: '0', borderRadius: '20px', background: '#16261F', color: '#FFFFFF', padding: '0', display: 'grid', placeItems: 'center' }}><svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8.5 8.5h.01M15.5 15.5h.01M15.5 8.5h.01M8.5 15.5h.01M12 12h.01" /></svg></button>)}
        </div>
        {v.hasNote && (
          <div role="status" style={{ borderRadius: '18px', background: '#DDE4E0', padding: '10px 10px 10px 16px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ flex: 1, minWidth: '0', fontSize: '15px', lineHeight: 1.3 }}>{v.note}</span>
            <button type="button" onClick={v.undo} style={{ height: '46px', border: '0', borderRadius: '13px', background: '#16261F', color: '#FFFFFF', font: 'inherit', fontSize: '15px', fontWeight: 700, padding: '0 14px' }}>Zurück</button>
          </div>)}
        {v.days.map((b, idx) => (
          <Fragment key={idx}>
            <div data-today={b.today || undefined} style={{ borderRadius: '24px', background: '#FFFFFF', padding: '10px', boxShadow: b.today ? 'inset 0 0 0 3px #16261F' : 'none' }}>
              <div style={{ display: 'flex', gap: '12px' }}>
                <div style={{ flex: 1, minWidth: '0' }}>
                {b.cook && (
                  <button type="button" onClick={b.open} style={{ width: '100%', border: '0', background: 'transparent', color: '#16261F', font: 'inherit', textAlign: 'left', padding: '0', display: 'flex', gap: '12px', alignItems: 'center' }}><span style={{ width: '88px', height: '88px', borderRadius: '20px', background: b.tint, flex: 'none', display: 'grid', placeItems: 'center', opacity: b.fade }}><svg aria-hidden="true" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#16261F" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={b.pic} /></svg></span><span style={{ flex: 1, minWidth: '0' }}><span style={{ display: 'block', fontSize: '15px', fontWeight: 700, color: '#3D4E46' }}>{b.day}</span><span style={{ display: 'block', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 700, fontSize: '20px', lineHeight: 1.12, marginTop: '2px', textDecoration: b.deco }}>{b.name}</span><span style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 12px', marginTop: '5px', fontSize: '15px', color: '#3D4E46' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2" /></svg>{b.meta}</span><span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M5 10h14v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM3 10h18M9 6h6" /></svg>{b.dev}</span></span>{b.hasGuests && (<span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', marginTop: '4px', fontSize: '15px', fontWeight: 700 }}><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 20c0-4 3-6 7-6s7 2 7 6" /></svg>{b.guests}</span>)}</span></button>)}
                {b.free && (
                  <div style={{ padding: '4px 6px' }}>
                    <span style={{ display: 'block', fontSize: '15px', fontWeight: 700, color: '#3D4E46' }}>{b.day}</span>
                    <span style={{ display: 'block', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 700, fontSize: '20px', lineHeight: 1.12, marginTop: '2px' }}>Kochfrei</span>
                  </div>)}
              <div style={{ margin: '9px 0 2px 4px', display: 'flex', flexDirection: 'column', gap: '5px' }}>
                {b.rows.map((m, idx) => (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '15px', lineHeight: 1.25 }}>
                    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#3D4E46" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d={m.icon} /></svg>
                    <span style={{ width: '68px', flex: 'none', color: '#3D4E46' }}>{m.name}</span>
                    <span style={{ flex: 1, minWidth: '0', fontWeight: 600 }}>{m.text}</span>
                  </div>
                ))}
              </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <button type="button" aria-label={b.moreLabel} onClick={b.more} style={{ width: '46px', height: '46px', border: '0', borderRadius: '15px', background: '#E9EEEB', color: '#16261F', padding: '0', display: 'grid', placeItems: 'center', flex: 'none' }}><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg></button>
                  {b.canLock && (<button type="button" aria-label={b.lockLabel} aria-pressed={b.lockOn} onClick={b.lock} style={{ width: '46px', height: '46px', border: '0', borderRadius: '15px', background: b.lockBg, color: b.lockFg, padding: '0', display: 'grid', placeItems: 'center', flex: 'none' }}><svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={b.lockIcon} /></svg></button>)}
                  {b.canRoll && (<button type="button" aria-label={b.rollLabel} onClick={b.roll} style={{ width: '46px', height: '46px', border: '0', borderRadius: '15px', background: '#E9EEEB', color: '#16261F', padding: '0', display: 'grid', placeItems: 'center', flex: 'none' }}><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8.5 8.5h.01M15.5 15.5h.01M15.5 8.5h.01M8.5 15.5h.01M12 12h.01" /></svg></button>)}
                  {b.skipped && (<button type="button" aria-label={b.unskipLabel} onClick={b.unskip} style={{ width: '46px', height: '46px', border: '0', borderRadius: '15px', background: '#E9EEEB', color: '#16261F', padding: '0', display: 'grid', placeItems: 'center', flex: 'none' }}><svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M4 9h11a5 5 0 0 1 0 10h-4M4 9l4-4M4 9l4 4" /></svg></button>)}
                </div>
              </div>
            </div>
            {b.hasBread && (
              <div style={{ borderRadius: '24px', background: '#E3D2B0', padding: '10px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                <button type="button" onClick={b.bread.open} style={{ flex: 1, minWidth: '0', border: '0', background: 'transparent', color: '#16261F', font: 'inherit', textAlign: 'left', padding: '0', display: 'flex', gap: '12px', alignItems: 'center' }}><span style={{ width: '56px', height: '56px', borderRadius: '16px', background: 'rgba(255,255,255,.62)', flex: 'none', display: 'grid', placeItems: 'center' }}><svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#16261F" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={b.bread.pic} /></svg></span><span style={{ flex: 1, minWidth: '0' }}><span style={{ display: 'block', fontWeight: 700, fontSize: '18px', lineHeight: 1.2 }}>{b.bread.name}</span><span style={{ display: 'block', fontSize: '15px', lineHeight: 1.3 }}>Sonntag früh backen</span></span></button>
                <button type="button" aria-label="Anderes Brot wählen" onClick={b.bread.swap} style={{ width: '46px', height: '46px', border: '0', borderRadius: '15px', background: 'rgba(255,255,255,.62)', color: '#16261F', padding: '0', display: 'grid', placeItems: 'center', flex: 'none' }}><svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M4 8h15l-4-4M20 16H5l4 4" /></svg></button>
                <button type="button" aria-label={b.bread.lockLabel} aria-pressed={b.bread.lockOn} onClick={b.bread.lock} style={{ width: '46px', height: '46px', border: '0', borderRadius: '15px', background: b.bread.lockBg, color: b.bread.lockFg, padding: '0', display: 'grid', placeItems: 'center', flex: 'none' }}><svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={b.bread.lockIcon} /></svg></button>
              </div>)}
          </Fragment>
        ))}
      </div>)}
    {v.isShop && (
      <><div style={{ background: '#16261F', color: '#FFFFFF', padding: '28px 20px 18px' }}>
        <h1 style={{ margin: '0', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 800, fontSize: '32px', lineHeight: 1.1 }}>Einkauf</h1>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', color: '#C5D1CB' }}>
          <span>{v.week.shopDay}</span>
          <span style={{ color: '#FFFFFF', fontWeight: 700 }}>{v.shopCount}</span>
        </div>
        <div style={{ height: '8px', borderRadius: '4px', background: '#3A4C43', marginTop: '12px', overflow: 'hidden' }}>
          <div style={{ height: '8px', borderRadius: '4px', background: '#F4C443', width: v.shopPct }} />
        </div>
        <div role="group" aria-label="Markt wählen" style={{ display: 'flex', gap: '6px', overflowX: 'auto', scrollbarWidth: 'none', margin: '14px -20px 0', padding: '0 20px' }}>
          {v.markets.map((k, idx) => (
            <button key={idx} type="button" onClick={k.pick} aria-pressed={k.on} style={{ flex: 'none', height: '46px', border: '0', borderRadius: '23px', background: k.bg, color: k.fg, font: 'inherit', fontWeight: 700, padding: '0 17px' }}>{k.name}</button>
          ))}
        </div>
      </div>
      <div style={{ flex: 1, minHeight: '0', overflowY: 'auto', scrollbarWidth: 'none', padding: '8px 16px 24px' }}>
        {v.bought && (
          <div style={{ background: '#DDE4E0', borderRadius: '18px', padding: '8px 8px 8px 16px', marginTop: '10px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ flex: 1, minWidth: '0', lineHeight: 1.3 }}><b>Eingekauft</b><span style={{ display: 'block', fontSize: '15px' }}>{v.nothing ? 'Für diese Woche ist alles da.' : 'Das fehlt noch:'}</span></span>
            <button type="button" onClick={v.reopen} style={{ height: '46px', border: '0', borderRadius: '13px', background: '#FFFFFF', color: '#16261F', font: 'inherit', fontSize: '15px', fontWeight: 700, padding: '0 14px' }}>Zurücknehmen</button>
          </div>)}
        {v.stockOpen && (
          <div style={{ background: '#F4C443', borderRadius: '22px', padding: '16px', marginTop: '10px' }}>
            <h2 style={{ margin: '0', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 700, fontSize: '21px', lineHeight: 1.15 }}>Vor dem Einkauf: noch da?</h2>
            <p style={{ margin: '4px 0 10px', fontSize: '15px' }}>Tippe nur an, was nicht mehr da ist.</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {v.stock.map((k, idx) => (
                <div key={idx} style={{ background: 'rgba(255,255,255,.7)', borderRadius: '14px', padding: '6px 6px 6px 14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ flex: 1, minWidth: '0' }}><b>{k.name}</b><span style={{ display: 'block', fontSize: '14px' }}>{k.text}</span></span>
                  <button type="button" onClick={k.toggle} aria-pressed={k.empty} style={{ height: '48px', border: '0', borderRadius: '11px', background: k.bg, color: k.fg, font: 'inherit', fontSize: '15px', fontWeight: 700, padding: '0 14px' }}>{k.label}</button>
                </div>
              ))}
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700, margin: '14px 0 6px' }}>Fast leer? Antippen setzt es auf die Liste.</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {v.staples.map((k, idx) => (
                <button key={idx} type="button" onClick={k.toggle} aria-pressed={k.low} style={{ minHeight: '44px', border: '0', borderRadius: '22px', background: k.bg, color: k.fg, font: 'inherit', fontSize: '15px', fontWeight: 600, padding: '0 14px' }}>{k.name}</button>
              ))}
            </div>
            <button type="button" onClick={v.closeStock} style={{ width: '100%', height: '54px', marginTop: '14px', border: '0', borderRadius: '16px', background: '#16261F', color: '#FFFFFF', font: 'inherit', fontWeight: 700, fontSize: '18px' }}>Rest stimmt</button>
          </div>)}
        {v.stockClosed && (
          <button type="button" onClick={v.openStock} style={{ width: '100%', minHeight: '52px', marginTop: '10px', border: '0', borderRadius: '16px', background: '#DDE4E0', color: '#16261F', font: 'inherit', fontWeight: 700, padding: '0 16px', textAlign: 'left' }}>Vorrat geprüft. Nochmal ansehen</button>)}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '16px 4px 0' }}>
          <span style={{ flex: 1, minWidth: '0', lineHeight: 1.25 }}><b>{'Laufweg bei '}{v.route.name}</b><span style={{ display: 'block', fontSize: '14px', color: '#3D4E46' }}>{v.route.note}</span></span>
          <button type="button" onClick={v.route.toggle} aria-expanded={v.route.open} style={{ height: '46px', border: '0', borderRadius: '14px', background: '#DDE4E0', color: '#16261F', font: 'inherit', fontSize: '15px', fontWeight: 700, padding: '0 14px' }}>{v.route.label}</button>
        </div>
        {v.route.open && (
          <div style={{ background: '#FFFFFF', borderRadius: '20px', overflow: 'hidden', marginTop: '8px' }}>
            {v.route.items.map((a, idx) => (
              <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '5px 6px 5px 16px', borderBottom: '1px solid #E4EAE7' }}>
                <span style={{ flex: 1, minWidth: '0', fontWeight: 600, lineHeight: 1.2 }}>{a.name}</span>
                <button type="button" aria-label={a.upLabel} onClick={a.up} style={{ width: '46px', height: '46px', border: '0', borderRadius: '13px', background: '#E9EEEB', color: '#16261F', padding: '0', display: 'grid', placeItems: 'center' }}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 15l7-7 7 7" /></svg></button>
                <button type="button" aria-label={a.downLabel} onClick={a.down} style={{ width: '46px', height: '46px', border: '0', borderRadius: '13px', background: '#E9EEEB', color: '#16261F', padding: '0', display: 'grid', placeItems: 'center' }}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 9l7 7 7-7" /></svg></button>
              </div>
            ))}
          </div>)}
        {v.sections.map((s, idx) => (
          <Fragment key={idx}>
            <h2 style={{ margin: '18px 4px 8px', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 700, fontSize: '21px' }}>{s.name}</h2>
            <div style={{ background: '#FFFFFF', borderRadius: '20px', overflow: 'hidden' }}>
              {s.items.map((it, idx) => (
                <label key={idx} style={{ display: 'flex', alignItems: 'center', gap: '14px', minHeight: '60px', boxSizing: 'border-box', padding: '8px 16px', borderBottom: '1px solid #E4EAE7', opacity: it.fade }}><input type="checkbox" checked={it.on} onChange={it.toggle} style={{ width: '30px', height: '30px', margin: '0', flex: 'none', accentColor: '#1F6B4A' }} /><span style={{ flex: 1, minWidth: '0' }}><span style={{ display: 'block', fontWeight: 600, fontSize: '18px', lineHeight: 1.25, textDecoration: it.deco }}>{it.name}</span><span style={{ display: 'block', fontSize: '14px', color: '#4A5B53' }}>{it.from}</span></span><span style={{ fontWeight: 700, fontSize: '17px', whiteSpace: 'nowrap', textAlign: 'right' }}>{it.qty}<span style={{ display: 'block', fontWeight: 400, fontSize: '14px', color: '#4A5B53' }}>{it.size}</span></span>{it.own && (<button type="button" aria-label={it.delLabel} onClick={it.del} style={{ width: '44px', height: '44px', border: '0', borderRadius: '14px', background: '#E9EEEB', color: '#16261F', padding: '0', display: 'grid', placeItems: 'center' }}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round"><path d="M5 5l14 14M19 5L5 19" /></svg></button>)}</label>
              ))}
            </div>
          </Fragment>
        ))}
        {v.learn.show && (
          <div style={{ background: '#A8D3A0', borderRadius: '20px', padding: '16px', marginTop: '18px' }}>
            <b>Heute anders gelaufen?</b>
            <p style={{ margin: '2px 0 12px', fontSize: '15px' }}>{'Du hast zuerst abgehakt: '}{v.learn.text}.</p>
            <button type="button" onClick={v.learn.save} style={{ width: '100%', height: '54px', border: '0', borderRadius: '16px', background: '#16261F', color: '#FFFFFF', font: 'inherit', fontWeight: 700 }}>{'Für '}{v.route.name}{' merken'}</button>
          </div>)}
        {v.shopOpen && (
          <div style={{ marginTop: '20px' }}>
            <button type="button" onClick={v.finish} style={{ width: '100%', height: '60px', border: '0', borderRadius: '20px', background: '#F4C443', color: '#16261F', font: 'inherit', fontWeight: 700, fontSize: '19px' }}>Einkauf erledigt</button>
            {v.finishHint && (<p style={{ margin: '8px 4px 0', fontSize: '15px', color: '#3D4E46' }}>{v.finishHint}</p>)}
          </div>)}
        <h2 style={{ margin: '22px 4px 8px', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 700, fontSize: '21px' }}>Oft dazu gekauft</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {v.often.map((k, idx) => (
            <button key={idx} type="button" onClick={k.add} style={{ minHeight: '46px', border: '0', borderRadius: '23px', background: '#DDE4E0', color: '#16261F', font: 'inherit', fontWeight: 600, padding: '0 16px' }}>{'+ '}{k.name}</button>
          ))}
        </div>
      </div>
      <form onSubmit={v.addExtra} style={{ display: 'flex', gap: '8px', padding: '10px 12px', background: '#FFFFFF', borderTop: '1px solid #D5DED9' }}>
        <input aria-label="Noch etwas besorgen" placeholder="Noch etwas besorgen?" value={v.draft} onChange={v.setDraft} style={{ flex: 1, minWidth: '0', height: '52px', boxSizing: 'border-box', border: '2px solid #B4C2BB', borderRadius: '16px', padding: '0 14px', font: 'inherit', color: '#16261F', background: '#FFFFFF' }} />
        <button type="submit" style={{ height: '52px', border: '0', borderRadius: '16px', background: '#16261F', color: '#FFFFFF', font: 'inherit', fontWeight: 700, padding: '0 18px' }}>Dazu</button>
      </form></>)}
    {v.isBook && (
      <div style={{ flex: 1, minHeight: '0', overflowY: 'auto', scrollbarWidth: 'none', padding: '28px 16px 24px' }}>
        <h1 style={{ margin: '0 4px', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 800, fontSize: '32px', lineHeight: 1.1 }}>Rezepte</h1>
        <p style={{ margin: '4px 4px 0', color: '#3D4E46' }}>{v.bookInfo}</p>
        <div role="group" aria-label="Nach Gerät filtern" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '12px' }}>
          {v.devs.map((k, idx) => (
            <button key={idx} type="button" onClick={k.pick} aria-pressed={k.on} style={{ height: '46px', border: '0', borderRadius: '23px', background: k.bg, color: k.fg, font: 'inherit', fontWeight: 700, padding: '0 16px' }}>{k.name}</button>
          ))}
        </div>
        {v.book.map((g, idx) => (
          <Fragment key={idx}>
            <h2 style={{ margin: '22px 4px 8px', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 700, fontSize: '21px' }}>{g.name}</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {g.items.map((r, idx) => (
                <button key={idx} type="button" onClick={r.open} style={{ border: '0', borderRadius: '18px', background: '#FFFFFF', color: '#16261F', font: 'inherit', textAlign: 'left', minHeight: '72px', padding: '8px 16px 8px 10px', display: 'flex', alignItems: 'center', gap: '12px' }}><span style={{ width: '64px', height: '64px', borderRadius: '18px', background: r.tint, flex: 'none', display: 'grid', placeItems: 'center' }}><svg aria-hidden="true" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#16261F" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={r.pic} /></svg></span><span><span style={{ display: 'block', fontWeight: 700, fontSize: '18px', lineHeight: 1.2 }}>{r.name}</span><span style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 12px', marginTop: '5px', fontSize: '15px', color: '#3D4E46' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2" /></svg>{r.meta}</span><span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M5 10h14v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM3 10h18M9 6h6" /></svg>{r.dev}</span></span><span style={{ display: 'block', fontSize: '14px', color: '#3D4E46', marginTop: '2px' }}>{r.last}</span></span></button>
              ))}
            </div>
          </Fragment>
        ))}
      </div>)}
    {v.isRecipe && (
      <><div style={{ flex: 1, minHeight: '0', overflowY: 'auto', scrollbarWidth: 'none' }}>
        <div style={{ position: 'relative' }}>
          <div style={{ height: '184px', background: v.r.tint, display: 'grid', placeItems: 'center' }}>
            <svg aria-hidden="true" width="104" height="104" viewBox="0 0 24 24" fill="none" stroke="#16261F" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d={v.r.pic} /></svg>
          </div>
          <button type="button" aria-label="Zurück" onClick={v.back} style={{ position: 'absolute', left: '14px', top: '18px', width: '50px', height: '50px', border: '0', borderRadius: '25px', background: '#FFFFFF', color: '#16261F', padding: '0', display: 'grid', placeItems: 'center' }}><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M15 5l-7 7 7 7" /></svg></button>
        </div>
        <div style={{ padding: '18px 20px 0' }}>
          <h1 style={{ margin: '0', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 800, fontSize: '31px', lineHeight: 1.08 }}>{v.r.name}</h1>
          <span style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 12px', marginTop: '5px', fontSize: '15px', color: '#3D4E46' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2" /></svg>{v.r.meta}</span><span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M5 10h14v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM3 10h18M9 6h6" /></svg>{v.r.dev}</span></span>
          <div style={{ marginTop: '4px', fontSize: '15px', color: '#3D4E46' }}>{v.r.last}</div>
        </div>
        <div style={{ padding: '14px 20px 24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: '52px' }}>
            <h2 style={{ margin: '0', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 700, fontSize: '23px' }}>Zutaten</h2>
            {v.r.scales && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <button type="button" aria-label="Weniger Portionen" onClick={v.less} style={{ width: '48px', height: '48px', border: '0', borderRadius: '16px', background: '#DDE4E0', color: '#16261F', font: 'inherit', fontSize: '26px', lineHeight: 1, padding: '0' }}>−</button>
                <span style={{ minWidth: '92px', textAlign: 'center', fontWeight: 700 }}>{v.r.portions}{' Portionen'}</span>
                <button type="button" aria-label="Mehr Portionen" onClick={v.more} style={{ width: '48px', height: '48px', border: '0', borderRadius: '16px', background: '#DDE4E0', color: '#16261F', font: 'inherit', fontSize: '26px', lineHeight: 1, padding: '0' }}>+</button>
              </div>)}
          </div>
          <div style={{ marginTop: '8px' }}>
            {v.r.ings.map((i, idx) => (
              <div key={idx} style={{ display: 'flex', gap: '14px', padding: '9px 0', borderBottom: '1px solid #D5DED9', fontSize: '18px' }}>
                <b style={{ width: '104px', flex: 'none' }}>{i.qty}</b>
                <span>{i.name}</span>
              </div>
            ))}
          </div>
          {v.r.scales && (
            <div style={{ background: '#DDE4E0', borderRadius: '18px', padding: '12px 16px', marginTop: '16px', lineHeight: 1.35 }}>
              <b>{v.r.nut}</b>
              <br />
              <span style={{ fontSize: '15px' }}>{v.r.tip}</span>
              {v.r.hasShare && (
                <><br />
                <span style={{ fontSize: '15px' }}>{v.r.share}</span></>)}
            </div>)}
          <h2 style={{ margin: '28px 0 8px', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 700, fontSize: '23px' }}>So geht’s</h2>
          {v.r.steps.map((s, idx) => (
            <div key={idx} style={{ display: 'flex', gap: '14px', padding: '10px 0' }}>
              <b style={{ width: '26px', flex: 'none', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontSize: '23px', lineHeight: 1.1 }}>{s.n}</b>
              <div>
                <b>{s.title}</b>
                <br />
                {s.text}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div style={{ padding: '12px 16px 20px', background: '#F1F4F2' }}>
        <button type="button" onClick={v.startCook} style={{ width: '100%', height: '68px', border: '0', borderRadius: '22px', background: '#16261F', color: '#FFFFFF', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 700, fontSize: '22px' }}>Jetzt kochen</button>
      </div></>)}
    {v.isSet && (
      <div style={{ flex: 1, minHeight: '0', overflowY: 'auto', scrollbarWidth: 'none', padding: '28px 16px 24px' }}>
        <h1 style={{ margin: '0 4px', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 800, fontSize: '32px', lineHeight: 1.1 }}>Einstellungen</h1>
        <h2 style={{ margin: '20px 4px 8px', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 700, fontSize: '21px' }}>Haushalt</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {v.house.people.map((q, idx) => (
            <div key={idx} style={{ background: '#FFFFFF', borderRadius: '22px', padding: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <input aria-label="Name" placeholder={q.ph} value={q.nm} onChange={q.setNm} style={{ flex: 1, minWidth: '0', height: '50px', boxSizing: 'border-box', border: '2px solid #B4C2BB', borderRadius: '13px', padding: '0 12px', background: '#FFFFFF', color: '#16261F', fontFamily: 'inherit', fontSize: '18px', fontWeight: 700 }} />
                {q.canDel && (
                  <button type="button" aria-label={q.delLabel} onClick={q.del} style={{ height: '44px', border: '0', borderRadius: '13px', background: '#E9EEEB', color: '#16261F', font: 'inherit', fontSize: '15px', fontWeight: 600, padding: '0 12px' }}>Entfernen</button>)}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px', marginTop: '6px' }}>
                <label style={{ fontSize: '15px', fontWeight: 600 }}>Alter<input type="number" inputMode="numeric" value={q.age} onChange={q.setAge} style={{ display: 'block', width: '100%', boxSizing: 'border-box', height: '50px', marginTop: '3px', border: '2px solid #B4C2BB', borderRadius: '13px', padding: '0 10px', background: '#FFFFFF', color: '#16261F', fontFamily: 'inherit', fontSize: '18px', fontWeight: 700 }} /></label>
                <label style={{ fontSize: '15px', fontWeight: 600 }}>Größe cm<input type="number" inputMode="numeric" value={q.cm} onChange={q.setCm} style={{ display: 'block', width: '100%', boxSizing: 'border-box', height: '50px', marginTop: '3px', border: '2px solid #B4C2BB', borderRadius: '13px', padding: '0 10px', background: '#FFFFFF', color: '#16261F', fontFamily: 'inherit', fontSize: '18px', fontWeight: 700 }} /></label>
                <label style={{ fontSize: '15px', fontWeight: 600 }}>Gewicht kg<input type="number" inputMode="numeric" placeholder="optional" value={q.kg} onChange={q.setKg} style={{ display: 'block', width: '100%', boxSizing: 'border-box', height: '50px', marginTop: '3px', border: '2px solid #B4C2BB', borderRadius: '13px', padding: '0 10px', background: '#FFFFFF', color: '#16261F', fontFamily: 'inherit', fontSize: '18px', fontWeight: 700 }} /></label>
              </div>
              {q.rows.map((w, idx) => (
                <div key={idx} role="group" aria-label={w.name} style={{ display: 'flex', gap: '4px', marginTop: '8px' }}>
                  {w.opts.map((k, idx) => (
                    <button key={idx} type="button" onClick={k.pick} aria-pressed={k.on} style={{ flex: 1, height: '46px', border: '0', borderRadius: '13px', background: k.bg, color: k.fg, font: 'inherit', fontSize: '15px', fontWeight: 700, padding: '0 2px' }}>{k.name}</button>
                  ))}
                </div>
              ))}
              <div style={{ margin: '10px 4px 2px', fontSize: '15px' }}>{q.need}</div>
            </div>
          ))}
          <button type="button" onClick={v.house.add} style={{ height: '54px', border: '0', borderRadius: '18px', background: '#DDE4E0', color: '#16261F', font: 'inherit', fontWeight: 700 }}>+ Person hinzufügen</button>
          <div style={{ background: '#16261F', color: '#FFFFFF', borderRadius: '20px', padding: '14px 16px', lineHeight: 1.35 }}>
            <b>{v.house.sum}</b>
            <br />
            <span style={{ fontSize: '15px', color: '#C5D1CB' }}>Schätzwerte für gesunde Menschen, keine Ernährungsberatung.</span>
          </div>
        </div>
        <h2 style={{ margin: '20px 4px 8px', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 700, fontSize: '21px' }}>Kochtage</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ background: '#FFFFFF', borderRadius: '22px', padding: '6px 10px' }}>
            {v.cfg.slots.map((s, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '54px 1fr 1.4fr', gap: '6px', padding: '6px 0' }}>
                <button type="button" onClick={s.toggle} aria-pressed={s.on} aria-label={s.label} style={{ height: '48px', border: '0', borderRadius: '13px', background: s.bg, color: s.fg, font: 'inherit', fontWeight: 700, padding: '0' }}>{s.day}</button>
                <select aria-label="Wann kochen" value={s.t} onChange={s.setT} style={{ height: '48px', border: '0', borderRadius: '13px', color: '#16261F', fontFamily: 'inherit', fontSize: '16px', fontWeight: 600, padding: '0 8px', minWidth: '0', width: '100%', background: '#E9EEEB', opacity: s.fade }}>
                  <option value="mittags">Mittags</option>
                  <option value="abends">Abends</option>
                </select>
                <select aria-label="Was bevorzugen" value={s.k} onChange={s.setK} style={{ height: '48px', border: '0', borderRadius: '13px', color: '#16261F', fontFamily: 'inherit', fontSize: '16px', fontWeight: 600, padding: '0 8px', minWidth: '0', width: '100%', background: s.color, opacity: s.fade }}>
                  <option value="herz">Deftig</option>
                  <option value="huelse">Hülsenfrüchte</option>
                  <option value="leicht">Leicht</option>
                  <option value="alle">Egal</option>
                </select>
              </div>
            ))}
          </div>
        </div>
        <h2 style={{ margin: '24px 4px 2px', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 700, fontSize: '21px' }}>Balance</h2>
        <p style={{ margin: '0 4px 8px', fontSize: '15px', color: '#3D4E46' }}>Wie oft soll ich das vorschlagen?</p>
        <div style={{ background: '#FFFFFF', borderRadius: '22px', padding: '6px 12px' }}>
          {v.cfg.arts.map((a, idx) => (
            <div key={idx} style={{ padding: '10px 0', borderBottom: '1px solid #E4EAE7' }}>
              <b>{a.name}</b>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '4px', marginTop: '6px' }}>
                {a.opts.map((k, idx) => (
                  <button key={idx} type="button" onClick={k.pick} aria-pressed={k.on} style={{ height: '46px', border: '0', borderRadius: '13px', background: k.bg, color: k.fg, font: 'inherit', fontSize: '15px', fontWeight: 700, padding: '0' }}>{k.name}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <h2 style={{ margin: '24px 4px 8px', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 700, fontSize: '21px' }}>Rund um die Woche</h2>
        <div style={{ background: '#FFFFFF', borderRadius: '22px', padding: '6px 12px' }}>
          {v.cfg.more.map((a, idx) => (
            <div key={idx} style={{ padding: '10px 0', borderBottom: '1px solid #E4EAE7' }}>
              <b>{a.name}</b>
              <div style={{ display: 'flex', gap: '4px', marginTop: '6px' }}>
                {a.opts.map((k, idx) => (
                  <button key={idx} type="button" onClick={k.pick} aria-pressed={k.on} style={{ flex: 1, height: '46px', border: '0', borderRadius: '13px', background: k.bg, color: k.fg, font: 'inherit', fontSize: '15px', fontWeight: 700, padding: '0' }}>{k.name}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={v.cfg.reset} style={{ width: '100%', height: '56px', marginTop: '16px', border: '0', borderRadius: '18px', background: '#DDE4E0', color: '#16261F', font: 'inherit', fontWeight: 700 }}>Auf Standard zurücksetzen</button>
        {children}
      </div>)}
    {v.isCook && (
      <div style={{ flex: 1, minHeight: '0', background: '#16261F', color: '#FFFFFF', display: 'flex', flexDirection: 'column', padding: '20px 16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
          <button type="button" onClick={v.endCook} style={{ height: '52px', border: '0', borderRadius: '18px', background: '#2E4238', color: '#FFFFFF', font: 'inherit', fontWeight: 700, padding: '0 18px' }}>Beenden</button>
          <button type="button" onClick={v.togglePeek} style={{ height: '52px', border: '0', borderRadius: '18px', background: '#2E4238', color: '#FFFFFF', font: 'inherit', fontWeight: 700, padding: '0 18px' }}>{v.peekLabel}</button>
        </div>
        <div style={{ display: 'flex', gap: '5px', margin: '20px 4px 0' }}>
          {v.dots.map((d, idx) => (
            <div key={idx} style={{ flex: 1, height: '7px', borderRadius: '4px', background: d.c }} />
          ))}
        </div>
        <div style={{ flex: 1, minHeight: '0', overflowY: 'auto', scrollbarWidth: 'none', padding: '22px 4px 12px' }}>
          {v.peek && (
            <>{v.r.ings.map((i, idx) => (
              <div key={idx} style={{ display: 'flex', gap: '14px', padding: '9px 0', borderBottom: '1px solid #3A4C43', fontSize: '20px' }}>
                <b style={{ width: '112px', flex: 'none', color: '#F4C443' }}>{i.qty}</b>
                <span>{i.name}</span>
              </div>
            ))}</>)}
          {v.noPeek && (
            <><div style={{ fontSize: '18px', color: '#C5D1CB' }}>{'Schritt '}{v.step.n}{' von '}{v.step.total}</div>
            <h1 style={{ margin: '6px 0 14px', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 800, fontSize: '38px', lineHeight: 1.05 }}>{v.step.title}</h1>
            <p style={{ margin: '0', fontSize: '25px', lineHeight: 1.36 }}>{v.step.text}</p></>)}
        </div>
        {v.showTimer && (
          <button type="button" onClick={v.timerTap} style={{ border: '0', borderRadius: '22px', background: v.timer.bg, color: v.timer.fg, minHeight: '84px', padding: '10px 20px', marginBottom: '10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', font: 'inherit', textAlign: 'left' }}><span><span style={{ display: 'block', fontWeight: 700, fontSize: '18px' }}>{v.timer.action}</span><span style={{ display: 'block', fontSize: '15px' }}>{v.timer.label}</span></span><span style={{ fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 800, fontSize: '42px', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{v.timer.clock}</span></button>)}
        <div style={{ display: 'flex', gap: '10px' }}>
          <button type="button" aria-label="Schritt zurück" onClick={v.prevStep} style={{ width: '92px', height: '92px', border: '0', borderRadius: '26px', background: '#2E4238', color: '#FFFFFF', padding: '0', display: 'grid', placeItems: 'center' }}><svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg></button>
          <button type="button" onClick={v.nextStep} style={{ flex: 1, height: '92px', border: '0', borderRadius: '26px', background: '#F4C443', color: '#16261F', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 800, fontSize: '28px' }}>{v.nextLabel}</button>
        </div>
      </div>)}
    {v.showTabs && (
      <nav aria-label="Hauptmenü" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1.35fr', gap: '4px', padding: '8px 10px max(12px, env(safe-area-inset-bottom))', background: '#FFFFFF', borderTop: '1px solid #D5DED9' }}>
        {v.tabs.map((t, idx) => (
          <button key={idx} type="button" onClick={t.go} aria-pressed={t.on} style={{ height: '60px', border: '0', borderRadius: '18px', background: t.bg, color: '#16261F', font: 'inherit', fontSize: '14px', fontWeight: 700, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px', padding: '0' }}><svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={t.icon} /></svg>{t.name}</button>
        ))}
      </nav>)}
    {v.hasOut && (
      <div style={{ position: 'absolute', inset: '0', background: 'rgba(22,38,31,.6)', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
        <button type="button" aria-label="Schließen" onClick={v.out.close} style={{ flex: 1, border: '0', background: 'transparent', padding: '0' }} />
        <div style={{ background: '#F1F4F2', borderRadius: '28px 28px 0 0', padding: '22px 16px 20px', maxHeight: '92%', overflowY: 'auto', boxSizing: 'border-box' }}>
          <h2 style={{ margin: '0 4px', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 800, fontSize: '26px', lineHeight: 1.1 }}>{v.out.title}</h2>
          <p style={{ margin: '6px 4px 14px', color: '#3D4E46' }}>Kein Problem. Die Zutaten bleiben im Vorrat, egal was du wählst.</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {v.out.opts.map((o, idx) => (
              <button key={idx} type="button" onClick={o.pick} style={{ border: '0', borderRadius: '20px', background: '#FFFFFF', color: '#16261F', font: 'inherit', textAlign: 'left', padding: '14px 16px' }}><span style={{ display: 'block', fontWeight: 700, fontSize: '18px' }}>{o.name}</span><span style={{ display: 'block', fontSize: '15px', lineHeight: 1.3 }}>{o.text}</span></button>
            ))}
          </div>
          {v.out.hasSoon && (
            <div style={{ background: '#F4C443', borderRadius: '18px', padding: '12px 16px', marginTop: '10px', lineHeight: 1.3 }}>
              <b>Bald verbrauchen oder einfrieren</b>
              <br />
              {v.out.soon}
            </div>)}
          <button type="button" onClick={v.out.close} style={{ width: '100%', height: '56px', marginTop: '12px', border: '0', borderRadius: '18px', background: '#DDE4E0', color: '#16261F', font: 'inherit', fontWeight: 700, fontSize: '18px' }}>Abbrechen</button>
        </div>
      </div>)}
    {v.hasDs && (
      <div style={{ position: 'absolute', inset: '0', background: 'rgba(22,38,31,.6)', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
        <button type="button" aria-label="Schließen" onClick={v.ds.close} style={{ flex: 1, border: '0', background: 'transparent', padding: '0' }} />
        <div className="wk-col" style={{ background: '#F1F4F2', borderRadius: '28px 28px 0 0', padding: '22px 16px 20px', display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '92%', overflowY: 'auto', scrollbarWidth: 'none', boxSizing: 'border-box' }}>
          <h2 style={{ margin: '0 4px 6px', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 800, fontSize: '26px', lineHeight: 1.1 }}>{v.ds.title}</h2>
          {v.ds.cook && (
            <><button type="button" onClick={v.ds.swap} style={{ width: '100%', minHeight: '62px', border: '0', borderRadius: '20px', background: '#FFFFFF', color: '#16261F', font: 'inherit', fontWeight: 700, textAlign: 'left', padding: '8px 16px 8px 8px', display: 'flex', alignItems: 'center', gap: '12px', boxSizing: 'border-box' }}><span style={{ width: '50px', height: '50px', borderRadius: '15px', background: v.ds.tint, flex: 'none', display: 'grid', placeItems: 'center' }}><svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#16261F" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={v.ds.pic} /></svg></span><span style={{ flex: 1, minWidth: '0', lineHeight: 1.2 }}>{v.ds.name}</span><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M4 8h15l-4-4M20 16H5l4 4" /></svg></button>
            <div style={{ width: '100%', minHeight: '62px', border: '0', borderRadius: '20px', background: '#FFFFFF', color: '#16261F', font: 'inherit', fontWeight: 700, textAlign: 'left', padding: '6px 8px 6px 16px', display: 'flex', alignItems: 'center', gap: '12px', boxSizing: 'border-box' }}>
              <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 20c0-4 3-6 7-6s7 2 7 6" /></svg>
              <span style={{ flex: 1 }}>Besuch</span>
              <button type="button" aria-label="Ein Gast weniger" onClick={v.ds.less} style={{ width: '50px', height: '50px', border: '0', borderRadius: '16px', background: '#E9EEEB', color: '#16261F', font: 'inherit', fontSize: '26px', lineHeight: 1, padding: '0' }}>−</button>
              <span aria-live="polite" style={{ width: '30px', textAlign: 'center', fontSize: '20px' }}>{v.ds.guests}</span>
              <button type="button" aria-label="Ein Gast mehr" onClick={v.ds.more} style={{ width: '50px', height: '50px', border: '0', borderRadius: '16px', background: '#E9EEEB', color: '#16261F', font: 'inherit', fontSize: '26px', lineHeight: 1, padding: '0' }}>+</button>
            </div></>)}
          <div style={{ fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 700, fontSize: '19px', margin: '8px 4px 0' }}>Frühstück</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px' }}>
            {v.ds.bf.map((k, idx) => (
              <button key={idx} type="button" onClick={k.pick} aria-pressed={k.on} style={{ border: `3px solid ${k.ring}`, borderRadius: '18px', background: '#FFFFFF', color: '#16261F', font: 'inherit', fontSize: '15px', fontWeight: 700, padding: '4px 4px 8px', lineHeight: 1.2 }}><span style={{ height: '50px', display: 'grid', placeItems: 'center' }}><svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#16261F" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={k.pic} /></svg></span>{k.name}</button>
            ))}
          </div>
          <button type="button" onClick={v.ds.off} style={{ height: '56px', marginTop: '8px', border: '0', borderRadius: '18px', background: '#DDE4E0', color: '#16261F', font: 'inherit', fontWeight: 700 }}>{v.ds.offText}</button>
          <button type="button" onClick={v.ds.close} style={{ height: '58px', border: '0', borderRadius: '18px', background: '#16261F', color: '#FFFFFF', font: 'inherit', fontWeight: 700, fontSize: '18px' }}>Fertig</button>
        </div>
      </div>)}
    {v.hasSheet && (
      <div style={{ position: 'absolute', inset: '0', background: 'rgba(22,38,31,.6)', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
        <button type="button" aria-label="Auswahl schließen" onClick={v.closeSheet} style={{ flex: 1, border: '0', background: 'transparent', padding: '0' }} />
        <div style={{ background: '#F1F4F2', borderRadius: '28px 28px 0 0', padding: '22px 16px 20px', maxHeight: '82%', overflowY: 'auto', scrollbarWidth: 'none' }}>
          <h2 style={{ margin: '0 4px', fontFamily: '\'Bricolage Grotesque\', sans-serif', fontWeight: 800, fontSize: '26px', lineHeight: 1.1 }}>{v.sheet.title}</h2>
          <p style={{ margin: '4px 4px 10px', color: '#4A5B53' }}>{v.sheet.sub}</p>
          {v.sheet.hasFilter && (
            <div role="group" aria-label="Art des Gerichts" style={{ display: 'flex', gap: '6px', overflowX: 'auto', scrollbarWidth: 'none', margin: '0 -16px 12px', padding: '0 16px' }}>
              {v.sheet.filters.map((k, idx) => (
                <button key={idx} type="button" onClick={k.pick} aria-pressed={k.on} style={{ flex: 'none', height: '46px', border: '0', borderRadius: '23px', background: k.bg, color: k.fg, font: 'inherit', fontSize: '15px', fontWeight: 700, padding: '0 15px' }}>{k.name}</button>
              ))}
            </div>)}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {v.sheet.items.map((o, idx) => (
              <button key={idx} type="button" onClick={o.pick} aria-pressed={o.on} style={{ border: `3px solid ${o.ring}`, borderRadius: '20px', background: '#FFFFFF', color: '#16261F', font: 'inherit', textAlign: 'left', minHeight: '76px', padding: '8px 14px 8px 10px', display: 'flex', alignItems: 'center', gap: '12px' }}><span style={{ width: '64px', height: '64px', borderRadius: '18px', background: o.tint, flex: 'none', display: 'grid', placeItems: 'center' }}><svg aria-hidden="true" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#16261F" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={o.pic} /></svg></span><span style={{ flex: 1 }}><span style={{ display: 'block', fontWeight: 700, fontSize: '18px', lineHeight: 1.2 }}>{o.name}</span><span style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 12px', marginTop: '5px', fontSize: '15px', color: '#3D4E46' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2" /></svg>{o.meta}</span><span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M5 10h14v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM3 10h18M9 6h6" /></svg>{o.dev}</span></span><span style={{ display: 'block', fontSize: '14px', color: '#3D4E46', marginTop: '2px' }}>{o.last}</span></span></button>
            ))}
          </div>
          <button type="button" onClick={v.closeSheet} style={{ width: '100%', height: '60px', marginTop: '12px', border: '0', borderRadius: '20px', background: '#DDE4E0', color: '#16261F', font: 'inherit', fontWeight: 700, fontSize: '18px' }}>Abbrechen</button>
        </div>
      </div>)}
    </div>
  );
}
