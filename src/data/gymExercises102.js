export const COACH_OSVALDO_WARMUP_NOTICE =
  'Nota: Es importante calentar articulaciones antes del entrenamiento (movilidad en hombros, brazos y piernas). Recomendación: Días de pierna agregar 5 minutos a la elíptica o bicicleta y series de aproximación. Dudas: Consulta con tu Coach.';

export const EXERCISE_MUSCLE_GROUPS = [
  'Femoral',
  'Glúteos',
  'Aductores',
  'Cuádriceps',
  'Pecho',
  'Espalda',
  'Trapecio',
  'Hombro',
  'Bíceps',
  'Tríceps',
  'Abdomen',
  'Pantorrilla',
  'Cardio',
];

export const EXERCISE_EQUIPMENT_TYPES = [
  'Máquina',
  'Polea',
  'Smith',
  'Barra',
  'Mancuernas',
  'Peso Corporal',
];

function ex(id, name, muscle_group, equipment_type, machine_name, notes = '') {
  return {
    id,
    name,
    muscle_group,
    equipment_type,
    machine_name,
    notes,
    is_active: true,
    sort_order: Number(id.replace(/\D/g, '')) || 0,
  };
}

// 102 Ejercicios Reales Clasificados (10 Femoral, 10 Glúteos, 12 Cuádriceps, 12 Pecho, 12 Espalda, 11 Hombro, 9 Bíceps, 9 Tríceps, 10 Abdomen, 7 Pantorrilla)
export const PRELOADED_102_EXERCISES = [
  // === FEMORAL (10) ===
  ex('EX-001', 'Curl femoral acostado en máquina', 'Femoral', 'Máquina', 'Curl Femoral Acostado', 'Control excéntrico 2 seg'),
  ex('EX-002', 'Curl femoral sentado en máquina', 'Femoral', 'Máquina', 'Curl Femoral Sentado', 'Pausa breve abajo'),
  ex('EX-003', 'Curl femoral de pie unilateral', 'Femoral', 'Máquina', 'Curl Femoral Pie', 'Rodilla alineada con eje'),
  ex('EX-004', 'Peso muerto rumano con barra', 'Femoral', 'Barra', 'Barra Olímpica', 'Bisagra de cadera, espalda neutra'),
  ex('EX-005', 'Peso muerto rumano con mancuernas', 'Femoral', 'Mancuernas', 'Mancuernas', 'Rodillas semiflexionadas'),
  ex('EX-006', 'Peso muerto rumano en máquina Smith', 'Femoral', 'Smith', 'Máquina Smith', 'Desliza pegado a piernas'),
  ex('EX-007', 'Buenos días con barra', 'Femoral', 'Barra', 'Barra Olímpica', 'Tensión constante en isquios'),
  ex('EX-008', 'Peso muerto piernas rígidas en polea baja', 'Femoral', 'Polea', 'Polea Baja + Cuerda', 'Empuje de cadera hacia atrás'),
  ex('EX-009', 'Curl femoral nórdico asistido', 'Femoral', 'Peso Corporal', 'Peso Corporal / Banco', 'Bajada controlada'),
  ex('EX-010', 'Curl femoral unilateral en polea con tobillera', 'Femoral', 'Polea', 'Polea Baja + Tobillera', 'Aislamiento por pierna'),

  // === GLÚTEOS (10) ===
  ex('EX-011', 'Hip Thrust (Empuje de cadera) con barra', 'Glúteos', 'Barra', 'Barra Olímpica + Banco', 'Pausa 1 seg arriba'),
  ex('EX-012', 'Hip Thrust en máquina dedicada', 'Glúteos', 'Máquina', 'Máquina Hip Thrust', 'Empuje explosivo con talones'),
  ex('EX-013', 'Hip Thrust en máquina Smith', 'Glúteos', 'Smith', 'Máquina Smith + Banco', 'Retroversión pélvica arriba'),
  ex('EX-014', 'Patada de glúteo en polea baja', 'Glúteos', 'Polea', 'Polea Baja + Tobillera', 'Sin arquear lumbar'),
  ex('EX-015', 'Abductor en máquina', 'Glúteos', 'Máquina', 'Abductor de Cadera Sentado', 'Abre hacia afuera · Controla el regreso'),
  ex('EX-016', 'Abducción lateral en polea baja', 'Glúteos', 'Polea', 'Polea Baja + Tobillera', 'Paso controlado'),
  ex('EX-017', 'Pull Through en polea baja con cuerda', 'Glúteos', 'Polea', 'Polea Baja + Cuerda', 'Bisagra profunda de cadera'),
  ex('EX-018', 'Puente de glúteo a una pierna', 'Glúteos', 'Peso Corporal', 'Peso Corporal / Colchoneta', 'Contracción pico arriba'),
  ex('EX-019', 'Zancada búlgara enfocada a glúteo', 'Glúteos', 'Mancuernas', 'Mancuernas + Banco', 'Torso ligeramente inclinado'),
  ex('EX-020', 'Patada trasera en máquina de glúteo', 'Glúteos', 'Máquina', 'Máquina Glúteo Kickback', 'Extensión completa'),

  // === CUÁDRICEPS (12) ===
  ex('EX-021', 'Sentadilla con barra', 'Cuádriceps', 'Barra', 'Rack Sentadilla + Barra', 'Profundidad paralela o mayor'),
  ex('EX-022', 'Sentadilla frontal con barra', 'Cuádriceps', 'Barra', 'Rack Sentadilla + Barra', 'Codos altos y torso erguido'),
  ex('EX-023', 'Prensa de piernas 45°', 'Cuádriceps', 'Máquina', 'Prensa 45°', 'No bloquear rodillas'),
  ex('EX-024', 'Prensa horizontal en máquina', 'Cuádriceps', 'Máquina', 'Prensa Horizontal', 'Pies al ancho de hombros'),
  ex('EX-025', 'Sentadilla Hack en máquina', 'Cuádriceps', 'Máquina', 'Máquina Hack Squat', 'Pies bajos para cuádriceps'),
  ex('EX-026', 'Sentadilla Péndulo en máquina', 'Cuádriceps', 'Máquina', 'Máquina Péndulo', 'Máxima flexión de rodilla'),
  ex('EX-027', 'Extensión de cuádriceps en máquina', 'Cuádriceps', 'Máquina', 'Extensión de Pierna', 'Pausa 1 seg en extensión'),
  ex('EX-028', 'Sentadilla en máquina Smith pies adelante', 'Cuádriceps', 'Smith', 'Máquina Smith', 'Control descendente'),
  ex('EX-029', 'Sentadilla Goblet con mancuerna', 'Cuádriceps', 'Mancuernas', 'Mancuernas', 'Talones firmes en el piso'),
  ex('EX-030', 'Desplantes caminando con mancuernas', 'Cuádriceps', 'Mancuernas', 'Mancuernas', 'Zancada amplia y estable'),
  ex('EX-031', 'Zancadas en máquina Smith', 'Cuádriceps', 'Smith', 'Máquina Smith', 'Rodilla alineada con pie'),
  ex('EX-032', 'Sentadilla Sissy / Libre con peso corporal', 'Cuádriceps', 'Peso Corporal', 'Peso Corporal / Soporte Sissy', 'Estiramiento profundo'),

  // === PECHO (12) ===
  ex('EX-033', 'Press de banca plano con barra', 'Pecho', 'Barra', 'Banco Plano + Barra', 'Escápulas retraídas'),
  ex('EX-034', 'Press inclinado con barra', 'Pecho', 'Barra', 'Banco Inclinado + Barra', 'Pecho superior'),
  ex('EX-035', 'Press inclinado con mancuernas', 'Pecho', 'Mancuernas', 'Mancuernas + Banco Inclinado', 'Rango amplio'),
  ex('EX-036', 'Press plano con mancuernas', 'Pecho', 'Mancuernas', 'Mancuernas + Banco Plano', 'Control en bajada'),
  ex('EX-037', 'Press inclinado en máquina Smith', 'Pecho', 'Smith', 'Máquina Smith + Banco', 'Trayectoria estable'),
  ex('EX-038', 'Press de pecho en máquina convergente', 'Pecho', 'Máquina', 'Chest Press Máquina', 'Empuje controlado'),
  ex('EX-039', 'Press inclinado en máquina (Hammer)', 'Pecho', 'Máquina', 'Hammer Inclinado', 'No despegar hombros'),
  ex('EX-040', 'Aperturas en máquina (Peck Deck)', 'Pecho', 'Máquina', 'Peck Deck / Pec Fly / Mariposa', 'Codos semiflexionados'),
  ex('EX-041', 'Cruce de poleas altas', 'Pecho', 'Polea', 'Doble Polea Alta', 'Pecho medio y bajo'),
  ex('EX-042', 'Cruce de poleas bajas para pecho superior', 'Pecho', 'Polea', 'Doble Polea Baja', 'Trayectoria ascendente'),
  ex('EX-043', 'Aperturas inclinadas con mancuernas', 'Pecho', 'Mancuernas', 'Mancuernas + Banco Inclinado', 'Estiramiento pectoral'),
  ex('EX-044', 'Lagartijas / Flexiones de pecho', 'Pecho', 'Peso Corporal', 'Peso Corporal', 'Core firme de pies a hombros'),

  // === ESPALDA (12) ===
  ex('EX-045', 'Jalón al pecho (agarre ancho)', 'Espalda', 'Polea', 'Polea Alta Dorsalera', 'Retracción escapular'),
  ex('EX-046', 'Jalón al pecho agarre neutro estrecho', 'Espalda', 'Polea', 'Polea Alta + Triángulo', 'Codos pegados al torso'),
  ex('EX-047', 'Jalón supino en polea alta', 'Espalda', 'Polea', 'Polea Alta', 'Enfoque dorsal bajo'),
  ex('EX-048', 'Remo sentado en polea baja', 'Espalda', 'Polea', 'Polea Baja / Remo Gironda', 'Pecho erguido, aprieta 1 seg'),
  ex('EX-049', 'Pull-over en polea alta con cuerda/barra', 'Espalda', 'Polea', 'Polea Alta', 'Brazos semiextendidos'),
  ex('EX-050', 'Remo en máquina con apoyo al pecho', 'Espalda', 'Máquina', 'Máquina Remo Sentado', 'Tracción limpia sin impulso'),
  ex('EX-051', 'Jalón dorsal en máquina Hammer', 'Espalda', 'Máquina', 'Hammer Pulldown', 'Unilateral o bilateral'),
  ex('EX-052', 'Remo con barra', 'Espalda', 'Barra', 'Barra Olímpica', 'Torso a 45° estable'),
  ex('EX-053', 'Remo en máquina Smith', 'Espalda', 'Smith', 'Máquina Smith', 'Subida explosiva al abdomen'),
  ex('EX-054', 'Remo unilateral con mancuerna', 'Espalda', 'Mancuernas', 'Mancuernas + Banco', 'Estira dorsal abajo'),
  ex('EX-055', 'Dominadas pronas / asistidas', 'Espalda', 'Peso Corporal', 'Barra Dominadas / Asistida', 'Sube pecho hacia barra'),
  ex('EX-056', 'Hiperextensiones lumbares 45°', 'Espalda', 'Peso Corporal', 'Banco Lumbar 45°', 'Erectores espinales'),

  // === HOMBRO (11) ===
  ex('EX-057', 'Press militar con barra de pie', 'Hombro', 'Barra', 'Barra Olímpica', 'Glúteos y abdomen tensos'),
  ex('EX-058', 'Press militar con mancuernas', 'Hombro', 'Mancuernas', 'Mancuernas + Banco Respaldo', 'Sin arquear espalda'),
  ex('EX-059', 'Press Arnold con mancuernas', 'Hombro', 'Mancuernas', 'Mancuernas + Banco', 'Rotación controlada'),
  ex('EX-060', 'Press de hombro en máquina Smith', 'Hombro', 'Smith', 'Máquina Smith + Banco', 'Bajada hasta barbilla'),
  ex('EX-061', 'Press de hombro en máquina guiada', 'Hombro', 'Máquina', 'Shoulder Press Máquina', 'Codos alineados al frente'),
  ex('EX-062', 'Elevaciones laterales con mancuernas', 'Hombro', 'Mancuernas', 'Mancuernas', 'Deltoide medio hasta paralelo'),
  ex('EX-063', 'Elevaciones laterales en polea baja unilateral', 'Hombro', 'Polea', 'Polea Baja', 'Tensión continua'),
  ex('EX-064', 'Elevaciones laterales en máquina', 'Hombro', 'Máquina', 'Máquina Vuelos Laterales', 'Empuja con codos'),
  ex('EX-065', 'Face Pull en polea alta con cuerda', 'Hombro', 'Polea', 'Polea Alta + Cuerda', 'Deltoide posterior y manguito'),
  ex('EX-066', 'Pájaros inversos en Peck Deck', 'Hombro', 'Máquina', 'Peck Deck Inverso', 'Hombro posterior'),
  ex('EX-067', 'Flexiones en pica (Pike Push-Ups)', 'Hombro', 'Peso Corporal', 'Peso Corporal', 'Empuje vertical corporal'),

  // === BÍCEPS (9) ===
  ex('EX-068', 'Curl de bíceps con barra recta/Z', 'Bíceps', 'Barra', 'Barra Z / Olímpica', 'Codos pegados al cuerpo'),
  ex('EX-069', 'Curl predicador en banco Scott con barra Z', 'Bíceps', 'Barra', 'Banco Scott + Barra Z', 'Extensión controlada'),
  ex('EX-070', 'Curl alterno con mancuernas supinando', 'Bíceps', 'Mancuernas', 'Mancuernas', 'Sin balanceo de torso'),
  ex('EX-071', 'Curl martillo con mancuernas', 'Bíceps', 'Mancuernas', 'Mancuernas', 'Braquial y antebrazo'),
  ex('EX-072', 'Curl inclinado con mancuernas 45°', 'Bíceps', 'Mancuernas', 'Mancuernas + Banco Inclinado', 'Cabeza larga del bíceps'),
  ex('EX-073', 'Curl de bíceps en polea baja con barra', 'Bíceps', 'Polea', 'Polea Baja + Barra Recta', 'Contracción constante'),
  ex('EX-074', 'Curl martillo en polea baja con cuerda', 'Bíceps', 'Polea', 'Polea Baja + Cuerda', 'Muñecas neutras'),
  ex('EX-075', 'Curl de bíceps en máquina predicador', 'Bíceps', 'Máquina', 'Máquina Bíceps Curl', 'Aislamiento estricto'),
  ex('EX-076', 'Dominadas supinas cerradas (Chin-Ups)', 'Bíceps', 'Peso Corporal', 'Barra Dominadas', 'Foco en flexión de codo'),

  // === TRÍCEPS (9) ===
  ex('EX-077', 'Extensión de tríceps en polea alta con cuerda', 'Tríceps', 'Polea', 'Polea Alta + Cuerda', 'Abre cuerda al final'),
  ex('EX-078', 'Jalón de tríceps en polea alta barra V/recta', 'Tríceps', 'Polea', 'Polea Alta + Barra V', 'Codos fijos al costado'),
  ex('EX-079', 'Extensión tras nuca en polea con cuerda', 'Tríceps', 'Polea', 'Polea Alta/Media + Cuerda', 'Cabeza larga del tríceps'),
  ex('EX-080', 'Press francés acostado con barra Z', 'Tríceps', 'Barra', 'Banco Plano + Barra Z', 'Baja hacia frente/coronilla'),
  ex('EX-081', 'Press de banca agarre cerrado en Smith', 'Tríceps', 'Smith', 'Máquina Smith + Banco', 'Carga pesada para tríceps'),
  ex('EX-082', 'Copa de tríceps a dos manos con mancuerna', 'Tríceps', 'Mancuernas', 'Mancuernas', 'Codos apuntando arriba'),
  ex('EX-083', 'Patada de tríceps con mancuerna', 'Tríceps', 'Mancuernas', 'Mancuernas + Banco', 'Extensión completa atrás'),
  ex('EX-084', 'Extensión / Fondos de tríceps en máquina', 'Tríceps', 'Máquina', 'Máquina Tríceps / Dips', 'Empuje vertical'),
  ex('EX-085', 'Fondos en paralelas o banco', 'Tríceps', 'Peso Corporal', 'Paralelas / Banco', 'Codos cerca del torso'),

  // === ABDOMEN (10) ===
  ex('EX-086', 'Crunch en polea alta de rodillas', 'Abdomen', 'Polea', 'Polea Alta + Cuerda', 'Flexión espinal sin cadera'),
  ex('EX-087', 'Crunch abdominal en máquina guiada', 'Abdomen', 'Máquina', 'Máquina Crunch Abdomen', 'Exhala al contraer'),
  ex('EX-088', 'Rotación rusa / Leñador en polea media', 'Abdomen', 'Polea', 'Polea Media', 'Oblicuos controlados'),
  ex('EX-089', 'Elevación de piernas colgado en barra', 'Abdomen', 'Peso Corporal', 'Barra Dominadas / Capitán', 'Abdomen inferior sin impulso'),
  ex('EX-090', 'Plancha abdominal isométrica', 'Abdomen', 'Peso Corporal', 'Peso Corporal / Colchoneta', '30-60 seg · Pelvis neutra'),
  ex('EX-091', 'Plancha lateral para oblicuos', 'Abdomen', 'Peso Corporal', 'Peso Corporal / Colchoneta', 'Cadera elevada'),
  ex('EX-092', 'Escaladores (Mountain Climbers)', 'Abdomen', 'Peso Corporal', 'Peso Corporal', 'Ritmo dinámico'),
  ex('EX-093', 'Rueda abdominal (Ab Wheel) / Rollout barra', 'Abdomen', 'Barra', 'Barra / Rueda Abdominal', 'Core anti-extensión'),
  ex('EX-094', 'Elevaciones de piernas en banco declinado', 'Abdomen', 'Peso Corporal', 'Banco Declinado', 'Descenso lento'),
  ex('EX-095', 'Flexión lateral de torso con mancuerna', 'Abdomen', 'Mancuernas', 'Mancuernas', 'Solo peso moderado'),

  // === PANTORRILLA (7) ===
  ex('EX-096', 'Elevación de talones de pie en máquina', 'Pantorrilla', 'Máquina', 'Máquina Pantorrilla Pie', 'Pausa 2 seg abajo y arriba'),
  ex('EX-097', 'Elevación de talones sentado (Costurera)', 'Pantorrilla', 'Máquina', 'Costurera / Sóleo Máquina', 'Enfoque en sóleo'),
  ex('EX-098', 'Pantorrilla en prensa de piernas 45°', 'Pantorrilla', 'Máquina', 'Prensa 45°', 'Rango completo de tobillo'),
  ex('EX-099', 'Elevación de talones en máquina Smith sobre step', 'Pantorrilla', 'Smith', 'Máquina Smith + Step', 'Subida explosiva'),
  ex('EX-100', 'Elevación de talones con barra de pie', 'Pantorrilla', 'Barra', 'Barra Olímpica', 'Control arriba'),
  ex('EX-101', 'Elevación de talones unilateral con mancuerna', 'Pantorrilla', 'Mancuernas', 'Mancuernas + Step', 'Trabajo unilateral'),
  ex('EX-102', 'Elevación de talones a una pierna en escalón', 'Pantorrilla', 'Peso Corporal', 'Peso Corporal / Escalón', 'Rango completo'),
  ex('EX-103', 'Aductor en máquina', 'Aductores', 'Máquina', 'Aductor de Cadera Sentado', 'Cierra hacia adentro · Aprieta al juntar'),
];
