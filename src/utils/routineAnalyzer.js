function normAnalyzerText(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getExSearchHay(ex) {
  return normAnalyzerText(
    `${ex?.name || ex?.ejercicio || ex?.exercise_name || ''} ${ex?.muscle_group || ex?.grupoMuscular || ex?.muscle || ex?.musculo || ''}`
  );
}

/**
 * Analiza de forma determinística el balance de ángulos, grupos musculares y volumen
 * de una lista de ejercicios seleccionados en una sesión.
 */
export function analyzeRoutineBalance(exercises = []) {
  const list = Array.isArray(exercises) ? exercises.filter(Boolean) : [];
  if (list.length === 0) {
    return {
      status: 'warn',
      totalSets: 0,
      alerts: ['Agrega ejercicios para analizar el balance de tu rutina.'],
      tips: [],
    };
  }

  let totalSets = 0;

  let chestCount = 0;
  let chestUpper = false;
  let chestMidLow = false;

  let backCount = 0;
  let backVertical = false;
  let backHorizontal = false;

  let quadSets = 0;
  let posteriorLegSets = 0;

  let pressCount = 0;
  let hasLateralOrRearDelt = false;

  list.forEach((ex) => {
    const sets = Math.max(1, Number(ex?.series ?? ex?.sets ?? 4) || 4);
    totalSets += sets;

    const hay = getExSearchHay(ex);
    const muscle = normAnalyzerText(ex?.muscle_group || ex?.grupoMuscular || ex?.muscle || ex?.musculo || '');

    // Pecho
    if (/pecho|pector|banca|chest|peck deck|aperturas|cruces|lagartijas|flexiones/.test(hay)) {
      chestCount += 1;
      if (/inclinad|pecho superior|poleas bajas/.test(hay)) {
        chestUpper = true;
      }
      if (/plano|banca|fondos|declinad|cruce|peck deck|pec deck|mariposa|aperturas|convergente|lagartijas|flexiones/.test(hay)) {
        chestMidLow = true;
      }
    }

    // Espalda
    if (/espalda|dorsal|jalon|dominada|lat pulldown|remo|pull over|pullover|hiperextension/.test(hay)) {
      backCount += 1;
      if (/jalon|dominada|lat pulldown|chin up|pull up/.test(hay)) {
        backVertical = true;
      }
      if (/remo|row|pull over|pullover|serrucho/.test(hay)) {
        backHorizontal = true;
      }
    }

    // Pierna: cuádriceps vs femoral/glúteo
    const isQuad = /cuadricep|sentadilla|prensa|hack|pendulo|extension de pierna|extension de cuadricep|desplante|goblet|sissy/.test(
      hay
    );
    const isPostLeg = /femoral|isquio|gluteo|hip thrust|empuje de cadera|puente|peso muerto|rdl|patada|abduccion|bulgara|pull through/.test(
      hay
    );
    if (isQuad && isPostLeg) {
      quadSets += sets * 0.5;
      posteriorLegSets += sets * 0.5;
    } else if (isQuad || muscle.includes('cuadricep')) {
      quadSets += sets;
    } else if (isPostLeg || muscle.includes('femoral') || muscle.includes('glute')) {
      posteriorLegSets += sets;
    }

    // Hombro & Presses
    if (/press/.test(hay) && !/prensa|leg press|press frances/.test(hay)) {
      pressCount += 1;
    }
    if (/elevaciones laterales|vuelos laterales|lateral raise|face pull|pajaros|deltoide posterior|reverse fly/.test(hay)) {
      hasLateralOrRearDelt = true;
    }
  });

  const alerts = [];

  if (chestCount > 0) {
    if (chestUpper && !chestMidLow) {
      alerts.push('Pecho: solo tienes ángulo superior (inclinado); agrega press plano, aperturas o cruces.');
    } else if (chestMidLow && !chestUpper) {
      alerts.push('Pecho: falta ángulo superior; considera incluir un press inclinado para pecho alto.');
    }
  }

  if (backCount > 0) {
    if (backVertical && !backHorizontal) {
      alerts.push('Espalda: tienes tracción vertical (jalón/dominadas), falta tracción horizontal (remo).');
    } else if (backHorizontal && !backVertical) {
      alerts.push('Espalda: tienes remo horizontal, agrega tracción vertical (jalón al pecho o dominadas).');
    }
  }

  if (quadSets > 0 || posteriorLegSets > 0) {
    if (quadSets >= 6 && posteriorLegSets === 0) {
      alerts.push('Pierna: mucho foco en cuádriceps sin trabajo directo de femoral/glúteo.');
    } else if (posteriorLegSets >= 6 && quadSets === 0) {
      alerts.push('Pierna: predomina femoral/glúteo sin patrón de rodilla/cuádriceps (sentadilla, prensa o extensión).');
    } else if (quadSets > 0 && posteriorLegSets > 0) {
      if (quadSets > posteriorLegSets * 2.2) {
        alerts.push('Pierna: volumen muy cargado a cuádriceps frente a femoral/glúteo.');
      } else if (posteriorLegSets > quadSets * 2.5) {
        alerts.push('Pierna: volumen muy cargado a cadena posterior frente a cuádriceps.');
      }
    }
  }

  if (pressCount >= 2 && !hasLateralOrRearDelt) {
    alerts.push('Hombro: hay varios presses; falta deltoide lateral o posterior (elevaciones laterales o face pull).');
  }

  if (totalSets < 9) {
    alerts.push(`Volumen bajo (${totalSets} series): se recomiendan entre 10 y 24 series por sesión.`);
  } else if (totalSets > 26) {
    alerts.push(`Volumen alto (${totalSets} series en una sesión): vigila la fatiga o reduce 1 serie por ejercicio.`);
  }

  if (alerts.length === 0) {
    return {
      status: 'ok',
      totalSets,
      alerts: [],
      tips: ['Rutina bien balanceada en ángulos y volumen'],
    };
  }

  return {
    status: 'warn',
    totalSets,
    alerts,
    tips: [],
  };
}

/**
 * Genera calentamiento (3–5 min) y estiramiento post-entreno adaptado a los músculos de la sesión.
 */
export function buildSmartWarmupAndStretch(exercises = []) {
  const list = Array.isArray(exercises) ? exercises.filter(Boolean) : [];
  const allHay = list.map(getExSearchHay).join(' ');

  const hasUpper = /pecho|espalda|hombro|bicep|tricep|press|jalon|remo|curl|fondo|dominada|elevacion/.test(
    allHay
  );
  const hasLower = /pierna|cuadricep|femoral|gluteo|pantorrilla|sentadilla|prensa|hip thrust|peso muerto|rdl|desplante|zancada|abduccion|patada/.test(
    allHay
  );

  let focusType = 'full_body';
  if (hasLower && !hasUpper) focusType = 'lower';
  else if (hasUpper && !hasLower) focusType = 'upper';

  if (focusType === 'lower') {
    return {
      focusType,
      warmup: [
        { title: 'Cardio articular suave', duration: '3 min', detail: 'Bici estática o elíptica a ritmo cómodo para elevar temperatura.' },
        { title: 'Movilidad de cadera y tobillo', duration: '1–2 min', detail: 'Rotaciones de cadera (90/90) y balanceos de tobillo sin rebote.' },
        { title: 'Activación de glúteo y core', duration: '2 series', detail: '12 sentadillas al aire lentas + 12 puentes de glúteo sin carga.' },
      ],
      stretch: [
        { title: 'Estiramiento de cuádriceps y psoas', duration: '30–40s c/lado', detail: 'Zancada baja suavizando el flexor de cadera sin arquear lumbar.' },
        { title: 'Cadena posterior (femoral)', duration: '30–40s c/lado', detail: 'Talón apoyado al frente con espalda neutra e inclinación suave.' },
        { title: 'Glúteo profundo (figura 4)', duration: '30–40s c/lado', detail: 'Sentado o acostado cruza tobillo sobre rodilla opuesta.' },
      ],
    };
  }

  if (focusType === 'upper') {
    return {
      focusType,
      warmup: [
        { title: 'Círculos y dislocaciones de hombro', duration: '1–2 min', detail: 'Con banda elástica o bastón, amplio rango sin dolor.' },
        { title: 'Activación escapular y manguito', duration: '1–2 min', detail: 'Rotaciones externas suaves y retracciones escapulares en polea ligera.' },
        { title: 'Series de aproximación', duration: '2 series', detail: 'Haz 10 reps al 40–50% del primer ejercicio antes de tus series efectivas.' },
      ],
      stretch: [
        { title: 'Apertura de pectoral en marco/rack', duration: '30–40s c/lado', detail: 'Antebrazo apoyado abriendo el pecho con respiración lenta.' },
        { title: 'Estiramiento de dorsales', duration: '30–40s', detail: 'Sujétate de un poste y deja caer la cadera atrás suavemente.' },
        { title: 'Hombro posterior y tríceps', duration: '25–30s c/lado', detail: 'Cruza brazo frente al pecho y luego lleva codo sobre la cabeza.' },
      ],
    };
  }

  return {
    focusType: 'full_body',
    warmup: [
      { title: 'Elevación térmica general', duration: '3 min', detail: 'Caminata rápida, remo suave o bici para activar circulación.' },
      { title: 'Movilidad hombro + cadera', duration: '2 min', detail: '10 círculos de brazo + 10 rotaciones de cadera por lado.' },
      { title: 'Activación global', duration: '1–2 min', detail: '10 sentadillas al aire + 8 flexiones ligeras controladas.' },
    ],
    stretch: [
      { title: 'Descompresión dorsal y pectoral', duration: '35s', detail: 'Cuelgue suave o estiramiento asistido abriendo caja torácica.' },
      { title: 'Flexores de cadera y femoral', duration: '30s c/lado', detail: 'Alterna zancada suave e inclinación con espalda recta.' },
      { title: 'Respiración diafragmática', duration: '1 min', detail: '3–5 inhalaciones profundas bajando pulsaciones antes de salir.' },
    ],
  };
}

/**
 * Calcula metadatos secuenciales de Biserie / Triserie a partir de `supersetGroup` en la lista de ejercicios.
 */
export function resolveSupersetSequenceMeta(exercises = []) {
  const list = Array.isArray(exercises) ? exercises : [];
  const groupsMap = new Map();

  list.forEach((ex, idx) => {
    const g = String(ex?.supersetGroup || '').trim().toUpperCase();
    if (!g) return;
    if (!groupsMap.has(g)) groupsMap.set(g, []);
    groupsMap.get(g).push(idx);
  });

  const metaByIdx = {};
  groupsMap.forEach((indices, group) => {
    if (indices.length < 2) return;
    const total = indices.length;
    const label = total >= 3 ? 'TRISERIE' : 'BISERIE';
    indices.forEach((exIdx, posIdx) => {
      const nextPos = (posIdx + 1) % total;
      metaByIdx[exIdx] = {
        group,
        label,
        position: posIdx + 1,
        total,
        indices,
        isFirstInGroup: posIdx === 0,
        isLastInGroup: posIdx === total - 1,
        companionIdx: indices[nextPos],
      };
    });
  });

  return metaByIdx;
}

const SUPERSET_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

/**
 * Normaliza etiquetas secuenciales ('A', 'B', 'C'...) y elimina grupos huérfanos de 1 solo ejercicio.
 */
export function normalizeSupersetGroups(exercises = []) {
  const list = Array.isArray(exercises) ? exercises.map((ex) => ({ ...ex })) : [];
  const counts = new Map();
  list.forEach((ex) => {
    const g = String(ex?.supersetGroup || '').trim().toUpperCase();
    if (g) counts.set(g, (counts.get(g) || 0) + 1);
  });

  const remap = new Map();
  let letterIdx = 0;

  return list.map((ex) => {
    const rawG = String(ex?.supersetGroup || '').trim().toUpperCase();
    if (!rawG || (counts.get(rawG) || 0) < 2) {
      const next = { ...ex };
      delete next.supersetGroup;
      return next;
    }
    if (!remap.has(rawG)) {
      remap.set(rawG, SUPERSET_LETTERS[letterIdx] || `S${letterIdx + 1}`);
      letterIdx += 1;
    }
    return {
      ...ex,
      supersetGroup: remap.get(rawG),
    };
  });
}

/**
 * Enlaza o desenlaza el ejercicio `idx` con `idx + 1` como Biserie o Triserie (máximo 3 por grupo).
 */
export function toggleLinkNextSuperset(exercises = [], idx = 0) {
  const list = normalizeSupersetGroups(exercises);
  if (idx < 0 || idx >= list.length - 1) return list;

  const currGroup = String(list[idx]?.supersetGroup || '').trim().toUpperCase();
  const nextGroup = String(list[idx + 1]?.supersetGroup || '').trim().toUpperCase();

  if (currGroup && currGroup === nextGroup) {
    // Cortar la unión entre idx e idx+1: si el grupo sigue hacia adelante (triserie), libera idx; si no, libera idx+1
    const afterGroup = String(list[idx + 2]?.supersetGroup || '').trim().toUpperCase();
    const removeIdx = afterGroup === currGroup ? idx : idx + 1;
    const nextList = list.map((item, i) => {
      if (i === removeIdx) {
        const copy = { ...item };
        delete copy.supersetGroup;
        return copy;
      }
      return item;
    });
    return normalizeSupersetGroups(nextList);
  }

  // Enlazar ambos
  let targetGroup = currGroup || nextGroup;
  if (currGroup && nextGroup && currGroup !== nextGroup) {
    targetGroup = currGroup;
  }
  if (!targetGroup) {
    targetGroup = 'TEMP_NEW';
  }

  // Contar miembros existentes si es un grupo existente para limitar a triserie (3)
  if (targetGroup !== 'TEMP_NEW') {
    const existingCount = list.filter((it) => it.supersetGroup === targetGroup).length;
    if (existingCount >= 3) {
      targetGroup = 'TEMP_NEW';
    }
  }

  const nextList = list.map((item, i) =>
    i === idx || i === idx + 1 ? { ...item, supersetGroup: targetGroup } : item
  );
  return normalizeSupersetGroups(nextList);
}
