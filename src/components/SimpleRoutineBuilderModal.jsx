import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Dumbbell,
  Layers,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { matchesExerciseQuery } from '../data/weeklyPlansCatalog';
import {
  EXERCISE_TECHNIQUE_TYPES,
  TECHNIQUE_QUICK_CHIPS,
  analyzeRoutineBalance,
  inferExerciseTechniqueMeta,
  normalizeSupersetGroups,
  resolveSupersetSequenceMeta,
  toggleLinkNextSuperset,
} from '../utils/routineAnalyzer';
import { parseRoutineText } from '../utils/routineTextParser';
import { normalizeText } from '../utils/memberEnrich';

const NAME_SUGGESTION_CHIPS = [
  'Pecho y Tríceps',
  'Espalda y Bíceps',
  'Pierna y Glúteo',
  'Full Body',
];

const SELECTOR_MUSCLE_CHIPS = [
  'Todos',
  'Pecho',
  'Espalda',
  'Pierna',
  'Glúteo',
  'Hombro',
  'Bíceps',
  'Tríceps',
  'Core',
];

function formatRestMmSs(totalSeconds = 90) {
  const safe = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function detectEquipmentSubtitle(itemName = '', rawEq = '') {
  const hay = normalizeText(`${itemName} ${rawEq}`);
  if (/smith/.test(hay)) return 'Smith';
  if (/prensa|leg press/.test(hay)) return 'Prensa';
  if (/polea|cable|jalon|cuerda/.test(hay)) return 'Polea';
  if (/mancuerna|dumbbell|copa|martillo/.test(hay)) return 'Mancuernas';
  if (/barra|barbell|barra z/.test(hay)) return 'Barra';
  if (/libre|corporal|dominada|fondo|plancha|crunch|zancada|flexion/.test(hay)) return 'Peso libre';
  const cleanRaw = String(rawEq || '').trim();
  if (cleanRaw && !/general/i.test(cleanRaw)) return cleanRaw;
  return 'Máquina';
}

function matchesSelectorMuscleChip(muscle = '', name = '', chip = 'Todos') {
  if (!chip || chip === 'Todos') return true;
  const text = normalizeText(`${muscle} ${name}`);
  switch (chip) {
    case 'Pecho':
      return /\b(pecho|pectoral|chest|press de banca|press plano|press inclinado|press declinado|aperturas|peck deck|pec deck|cruces|cristos|flexiones|lagartijas)\b/.test(
        text
      );
    case 'Espalda':
      return /\b(espalda|dorsal|back|remo|jalon|dominada|pullover|lumbar|hiperextension)\b/.test(text);
    case 'Glúteo':
      return /\b(glute|hip thrust|puente|patada.*glute|abduccion|abductor|bulgara|elevacion de pelvis)\b/.test(
        text
      );
    case 'Pierna':
      return (
        /\b(pierna|cuadricep|femoral|isquio|pantorrilla|gemelo|sentadilla|prensa|zancada|desplante|hack|extension de pierna|extension de cuadricep|peso muerto rumano|aductor[a-z]*|aduccion|peso muerto)\b/.test(
          text
        ) && !/\bbiceps\b/.test(text)
      );
    case 'Hombro':
      return /\b(hombro|deltoide|shoulder|press militar|press arnold|elevacion lateral|elevaciones laterales|elevacion frontal|pajaro|face pull)\b/.test(
        text
      );
    case 'Bíceps':
      return (
        (/\b(bicep|martillo|predicador|scott|concentrado|arana)\b/.test(text) || /\bcurl\b/.test(text)) &&
        !/\b(femoral|isquio|pierna|acostado|sentado.*femoral)\b/.test(text)
      );
    case 'Tríceps':
      return /\b(tricep|frances|rompecraneos|copa|patada.*tricep|extension.*polea|extension.*cuerda|fondos.*tricep|fondos en paralelas)\b/.test(
        text
      );
    case 'Core':
      return /\b(core|abdom|abs|plancha|crunch|oblicuo|rueda abdominal|elevacion de piernas)\b/.test(text);
    default:
      return true;
  }
}

function getCompoundPriorityScore(name = '') {
  const n = normalizeText(name);
  if (/(talon|pantorrilla|gemelo|antebrazo|muneca|tibial)/.test(n)) return 3;
  if (
    /^(press de banca|press plano|press inclinado|sentadilla|prensa|jalon|remo|peso muerto|hip thrust|press militar|dominadas|fondos)/.test(
      n
    ) ||
    /\b(press de banca|sentadilla libre|hip thrust|peso muerto|jalon al pecho|remo con barra|press militar)\b/.test(
      n
    )
  ) {
    return 0;
  }
  if (/\b(press|sentadilla|jalon|remo|curl|aperturas|cruces|elevacion lateral|extension|bulgara|desplante)\b/.test(n)) {
    return 1;
  }
  return 2;
}

function resolveAnimationUrlFromList(exercise, remoteExercises = [], altName = '') {
  const direct = String(exercise?.animation_url || '').trim();
  if (direct) return direct;
  const list = Array.isArray(remoteExercises) ? remoteExercises : [];
  if (list.length === 0) return '';
  const exId = exercise?.id || exercise?.machineId || exercise?.machine_id || '';
  if (exId) {
    const byId = list.find((r) => r && String(r.id) === String(exId) && r.animation_url);
    if (byId?.animation_url) return String(byId.animation_url).trim();
  }
  const candidates = [altName, exercise?.name, exercise?.ejercicio, exercise?.exercise_name]
    .map((s) => normalizeText(s || ''))
    .filter(Boolean);
  for (const target of candidates) {
    const byName = list.find(
      (r) => r && normalizeText(r.name || r.nombre || '') === target && r.animation_url
    );
    if (byName?.animation_url) return String(byName.animation_url).trim();
  }
  return '';
}

export default function SimpleRoutineBuilderModal({
  templateModalState,
  setTemplateModalState,
  rawCatalog = [],
  remoteExercises = [],
  isSavingTemplate = false,
  onSaveTemplate,
  onSaveMultipleTemplates,
}) {
  // Sub-vista local dentro del creador: 'main' | 'selector' | 'import'
  const [subView, setSubView] = useState('main');
  const [selectorDraftItems, setSelectorDraftItems] = useState([]);
  const [balanceExpanded, setBalanceExpanded] = useState(false);
  const [clipboardTip, setClipboardTip] = useState('');
  const [expandedTechByUid, setExpandedTechByUid] = useState({});

  useEffect(() => {
    if (!templateModalState) {
      setSubView('main');
      setSelectorDraftItems([]);
      setBalanceExpanded(false);
      setClipboardTip('');
      setExpandedTechByUid({});
      return;
    }
    if (templateModalState.activeTab === 'import') {
      setSubView('import');
    } else if (templateModalState.activeTab === 'catalog' && (!templateModalState.exercises || templateModalState.exercises.length === 0)) {
      setSubView('main');
    }
  }, [Boolean(templateModalState)]);

  const selectedExercisesList = Array.isArray(templateModalState?.exercises)
    ? templateModalState.exercises
    : [];

  const filteredCatalog = useMemo(() => {
    if (!templateModalState) return [];
    const q = String(templateModalState.searchQuery || '').trim();
    const fChip = String(templateModalState.muscleFilter || 'Todos');
    const matching = rawCatalog.filter((item) => {
      const iName = String(item?.name || item?.nombre || '').trim();
      if (!iName) return false;
      const iMuscle = String(item?.muscle_group || item?.zonaMuscular || 'General');
      if (!matchesSelectorMuscleChip(iMuscle, iName, fChip)) return false;
      return matchesExerciseQuery(item, q);
    });
    const sorted = !q
      ? [...matching].sort((a, b) => {
          const pa = getCompoundPriorityScore(a?.name || a?.nombre || '');
          const pb = getCompoundPriorityScore(b?.name || b?.nombre || '');
          if (pa !== pb) return pa - pb;
          return String(a?.name || a?.nombre || '').localeCompare(
            String(b?.name || b?.nombre || ''),
            'es'
          );
        })
      : matching;
    return sorted.slice(0, 80);
  }, [templateModalState, rawCatalog]);

  if (!templateModalState) return null;

  const selectedCount = selectedExercisesList.length;
  const estimatedRoutineMins =
    selectedCount > 0
      ? Math.max(
          10,
          Math.round(
            selectedExercisesList.reduce((acc, ex) => acc + (Number(ex?.series) || 4) * 2.3, 0)
          )
        )
      : 0;
  const canSaveTpl =
    String(templateModalState.name || '').trim().length > 0 &&
    selectedCount > 0 &&
    !isSavingTemplate;

  const getCatalogItemKey = (item) => {
    const id = item?.id ? String(item.id) : '';
    const norm = normalizeText(item?.name || item?.nombre || '');
    return id ? `id:${id}` : `name:${norm}`;
  };

  const isSelectedInRoutineOrDraft = (catItem) => {
    const key = getCatalogItemKey(catItem);
    const inDraft = selectorDraftItems.some((d) => getCatalogItemKey(d) === key);
    if (inDraft) return { active: true, source: 'draft' };
    const cId = catItem?.id ? String(catItem.id) : '';
    const cNorm = normalizeText(catItem?.name || catItem?.nombre || '');
    const inRoutine = selectedExercisesList.some((ex) => {
      if (cId && ex?.id && String(ex.id) === cId) return true;
      return cNorm && normalizeText(ex?.name || ex?.ejercicio || '') === cNorm;
    });
    return { active: inRoutine, source: inRoutine ? 'routine' : null };
  };

  const syncExercisesWithProgramDays = (prev, nextExercises) => {
    if (!prev) return prev;
    if (Array.isArray(prev.programDays) && prev.programDays.length >= 2) {
      const safeDayIdx = Math.max(
        0,
        Math.min(Number(prev.activeProgramDayIdx) || 0, prev.programDays.length - 1)
      );
      return {
        ...prev,
        exercises: nextExercises,
        programDays: prev.programDays.map((d, dIdx) =>
          dIdx === safeDayIdx ? { ...d, exercises: nextExercises } : d
        ),
      };
    }
    return { ...prev, exercises: nextExercises };
  };

  const handleToggleCatalogItem = (catItem) => {
    const key = getCatalogItemKey(catItem);
    const alreadyInDraft = selectorDraftItems.some((d) => getCatalogItemKey(d) === key);
    if (alreadyInDraft) {
      setSelectorDraftItems((prev) => prev.filter((d) => getCatalogItemKey(d) !== key));
      return;
    }
    const cId = catItem?.id ? String(catItem.id) : '';
    const cNorm = normalizeText(catItem?.name || catItem?.nombre || '');
    const alreadyInRoutineIdx = selectedExercisesList.findIndex((ex) => {
      if (cId && ex?.id && String(ex.id) === cId) return true;
      return cNorm && normalizeText(ex?.name || ex?.ejercicio || '') === cNorm;
    });
    if (alreadyInRoutineIdx >= 0) {
      setTemplateModalState((prev) => {
        if (!prev) return prev;
        const nextEx = normalizeSupersetGroups(
          prev.exercises.filter((_, i) => i !== alreadyInRoutineIdx)
        );
        return syncExercisesWithProgramDays(prev, nextEx);
      });
      return;
    }
    setSelectorDraftItems((prev) => [...prev, catItem]);
  };

  const handleCommitSelectorDraft = () => {
    if (selectorDraftItems.length > 0) {
      const additions = selectorDraftItems.map((catItem, i) => ({
        uid: `TPL-EX-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        id: catItem.id,
        name: catItem.name || catItem.nombre || 'Ejercicio',
        ejercicio: catItem.name || catItem.nombre || 'Ejercicio',
        muscle_group: catItem.muscle_group || catItem.zonaMuscular || 'General',
        equipment_type: catItem.equipment_type || catItem.zona || 'Máquina',
        animation_url: catItem.animation_url || '',
        series: 4,
        reps: '10-12',
        restSeconds: 90,
        descansoSeg: 90,
        techniqueType: 'normal',
        techniqueNote: '',
        notes: '',
      }));
      setTemplateModalState((prev) => {
        if (!prev) return prev;
        const nextEx = normalizeSupersetGroups([...(prev.exercises || []), ...additions]);
        return {
          ...syncExercisesWithProgramDays(prev, nextEx),
          activeTab: 'selected',
        };
      });
      setSelectorDraftItems([]);
    }
    setSubView('main');
  };

  // ==================== SUB-VISTA 1: SELECTOR FULL-SCREEN ====================
  if (subView === 'selector') {
    const draftCount = selectorDraftItems.length;
    const selectorNode = (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Elegir ejercicios"
        className="fixed inset-0 z-[115] h-[100dvh] bg-[#060609] text-white flex flex-col animate-[bhFadeUp_0.24s_cubic-bezier(0.16,1,0.3,1)]"
        style={{
          paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))',
          paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div className="max-w-md w-full mx-auto flex-1 flex flex-col min-h-0">
          {/* Header sticky limpio (SIN header de nombre de rutina) */}
          <div className="px-4 pt-1 pb-3 space-y-2.5 border-b border-white/[0.08] bg-[#060609] shrink-0">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectorDraftItems([]);
                  setSubView('main');
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-white/[0.1] bh-press cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Volver</span>
              </button>
              <span className="text-sm font-black tracking-tight text-white">Elegir ejercicios</span>
              <span className="w-16 text-right text-[11px] font-bold text-zinc-400 bh-tabular">
                {selectedCount + draftCount} sel.
              </span>
            </div>

            {/* Buscador sticky */}
            <div className="relative">
              <Search className="h-4 w-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={templateModalState.searchQuery || ''}
                placeholder="Buscar ejercicio o músculo..."
                onChange={(e) =>
                  setTemplateModalState((prev) =>
                    prev ? { ...prev, searchQuery: e.target.value } : prev
                  )
                }
                className="w-full rounded-2xl border border-white/12 bg-white/[0.05] pl-10 pr-9 py-2.5 text-sm font-medium text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
              />
              {String(templateModalState.searchQuery || '').length > 0 && (
                <button
                  type="button"
                  aria-label="Limpiar búsqueda"
                  onClick={() =>
                    setTemplateModalState((prev) =>
                      prev ? { ...prev, searchQuery: '' } : prev
                    )
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 h-6 w-6 rounded-full bg-white/10 text-zinc-300 flex items-center justify-center cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* Chips horizontales por músculo */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {SELECTOR_MUSCLE_CHIPS.map((chip) => {
                const active = (templateModalState.muscleFilter || 'Todos') === chip;
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() =>
                      setTemplateModalState((prev) =>
                        prev ? { ...prev, muscleFilter: chip } : prev
                      )
                    }
                    className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold bh-press cursor-pointer ${
                      active
                        ? 'bg-white text-black border-white'
                        : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.09]'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lista minimalista oscura */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
            {filteredCatalog.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center space-y-2">
                <p className="text-xs font-semibold text-zinc-400">
                  No encontramos coincidencias exactas en el catálogo.
                </p>
              </div>
            ) : (
              filteredCatalog.map((catItem, idx) => {
                const exName = String(catItem?.name || catItem?.nombre || 'Ejercicio').trim();
                const exMuscle = String(catItem?.muscle_group || catItem?.zonaMuscular || 'General');
                const eqLabel = detectEquipmentSubtitle(exName, catItem?.equipment_type || catItem?.zona);
                const status = isSelectedInRoutineOrDraft(catItem);
                return (
                  <button
                    key={catItem.id || `cat-${idx}`}
                    type="button"
                    onClick={() => handleToggleCatalogItem(catItem)}
                    className={`w-full rounded-2xl border px-3.5 py-3 flex items-center justify-between gap-3 text-left transition bh-press cursor-pointer ${
                      status.active
                        ? 'border-emerald-400/50 bg-emerald-500/[0.12]'
                        : 'border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-sm font-bold text-white leading-snug line-clamp-2">
                        {exName}
                      </div>
                      <div className="text-[11px] font-medium text-zinc-400 truncate">
                        {exMuscle} · {eqLabel}
                      </div>
                    </div>

                    <span
                      className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 border transition ${
                        status.active
                          ? 'bg-emerald-500 border-emerald-400 text-black font-black'
                          : 'bg-white/[0.05] border-white/15 text-zinc-300'
                      }`}
                    >
                      {status.active ? <Check className="h-4 w-4 stroke-[3]" /> : <Plus className="h-4 w-4" />}
                    </span>
                  </button>
                );
              })
            )}

            {String(templateModalState.searchQuery || '').trim().length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  const customName = String(templateModalState.searchQuery || '').trim();
                  if (!customName) return;
                  const fZone =
                    templateModalState.muscleFilter && templateModalState.muscleFilter !== 'Todos'
                      ? templateModalState.muscleFilter
                      : 'General';
                  handleToggleCatalogItem({
                    id: undefined,
                    name: customName,
                    muscle_group: fZone,
                    equipment_type: 'Personalizado',
                    animation_url: '',
                  });
                  setTemplateModalState((prev) => (prev ? { ...prev, searchQuery: '' } : prev));
                }}
                className="w-full rounded-2xl border border-dashed border-white/20 bg-white/[0.03] hover:bg-white/[0.07] px-4 py-3 text-xs font-bold text-zinc-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Crear &ldquo;{String(templateModalState.searchQuery || '').trim()}&rdquo;</span>
              </button>
            )}
          </div>

          {/* Botón fijo inferior */}
          <div className="px-4 pt-3 pb-2 border-t border-white/[0.08] bg-[#060609] shrink-0">
            <button
              type="button"
              onClick={handleCommitSelectorDraft}
              className="w-full bh-cta-skin rounded-2xl py-3.5 px-4 text-sm font-black text-white bh-press cursor-pointer shadow-lg"
            >
              {draftCount > 0
                ? `Agregar ${draftCount} ${draftCount === 1 ? 'ejercicio' : 'ejercicios'}`
                : 'Volver a tu rutina'}
            </button>
          </div>
        </div>
      </div>
    );

    return typeof document !== 'undefined' ? createPortal(selectorNode, document.body) : selectorNode;
  }

  // ==================== SUB-VISTA 2: PEGAR RUTINA DE WHATSAPP ====================
  if (subView === 'import') {
    const parsedBlocksRaw = Array.isArray(templateModalState.importBlocks)
      ? templateModalState.importBlocks
      : null;
    const parsedNotesRaw = Array.isArray(templateModalState.importNotes)
      ? templateModalState.importNotes
      : [];
    const selectedBlockId = templateModalState.importSelectedBlockId || '__ALL__';
    const importErr = String(templateModalState.importError || '');

    const hydrateParsedItemForReview = (item) => {
      const suggestions = Array.isArray(item.suggestions) ? item.suggestions : [];
      const firstSug = suggestions[0] || null;
      return {
        ...item,
        included: true,
        showSwapExact: false,
        choiceMode:
          item.status === 'exact'
            ? 'catalog'
            : item.status === 'new'
            ? 'custom'
            : suggestions.length === 1 && firstSug
            ? 'catalog'
            : 'pending',
        selectedChoice:
          item.status === 'exact'
            ? firstSug
            : item.status === 'new'
            ? {
                id: undefined,
                name: item.rawName,
                muscle_group: 'General',
                equipment_type: 'Personalizado',
                animation_url: '',
              }
            : suggestions.length === 1 && firstSug
            ? firstSug
            : null,
      };
    };

    const runTextAnalysis = (rawInput) => {
      const raw = String(rawInput ?? templateModalState.importRawText ?? '').trim();
      if (!raw) {
        setTemplateModalState((prev) =>
          prev ? { ...prev, importError: 'Pega primero tu rutina en el recuadro.' } : prev
        );
        return;
      }
      const parsed = parseRoutineText(raw, rawCatalog);
      const blocksList = Array.isArray(parsed?.blocks) ? parsed.blocks : [];
      const notesList = Array.isArray(parsed?.notes) ? parsed.notes : [];
      const allItemsList = Array.isArray(parsed?.allItems) ? parsed.allItems : [];

      if (allItemsList.length === 0) {
        setTemplateModalState((prev) =>
          prev
            ? {
                ...prev,
                importError:
                  'No detectamos ejercicios válidos. Asegúrate de incluir nombres de ejercicios.',
              }
            : prev
        );
        return;
      }

      const hydratedBlocks = blocksList.map((blk) => ({
        ...blk,
        items: (blk.items || []).map(hydrateParsedItemForReview),
      }));
      const defaultBlockId = '__ALL__';
      const firstTitle = String(hydratedBlocks[0]?.title || '').trim();

      setTemplateModalState((prev) => {
        if (!prev) return prev;
        const suggestedMultiTitle = `Programa (${hydratedBlocks.length} días)`;
        const shouldAutofillName =
          hydratedBlocks.length >= 2 ||
          (!String(prev.name || '').trim() &&
            firstTitle &&
            firstTitle !== 'Rutina importada');
        return {
          ...prev,
          name:
            hydratedBlocks.length >= 2
              ? !String(prev.name || '').trim()
                ? suggestedMultiTitle
                : prev.name
              : shouldAutofillName && firstTitle
              ? firstTitle
              : prev.name,
          importError: '',
          importNotes: notesList,
          importBlocks: hydratedBlocks,
          importSelectedBlockId: defaultBlockId,
        };
      });
    };

    const handlePasteFromClipboard = async () => {
      setClipboardTip('');
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
          const clipText = await navigator.clipboard.readText();
          if (clipText && clipText.trim()) {
            setTemplateModalState((prev) =>
              prev ? { ...prev, importRawText: clipText, importError: '' } : prev
            );
            runTextAnalysis(clipText);
            return;
          }
        }
        setClipboardTip('Tu portapapeles está vacío o iOS bloqueó la lectura directa. Mantén presionado el recuadro y toca Pegar.');
      } catch {
        setClipboardTip('En iPhone toca el recuadro y selecciona Pegar directamente.');
      }
    };

    const activeBlocks = parsedBlocksRaw
      ? selectedBlockId === '__ALL__'
        ? parsedBlocksRaw
        : parsedBlocksRaw.filter((b) => b.id === selectedBlockId)
      : [];
    const parsedRows = activeBlocks.flatMap((b) => b.items || []);
    const allBlocksRows = parsedBlocksRaw
      ? parsedBlocksRaw.flatMap((b) => b.items || [])
      : [];
    const allApprovedItems = allBlocksRows.filter(
      (row) => row.included && row.selectedChoice && row.selectedChoice.name
    );
    const allPendingAmbiguousCount = allBlocksRows.filter(
      (row) =>
        row.included &&
        row.status === 'ambiguous' &&
        (!row.selectedChoice || row.choiceMode === 'pending')
    ).length;
    const isMultiBlockImport = Boolean(parsedBlocksRaw && parsedBlocksRaw.length >= 2);
    const effectiveApprovedCount = allApprovedItems.length;
    const effectivePendingAmbiguousCount = allPendingAmbiguousCount;

    const updateParsedRow = (lineId, patch) => {
      setTemplateModalState((prev) =>
        prev
          ? {
              ...prev,
              importBlocks: (prev.importBlocks || []).map((blk) => ({
                ...blk,
                items: (blk.items || []).map((r) => (r.lineId === lineId ? { ...r, ...patch } : r)),
              })),
            }
          : prev
      );
    };

    const mapRowToTemplateExercise = (row, idx, offsetSeed = 0) => {
      const ch =
        row.selectedChoice ||
        row.suggestions?.[0] || {
          name: row.rawName,
          muscle_group: 'General',
          equipment_type: 'Personalizado',
          animation_url: '',
        };
      const isCustomNew = row.choiceMode === 'custom' || !ch?.id;
      const matchedAnim = !isCustomNew
        ? resolveAnimationUrlFromList(ch, remoteExercises, ch.name)
        : '';
      const parsedRest =
        Number(row.restSeconds) >= 15 && Number(row.restSeconds) <= 600
          ? Math.round(Number(row.restSeconds))
          : 90;
      const techMeta = inferExerciseTechniqueMeta({
        techniqueType: row.techniqueType,
        techniqueNote: row.techniqueNote,
        techNote: row.techNote,
        rawLine: row.rawLine,
        dropset: row.dropset,
        reps: row.reps,
      });
      const cleanTechNote = String(techMeta.note || row.techNote || '').trim();
      return {
        uid: `TPL-IMP-${Date.now()}-${offsetSeed}-${idx}`,
        id: isCustomNew ? undefined : ch.id,
        name: ch.name,
        ejercicio: ch.name,
        muscle_group: ch.muscle_group || 'General',
        equipment_type: ch.equipment_type || (isCustomNew ? 'Personalizado' : 'Máquina'),
        animation_url: matchedAnim || ch.animation_url || '',
        series: Math.max(1, Math.min(12, Number(row.series) || 3)),
        reps: String(row.reps || '10').trim() || '10',
        restSeconds: parsedRest,
        descansoSeg: parsedRest,
        rest_seconds: parsedRest,
        techniqueType: techMeta.type || 'normal',
        techniqueNote: cleanTechNote,
        ...(techMeta.dropset ? { dropset: true } : {}),
        ...(row.rawLine ? { rawLine: row.rawLine } : {}),
        ...(row.supersetId ? { supersetId: row.supersetId } : {}),
        ...(row.supersetGroup ? { supersetGroup: row.supersetGroup } : {}),
        ...(cleanTechNote
          ? { techNote: cleanTechNote, notas: cleanTechNote, notes: cleanTechNote }
          : { notes: '' }),
      };
    };

    const handleUseParsedRoutine = () => {
      if (effectiveApprovedCount === 0 || effectivePendingAmbiguousCount > 0) return;
      const notesText = parsedNotesRaw.join('\n').trim();

      if (isMultiBlockImport && parsedBlocksRaw) {
        const mappedProgramDays = parsedBlocksRaw
          .map((blk, bIdx) => {
            const incRows = (blk.items || []).filter(
              (r) => r.included && r.selectedChoice && r.selectedChoice.name
            );
            if (incRows.length === 0) return null;
            const exs = normalizeSupersetGroups(
              incRows.map((row, idx) => mapRowToTemplateExercise(row, idx, bIdx * 100))
            );
            return {
              id: blk.id || `imp-d-${bIdx + 1}`,
              key: `d${bIdx + 1}`,
              label: `Día ${bIdx + 1}`,
              name: String(blk.title || `Día ${bIdx + 1}`).trim(),
              exercises: exs,
            };
          })
          .filter(Boolean);

        if (mappedProgramDays.length >= 2) {
          setTemplateModalState((prev) => {
            if (!prev) return prev;
            const prevNotes = String(prev.notes || '').trim();
            const mergedNotes = notesText
              ? prevNotes && prevNotes !== notesText
                ? `${prevNotes}\n${notesText}`
                : notesText
              : prevNotes;
            const nextName =
              String(prev.name || '').trim() || `Programa (${mappedProgramDays.length} días)`;
            return {
              ...prev,
              programGroupId: prev.programGroupId || `prog-${Date.now()}`,
              isWeeklyProgram: true,
              name: nextName,
              notes: mergedNotes,
              activeTab: 'selected',
              programDays: mappedProgramDays,
              activeProgramDayIdx: 0,
              applyToWeekOnSave: Boolean(prev.applyToWeekOnSave),
              importRawText: '',
              importBlocks: null,
              importNotes: [],
              importSelectedBlockId: '__ALL__',
              importError: '',
              exercises: mappedProgramDays[0].exercises,
            };
          });
          setSubView('main');
          return;
        }
      }

      const mappedToAdd = allApprovedItems.map((row, idx) => mapRowToTemplateExercise(row, idx));
      setTemplateModalState((prev) => {
        if (!prev) return prev;
        const prevNotes = String(prev.notes || '').trim();
        const mergedNotes = notesText
          ? prevNotes && prevNotes !== notesText
            ? `${prevNotes}\n${notesText}`
            : notesText
          : prevNotes;
        const activeBlk =
          (parsedBlocksRaw || []).find((b) => b.id === selectedBlockId) ||
          (parsedBlocksRaw || [])[0];
        const nextName =
          !String(prev.name || '').trim() && activeBlk?.title ? activeBlk.title : prev.name;
        const nextEx = normalizeSupersetGroups([...(prev.exercises || []), ...mappedToAdd]);
        return {
          ...syncExercisesWithProgramDays(prev, nextEx),
          programGroupId: prev.programGroupId || `prog-${Date.now()}`,
          isWeeklyProgram: true,
          name: nextName,
          notes: mergedNotes,
          activeTab: 'selected',
          importRawText: '',
          importBlocks: null,
          importNotes: [],
          importSelectedBlockId: '__ALL__',
          importError: '',
        };
      });
      setSubView('main');
    };

    const importNode = (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pegar rutina de WhatsApp"
        className="fixed inset-0 z-[115] h-[100dvh] bg-[#060609] text-white flex flex-col animate-[bhFadeUp_0.24s_cubic-bezier(0.16,1,0.3,1)]"
        style={{
          paddingTop: 'max(1rem, env(safe-area-inset-top, 0px))',
          paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div className="max-w-md w-full mx-auto flex-1 flex flex-col min-h-0">
          {/* Header fijo iOS safe-area */}
          <div className="px-4 pb-3 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSubView('main')}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-white/[0.1] bh-press cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Volver</span>
            </button>
            <h2 className="text-sm font-black tracking-tight text-white">Pegar rutina de WhatsApp</h2>
            <span className="w-16" />
          </div>

          {/* Cuerpo con scroll interno */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
            {!parsedBlocksRaw ? (
              <>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Pega tu rutina de WhatsApp o Notas. Detectamos ejercicios, series, biseries y notas automáticamente.
                </p>

                <button
                  type="button"
                  onClick={handlePasteFromClipboard}
                  className="w-full rounded-2xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 py-3 px-4 text-xs font-black text-emerald-100 inline-flex items-center justify-center gap-2 bh-press cursor-pointer"
                >
                  <ClipboardPaste className="h-4 w-4 shrink-0" />
                  <span>Pegar del portapapeles</span>
                </button>

                {clipboardTip && (
                  <p className="text-[11px] font-medium text-amber-200 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-2">
                    {clipboardTip}
                  </p>
                )}

                <textarea
                  rows={8}
                  value={String(templateModalState.importRawText || '')}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTemplateModalState((prev) =>
                      prev ? { ...prev, importRawText: val, importError: '' } : prev
                    );
                  }}
                  placeholder={`Ejemplo:\nPierna y Glúteo\n- Sentadilla Smith 4x10\n- Extensión de pierna + Aductor 4x12\n- Hip thrust 4x10-12`}
                  className="w-full rounded-2xl border border-white/12 bg-white/[0.04] px-3.5 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none resize-none leading-relaxed"
                />

                {importErr && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-amber-500/45 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200"
                  >
                    {importErr}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => runTextAnalysis()}
                  className="w-full bh-cta-skin bh-press rounded-2xl py-3.5 px-4 text-sm font-black text-white inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>Detectar ejercicios</span>
                </button>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-emerald-300">
                    ✓ {effectiveApprovedCount} ejercicio(s) listos
                    {isMultiBlockImport ? ` en ${parsedBlocksRaw.length} días` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setTemplateModalState((prev) =>
                        prev ? { ...prev, importBlocks: null, importError: '' } : prev
                      )
                    }
                    className="text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Editar texto
                  </button>
                </div>

                {parsedBlocksRaw.length >= 2 && (
                  <div className="space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] font-bold text-zinc-200">
                        Detectamos {parsedBlocksRaw.length} días completos ({effectiveApprovedCount} ej.):
                      </span>
                      {onSaveMultipleTemplates && (
                        <button
                          type="button"
                          disabled={isSavingTemplate || effectivePendingAmbiguousCount > 0}
                          onClick={async () => {
                            await onSaveMultipleTemplates(
                              parsedBlocksRaw,
                              parsedNotesRaw,
                              mapRowToTemplateExercise,
                              {
                                applyToWeek: false,
                                programTitle:
                                  String(templateModalState.name || '').trim() ||
                                  `Programa (${parsedBlocksRaw.length} días)`,
                              }
                            );
                            setSubView('main');
                          }}
                          className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer disabled:opacity-40"
                        >
                          {isSavingTemplate ? 'Guardando...' : `Guardar los ${parsedBlocksRaw.length} días`}
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setTemplateModalState((prev) =>
                            prev ? { ...prev, importSelectedBlockId: '__ALL__' } : prev
                          )
                        }
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                          selectedBlockId === '__ALL__'
                            ? 'bg-white text-black border-white'
                            : 'border-white/12 bg-white/[0.04] text-zinc-300'
                        }`}
                      >
                        Todos ({parsedBlocksRaw.length})
                      </button>
                      {parsedBlocksRaw.map((blk, bIdx) => (
                        <button
                          key={blk.id}
                          type="button"
                          onClick={() =>
                            setTemplateModalState((prev) =>
                              prev
                                ? { ...prev, importSelectedBlockId: blk.id }
                                : prev
                            )
                          }
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                            selectedBlockId === blk.id
                              ? 'bg-white text-black border-white'
                              : 'border-white/12 bg-white/[0.04] text-zinc-300'
                          }`}
                        >
                          D{bIdx + 1}: {blk.title} ({blk.items?.length || 0})
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {parsedNotesRaw.length > 0 && (
                  <div className="rounded-2xl border border-amber-400/25 bg-amber-500/[0.06] p-3 space-y-1">
                    <div className="text-[11px] font-black text-amber-200">
                      Notas detectadas ({parsedNotesRaw.length})
                    </div>
                    {parsedNotesRaw.map((noteLine, nIdx) => (
                      <div key={`imp-note-${nIdx}`} className="text-[11px] text-zinc-200">
                        • {noteLine}
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  {parsedRows.map((row) => {
                    const isAmb =
                      row.status === 'ambiguous' && (!row.selectedChoice || row.choiceMode === 'pending');
                    return (
                      <div
                        key={row.lineId}
                        className={`rounded-2xl border p-3 space-y-2 ${
                          isAmb
                            ? 'border-amber-400/50 bg-amber-500/[0.07]'
                            : 'border-white/10 bg-white/[0.03]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(row.included)}
                              onChange={(e) =>
                                updateParsedRow(row.lineId, { included: e.target.checked })
                              }
                              className="mt-1 h-4 w-4 accent-emerald-500 shrink-0"
                            />
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {row.groupLabel && (
                                  <span className="rounded bg-white text-black px-1.5 py-0.5 font-mono text-[9px] font-black">
                                    {row.groupLabel}
                                  </span>
                                )}
                                <span className="text-[10px] text-zinc-400 truncate">
                                  &ldquo;{row.rawName}&rdquo;
                                </span>
                              </div>
                              <div className="text-xs font-black text-white leading-snug">
                                {row.choiceMode === 'custom'
                                  ? `${row.rawName} (Personalizado)`
                                  : row.selectedChoice?.name || 'Elige la opción correcta'}
                              </div>
                              <div className="text-[11px] text-zinc-400 bh-tabular">
                                {row.series} × {row.reps}
                              </div>
                              {row.techNote && (
                                <div className="rounded-lg border border-sky-400/25 bg-sky-500/10 px-2 py-1 text-[10px] text-sky-200 mt-1">
                                  <span className="font-bold uppercase text-sky-300">Nota técnica: </span>
                                  <span>{row.techNote}</span>
                                </div>
                              )}
                            </div>
                          </label>
                        </div>

                        {row.included &&
                          row.choiceMode !== 'custom' &&
                          (isAmb || row.status !== 'exact') &&
                          Array.isArray(row.suggestions) &&
                          row.suggestions.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pl-6">
                            {(row.topSuggestions || row.suggestions).slice(0, 3).map((sug) => (
                              <button
                                key={sug.id || sug.name}
                                type="button"
                                onClick={() =>
                                  updateParsedRow(row.lineId, {
                                    choiceMode: 'catalog',
                                    selectedChoice: sug,
                                  })
                                }
                                className={`rounded-xl border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                                  row.selectedChoice?.name === sug.name
                                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                                    : 'border-white/15 bg-white/[0.06] hover:bg-white/[0.14] text-white'
                                }`}
                              >
                                {sug.name}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() =>
                                updateParsedRow(row.lineId, {
                                  choiceMode: 'custom',
                                  selectedChoice: {
                                    name: row.rawName,
                                    muscle_group: 'General',
                                    equipment_type: 'Personalizado',
                                  },
                                })
                              }
                              className="rounded-xl border border-dashed border-white/25 px-2.5 py-1 text-[11px] font-bold text-zinc-300 cursor-pointer"
                            >
                              Usar &ldquo;{row.rawName}&rdquo;
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Footer fijo iOS */}
          {parsedBlocksRaw && (
            <div className="px-4 pt-3 pb-1 border-t border-white/[0.08] bg-[#060609] shrink-0 space-y-2">
              {effectivePendingAmbiguousCount > 0 && (
                <div className="text-center text-[11px] font-bold text-amber-300">
                  Elige una opción en {effectivePendingAmbiguousCount} ejercicio(s) marcado(s)
                </div>
              )}
              <button
                type="button"
                disabled={effectiveApprovedCount === 0 || effectivePendingAmbiguousCount > 0}
                onClick={handleUseParsedRoutine}
                className="w-full bh-cta-skin rounded-2xl py-3.5 px-4 text-sm font-black text-white disabled:opacity-40 bh-press cursor-pointer"
              >
                {isMultiBlockImport
                  ? `Cargar los ${parsedBlocksRaw.length} días (${effectiveApprovedCount} ej.)`
                  : `Usar esta rutina (${effectiveApprovedCount})`}
              </button>
            </div>
          )}
        </div>
      </div>
    );

    return typeof document !== 'undefined' ? createPortal(importNode, document.body) : importNode;
  }

  // ==================== PANTALLA PRINCIPAL ÚNICA: TU RUTINA ====================
  const balanceReport = selectedCount > 0 ? analyzeRoutineBalance(selectedExercisesList) : null;
  const creatorSupersetMeta = resolveSupersetSequenceMeta(selectedExercisesList);
  const includeWS = templateModalState.includeWarmupStretch !== false;

  const creatorRenderUnits = [];
  selectedExercisesList.forEach((selEx, idx) => {
    const ssInfo = creatorSupersetMeta[idx] || null;
    const prevUnit = creatorRenderUnits[creatorRenderUnits.length - 1];
    if (ssInfo && prevUnit && prevUnit.supersetGroup && prevUnit.supersetGroup === ssInfo.group) {
      prevUnit.items.push({ selEx, idx, ssInfo });
    } else {
      creatorRenderUnits.push({
        supersetGroup: ssInfo ? ssInfo.group : null,
        supersetLabel: ssInfo ? ssInfo.label : null,
        items: [{ selEx, idx, ssInfo }],
      });
    }
  });

  const renderExerciseCard = (selEx, idx, ssInfo) => {
    const numLabel = String(idx + 1).padStart(2, '0');
    const nextEx = idx < selectedCount - 1 ? selectedExercisesList[idx + 1] : null;
    const isLinkedWithNext = Boolean(
      selEx?.supersetGroup &&
        nextEx?.supersetGroup &&
        String(selEx.supersetGroup) === String(nextEx.supersetGroup)
    );
    const exRestSecs = Math.max(
      15,
      Math.min(300, Number(selEx.restSeconds ?? selEx.descansoSeg ?? selEx.rest_seconds) || 90)
    );

    const setExRest = (val) => {
      const clamped = Math.max(15, Math.min(300, Math.round(val)));
      setTemplateModalState((prev) => {
        if (!prev) return prev;
        const nextEx = prev.exercises.map((it, i) =>
          i === idx ? { ...it, restSeconds: clamped, descansoSeg: clamped } : it
        );
        return syncExercisesWithProgramDays(prev, nextEx);
      });
    };

    const techCardKey = String(selEx.uid || `sel-${idx}`);
    const techMeta = inferExerciseTechniqueMeta(selEx);
    const isTechExpanded =
      expandedTechByUid[techCardKey] !== undefined
        ? Boolean(expandedTechByUid[techCardKey])
        : Boolean(techMeta.hasDynamicKeywords);

    const updateExerciseField = (patchOrFn) => {
      setTemplateModalState((prev) => {
        if (!prev) return prev;
        const nextEx = prev.exercises.map((it, i) => {
          if (i !== idx) return it;
          const patch = typeof patchOrFn === 'function' ? patchOrFn(it) : patchOrFn;
          return { ...it, ...patch };
        });
        return syncExercisesWithProgramDays(prev, nextEx);
      });
    };

    return (
      <div key={techCardKey} className="space-y-1.5">
        <div
          className={`bh-glass rounded-2xl p-4 space-y-3 ${
            ssInfo ? 'border-l-2 border-l-[var(--bh-accent)]' : ''
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <span className="h-7 w-7 rounded-xl bg-white/[0.08] border border-white/10 font-mono text-[11px] font-black text-white flex items-center justify-center shrink-0 bh-tabular">
                {ssInfo
                  ? ssInfo.position === 1
                    ? 'A'
                    : ssInfo.position === 2
                    ? 'B'
                    : 'C'
                  : numLabel}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white leading-snug line-clamp-2">
                  {selEx.name || selEx.ejercicio}
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5">
                  {selEx.muscle_group || 'General'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={idx === 0}
                aria-label="Subir ejercicio"
                onClick={() =>
                  setTemplateModalState((prev) => {
                    if (!prev || idx === 0) return prev;
                    const copy = [...prev.exercises];
                    [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                    return syncExercisesWithProgramDays(prev, normalizeSupersetGroups(copy));
                  })
                }
                className="h-8 w-8 rounded-xl border border-white/10 bg-white/[0.04] flex items-center justify-center text-zinc-300 hover:text-white disabled:opacity-30 bh-press cursor-pointer"
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={idx === selectedCount - 1}
                aria-label="Bajar ejercicio"
                onClick={() =>
                  setTemplateModalState((prev) => {
                    if (!prev || idx >= prev.exercises.length - 1) return prev;
                    const copy = [...prev.exercises];
                    [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                    return syncExercisesWithProgramDays(prev, normalizeSupersetGroups(copy));
                  })
                }
                className="h-8 w-8 rounded-xl border border-white/10 bg-white/[0.04] flex items-center justify-center text-zinc-300 hover:text-white disabled:opacity-30 bh-press cursor-pointer"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Quitar ${selEx.name || selEx.ejercicio}`}
                onClick={() =>
                  setTemplateModalState((prev) =>
                    prev
                      ? syncExercisesWithProgramDays(
                          prev,
                          normalizeSupersetGroups(prev.exercises.filter((_, i) => i !== idx))
                        )
                      : prev
                  )
                }
                className="h-8 w-8 rounded-xl border border-red-500/25 bg-red-500/10 flex items-center justify-center text-red-300 hover:bg-red-500/20 bh-press cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Series y Reps limpios */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2 flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold text-zinc-400">Series</span>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Restar serie"
                  onClick={() =>
                    updateExerciseField((it) => ({
                      series: Math.max(1, (Number(it.series) || 4) - 1),
                    }))
                  }
                  className="h-7 w-7 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-sm font-black text-white flex items-center justify-center bh-press cursor-pointer"
                >
                  −
                </button>
                <span className="w-5 text-center font-mono text-sm font-black text-white bh-tabular">
                  {Number(selEx.series) || 4}
                </span>
                <button
                  type="button"
                  aria-label="Sumar serie"
                  onClick={() =>
                    updateExerciseField((it) => ({
                      series: Math.min(10, (Number(it.series) || 4) + 1),
                    }))
                  }
                  className="h-7 w-7 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-sm font-black text-white flex items-center justify-center bh-press cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2 flex items-center justify-between gap-1.5">
              <span className="text-[11px] font-bold text-zinc-400 shrink-0">Reps</span>
              <input
                type="text"
                value={selEx.reps ?? ''}
                placeholder="10-12"
                onChange={(e) => {
                  const val = e.target.value;
                  updateExerciseField({ reps: val });
                }}
                onBlur={(e) => {
                  if (!String(e.target.value || '').trim()) {
                    updateExerciseField({ reps: '10-12' });
                  }
                }}
                className="w-24 sm:w-28 rounded-lg border border-white/12 bg-black/40 px-2 py-1 text-center font-mono text-xs font-black text-white bh-tabular focus:border-white/35 focus:outline-none"
              />
            </div>
          </div>

          {/* Descanso rápido */}
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
            <span className="text-[11px] font-bold text-zinc-400">
              Descanso <strong className="font-mono text-white">{formatRestMmSs(exRestSecs)}</strong>
            </span>
            <div className="flex items-center gap-1">
              {[60, 90, 120].map((sec) => (
                <button
                  key={`r-${sec}`}
                  type="button"
                  onClick={() => setExRest(sec)}
                  className={`rounded-lg border px-2 py-1 text-[10px] font-bold bh-tabular cursor-pointer ${
                    exRestSecs === sec
                      ? 'bg-white text-black border-white font-black'
                      : 'border-white/10 bg-white/[0.04] text-zinc-300'
                  }`}
                >
                  {sec}s
                </button>
              ))}
              <button
                type="button"
                onClick={() => setExRest(exRestSecs + 30)}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] font-bold text-zinc-300 cursor-pointer"
              >
                +30s
              </button>
            </div>
          </div>

          {/* + Dinámica / Técnica avanzada */}
          <div className="pt-1 border-t border-white/[0.06] space-y-2">
            <button
              type="button"
              onClick={() =>
                setExpandedTechByUid((prev) => ({
                  ...prev,
                  [techCardKey]: !isTechExpanded,
                }))
              }
              className={`w-full rounded-xl border px-3 py-1.5 text-[11px] font-bold flex items-center justify-between gap-2 transition cursor-pointer ${
                techMeta.type !== 'normal' || techMeta.note
                  ? 'border-amber-500/35 bg-amber-500/[0.08] text-amber-200'
                  : 'border-white/[0.08] bg-white/[0.02] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span className="truncate">
                {techMeta.type !== 'normal'
                  ? `⚡ ${techMeta.shortLabel}${techMeta.note ? ` · ${techMeta.note}` : ''}`
                  : techMeta.note
                  ? `📝 ${techMeta.note}`
                  : '+ Dinámica / Técnica'}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                  isTechExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isTechExpanded && (
              <div className="rounded-xl border border-white/[0.08] bg-[#0B0B10] p-2.5 space-y-2.5 animate-bh-pop">
                <div className="flex flex-wrap gap-1.5">
                  {EXERCISE_TECHNIQUE_TYPES.map((tOpt) => {
                    const activeType = techMeta.type === tOpt.id;
                    return (
                      <button
                        key={tOpt.id}
                        type="button"
                        onClick={() =>
                          updateExerciseField({
                            techniqueType: tOpt.id,
                            dropset: tOpt.id === 'dropset',
                          })
                        }
                        className={`rounded-full border px-2.5 py-1 text-[10px] font-bold transition cursor-pointer ${
                          activeType
                            ? 'border-[#EF4444] bg-[#DC2626] text-white'
                            : 'border-white/[0.08] bg-white/[0.04] text-zinc-300 hover:text-white'
                        }`}
                      >
                        {tOpt.label}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Indicación de serie / dinámica
                  </label>
                  <input
                    type="text"
                    value={selEx.techniqueNote ?? selEx.techNote ?? selEx.notas ?? ''}
                    placeholder="Ej. 8 reps + 8s aguantando arriba"
                    onChange={(e) => {
                      const val = e.target.value;
                      updateExerciseField({
                        techniqueNote: val,
                        techNote: val,
                        notas: val,
                        notes: val,
                      });
                    }}
                    className="w-full rounded-xl border border-white/12 bg-black/50 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-red-500/50 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {TECHNIQUE_QUICK_CHIPS.map((qChip) => (
                    <button
                      key={qChip.label}
                      type="button"
                      onClick={() => {
                        const currNote = String(
                          selEx.techniqueNote ?? selEx.techNote ?? ''
                        ).trim();
                        const nextNote =
                          currNote && currNote.toLowerCase() !== qChip.label.toLowerCase()
                            ? `${currNote} · ${qChip.label}`
                            : qChip.label;
                        updateExerciseField({
                          techniqueType:
                            qChip.type !== 'normal'
                              ? qChip.type
                              : techMeta.type || 'normal',
                          techniqueNote: nextNote,
                          techNote: nextNote,
                          notas: nextNote,
                          notes: nextNote,
                          dropset:
                            qChip.type === 'dropset' || techMeta.type === 'dropset',
                        });
                      }}
                      className="rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.1] px-2 py-1 text-[10px] font-semibold text-zinc-200 cursor-pointer transition"
                    >
                      + {qChip.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {idx < selectedCount - 1 && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() =>
                setTemplateModalState((prev) =>
                  prev
                    ? syncExercisesWithProgramDays(
                        prev,
                        toggleLinkNextSuperset(prev.exercises, idx)
                      )
                    : prev
                )
              }
              className={`rounded-full border px-3 py-1 text-[11px] font-bold bh-press cursor-pointer ${
                isLinkedWithNext
                  ? 'bg-[rgba(var(--bh-accent-rgb),0.2)] border-[rgba(var(--bh-accent-rgb),0.5)] text-white'
                  : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'
              }`}
            >
              {isLinkedWithNext
                ? `Separar ${ssInfo?.label === 'TRISERIE' ? 'triserie' : 'biserie'} ${
                    ssInfo?.group || selEx.supersetGroup
                  }`
                : '🔗 Unir en Biserie (A | B)'}
            </button>
          </div>
        )}
      </div>
    );
  };

  const programDaysList = Array.isArray(templateModalState.programDays)
    ? templateModalState.programDays
    : [];
  const isMultiDayProgramMode = programDaysList.length >= 2;
  const activeProgramDayIdx = isMultiDayProgramMode
    ? Math.max(
        0,
        Math.min(Number(templateModalState.activeProgramDayIdx) || 0, programDaysList.length - 1)
      )
    : 0;
  const totalProgramExercisesCount = isMultiDayProgramMode
    ? programDaysList.reduce(
        (sum, d) => sum + (Array.isArray(d?.exercises) ? d.exercises.length : 0),
        0
      )
    : selectedCount;
  const canSaveModalNow = isMultiDayProgramMode
    ? String(templateModalState.name || '').trim().length > 0 &&
      totalProgramExercisesCount > 0 &&
      !isSavingTemplate
    : canSaveTpl;

  const mainNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Creador de rutina"
      onClick={() => !isSavingTemplate && setTemplateModalState(null)}
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ paddingTop: 'max(0px, env(safe-area-inset-top, 0px))' }}
        className="w-full max-w-md h-[94dvh] max-h-[94dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-[#07070A] border-t sm:border border-white/15 text-white shadow-2xl overflow-hidden animate-[bhFadeUp_0.28s_cubic-bezier(0.16,1,0.3,1)]"
      >
        {/* Header limpio */}
        <div className="px-4 pt-4 pb-3.5 space-y-3 border-b border-white/[0.08] bg-[#0A0B10] shrink-0">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-black tracking-tight text-white">
              {isMultiDayProgramMode
                ? `Programa semanal (${programDaysList.length} días)`
                : templateModalState.mode === 'edit'
                ? 'Editar rutina'
                : 'Nueva rutina'}
            </h2>
            <button
              type="button"
              disabled={isSavingTemplate}
              onClick={() => setTemplateModalState(null)}
              aria-label="Cerrar modal"
              className="h-9 w-9 rounded-full border border-white/15 bg-white/[0.06] flex items-center justify-center text-zinc-200 hover:bg-white/15 bh-press cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <input
            type="text"
            value={templateModalState.name || ''}
            placeholder={
              isMultiDayProgramMode
                ? 'Nombre del programa (ej. Hipertrofia 4 días)'
                : 'Nombre de tu rutina (ej. Espalda y Bíceps)'
            }
            onChange={(e) =>
              setTemplateModalState((prev) =>
                prev ? { ...prev, name: e.target.value } : prev
              )
            }
            className="w-full text-sm sm:text-base font-semibold bg-white/[0.05] border border-white/12 rounded-2xl px-4 py-3 text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
          />

          {isMultiDayProgramMode ? (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              {programDaysList.map((pDay, pIdx) => {
                const isDayActive = pIdx === activeProgramDayIdx;
                return (
                  <button
                    key={pDay.id || `pday-${pIdx}`}
                    type="button"
                    onClick={() =>
                      setTemplateModalState((prev) => {
                        if (!prev || !Array.isArray(prev.programDays)) return prev;
                        const targetDay = prev.programDays[pIdx];
                        return {
                          ...prev,
                          activeProgramDayIdx: pIdx,
                          exercises: Array.isArray(targetDay?.exercises) ? targetDay.exercises : [],
                        };
                      })
                    }
                    className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                      isDayActive
                        ? 'border-[#EF4444] bg-[#DC2626] text-white'
                        : 'border-white/12 bg-white/[0.04] text-zinc-300 hover:text-white'
                    }`}
                  >
                    D{pIdx + 1}: {pDay.name} ({pDay.exercises?.length || 0})
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              {NAME_SUGGESTION_CHIPS.map((chip) => {
                const activeChip =
                  String(templateModalState.name || '').trim().toLowerCase() === chip.toLowerCase();
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() =>
                      setTemplateModalState((prev) => (prev ? { ...prev, name: chip } : prev))
                    }
                    className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold bh-press cursor-pointer ${
                      activeChip
                        ? 'bg-white text-black border-white'
                        : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Cuerpo */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
          {selectedCount === 0 ? (
            <div className="min-h-[260px] flex flex-col items-center justify-center text-center px-4 py-8 space-y-5">
              <div className="h-14 w-14 rounded-2xl border border-white/12 bg-white/[0.04] flex items-center justify-center">
                <Dumbbell className="h-7 w-7 text-zinc-200" />
              </div>
              <div className="space-y-1">
                <div className="text-base font-black text-white">Arma tu rutina en segundos</div>
                <p className="text-xs text-zinc-400 max-w-[260px] mx-auto leading-relaxed">
                  Elige los ejercicios del catálogo o pega una lista que te mandó tu coach por WhatsApp.
                </p>
              </div>
              <div className="w-full space-y-2.5">
                <button
                  type="button"
                  onClick={() => setSubView('selector')}
                  className="w-full bh-cta-skin rounded-2xl py-3.5 px-4 text-sm font-black text-white inline-flex items-center justify-center gap-2 bh-press cursor-pointer shadow-lg"
                >
                  <Plus className="h-4 w-4 stroke-[2.75]" />
                  <span>+ Elegir ejercicios</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubView('import')}
                  className="w-full rounded-2xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] py-3 px-4 text-xs font-bold text-zinc-100 inline-flex items-center justify-center gap-2 bh-press cursor-pointer"
                >
                  <ClipboardPaste className="h-4 w-4 text-emerald-400" />
                  <span>Pegar rutina de WhatsApp</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Botón rápido arriba / abajo para agregar más */}
              <div className="grid grid-cols-1 gap-2.5">
                {creatorRenderUnits.map((unit, uIdx) => {
                  if (unit.items.length >= 2 && unit.supersetGroup) {
                    const lettersStr = unit.items
                      .map((_, pI) => (pI === 0 ? 'A' : pI === 1 ? 'B' : 'C'))
                      .join(' | ');
                    return (
                      <div
                        key={`unit-ss-${unit.supersetGroup}-${uIdx}`}
                        className="rounded-3xl border border-white/10 border-l-4 border-l-[var(--bh-accent)] bg-white/[0.02] p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 px-1">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[rgba(var(--bh-accent-rgb),0.22)] border border-[rgba(var(--bh-accent-rgb),0.5)] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                            ⚡ {unit.supersetLabel || 'BISERIE'} · {lettersStr}
                          </span>
                          <span className="text-[10px] text-zinc-400">Alternados sin descanso</span>
                        </div>
                        {unit.items.map(({ selEx, idx, ssInfo }) =>
                          renderExerciseCard(selEx, idx, ssInfo)
                        )}
                      </div>
                    );
                  }
                  return unit.items.map(({ selEx, idx, ssInfo }) =>
                    renderExerciseCard(selEx, idx, ssInfo)
                  );
                })}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSubView('selector')}
                  className="flex-1 rounded-2xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] py-3 px-3 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 bh-press cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Agregar más ejercicios</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubView('import')}
                  className="rounded-2xl border border-white/12 bg-white/[0.04] hover:bg-white/[0.08] py-3 px-3 text-xs font-bold text-zinc-300 inline-flex items-center justify-center gap-1 bh-press cursor-pointer"
                >
                  <ClipboardPaste className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Pegar</span>
                </button>
              </div>

              {balanceReport && (
                <div
                  className={`rounded-2xl border p-3 space-y-2 ${
                    balanceReport.status === 'ok'
                      ? 'border-emerald-500/30 bg-emerald-500/10'
                      : 'border-amber-500/30 bg-amber-500/10'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setBalanceExpanded((v) => !v)}
                    className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <span
                      className={`text-xs font-black ${
                        balanceReport.status === 'ok' ? 'text-emerald-200' : 'text-amber-200'
                      }`}
                    >
                      {balanceReport.status === 'ok'
                        ? '✓ Balance muscular óptimo'
                        : `⚠ Revisar balance (${balanceReport.alerts.length})`}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-zinc-300 bh-tabular">
                      {balanceReport.totalSets} series
                    </span>
                  </button>
                  {balanceExpanded && (
                    <ul className="space-y-1 text-[11px] text-zinc-200">
                      {(balanceReport.status === 'ok' ? balanceReport.tips : balanceReport.alerts).map(
                        (msg, mIdx) => (
                          <li key={`bal-${mIdx}`}>• {msg}</li>
                        )
                      )}
                    </ul>
                  )}
                </div>
              )}

              <div className="bh-glass rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-200">
                  Incluir calentamiento y estiramiento
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={includeWS}
                  onClick={() =>
                    setTemplateModalState((prev) =>
                      prev ? { ...prev, includeWarmupStretch: !(prev.includeWarmupStretch !== false) } : prev
                    )
                  }
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                    includeWS ? 'bg-emerald-500' : 'bg-zinc-700'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      includeWS ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </>
          )}
        </div>

        {/* Footer fijo inferior */}
        <div className="px-4 pt-3 pb-[max(env(safe-area-inset-bottom),1rem)] border-t border-white/[0.08] bg-[#0A0B10] space-y-2.5 shrink-0">
          {!templateModalState.assignToWeekDayKey && (
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] p-1">
              {[
                { val: false, label: 'Guardar en Programas Semanales' },
                { val: true, label: 'Guardar y aplicar a Mi Semana' },
              ].map((opt) => {
                const isSelected = Boolean(templateModalState.applyToWeekOnSave) === opt.val;
                return (
                  <button
                    key={String(opt.val)}
                    type="button"
                    onClick={() =>
                      setTemplateModalState((prev) =>
                        prev ? { ...prev, applyToWeekOnSave: opt.val } : prev
                      )
                    }
                    className={`rounded-lg px-2 py-1.5 text-[10px] font-bold transition cursor-pointer leading-tight ${
                      isSelected
                        ? 'bg-[#DC2626] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}
          {selectedCount > 0 && (
            <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-400 px-1 bh-tabular">
              <span>
                {isMultiDayProgramMode
                  ? `${programDaysList.length} días · ${totalProgramExercisesCount} ejercicios totales`
                  : `Programa (${selectedCount} ${selectedCount === 1 ? 'ejercicio' : 'ejercicios'})`}
              </span>
              <span>~{estimatedRoutineMins} min este día</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isSavingTemplate}
              onClick={() => setTemplateModalState(null)}
              className="rounded-2xl border border-white/15 bg-white/[0.05] py-3 text-xs font-bold text-zinc-300 hover:text-white bh-press cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!canSaveModalNow}
              onClick={() => {
                setTemplateModalState((prev) =>
                  prev
                    ? {
                        ...prev,
                        programGroupId: prev.programGroupId || `prog-${Date.now()}`,
                        isWeeklyProgram: true,
                      }
                    : prev
                );
                onSaveTemplate();
              }}
              className="rounded-2xl bg-white text-black hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed py-3 text-xs font-black bh-press cursor-pointer shadow-[0_0_20px_rgba(255,255,255,0.16)]"
            >
              {isSavingTemplate
                ? 'Guardando...'
                : isMultiDayProgramMode
                ? templateModalState.applyToWeekOnSave
                  ? `Guardar y aplicar (${programDaysList.length}d)`
                  : `Guardar programa (${programDaysList.length}d)`
                : templateModalState.applyToWeekOnSave
                ? 'Guardar y aplicar (1d)'
                : 'Guardar programa (1d)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(mainNode, document.body) : mainNode;
}
