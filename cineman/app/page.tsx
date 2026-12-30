'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  Search,
  Calendar,
  Plus,
  Film,
  MapPin,
  Clock,
  Check,
  Trash2,
  ExternalLink,
  Loader2,
  X,
  ArrowUpDown,
  ChevronDown,
  MoreHorizontal,
  CheckCircle2,
  Building2,
  QrCode,
  AlertTriangle,
} from 'lucide-react';

type Cinema = {
  id: string;
  name: string;
  address?: string | null;
  maps_url?: string | null;
  created_at?: string;
};

type Movie = {
  id: string;
  tmdb_id?: number | null;
  title: string;
  director?: string | null;
  year?: number | null;
  runtime?: number | null;
  poster_url?: string | null;
  created_at?: string;
};

type Screening = {
  id: string;
  movie_id: string;
  cinema_id: string;
  screening_date: string; // YYYY-MM-DD
  start_time: string; // HH:MM:SS or HH:MM
  status: 'to_watch' | 'watched';
  created_at?: string;
  movies?: Movie;
  cinemas?: Cinema;
};

type TmdbSearchResult = {
  id: number;
  title: string;
  original_title?: string;
  release_date?: string;
  poster_path?: string | null;
};

type TabId = 'planning' | 'schedule' | 'movies' | 'cinemas';

const TMDB_API_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY || '';
const TMDB_IMG_BASE = 'https://image.tmdb.org/t/p/w342';

// Formate une date YYYY-MM-DD en "Mardi 29 décembre"
function formatDateFr(dateStr: string) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const formatted = date.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

// Formate HH:MM:SS en "17h00"
function formatTimeFr(timeStr: string) {
  if (!timeStr) return '';
  const [hh, mm] = timeStr.split(':');
  return `${hh}h${mm}`;
}

// Convertit HH:MM(:SS) en minutes depuis minuit
function timeToMinutes(timeStr: string) {
  if (!timeStr) return 0;
  const [hh, mm] = timeStr.split(':').map(Number);
  return hh * 60 + mm;
}

// Calcule l'heure de fin estimée (début + durée + 15 min de bandes-annonces)
function computeEndTime(startTime: string, runtime?: number | null) {
  if (!startTime || !runtime) return null;
  const totalMinutes = timeToMinutes(startTime) + runtime + 15;
  const endH = Math.floor(totalMinutes / 60) % 24;
  const endM = totalMinutes % 60;
  return `${String(endH).padStart(2, '0')}h${String(endM).padStart(2, '0')}`;
}

export default function CinemanApp() {
  const [tab, setTab] = useState<TabId>('planning');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Données BDD
  const [cinemas, setCinemas] = useState<Cinema[]>([]);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [screenings, setScreenings] = useState<Screening[]>([]);

  // Planning : filtres, recherche & tri
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [planningSearch, setPlanningSearch] = useState('');
  const [cinemaFilter, setCinemaFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'to_watch' | 'watched'>('to_watch');
  const [sortBy, setSortBy] = useState<'date_asc' | 'date_desc' | 'title'>('date_asc');
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  // Formulaire : Programmer une séance
  const [selectedMovieId, setSelectedMovieId] = useState('');
  const [selectedCinemaId, setSelectedCinemaId] = useState('');
  const [screeningDate, setScreeningDate] = useState('');
  const [startTime, setStartTime] = useState('20:00');
  const [savingScreening, setSavingScreening] = useState(false);

  // Gestion des films (TMDB)
  const [tmdbQuery, setTmdbQuery] = useState('');
  const [tmdbResults, setTmdbResults] = useState<TmdbSearchResult[]>([]);
  const [searchingTmdb, setSearchingTmdb] = useState(false);
  const [importingTmdbId, setImportingTmdbId] = useState<number | null>(null);

  // Gestion des cinémas
  const [cinemaName, setCinemaName] = useState('');
  const [cinemaAddress, setCinemaAddress] = useState('');
  const [cinemaMapsUrl, setCinemaMapsUrl] = useState('');
  const [savingCinema, setSavingCinema] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const fetchAll = async () => {
    setLoading(true);
    const [cinemasRes, moviesRes, screeningsRes] = await Promise.all([
      supabase.from('cinemas').select('*').order('name', { ascending: true }),
      supabase.from('movies').select('*').order('title', { ascending: true }),
      supabase
        .from('screenings')
        .select('*, movies(*), cinemas(*)')
        .order('screening_date', { ascending: true })
        .order('start_time', { ascending: true }),
    ]);

    const loadedCinemas = (cinemasRes.data as Cinema[]) || [];
    const loadedMovies = (moviesRes.data as Movie[]) || [];
    const loadedScreenings = (screeningsRes.data as Screening[]) || [];

    setCinemas(loadedCinemas);
    setMovies(loadedMovies);
    setScreenings(loadedScreenings);

    if (!selectedCinemaId && loadedCinemas.length > 0) {
      setSelectedCinemaId(loadedCinemas[0].id);
    }

    // Sélectionne par défaut le premier film sans séance
    const scheduledIds = new Set(loadedScreenings.map((s) => s.movie_id));
    const available = loadedMovies.filter((m) => !scheduledIds.has(m.id));
    if (available.length > 0 && !available.some((m) => m.id === selectedMovieId)) {
      setSelectedMovieId(available[0].id);
    } else if (available.length === 0) {
      setSelectedMovieId('');
    }

    setLoading(false);
  };

  useEffect(() => {
    setScreeningDate(new Date().toISOString().split('T')[0]);
    fetchAll();
  }, []);

  // --- FILMS DISPONIBLES (SANS SÉANCE) ---
  const scheduledMovieIds = new Set(screenings.map((s) => s.movie_id));
  const availableMovies = movies.filter((m) => !scheduledMovieIds.has(m.id));

  // --- DÉTECTION DE CONFLIT DE SÉANCES ---
  const selectedMovie = movies.find((m) => m.id === selectedMovieId);
  const conflictingScreening = (() => {
    if (!screeningDate || !startTime || !selectedMovieId) return null;
    const newStart = timeToMinutes(startTime);
    const newDuration = (selectedMovie?.runtime || 120) + 15;
    const newEnd = newStart + newDuration;

    return (
      screenings.find((s) => {
        if (s.screening_date !== screeningDate) return false;
        const sStart = timeToMinutes(s.start_time);
        const sDuration = (s.movies?.runtime || 120) + 15;
        const sEnd = sStart + sDuration;
        // Chevauchement si [newStart, newEnd) croise [sStart, sEnd)
        return newStart < sEnd && newEnd > sStart;
      }) || null
    );
  })();

  // --- ACTIONS SÉANCES ---
  const handleAddScreening = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMovieId || !selectedCinemaId || !screeningDate || !startTime) {
      showToast('Remplis tous les champs de la séance');
      return;
    }

    if (conflictingScreening) {
      const conflictTitle = conflictingScreening.movies?.title || 'un autre film';
      const conflictStart = formatTimeFr(conflictingScreening.start_time);
      const conflictEnd =
        computeEndTime(
          conflictingScreening.start_time,
          conflictingScreening.movies?.runtime
        ) || 'inconnu';
      const confirmAdd = window.confirm(
        `Conflit détecté avec « ${conflictTitle} » (${conflictStart} - ~${conflictEnd}). Voulez-vous quand même enregistrer cette séance ?`
      );
      if (!confirmAdd) return;
    }

    setSavingScreening(true);
    const { error } = await supabase.from('screenings').insert([
      {
        movie_id: selectedMovieId,
        cinema_id: selectedCinemaId,
        screening_date: screeningDate,
        start_time: startTime,
        status: 'to_watch',
      },
    ]);
    if (error) {
      showToast(`Erreur : ${error.message}`);
    } else {
      showToast('Séance ajoutée au planning');
      await fetchAll();
      setTab('planning');
    }
    setSavingScreening(false);
  };

  const handleToggleStatus = async (s: Screening) => {
    const newStatus = s.status === 'to_watch' ? 'watched' : 'to_watch';
    const { error } = await supabase
      .from('screenings')
      .update({ status: newStatus })
      .eq('id', s.id);
    if (error) {
      showToast(`Erreur : ${error.message}`);
    } else {
      showToast(
        newStatus === 'watched' ? 'Séance marquée comme vue' : 'Remise en « À voir »'
      );
      setActiveMenuId(null);
      await fetchAll();
    }
  };

  const handleDeleteScreening = async (id: string) => {
    const { error } = await supabase.from('screenings').delete().eq('id', id);
    if (error) {
      showToast(`Erreur : ${error.message}`);
    } else {
      showToast('Séance supprimée');
      setActiveMenuId(null);
      await fetchAll();
    }
  };

  // --- ACTIONS FILMS / TMDB ---
  const handleSearchTmdb = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!tmdbQuery.trim()) return;
    if (!TMDB_API_KEY) {
      showToast('Clé NEXT_PUBLIC_TMDB_API_KEY manquante');
      return;
    }
    setSearchingTmdb(true);
    try {
      const res = await fetch(
        `https://api.themoviedb.org/3/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(
          tmdbQuery
        )}&language=fr-FR&include_adult=false`
      );
      const data = await res.json();
      setTmdbResults(data.results || []);
    } catch {
      showToast('Erreur lors de la recherche TMDB');
    } finally {
      setSearchingTmdb(false);
    }
  };

  const handleImportMovie = async (item: TmdbSearchResult) => {
    setImportingTmdbId(item.id);
    try {
      const detailRes = await fetch(
        `https://api.themoviedb.org/3/movie/${item.id}?api_key=${TMDB_API_KEY}&language=fr-FR&append_to_response=credits`
      );
      const detail = await detailRes.json();
      const directorObj = detail.credits?.crew?.find(
        (c: { job: string; name: string }) => c.job === 'Director'
      );

      const newMovie = {
        tmdb_id: item.id,
        title: detail.title || item.title,
        director: directorObj?.name || 'Inconnu',
        year: item.release_date ? parseInt(item.release_date.slice(0, 4)) : null,
        runtime: detail.runtime || null,
        poster_url: item.poster_path ? `${TMDB_IMG_BASE}${item.poster_path}` : null,
      };

      const { error } = await supabase.from('movies').insert([newMovie]);
      if (error) {
        showToast(
          error.code === '23505'
            ? 'Ce film est déjà dans ta liste'
            : `Erreur : ${error.message}`
        );
      } else {
        showToast(`« ${newMovie.title} » ajouté`);
        await fetchAll();
      }
    } catch {
      showToast("Erreur lors de l'import TMDB");
    } finally {
      setImportingTmdbId(null);
    }
  };

  const handleDeleteMovie = async (id: string) => {
    const { error } = await supabase.from('movies').delete().eq('id', id);
    if (error) {
      showToast(`Erreur : ${error.message}`);
    } else {
      showToast('Film supprimé');
      await fetchAll();
    }
  };

  // --- ACTIONS CINÉMAS ---
  const handleAddCinema = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cinemaName.trim()) {
      showToast('Le nom du cinéma est obligatoire');
      return;
    }
    setSavingCinema(true);
    const { error } = await supabase.from('cinemas').insert([
      {
        name: cinemaName.trim(),
        address: cinemaAddress.trim() || null,
        maps_url: cinemaMapsUrl.trim() || null,
      },
    ]);
    if (error) {
      showToast(`Erreur : ${error.message}`);
    } else {
      showToast('Cinéma enregistré');
      setCinemaName('');
      setCinemaAddress('');
      setCinemaMapsUrl('');
      await fetchAll();
    }
    setSavingCinema(false);
  };

  const handleDeleteCinema = async (id: string) => {
    const { error } = await supabase.from('cinemas').delete().eq('id', id);
    if (error) {
      showToast(`Erreur : ${error.message}`);
    } else {
      showToast('Cinéma supprimé');
      await fetchAll();
    }
  };

  // --- FILTRAGE & TRI PLANNING ---
  const filteredScreenings = screenings
    .filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (cinemaFilter !== 'all' && s.cinema_id !== cinemaFilter) return false;
      if (planningSearch.trim()) {
        const q = planningSearch.toLowerCase();
        const title = s.movies?.title?.toLowerCase() || '';
        const director = s.movies?.director?.toLowerCase() || '';
        const cinema = s.cinemas?.name?.toLowerCase() || '';
        return title.includes(q) || director.includes(q) || cinema.includes(q);
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'title') {
        return (a.movies?.title || '').localeCompare(b.movies?.title || '');
      }
      const keyA = `${a.screening_date}T${a.start_time}`;
      const keyB = `${b.screening_date}T${b.start_time}`;
      return sortBy === 'date_asc'
        ? keyA.localeCompare(keyB)
        : keyB.localeCompare(keyA);
    });

  const toWatchCount = screenings.filter((s) => s.status === 'to_watch').length;

  return (
    <div className="min-h-screen bg-white text-slate-900 pb-[calc(env(safe-area-inset-bottom)+108px)]">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-[calc(env(safe-area-inset-top)+12px)] left-1/2 -translate-x-1/2 z-[100] w-[90%] max-w-[360px]">
          <div className="flex items-center gap-2 bg-slate-900 text-white px-4 py-2.5 rounded-full shadow-xl text-xs font-medium">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span className="truncate">{toast}</span>
          </div>
        </div>
      )}

      {/* Header sombre + barre de filtres collés ensemble (aucun espace) */}
      <div className="sticky top-0 z-40">
        <header className="bg-[#14181E] text-white pt-[calc(env(safe-area-inset-top)+10px)] pb-3 px-4">
          <div className="mx-auto max-w-[430px] flex items-center justify-between">
            <button
              onClick={() => {
                setTab('planning');
                setShowSearchBar((v) => !v);
              }}
              className="p-1 text-slate-200 hover:text-white"
              aria-label="Rechercher"
            >
              <Search className="h-5 w-5" />
            </button>

            <h1 className="text-lg font-light tracking-[0.22em] text-slate-100 uppercase">
              Cinemann
            </h1>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowQrModal(true)}
                className="h-7 w-7 rounded bg-slate-800 border border-slate-700 text-sky-300 flex items-center justify-center hover:text-white"
                aria-label="Pass UGC Illimité"
              >
                <QrCode className="h-4 w-4" />
              </button>
              <button
                onClick={() => setTab('schedule')}
                className="h-7 w-7 rounded bg-sky-200/90 text-slate-900 flex items-center justify-center font-bold text-xs"
                aria-label="Ajouter une séance"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Barre de recherche dépliable */}
          {showSearchBar && tab === 'planning' && (
            <div className="mx-auto max-w-[430px] mt-3 relative">
              <input
                type="text"
                placeholder="Rechercher un film, réalisateur, cinéma..."
                value={planningSearch}
                onChange={(e) => setPlanningSearch(e.target.value)}
                className="w-full rounded-lg bg-slate-800/90 border border-slate-700 px-3 py-2 text-base sm:text-xs text-white placeholder-slate-400 focus:outline-none focus:border-sky-400"
              />
              {planningSearch && (
                <button
                  onClick={() => setPlanningSearch('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </header>

        {/* Barre de filtres directement collée sous le header */}
        {tab === 'planning' && (
          <div className="bg-white border-b border-slate-200 px-4 py-2.5">
            <div className="mx-auto max-w-[430px] flex items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-1 min-w-0">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="bg-transparent font-bold text-slate-900 text-base sm:text-sm focus:outline-none pr-1"
                >
                  <option value="to_watch">À voir ({toWatchCount})</option>
                  <option value="watched">
                    Vus ({screenings.filter((s) => s.status === 'watched').length})
                  </option>
                  <option value="all">Toutes ({screenings.length})</option>
                </select>
                <ChevronDown className="h-4 w-4 text-slate-500 -ml-2 pointer-events-none shrink-0" />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <select
                  value={cinemaFilter}
                  onChange={(e) => setCinemaFilter(e.target.value)}
                  className="bg-slate-100 rounded-md px-2 py-1 text-base sm:text-xs text-slate-700 max-w-[125px] truncate focus:outline-none"
                >
                  <option value="all">Tous cinés</option>
                  {cinemas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-0.5 text-slate-700">
                  <ArrowUpDown className="h-3.5 w-3.5 text-slate-500" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                    className="bg-transparent text-base sm:text-xs font-medium text-slate-800 focus:outline-none"
                  >
                    <option value="date_asc">Date</option>
                    <option value="date_desc">Récent</option>
                    <option value="title">A-Z</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <main className="mx-auto max-w-[430px]">
        {/* ================= TAB 1 : PLANNING ================= */}
        {tab === 'planning' && (
          <div>
            {loading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="h-6 w-6 animate-spin text-sky-600" />
              </div>
            ) : filteredScreenings.length === 0 ? (
              <div className="text-center py-16 px-6 space-y-3">
                <Calendar className="h-10 w-10 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-600">
                  Aucune séance prévue pour ce filtre.
                </p>
                <button
                  onClick={() => setTab('schedule')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-semibold text-white"
                >
                  <Plus className="h-4 w-4" />
                  Programmer une séance
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredScreenings.map((s) => {
                  const endTime = computeEndTime(s.start_time, s.movies?.runtime);
                  const isMenuOpen = activeMenuId === s.id;

                  return (
                    <div key={s.id} className="px-4 py-3.5 bg-white">
                      <div className="flex items-start gap-3">
                        {/* Affiche portrait */}
                        {s.movies?.poster_url ? (
                          <img
                            src={s.movies.poster_url}
                            alt={s.movies.title}
                            className="w-[62px] h-[92px] object-cover rounded-[4px] shadow-sm border border-slate-200/70 shrink-0"
                          />
                        ) : (
                          <div className="w-[62px] h-[92px] rounded-[4px] bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                            <Film className="h-5 w-5 text-slate-400" />
                          </div>
                        )}

                        {/* Infos centrales */}
                        <div className="min-w-0 flex-1 pt-0.5 space-y-0.5">
                          <h2 className="text-[15px] font-bold text-slate-900 leading-snug line-clamp-2">
                            {s.movies?.title}
                          </h2>
                          {s.movies?.director && (
                            <p className="text-[13px] font-medium text-[#0B5D9E] truncate">
                              {s.movies.director}
                              {s.movies.year ? ` (${s.movies.year})` : ''}
                            </p>
                          )}
                          <p className="text-[12px] text-slate-600 flex items-center gap-1 pt-0.5 truncate">
                            <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
                            <span className="truncate">{s.cinemas?.name}</span>
                          </p>
                          <p className="text-[12px] text-slate-500 flex items-center gap-1">
                            <Clock className="h-3 w-3 text-slate-400 shrink-0" />
                            <span>
                              {formatDateFr(s.screening_date)}
                              {endTime ? ` · Fin ~${endTime}` : ''}
                            </span>
                          </p>
                        </div>

                        {/* Colonne droite : badge horaire + bouton options */}
                        <div className="flex flex-col items-end justify-between self-stretch shrink-0">
                          <div
                            className={`rounded-md border px-2 py-1 text-[13px] font-bold tabular-nums ${
                              s.status === 'watched'
                                ? 'border-slate-200 bg-slate-100 text-slate-500 line-through'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {formatTimeFr(s.start_time)}
                          </div>

                          <button
                            onClick={() => setActiveMenuId(isMenuOpen ? null : s.id)}
                            className="h-7 w-7 rounded-full bg-[#14181E] text-white flex items-center justify-center active:scale-95 transition-transform"
                            aria-label="Actions"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {/* Barre d'actions dépliable */}
                      {isMenuOpen && (
                        <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleToggleStatus(s)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700"
                            >
                              <Check className="h-3.5 w-3.5" />
                              {s.status === 'to_watch' ? 'Marquer vu' : 'À voir'}
                            </button>

                            {s.cinemas?.maps_url && (
                              <a
                                href={s.cinemas.maps_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-50 border border-sky-200 px-3 py-1.5 text-xs font-semibold text-[#0B5D9E]"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Maps
                              </a>
                            )}
                          </div>

                          <button
                            onClick={() => handleDeleteScreening(s.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-red-50 border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 2 : PROGRAMMER UNE SÉANCE ================= */}
        {tab === 'schedule' && (
          <div className="p-4 space-y-5">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Nouvelle séance</h2>
              <p className="text-xs text-slate-500">
                Choisis un film sans séance, une salle et un horaire.
              </p>
            </div>

            {availableMovies.length === 0 || cinemas.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 space-y-2">
                <p className="font-semibold">Impossible de programmer une séance :</p>
                {movies.length === 0 && (
                  <p>
                    • Ajoute au moins un film dans l’onglet <strong>Films</strong>.
                  </p>
                )}
                {movies.length > 0 && availableMovies.length === 0 && (
                  <p>
                    • Tous tes films enregistrés ont déjà une séance. Ajoute un nouveau
                    film dans l’onglet <strong>Films</strong>.
                  </p>
                )}
                {cinemas.length === 0 && (
                  <p>
                    • Ajoute au moins une salle dans l’onglet <strong>Cinémas</strong>.
                  </p>
                )}
              </div>
            ) : (
              <form
                onSubmit={handleAddScreening}
                className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">
                    Film ({availableMovies.length} disponible
                    {availableMovies.length > 1 ? 's' : ''})
                  </label>
                  <select
                    value={selectedMovieId}
                    onChange={(e) => setSelectedMovieId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-[#0B5D9E]"
                  >
                    {availableMovies.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title} {m.director ? `(${m.director})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">
                    Cinéma
                  </label>
                  <select
                    value={selectedCinemaId}
                    onChange={(e) => setSelectedCinemaId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-[#0B5D9E]"
                  >
                    {cinemas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-600 block mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      value={screeningDate}
                      onChange={(e) => setScreeningDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-[#0B5D9E]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600 block mb-1">
                      Heure de début
                    </label>
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-[#0B5D9E]"
                    />
                  </div>
                </div>

                {/* Alerte de conflit en temps réel */}
                {conflictingScreening && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                    <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">Conflit d’horaire détecté</p>
                      <p className="mt-0.5">
                        Chevauchement avec{' '}
                        <strong>{conflictingScreening.movies?.title}</strong> (
                        {formatTimeFr(conflictingScreening.start_time)}
                        {computeEndTime(
                          conflictingScreening.start_time,
                          conflictingScreening.movies?.runtime
                        )
                          ? ` - ~${computeEndTime(
                              conflictingScreening.start_time,
                              conflictingScreening.movies?.runtime
                            )}`
                          : ''}
                        ) à {conflictingScreening.cinemas?.name}.
                      </p>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={savingScreening}
                  className={`w-full flex items-center justify-center gap-2 rounded-lg py-3 text-sm font-semibold text-white active:scale-[0.99] transition-all disabled:opacity-60 ${
                    conflictingScreening ? 'bg-red-600' : 'bg-[#14181E]'
                  }`}
                >
                  {savingScreening ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  {conflictingScreening
                    ? 'Enregistrer malgré le conflit'
                    : 'Enregistrer la séance'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* ================= TAB 3 : FILMS (TMDB) ================= */}
        {tab === 'movies' && (
          <div className="p-4 space-y-5">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Vidéothèque</h2>
              <p className="text-xs text-slate-500">
                Ajoute tes films à voir via TMDB ({movies.length} enregistrés).
              </p>
            </div>

            <form onSubmit={handleSearchTmdb} className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder="Ex : Incendies, Blade Runner 2049..."
                value={tmdbQuery}
                onChange={(e) => setTmdbQuery(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-9 pr-14 text-base sm:text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0B5D9E]"
              />
              <button
                type="submit"
                disabled={searchingTmdb}
                className="absolute right-1.5 top-1.5 rounded-lg bg-[#0B5D9E] px-3 py-1.5 text-xs font-semibold text-white"
              >
                {searchingTmdb ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  'OK'
                )}
              </button>
            </form>

            {/* Résultats TMDB */}
            {tmdbResults.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase text-slate-500">
                    Résultats TMDB
                  </span>
                  <button
                    onClick={() => setTmdbResults([])}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Fermer
                  </button>
                </div>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white overflow-hidden">
                  {tmdbResults.slice(0, 8).map((item) => {
                    const alreadyAdded = movies.some((m) => m.tmdb_id === item.id);
                    return (
                      <div key={item.id} className="flex items-center gap-3 p-2.5">
                        {item.poster_path ? (
                          <img
                            src={`${TMDB_IMG_BASE}${item.poster_path}`}
                            alt={item.title}
                            className="w-10 h-14 object-cover rounded shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-14 bg-slate-100 rounded flex items-center justify-center shrink-0">
                            <Film className="h-4 w-4 text-slate-400" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-bold text-slate-900 truncate">
                            {item.title}
                          </h4>
                          <p className="text-xs text-slate-500">
                            {item.release_date
                              ? item.release_date.slice(0, 4)
                              : 'Date inconnue'}
                          </p>
                        </div>
                        {alreadyAdded ? (
                          <span className="text-[11px] font-semibold text-emerald-600 px-2">
                            Ajouté
                          </span>
                        ) : (
                          <button
                            onClick={() => handleImportMovie(item)}
                            disabled={importingTmdbId === item.id}
                            className="rounded-lg bg-sky-50 border border-sky-200 text-[#0B5D9E] px-2.5 py-1.5 text-xs font-semibold shrink-0"
                          >
                            {importingTmdbId === item.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              '+ Ajouter'
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Liste des films enregistrés */}
            <div className="space-y-1">
              <h3 className="text-[11px] font-bold uppercase text-slate-500 pb-1">
                Films enregistrés
              </h3>
              <div className="divide-y divide-slate-100 border-t border-slate-100">
                {movies.map((m) => (
                  <div key={m.id} className="flex items-center gap-3 py-2.5">
                    {m.poster_url ? (
                      <img
                        src={m.poster_url}
                        alt={m.title}
                        className="w-10 h-14 object-cover rounded-[3px] border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-14 bg-slate-100 rounded-[3px] flex items-center justify-center shrink-0">
                        <Film className="h-4 w-4 text-slate-400" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <h4 className="text-sm font-bold text-slate-900 truncate">
                        {m.title}
                      </h4>
                      <p className="text-xs font-medium text-[#0B5D9E] truncate">
                        {m.director}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {m.year || '—'}
                        {m.runtime ? ` · ${m.runtime} min` : ''}
                      </p>
                    </div>
                    <button
                      onClick={() => handleDeleteMovie(m.id)}
                      className="p-2 text-slate-400 hover:text-red-600 shrink-0"
                      aria-label="Supprimer le film"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 4 : CINÉMAS ================= */}
        {tab === 'cinemas' && (
          <div className="p-4 space-y-5">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Salles de cinéma</h2>
              <p className="text-xs text-slate-500">
                {cinemas.length} cinéma{cinemas.length > 1 ? 's' : ''} enregistré
                {cinemas.length > 1 ? 's' : ''}.
              </p>
            </div>

            <form
              onSubmit={handleAddCinema}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">
                  Nom du cinéma *
                </label>
                <input
                  type="text"
                  placeholder="Ex : Reflet Médicis"
                  value={cinemaName}
                  onChange={(e) => setCinemaName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-[#0B5D9E]"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">
                  Adresse
                </label>
                <input
                  type="text"
                  placeholder="Ex : 3 Rue Champollion, 75005 Paris"
                  value={cinemaAddress}
                  onChange={(e) => setCinemaAddress(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-[#0B5D9E]"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">
                  Lien Google Maps (optionnel)
                </label>
                <input
                  type="url"
                  placeholder="https://maps.google.com/..."
                  value={cinemaMapsUrl}
                  onChange={(e) => setCinemaMapsUrl(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-[#0B5D9E]"
                />
              </div>

              <button
                type="submit"
                disabled={savingCinema}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#14181E] py-2.5 text-sm font-semibold text-white"
              >
                {savingCinema ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                Enregistrer le cinéma
              </button>
            </form>

            <div className="divide-y divide-slate-100 border-t border-slate-100">
              {cinemas.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-bold text-slate-900 truncate flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-[#0B5D9E] shrink-0" />
                      {c.name}
                    </h4>
                    {c.address && (
                      <p className="text-xs text-slate-500 truncate mt-0.5">{c.address}</p>
                    )}
                    {c.maps_url && (
                      <a
                        href={c.maps_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0B5D9E] mt-1"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Ouvrir dans Maps
                      </a>
                    )}
                  </div>
                  <button
                    onClick={() => handleDeleteCinema(c.id)}
                    className="p-2 text-slate-400 hover:text-red-600 shrink-0"
                    aria-label="Supprimer le cinéma"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Barre de navigation fixe en bas (remontée pour les bords arrondis de l'iPhone) */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 pt-2.5 pb-[max(1.5rem,calc(env(safe-area-inset-bottom)+1rem))]">
        <div className="mx-auto max-w-[430px] grid grid-cols-4 gap-2">
          <NavPill
            active={tab === 'planning'}
            onClick={() => setTab('planning')}
            icon={<Calendar className="h-4 w-4" />}
            label="Séances"
            sub={`${toWatchCount} à voir`}
          />
          <NavPill
            active={tab === 'schedule'}
            onClick={() => setTab('schedule')}
            icon={<Plus className="h-4 w-4" />}
            label="Ajouter"
            sub="Séance"
          />
          <NavPill
            active={tab === 'movies'}
            onClick={() => setTab('movies')}
            icon={<Film className="h-4 w-4" />}
            label="Films"
            sub={`${movies.length} titres`}
          />
          <NavPill
            active={tab === 'cinemas'}
            onClick={() => setTab('cinemas')}
            icon={<Building2 className="h-4 w-4" />}
            label="Cinémas"
            sub={`${cinemas.length} salles`}
          />
        </div>
      </nav>

      {/* Modale QR Code UGC Illimité */}
      {showQrModal && (
        <div
          onClick={() => setShowQrModal(false)}
          className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[340px] rounded-2xl bg-white p-6 text-center shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#0B5D9E]">
                UGC Illimité
              </span>
              <button
                onClick={() => setShowQrModal(false)}
                className="p-1 text-slate-400 hover:text-slate-900"
                aria-label="Fermer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 flex items-center justify-center">
              <img
                src="/UGC.png"
                alt="QR Code UGC Illimité"
                className="w-full max-w-[240px] aspect-square object-contain"
              />
            </div>

            <p className="text-[11px] text-slate-500">
              Pense à monter la luminosité si le lecteur ne scanne pas.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function NavPill({
  active,
  onClick,
  icon,
  label,
  sub,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  sub: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-start rounded-xl border px-2.5 py-1.5 transition-all text-left ${
        active
          ? 'border-[#0B5D9E] bg-sky-50 text-[#0B5D9E]'
          : 'border-slate-200 bg-white text-slate-700'
      }`}
    >
      <div className="flex items-center gap-1.5">
        {icon}
        <span className="text-[12px] font-bold leading-none">{label}</span>
      </div>
      <span
        className={`text-[10px] mt-1 leading-none truncate w-full ${
          active ? 'text-[#0B5D9E]/80' : 'text-slate-400'
        }`}
      >
        {sub}
      </span>
    </button>
  );
}