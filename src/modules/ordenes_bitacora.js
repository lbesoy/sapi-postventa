/**
 * Módulo de Bitácora de Avances y Reportes de Órdenes - Eurorep / SAPI
 * Diseñado como módulo ES con retrocompatibilidad global hacia window.
 */

import { normStr, formatFechaHoraAmigable, escapeHTML } from "../utils.js";

function safeNorm(s) {
  if (!s) return "";
  if (typeof normStr === "function") return normStr(s);
  if (typeof window !== "undefined" && typeof window.normStr === "function") return window.normStr(s);
  return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

function safeFormatFechaHoraAmigable(dateStr) {
  if (typeof formatFechaHoraAmigable === "function") return formatFechaHoraAmigable(dateStr);
  if (typeof window !== "undefined" && typeof window.formatFechaHoraAmigable === "function") return window.formatFechaHoraAmigable(dateStr);
  return String(dateStr || "");
}

function safeEscapeHTML(str) {
  if (typeof escapeHTML === "function") return escapeHTML(str);
  if (typeof window !== "undefined" && typeof window.escapeHTML === "function") return window.escapeHTML(str);
  return String(str || "").replace(/[&<>'"]/g, tag => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  }[tag] || tag));
}

// Resiliencia para variables maestras de memoria
if (typeof window !== "undefined") {
  if (typeof window.tickets === "undefined") window.tickets = [];
  if (typeof window.ordenes === "undefined") window.ordenes = [];
  if (typeof window.usuarios === "undefined") window.usuarios = [];
  if (typeof window.currentSession === "undefined") window.currentSession = { userId: "", viewMode: "consulta" };
}

// Calcula el rango de fechas hábiles permitido para la bitácora
function calcularRangoFechasLaboral(diasHabilAtras) {
  const ahora = new Date();
  ahora.setMinutes(ahora.getMinutes() - ahora.getTimezoneOffset()); // ajuste zona horaria local

  const maxDate = new Date(ahora); // El máximo siempre es hoy (incluso en fin de semana)

  // Retroceder N días hábiles para el mínimo
  const minDate = new Date(ahora);
  let retrocedidos = 0;
  while (retrocedidos < diasHabilAtras) {
    minDate.setDate(minDate.getDate() - 1);
    const d = minDate.getDay();
    if (d !== 0 && d !== 6) retrocedidos++; // Solo cuenta lunes-viernes para el límite inferior
  }

  return {
    min: minDate.toISOString().slice(0, 10),
    max: maxDate.toISOString().slice(0, 10),
  };
}

function resetearFotosBitacoraDraft(initialEntry = null, isTrasladoMode = false) {
  if (typeof window !== 'undefined') {
    window._bitacoraFotosDraft = {
      entrada: initialEntry ? (initialEntry.fotoEntrada || null) : null,
      entradaMeta: initialEntry ? (initialEntry.fotoEntradaMeta || null) : null,
      salida: initialEntry ? (initialEntry.fotoSalida || null) : null,
      salidaMeta: initialEntry ? (initialEntry.fotoSalidaMeta || null) : null
    };
  }
  if (typeof document === 'undefined') return;
  const lblEnt = document.getElementById('lbl-bitacora-foto-entrada');
  const lblSal = document.getElementById('lbl-bitacora-foto-salida');
  if (lblEnt) {
    lblEnt.innerHTML = isTrasladoMode
      ? 'Foto de Entrada <span style="font-weight:400; color:var(--text-muted); font-size:0.7rem;">(Opcional)</span>'
      : 'Foto de Entrada <span class="required-asterisk">*</span>';
  }
  if (lblSal) {
    lblSal.innerHTML = isTrasladoMode
      ? 'Foto de Salida <span style="font-weight:400; color:var(--text-muted); font-size:0.7rem;">(Opcional)</span>'
      : 'Foto de Salida <span class="required-asterisk">*</span>';
  }
  const entFile = document.getElementById('bitacora-foto-entrada-file');
  const salFile = document.getElementById('bitacora-foto-salida-file');
  if (entFile) entFile.value = '';
  if (salFile) salFile.value = '';
  renderFotosBitacoraPreview();
}

function renderFotosBitacoraPreview() {
  if (typeof document === 'undefined') return;
  const draft = (typeof window !== 'undefined' && window._bitacoraFotosDraft)
    ? window._bitacoraFotosDraft
    : { entrada: null, entradaMeta: null, salida: null, salidaMeta: null };

  ['entrada', 'salida'].forEach(tipo => {
    const box = document.getElementById(`bitacora-foto-${tipo}-box`);
    const metaEl = document.getElementById(`bitacora-foto-${tipo}-meta`);
    const url = draft[tipo];
    const meta = draft[tipo + 'Meta'];
    const labelTxt = tipo === 'entrada' ? 'entrada' : 'salida';

    if (box) {
      if (url) {
        const safeUrl = String(url).replace(/'/g, "\\'");
        box.style.borderStyle = 'solid';
        box.innerHTML = `
          <img src="${url}" style="width:100%; height:100%; object-fit:cover; cursor:pointer;" onclick="if(window.previsualizarImagenCompleta) window.previsualizarImagenCompleta('${safeUrl}', 'Foto de ${labelTxt}')" title="Clic para ampliar" />
          <button type="button" onclick="window.limpiarFotoBitacora('${tipo}')" style="position:absolute; top:4px; right:4px; width:22px; height:22px; border-radius:50%; background:rgba(239,68,68,0.92); color:#fff; border:none; cursor:pointer; display:flex; align-items:center; justify-content:center; font-size:12px; font-weight:700;" title="Quitar foto">✕</button>
        `;
      } else {
        box.style.borderStyle = 'dashed';
        box.innerHTML = `<span style="font-size:0.72rem; color:var(--text-muted); text-align:center; padding:0.4rem;">Sin foto de ${labelTxt}</span>`;
      }
    }
    if (metaEl) {
      if (url && meta && meta.fechaFoto) {
        const isVerified = meta.origen !== 'galeria_sin_exif';
        const color = isVerified ? '#16a34a' : '#d97706';
        const bg = isVerified ? 'rgba(34,197,94,0.12)' : 'rgba(245,158,11,0.14)';
        metaEl.innerHTML = `<span style="font-size:0.66rem; font-weight:600; color:${color}; background:${bg}; padding:1px 6px; border-radius:999px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%;">● ${meta.fechaFoto} · ${meta.origenBadge || (meta.tieneExif ? 'EXIF' : 'Sin EXIF')}</span>`;
      } else if (url) {
        metaEl.innerHTML = `<span style="font-size:0.66rem; color:var(--text-muted);">Foto cargada</span>`;
      } else {
        metaEl.innerHTML = '';
      }
    }
  });
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function limpiarFotoBitacora(tipo) {
  if (typeof window === 'undefined' || !window._bitacoraFotosDraft) return;
  if (tipo !== 'entrada' && tipo !== 'salida') return;
  window._bitacoraFotosDraft[tipo] = null;
  window._bitacoraFotosDraft[tipo + 'Meta'] = null;
  const fileEl = document.getElementById(`bitacora-foto-${tipo}-file`);
  if (fileEl) fileEl.value = '';
  renderFotosBitacoraPreview();
}

async function _guardarFotoBitacoraProcesada(tipo, blob, dataUrl, metadata) {
  if (typeof window === 'undefined') return;
  if (!window._bitacoraFotosDraft) {
    window._bitacoraFotosDraft = { entrada: null, entradaMeta: null, salida: null, salidaMeta: null };
  }
  const ordenId = window.currentBitacoraOrdenId || 'sin_orden';
  let finalUrl = dataUrl;
  let savedOffline = false;

  if ((typeof navigator === 'undefined' || navigator.onLine !== false) && window.supabaseClient && window.supabaseClient.storage && blob) {
    try {
      const uniqueName = `bitacora_${tipo}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.jpg`;
      const filePath = `ordenes/${ordenId}/${uniqueName}`.replace(/[\[\]\*?]/g, '');
      const { error: uploadErr } = await window.supabaseClient.storage
        .from('evidencias')
        .upload(filePath, blob, { cacheControl: '3600', upsert: true });
      if (uploadErr) throw uploadErr;
      const { data: urlData } = window.supabaseClient.storage
        .from('evidencias')
        .getPublicUrl(filePath);
      if (urlData && urlData.publicUrl) {
        finalUrl = urlData.publicUrl;
      }
    } catch (eUp) {
      console.warn('[Bitácora] Fallo subida directa de foto a Storage (se guarda copia local):', eUp?.message || eUp);
      savedOffline = true;
    }
  } else {
    savedOffline = true;
  }

  window._bitacoraFotosDraft[tipo] = finalUrl;
  window._bitacoraFotosDraft[tipo + 'Meta'] = metadata || null;
  renderFotosBitacoraPreview();

  if (typeof mostrarNotificacion === 'function') {
    const labelTxt = tipo === 'entrada' ? 'Entrada' : 'Salida';
    const metaInfo = metadata && metadata.fechaFoto ? ` (${metadata.fechaFoto} · ${metadata.origenBadge})` : '';
    mostrarNotificacion(
      savedOffline ? `Foto de ${labelTxt} lista en modo local${metaInfo}` : `Foto de ${labelTxt} cargada${metaInfo}`,
      'success'
    );
  }
}

async function procesarFotoBitacoraInput(tipo, inputEl, fromCamera = false) {
  if (!inputEl || !inputEl.files || !inputEl.files[0]) return;
  const file = inputEl.files[0];
  try {
    if (typeof mostrarNotificacion === 'function') {
      mostrarNotificacion('Leyendo metadata y estampando fecha en la foto...', 'info');
    }
    const etiqueta = tipo === 'entrada' ? 'Entrada' : 'Salida';
    let blob = null;
    let dataUrl = null;
    let metadata = null;
    if (typeof window.procesarFotoConMarcaDeAgua === 'function') {
      const proc = await window.procesarFotoConMarcaDeAgua(file, {
        maxDimension: 1200,
        quality: 0.85,
        origenForzado: fromCamera ? 'camara' : null,
        etiqueta
      });
      blob = proc.blob;
      dataUrl = proc.dataUrl;
      metadata = proc.metadata;
    } else {
      dataUrl = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = e => resolve(e.target.result);
        fr.onerror = reject;
        fr.readAsDataURL(file);
      });
    }
    await _guardarFotoBitacoraProcesada(tipo, blob, dataUrl, metadata);
  } catch (err) {
    console.error('[Bitácora] Error procesando foto:', err);
    if (typeof mostrarNotificacion === 'function') {
      mostrarNotificacion('No se pudo procesar la foto: ' + (err.message || err), 'error');
    }
  } finally {
    inputEl.value = '';
  }
}

async function capturarFotoBitacoraCamara(tipo) {
  const etiqueta = tipo === 'entrada' ? 'Entrada' : 'Salida';
  if (typeof window.capturarFotoNativa === 'function') {
    try {
      const captured = await window.capturarFotoNativa({
        quality: 80,
        maxWidth: 1200,
        sourceType: 'camera',
        watermark: true,
        etiqueta,
        returnFull: true
      });
      if (!captured) return;
      const dataUrl = typeof captured === 'string' ? captured : captured.dataUrl;
      const metadata = (captured && typeof captured === 'object') ? (captured.metadata || null) : null;
      let blob = (captured && typeof captured === 'object' && captured.blob) ? captured.blob : null;
      if (!blob && dataUrl) {
        try {
          const res = await fetch(dataUrl);
          blob = await res.blob();
        } catch (eB) {}
      }
      await _guardarFotoBitacoraProcesada(tipo, blob, dataUrl, metadata);
      return;
    } catch (err) {
      console.error('[Bitácora] Error en cámara nativa:', err);
      if (typeof mostrarNotificacion === 'function') {
        mostrarNotificacion('Error al capturar foto con cámara.', 'error');
      }
      return;
    }
  }
  const fallbackInput = document.getElementById(`bitacora-foto-${tipo}-file`);
  if (fallbackInput) fallbackInput.click();
}

function abrirBitacora(id, defaultNote = '', isOnlyTraslado = false) {
  if (typeof document === 'undefined') return;
  const o = ordenes.find(x => x.id === id);
  if (o && !isOnlyTraslado && (((o.estado === 'Completado' || o.estado === 'Cerrada' || o.estado === 'Cerrado') || o.estado === 'Cerrado' || o.estado === 'Cerrada' || o.estado === 'Finalizado' || o.cierre_papel_pdf))) {
    mostrarNotificacion('No se pueden registrar avances en una orden cerrada o completada.', 'error');
    return;
  }
  const puedeLlenar = ['tecnico', 'supervisor', 'superadmin', 'admin'].includes(currentSession.viewMode);
  if (!puedeLlenar) {
    mostrarNotificacion('Solo los técnicos, supervisores y superadmins pueden registrar avances o llenar la bitácora.', 'error');
    return;
  }
  window.currentBitacoraOrdenId = id;
  window.currentBitacoraEntryId = null;
  const rango = calcularRangoFechasLaboral(10);

  // Lógica para mostrar/ocultar campos si es solo traslado
  const modalTitle = document.getElementById('modal-bitacora-title');
  const grupoHoras = document.getElementById('grupo-bitacora-horas');
  const grupoTraslados = document.getElementById('grupo-bitacora-traslados');
  const colTrasladoIda = document.getElementById('col-traslado-ida');
  const inputEntrada = document.getElementById('bitacora-entrada');
  const inputSalida = document.getElementById('bitacora-salida');

  if (isOnlyTraslado) {
    if (modalTitle) modalTitle.textContent = 'Registrar Traslado de Regreso';
    
    // Ocultar grupo de traslados numéricos
    if (grupoTraslados) grupoTraslados.style.display = 'none';
    
    // Mostrar grupo de horas y cambiar etiquetas
    if (grupoHoras) grupoHoras.style.display = 'flex';
    const lblEntrada = document.getElementById('lbl-bitacora-entrada');
    const lblSalida = document.getElementById('lbl-bitacora-salida');
    if (lblEntrada) lblEntrada.innerHTML = 'Hora de Salida <span class="required-asterisk">*</span>';
    if (lblSalida) lblSalida.innerHTML = 'Hora de Llegada <span class="required-asterisk">*</span>';
    
    // Asegurar que sean requeridos
    if (inputEntrada) inputEntrada.setAttribute('required', 'true');
    if (inputSalida) inputSalida.setAttribute('required', 'true');
  } else {
    if (modalTitle) modalTitle.textContent = 'Registrar Avance Diario';
    
    // Mostrar ambos grupos
    if (grupoHoras) grupoHoras.style.display = 'flex';
    if (grupoTraslados) grupoTraslados.style.display = 'flex';
    if (colTrasladoIda) colTrasladoIda.style.display = 'block';
    
    // Restaurar etiquetas originales
    const lblEntrada = document.getElementById('lbl-bitacora-entrada');
    const lblSalida = document.getElementById('lbl-bitacora-salida');
    if (lblEntrada) lblEntrada.innerHTML = 'Hora de Entrada <span class="required-asterisk">*</span>';
    if (lblSalida) lblSalida.innerHTML = 'Hora de Salida <span class="required-asterisk">*</span>';
    
    // Asegurar que sean requeridos
    if (inputEntrada) inputEntrada.setAttribute('required', 'true');
    if (inputSalida) inputSalida.setAttribute('required', 'true');
  }

  const fechaInput = document.getElementById('bitacora-fecha');
  if (fechaInput) {
    fechaInput.value = rango.max; // pre-selecciona el último día hábil (hoy o viernes si es fin de semana)
    if (['superadmin', 'admin'].includes(currentSession.viewMode)) {
      fechaInput.removeAttribute('min');
      fechaInput.removeAttribute('max');
      fechaInput.min = '';
      fechaInput.max = '';
    } else {
      fechaInput.min = rango.min;
      fechaInput.max = rango.max;
    }
  }

  document.getElementById('bitacora-nota').value = defaultNote || '';
  document.getElementById('bitacora-entrada').value = '';
  document.getElementById('bitacora-salida').value = '';
  document.getElementById('bitacora-horas-traslado').value = '';
  document.getElementById('bitacora-horas-regreso').value = '';
  
  if (defaultNote) {
    const tipoSelect = document.getElementById('bitacora-tipo');
    if (tipoSelect) {
      Array.from(tipoSelect.options).forEach(opt => {
        if (opt.value.toLowerCase().includes('traslado')) opt.selected = true;
      });
    }
  }
  
  resetearFotosBitacoraDraft(null, Boolean(isOnlyTraslado));
  document.getElementById('modal-bitacora-overlay').classList.add('open');
}

function iniciarReporteDesdeAsignacion(ordenId, bitacoraId) {
  if (typeof document === 'undefined') return;
  const o = ordenes.find(x => x.id === ordenId);
  if (!o) return;
  if (((o.estado === 'Completado' || o.estado === 'Cerrada' || o.estado === 'Cerrado') || o.estado === 'Cerrado' || o.estado === 'Cerrada' || o.estado === 'Finalizado')) {
    mostrarNotificacion('No se pueden registrar avances en una orden cerrada o completada.', 'error');
    return;
  }
  const puedeLlenar = ['tecnico', 'supervisor', 'superadmin', 'admin'].includes(currentSession.viewMode);
  if (!puedeLlenar) {
    mostrarNotificacion('Solo los técnicos, supervisores y superadmins pueden registrar avances o llenar la bitácora.', 'error');
    return;
  }

  const cleanId = String(bitacoraId || '').replace(/^bit-/, '').replace(/^traslado-ida-/, '').replace(/^traslado-regreso-/, '');
  let b = o.bitacora?.find(x => x.id === cleanId || x.id === bitacoraId);

  // Si no se encuentra en o.bitacora, buscar en sapi_calendario_eventos como fallback
  if (!b) {
    const localEventos = (typeof safeGetJSON === 'function')
      ? safeGetJSON('sapi_calendario_eventos', [])
      : JSON.parse(localStorage.getItem('sapi_calendario_eventos') || '[]');
    const ev = localEventos.find(x => x.id === bitacoraId || x.id === cleanId || x.id === `bit-${cleanId}`);
    if (ev) {
      const dStart = ev.start ? new Date(ev.start) : new Date();
      const dEnd = ev.end ? new Date(ev.end) : null;
      const fStr = !isNaN(dStart) ? dStart.toISOString().split('T')[0] : '';
      const hEntrada = !isNaN(dStart) ? dStart.toTimeString().substring(0, 5) : '08:00';
      const hSalida = dEnd && !isNaN(dEnd) ? dEnd.toTimeString().substring(0, 5) : '18:00';
      b = {
        id: cleanId,
        fecha: fStr,
        tecnico: ev.tecnicoNombre || ev.tecnicoId,
        tecnicoId: ev.tecnicoId,
        entrada: hEntrada,
        salida: hSalida,
        nota: ev.descripcion || '',
        realizado: false
      };
      if (!o.bitacora) o.bitacora = [];
      o.bitacora.push(b);
    }
  }

  if (!b) {
    mostrarNotificacion('No se encontró la asignación programada.', 'warning');
    return;
  }

  if (currentSession.viewMode === 'tecnico') {
    const currentUser = (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios.find(u => u && u.id === currentSession.userId) : null;
    const miTecnicoNombre = currentUser ? currentUser.nombre : (currentSession.nombre || '');
    const isMatch = (typeof matchTecnico === 'function' ? matchTecnico(b.tecnico, miTecnicoNombre) : false) ||
                    (window.matchTecnico ? window.matchTecnico(b.tecnico, miTecnicoNombre) : false) ||
                    (currentSession.userId && (b.tecnicoId === currentSession.userId || b.tecnico === currentSession.userId));
    if (!isMatch) {
      mostrarNotificacion('Solo puedes reportar tus propias asignaciones programadas.', 'error');
      return;
    }
  }

  window.currentBitacoraOrdenId = ordenId;
  window.currentBitacoraEntryId = b.id;

  // Modificar título del modal para contextualizar
  const modalTitle = document.getElementById('modal-bitacora-title');
  if (modalTitle) modalTitle.textContent = 'Reportar Trabajo de Asignación';

  const fechaInput = document.getElementById('bitacora-fecha');
  if (fechaInput) {
    let dateStr = '';
    if (typeof b.fecha === 'string') {
      dateStr = b.fecha.includes('T') ? b.fecha.split('T')[0] : b.fecha;
    } else if (b.fecha instanceof Date) {
      dateStr = b.fecha.toISOString().split('T')[0];
    }
    fechaInput.value = dateStr;
    // Permitir al técnico registrar la fecha programada sin bloqueos de rango previo
    fechaInput.removeAttribute('min');
    fechaInput.removeAttribute('max');
    fechaInput.min = '';
    fechaInput.max = '';
  }

  // Pre-rellenar horas de la asignación y limpiar la nota por defecto del supervisor
  const notaEl = document.getElementById('bitacora-nota');
  if (notaEl) {
    notaEl.value = (b.nota && !b.nota.includes('Programado por supervisor')) ? b.nota : '';
  }
  const entEl = document.getElementById('bitacora-entrada');
  if (entEl) entEl.value = b.entrada || '08:00';
  const salEl = document.getElementById('bitacora-salida');
  if (salEl) salEl.value = b.salida || '18:00';
  const htEl = document.getElementById('bitacora-horas-traslado');
  if (htEl) htEl.value = b.horas_traslado || '';
  const hrEl = document.getElementById('bitacora-horas-regreso');
  if (hrEl) hrEl.value = b.horas_regreso || '';
  
  resetearFotosBitacoraDraft(b, b.tipo === 'Traslado');
  const modalOverlay = document.getElementById('modal-bitacora-overlay');
  if (modalOverlay) modalOverlay.classList.add('open');
}
window.iniciarReporteDesdeAsignacion = iniciarReporteDesdeAsignacion;

function editarBitacora(ordenId, bitacoraId) {
  if (typeof document === 'undefined') return;
  const o = ordenes.find(x => x.id === ordenId);
  if (!o) return;
  if (((o.estado === 'Completado' || o.estado === 'Cerrada' || o.estado === 'Cerrado') || o.estado === 'Cerrado' || o.estado === 'Cerrada' || o.estado === 'Finalizado' || o.cierre_papel_pdf)) {
    mostrarNotificacion('No se pueden editar avances en una orden cerrada o completada.', 'error');
    return;
  }
  const cleanId = String(bitacoraId || '').replace(/^bit-/, '');
  const b = o.bitacora?.find(x => x.id === bitacoraId || String(x.id).replace(/^bit-/, '') === cleanId);
  if (!b) return;

  if (currentSession.viewMode === 'tecnico') {
    const currentUser = (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios.find(u => u && u.id === currentSession.userId) : null;
    const miTecnicoNombre = currentUser ? currentUser.nombre : (currentSession.nombre || '');
    const isMatch = (typeof matchTecnico === 'function' ? matchTecnico(b.tecnico, miTecnicoNombre) : false) ||
                    (window.matchTecnico ? window.matchTecnico(b.tecnico, miTecnicoNombre) : false) ||
                    (currentSession.userId && (b.tecnicoId === currentSession.userId || b.tecnico === currentSession.userId));
    if (!isMatch) {
      mostrarNotificacion('Solo puedes editar tus propios avances de bitácora.', 'error');
      return;
    }
  }

  window.currentBitacoraOrdenId = ordenId;
  window.currentBitacoraEntryId = b.id;

  // Establecer título del modal
  const modalTitle = document.getElementById('modal-bitacora-title');
  if (modalTitle) modalTitle.textContent = 'Editar Entrada de Bitácora';

  const fechaInput = document.getElementById('bitacora-fecha');
  if (fechaInput) {
    let dateStr = '';
    if (typeof b.fecha === 'string') {
      dateStr = b.fecha.includes('T') ? b.fecha.split('T')[0] : b.fecha;
    } else if (b.fecha instanceof Date) {
      dateStr = b.fecha.toISOString().split('T')[0];
    }
    fechaInput.value = dateStr;
    
    // Quitar restricciones de fecha para permitir corregir la fecha existente
    fechaInput.removeAttribute('min');
    fechaInput.removeAttribute('max');
    fechaInput.min = '';
    fechaInput.max = '';
  }

  const notaEl = document.getElementById('bitacora-nota');
  if (notaEl) notaEl.value = b.nota || '';
  const entEl = document.getElementById('bitacora-entrada');
  if (entEl) entEl.value = b.entrada || '';
  const salEl = document.getElementById('bitacora-salida');
  if (salEl) salEl.value = b.salida || '';
  const htEl = document.getElementById('bitacora-horas-traslado');
  if (htEl) htEl.value = b.horas_traslado || '';
  const hrEl = document.getElementById('bitacora-horas-regreso');
  if (hrEl) hrEl.value = b.horas_regreso || '';
  resetearFotosBitacoraDraft(b, b.tipo === 'Traslado');
  const modalOverlay = document.getElementById('modal-bitacora-overlay');
  if (modalOverlay) modalOverlay.classList.add('open');
}

function cerrarBitacora(e) {
  if (typeof document === 'undefined') return;
  if (e && (e.target === document.getElementById('modal-bitacora-overlay') || e.target?.classList?.contains('modal-overlay'))) return;
  document.getElementById('modal-bitacora-overlay').classList.remove('open');
}

function actualizarEventoCalendarioDesdeBitacora(orden, bitacoraEntry) {
  if (typeof localStorage === 'undefined' || !orden || !bitacoraEntry) return;
  try {
    const localEventos = (typeof safeGetJSON === 'function')
      ? safeGetJSON('sapi_calendario_eventos', [])
      : JSON.parse(localStorage.getItem('sapi_calendario_eventos') || '[]');
    
    // Buscar si ya existe el evento por ID
    let idx = localEventos.findIndex(x => x.id === bitacoraEntry.id || x.id === `bit-${bitacoraEntry.id}` || String(x.id).replace('bit-', '') === String(bitacoraEntry.id).replace('bit-', ''));
    
    // Si no existe por ID, buscamos si hay algún evento de esta orden en el mismo día y técnico
    if (idx === -1 && bitacoraEntry.fecha) {
      const bitDate = bitacoraEntry.fecha ? (bitacoraEntry.fecha.includes('T') ? bitacoraEntry.fecha.split('T')[0] : bitacoraEntry.fecha) : '';
      idx = localEventos.findIndex(x => 
        x.ordenId === orden.id && 
        (x.start && x.start.substring(0, 10) === bitDate) &&
        ((typeof matchTecnico === 'function' ? matchTecnico(x.tecnicoNombre, bitacoraEntry.tecnico) : false) ||
         (window.matchTecnico ? window.matchTecnico(x.tecnicoNombre, bitacoraEntry.tecnico) : false) ||
         x.tecnicoNombre === bitacoraEntry.tecnico)
      );
    }

    let color = '#ef4444'; // Rojo: Trabajo realizado sin asignación
    if (bitacoraEntry.realizado === false || (bitacoraEntry.nota && bitacoraEntry.nota.includes('Programado por supervisor') && bitacoraEntry.realizado !== true)) {
      color = '#8b5cf6'; // Morado: Asignación programada (Pendiente)
    } else if (bitacoraEntry.realizado === true) {
      if (bitacoraEntry.programadoEntrada) {
        const isAligned = !bitacoraEntry.desviacion || bitacoraEntry.desviacion === 'Alineado' || bitacoraEntry.desviacion === '0m';
        color = isAligned ? '#10b981' : '#3b82f6'; // Verde o Azul
      } else {
        color = '#ef4444'; // Rojo: Trabajo realizado sin asignación
      }
    }

    const entradaHora = bitacoraEntry.entrada || '08:00';
    const salidaHora = bitacoraEntry.salida || '18:00';
    const dateStr = bitacoraEntry.fecha ? (bitacoraEntry.fecha.includes('T') ? bitacoraEntry.fecha.split('T')[0] : bitacoraEntry.fecha) : new Date().toISOString().split('T')[0];
    const startISO = `${dateStr}T${entradaHora}:00`;
    
    let endDateStr = dateStr;
    if (bitacoraEntry.salida && bitacoraEntry.entrada && bitacoraEntry.salida < bitacoraEntry.entrada) {
      const dObj = new Date(dateStr + 'T00:00:00');
      dObj.setDate(dObj.getDate() + 1);
      endDateStr = dObj.toISOString().split('T')[0];
    }
    const endISO = `${endDateStr}T${salidaHora}:00`;

    const bTecNorm = (bitacoraEntry.tecnico || '').toLowerCase().trim();
    const usr = (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios.find(u => {
      if (!u) return false;
      const uNorm = (u.nombre || '').toLowerCase().trim();
      if (!uNorm) return false;
      return uNorm === bTecNorm || uNorm.includes(bTecNorm) || bTecNorm.includes(uNorm) || (u.id === bitacoraEntry.tecnicoId);
    }) : null;
    const tecnicoId = usr ? usr.id : (bitacoraEntry.tecnicoId || null);

    const eventTitle = `${(bitacoraEntry.tecnico || 'Téc').split(' ')[0]} | ${orden.cliente}`;

    const eventoObj = {
      id: idx > -1 ? localEventos[idx].id : (bitacoraEntry.id ? (String(bitacoraEntry.id).startsWith('bit-') ? bitacoraEntry.id : `bit-${bitacoraEntry.id}`) : crypto.randomUUID()),
      titulo: eventTitle,
      start: new Date(startISO).toISOString(),
      end: new Date(endISO).toISOString(),
      tipo: 'Servicio',
      tecnicoId: tecnicoId,
      tecnicoNombre: bitacoraEntry.tecnico,
      ordenId: orden.id,
      descripcion: bitacoraEntry.nota || '',
      color: color,
      todoElDia: false,
      allDay: false
    };

    if (idx > -1) {
      localEventos[idx] = eventoObj;
    } else {
      localEventos.push(eventoObj);
    }

    localStorage.setItem('sapi_calendario_eventos', JSON.stringify(localEventos));
    if (window.pushToSupabase) {
      try {
        const p = window.pushToSupabase('calendario_eventos', eventoObj);
        if (p && typeof p.catch === 'function') p.catch(e => console.warn('[Calendario] Push error:', e?.message || e));
      } catch (errP) {
        console.warn('[Calendario] Push error:', errP?.message || errP);
      }
    }
  } catch(e) {
    console.error('Error al sincronizar evento en calendario_eventos:', e);
  }
}

async function guardarNotaBitacora() {
  if (typeof document === 'undefined') return;
  const puedeLlenar = ['tecnico', 'supervisor', 'superadmin', 'admin'].includes(currentSession.viewMode);
  if (!puedeLlenar) {
    mostrarNotificacion('Solo los técnicos, supervisores y superadmins pueden registrar avances o llenar la bitácora.', 'error');
    return;
  }
  const o = ordenes.find(x => x.id === window.currentBitacoraOrdenId);
  if (!o) return;
  if (o.cierre_papel_pdf) {
    mostrarNotificacion('No se pueden registrar avances en una orden cerrada o completada.', 'error');
    return;
  }
  
  const fecha = document.getElementById('bitacora-fecha').value;
  const nota = document.getElementById('bitacora-nota').value.trim();
  const entrada = document.getElementById('bitacora-entrada').value;
  const salida = document.getElementById('bitacora-salida').value;
  const horasTraslado = document.getElementById('bitacora-horas-traslado').value;
  const horasRegreso = document.getElementById('bitacora-horas-regreso').value;
  
  if (!fecha || !nota || !entrada || !salida) {
    mostrarNotificacion('Todos los campos son obligatorios (fecha, nota, hora de salida y hora de llegada).', 'warning');
    return;
  }

  const fechaClean = fecha.includes('T') ? fecha.split('T')[0] : fecha;
  const fechaISO = `${fechaClean}T12:00:00.000Z`;

  const isAdmin = ['superadmin', 'admin'].includes(currentSession.viewMode);
  const isTraslado = document.getElementById('modal-bitacora-title')?.textContent === 'Registrar Traslado de Regreso';
  const existingBitForType = (window.currentBitacoraEntryId && Array.isArray(o.bitacora))
    ? o.bitacora.find(x => x.id === window.currentBitacoraEntryId || String(x.id).replace(/^bit-/, '') === String(window.currentBitacoraEntryId).replace(/^bit-/, ''))
    : null;
  const draftFotos = (typeof window !== 'undefined' && window._bitacoraFotosDraft) ? window._bitacoraFotosDraft : {};
  const isTrasladoFotos = isTraslado || Boolean(existingBitForType && existingBitForType.tipo === 'Traslado') || Boolean(draftFotos.isTraslado);
  const hasFotosUI = Boolean(document.getElementById('grupo-bitacora-fotos'));
  if (!isTrasladoFotos && hasFotosUI && (!draftFotos.entrada || !draftFotos.salida)) {
    mostrarNotificacion('Las fotos de Entrada y Salida son obligatorias para guardar la bitácora de servicio.', 'warning');
    return;
  }
  let hrsRegCalc = horasRegreso ? parseFloat(horasRegreso) : null;
  if (isTraslado && entrada && salida) {
    const [hE, mE] = entrada.split(':').map(Number);
    const [hS, mS] = salida.split(':').map(Number);
    let diff = (hS * 60 + mS) - (hE * 60 + mE);
    if (diff < 0) diff += 24 * 60;
    hrsRegCalc = parseFloat((diff / 60).toFixed(2));
  }

  if (!isAdmin) {
    if (isTraslado) {
      let lastDateStr = o.firma_cliente_fecha || o.firma_tecnico_fecha;
      if (!lastDateStr) {
        if (o.bitacora && o.bitacora.length > 0) {
          const validEntries = o.bitacora.filter(b => b.id !== window.currentBitacoraEntryId && b.tipo !== 'Aviso del Sistema');
          if (validEntries.length > 0) {
            validEntries.sort((a,b) => new Date(b.fecha) - new Date(a.fecha));
            lastDateStr = validEntries[0].fecha;
          }
        }
      }
      if (!lastDateStr) lastDateStr = o.fecha;
      
      if (lastDateStr) {
        const dCierre = new Date(lastDateStr);
        dCierre.setHours(0,0,0,0);
        
        const dSeleccionada = new Date(fechaClean + 'T00:00:00'); // Tratar la fecha seleccionada en local
        const diffTime = dSeleccionada.getTime() - dCierre.getTime();
        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
        
        if (diffDays < 0 || diffDays > 2) {
          mostrarNotificacion('La fecha del traslado no puede exceder los 2 días después de la firma o el último trabajo reportado.', 'error');
          return;
        }
      }
    } else {
      // Validar que esté dentro del rango hábil permitido (solo para creaciones libres no asignadas)
      if (!window.currentBitacoraEntryId) {
        const rango = calcularRangoFechasLaboral(10);
        if (fechaClean < rango.min || fechaClean > rango.max) {
          mostrarNotificacion('La fecha seleccionada está fuera del rango permitido.', 'error');
          return;
        }
      }
    }
  }
  
  const currentUser = (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios.find(u => u && u.id === currentSession.userId) : null;
  const nombreTecnico = currentUser ? currentUser.nombre : (currentSession.nombre || 'Usuario');
  const tecnicoDestino = window.currentBitacoraEntryId && o.bitacora ? 
      (o.bitacora.find(x => x.id === window.currentBitacoraEntryId)?.tecnico || nombreTecnico) : 
      nombreTecnico;

  if (!o.bitacora) o.bitacora = [];

  let esAsignacionPendiente = false;
  if (window.currentBitacoraEntryId) {
    const curClean = String(window.currentBitacoraEntryId).replace(/^bit-/, '');
    const bIndex = o.bitacora.findIndex(x => x.id === window.currentBitacoraEntryId || String(x.id).replace(/^bit-/, '') === curClean);
    if (bIndex >= 0) {
      window.currentBitacoraEntryId = o.bitacora[bIndex].id;
      const bObj = o.bitacora[bIndex];
      if (bObj.realizado === false || (bObj.nota && bObj.nota.includes('Programado por supervisor') && bObj.realizado !== true)) {
        esAsignacionPendiente = true;
      }
    }
  } else if (fecha && o.bitacora) {
    // Si el técnico no abrió desde la tarjeta sino desde el botón "Agregar Avance",
    // vincular automáticamente la asignación pendiente si existe para esta misma fecha y técnico.
    const bitDate = fechaClean;
    const pendIdx = o.bitacora.findIndex(x => {
      if (x.realizado === true) return false;
      const xDate = x.fecha ? (x.fecha.includes('T') ? x.fecha.split('T')[0] : x.fecha) : '';
      if (xDate !== bitDate) return false;
      return (typeof matchTecnico === 'function' ? matchTecnico(x.tecnico, tecnicoDestino) : false) ||
             (window.matchTecnico ? window.matchTecnico(x.tecnico, tecnicoDestino) : false) ||
             x.tecnico === tecnicoDestino;
    });
    if (pendIdx >= 0) {
      window.currentBitacoraEntryId = o.bitacora[pendIdx].id;
      esAsignacionPendiente = true;
    }
  }

  // Validación de empalme de horarios (no permitir que el técnico repita horario con trabajos ya realizados)
  if (entrada && salida) {
    const doOverlap = (e1, s1, e2, s2) => {
      if (!e1 || !s1 || !e2 || !s2) return false;
      const toMin = (t) => { const [h,m] = t.split(':').map(Number); return h*60+m; };
      let mE1 = toMin(e1), mS1 = toMin(s1);
      let mE2 = toMin(e2), mS2 = toMin(s2);
      if (mS1 <= mE1) mS1 += 24*60;
      if (mS2 <= mE2) mS2 += 24*60;
      return (mE1 < mS2 && mE2 < mS1);
    };

    let empalme = null;
    for (const ord of ordenes) {
      if (!ord.bitacora) continue;
      for (const bit of ord.bitacora) {
        if (bit.id === window.currentBitacoraEntryId) continue; // Ignorar el mismo registro si estamos editando
        if (bit.realizado === false) continue; // Ignorar asignaciones pendientes no realizadas de supervisor
        const isSameTec = (typeof matchTecnico === 'function' ? matchTecnico(bit.tecnico, tecnicoDestino) : false) ||
                          (window.matchTecnico ? window.matchTecnico(bit.tecnico, tecnicoDestino) : false) ||
                          bit.tecnico === tecnicoDestino;
        if (!isSameTec) continue; // Solo validar registros del mismo técnico
        
        try {
          const bitDate = bit.fecha ? (bit.fecha.includes('T') ? bit.fecha.split('T')[0] : bit.fecha) : '';
          if (bitDate === fechaClean) { // Si están en la misma fecha
            if (doOverlap(entrada, salida, bit.entrada, bit.salida)) {
              empalme = { ordenFolio: ord.folio || ord.id, entrada: bit.entrada, salida: bit.salida };
              break;
            }
          }
        } catch(e){}
      }
      if (empalme) break;
    }

    if (empalme) {
      mostrarNotificacion(`Horario empalmado con otro registro tuyo de ${empalme.entrada} a ${empalme.salida} (Orden: ${empalme.ordenFolio}).`, 'error');
      return;
    }
  }

  if (window.currentBitacoraEntryId && !esAsignacionPendiente) {
    // MODO EDICIÓN REAL (de una bitácora ya reportada previamente)
    const curClean = String(window.currentBitacoraEntryId).replace(/^bit-/, '');
    const bIndex = o.bitacora.findIndex(x => x.id === window.currentBitacoraEntryId || String(x.id).replace(/^bit-/, '') === curClean);
    if (bIndex >= 0) {
      o.bitacora[bIndex].fecha = fechaISO;
      o.bitacora[bIndex].nota = nota;
      o.bitacora[bIndex].entrada = entrada;
      o.bitacora[bIndex].salida = salida;
      o.bitacora[bIndex].horas_traslado = horasTraslado ? parseFloat(horasTraslado) : null;
      o.bitacora[bIndex].horas_regreso = hrsRegCalc !== null ? hrsRegCalc : (horasRegreso ? parseFloat(horasRegreso) : null);
      o.bitacora[bIndex].realizado = true;
      if (hasFotosUI || draftFotos.entrada || draftFotos.salida) {
        o.bitacora[bIndex].fotoEntrada = draftFotos.entrada || null;
        o.bitacora[bIndex].fotoEntradaMeta = draftFotos.entradaMeta || null;
        o.bitacora[bIndex].fotoSalida = draftFotos.salida || null;
        o.bitacora[bIndex].fotoSalidaMeta = draftFotos.salidaMeta || null;
      }
      actualizarEventoCalendarioDesdeBitacora(o, o.bitacora[bIndex]);
    }
  } else {
    // MODO CREACIÓN NUEVA (o reporte de asignación pendiente)
    let progEntrada = '';
    let progSalida = '';
    let desviacionStr = null;
    let bObjRef = null;

    if (esAsignacionPendiente) {
      const curClean = String(window.currentBitacoraEntryId).replace(/^bit-/, '');
      const bObj = o.bitacora.find(x => x.id === window.currentBitacoraEntryId || String(x.id).replace(/^bit-/, '') === curClean);
      if (bObj) {
        bObjRef = bObj;
        progEntrada = bObj.entrada || '';
        progSalida = bObj.salida || '';
        
        if (progEntrada && progSalida && entrada && salida) {
          const toMin = (t) => {
            const [h, m] = t.split(':').map(Number);
            return h * 60 + m;
          };
          let minReal = toMin(salida) - toMin(entrada);
          if (minReal < 0) minReal += 24 * 60;
          
          let minProg = toMin(progSalida) - toMin(progEntrada);
          if (minProg < 0) minProg += 24 * 60;
          
          const diffMin = minReal - minProg;
          
          if (diffMin === 0) {
            desviacionStr = 'Alineado';
          } else {
            const absMin = Math.abs(diffMin);
            const hrs = Math.floor(absMin / 60);
            const mns = absMin % 60;
            const sign = diffMin > 0 ? '+' : '-';
            desviacionStr = `${sign}${hrs > 0 ? hrs + 'h ' : ''}${mns > 0 ? mns + 'm' : ''}`.trim();
            if (desviacionStr === sign) desviacionStr = 'Alineado'; // fallback
          }
        }
      }
      // Eliminar el pendiente programado original y limpiar cualquier duplicado en la misma fecha para este técnico
      o.bitacora = o.bitacora.filter(x => {
        if (x.id === window.currentBitacoraEntryId || String(x.id).replace(/^bit-/, '') === curClean) return false;
        if (x.realizado === false) {
          const xDate = x.fecha ? (x.fecha.includes('T') ? x.fecha.split('T')[0] : x.fecha) : '';
          const matchT = (typeof matchTecnico === 'function' ? matchTecnico(x.tecnico, tecnicoDestino) : false) ||
                         (window.matchTecnico ? window.matchTecnico(x.tecnico, tecnicoDestino) : false) ||
                         x.tecnico === tecnicoDestino;
          if (xDate === fechaClean && matchT) return false;
        }
        return true;
      });
    }

    // Insertar reporte de trabajo limpio y realizado
    const nuevaEntrada = {
      id: esAsignacionPendiente ? window.currentBitacoraEntryId : crypto.randomUUID(),
      fecha: fechaISO,
      nota: nota,
      entrada: entrada,
      salida: salida,
      tecnico: tecnicoDestino,
      realizado: true,
      programadoEntrada: progEntrada || null,
      programadoSalida: progSalida || null,
      desviacion: desviacionStr || null,
      programadoHorasTraslado: bObjRef ? bObjRef.horas_traslado : null,
      programadoHorasRegreso: bObjRef ? bObjRef.horas_regreso : null,
      fecha_inicio_traslado: bObjRef ? bObjRef.fecha_inicio_traslado : null,
      hora_inicio: bObjRef ? bObjRef.hora_inicio : null,
      fecha_fin_regreso: bObjRef ? bObjRef.fecha_fin_regreso : null,
      hora_fin_regreso: bObjRef ? bObjRef.hora_fin_regreso : null,
      horas_traslado: horasTraslado ? parseFloat(horasTraslado) : (bObjRef ? bObjRef.horas_traslado : null),
      horas_regreso: hrsRegCalc !== null ? hrsRegCalc : (horasRegreso ? parseFloat(horasRegreso) : (bObjRef ? bObjRef.horas_regreso : null)),
      tipo: bObjRef ? bObjRef.tipo : (isTraslado ? 'Traslado' : 'Servicio'),
      fotoEntrada: draftFotos.entrada || (bObjRef ? (bObjRef.fotoEntrada || null) : null),
      fotoEntradaMeta: draftFotos.entradaMeta || (bObjRef ? (bObjRef.fotoEntradaMeta || null) : null),
      fotoSalida: draftFotos.salida || (bObjRef ? (bObjRef.fotoSalida || null) : null),
      fotoSalidaMeta: draftFotos.salidaMeta || (bObjRef ? (bObjRef.fotoSalidaMeta || null) : null)
    };
    o.bitacora.push(nuevaEntrada);
    actualizarEventoCalendarioDesdeBitacora(o, nuevaEntrada);
  }
  
  // Asegurar que el técnico que llena o reporta la bitácora quede vinculado a la orden
  if (!o.tecnicosAsignados || !Array.isArray(o.tecnicosAsignados)) {
    o.tecnicosAsignados = [];
  }
  const myUserId = (typeof currentSession !== 'undefined' && currentSession) ? currentSession.userId : null;
  const myTecName = (typeof currentSession !== 'undefined' && currentSession && currentSession.name) ||
                    (typeof resolveTecnicoNombre === 'function' && myUserId ? resolveTecnicoNombre(myUserId) : null) ||
                    (typeof window !== 'undefined' && typeof window.resolveTecnicoNombre === 'function' && myUserId ? window.resolveTecnicoNombre(myUserId) : null) ||
                    tecnicoDestino;
  if (myTecName && myTecName !== myUserId) {
    const normMyName = myTecName.toLowerCase().trim();
    if (!o.tecnicosAsignados.some(t => (t || '').toLowerCase().trim() === normMyName)) {
      o.tecnicosAsignados.push(myTecName);
    }
  }
  if (tecnicoDestino) {
    if (!o.tecnico) {
      o.tecnico = tecnicoDestino;
    } else {
      const tecs = String(o.tecnico).split(',').map(s => s.trim().toLowerCase());
      if (!tecs.some(t => t === tecnicoDestino.toLowerCase() || t.includes(tecnicoDestino.toLowerCase()) || tecnicoDestino.toLowerCase().includes(t))) {
        o.tecnico = (o.tecnico + ', ' + tecnicoDestino).trim();
      }
    }
  }

  const estadoPrevio = String(o.estado || '').trim().toLowerCase();
  if (estadoPrevio !== 'cerrada' && estadoPrevio !== 'cerrado' && !o.cierre_papel_pdf) {
    o.estado = calcularEstadoOrden(o);
  }
  o._synced = false;
  
  if (typeof window !== 'undefined' && Array.isArray(window.ordenes)) {
    const wIdx = window.ordenes.findIndex(x => x.id === o.id);
    if (wIdx >= 0) window.ordenes[wIdx] = o;
    else window.ordenes.push(o);
  }

  safeSetJSON('sapi_ordenes', ordenes);
  let pushRes = null;
  let pushFailed = false;
  if (window.pushToSupabase) {
    try {
      pushRes = await window.pushToSupabase('ordenes', o);
    } catch (errP) {
      pushFailed = true;
      console.warn('[Bitácora] Push error:', errP?.message || errP);
      if (typeof window.addToSyncQueue === 'function') window.addToSyncQueue('ordenes', 'upsert', o);
    }
  }

  if (window.trackTelemetryEvent) {
    const act = window.currentBitacoraEntryId ? 'Edición de Avance (Bitácora)' : 'Registro de Avance (Bitácora)';
    window.trackTelemetryEvent(act, { id: o.id, folio: o.folio, cliente: o.cliente });
  }
  
  const isPendingCloud = pushFailed || Boolean(pushRes && (pushRes.offlineQueued || pushRes.partialSync));
  mostrarNotificacion(
    isPendingCloud
      ? 'Avance guardado localmente. Pendiente de sincronizar a la nube al recuperar conexión.'
      : (window.currentBitacoraEntryId ? 'Bitácora actualizada.' : 'Entrada de bitácora guardada.'),
    isPendingCloud ? 'warning' : 'success'
  );
  cerrarBitacora();
  verDetalle(o.id); // Recargar modal
  renderTabla();
  renderTabla('servicios');
  if (typeof renderCalendario === 'function') {
    renderCalendario();
  } else if (typeof window !== 'undefined' && typeof window.renderCalendario === 'function') {
    window.renderCalendario();
  }
}


export {
  calcularRangoFechasLaboral,
  resetearFotosBitacoraDraft,
  renderFotosBitacoraPreview,
  limpiarFotoBitacora,
  procesarFotoBitacoraInput,
  capturarFotoBitacoraCamara,
  abrirBitacora,
  iniciarReporteDesdeAsignacion,
  editarBitacora,
  cerrarBitacora,
  actualizarEventoCalendarioDesdeBitacora,
  guardarNotaBitacora
};

if (typeof window !== "undefined") {
  window.calcularRangoFechasLaboral = calcularRangoFechasLaboral;
  window.resetearFotosBitacoraDraft = resetearFotosBitacoraDraft;
  window.renderFotosBitacoraPreview = renderFotosBitacoraPreview;
  window.limpiarFotoBitacora = limpiarFotoBitacora;
  window.procesarFotoBitacoraInput = procesarFotoBitacoraInput;
  window.capturarFotoBitacoraCamara = capturarFotoBitacoraCamara;
  window.abrirBitacora = abrirBitacora;
  window.iniciarReporteDesdeAsignacion = iniciarReporteDesdeAsignacion;
  window.editarBitacora = editarBitacora;
  window.cerrarBitacora = cerrarBitacora;
  window.actualizarEventoCalendarioDesdeBitacora = actualizarEventoCalendarioDesdeBitacora;
  window.guardarNotaBitacora = guardarNotaBitacora;
  window.OrdenesBitacora = {
    calcularRangoFechasLaboral,
    resetearFotosBitacoraDraft,
    renderFotosBitacoraPreview,
    limpiarFotoBitacora,
    procesarFotoBitacoraInput,
    capturarFotoBitacoraCamara,
    abrirBitacora,
    iniciarReporteDesdeAsignacion,
    editarBitacora,
    cerrarBitacora,
    actualizarEventoCalendarioDesdeBitacora,
    guardarNotaBitacora
  };
}
