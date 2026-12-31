import React, { useId } from 'react';
import { motion } from 'framer-motion';
import bodyFrontWebp from '../assets/portal/body-front.webp';
import bodyBackWebp from '../assets/portal/body-back.webp';

function resolveRankMetalPalette(tierId = 'unranked') {
  const id = String(tierId || 'unranked').toLowerCase();
  if (id.startsWith('diamond')) {
    return {
      key: 'diamond',
      c1: '#E9D5FF',
      c2: '#A855F7',
      c3: '#38BDF8',
      stroke: '#F3E8FF',
      glow: 'rgba(168, 85, 247, 0.72)',
      ranked: true,
    };
  }
  if (id.startsWith('platinum')) {
    return {
      key: 'platinum',
      c1: '#E0F2FE',
      c2: '#38BDF8',
      c3: '#0284C7',
      stroke: '#BAE6FD',
      glow: 'rgba(56, 189, 248, 0.68)',
      ranked: true,
    };
  }
  if (id.startsWith('gold')) {
    return {
      key: 'gold',
      c1: '#FEF08A',
      c2: '#FACC15',
      c3: '#B45309',
      stroke: '#FEF9C3',
      glow: 'rgba(250, 204, 21, 0.7)',
      ranked: true,
    };
  }
  if (id.startsWith('silver')) {
    return {
      key: 'silver',
      c1: '#F8FAFC',
      c2: '#CBD5E1',
      c3: '#64748B',
      stroke: '#F1F5F9',
      glow: 'rgba(226, 232, 240, 0.56)',
      ranked: true,
    };
  }
  if (id.startsWith('bronze')) {
    return {
      key: 'bronze',
      c1: '#FED7AA',
      c2: '#F97316',
      c3: '#9A3412',
      stroke: '#FFEDD5',
      glow: 'rgba(249, 115, 22, 0.65)',
      ranked: true,
    };
  }
  return {
    key: 'unranked',
    c1: '#EF4444',
    c2: '#DC2626',
    c3: '#7F1D1D',
    stroke: 'rgba(255,255,255,0.45)',
    glow: 'rgba(var(--bh-accent-rgb, 220, 38, 38), 0.72)',
    ranked: false,
  };
}

const CALLOUT_ANCHORS = {
  frontal: {
    Hombros: { ax: 196, ay: 94, midX: 222, midY: 66, endX: 238, endY: 54, align: 'right' },
    Pecho: { ax: 168, ay: 102, midX: 214, midY: 66, endX: 236, endY: 52, align: 'right' },
    Brazos: { ax: 92, ay: 132, midX: 62, midY: 94, endX: 54, endY: 66, align: 'left' },
    Core: { ax: 158, ay: 146, midX: 214, midY: 108, endX: 236, endY: 84, align: 'right' },
    Piernas: { ax: 171, ay: 225, midX: 218, midY: 192, endX: 236, endY: 168, align: 'right' },
  },
  posterior: {
    Espalda: { ax: 166, ay: 112, midX: 214, midY: 74, endX: 236, endY: 54, align: 'right' },
    Hombros: { ax: 196, ay: 95, midX: 224, midY: 66, endX: 240, endY: 52, align: 'right' },
    Brazos: { ax: 91, ay: 130, midX: 60, midY: 94, endX: 54, endY: 66, align: 'left' },
    Piernas: { ax: 168, ay: 204, midX: 218, midY: 174, endX: 236, endY: 152, align: 'right' },
  },
};

/**
 * Escáner anatómico 3D interactivo (`frontal` | `posterior`) sobre renders WebP 675x900 (`aspect-[3/4]`).
 * Fusión radial orgánica sin caja, trazos anatómicos `color-dodge` preservando fibras 3D reales
 * y callout técnico animado con resorte (`framer-motion`).
 */
export default function MuscleRankMapSVG({
  view = 'frontal',
  zoneRanks = {},
  selectedZone = 'Pecho',
  onSelectMuscle,
}) {
  const uid = useId().replace(/:/g, '');
  const isFrontal = view !== 'posterior';
  const viewKey = isFrontal ? 'frontal' : 'posterior';

  const selectedZoneInfo = zoneRanks?.[selectedZone] || {};
  const selectedPalette = resolveRankMetalPalette(selectedZoneInfo?.tierId || 'unranked');
  const activeColorHex = selectedPalette.ranked
    ? selectedPalette.c2
    : 'var(--bh-accent-bright, #EF4444)';

  const hasSelection = Boolean(selectedZone);
  const getZoneVisualStyle = (zoneKey) => {
    const zInfo = zoneRanks?.[zoneKey];
    const pal = resolveRankMetalPalette(zInfo?.tierId || 'unranked');
    const isSel = selectedZone === zoneKey;
    const isUnlocked = pal.ranked;
    if (!isSel && !isUnlocked) return null;

    const fillHex = isUnlocked ? pal.c2 : 'var(--bh-accent-bright, #EF4444)';
    const fillOpacity = isSel
      ? isUnlocked
        ? 0.8
        : 0.72
      : hasSelection
      ? 0.16
      : 0.34;
    const strokeOpacity = isSel ? 0.92 : hasSelection ? 0.16 : 0.28;
    return {
      fill: fillHex,
      fillOpacity,
      stroke: isSel
        ? isUnlocked
          ? pal.stroke
          : '#FFFFFF'
        : pal.stroke,
      strokeOpacity,
      strokeWidth: isSel ? 1.35 : 0.5,
      strokeLinejoin: 'round',
      style: {
        filter: isSel
          ? `drop-shadow(0 0 11px ${
              isUnlocked
                ? pal.glow
                : 'rgba(var(--bh-accent-rgb, 220, 38, 38), 0.88)'
            })`
          : undefined,
      },
      className: `pointer-events-none transition-all duration-300 ${isSel ? 'bh-muscle-active' : ''}`,
    };
  };

  const hitHandlers = (zoneKey) => ({
    fill: 'transparent',
    className: 'cursor-pointer',
    onClick: () => onSelectMuscle?.(zoneKey),
    'aria-label': `Seleccionar ${zoneKey}`,
  });

  const activeCallout = CALLOUT_ANCHORS[viewKey]?.[selectedZone] || null;
  const active1RM = Number(selectedZoneInfo?.estimated1RM || 0);
  const activeRankName = selectedZoneInfo?.rankName || 'Sin rango';

  return (
    <div
      key={`muscle-3d-${viewKey}`}
      className="relative w-full max-w-[286px] sm:max-w-[306px] aspect-[3/4] mx-auto select-none"
      role="img"
      aria-label={`Modelo anatómico 3D ${isFrontal ? 'frontal' : 'posterior'}`}
    >
      {/* Halo ambiental tenue acorde al rango o skin de la zona elegida */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-10 top-12 bottom-12 rounded-full blur-3xl opacity-22 transition-colors duration-300"
        style={{ backgroundColor: activeColorHex }}
      />

      {/* Render anatómico 3D con máscara elíptica que funde bordes orgánicamente */}
      <div
        className="relative h-full w-full overflow-hidden"
        style={{
          WebkitMaskImage:
            'radial-gradient(ellipse 68% 82% at 50% 48%, #000 52%, transparent 98%)',
          maskImage:
            'radial-gradient(ellipse 68% 82% at 50% 48%, #000 52%, transparent 98%)',
        }}
      >
        <img
          src={isFrontal ? bodyFrontWebp : bodyBackWebp}
          alt=""
          aria-hidden="true"
          decoding="async"
          className="h-full w-full object-contain pointer-events-none select-none"
        />

        {/* Escáner biométrico de pasada única (~0.85s) al montar o girar Frontal <-> Posterior */}
        <motion.div
          key={`biometric-scan-${viewKey}`}
          aria-hidden="true"
          initial={{ y: '-4%', opacity: 0 }}
          animate={{ y: ['-4%', '104%'], opacity: [0, 0.95, 0.95, 0] }}
          transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1], times: [0, 0.14, 0.84, 1] }}
          className="pointer-events-none absolute inset-0 z-30 will-change-transform"
        >
          <div
            className="h-[2px] w-full rounded-full"
            style={{
              background:
                'linear-gradient(90deg, transparent 6%, var(--bh-accent-bright, #EF4444) 50%, transparent 94%)',
              boxShadow: '0 0 14px var(--bh-accent-bright, #EF4444)',
            }}
          />
          <div
            className="h-10 w-full -mt-5"
            style={{
              background:
                'linear-gradient(180deg, rgba(var(--bh-accent-rgb, 220, 38, 38), 0.24) 0%, transparent 100%)',
            }}
          />
        </motion.div>

        {/* Capa de fibras anatómicas con mix-blend-mode: color-dodge para mantener relieve 3D */}
        <svg
          viewBox="0 0 300 400"
          preserveAspectRatio="xMidYMid meet"
          className="absolute inset-0 z-10 h-full w-full pointer-events-none"
          style={{ mixBlendMode: 'color-dodge' }}
        >
          {isFrontal ? (
            <g key={`frontal-fibers-${uid}`}>
              {(() => {
                const s = getZoneVisualStyle('Hombros');
                return s ? (
                  <>
                    <path d="M115 83 C101 83 90 91 89 107 C97 112 108 109 114 98 Z" {...s} />
                    <path d="M185 83 C199 83 210 91 211 107 C203 112 192 109 186 98 Z" {...s} />
                  </>
                ) : null;
              })()}
              {(() => {
                const s = getZoneVisualStyle('Pecho');
                return s ? (
                  <>
                    <path d="M116 88 C126 86 142 88 148 94 L148 117 C132 121 117 117 113 107 C112 100 113 92 116 88 Z" {...s} />
                    <path d="M184 88 C174 86 158 88 152 94 L152 117 C168 121 183 117 187 107 C188 100 187 92 184 88 Z" {...s} />
                  </>
                ) : null;
              })()}
              {(() => {
                const s = getZoneVisualStyle('Brazos');
                return s ? (
                  <>
                    <path d="M91 114 C85 123 82 135 84 147 C90 149 98 142 101 129 C102 121 97 116 91 114 Z" {...s} />
                    <path d="M209 114 C215 123 218 135 216 147 C210 149 202 142 199 129 C198 121 203 116 209 114 Z" {...s} />
                    <path d="M83 151 C77 163 72 178 70 190 C75 192 81 183 87 169 C90 160 88 154 83 151 Z" {...s} />
                    <path d="M217 151 C223 163 228 178 230 190 C225 192 219 183 213 169 C210 160 212 154 217 151 Z" {...s} />
                  </>
                ) : null;
              })()}
              {(() => {
                const s = getZoneVisualStyle('Core');
                return s ? (
                  <>
                    <path d="M133 122 L148 122 L148 137 L133 137 Z M152 122 L167 122 L167 137 L152 137 Z M133 140 L148 140 L148 156 L134 156 Z M152 140 L167 140 L166 156 L152 156 Z M135 159 L148 159 L148 177 L138 177 Z M152 159 L165 159 L162 177 L152 177 Z" {...s} />
                    <path d="M121 127 C126 130 130 137 131 151 L132 174 C126 170 121 162 119 149 C118 140 119 132 121 127 Z" {...s} />
                    <path d="M179 127 C174 130 170 137 169 151 L168 174 C174 170 179 162 181 149 C182 140 181 132 179 127 Z" {...s} />
                  </>
                ) : null;
              })()}
              {(() => {
                const s = getZoneVisualStyle('Piernas');
                return s ? (
                  <>
                    <path d="M112 191 C124 189 140 195 147 210 L140 264 C128 267 116 261 111 247 C108 228 108 208 112 191 Z" {...s} />
                    <path d="M188 191 C176 189 160 195 153 210 L160 264 C172 267 184 261 189 247 C192 228 192 208 188 191 Z" {...s} />
                  </>
                ) : null;
              })()}
            </g>
          ) : (
            <g key={`posterior-fibers-${uid}`}>
              {(() => {
                const s = getZoneVisualStyle('Hombros');
                return s ? (
                  <>
                    <path d="M113 84 C100 86 90 94 88 109 C96 113 107 109 113 99 Z" {...s} />
                    <path d="M187 84 C200 86 210 94 212 109 C204 113 193 109 187 99 Z" {...s} />
                  </>
                ) : null;
              })()}
              {(() => {
                const s = getZoneVisualStyle('Espalda');
                return s ? (
                  <>
                    <path d="M134 70 C143 66 157 66 166 70 L180 88 C164 96 136 96 120 88 Z" {...s} />
                    <path d="M113 94 C126 92 142 96 148 104 L148 156 C133 151 120 140 113 122 C109 110 110 100 113 94 Z" {...s} />
                    <path d="M187 94 C174 92 158 96 152 104 L152 156 C167 151 180 140 187 122 C191 110 190 100 187 94 Z" {...s} />
                    <path d="M142 144 L158 144 L156 172 L144 172 Z" {...s} />
                  </>
                ) : null;
              })()}
              {(() => {
                const s = getZoneVisualStyle('Brazos');
                return s ? (
                  <>
                    <path d="M90 114 C84 124 81 136 84 148 C91 149 98 141 101 129 C102 121 97 116 90 114 Z" {...s} />
                    <path d="M210 114 C216 124 219 136 216 148 C209 149 202 141 199 129 C198 121 203 116 210 114 Z" {...s} />
                    <path d="M83 151 C77 163 72 178 70 190 C76 191 82 183 87 169 C90 160 88 154 83 151 Z" {...s} />
                    <path d="M217 151 C223 163 228 178 230 190 C224 191 218 183 213 169 C210 160 212 154 217 151 Z" {...s} />
                  </>
                ) : null;
              })()}
              {(() => {
                const s = getZoneVisualStyle('Piernas');
                return s ? (
                  <>
                    <path d="M114 178 C126 172 141 175 148 188 C145 207 131 216 116 210 C110 202 110 188 114 178 Z" {...s} />
                    <path d="M186 178 C174 172 159 175 152 188 C155 207 169 216 184 210 C190 202 190 188 186 178 Z" {...s} />
                    <path d="M115 216 C125 218 139 218 144 224 L137 266 C127 268 116 264 112 252 Z" {...s} />
                    <path d="M185 216 C175 218 161 218 156 224 L163 266 C173 268 184 264 188 252 Z" {...s} />
                    <path d="M113 280 C121 278 131 282 132 294 C131 310 126 326 117 326 C112 313 111 295 113 280 Z" {...s} />
                    <path d="M187 280 C179 278 169 282 168 294 C169 310 174 326 183 326 C188 313 189 295 187 280 Z" {...s} />
                  </>
                ) : null;
              })()}
            </g>
          )}
        </svg>

        {/* Zonas táctiles interactivas exactas */}
        <svg
          viewBox="0 0 300 400"
          preserveAspectRatio="xMidYMid meet"
          className="absolute inset-0 z-20 h-full w-full"
        >
          {isFrontal ? (
            <g key="frontal-hit-zones">
              <ellipse cx="103" cy="95" rx="18" ry="18" {...hitHandlers('Hombros')} />
              <ellipse cx="197" cy="95" rx="18" ry="18" {...hitHandlers('Hombros')} />
              <rect x="112" y="86" width="76" height="33" rx="14" {...hitHandlers('Pecho')} />
              <ellipse cx="91" cy="132" rx="14" ry="22" transform="rotate(18 91 132)" {...hitHandlers('Brazos')} />
              <ellipse cx="209" cy="132" rx="14" ry="22" transform="rotate(-18 209 132)" {...hitHandlers('Brazos')} />
              <ellipse cx="78" cy="171" rx="11" ry="21" transform="rotate(20 78 171)" {...hitHandlers('Brazos')} />
              <ellipse cx="222" cy="171" rx="11" ry="21" transform="rotate(-20 222 171)" {...hitHandlers('Brazos')} />
              <rect x="122" y="121" width="56" height="58" rx="16" {...hitHandlers('Core')} />
              <ellipse cx="129" cy="227" rx="20" ry="40" {...hitHandlers('Piernas')} />
              <ellipse cx="171" cy="227" rx="20" ry="40" {...hitHandlers('Piernas')} />
            </g>
          ) : (
            <g key="posterior-hit-zones">
              <path d="M112 72 L188 72 L176 168 L124 168 Z" {...hitHandlers('Espalda')} />
              <ellipse cx="103" cy="95" rx="18" ry="18" {...hitHandlers('Hombros')} />
              <ellipse cx="197" cy="95" rx="18" ry="18" {...hitHandlers('Hombros')} />
              <ellipse cx="91" cy="130" rx="13" ry="21" transform="rotate(18 91 130)" {...hitHandlers('Brazos')} />
              <ellipse cx="209" cy="130" rx="13" ry="21" transform="rotate(-18 209 130)" {...hitHandlers('Brazos')} />
              <ellipse cx="78" cy="170" rx="11" ry="21" transform="rotate(20 78 170)" {...hitHandlers('Brazos')} />
              <ellipse cx="222" cy="170" rx="11" ry="21" transform="rotate(-20 222 170)" {...hitHandlers('Brazos')} />
              <ellipse cx="150" cy="196" rx="38" ry="22" {...hitHandlers('Piernas')} />
              <ellipse cx="127" cy="242" rx="19" ry="30" {...hitHandlers('Piernas')} />
              <ellipse cx="173" cy="242" rx="19" ry="30" {...hitHandlers('Piernas')} />
              <ellipse cx="124" cy="303" rx="14" ry="27" {...hitHandlers('Piernas')} />
              <ellipse cx="176" cy="303" rx="14" ry="27" {...hitHandlers('Piernas')} />
            </g>
          )}
        </svg>
      </div>

      {/* Callout técnico animado tipo despiece interactivo */}
      {activeCallout && (
        <div
          key={`callout-${viewKey}-${selectedZone}`}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-30"
        >
          <svg
            viewBox="0 0 300 400"
            preserveAspectRatio="xMidYMid meet"
            className="absolute inset-0 h-full w-full overflow-visible"
          >
            <motion.circle
              cx={activeCallout.ax}
              cy={activeCallout.ay}
              r="7.5"
              fill="none"
              stroke={activeColorHex}
              strokeWidth="1.2"
              initial={{ scale: 0.65, opacity: 0.85 }}
              animate={{ scale: [0.9, 1.55, 0.9], opacity: [0.8, 0.2, 0.8] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
            />
            <circle
              cx={activeCallout.ax}
              cy={activeCallout.ay}
              r="3.2"
              fill="#FFFFFF"
              stroke={activeColorHex}
              strokeWidth="1.5"
            />
            <motion.path
              d={`M ${activeCallout.ax} ${activeCallout.ay} L ${activeCallout.midX} ${activeCallout.midY} L ${activeCallout.endX} ${activeCallout.endY}`}
              fill="none"
              stroke={activeColorHex}
              strokeOpacity="0.85"
              strokeWidth="1.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            />
          </svg>

          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 26, delay: 0.04 }}
            style={{
              left: `${(activeCallout.endX / 300) * 100}%`,
              top: `${(activeCallout.endY / 400) * 100}%`,
              borderColor: activeColorHex,
              boxShadow: `0 6px 18px rgba(0,0,0,0.65), 0 0 14px ${selectedPalette.ranked ? selectedPalette.glow : 'rgba(var(--bh-accent-rgb, 220, 38, 38), 0.32)'}`,
            }}
            className={`absolute -translate-y-1/2 ${
              activeCallout.align === 'left' ? '-translate-x-full -ml-1' : 'ml-1'
            } rounded-xl border bg-[#0C0D12]/90 backdrop-blur-md px-2.5 py-1 text-left shadow-xl`}
          >
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="h-1.5 w-1.5 rounded-full shrink-0"
                style={{ backgroundColor: activeColorHex }}
              />
              <span className="text-[10px] font-black tracking-tight text-white">
                {selectedZone}
              </span>
            </div>
            <div className="text-[9px] font-bold text-zinc-300 whitespace-nowrap bh-tabular leading-tight mt-0.5">
              {activeRankName}
              {active1RM > 0 ? ` · ${active1RM} kg` : ''}
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
