import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ExternalLink,
  Mail,
  MapPin,
  Mic,
  Navigation,
  Phone,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  EMERGENCY_CATEGORY_LABELS,
  VERIFIED_EMERGENCY_CONTACTS,
  type EmergencyCategory,
} from '../../lib/emergency-contacts';
import { t } from '../../lib/i18n';

export const SOSPage: React.FC = () => {
  const { navigate, user, enqueueOfflineNote, offlineNotes, isOnline, lang } = useApp();

  const [locationText, setLocationText] = useState<string>('');
  const [locError, setLocError] = useState<string>('');
  const [noteText, setNoteText] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);
  const [activeCategory, setActiveCategory] = useState<EmergencyCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return VERIFIED_EMERGENCY_CONTACTS.filter((item) => {
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.number.toLowerCase().includes(q) ||
        item.purpose.toLowerCase().includes(q) ||
        item.scopeNote.toLowerCase().includes(q)
      );
    });
  }, [activeCategory, searchQuery]);

  const requestLocation = () => {
    setLocError('');
    if (!navigator.geolocation) {
      setLocError('Location is not available on this browser. Type your landmark below instead.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(5);
        const lng = pos.coords.longitude.toFixed(5);
        const acc = Math.round(pos.coords.accuracy);
        setLocationText(`${lat}, ${lng} (accuracy ~${acc} m)`);
      },
      () => {
        setLocError('Location permission denied or unavailable. Describe your landmark in the note box.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const saveQuickNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    enqueueOfflineNote({
      text: `${noteText.trim()}${locationText ? ` [Location: ${locationText}]` : ''}`,
      createdAt: new Date().toISOString(),
    });
    setNoteText('');
    setNoteSaved(true);
  };

  return (
    <div className="min-h-screen bg-[#0E1726] text-[#F2F5FA] p-4 sm:p-6 lg:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate(user ? '/report' : '/')}
            className="h-10 px-3.5 rounded-xl border border-white/25 inline-flex items-center gap-2 text-sm font-semibold cursor-pointer hover:bg-white/10"
          >
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <span className="text-xs font-mono-data text-[#FFB84D]">
            {isOnline ? t(lang, 'sos.offlineReady') : t(lang, 'sos.offlineActive')}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <AlertTriangle className="w-9 h-9 text-[#FF4D61] shrink-0" />
          <div>
            <h1 className="font-display font-bold text-3xl">{t(lang, 'sos.title')}</h1>
            <p className="text-sm text-[#A7B1C2]">{t(lang, 'sos.subtitle')}</p>
          </div>
        </div>

        <a
          href="tel:112"
          className="w-full min-h-[68px] rounded-2xl bg-[#FF4D61] text-[#0E1726] font-display font-bold text-2xl flex items-center justify-center gap-3"
        >
          <Phone className="w-7 h-7" />
          {t(lang, 'sos.call112')}
        </a>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-[#141D2E] border border-white/15 rounded-2xl p-5 space-y-3">
            <h2 className="font-display font-semibold text-base">Quick Location & Nearby Help</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={requestLocation}
                className="flex-1 min-h-[46px] px-4 rounded-xl border border-white/25 font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-white/10"
              >
                <MapPin className="w-4 h-4 text-[#FFB84D]" />
                Find my location
              </button>
              <a
                href="https://www.google.com/maps/search/police+station+or+hospital+near+me"
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[46px] px-4 rounded-xl border border-white/25 font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-white/10"
              >
                <Navigation className="w-4 h-4 text-[#FFB84D]" />
                Find nearby help
              </a>
            </div>
            {locationText && <p className="text-xs font-mono-data text-[#4CC79A]">Coordinates: {locationText}</p>}
            {locError && <p className="text-xs text-[#FFB84D]">{locError}</p>}

            <div className="pt-2 border-t border-white/10 text-xs text-[#D2DCEE] space-y-1">
              <p className="font-semibold flex items-center gap-1.5 text-white">
                <ShieldCheck className="w-4 h-4 text-[#4CC79A]" /> Immediate safety steps
              </p>
              <ul className="list-disc pl-5 space-y-0.5">
                <li>Move to a lit, busy area such as a shop, petrol pump, or police booth.</li>
                <li>Call 112 first; do not wait for any platform reply.</li>
                <li>Do not confront anyone to take photos or recover items.</li>
              </ul>
            </div>
          </div>

          <form onSubmit={saveQuickNote} className="bg-[#141D2E] border border-white/15 rounded-2xl p-5 space-y-3">
            <label htmlFor="sos-note" className="font-display font-semibold text-base flex items-center gap-2">
              <Mic className="w-4 h-4 text-[#FFB84D]" />
              Save a quick local note
            </label>
            <textarea
              id="sos-note"
              value={noteText}
              onChange={(e) => {
                setNoteText(e.target.value);
                setNoteSaved(false);
              }}
              rows={3}
              placeholder="Vehicle number, landmark, what happened..."
              className="w-full p-3 rounded-xl bg-[#0B1220] border border-white/20 text-sm text-white"
            />
            <button
              type="submit"
              className="h-10 px-5 rounded-xl bg-white text-[#0E1726] font-semibold text-sm cursor-pointer"
            >
              Save note on this phone
            </button>
            {noteSaved && (
              <p className="text-xs text-[#4CC79A]">
                Saved locally on this device ({offlineNotes.length} note{offlineNotes.length === 1 ? '' : 's'}).
              </p>
            )}
          </form>
        </div>

        {/* Verified Emergency & Support Contact Directory */}
        <section className="bg-[#141D2E] border border-white/15 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-xl">Verified Emergency & Support Directory (India)</h2>
              <p className="text-xs text-[#A7B1C2] mt-0.5">
                Every number links to an official public source. Numbers marked State / Local vary by city or state routing.
              </p>
            </div>
            <div className="relative w-full sm:w-64 shrink-0">
              <Search className="w-4 h-4 text-[#A7B1C2] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="sos-search" className="sr-only">
                Search emergency contacts
              </label>
              <input
                id="sos-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search helpline, cyber, legal…"
                className="w-full h-9 pl-9 pr-3 rounded-xl bg-[#0B1220] border border-white/20 text-xs text-white placeholder:text-[#7E8AA0]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(EMERGENCY_CATEGORY_LABELS) as Array<EmergencyCategory | 'all'>).map((cat) => {
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#FFB84D] text-[#0E1726] border-[#FFB84D]'
                      : 'border-white/20 text-[#D2DCEE] hover:bg-white/10'
                  }`}
                >
                  {EMERGENCY_CATEGORY_LABELS[cat]}
                </button>
              );
            })}
          </div>

          {filteredContacts.length === 0 ? (
            <p className="text-sm text-[#A7B1C2] py-6 text-center">
              No verified contacts match your search. Call 112 for any immediate emergency.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredContacts.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-white/15 bg-[#0B1220] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display font-semibold text-sm text-white leading-snug">
                        {item.name}
                      </h3>
                      <span
                        className={`text-[10px] font-mono-data uppercase tracking-wide shrink-0 ${
                          item.scope === 'national' ? 'text-[#4CC79A]' : 'text-[#FFB84D]'
                        }`}
                      >
                        {item.scope === 'national' ? 'National' : 'State / Local'}
                      </span>
                    </div>
                    <p className="text-xs text-[#A7B1C2] leading-relaxed">{item.purpose}</p>
                    <p className="text-[11px] text-[#7E8AA0]">
                      {item.availability} · {item.scopeNote}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.telHref && (
                        <a
                          href={item.telHref}
                          className="h-8 px-3 rounded-lg bg-[#FF4D61]/15 border border-[#FF4D61]/40 text-white font-mono-data text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#FF4D61]/25"
                        >
                          <Phone className="w-3.5 h-3.5 text-[#FF4D61]" />
                          {item.number}
                        </a>
                      )}
                      {item.email && (
                        <a
                          href={`mailto:${item.email}`}
                          className="h-8 px-2.5 rounded-lg border border-white/20 text-[#D2DCEE] text-[11px] font-mono-data inline-flex items-center gap-1 hover:bg-white/10"
                        >
                          <Mail className="w-3 h-3" />
                          Email
                        </a>
                      )}
                    </div>
                    <a
                      href={item.officialSourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-[#A7B1C2] hover:text-white inline-flex items-center gap-1"
                    >
                      Source <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}

          <p className="text-[11px] font-mono-data text-[#7E8AA0] pt-1">
            Last verified: 2026-12-25 · Dialing works offline through your mobile network; web links require internet.
          </p>
        </section>
      </div>
    </div>
  );
};
