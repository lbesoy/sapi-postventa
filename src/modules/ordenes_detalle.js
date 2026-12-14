/**
 * Módulo de Detalle, Evidencias Fotográficas y Canvas de Firmas de Órdenes - Eurorep / SAPI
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
  if (typeof window.maquinaria === "undefined") window.maquinaria = [];
  if (typeof window.clientes === "undefined") window.clientes = [];
  if (typeof window.currentSession === "undefined") window.currentSession = { userId: "", viewMode: "consulta" };
}

// ===== EVIDENCIA FOTOGRÁFICA Y STORAGE =====
function renderEvidenciasFotograficas(o) {
  if (typeof document === 'undefined' && !o) return '';
  const ev = o.evidencias || { fotoInicio: null, fotoFin: null, adicionales: [] };
  const adicionales = ev.adicionales || [];
  const isClosed = (
    (o.estado === 'Completado' || o.estado === 'Cerrada' || o.estado === 'Cerrado') || 
    o.estado === 'Cerrado' || 
    o.estado === 'Cerrada' || 
    o.estado === 'Finalizado' || 
    o.estado === 'Refacciones pendientes' || 
    o.cierre_papel_pdf ||
    (!(!o.firma_cliente_base64 || o.firma_cliente_base64 === '__DELETED__') && o.firma_cliente_base64 !== '__DELETED__') || 
    (!(!o.firma_tecnico_base64 || o.firma_tecnico_base64 === '__DELETED__') && o.firma_tecnico_base64 !== '__DELETED__')
  );
  
  const tieneInicio = !!ev.fotoInicio;
  const tieneFin = !!ev.fotoFin;
  const tieneUbicacionSitio = !!(o.ubicacion_sitio && o.ubicacion_sitio.trim());
  const tieneOperador = !!(o.operador && o.operador.trim());
  const listos = tieneInicio && tieneFin && tieneUbicacionSitio && tieneOperador;

  let alertHtml = '';
  if (listos) {
    alertHtml = `
      <div style="background:rgba(16,185,129,0.08); border:1px solid rgba(16,185,129,0.2); color:#10b981; border-radius:8px; padding:0.75rem 1rem; font-size:0.8rem; margin-bottom:1rem; display:flex; align-items:center; gap:0.5rem; font-weight:600;">
        <i data-lucide="check-circle" style="width:16px;height:16px;"></i> Requisitos y evidencias cargadas correctamente. Firma de conformidad habilitada.
      </div>
    `;
  } else {
    let faltantes = [];
    if (!tieneUbicacionSitio) faltantes.push("la Ubicación en Sitio");
    if (!tieneOperador) faltantes.push("el Operador");
    if (!tieneInicio || !tieneFin) faltantes.push("la Foto de Inicio y Fin");

    alertHtml = `
      <div style="background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.2); color:#d97706; border-radius:8px; padding:0.75rem 1rem; font-size:0.8rem; margin-bottom:1rem; display:flex; align-items:center; gap:0.5rem; font-weight:600;">
        <i data-lucide="alert-triangle" style="width:16px;height:16px;"></i> Se requiere registrar: ${faltantes.join(', ')} para poder firmar y completar el servicio.
      </div>
    `;
  }

  const evMeta = (ev && ev.metadata && typeof ev.metadata === 'object') ? ev.metadata : {};
  const renderFotoMetaBadge = (meta) => {
    if (!meta || !meta.fechaFoto) return '';
    const isVerified = meta.origen !== 'galeria_sin_exif';
    const bg = isVerified ? 'rgba(34,197,94,0.12)' : 'rgba(245,158,11,0.14)';
    const color = isVerified ? '#16a34a' : '#d97706';
    const border = isVerified ? 'rgba(34,197,94,0.28)' : 'rgba(245,158,11,0.32)';
    const badgeLabel = meta.origenBadge || (meta.tieneExif ? 'EXIF' : 'Sin EXIF');
    return `<div style="font-size:0.66rem; font-weight:600; color:${color}; background:${bg}; border:1px solid ${border}; border-radius:999px; padding:1px 7px; display:inline-flex; align-items:center; gap:4px; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="Fecha detectada: ${meta.fechaFoto} (${badgeLabel})"><span>●</span> ${meta.fechaFoto} · ${badgeLabel}</div>`;
  };

  const renderTarjetaFoto = (titulo, tipo, url, obligatoria) => {
    const isConsulta = currentSession.viewMode === 'consulta' || isClosed;
    const uploadBtn = isConsulta ? '' : `
      <div style="display:flex; gap:0.4rem; margin-top:0.5rem; width:100%; justify-content:center;">
        <button type="button" class="btn-primary" onclick="window.tomarFotoNativaEvidencia('${o.id}', '${tipo}')" style="font-size:0.72rem; min-height:auto; padding:0.35rem 0.65rem; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; gap:0.3rem;" title="Tomar foto con cámara">
          <i data-lucide="camera" style="width:13px;height:13px;"></i> Cámara
        </button>
        <label class="btn-secondary" style="font-size:0.72rem; min-height:auto; padding:0.35rem 0.65rem; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; gap:0.3rem; margin:0;" title="Subir desde galería o archivos">
          <i data-lucide="image" style="width:13px;height:13px;"></i> Galería
          <input type="file" accept="image/*" onchange="subirEvidenciaFoto('${o.id}', '${tipo}', this)" style="display:none;" />
        </label>
      </div>
    `;

    const hasImage = !!url;
    const cardMeta = hasImage ? evMeta[tipo] : null;

    return `
      <div style="flex:1; min-width:200px; background:var(--bg-body); border:1px solid var(--border); border-radius:8px; padding:1rem; display:flex; flex-direction:column; align-items:center; gap:0.5rem; box-shadow:0 2px 5px rgba(0,0,0,0.02); transition:var(--transition); position:relative;">
        <div style="font-size:0.72rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.5px; display:flex; align-items:center; gap:0.25rem;">
          ${obligatoria ? '<span style="color:var(--red); font-size:1.1rem; line-height:0.5; margin-right:2px;">*</span>' : ''} ${titulo}
        </div>
        <div style="width:100%; height:130px; border-radius:6px; border:1px solid var(--border); overflow:hidden; background:var(--bg-card); display:flex; justify-content:center; align-items:center; position:relative;">
          ${hasImage 
            ? `<img src="${url}" style="width:100%; height:100%; object-fit:cover; cursor:pointer;" onclick="window.previsualizarImagenCompleta('${url}', '${titulo}')" title="Haga clic para ver en pantalla completa" />
               ${isConsulta ? '' : `
                 <button type="button" onclick="eliminarEvidenciaFoto('${o.id}', '${tipo}', '${url}')" style="position:absolute; top:4px; right:4px; width:24px; height:24px; border-radius:50%; background:rgba(239,68,68,0.9); border:none; color:white; display:flex; justify-content:center; align-items:center; cursor:pointer; box-shadow:0 2px 4px rgba(0,0,0,0.15);" title="Eliminar evidencia">
                   <i data-lucide="trash-2" style="width:12px;height:12px;"></i>
                 </button>
               `}
              ` 
            : `<div style="color:var(--text-muted); opacity:0.5; text-align:center; font-size:0.75rem; display:flex; flex-direction:column; gap:0.25rem; align-items:center; justify-content:center;">
                 <i data-lucide="camera" style="width:24px;height:24px;"></i>
                 <span>Sin imagen cargada</span>
               </div>`
          }
        </div>
        ${renderFotoMetaBadge(cardMeta)}
        ${uploadBtn}
      </div>
    `;
  };

  const renderAdicionalesHtml = () => {
    const isConsulta = currentSession.viewMode === 'consulta' || isClosed;
    const uploadBtn = isConsulta ? '' : `
      <div style="display:flex; gap:0.5rem;">
        <button type="button" onclick="window.tomarFotoNativaEvidencia('${o.id}', 'adicional')" style="display:flex; flex-shrink:0; width:100px; height:100px; border:2px dashed var(--accent); border-radius:6px; background:rgba(232, 130, 12, 0.04); flex-direction:column; gap:0.25rem; align-items:center; justify-content:center; cursor:pointer; color:var(--accent); transition:var(--transition); position:relative; box-shadow:0 2px 4px rgba(0,0,0,0.01); margin:0; outline:none;" title="Tomar foto con cámara">
          <i data-lucide="camera" style="width:18px;height:18px;"></i>
          <span style="font-size:0.65rem; font-weight:700;">+ Cámara</span>
        </button>
        <label style="display:flex; flex-shrink:0; width:100px; height:100px; border:2px dashed var(--border); border-radius:6px; background:var(--bg-body); flex-direction:column; gap:0.25rem; align-items:center; justify-content:center; cursor:pointer; color:var(--text-muted); transition:var(--transition); position:relative; box-shadow:0 2px 4px rgba(0,0,0,0.01); margin:0;" onmouseover="this.style.borderColor='var(--accent)';" onmouseout="this.style.borderColor='var(--border)';" title="Subir foto desde galería">
          <i data-lucide="image" style="width:18px;height:18px;"></i>
          <span style="font-size:0.65rem; font-weight:600;">+ Galería</span>
          <input type="file" accept="image/*" onchange="subirEvidenciaFoto('${o.id}', 'adicional', this)" style="display:none;" />
        </label>
      </div>
    `;

    const adicMetaMap = (evMeta && evMeta.adicionales && typeof evMeta.adicionales === 'object') ? evMeta.adicionales : {};
    const fotosList = adicionales.map((url, idx) => {
      const mAdic = adicMetaMap[url];
      const badgeShort = mAdic ? `<span style="position:absolute; bottom:3px; left:3px; right:3px; font-size:0.56rem; font-weight:700; color:#fff; background:${mAdic.origen === 'galeria_sin_exif' ? 'rgba(217,119,6,0.88)' : 'rgba(15,23,42,0.78)'}; padding:1px 4px; border-radius:4px; text-align:center; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${mAdic.fechaFoto || ''} (${mAdic.origenBadge || ''})">${mAdic.origenBadge || ''}</span>` : '';
      return `
      <div style="width:100px; height:100px; border-radius:6px; border:1px solid var(--border); overflow:hidden; position:relative; background:var(--bg-card); flex-shrink:0;">
        <img src="${url}" style="width:100%; height:100%; object-fit:cover; cursor:pointer;" onclick="window.previsualizarImagenCompleta('${url}', 'Evidencia Adicional ${idx + 1}')" />
        ${badgeShort}
        ${isConsulta ? '' : `
          <button type="button" onclick="eliminarEvidenciaFoto('${o.id}', 'adicional', '${url}')" style="position:absolute; top:3px; right:3px; width:18px; height:18px; border-radius:50%; background:rgba(239,68,68,0.95); border:none; color:white; display:flex; justify-content:center; align-items:center; cursor:pointer; box-shadow:0 1px 3px rgba(0,0,0,0.2);" title="Eliminar foto">
            <i data-lucide="trash-2" style="width:10px;height:10px;"></i>
          </button>
        `}
      </div>
    `;
    }).join('');

    return `
      <div style="display:flex; flex-wrap:wrap; gap:0.75rem; margin-top:0.75rem; align-items:center;">
        ${fotosList}
        ${uploadBtn}
      </div>
    `;
  };

  // === VISTA DE IMPRESIÓN PARA EVIDENCIAS (FOTOS GRANDES Y LIMPIAS) ===
  let printEvidenciasHtml = '';
  if (tieneInicio || tieneFin || adicionales.length > 0) {
    printEvidenciasHtml += `
      <div style="display:flex; flex-direction:column; gap:1.5rem; margin-top:0.5rem;">
        <div style="display:flex; gap:1.5rem; flex-wrap:wrap;">
    `;

    if (tieneInicio) {
      printEvidenciasHtml += `
        <div style="flex:1; min-width:280px; border:1px solid #d1d5db; border-radius:6px; padding:0.75rem; background:#f9fafb; text-align:center;">
          <div style="font-size:0.75rem; font-weight:700; color:#374151; margin-bottom:0.5rem; text-transform:uppercase;">Foto de Inicio (Entrada)</div>
          <div style="height:220px; background:#fff; border:1px solid #e5e7eb; border-radius:4px; display:flex; justify-content:center; align-items:center; overflow:hidden;">
            <img src="${ev.fotoInicio}" style="max-width:100%; max-height:100%; object-fit:contain;" />
          </div>
        </div>
      `;
    }

    if (tieneFin) {
      printEvidenciasHtml += `
        <div style="flex:1; min-width:280px; border:1px solid #d1d5db; border-radius:6px; padding:0.75rem; background:#f9fafb; text-align:center;">
          <div style="font-size:0.75rem; font-weight:700; color:#374151; margin-bottom:0.5rem; text-transform:uppercase;">Foto de Fin (Salida)</div>
          <div style="height:220px; background:#fff; border:1px solid #e5e7eb; border-radius:4px; display:flex; justify-content:center; align-items:center; overflow:hidden;">
            <img src="${ev.fotoFin}" style="max-width:100%; max-height:100%; object-fit:contain;" />
          </div>
        </div>
      `;
    }

    printEvidenciasHtml += `
        </div>
    `;

    if (adicionales.length > 0) {
      printEvidenciasHtml += `
        <div style="margin-top:0.5rem;">
          <div style="font-size:0.75rem; font-weight:700; color:#374151; margin-bottom:0.75rem; text-transform:uppercase;">Evidencias Adicionales</div>
          <div style="display:flex; flex-wrap:wrap; gap:1rem; justify-content:flex-start;">
      `;

      adicionales.forEach((url, idx) => {
        printEvidenciasHtml += `
          <div style="border:1px solid #d1d5db; border-radius:6px; padding:0.5rem; background:#f9fafb; text-align:center; width:200px;">
            <div style="font-size:0.65rem; font-weight:600; color:#4b5563; margin-bottom:0.35rem;">Adicional ${idx + 1}</div>
            <div style="height:140px; background:#fff; border:1px solid #e5e7eb; border-radius:4px; display:flex; justify-content:center; align-items:center; overflow:hidden;">
              <img src="${url}" style="max-width:100%; max-height:100%; object-fit:contain;" />
            </div>
          </div>
        `;
      });

      printEvidenciasHtml += `
          </div>
        </div>
      `;
    }

    printEvidenciasHtml += `
      </div>
    `;
  } else {
    printEvidenciasHtml = '<p style="color:#000; font-size:0.8rem; font-style:italic;">Sin fotos de evidencia cargadas.</p>';
  }

  return `
    <div class="no-print" style="margin-top:0.5rem;">
      ${alertHtml}
      <div style="display:flex; flex-wrap:wrap; gap:1.25rem;">
        ${renderTarjetaFoto('FOTO DE INICIO (Entrada)', 'fotoInicio', ev.fotoInicio, true)}
        ${renderTarjetaFoto('FOTO DE FIN (Salida)', 'fotoFin', ev.fotoFin, true)}
      </div>
      <div style="margin-top:1.5rem; border-top:1px solid var(--border); padding-top:1rem;">
        <div style="font-size:0.75rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.5px;">Evidencias Adicionales (Opcionales)</div>
        ${renderAdicionalesHtml()}
      </div>
    </div>
    <div class="print-only">
      ${printEvidenciasHtml}
    </div>
  `;
}

function previsualizarImagenCompleta(url, titulo) {
  if (typeof document === 'undefined') return;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay open';
  overlay.style.zIndex = '100000';
  overlay.style.background = 'rgba(0,0,0,0.85)';
  overlay.innerHTML = `
    <div style="position:relative; max-width:90%; max-height:90%; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:1rem; outline:none;">
      <h3 style="color:white; margin:0; font-size:1.1rem; text-shadow:0 2px 4px rgba(0,0,0,0.5);">${titulo}</h3>
      <img src="${url}" style="max-width:100%; max-height:80vh; border-radius:8px; box-shadow:0 10px 30px rgba(0,0,0,0.5); object-fit:contain;" />
      <button onclick="this.closest('.modal-overlay').remove()" style="position:absolute; top:-35px; right:-15px; background:none; border:none; color:white; font-size:2rem; cursor:pointer;" title="Cerrar">&times;</button>
    </div>
  `;
  document.body.appendChild(overlay);
};

function abrirImagenEnPestana(ticketId) {
  if (typeof window === 'undefined') return;
  const t = (window.tickets || []).find(x => x.id === ticketId);
  const src = (t && t.pdfCotizacion && t.pdfCotizacion !== '__HAS_PDF__') ? t.pdfCotizacion : (t?.foto || t?.evidencia);
  if (src) {
    const win = window.open();
    if (win) {
      win.document.write(`<title>Evidencia Fotográfica Ticket ${t?.folio || ''}</title><body style="margin:0; background:#111; display:flex; align-items:center; justify-content:center; min-height:100vh;"><img src="${src}" style="max-width:100%; max-height:100vh; object-fit:contain;" /></body>`);
    }
  }
};

async function subirEvidenciaFoto(ordenId, tipo, inputEl) {
  if (typeof document === 'undefined') return;
  const file = inputEl.files[0];
  if (!file) return;

  const o = ordenes.find(x => x.id === ordenId);
  if (!o) return;

  const hasTecnicoFirma = o.firma_tecnico_base64 && o.firma_tecnico_base64 !== '__DELETED__';
  const hasClienteFirma = o.firma_cliente_base64 && o.firma_cliente_base64 !== '__DELETED__';
  if (((o.estado === 'Completado' || o.estado === 'Cerrada' || o.estado === 'Cerrado') || o.estado === 'Cerrado' || o.estado === 'Cerrada' || o.estado === 'Finalizado' || o.cierre_papel_pdf) || hasTecnicoFirma || hasClienteFirma) {
    mostrarNotificacion('No se pueden modificar evidencias en una orden cerrada o con firmas.', 'error');
    return;
  }

  if (window.mostrarNotificacion) {
    window.mostrarNotificacion('Comprimiendo y preparando imagen...', 'info');
  }

  const compressImage = (imageFile) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = (e) => reject(e);
      reader.onload = (event) => {
        const img = new Image();
        img.onerror = (e) => reject(e);
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            let width = img.width;
            let height = img.height;

            const MAX_WIDTH = 1200;
            if (width > MAX_WIDTH) {
              height = Math.round((height * MAX_WIDTH) / width);
              width = MAX_WIDTH;
            }

            canvas.width = width;
            canvas.height = height;

            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);

            if (canvas.toBlob) {
              canvas.toBlob((blob) => {
                if (blob) resolve(blob);
                else reject(new Error("La compresión de imagen falló (Blob vacío)"));
              }, 'image/jpeg', 0.85);
            } else {
              // Fallback para navegadores antiguos/Safari que no soportan toBlob directamente
              const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
              const arr = dataUrl.split(','), mime = arr[0].match(/:(.*?);/)[1];
              const bstr = atob(arr[1]);
              let n = bstr.length;
              const u8arr = new Uint8Array(n);
              while(n--) {
                u8arr[n] = bstr.charCodeAt(n);
              }
              const blob = new Blob([u8arr], {type:mime});
              resolve(blob);
            }
          } catch (err) {
            reject(err);
          }
        };
        img.src = event.target.result;
      };
      reader.readAsDataURL(imageFile);
    });
  };

  const blobToBase64 = (blob) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.readAsDataURL(blob);
    });
  };

  try {
    const etiquetaFoto = tipo === 'fotoInicio' ? 'Inicio' : (tipo === 'fotoFin' ? 'Fin' : '');
    let compressedBlob = null;
    let photoMeta = null;
    if (typeof window.procesarFotoConMarcaDeAgua === 'function') {
      const proc = await window.procesarFotoConMarcaDeAgua(file, {
        maxDimension: 1200,
        quality: 0.85,
        etiqueta: etiquetaFoto
      });
      compressedBlob = proc.blob;
      photoMeta = proc.metadata;
    } else {
      compressedBlob = await compressImage(file);
    }
    const uniqueName = `${tipo}_${Date.now()}_${Math.random().toString(36).substring(2,7)}.jpg`;
    const filePath = `ordenes/${ordenId}/${uniqueName}`.replace(/[\[\]\*?]/g, '');

    let publicUrl = null;
    let savedOffline = false;

    // Si estamos offline o no hay supabaseClient, guardar directo en base64
    if (!navigator.onLine || !window.supabaseClient) {
      const base64Data = await blobToBase64(compressedBlob);
      publicUrl = base64Data;
      savedOffline = true;
      if (window.mostrarNotificacion) {
        window.mostrarNotificacion('Imagen guardada localmente (Modo Offline)', 'info');
      }
    } else {
      try {
        if (window.mostrarNotificacion) {
          window.mostrarNotificacion('Subiendo imagen a Supabase Storage...', 'info');
        }

        const { data: uploadData, error: uploadErr } = await window.supabaseClient.storage
          .from('evidencias')
          .upload(filePath, compressedBlob, {
            cacheControl: '3600',
            upsert: true
          });

        if (uploadErr) {
          throw uploadErr;
        }

        const { data: urlData } = window.supabaseClient.storage
          .from('evidencias')
          .getPublicUrl(filePath);

        publicUrl = urlData.publicUrl;
      } catch (err) {
        console.warn("Fallo la subida directa (guardando como base64 local para sincronizar después):", err);
        const base64Data = await blobToBase64(compressedBlob);
        publicUrl = base64Data;
        savedOffline = true;
        if (window.mostrarNotificacion) {
          window.mostrarNotificacion('Guardado localmente (Fallo de red al subir)', 'warning');
        }
      }
    }

    // Re-obtener la orden fresca de memoria y de localStorage para evitar condiciones de carrera
    let freshOrd = (typeof ordenes !== 'undefined' && Array.isArray(ordenes)) ? ordenes.find(x => x && x.id === ordenId) : null;
    if (!freshOrd) {
      try {
        const localList = JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
        freshOrd = localList.find(x => x && x.id === ordenId);
      } catch (e) {}
    }
    if (!freshOrd) freshOrd = o;

    if (!freshOrd.evidencias) freshOrd.evidencias = { fotoInicio: null, fotoFin: null, adicionales: [] };
    if (photoMeta) {
      if (!freshOrd.evidencias.metadata || typeof freshOrd.evidencias.metadata !== 'object') {
        freshOrd.evidencias.metadata = {};
      }
    }
    
    if (tipo === 'fotoInicio') {
      freshOrd.evidencias.fotoInicio = publicUrl;
      if (photoMeta) freshOrd.evidencias.metadata.fotoInicio = photoMeta;
    } else if (tipo === 'fotoFin') {
      freshOrd.evidencias.fotoFin = publicUrl;
      if (photoMeta) freshOrd.evidencias.metadata.fotoFin = photoMeta;
    } else if (tipo === 'adicional') {
      if (!Array.isArray(freshOrd.evidencias.adicionales)) freshOrd.evidencias.adicionales = [];
      if (!freshOrd.evidencias.adicionales.includes(publicUrl)) {
        freshOrd.evidencias.adicionales.push(publicUrl);
      }
      if (photoMeta) {
        if (!freshOrd.evidencias.metadata.adicionales || typeof freshOrd.evidencias.metadata.adicionales !== 'object') {
          freshOrd.evidencias.metadata.adicionales = {};
        }
        freshOrd.evidencias.metadata.adicionales[publicUrl] = photoMeta;
      }
    }

    o.evidencias = freshOrd.evidencias;
    freshOrd._synced = false;
    o._synced = false;

    safeSetJSON('sapi_ordenes', (typeof ordenes !== 'undefined' && Array.isArray(ordenes)) ? ordenes : [freshOrd]);
    if (savedOffline && typeof window.addToSyncQueue === 'function') {
      window.addToSyncQueue('ordenes', 'upsert', freshOrd);
    }

    let pushRes = null;
    let pushFailed = false;
    if (window.pushToSupabase) {
      try {
        pushRes = await window.pushToSupabase('ordenes', freshOrd);
      } catch (ePush) {
        pushFailed = true;
        console.warn('[subirEvidenciaFoto] Error sincronizando evidencia:', ePush?.message || ePush);
        if (typeof window.addToSyncQueue === 'function') window.addToSyncQueue('ordenes', 'upsert', freshOrd);
      }
    }

    const isPendingCloud = savedOffline || pushFailed || Boolean(pushRes && (pushRes.offlineQueued || pushRes.partialSync)) || (typeof publicUrl === 'string' && publicUrl.startsWith('data:'));

    if (window.trackTelemetryEvent) {
      const labelFoto = tipo === 'fotoInicio' ? 'Foto de Inicio' : (tipo === 'fotoFin' ? 'Foto de Fin' : 'Foto Adicional');
      window.trackTelemetryEvent('Carga de Evidencia', { id: ordenId, folio: o.folio, tipo: labelFoto, pendingCloud: isPendingCloud });
    }

    if (window.mostrarNotificacion) {
      window.mostrarNotificacion(
        isPendingCloud ? 'Evidencia guardada en el dispositivo. Pendiente de subir a la nube al recuperar conexión.' : 'Evidencia fotográfica subida correctamente.',
        isPendingCloud ? 'warning' : 'success'
      );
    }

    verDetalle(ordenId);
  } catch (err) {
    console.error("Error en subirEvidenciaFoto:", err);
    alert("Ocurrió un error inesperado al subir la imagen.");
  }
}

window.tomarFotoNativaEvidencia = async function(ordenId, tipo) {
  if (typeof document === 'undefined') return;
  const o = (typeof ordenes !== 'undefined' && Array.isArray(ordenes)) ? ordenes.find(x => x && x.id === ordenId) : null;
  if (!o) return;

  const hasTecnicoFirma = o.firma_tecnico_base64 && o.firma_tecnico_base64 !== '__DELETED__';
  const hasClienteFirma = o.firma_cliente_base64 && o.firma_cliente_base64 !== '__DELETED__';
  if (((o.estado === 'Completado' || o.estado === 'Cerrada' || o.estado === 'Cerrado') || o.estado === 'Finalizado' || o.cierre_papel_pdf) || hasTecnicoFirma || hasClienteFirma) {
    if (window.mostrarNotificacion) {
      window.mostrarNotificacion('No se pueden modificar evidencias en una orden cerrada o con firmas.', 'error');
    }
    return;
  }

  if (typeof window.capturarFotoNativa !== 'function') {
    if (window.mostrarNotificacion) window.mostrarNotificacion('Cámara no disponible en este dispositivo.', 'warning');
    return;
  }

  try {
    const etiquetaFoto = tipo === 'fotoInicio' ? 'Inicio' : (tipo === 'fotoFin' ? 'Fin' : '');
    const captured = await window.capturarFotoNativa({
      quality: 75,
      maxWidth: 1400,
      sourceType: 'camera',
      watermark: true,
      etiqueta: etiquetaFoto,
      returnFull: true
    });
    if (!captured) return; // Cancelado por el usuario
    const dataUrl = typeof captured === 'string' ? captured : captured.dataUrl;
    const photoMeta = (captured && typeof captured === 'object') ? (captured.metadata || null) : null;
    if (!dataUrl) return;

    if (window.mostrarNotificacion) {
      window.mostrarNotificacion('Comprimiendo y preparando foto de evidencia...', 'info');
    }

    let blob = (captured && typeof captured === 'object' && captured.blob) ? captured.blob : null;
    if (!blob) {
      const res = await fetch(dataUrl);
      blob = await res.blob();
    }
    const uniqueName = `${tipo}_${Date.now()}_${Math.random().toString(36).substring(2,7)}.jpg`;
    const filePath = `ordenes/${ordenId}/${uniqueName}`.replace(/[\[\]\*?]/g, '');

    let publicUrl = null;
    let savedOffline = false;

    if (!navigator.onLine || !window.supabaseClient) {
      publicUrl = dataUrl;
      savedOffline = true;
    } else {
      try {
        const { data: uploadData, error: uploadErr } = await window.supabaseClient.storage
          .from('evidencias')
          .upload(filePath, blob, { cacheControl: '3600', upsert: true });

        if (uploadErr) throw uploadErr;

        const { data: urlData } = window.supabaseClient.storage
          .from('evidencias')
          .getPublicUrl(filePath);

        publicUrl = urlData.publicUrl;
      } catch (errUpload) {
        console.warn('Fallo subida a storage, guardando offline:', errUpload);
        publicUrl = dataUrl;
        savedOffline = true;
      }
    }

    let freshOrd = (typeof ordenes !== 'undefined' && Array.isArray(ordenes)) ? ordenes.find(x => x && x.id === ordenId) : null;
    if (!freshOrd) {
      try {
        const localList = JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
        freshOrd = localList.find(x => x && x.id === ordenId);
      } catch (e) {}
    }
    if (!freshOrd) freshOrd = o;

    if (!freshOrd.evidencias) freshOrd.evidencias = { fotoInicio: null, fotoFin: null, adicionales: [] };
    if (photoMeta) {
      if (!freshOrd.evidencias.metadata || typeof freshOrd.evidencias.metadata !== 'object') {
        freshOrd.evidencias.metadata = {};
      }
    }

    if (tipo === 'fotoInicio') {
      freshOrd.evidencias.fotoInicio = publicUrl;
      if (photoMeta) freshOrd.evidencias.metadata.fotoInicio = photoMeta;
    } else if (tipo === 'fotoFin') {
      freshOrd.evidencias.fotoFin = publicUrl;
      if (photoMeta) freshOrd.evidencias.metadata.fotoFin = photoMeta;
    } else if (tipo === 'adicional') {
      if (!Array.isArray(freshOrd.evidencias.adicionales)) freshOrd.evidencias.adicionales = [];
      freshOrd.evidencias.adicionales.push(publicUrl);
      if (photoMeta) {
        if (!freshOrd.evidencias.metadata.adicionales || typeof freshOrd.evidencias.metadata.adicionales !== 'object') {
          freshOrd.evidencias.metadata.adicionales = {};
        }
        freshOrd.evidencias.metadata.adicionales[publicUrl] = photoMeta;
      }
    }

    o.evidencias = freshOrd.evidencias;
    freshOrd._synced = false;
    o._synced = false;
    safeSetJSON('sapi_ordenes', (typeof ordenes !== 'undefined' && Array.isArray(ordenes)) ? ordenes : [freshOrd]);
    if (savedOffline && typeof window.addToSyncQueue === 'function') {
      window.addToSyncQueue('ordenes', 'upsert', freshOrd);
    }

    let pushRes = null;
    let pushFailed = false;
    if (window.pushToSupabase) {
      try {
        pushRes = await window.pushToSupabase('ordenes', freshOrd);
      } catch (ePush) {
        pushFailed = true;
        console.warn('[tomarFotoNativaEvidencia] Error sincronizando evidencia:', ePush?.message || ePush);
        if (typeof window.addToSyncQueue === 'function') window.addToSyncQueue('ordenes', 'upsert', freshOrd);
      }
    }

    const isPendingCloud = savedOffline || pushFailed || Boolean(pushRes && (pushRes.offlineQueued || pushRes.partialSync)) || (typeof publicUrl === 'string' && publicUrl.startsWith('data:'));

    if (window.mostrarNotificacion) {
      window.mostrarNotificacion(
        isPendingCloud ? 'Evidencia guardada en el dispositivo. Pendiente de subir a la nube al recuperar conexión.' : 'Foto capturada con cámara y guardada.',
        isPendingCloud ? 'warning' : 'success'
      );
    }

    verDetalle(ordenId);
  } catch (err) {
    console.error('Error en tomarFotoNativaEvidencia:', err);
    if (window.mostrarNotificacion) {
      window.mostrarNotificacion('Error al tomar foto de evidencia', 'error');
    }
  }
};

async function subirFotoRefaccion(inputEl) {
  if (typeof document === 'undefined') return;
  const file = inputEl.files[0];
  if (!file) return;

  const container = inputEl.parentElement;
  const btn = container.querySelector('.ref-foto-btn');
  const preview = container.querySelector('.ref-foto-preview');
  const urlHidden = container.querySelector('.ref-foto-url');

  if (window.mostrarNotificacion) {
    window.mostrarNotificacion('Comprimiendo y preparando imagen...', 'info');
  }

  const compressImage = (imageFile) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = (e) => reject(e);
      reader.onload = (event) => {
        const img = new Image();
        img.onerror = (e) => reject(e);
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            let width = img.width;
            let height = img.height;
            const MAX_WIDTH = 1200;
            if (width > MAX_WIDTH) {
              height = Math.round((height * MAX_WIDTH) / width);
              width = MAX_WIDTH;
            }
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);
            if (canvas.toBlob) {
              canvas.toBlob((blob) => {
                if (blob) resolve(blob);
                else reject(new Error("La compresión falló"));
              }, 'image/jpeg', 0.85);
            } else {
              const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
              const arr = dataUrl.split(','), mime = arr[0].match(/:(.*?);/)[1];
              const bstr = atob(arr[1]);
              let n = bstr.length;
              const u8arr = new Uint8Array(n);
              while(n--) { u8arr[n] = bstr.charCodeAt(n); }
              resolve(new Blob([u8arr], {type:mime}));
            }
          } catch (err) { reject(err); }
        };
        img.src = event.target.result;
      };
      reader.readAsDataURL(imageFile);
    });
  };

  const blobToBase64 = (blob) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.readAsDataURL(blob);
    });
  };

  try {
    let compressedBlob = null;
    if (typeof window.procesarFotoConMarcaDeAgua === 'function') {
      const proc = await window.procesarFotoConMarcaDeAgua(file, {
        maxDimension: 1200,
        quality: 0.85,
        etiqueta: 'Refacción'
      });
      compressedBlob = proc.blob;
    } else {
      compressedBlob = await compressImage(file);
    }
    let publicUrl = null;
    let savedOffline = false;

    if (!navigator.onLine || !window.supabaseClient) {
      publicUrl = await blobToBase64(compressedBlob);
      savedOffline = true;
    } else {
      try {
        if (window.mostrarNotificacion) window.mostrarNotificacion('Subiendo a la nube...', 'info');
        const uniqueName = `refaccion_${Date.now()}_${Math.random().toString(36).substring(2,7)}.jpg`;
        // Put in a general 'refacciones' path inside evidencias
        const filePath = `refacciones/${uniqueName}`;
        
        const { data: uploadData, error: uploadErr } = await window.supabaseClient.storage
          .from('evidencias')
          .upload(filePath, compressedBlob, { cacheControl: '3600', upsert: true });

        if (uploadErr) throw uploadErr;

        const { data: urlData } = window.supabaseClient.storage
          .from('evidencias')
          .getPublicUrl(filePath);

        publicUrl = urlData.publicUrl;
      } catch (err) {
        console.warn("Fallo subida directa:", err);
        publicUrl = await blobToBase64(compressedBlob);
        savedOffline = true;
      }
    }

    urlHidden.value = publicUrl;
    btn.style.display = 'none';
    preview.style.display = 'flex';
    
    if (window.mostrarNotificacion) {
      window.mostrarNotificacion(savedOffline ? 'Guardado localmente' : 'Foto de refacción lista', 'success');
    }
  } catch (err) {
    console.error("Error al procesar foto de refacción:", err);
    alert("Ocurrió un error al procesar la fotografía.");
  }
};

async function eliminarEvidenciaFoto(ordenId, tipo, url) {
  if (typeof document === 'undefined') return;
  const o = ordenes.find(x => x.id === ordenId);
  if (!o || !o.evidencias) return;

  const hasTecnicoFirma = o.firma_tecnico_base64 && o.firma_tecnico_base64 !== '__DELETED__';
  const hasClienteFirma = o.firma_cliente_base64 && o.firma_cliente_base64 !== '__DELETED__';
  if (((o.estado === 'Completado' || o.estado === 'Cerrada' || o.estado === 'Cerrado') || o.estado === 'Cerrado' || o.estado === 'Cerrada' || o.estado === 'Finalizado' || o.cierre_papel_pdf) || hasTecnicoFirma || hasClienteFirma) {
    mostrarNotificacion('No se pueden modificar evidencias en una orden cerrada o con firmas.', 'error');
    return;
  }

  const confirmado = await window.confirmarAccion({
    titulo: 'Quitar Evidencia',
    mensaje: '¿Estás seguro de que deseas quitar esta foto de evidencia?',
    esPeligroso: true,
    icono: 'trash-2'
  });
  if (!confirmado) return;

  if (tipo === 'fotoInicio') {
    o.evidencias.fotoInicio = null;
  } else if (tipo === 'fotoFin') {
    o.evidencias.fotoFin = null;
  } else if (tipo === 'adicional') {
    o.evidencias.adicionales = (o.evidencias.adicionales || []).filter(x => x !== url);
  }

  // Registrar URL eliminada explícitamente para evitar resurrección durante reconciliación
  if (!o._evidenciasEliminadas) o._evidenciasEliminadas = [];
  if (url) o._evidenciasEliminadas.push(url);

  safeSetJSON('sapi_ordenes', ordenes);
  if (window.pushToSupabase) {
    await window.pushToSupabase('ordenes', o);
  }

  if (window.mostrarNotificacion) {
    window.mostrarNotificacion('Foto removida correctamente.', 'info');
  }

  verDetalle(ordenId);
};

// ===== DETALLE =====
function verDetalle(id) {
  if (typeof document === 'undefined') return;
  let o = (typeof ordenes !== 'undefined' && Array.isArray(ordenes)) ? ordenes.find(x => x && x.id === id) : null;
  if (!o) {
    const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const targetNorm = norm(id);
    const targetNum = String(id).replace(/[^0-9]/g, '');
    let pool = (typeof ordenes !== 'undefined' && Array.isArray(ordenes)) ? [...ordenes] : [];
    if (typeof window !== 'undefined' && Array.isArray(window.ordenes)) pool = pool.concat(window.ordenes);
    try {
      const local = (typeof safeGetJSON === 'function') ? safeGetJSON('sapi_ordenes', []) : JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
      if (Array.isArray(local)) pool = pool.concat(local);
    } catch (e) {}
    o = pool.find(x => x && (x.id === id || x.folio === id || norm(x.folio || x.id) === targetNorm || (targetNum.length >= 4 && String(x.folio || '').replace(/[^0-9]/g, '') === targetNum)));
  }
  if (!o) return;
  const actualId = o.id || id;

  // Auto-detección asíncrona para órdenes históricas que no tengan la bandera reembolso_km guardada
  if (!o.reembolso_km && !o._reconciledKm && window.supabaseClient && (o.soporte || o.pedido || o.ticket_id)) {
    const ordenTarget = o;
    const allTkts = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? tickets : ((typeof window !== 'undefined' && Array.isArray(window.tickets)) ? window.tickets : []);
    const refTkt = allTkts.find(t => t && (t.id === ordenTarget.soporte || t.folio === ordenTarget.soporte || t.id === ordenTarget.ticket_id || t.folio === ordenTarget.ticket_folio));
    const targetUuid = refTkt ? refTkt.id : ordenTarget.ticket_id;
    const targetFolio = refTkt ? refTkt.folio : (String(ordenTarget.soporte || '').startsWith('TKT-') ? ordenTarget.soporte : null);
    const targetPedido = ordenTarget.pedido || (refTkt ? refTkt.pedidoSAP : null);

    const orFilters = [];
    if (targetUuid) orFilters.push(`ticket_id.eq.${targetUuid}`);
    if (targetFolio && targetFolio !== targetUuid) orFilters.push(`ticket_id.eq.${targetFolio}`);
    if (targetPedido) orFilters.push(`folio_sap.eq.${targetPedido}`);

    if (orFilters.length > 0) {
      window.supabaseClient
        .from('pdf_extracciones_ai')
        .select('extras, conceptos, ruta_servicio')
        .or(orFilters.join(','))
        .order('fecha_extraccion', { ascending: false })
        .limit(1)
        .then(({ data, error }) => {
          if (!error && data && data.length > 0) {
            const row = data[0];
            const allItems = [...(row.extras || []), ...(row.conceptos || [])];
            const rawTxt = (row.ruta_servicio || '').toLowerCase();
            const hasReembolso = allItems.some(x => !x.isViajeData && x.descripcion && ((x.descripcion.toLowerCase().includes('reembolso') && (x.descripcion.toLowerCase().includes('km') || x.descripcion.toLowerCase().includes('casetas') || x.descripcion.toLowerCase().includes('kilometraje'))) || x.descripcion.toLowerCase().includes('reembolso km') || x.descripcion.toLowerCase().includes('km de traslado'))) ||
              (rawTxt.includes('reembolso') && (rawTxt.includes('km') || rawTxt.includes('casetas') || rawTxt.includes('kilometraje'))) || rawTxt.includes('reembolso km');

            if (hasReembolso && !ordenTarget.reembolso_km) {
              console.log('[verDetalle] Reconciliando reembolso_km automáticamente para orden:', ordenTarget.folio || ordenTarget.id);
              ordenTarget.reembolso_km = true;
              ordenTarget._reconciledKm = true;
              if (typeof safeSetJSON === 'function' && typeof ordenes !== 'undefined') {
                safeSetJSON('sapi_ordenes', ordenes);
              }
              if (window.pushToSupabase) {
                window.pushToSupabase('ordenes', ordenTarget);
              }
              const currentTitle = document.getElementById('detalle-title')?.textContent || '';
              if (currentTitle.includes(ordenTarget.folio || String(ordenTarget.id).slice(0,8))) {
                verDetalle(ordenTarget.id);
              }
            }
          }
        })
        .catch(err => console.warn('[verDetalle] Error verificando extracción:', err));
    }
  }

  // Auto-reconciliación de maquinaria con el ticket vinculado o según o.equipo si existe desfase
  try {
    const resolver = (typeof window !== 'undefined' && window.resolverMaquinariaCompleta) ? window.resolverMaquinariaCompleta : (typeof resolverMaquinariaCompleta === 'function' ? resolverMaquinariaCompleta : null);
    if (resolver) {
      let targetEquipo = o.equipo || '';
      let targetCliente = o.cliente || '';
      if (o.soporte || o.ticket_id || o.ticket_folio) {
        const allTkts = (typeof tickets !== 'undefined' && Array.isArray(tickets)) ? tickets : ((typeof window !== 'undefined' && Array.isArray(window.tickets)) ? window.tickets : []);
        const refTkt = allTkts.find(t => t && (t.id === o.soporte || t.folio === o.soporte || (o.ticket_id && t.id === o.ticket_id) || (o.ticket_folio && t.folio === o.ticket_folio)));
        if (refTkt && refTkt.equipo) {
          targetEquipo = refTkt.equipo;
          if (refTkt.cliente) targetCliente = refTkt.cliente;
        }
      }

      if (targetEquipo) {
        const resMaq = resolver(targetEquipo, targetCliente);
        const matchEqOrd = String(o.equipo || '').match(/\[([A-Za-z0-9_-]+)\]/);
        const idOrd = matchEqOrd ? matchEqOrd[1].toUpperCase() : '';
        const idRes = resMaq.maquinariaId ? String(resMaq.maquinariaId).toUpperCase() : '';

        let needsSync = false;
        if (o.equipo !== targetEquipo) needsSync = true;
        if (idRes && idOrd && idRes !== idOrd) needsSync = true;
        if (idRes && o.maquinaria_id && String(o.maquinaria_id).toUpperCase() !== idRes) needsSync = true;
        if (resMaq.modeloStr && o.modelo && o.modelo.trim() !== resMaq.modeloStr.trim()) needsSync = true;
        if (!o.modelo && resMaq.modeloStr) needsSync = true;

        if (needsSync) {
          console.log(`[verDetalle] Sincronizando maquinaria desfasada de OS ${o.folio || o.id} -> ${targetEquipo}`);
          o.equipo = targetEquipo;
          if (resMaq.maquinariaId) o.maquinaria_id = resMaq.maquinariaId;
          if (resMaq.modeloStr) o.modelo = resMaq.modeloStr;
          if (resMaq.serieStr) o.serie = resMaq.serieStr;
          if (resMaq.marcaStr) o.marca = resMaq.marcaStr;
          if (resMaq.ecoStr) o.eco = resMaq.ecoStr;
          if (typeof safeSetJSON === 'function' && typeof ordenes !== 'undefined') {
            safeSetJSON('sapi_ordenes', ordenes);
          }
          if (window.pushToSupabase) {
            window.pushToSupabase('ordenes', o);
          }
        }
      }
    }
  } catch (eSync) {
    console.warn('[verDetalle] Error en auto-reconciliación de maquinaria:', eSync);
  }

  const detalleTitleEl = document.getElementById('detalle-title');
  if (detalleTitleEl) {
    detalleTitleEl.textContent = `Orden ${o.folio || o.id.slice(0,8)}`;
  }
  const detalleHeaderBadge = document.getElementById('detalle-header-status-badge');
  if (detalleHeaderBadge) {
    const estadoTxt = o.estado || 'Pendiente';
    const badgeClass = (typeof badgeEstado === 'function') ? badgeEstado(estadoTxt) : '';
    detalleHeaderBadge.textContent = estadoTxt;
    detalleHeaderBadge.className = `detalle-header-badge badge ${badgeClass}`;
    detalleHeaderBadge.style.display = 'inline-block';
  }
  
  const btnCerrarAdmin = document.getElementById('btn-cerrar-orden-admin');
  const btnReabrirAdmin = document.getElementById('btn-reabrir-orden-admin');
  const isAllowedCloseRole = currentSession && ['superadmin', 'admin', 'supervisor'].includes(currentSession.viewMode);
  const esCerrada = String(o.estado || '').toLowerCase() === 'cerrada';

  if (btnCerrarAdmin) {
    if (isAllowedCloseRole && !esCerrada) {
      btnCerrarAdmin.style.display = 'inline-flex';
      btnCerrarAdmin.setAttribute('onclick', `confirmarCierreOrdenAdmin('${actualId}')`);
    } else {
      btnCerrarAdmin.style.display = 'none';
    }
  }

  if (btnReabrirAdmin) {
    if (isAllowedCloseRole && esCerrada) {
      btnReabrirAdmin.style.display = 'inline-flex';
      btnReabrirAdmin.setAttribute('onclick', `confirmarReaperturaOrdenAdmin('${actualId}')`);
    } else {
      btnReabrirAdmin.style.display = 'none';
    }
  }

  const btnCierrePapel = document.getElementById('btn-cierre-papel');
  if (btnCierrePapel) {
    const isAllowedRole = ['superadmin', 'admin', 'supervisor'].includes(currentSession.viewMode);
    const orderClosed = ['completado', 'cerrada', 'cerrado', 'finalizado'].includes(String(o.estado || '').toLowerCase()) || o.cierre_papel_pdf;
    if (isAllowedRole && !orderClosed) {
      btnCierrePapel.style.display = 'flex';
      btnCierrePapel.setAttribute('onclick', `abrirCierrePapel('${actualId}')`);
    } else {
      btnCierrePapel.style.display = 'none';
    }
  }

  const btnCompletar = document.getElementById('btn-completar-reporte');
  if (btnCompletar) {
    const hasCierrePapel = !!o.cierre_papel_pdf;
    if (currentSession.viewMode !== 'consulta' && !hasCierrePapel && (!o.firma_tecnico_base64 || o.firma_tecnico_base64 === '__DELETED__')) {
      btnCompletar.style.display = 'flex';
      btnCompletar.setAttribute('onclick', `completarReporteDesdeDetalle('${actualId}')`);
    } else {
      btnCompletar.style.display = 'none';
    }
  }

  const btnAsignarTecs = document.getElementById('btn-asignar-tecnicos');
  if (btnAsignarTecs) {
    if (['superadmin', 'admin', 'supervisor'].includes(currentSession.viewMode) && o.estado !== 'Finalizado') {
      btnAsignarTecs.style.display = 'flex';
    } else {
      btnAsignarTecs.style.display = 'none';
    }
  }

  const btnEnviarCorreo = document.getElementById('btn-enviar-correo');
  if (btnEnviarCorreo) {
    if (currentSession.viewMode === 'tecnico') {
      btnEnviarCorreo.style.display = 'none';
    } else {
      btnEnviarCorreo.style.display = 'flex';
      btnEnviarCorreo.setAttribute('onclick', `enviarCorreoOrden('${actualId}')`);
    }
  }

  const btnImprimir = document.getElementById('btn-imprimir-orden');
  if (btnImprimir) {
    if (currentSession.viewMode === 'tecnico') {
      btnImprimir.style.display = 'none';
    } else {
      btnImprimir.style.display = 'flex';
    }
  }

  window.currentDetalleOrdenId = actualId;

  const renderBitacora = (o) => {
    let html = '';
    const isClosed = (['completado', 'cerrada', 'cerrado', 'finalizado'].includes(String(o.estado || '').toLowerCase())) && ((o.firma_tecnico_base64 && o.firma_tecnico_base64 !== '__DELETED__') || o.cierre_papel_pdf);
    const isTecnico = currentSession.viewMode === 'tecnico';
    const currentUser = (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios.find(u => u && u.id === currentSession.userId) : null;
    const miTecnicoNombre = currentUser ? currentUser.nombre : (currentSession.nombre || '');

    const isBitUuid = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || '').trim());
    const resolveBitacoraTecnico = (rawTec, fallback = 'Sin asignar') => {
      if (!rawTec) return fallback;
      const raw = String(rawTec).trim();
      if (!raw) return fallback;
      if (typeof window !== 'undefined' && typeof window.resolveTecnicoNombre === 'function') {
        const r = window.resolveTecnicoNombre(raw);
        if (r && !isBitUuid(r)) return r;
      }
      if (typeof safeResolveTecnicoNombre === 'function') {
        const r = safeResolveTecnicoNombre(raw);
        if (r && !isBitUuid(r)) return r;
      }
      const uList = (typeof window !== 'undefined' && Array.isArray(window.usuarios))
        ? window.usuarios
        : ((typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios : []);
      const tList = (typeof window !== 'undefined' && Array.isArray(window.tecnicosDb))
        ? window.tecnicosDb
        : ((typeof tecnicosDb !== 'undefined' && Array.isArray(tecnicosDb)) ? tecnicosDb : []);
      const hit = uList.find(u => u && (u.id === raw || u.nombre === raw)) || tList.find(t => t && (t.id === raw || t.nombre === raw));
      if (hit && hit.nombre) return hit.nombre;
      return isBitUuid(raw) ? fallback : raw;
    };

    let items = [...(o.bitacora || [])];
    // Mostrar todo el historial y programación de la orden sin ocultar registros de compañeros de equipo

    // Unificación inteligente reactiva con eventos de calendario
    try {
      const localEventos = JSON.parse(localStorage.getItem('sapi_calendario_eventos') || '[]');
      localEventos.forEach(ev => {
        if (ev && ev.ordenId === o.id) {
          // Extraer fecha local simple (YYYY-MM-DD)
          let fISO = '';
          let utcDate = '';
          let utcEnt = '';
          if (ev.fechaInicio || ev.start) {
            const dateVal = String(ev.fechaInicio || ev.start);
            if (dateVal.includes('T')) {
              const dI = new Date(dateVal);
              if (!isNaN(dI.getTime())) {
                fISO = `${dI.getFullYear()}-${String(dI.getMonth() + 1).padStart(2, '0')}-${String(dI.getDate()).padStart(2, '0')}`;
                if (/(?:Z|[+-]00:00)$/i.test(dateVal)) {
                  utcDate = dateVal.substring(0, 10);
                  utcEnt = dateVal.split('T')[1].substring(0, 5);
                }
              }
            } else {
              fISO = dateVal.substring(0, 10);
            }
          }
          if (!fISO) return;

          // Extraer horas de entrada y salida locales (prefiriendo campos explícitos si existen)
          let ent = ev.entrada ? String(ev.entrada).substring(0, 5) : '';
          let sal = ev.salida ? String(ev.salida).substring(0, 5) : '';
          try {
            if (!ent && (ev.fechaInicio || ev.start)) {
              const dateVal = String(ev.fechaInicio || ev.start);
              if (dateVal.includes('T')) {
                const dI = new Date(dateVal);
                if (!isNaN(dI.getTime())) {
                  ent = `${String(dI.getHours()).padStart(2, '0')}:${String(dI.getMinutes()).padStart(2, '0')}`;
                }
              }
            }
            if (!sal && (ev.fechaFin || ev.end)) {
              const dateVal = String(ev.fechaFin || ev.end);
              if (dateVal.includes('T')) {
                const dF = new Date(dateVal);
                if (!isNaN(dF.getTime())) {
                  sal = `${String(dF.getHours()).padStart(2, '0')}:${String(dF.getMinutes()).padStart(2, '0')}`;
                }
              }
            }
          } catch(e){}

          const evTecResolved = resolveBitacoraTecnico(ev.tecnicoNombre || ev.tecnicoId, 'Sin asignar');

          // Verificar si ya existe en la bitácora (limpiando prefijo bit- y contemplando registros históricos con desfase UTC)
          const cleanEvId = String(ev.id || '').replace(/^bit-/, '');
          const existe = items.some(b => {
            if (!b) return false;
            const cleanBId = String(b.id || '').replace(/^bit-/, '');
            if (cleanEvId && cleanBId && (cleanBId === cleanEvId || b.id === ev.id)) return true;
            const bDate = b.fecha ? (String(b.fecha).includes('T') ? String(b.fecha).split('T')[0] : String(b.fecha)) : '';
            const bTecResolved = resolveBitacoraTecnico(b.tecnico, '');
            const matchT = (typeof matchTecnico === 'function' ? matchTecnico(bTecResolved, evTecResolved) : false) ||
                           (window.matchTecnico ? window.matchTecnico(bTecResolved, evTecResolved) : false) ||
                           bTecResolved === evTecResolved ||
                           b.tecnico === ev.tecnicoNombre;
            const sameDay = bDate === fISO || (utcDate && bDate === utcDate);
            const sameTime = !ent || !b.entrada || b.entrada === ent || (utcEnt && b.entrada === utcEnt);
            return sameDay && matchT && sameTime;
          });
          
          if (!existe) {
            const evDesc = (ev.descripcion || '').trim();
            const esPlantilla = !evDesc || evDesc.includes('Programado por supervisor') || evDesc.includes('Pendiente de llenado');
            const esAvanceReal = !esPlantilla && evDesc.length > 15 && ev.realizado !== false;
            items.push({
              id: ev.id,
              fecha: fISO,
              tecnico: evTecResolved,
              tecnicoId: ev.tecnicoId || null,
              nota: ev.descripcion || "Programado por supervisor. Pendiente de llenado por el técnico.",
              entrada: ent,
              salida: sal,
              realizado: esAvanceReal ? true : false,
              asignadoPorName: ev.creadoPorNombre || 'Supervisor'
            });
          }
        }
      });
    } catch(e){}

    // Separar pendientes de realizados: respetar realizado === false salvo evidencia real de campo (desviación/firmas/fotos)
    const pendientes = items.filter(b => {
      if (!b) return false;
      if (b.realizado === true) return false;
      const hasFieldEvidence = Boolean(
        b.desviacion ||
        (b.firma_tecnico_url && b.firma_tecnico_url !== '__DELETED__') ||
        (b.firma_tecnico_base64 && b.firma_tecnico_base64 !== '__DELETED__') ||
        (b.fotos && b.fotos.length > 0) ||
        b.cierre_papel_pdf
      );
      if (b.realizado === false) return !hasFieldEvidence;
      const cleanNota = (b.nota || '').replace(/(?:\r?\n|^)\[.*?\]/g, '').trim();
      const esAvanceReal = cleanNota && !cleanNota.includes('Programado por supervisor') && !cleanNota.includes('Pendiente de llenado') && cleanNota.length > 15;
      if (esAvanceReal || hasFieldEvidence) return false;
      return cleanNota.includes('Programado por supervisor') || cleanNota.includes('Pendiente de llenado') || b.realizado === '';
    });

    // Ordenar pendientes cronológicamente (fecha ascendente, luego hora de entrada)
    pendientes.sort((a, b) => {
      const dateA = a.fecha ? (String(a.fecha).includes('T') ? String(a.fecha).split('T')[0] : String(a.fecha)) : '9999-99-99';
      const dateB = b.fecha ? (String(b.fecha).includes('T') ? String(b.fecha).split('T')[0] : String(b.fecha)) : '9999-99-99';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return String(a.entrada || '').localeCompare(String(b.entrada || ''));
    });

    const pendientesSet = new Set(pendientes);
    const realizados = items.filter(b => b && !pendientesSet.has(b));

    // 1. Renderizar Asignaciones Programadas (Pendientes)
    if (pendientes.length > 0) {
      html += `
        <div style="margin-bottom:1.5rem; background:rgba(139, 92, 246, 0.02); border: 1px solid rgba(139, 92, 246, 0.1); border-radius:10px; padding:1.25rem;">
          <h4 style="font-size:0.82rem; font-weight:700; color:#8b5cf6; text-transform:uppercase; margin-bottom:0.85rem; display:flex; align-items:center; gap:0.4rem; letter-spacing:0.5px; border-bottom:1px solid rgba(139, 92, 246, 0.15); padding-bottom:0.5rem; margin-top:0;">
            <i data-lucide="calendar" style="width:16px; height:16px;"></i> Asignaciones Programadas (Pendientes)
          </h4>
          <div style="display:flex; flex-direction:column; gap:0.85rem;">
      `;
      
      pendientes.forEach(b => {
        const tecDisplay = resolveBitacoraTecnico(b.tecnico, 'Sin asignar');
        let horasHtml = '';
        if (b.entrada && b.salida) {
          horasHtml = `<span style="display:inline-flex; align-items:center; gap:0.3rem; background:rgba(139, 92, 246, 0.1); color:#8b5cf6; padding:0.15rem 0.5rem; border-radius:12px; font-size:0.7rem; font-weight:600;"><i data-lucide="clock" style="width:12px;height:12px;"></i> ${b.entrada} - ${b.salida}</span>`;
        }
        
        const esMiAsignacion = !isTecnico ||
          (typeof matchTecnico === 'function' ? matchTecnico(tecDisplay, miTecnicoNombre) : false) ||
          (window.matchTecnico ? window.matchTecnico(tecDisplay, miTecnicoNombre) : false) ||
          Boolean(currentSession.userId && (b.tecnicoId === currentSession.userId || b.tecnico === currentSession.userId));

        const btnReportar = (['tecnico', 'supervisor', 'superadmin', 'admin'].includes(currentSession.viewMode) && !isClosed && esMiAsignacion) ? `
          <div style="margin-top:0.6rem; text-align:right;">
            <button class="btn-primary" onclick="iniciarReporteDesdeAsignacion('${o.id}', '${b.id}')" style="font-size:0.75rem; padding:0.3rem 0.6rem; display:inline-flex; align-items:center; gap:0.3rem; background:#8b5cf6; border-color:#8b5cf6; box-shadow: 0 2px 4px rgba(139, 92, 246, 0.3);">
              <i data-lucide="file-signature" style="width:12px; height:12px;"></i> Reportar Trabajo Realizado
            </button>
          </div>
        ` : '';

        // Formatear fecha legible
        let fechaFormateada = b.fecha;
        try {
          const dObj = new Date(b.fecha);
          if (!isNaN(dObj)) {
            fechaFormateada = dObj.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
            fechaFormateada = fechaFormateada.charAt(0).toUpperCase() + fechaFormateada.slice(1);
          }
        } catch(e){}

        const esSupervisorOrAdmin = ['superadmin', 'admin', 'supervisor'].includes(currentSession.viewMode);
        const actionButtons = (esSupervisorOrAdmin && !isClosed) ? `
          <button class="action-btn" onclick="window.mostrarDetalleEventoAdministrativo('${b.id}')" style="margin-left:0.5rem;" title="Editar Asignación">
            <i data-lucide="edit-2"></i>
          </button>
          <button class="action-btn del" onclick="window.eliminarAsignacionProgramadaDirecto('${o.id}', '${b.id}')" title="Eliminar Asignación">
            <i data-lucide="trash-2"></i>
          </button>
        ` : '';

        html += `
          <div style="background:var(--bg-body); border: 1px solid var(--border); border-left: 4px solid #8b5cf6; border-radius:8px; padding:0.85rem 1rem;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem; flex-wrap:wrap; gap:0.5rem;">
              <div style="display:flex; align-items:center; gap:0.5rem;">
                <div style="width:24px; height:24px; border-radius:50%; background:#8b5cf6; color:white; display:flex; align-items:center; justify-content:center; font-size:0.7rem; font-weight:bold;">
                  ${(tecDisplay || 'T').charAt(0).toUpperCase()}
                </div>
                <div>
                  <span style="font-size:0.85rem; font-weight:600; color:var(--text-primary);">${tecDisplay}</span>
                  <div style="font-size:0.72rem; color:var(--text-muted);">${fechaFormateada}${b.asignadoPorName ? ` &bull; Asignado por: ${b.asignadoPorName}` : ''}</div>
                </div>
              </div>
              <div style="display:flex; align-items:center; gap:0.4rem;">
                <span class="badge" style="background:rgba(139, 92, 246, 0.1); color:#8b5cf6; border-radius:99px; padding:0.15rem 0.45rem; font-size:0.65rem; font-weight:700;">PROGRAMADO</span>
                ${horasHtml}
                ${actionButtons}
              </div>
            </div>
            <div style="font-size:0.85rem; color:var(--text-secondary); white-space:pre-wrap; padding-left:2.2rem; line-height:1.4; font-style:italic;">${b.nota}</div>
            ${btnReportar}
          </div>
        `;
      });
      
      html += `
          </div>
        </div>
      `;
    }

    // 2. Renderizar Historial de Trabajo (Realizados)
    html += `
      <h4 style="font-size:0.82rem; font-weight:700; color:#10b981; text-transform:uppercase; margin-bottom:0.85rem; display:flex; align-items:center; gap:0.4rem; letter-spacing:0.5px; margin-top: 1rem; border-bottom:1px solid var(--border); padding-bottom:0.5rem;">
        <i data-lucide="clipboard-check" style="width:16px; height:16px;"></i> Historial de Trabajo (Realizado)
      </h4>
    `;

    if (realizados.length === 0) {
      html += '<p style="color:var(--text-muted);font-size:0.85rem;margin-bottom:1.5rem;text-align:center;padding:1.5rem;background:var(--bg-body);border-radius:6px;border:1px dashed var(--border);">Aún no hay reportes de trabajo diarios realizados.</p>';
    } else {
      // Agrupar por día
      const agrupado = {};
      realizados.forEach(b => {
        let fechaDia = 'Fecha Desconocida';
        let fechaDObj = null;
        try {
          fechaDObj = new Date(b.fecha);
          if (!isNaN(fechaDObj)) {
            const partes = fechaDObj.toLocaleDateString('es-MX', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' }).split('/');
            fechaDia = `${partes[2]}-${partes[1]}-${partes[0]}`; // YYYY-MM-DD
          }
        } catch(e){}
        if (!agrupado[fechaDia]) agrupado[fechaDia] = { objDate: fechaDObj, entries: [] };
        agrupado[fechaDia].entries.push(b);
      });

      // Ordenar días del más reciente al más antiguo
      const diasSorted = Object.keys(agrupado).sort((a, b) => b.localeCompare(a));

      html += '<div style="display:flex; flex-direction:column; gap:1.25rem; margin-bottom:1.5rem;">';
      
      diasSorted.forEach(diaKey => {
        const diaData = agrupado[diaKey];
        let displayDia = diaKey;
        let mesAbrev = '';
        let numDia = '';
        if (diaData.objDate && !isNaN(diaData.objDate)) {
          const dObj = diaData.objDate;
          displayDia = dObj.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
          displayDia = displayDia.charAt(0).toUpperCase() + displayDia.slice(1);
          mesAbrev = dObj.toLocaleDateString('es-MX', { month: 'short', timeZone: 'UTC' }).toUpperCase().replace('.', '');
          numDia = dObj.getUTCDate();
        }

        // Ordenar entradas dentro del día (por hora de entrada si existe)
        diaData.entries.sort((a,b) => (a.entrada || '').localeCompare(b.entrada || ''));

        let entriesHtml = diaData.entries.map(b => {
          let horasHtml = '';
          let desvHtml = '';

          if (b.desviacion) {
            if (b.desviacion === 'Alineado') {
              desvHtml = `<span style="display:inline-flex; align-items:center; gap:0.25rem; background:rgba(16, 185, 129, 0.08); color:#10b981; padding:0.15rem 0.45rem; border-radius:12px; font-size:0.65rem; font-weight:600; border:1px solid rgba(16, 185, 129, 0.2); margin-left:0.4rem;" title="Programado original: ${b.programadoEntrada} a ${b.programadoSalida}"><i data-lucide="check-circle" style="width:11px;height:11px;"></i> Alineado</span>`;
            } else if (b.desviacion.startsWith('+')) {
              desvHtml = `<span style="display:inline-flex; align-items:center; gap:0.25rem; background:rgba(59, 130, 246, 0.08); color:#3b82f6; padding:0.15rem 0.45rem; border-radius:12px; font-size:0.65rem; font-weight:600; border:1px solid rgba(59, 130, 246, 0.2); margin-left:0.4rem;" title="Programado original: ${b.programadoEntrada} a ${b.programadoSalida}"><i data-lucide="trending-up" style="width:11px;height:11px;"></i> Desviación: ${b.desviacion}</span>`;
            } else {
              desvHtml = `<span style="display:inline-flex; align-items:center; gap:0.25rem; background:rgba(239, 68, 68, 0.08); color:#ef4444; padding:0.15rem 0.45rem; border-radius:12px; font-size:0.65rem; font-weight:600; border:1px solid rgba(239, 68, 68, 0.2); margin-left:0.4rem;" title="Programado original: ${b.programadoEntrada} a ${b.programadoSalida}"><i data-lucide="trending-down" style="width:11px;height:11px;"></i> Desviación: ${b.desviacion}</span>`;
            }
          }

          const isTrasladoRegreso = b.nota && b.nota.toLowerCase().includes('traslado de regreso');
          if (b.entrada && b.salida) {
            const [hE, mE] = b.entrada.split(':').map(Number);
            const [hS, mS] = b.salida.split(':').map(Number);
            let diff = (hS * 60 + mS) - (hE * 60 + mE);
            if (diff < 0) diff += 24 * 60; // Si pasa de medianoche
            const diffH = (diff / 60).toFixed(1);
            
            if (isTrasladoRegreso) {
              horasHtml = `<span style="display:inline-flex; align-items:center; gap:0.3rem; background:rgba(232, 130, 12, 0.1); color:var(--accent); padding:0.15rem 0.5rem; border-radius:12px; font-size:0.7rem; font-weight:600;"><i data-lucide="car" style="width:12px;height:12px;"></i> ${b.entrada} - ${b.salida} (${diffH}h)</span>`;
            } else {
              const hrs = Math.floor(diff / 60);
              const mns = diff % 60;
              const durStr = `${hrs}h ${mns > 0 ? mns + 'm' : ''}`.trim();
              horasHtml = `<span style="display:inline-flex; align-items:center; gap:0.3rem; background:rgba(16, 185, 129, 0.1); color:#10b981; padding:0.15rem 0.5rem; border-radius:12px; font-size:0.7rem; font-weight:600;"><i data-lucide="clock" style="width:12px;height:12px;"></i> ${b.entrada} - ${b.salida} (${durStr})</span>${desvHtml}`;
            }
          } else if (b.entrada || b.salida) {
            horasHtml = `<span style="font-size:0.7rem; color:var(--text-muted);"><i data-lucide="clock" style="width:12px;height:12px;vertical-align:middle;"></i> ${b.entrada || '--:--'} a ${b.salida || '--:--'}</span>${desvHtml}`;
          } else if (b.horas_traslado || b.horas_regreso || isTrasladoRegreso) {
            const totalTraslado = (parseFloat(b.horas_traslado) || 0) + (parseFloat(b.horas_regreso) || 0);
            horasHtml = `<span style="display:inline-flex; align-items:center; gap:0.3rem; background:rgba(71, 85, 105, 0.1); color:#475569; padding:0.15rem 0.5rem; border-radius:12px; font-size:0.7rem; font-weight:600;"><i data-lucide="car" style="width:12px;height:12px;"></i> Traslado: ${totalTraslado.toFixed(1)}h</span>${desvHtml}`;
          }

          const borderColor = isTrasladoRegreso ? '#475569' : '#10b981';
          const badgeBg = isTrasladoRegreso ? 'rgba(71, 85, 105, 0.1)' : 'rgba(16, 185, 129, 0.1)';
          const badgeText = isTrasladoRegreso ? '#475569' : '#10b981';

          const currentUser = (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios.find(u => u && u.id === currentSession.userId) : null;
          const miTecnicoNombre = currentUser ? currentUser.nombre : (currentSession.nombre || '');
          const tecRealDisplay = resolveBitacoraTecnico(b.tecnico, 'Desconocido');
          const esAutor = (typeof matchTecnico === 'function' ? matchTecnico(tecRealDisplay, miTecnicoNombre) : false) ||
                          (window.matchTecnico ? window.matchTecnico(tecRealDisplay, miTecnicoNombre) : false) ||
                          (currentSession.userId && (b.tecnicoId === currentSession.userId || b.tecnico === currentSession.userId));
          const puedeEditar = (['superadmin', 'admin', 'supervisor'].includes(currentSession.viewMode) || (currentSession.viewMode === 'tecnico' && esAutor)) && (!isClosed || isTrasladoRegreso);

          const renderBitFotoThumb = (url, meta, labelTxt) => {
            if (!url) return '';
            const isVerified = !meta || meta.origen !== 'galeria_sin_exif';
            const badgeColor = isVerified ? '#16a34a' : '#d97706';
            const badgeBgThumb = isVerified ? 'rgba(34,197,94,0.12)' : 'rgba(245,158,11,0.14)';
            const badgeTxt = meta ? `${meta.fechaFoto || ''} · ${meta.origenBadge || (meta.tieneExif ? 'EXIF' : 'Sin EXIF')}` : labelTxt;
            const safeUrl = String(url).replace(/'/g, "\\'");
            return `
              <div style="display:flex; flex-direction:column; gap:3px; width:126px;">
                <div style="position:relative; width:126px; height:84px; border-radius:6px; overflow:hidden; border:1px solid var(--border); background:var(--bg-card); cursor:pointer;" onclick="window.previsualizarImagenCompleta('${safeUrl}', 'Bitácora - ${labelTxt} (${tecRealDisplay})')" title="Clic para ampliar">
                  <img src="${url}" style="width:100%; height:100%; object-fit:cover;" alt="Foto ${labelTxt}" />
                  <span style="position:absolute; top:3px; left:3px; background:rgba(15,23,42,0.75); color:#fff; font-size:0.6rem; font-weight:700; padding:1px 5px; border-radius:4px;">${labelTxt}</span>
                </div>
                ${meta && meta.fechaFoto ? `<span style="font-size:0.6rem; font-weight:600; color:${badgeColor}; background:${badgeBgThumb}; padding:1px 5px; border-radius:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${badgeTxt}">● ${meta.origenBadge || (meta.tieneExif ? 'EXIF' : 'Sin EXIF')}</span>` : ''}
              </div>
            `;
          };
          const bitFotosHtml = (b.fotoEntrada || b.fotoSalida) ? `
            <div style="display:flex; flex-wrap:wrap; gap:0.65rem; padding-left:2.2rem; margin-top:0.55rem;">
              ${renderBitFotoThumb(b.fotoEntrada, b.fotoEntradaMeta, 'Entrada')}
              ${renderBitFotoThumb(b.fotoSalida, b.fotoSalidaMeta, 'Salida')}
            </div>
          ` : '';

          return `
            <div style="background:var(--bg-body); border-left: 3px solid ${borderColor}; border-radius:4px; padding:0.75rem 1rem; margin-top:0.6rem;">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem; flex-wrap:wrap; gap:0.5rem;">
                <div style="display:flex; align-items:center; gap:0.5rem;">
                  <div style="width:24px; height:24px; border-radius:50%; background:${borderColor}; color:white; display:flex; align-items:center; justify-content:center; font-size:0.7rem; font-weight:bold;">
                    ${(tecRealDisplay || 'U').charAt(0).toUpperCase()}
                  </div>
                  <span style="font-size:0.85rem; font-weight:600; color:var(--text-primary);">${tecRealDisplay}</span>
                  ${(puedeEditar) ? `<button class="action-btn" onclick="editarBitacora('${o.id}', '${b.id}')" title="Editar Bitácora" style="padding:0.15rem; margin-left:0.5rem;"><i data-lucide="pencil" style="width:12px;height:12px;"></i></button>` : ''}
                </div>
                <div style="display:flex; align-items:center; gap:0.4rem;">
                  <span class="badge" style="background:${badgeBg}; color:${badgeText}; border-radius:99px; padding:0.15rem 0.45rem; font-size:0.65rem; font-weight:700;">REPORTADO</span>
                  ${horasHtml}
                </div>
              </div>
              <div style="font-size:0.85rem; color:var(--text-secondary); white-space:pre-wrap; padding-left:2.2rem; line-height:1.4;">${b.nota}</div>
              ${bitFotosHtml}
            </div>
          `;
        }).join('');

        html += `
          <div style="display:flex; gap:1rem; align-items:flex-start;">
            <!-- Calendario Icono -->
            <div style="flex-shrink:0; display:flex; flex-direction:column; align-items:center; width:50px; background:var(--bg-body); border:1px solid var(--border); border-radius:6px; overflow:hidden; box-shadow:0 2px 4px rgba(0,0,0,0.05);">
              <div style="background:#10b981; color:white; width:100%; text-align:center; font-size:0.65rem; font-weight:bold; padding:0.25rem 0; letter-spacing:0.5px;">${mesAbrev}</div>
              <div style="font-size:1.3rem; font-weight:700; color:var(--text-primary); padding:0.3rem 0;">${numDia}</div>
            </div>
            <!-- Contenido del día -->
            <div style="flex:1; min-width:0;">
              <div style="font-size:0.8rem; font-weight:600; color:var(--text-muted); margin-bottom:0.2rem; margin-top:0.2rem; border-bottom:1px solid var(--border); padding-bottom:0.3rem;">${displayDia}</div>
              ${entriesHtml}
            </div>
          </div>
        `;
      });
      html += '</div>';
    }

    const puedeLlenarBitacora = ['tecnico', 'supervisor', 'superadmin', 'admin'].includes(currentSession.viewMode);
    if (!isClosed && puedeLlenarBitacora) {
      html += `<div style="text-align:right; margin-top: 1rem;"><button class="btn-primary" style="font-size:0.8rem; padding:0.4rem 0.8rem;" onclick="abrirBitacora('${o.id}')"><i data-lucide="plus" style="width:14px;height:14px;"></i> Registrar Avance Diario</button></div>`;
    }
    
    // === VISTA DE IMPRESIÓN (TABLA COMPACTA) ===
    let tableHtml = '';
    if (items.length === 0) {
      tableHtml = '<p style="color:#000; font-size:0.8rem; font-style:italic;">Sin registros en la bitácora.</p>';
    } else {
      const sorted = [...items].sort((a, b) => {
        const dateA = a.fecha || '';
        const dateB = b.fecha || '';
        if (dateA !== dateB) return dateA.localeCompare(dateB);
        const timeA = a.entrada || '';
        const timeB = b.entrada || '';
        return timeA.localeCompare(timeB);
      });

      tableHtml += `
        <table class="bitacora-print-table" style="width:100%; border-collapse:collapse; font-size:0.7rem; margin-top:0.5rem; color:#000; border:1px solid #d1d5db;">
          <thead>
            <tr style="background:#f3f4f6; text-align:left; border-bottom:1.5px solid #9ca3af;">
              <th style="padding:0.35rem 0.5rem; border:1px solid #d1d5db; font-weight:600; width:15%;">Fecha</th>
              <th style="padding:0.35rem 0.5rem; border:1px solid #d1d5db; font-weight:600; width:20%;">Técnico</th>
              <th style="padding:0.35rem 0.5rem; border:1px solid #d1d5db; font-weight:600; width:20%;">Horario</th>
              <th style="padding:0.35rem 0.5rem; border:1px solid #d1d5db; font-weight:600; width:12%;">Estado</th>
              <th style="padding:0.35rem 0.5rem; border:1px solid #d1d5db; font-weight:600; width:33%;">Actividad / Avances Reportados</th>
            </tr>
          </thead>
          <tbody>
      `;

      sorted.forEach(b => {
        let fFormateada = b.fecha;
        try {
          const dObj = new Date(b.fecha);
          if (!isNaN(dObj)) {
            fFormateada = dObj.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
            fFormateada = fFormateada.replace('.', '');
          }
        } catch(e){}

        let hrsStr = '—';
        if (b.entrada && b.salida) {
          hrsStr = `${b.entrada} - ${b.salida}`;
          if (b.realizado) {
            try {
              const [hE, mE] = b.entrada.split(':').map(Number);
              const [hS, mS] = b.salida.split(':').map(Number);
              let diff = (hS * 60 + mS) - (hE * 60 + mE);
              if (diff < 0) diff += 24 * 60;
              const hrs = Math.floor(diff / 60);
              const mns = diff % 60;
              hrsStr += ` (${hrs}h${mns > 0 ? ' ' + mns + 'm' : ''})`;
            } catch(e){}
          }
        } else if (b.entrada || b.salida) {
          hrsStr = `${b.entrada || '--:--'} - ${b.salida || '--:--'}`;
        } else if (b.horas_traslado || b.horas_regreso) {
          const totalTraslado = (parseFloat(b.horas_traslado) || 0) + (parseFloat(b.horas_regreso) || 0);
          hrsStr = `Traslado: ${totalTraslado.toFixed(1)}h`;
        }

        let estadoStr = b.realizado ? 'REPORTADO' : 'PROGRAMADO';
        if (b.realizado && b.desviacion) {
          estadoStr += ` (${b.desviacion})`;
        }

        const tecPrintDisplay = resolveBitacoraTecnico(b.tecnico, '—');

        tableHtml += `
          <tr style="border-bottom:1px solid #e5e7eb;">
            <td style="padding:0.35rem 0.5rem; border:1px solid #d1d5db; white-space:nowrap;">${fFormateada}</td>
            <td style="padding:0.35rem 0.5rem; border:1px solid #d1d5db; font-weight:500;">${tecPrintDisplay}</td>
            <td style="padding:0.35rem 0.5rem; border:1px solid #d1d5db; white-space:nowrap;">${hrsStr}</td>
            <td style="padding:0.35rem 0.5rem; border:1px solid #d1d5db; font-size:0.65rem; font-weight:600;">${estadoStr}</td>
            <td style="padding:0.35rem 0.5rem; border:1px solid #d1d5db; white-space:pre-wrap; line-height:1.3;">${b.nota || '—'}</td>
          </tr>
        `;
      });

      tableHtml += `
          </tbody>
        </table>
      `;
    }

    return `
      <div class="no-print">${html}</div>
      <div class="print-only">${tableHtml}</div>
    `;
  };

  const field = (label, val, span = 1) => {
    const isFull = span === true || span === 'full' || span === 3;
    const isSpan2 = span === 2;
    const colClass = isFull ? 'detalle-field-full' : (isSpan2 ? 'detalle-field-span2' : '');
    const colStyle = isFull ? 'grid-column: 1 / -1;' : (isSpan2 ? 'grid-column: span 2;' : '');
    return `
      <div class="detalle-field ${colClass} ${!val || val === '—' ? 'is-empty' : ''}" ${colStyle ? `style="${colStyle}"` : ''}>
        <div class="detalle-label">${label}</div>
        <div class="detalle-value">${val || '—'}</div>
      </div>`;
  };

  const seccion = (title, content) => `
    <div class="detalle-section">
      <div class="detalle-section-title">${title}</div>
      ${content}
    </div>`;

  const formatTecnicosDisplay = (ord) => {
    const isUuid = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || '').trim());
    const resolveName = (idOrName) => {
      if (!idOrName) return '';
      const raw = String(idOrName).trim();
      if (!raw) return '';
      if (typeof window !== 'undefined' && typeof window.resolveTecnicoNombre === 'function') {
        const r = window.resolveTecnicoNombre(raw);
        if (r && !isUuid(r)) return r;
      }
      if (typeof safeResolveTecnicoNombre === 'function') {
        const r = safeResolveTecnicoNombre(raw);
        if (r && !isUuid(r)) return r;
      }
      const users = (typeof window !== 'undefined' && Array.isArray(window.usuarios))
        ? window.usuarios
        : ((typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios : []);
      const tecs = (typeof window !== 'undefined' && Array.isArray(window.tecnicosDb))
        ? window.tecnicosDb
        : ((typeof tecnicosDb !== 'undefined' && Array.isArray(tecnicosDb)) ? tecnicosDb : []);
      const match = users.find(u => u && (u.id === raw || u.nombre === raw)) || tecs.find(t => t && (t.id === raw || t.nombre === raw));
      if (match && match.nombre) return match.nombre;
      return isUuid(raw) ? '' : raw;
    };

    let items = [];
    if (Array.isArray(ord.tecnicosAsignados) && ord.tecnicosAsignados.length > 0) {
      items = ord.tecnicosAsignados.flatMap(x => String(x || '').split(','));
    } else if (ord.tecnico) {
      items = String(ord.tecnico).split(',');
    }

    const resolved = items
      .map(s => resolveName(s))
      .map(s => s.trim())
      .filter(Boolean);

    // Deduplicar respetando orden
    const seen = new Set();
    const unique = [];
    for (const n of resolved) {
      const lower = n.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        unique.push(n);
      }
    }
    return unique.length > 0 ? unique.join(', ') : '—';
  };

  const resolverInfoMaquinaria = (ord) => {
    const MARCAS_RENDER = {
      'ETP':'ESSER TWIN PIPES','BCR':'BCR','PTZ':'PUTZMEISTER','SCH':'SCHWING','CIF':'CIFA',
      'MTM':'MTM','MCN':'MCNELIUS','LON':'LONDON','CAS':'CASAGRANDE','OTM':'OTRAS MARCAS',
      'CNF':'CONFORMS','TFB':'TEUFELBERGER','RBC':'REBEL CRUSHER','RBM':'RUBBLE MASTER',
      'FIO':'FIORI','EVE':'EVERDIGM','POR':'PORTAFILL','SIM':'SIMEM','TUR':'TURBOSOL',
      'MBC':'MB CUCHARAS','DOR':'DORNER','KNK':'KINGKONG','HYU':'HYUNDAI EVERDIGM',
      'HER':'HERRAMIENTA','EBS':'EBOSS','RCR':'RUBBLE CRUSHER'
    };

    // Si existe la función unificada de resolución de maquinaria, usarla preferentemente
    const resolver = (typeof window !== 'undefined' && window.resolverMaquinariaCompleta) ? window.resolverMaquinariaCompleta : (typeof resolverMaquinariaCompleta === 'function' ? resolverMaquinariaCompleta : null);
    if (resolver && ord.equipo) {
      const res = resolver(ord.equipo, ord.cliente);
      if (res && (res.maquinariaId || res.modeloStr)) {
        let fMarca = res.marcaStr || '';
        fMarca = MARCAS_RENDER[(fMarca || '').toUpperCase()] || fMarca || '—';
        return {
          marca: fMarca || '—',
          modelo: res.modeloStr || ord.modelo || '—',
          serie: res.serieStr || ord.serie || '—',
          idInterno: res.maquinariaId ? `<span style="font-family:monospace; font-weight:700; color:var(--accent); background:rgba(232,130,12,0.1); padding:0.15rem 0.45rem; border-radius:4px; border:1px solid rgba(232,130,12,0.25);">${res.maquinariaId}</span>` : '—'
        };
      }
    }

    let rawModelo = ord.modelo || '';
    let rawMarca = ord.marca || (ord.equipo ? ord.equipo.split(' ')[0] : '');
    let rawSerie = ord.serie || '';
    let extractedId = '';

    const matchEq = String(ord.equipo || '').match(/\[([A-Za-z0-9_-]+)\]/);
    if (matchEq) {
      extractedId = matchEq[1].trim();
    }
    const matchMod = String(rawModelo).match(/^\s*\[([A-Za-z0-9_-]+)\]\s*(.*)$/);
    if (matchMod) {
      if (!extractedId) extractedId = matchMod[1];
      rawModelo = matchMod[2].trim();
    }
    const matchMarca = String(rawMarca).match(/^\s*\[([A-Za-z0-9_-]+)\]\s*$/);
    if (matchMarca) {
      if (!extractedId) extractedId = matchMarca[1];
      rawMarca = '';
    }

    let maq = null;
    const targetId = extractedId || ord.maquinaria_id;
    if (targetId) {
      maq = (typeof maquinariaDb !== 'undefined' && Array.isArray(maquinariaDb)) ? maquinariaDb.find(m => m && (m.id === targetId || m.idInterno === targetId)) : null;
      if (!maq && typeof clientesDb !== 'undefined' && Array.isArray(clientesDb)) {
        clientesDb.forEach(c => {
          if (c && c.maquinas) {
            const found = c.maquinas.find(m => m && (m.id === targetId || m.idInterno === targetId));
            if (found) maq = found;
          }
        });
      }
    }
    if (!maq && rawSerie) {
      maq = (typeof maquinariaDb !== 'undefined' && Array.isArray(maquinariaDb)) ? maquinariaDb.find(m => m && m.serie === rawSerie) : null;
      if (!maq && typeof clientesDb !== 'undefined' && Array.isArray(clientesDb)) {
        clientesDb.forEach(c => {
          if (c && c.maquinas) {
            const found = c.maquinas.find(m => m && m.serie === rawSerie);
            if (found) maq = found;
          }
        });
      }
    }
    if (!maq && rawModelo && ord.cliente) {
      maq = (typeof maquinariaDb !== 'undefined' && Array.isArray(maquinariaDb)) ? maquinariaDb.find(m => m && m.modelo === rawModelo && m.cliente === ord.cliente) : null;
      if (!maq && typeof clientesDb !== 'undefined' && Array.isArray(clientesDb)) {
        clientesDb.forEach(c => {
          if (c && c.maquinas && c.nombre === ord.cliente) {
            const found = c.maquinas.find(m => m && m.modelo === rawModelo);
            if (found) maq = found;
          }
        });
      }
    }

    let finalMarca = (maq && maq.marca) ? maq.marca : rawMarca;
    let finalModelo = (maq && maq.modelo) ? maq.modelo : rawModelo;
    let finalSerie = (maq && maq.serie) ? maq.serie : rawSerie;
    let finalId = (maq && (maq.idInterno || maq.id)) ? (maq.idInterno || maq.id) : extractedId;

    if (!finalMarca || finalMarca.startsWith('[')) {
      const lowerMod = (finalModelo || '').toLowerCase();
      if (lowerMod.includes('casa grande') || lowerMod.includes('casagrande') || (finalId && finalId.startsWith('CA'))) {
        finalMarca = 'CASAGRANDE';
      } else if (lowerMod.includes('putzmeister') || (finalId && finalId.startsWith('PT'))) {
        finalMarca = 'PUTZMEISTER';
      } else if (lowerMod.includes('schwing') || (finalId && finalId.startsWith('SC'))) {
        finalMarca = 'SCHWING';
      } else if (lowerMod.includes('fiori') || (finalId && finalId.startsWith('FI'))) {
        finalMarca = 'FIORI';
      } else if (lowerMod.includes('everdigm') || (finalId && finalId.startsWith('EV'))) {
        finalMarca = 'EVERDIGM';
      } else if (lowerMod.includes('cifa') || (finalId && finalId.startsWith('CI'))) {
        finalMarca = 'CIFA';
      }
    }
    finalMarca = MARCAS_RENDER[(finalMarca || '').toUpperCase()] || finalMarca || '—';

    return {
      marca: finalMarca || '—',
      modelo: finalModelo || '—',
      serie: finalSerie || '—',
      idInterno: finalId ? `<span style="font-family:monospace; font-weight:700; color:var(--accent); background:rgba(232,130,12,0.1); padding:0.15rem 0.45rem; border-radius:4px; border:1px solid rgba(232,130,12,0.25);">${finalId}</span>` : '—'
    };
  };

  const refTable = (items, hasPrice) => {
    if (!items?.length) return '<p style="color:var(--text-muted);font-size:0.82rem;margin:0.25rem 0;">Sin refacciones registradas</p>';
    return `<div style="overflow-x:auto;"><table class="detalle-ref-table" style="width:100%; border-collapse:collapse; font-size:0.85rem;">
      <thead><tr style="border-bottom:1.5px solid var(--border);">
        <th style="padding:0.4rem 0.5rem; text-align:left; font-size:0.7rem; font-weight:700; color:var(--text-muted); text-transform:uppercase;">Descripción</th>
        <th style="padding:0.4rem 0.5rem; text-align:left; font-size:0.7rem; font-weight:700; color:var(--text-muted); text-transform:uppercase;">Clave</th>
        <th style="padding:0.4rem 0.5rem; text-align:center; font-size:0.7rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; width:70px;">Cant.</th>
        ${hasPrice ? '<th style="padding:0.4rem 0.5rem; text-align:right; font-size:0.7rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; width:90px;">Precio</th>' : ''}
      </tr></thead>
      <tbody>${items.map(r => `<tr style="border-bottom:1px solid var(--border-light, rgba(148, 163, 184, 0.15));">
        <td style="padding:0.45rem 0.5rem; color:var(--text-primary); font-weight:500;">${r.descripcion||'—'}</td>
        <td style="padding:0.45rem 0.5rem; color:var(--text-secondary); font-family:monospace; font-size:0.8rem;">${r.clave||'—'}</td>
        <td style="padding:0.45rem 0.5rem; text-align:center; color:var(--text-primary); font-weight:600;">${r.cantidad||'—'}</td>
        ${hasPrice ? `<td style="padding:0.45rem 0.5rem; text-align:right; color:var(--text-primary); font-weight:600;">$${r.precio||'0'}</td>` : ''}
      </tr>`).join('')}</tbody>
    </table></div>`;
  };

  const diasRows = DIAS.map((dia, i) => {
    const d = o.dias?.[dia];
    if (!d || !d.fecha) return '';
    return `<tr>
      <td>${DIAS_LABEL[i]}</td>
      <td>${d.fecha||'—'}</td>
      <td>${d.entrada||'—'}</td>
      <td>${d.salida||'—'}</td>
      <td>${d.normales||'—'}</td>
      <td>${d.extras||'—'}</td>
    </tr>`;
  }).join('');

  const formatFecha = (fStr) => {
    if (!fStr) return '—';
    if (fStr.includes('T')) {
      const parts = fStr.split('T')[0].split('-');
      if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return fStr;
  };

  const maqInfo = resolverInfoMaquinaria(o);
  const tecnicosStr = formatTecnicosDisplay(o);

  const ubicSitio = (o.ubicacion_sitio || '').trim();
  const ubicTkt = (o.ubicacion || '').trim();
  const tieneAmbasUbicaciones = ubicSitio && ubicTkt && ubicSitio.toLowerCase() !== ubicTkt.toLowerCase();

  document.getElementById('detalle-body').innerHTML = `
    <div class="print-only" style="text-align:center; margin-bottom:1.5rem; padding-bottom:1rem; border-bottom:2px solid var(--border);">
      <img src="logo_transparent.png" alt="Eurorep Logo" style="height:60px; object-fit:contain; margin-bottom:0.5rem;"/>
      <h2 style="margin:0; font-size:1.4rem; color:var(--text-primary);">Orden de Servicio ${o.folio || ''}</h2>
      <p style="margin:0; font-size:0.85rem; color:var(--text-muted);">${formatFecha(o.fecha)}</p>
    </div>
    ${seccion('Información General', `
      <div class="detalle-grid">
        ${field('Folio', o.folio)} ${field('Pedido', o.pedido)} ${field('Fecha', formatFecha(o.fecha))}
        ${tieneAmbasUbicaciones 
          ? `${field('Cliente', o.cliente, 1)} ${field('Ubicación en Sitio', ubicSitio, 1)} ${field('Ubicación (Ticket)', ubicTkt, 1)}`
          : `${field('Cliente', o.cliente, 2)} ${field('Ubicación', ubicSitio || ubicTkt || '—', 1)}`
        }
        ${field('Marca', maqInfo.marca)} ${field('Modelo', maqInfo.modelo)} ${field('Serie', maqInfo.serie)}
        ${field('ID Máquina', maqInfo.idInterno)} ${field('No. ECO', o.eco)} ${field('Operador', o.operador)}
        ${field('Horómetro (Ticket)', o.horometro)} ${field('Horómetro Real', o.horometro_real)} ${field('Ticket Soporte', (() => { 
          const t = tickets.find(x => x.id === o.soporte || x.folio === o.soporte || (o.ticket_id && x.id === o.ticket_id) || (o.ticket_folio && x.folio === o.ticket_folio)); 
          if (t) {
            return `<a href="#" onclick="verDetalleTicket('${t.id}'); return false;" style="color:var(--accent); font-weight:600; text-decoration:underline;" title="${t.asunto || ''}">${t.folio}</a>`;
          }
          const displayFolio = o.ticket_folio || (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(o.soporte) ? o.soporte : null);
          if (displayFolio) {
            return `<a href="#" onclick="verDetalleTicket('${o.ticket_id || displayFolio}'); return false;" style="color:var(--accent); font-weight:600; text-decoration:underline;">${displayFolio}</a>`;
          }
          if (o.soporte) {
            const known = (typeof window !== 'undefined' && window._ticketFolioMap) ? window._ticketFolioMap[o.soporte] : null;
            if (known) return `<a href="#" onclick="verDetalleTicket('${o.soporte}'); return false;" style="color:var(--accent); font-weight:600; text-decoration:underline;">${known}</a>`;
            return `<span class="async-ticket-cell" data-tkt-id="${o.soporte}" style="color:var(--accent); font-weight:600;"><i data-lucide="loader" style="width:12px;height:12px;display:inline-block;animation:spin 1s linear infinite;vertical-align:middle;"></i> Ticket...</span>`;
          }
          return '—';
        })())}
        ${field('Técnico Asignado', tecnicosStr, true)}
      </div>`)}
    ${seccion('Kilómetros / Tipo', `
      <div class="detalle-grid">
        ${field('Origen → Trabajo', (o.km_ida != null && o.km_ida !== '') ? o.km_ida + ' km' : null)}
        ${field('Trabajo → Origen', (o.km_vuelta != null && o.km_vuelta !== '') ? o.km_vuelta + ' km' : null)}
        ${field('Total Km', (o.km_total != null && o.km_total !== '') ? o.km_total + ' km' : null)}
        ${field('Tipo de Visita', `<span class="badge badge-${(o.tipo||'otro').toLowerCase().replace(/ /g, '-').replace('é','e').replace('í','i')}">${o.tipo || 'Servicio'}</span>`)}
        ${field('Estado', `<span class="badge ${badgeEstado(o.estado)}">${o.estado || 'Pendiente'}</span>`)}
        ${field('Reembolso KM', o.reembolso_km 
          ? `<span style="color:#059669; font-weight:700; display:inline-flex; align-items:center; gap:0.25rem;"><i data-lucide="check-circle" style="width:13px;height:13px;"></i> Aplica</span>`
          : `<span style="color:var(--text-muted); font-weight:500; display:inline-flex; align-items:center; gap:0.25rem;"><i data-lucide="x-circle" style="width:13px;height:13px;"></i> No aplica</span>`
        )}
        ${(o.estado === 'Cerrada' && o.cerrado_por_admin) ? field('Finiquito Formal', `<span style="font-weight:600; color:var(--text-primary);"><i data-lucide="check-check" style="width:13px;height:13px;color:#10b981;vertical-align:middle;margin-right:2px;"></i> ${o.cerrado_por_admin}</span> <small style="color:var(--text-muted);">(${formatFecha(o.fecha_cierre_admin)})</small>`, true) : ''}
      </div>
      ${o.reembolso_km ? (() => {
        const hasTrasladoRegreso = o.bitacora && o.bitacora.some(b => b.nota === 'Traslado de regreso desde el sitio de trabajo');
        return `
        <div style="margin-top:0.75rem; display:flex; align-items:center; gap:0.75rem; flex-wrap:wrap;">
          <div style="display:inline-flex; align-items:center; gap:0.4rem; color:var(--accent); font-size:0.75rem; font-weight:600; background:rgba(232, 130, 12, 0.08); padding:0.3rem 0.6rem; border-radius:4px; border-left:3px solid var(--accent);">
            <i data-lucide="${hasTrasladoRegreso ? 'check-check' : 'clock'}" style="width:13px;height:13px;"></i>
            ${hasTrasladoRegreso ? 'Traslado de regreso registrado' : 'A la espera de traslado de regreso'}
          </div>
          ${(!hasTrasladoRegreso && ['tecnico', 'supervisor', 'superadmin', 'admin'].includes(currentSession.viewMode)) ? `
          <button class="btn-secondary" style="font-size:0.75rem; padding:0.3rem 0.6rem; display:inline-flex; align-items:center; gap:0.3rem;" onclick="abrirBitacora('${o.id}', 'Traslado de regreso desde el sitio de trabajo', true)">
            <i data-lucide="plus" style="width:12px;height:12px;"></i> Registrar Regreso
          </button>` : ''}
        </div>`;
      })() : ''}
    `)}
    ${seccion('Diagnóstico y Trabajos', `
      <div style="display:flex; flex-direction:column; gap:0.5rem;">
        ${field('Falla reportada', o.falla, true)}
        ${field('Trabajos realizados', o.trabajos, true)}
        ${field('Dictamen', o.dictamen, true)}
        ${field('Condiciones del equipo', o.condiciones, true)}
        ${field('Observaciones', o.observaciones, true)}
        ${field('Pendientes', o.pendientes, true)}
      </div>`)}
    ${seccion('Refacciones Utilizadas', refTable(o.ref_utilizadas, false))}
    ${seccion('Refacciones Necesarias', refTable(o.ref_necesarias, false))}
    ${(o.noches || o.alimentacion || o.traslado_costo) ? seccion('Gastos y Viáticos de Servicio', `
      <div class="detalle-grid">
        ${field('No. Noches', o.noches)} ${field('Alimentación', o.alimentacion)} ${field('Traslado', o.traslado_costo)}
      </div>`) : ''}
    ${seccion('Bitácora Diaria', renderBitacora(o))}
    ${seccion('Evidencias Fotográficas', renderEvidenciasFotograficas(o))}
    
    ${o.cierre_papel_pdf ? (() => {
      let tecnicosHorasHtml = '';
      if (o.cierre_papel_tecnicos_horas && o.cierre_papel_tecnicos_horas.length > 0) {
        let rowsHtml = o.cierre_papel_tecnicos_horas.map(item => {
          const horasVal = item.horas !== undefined && item.horas !== '' ? `${item.horas} hrs` : '—';
          const trayectosVal = item.trayectos !== undefined && item.trayectos !== '' ? `${item.trayectos} tray.` : '—';
          const idaVal = item.ida !== undefined && item.ida !== '' ? `${item.ida} hrs` : '—';
          const regresoVal = item.regreso !== undefined && item.regreso !== '' ? `${item.regreso} hrs` : '—';
          
          let fechaVal = '—';
          if (item.fecha_inicio && item.fecha_fin && item.fecha_inicio !== item.fecha_fin) {
            const pIni = item.fecha_inicio.split('-');
            const pFin = item.fecha_fin.split('-');
            const fIniFormateada = pIni.length === 3 ? `${pIni[2]}/${pIni[1]}` : item.fecha_inicio;
            const fFinFormateada = pFin.length === 3 ? `${pFin[2]}/${pFin[1]}/${pFin[0]}` : item.fecha_fin;
            fechaVal = `${fIniFormateada} al ${fFinFormateada}`;
          } else {
            const rawFecha = item.fecha_inicio || item.fecha || item.dias;
            if (rawFecha && rawFecha !== '') {
              if (rawFecha.includes('-')) {
                const parts = rawFecha.split('-');
                if (parts.length === 3) {
                  fechaVal = `${parts[2]}/${parts[1]}/${parts[0]}`;
                } else {
                  fechaVal = rawFecha;
                }
              } else {
                fechaVal = rawFecha;
              }
            }
          }
          
          return `
            <tr style="border-bottom:1px solid rgba(79, 70, 229, 0.1);">
              <td style="padding:0.5rem; font-weight:600; color:var(--text-primary); text-align:left;">${item.tecnico}</td>
              <td style="padding:0.5rem; text-align:center; font-weight:700; color:var(--accent);">${horasVal}</td>
              <td style="padding:0.5rem; text-align:center; font-weight:700; color:var(--accent);">${fechaVal}</td>
              <td style="padding:0.5rem; text-align:center; font-weight:700; color:var(--accent);">${idaVal}</td>
              <td style="padding:0.5rem; text-align:center; font-weight:700; color:var(--accent);">${regresoVal}</td>
              <td style="padding:0.5rem; text-align:center; font-weight:700; color:var(--accent);">${trayectosVal}</td>
            </tr>
          `;
        }).join('');
        
        tecnicosHorasHtml = `
          <div style="margin-top:0.75rem;">
            <strong style="font-size:0.85rem; color:var(--text-primary); display:block; margin-bottom:0.25rem;">Personal de Trabajo Detallado:</strong>
            <div style="border:1px solid rgba(79, 70, 229, 0.15); border-radius:8px; overflow:hidden;">
              <table style="width:100%; border-collapse:collapse; font-size:0.85rem; background:rgba(255,255,255,0.01);">
                <thead>
                  <tr style="background:rgba(79, 70, 229, 0.08); text-align:left; color:#4f46e5; font-weight:700; font-size:0.8rem; border-bottom:1px solid rgba(79, 70, 229, 0.15);">
                    <th style="padding:0.5rem; text-align:left; width: 32%;">Técnico</th>
                    <th style="padding:0.5rem; text-align:center; width: 12%;">Horas</th>
                    <th style="padding:0.5rem; text-align:center; width: 18%;">Fecha</th>
                    <th style="padding:0.5rem; text-align:center; width: 12%;">Ida</th>
                    <th style="padding:0.5rem; text-align:center; width: 12%;">Regreso</th>
                    <th style="padding:0.5rem; text-align:center; width: 14%;">Trayectos</th>
                  </tr>
                </thead>
                <tbody>
                  ${rowsHtml}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }
      
      return seccion('Cierre de Orden en Papel', `
        <div style="background:rgba(79, 70, 229, 0.04); border:1px solid rgba(79, 70, 229, 0.15); border-radius:12px; padding:1.25rem; display:flex; flex-direction:column; gap:0.75rem; margin-top:1rem; width:100%; box-sizing:border-box;">
          <div style="display:flex; align-items:center; gap:0.5rem; color:#4f46e5; font-weight:700; font-size:1rem; border-bottom:1px solid rgba(79, 70, 229, 0.15); padding-bottom:0.4rem; margin-bottom:0.2rem;">
            <i data-lucide="file-check" style="width:18px; height:18px;"></i>
            Esta orden fue cerrada físicamente (formato papel)
          </div>
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:0.75rem; font-size:0.85rem;">
            <div><strong>Autorizado por:</strong> ${o.cierre_papel_usuario || '—'}</div>
            <div><strong>Fecha de cierre:</strong> ${o.cierre_papel_fecha ? new Date(o.cierre_papel_fecha).toLocaleString('es-MX', {dateStyle: 'medium', timeStyle: 'short'}) : '—'}</div>
          </div>
          <div style="font-size:0.85rem; margin-top:0.25rem; background:var(--bg-secondary); padding:0.6rem; border-radius:6px; border-left:4px solid #4f46e5;">
            <strong>Justificación / Motivo:</strong><br>
            <span style="font-style:italic; color:var(--text-secondary); display:block; margin-top:0.2rem;">${o.cierre_papel_motivo || '—'}</span>
          </div>
          
          ${tecnicosHorasHtml}
          
          <div style="margin-top:0.4rem; display:flex; flex-direction:column; gap:0.5rem;">
            <div style="display:flex; gap:0.5rem;">
              <a href="${o.cierre_papel_pdf}" target="_blank" class="btn-primary" style="display:inline-flex; align-items:center; gap:0.35rem; text-decoration:none; background:#4f46e5; border-color:#4f46e5; color:white; padding:0.4rem 0.8rem; border-radius:6px; font-size:0.8rem; font-weight:600;">
                <i data-lucide="external-link" style="width:14px;height:14px;"></i> Abrir PDF
              </a>
              <button class="btn-secondary" onclick="document.getElementById('cp-pdf-iframe-container').style.display = document.getElementById('cp-pdf-iframe-container').style.display === 'none' ? 'block' : 'none';" style="display:inline-flex; align-items:center; gap:0.35rem; font-size:0.8rem; padding:0.4rem 0.8rem; border:1px solid var(--border); background:var(--bg-card); cursor:pointer;">
                <i data-lucide="eye" style="width:14px;height:14px;"></i> Vista Previa
              </button>
            </div>
            <div id="cp-pdf-iframe-container" style="display:none; margin-top:0.5rem; border:1px solid var(--border); border-radius:8px; overflow:hidden; background:white;">
              <iframe src="${o.cierre_papel_pdf}" style="width:100%; height:550px; border:none; display:block;"></iframe>
            </div>
          </div>
        </div>
      `);
    })() : seccion('Firmas de Conformidad', `
      <div style="display:flex; flex-wrap:wrap; gap:2rem; margin-top:1rem; justify-content:center;">
        
        <!-- TECNICO -->
        <div style="flex:1; min-width:300px; max-width:400px; display:flex; flex-direction:column; align-items:center;">
          <h4 style="margin-bottom:1rem; color:var(--text-primary); font-size:1rem;">Firma del Técnico</h4>
          ${(o.firma_tecnico_base64 && o.firma_tecnico_base64 !== '__DELETED__')
            ? `<div style="border:1px solid var(--border); border-radius:8px; padding:1rem; background:white; width:100%;">
                 <img src="${o.firma_tecnico_base64}" alt="Firma del técnico" style="max-width:100%; max-height:150px; display:block; margin:0 auto;"/>
                 <p style="text-align:center; color:var(--text-primary); font-weight:600; font-size:0.85rem; margin-top:0.5rem; margin-bottom:0;">${o.firma_tecnico_nombre || o.tecnico || 'Técnico'}</p>
                 ${o.firma_tecnico_fecha ? `<p style="text-align:center; color:var(--text-muted); font-size:0.75rem; margin-top:0.25rem; margin-bottom:0;">${new Date(o.firma_tecnico_fecha).toLocaleString('es-MX', {dateStyle: 'short', timeStyle: 'short'})}</p>` : ''}
               </div>
               ${currentSession.viewMode === 'admin' || currentSession.viewMode === 'superadmin' ? `<button class="btn-secondary" onclick="console.log('Borrando tecnico...'); limpiarFirma('${o.id}', 'tecnico')" style="font-size:0.8rem; margin-top:1rem;"><i data-lucide="eraser" style="width:14px;height:14px;"></i> Borrar firma (Admin)</button>` : ''}` 
            : (() => {
                const ev = o.evidencias || {};
                const tieneObligatorias = !!(ev.fotoInicio && ev.fotoFin);
                const tieneUbicacionSitio = !!(o.ubicacion_sitio && o.ubicacion_sitio.trim());
                const tieneOperador = !!(o.operador && o.operador.trim());
                if (!tieneObligatorias || !tieneUbicacionSitio || !tieneOperador) {
                  let faltantes = [];
                  if (!tieneUbicacionSitio) faltantes.push("la <strong>Ubicación en Sitio</strong>");
                  if (!tieneOperador) faltantes.push("el <strong>Operador</strong>");
                  if (!tieneObligatorias) faltantes.push("la <strong>Foto de Inicio y Fin</strong>");
                  
                  let msg = `Debes registrar ${faltantes.join(', ')} para habilitar la firma del técnico.`;
                  const lastCommaIdx = msg.lastIndexOf(', ');
                  if (lastCommaIdx !== -1) {
                    msg = msg.substring(0, lastCommaIdx) + ' y ' + msg.substring(lastCommaIdx + 2);
                  }
                  
                  return `
                    <div style="width:100%; text-align:center; padding: 2rem 1rem; border: 1px dashed var(--border); border-radius: 8px; color: var(--text-muted); font-size: 0.85rem; background:var(--bg-body); display:flex; flex-direction:column; align-items:center; gap:0.4rem;">
                      <i data-lucide="alert-circle" style="width:24px;height:24px;color:var(--accent);opacity:0.7;"></i>
                      <span>${msg}</span>
                    </div>
                  `;
                }
                return `
                  <div style="width:100%;">
                    <p style="font-size:0.85rem; color:var(--text-secondary); margin-bottom:0.5rem;">Firme en el recuadro blanco usando el dedo o mouse:</p>
                    <canvas id="firma-tecnico-canvas" style="width:100%; height:150px; background:white; border:2px dashed var(--border); border-radius:8px; cursor:crosshair; touch-action:none;"></canvas>
                    <div style="display:flex; gap:0.5rem; margin-top:0.5rem; justify-content:space-between;">
                      <button class="btn-secondary" onclick="borrarCanvasFirma('tecnico')" style="flex:1;">Borrar</button>
                      <button id="btn-guardar-firma-tecnico" class="btn-primary" onclick="guardarFirmaCanvas('${o.id}', 'tecnico')" style="flex:2;">Guardar Firma Técnico</button>
                    </div>
                  </div>
                `;
              })()
          }
        </div>

        <!-- CLIENTE -->
        <div style="flex:1; min-width:300px; max-width:400px; display:flex; flex-direction:column; align-items:center;">
          <h4 style="margin-bottom:1rem; color:var(--text-primary); font-size:1rem;">Firma del Cliente</h4>
          ${(o.firma_cliente_base64 && o.firma_cliente_base64 !== '__DELETED__')
            ? `<div style="border:1px solid var(--border); border-radius:8px; padding:1rem; background:white; width:100%;">
                 <img src="${o.firma_cliente_base64}" alt="Firma del cliente" style="max-width:100%; max-height:150px; display:block; margin:0 auto;"/>
                 <p style="text-align:center; color:var(--text-primary); font-weight:600; font-size:0.85rem; margin-top:0.5rem; margin-bottom:0;">${o.firma_cliente_nombre || o.cliente || 'Cliente'}</p>
                 ${o.firma_cliente_fecha ? `<p style="text-align:center; color:var(--text-muted); font-size:0.75rem; margin-top:0.25rem; margin-bottom:0;">${new Date(o.firma_cliente_fecha).toLocaleString('es-MX', {dateStyle: 'short', timeStyle: 'short'})}</p>` : ''}
                 ${String(o.firma_cliente_base64).startsWith('data:') && o._synced === false ? `<p style="text-align:center; color:#d97706; font-size:0.72rem; font-weight:600; margin-top:0.35rem; margin-bottom:0;">⏳ Pendiente de sincronizar a la nube</p>` : ''}
               </div>
               ${currentSession.viewMode === 'admin' || currentSession.viewMode === 'superadmin' ? `<button class="btn-secondary" onclick="console.log('Borrando cliente...'); limpiarFirma('${o.id}', 'cliente')" style="font-size:0.8rem; margin-top:1rem;"><i data-lucide="eraser" style="width:14px;height:14px;"></i> Volver a firmar</button>` : `<button class="btn-secondary" onclick="limpiarFirma('${o.id}', 'cliente')" style="font-size:0.8rem; margin-top:1rem;"><i data-lucide="eraser" style="width:14px;height:14px;"></i> Volver a firmar</button>`}` 
            : ((!o.firma_tecnico_base64 || o.firma_tecnico_base64 === '__DELETED__') 
               ? `<div style="width:100%; text-align:center; padding: 2rem 1rem; border: 1px dashed var(--border); border-radius: 8px; color: var(--text-muted); font-size: 0.9rem;">
                    <i data-lucide="lock" style="width:24px;height:24px;margin-bottom:0.5rem;"></i><br>
                    El técnico debe firmar primero para habilitar la firma del cliente.
                  </div>`
               : `<div style="width:100%;">
                 <p style="font-size:0.85rem; color:var(--text-secondary); margin-bottom:0.5rem;">Firme en el recuadro blanco usando el dedo o mouse:</p>
                 <input type="text" id="nombre-firma-cliente" class="form-control" placeholder="Nombre completo de quien firma" style="margin-bottom:0.5rem; font-size:0.85rem; padding:0.4rem;"/>
                 <canvas id="firma-cliente-canvas" style="width:100%; height:150px; background:white; border:2px dashed var(--border); border-radius:8px; cursor:crosshair; touch-action:none;"></canvas>
                 <div style="display:flex; gap:0.5rem; margin-top:0.5rem; justify-content:space-between;">
                   <button class="btn-secondary" onclick="borrarCanvasFirma('cliente')" style="flex:1;">Borrar</button>
                   <button id="btn-guardar-firma-cliente" class="btn-primary" onclick="guardarFirmaCanvas('${o.id}', 'cliente')" style="flex:2;">Guardar Firma Cliente</button>
                 </div>
               </div>`)
          }
        </div>
        
      </div>
    `)}
  `;

  const modalDetalleOverlay = document.getElementById('modal-detalle-overlay');
  if (modalDetalleOverlay) modalDetalleOverlay.classList.add('open');
  document.body.style.overflow = 'hidden';
  const fab = document.getElementById('mobile-fab-container');
  if (fab) fab.classList.add('hidden');
  lucide.createIcons();
  
  setTimeout(() => {
    if (!o.cierre_papel_pdf) {
      if ((!o.firma_tecnico_base64 || o.firma_tecnico_base64 === '__DELETED__')) inicializarCanvasFirma('tecnico');
      if ((o.firma_tecnico_base64 && o.firma_tecnico_base64 !== '__DELETED__') && (!o.firma_cliente_base64 || o.firma_cliente_base64 === '__DELETED__')) inicializarCanvasFirma('cliente');
    }
  }, 100);
}

function agregarRenglonTecnicoCierre(tecnicoNombre = '', horas = '', fecha_inicio = '', fecha_fin = '', trayectos = '', ida = '', regreso = '', existingId = '') {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('cp-tecnicos-lista');
  if (!container) return;
  const safeGenId = () => 'cp-' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : (Date.now() + '-' + Math.random().toString(36).substring(2, 7)));
  const rowId = existingId || safeGenId();
  const div = document.createElement('div');
  div.id = rowId;
  div.style.display = 'flex';
  div.style.gap = '0.35rem';
  div.style.alignItems = 'center';
  div.style.marginBottom = '0.25rem';
  
  let options = '<option value="">-- Seleccionar Técnico --</option>';
  const userList = (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios : ((typeof window !== 'undefined' && Array.isArray(window.usuarios)) ? window.usuarios : []);
  const sortedUsers = [...userList].sort((a,b) => (a.nombre || '').localeCompare(b.nombre || ''));
  sortedUsers.forEach(u => {
    const selected = u.nombre === tecnicoNombre ? 'selected' : '';
    options += `<option value="${u.nombre}" ${selected}>${u.nombre}</option>`;
  });
  
  div.innerHTML = `
    <select class="cp-tecnico-select" required style="flex:2; min-width:130px; padding:0.4rem; border:1px solid var(--border); border-radius:4px; background:var(--bg-secondary); color:var(--text-primary); font-size:0.85rem;">
      ${options}
    </select>
    <input type="number" class="cp-tecnico-horas" step="0.5" min="0" value="${horas}" placeholder="Hrs/Día" required style="flex:1; min-width:60px; padding:0.4rem; border:1px solid var(--border); border-radius:4px; background:var(--bg-secondary); color:var(--text-primary); font-size:0.85rem;" title="Horas Trabajadas por Día" />
    <input type="date" class="cp-tecnico-fecha-inicio" value="${fecha_inicio}" required style="flex:1.8; min-width:115px; padding:0.4rem; border:1px solid var(--border); border-radius:4px; background:var(--bg-secondary); color:var(--text-primary); font-size:0.85rem;" title="Fecha de Inicio" />
    <input type="date" class="cp-tecnico-fecha-fin" value="${fecha_fin}" style="flex:1.8; min-width:115px; padding:0.4rem; border:1px solid var(--border); border-radius:4px; background:var(--bg-secondary); color:var(--text-primary); font-size:0.85rem;" title="Fecha de Fin (Opcional)" />
    <input type="number" class="cp-tecnico-ida" step="0.5" min="0" value="${ida}" placeholder="Ida" required style="flex:1; min-width:60px; padding:0.4rem; border:1px solid var(--border); border-radius:4px; background:var(--bg-secondary); color:var(--text-primary); font-size:0.85rem;" title="Ida (Horas de Traslado)" />
    <input type="number" class="cp-tecnico-regreso" step="0.5" min="0" value="${regreso}" placeholder="Regreso" required style="flex:1; min-width:60px; padding:0.4rem; border:1px solid var(--border); border-radius:4px; background:var(--bg-secondary); color:var(--text-primary); font-size:0.85rem;" title="Regreso (Horas de Retorno)" />
    <input type="number" class="cp-tecnico-trayectos" step="0.5" min="0" value="${trayectos}" placeholder="Tray." required style="flex:1.2; min-width:75px; padding:0.4rem; border:1px solid var(--border); border-radius:4px; background:var(--bg-secondary); color:var(--text-primary); font-size:0.85rem;" title="Número de Trayectos" />
    <div style="display:flex; gap:0.25rem; flex-shrink:0;">
      <button type="button" onclick="window.agregarRenglonTecnicoCierre(document.querySelector('#${rowId} .cp-tecnico-select').value)" class="action-btn" style="padding:0.35rem; display:inline-flex; align-items:center; justify-content:center; background:rgba(79, 70, 229, 0.08); color:#4f46e5; border:1px solid rgba(79, 70, 229, 0.15);" title="Copiar técnico"><i data-lucide="copy" style="width:14px; height:14px;"></i></button>
      <button type="button" onclick="document.getElementById('${rowId}').remove()" class="action-btn del" style="padding:0.35rem; display:inline-flex; align-items:center; justify-content:center;" title="Eliminar"><i data-lucide="trash-2" style="width:14px; height:14px;"></i></button>
    </div>
  `;
  container.appendChild(div);
  if (typeof lucide !== 'undefined' && lucide.createIcons) {
    lucide.createIcons();
  }
};

function abrirCierrePapel(ordenId) {
  if (typeof document === 'undefined') return;
  const list = (typeof ordenes !== 'undefined' && Array.isArray(ordenes)) ? ordenes : ((typeof window !== 'undefined' && Array.isArray(window.ordenes)) ? window.ordenes : []);
  const o = list.find(x => x && (String(x.id) === String(ordenId) || (x.folio && String(x.folio) === String(ordenId))));
  if (!o) {
    if (typeof mostrarNotificacion === 'function') mostrarNotificacion('Orden no encontrada.', 'error');
    else if (typeof window !== 'undefined' && window.mostrarNotificacion) window.mostrarNotificacion('Orden no encontrada.', 'error');
    return;
  }
  
  // Guardar ID
  const cpIdInput = document.getElementById('cp-orden-id');
  if (cpIdInput) cpIdInput.value = o.id;
  
  // Resetear el formulario
  const form = document.getElementById('form-cierre-papel');
  if (form) form.reset();
  
  // Limpiar lista de técnicos y pre-poblar
  const container = document.getElementById('cp-tecnicos-lista');
  if (container) container.innerHTML = '';
  
  const safeGenId = () => 'cp-' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : (Date.now() + '-' + Math.random().toString(36).substring(2, 7)));

  let tecnicosLista = [];
  if (o.cierre_papel_tecnicos_horas && o.cierre_papel_tecnicos_horas.length > 0) {
    tecnicosLista = o.cierre_papel_tecnicos_horas.map(item => ({
      id: item.id || safeGenId(),
      tecnico: item.tecnico,
      horas: item.horas,
      fecha_inicio: item.fecha_inicio || item.fecha || item.dias || '',
      fecha_fin: item.fecha_fin || item.fecha_inicio || item.fecha || item.dias || '',
      trayectos: item.trayectos,
      ida: item.ida !== undefined ? item.ida : '',
      regreso: item.regreso !== undefined ? item.regreso : ''
    }));
  } else if (o.tecnicosAsignados && o.tecnicosAsignados.length > 0) {
    tecnicosLista = o.tecnicosAsignados.map(t => ({ id: safeGenId(), tecnico: t, horas: '', fecha_inicio: '', fecha_fin: '', trayectos: '', ida: '', regreso: '' }));
  } else if (o.tecnico) {
    tecnicosLista = o.tecnico.split(',').map(t => t.trim()).filter(Boolean).map(t => ({ id: safeGenId(), tecnico: t, horas: '', fecha_inicio: '', fecha_fin: '', trayectos: '', ida: '', regreso: '' }));
  }
  
  tecnicosLista.forEach(item => {
    if (typeof window.agregarRenglonTecnicoCierre === 'function') {
      window.agregarRenglonTecnicoCierre(item.tecnico, item.horas, item.fecha_inicio, item.fecha_fin, item.trayectos, item.ida, item.regreso, item.id);
    } else if (typeof agregarRenglonTecnicoCierre === 'function') {
      agregarRenglonTecnicoCierre(item.tecnico, item.horas, item.fecha_inicio, item.fecha_fin, item.trayectos, item.ida, item.regreso, item.id);
    }
  });
  
  // Abrir modal
  const overlay = document.getElementById('modal-cierre-papel-overlay');
  if (overlay) overlay.classList.add('open');
  document.body.style.overflow = 'hidden';
  if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
};

function cerrarCierrePapel(e) {
  if (typeof document === 'undefined') return;
  if (e && (e.target === document.getElementById('modal-cierre-papel-overlay') || e.target?.classList?.contains('modal-overlay'))) return;
  const overlay = document.getElementById('modal-cierre-papel-overlay');
  if (overlay) overlay.classList.remove('open');
  const modalDetalle = document.getElementById('modal-detalle-overlay');
  if (!modalDetalle || !modalDetalle.classList.contains('open')) {
    document.body.style.overflow = '';
  }
};

async function confirmarCierrePapel(e) {
  if (typeof document === 'undefined') return;
  e.preventDefault();
  
  const ordenId = document.getElementById('cp-orden-id')?.value;
  const list = (typeof ordenes !== 'undefined' && Array.isArray(ordenes)) ? ordenes : ((typeof window !== 'undefined' && Array.isArray(window.ordenes)) ? window.ordenes : []);
  const o = list.find(x => x && (String(x.id) === String(ordenId) || (x.folio && String(x.folio) === String(ordenId))));
  if (!o) {
    if (typeof mostrarNotificacion === 'function') mostrarNotificacion('No se encontró la orden especificada.', 'error');
    else if (typeof window !== 'undefined' && window.mostrarNotificacion) window.mostrarNotificacion('No se encontró la orden especificada.', 'error');
    return;
  }
  
  const fileInput = document.getElementById('cp-pdf-file');
  const file = fileInput?.files?.[0];
  if (!file) {
    mostrarNotificacion('Por favor, seleccione un archivo PDF.', 'warning');
    return;
  }
  
  const nuevoEstado = document.getElementById('cp-estado')?.value || 'Completado';
  const motivo = (document.getElementById('cp-motivo')?.value || '').trim();
  if (motivo.length < 5) {
    mostrarNotificacion('Por favor, ingrese un motivo de al menos 5 caracteres.', 'warning');
    return;
  }

  const rows = document.querySelectorAll('#cp-tecnicos-lista > div');
  const tecnicosHoras = [];
  let isInvalid = false;
  for (const row of rows) {
    const rowId = row.id;
    const tecnicoSelect = row.querySelector('.cp-tecnico-select');
    const horasInput = row.querySelector('.cp-tecnico-horas');
    const fechaInicioInput = row.querySelector('.cp-tecnico-fecha-inicio');
    const fechaFinInput = row.querySelector('.cp-tecnico-fecha-fin');
    const trayectosInput = row.querySelector('.cp-tecnico-trayectos');
    const idaInput = row.querySelector('.cp-tecnico-ida');
    const regresoInput = row.querySelector('.cp-tecnico-regreso');
    
    if (tecnicoSelect && horasInput && fechaInicioInput && fechaFinInput && trayectosInput && idaInput && regresoInput) {
      const tecnico = tecnicoSelect.value;
      const horasVal = horasInput.value.trim();
      const fechaInicioVal = fechaInicioInput.value.trim();
      const fechaFinVal = fechaFinInput.value.trim() || fechaInicioVal;
      const trayectosVal = trayectosInput.value.trim();
      const idaVal = idaInput.value.trim();
      const regresoVal = regresoInput.value.trim();
      
      const hasAnyVal = horasVal || fechaInicioVal || fechaFinInput.value.trim() || trayectosVal || idaVal || regresoVal;
      
      if (!tecnico && hasAnyVal) {
        mostrarNotificacion('Debe seleccionar un técnico para los datos ingresados.', 'warning');
        isInvalid = true;
        break;
      }
      if (tecnico && (!horasVal || !fechaInicioVal || !trayectosVal || !idaVal || !regresoVal)) {
        mostrarNotificacion('Debe ingresar las horas, la fecha de inicio, la ida, el regreso y los trayectos para el técnico seleccionado.', 'warning');
        isInvalid = true;
        break;
      }
      
      if (tecnico && horasVal && fechaInicioVal && trayectosVal && idaVal && regresoVal) {
        const hrs = parseFloat(horasVal);
        const trs = parseFloat(trayectosVal);
        const ida = parseFloat(idaVal);
        const regreso = parseFloat(regresoVal);
        
        if (isNaN(hrs) || hrs < 0 || isNaN(trs) || trs < 0 || isNaN(ida) || ida < 0 || isNaN(regreso) || regreso < 0) {
          mostrarNotificacion('Los valores de horas, ida, regreso y trayectos deben ser números mayores o iguales a cero.', 'warning');
          isInvalid = true;
          break;
        }
        
        if (new Date(fechaFinVal) < new Date(fechaInicioVal)) {
          mostrarNotificacion('La fecha de fin no puede ser anterior a la fecha de inicio.', 'warning');
          isInvalid = true;
          break;
        }
        
        tecnicosHoras.push({
          id: rowId,
          tecnico,
          horas: hrs,
          fecha_inicio: fechaInicioVal,
          fecha_fin: fechaFinVal,
          trayectos: trs,
          ida,
          regreso
        });
      }
    }
  }
  if (isInvalid) return;
  
  const btnSubmit = e.target.querySelector('button[type="submit"]');
  let originalBtnText = '';
  if (btnSubmit) {
    originalBtnText = btnSubmit.innerHTML;
    btnSubmit.disabled = true;
    btnSubmit.innerHTML = '<i class="rotating" data-lucide="loader-2" style="width:14px;height:14px;vertical-align:middle;margin-right:4px;"></i> Guardando...';
    if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
  }
  
  try {
    let publicUrl = null;
    const timestamp = Date.now();
    const safeRand = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).substring(2, 7);
    const uniqueName = `cierre_papel_${timestamp}_${safeRand}.pdf`;
    const filePath = `ordenes/${o.id || ordenId}/${uniqueName}`;
    
    const fileToDataUrl = (blob) => {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Error al procesar el archivo localmente.'));
        reader.readAsDataURL(blob);
      });
    };

    const isOnline = (typeof navigator !== 'undefined' ? navigator.onLine : true) && !!(typeof window !== 'undefined' && window.supabaseClient && window.supabaseClient.storage);

    if (!isOnline) {
      mostrarNotificacion('Guardando archivo localmente (Modo Offline)...', 'info');
      publicUrl = await fileToDataUrl(file);
    } else {
      try {
        mostrarNotificacion('Subiendo PDF a Supabase Storage...', 'info');
        const uploadPromise = window.supabaseClient.storage
          .from('evidencias')
          .upload(filePath, file, {
            cacheControl: '3600',
            upsert: true
          });

        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Tiempo de espera agotado al subir el PDF (15s)')), 15000)
        );

        const { data: uploadData, error: uploadErr } = await Promise.race([uploadPromise, timeoutPromise]);
        if (uploadErr) throw uploadErr;

        const { data: urlData } = window.supabaseClient.storage
          .from('evidencias')
          .getPublicUrl(filePath);

        publicUrl = urlData ? urlData.publicUrl : null;
      } catch (uploadErr) {
        console.warn('Fallo la subida a Supabase Storage. Guardando localmente:', uploadErr);
        mostrarNotificacion('No se pudo subir a la nube (' + (uploadErr.message || 'Error de red') + '). Guardando copia local...', 'warning');
        publicUrl = await fileToDataUrl(file);
      }
    }

    // Ubicar orden en los arreglos
    let targetList = (typeof ordenes !== 'undefined' && Array.isArray(ordenes)) ? ordenes : ((typeof window !== 'undefined' && Array.isArray(window.ordenes)) ? window.ordenes : []);
    const idx = targetList.findIndex(x => x && (String(x.id) === String(o.id) || (x.folio && String(x.folio) === String(o.folio))));
    if (idx === -1) {
      throw new Error('No se encontró la orden en memoria para registrar el cierre.');
    }

    const userList = (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios : ((typeof window !== 'undefined' && Array.isArray(window.usuarios)) ? window.usuarios : []);
    const sess = (typeof currentSession !== 'undefined' && currentSession) ? currentSession : ((typeof window !== 'undefined' && window.currentSession) ? window.currentSession : {});
    const currentUser = userList.find(u => u && u.id === sess.userId);
    const usuarioNombre = currentUser ? currentUser.nombre : (sess.nombre || 'Supervisor');

    targetList[idx].cierre_papel_pdf = publicUrl;
    targetList[idx].cierre_papel_motivo = motivo;
    targetList[idx].cierre_papel_usuario = usuarioNombre;
    targetList[idx].cierre_papel_fecha = new Date().toISOString();
    targetList[idx].cierre_papel_tecnicos_horas = tecnicosHoras;
    targetList[idx].estado = nuevoEstado;

    // Sincronizar con la bitácora para reflejar en el calendario
    if (!targetList[idx].bitacora) targetList[idx].bitacora = [];

    // Expandir cada rango en entradas de un día individuales
    const obtenerFechasEnRango = (inicio, fin) => {
      const fechas = [];
      let current = new Date(inicio + 'T00:00:00');
      const end = new Date(fin + 'T00:00:00');
      while (current <= end) {
        const y = current.getFullYear();
        const m = String(current.getMonth() + 1).padStart(2, '0');
        const d = String(current.getDate()).padStart(2, '0');
        fechas.push(`${y}-${m}-${d}`);
        current.setDate(current.getDate() + 1);
      }
      return fechas;
    };

    const expandedEntries = [];
    tecnicosHoras.forEach(row => {
      const fechas = obtenerFechasEnRango(row.fecha_inicio, row.fecha_fin);
      fechas.forEach(f => {
        expandedEntries.push({
          id: `${row.id}-${f}`,
          tecnico: row.tecnico,
          horas: row.horas,
          fecha: f,
          trayectos: row.trayectos,
          ida: row.ida,
          regreso: row.regreso
        });
      });
    });

    // Filtrar entradas obsoletas de cierre en papel en o.bitacora
    targetList[idx].bitacora = targetList[idx].bitacora.filter(b => {
      if (b.cierre_papel) {
        return expandedEntries.some(ee => ee.id === b.id);
      }
      return true;
    });

    // Limpiar eventos eliminados del calendario
    try {
      const localEventos = JSON.parse(localStorage.getItem('sapi_calendario_eventos') || '[]');
      const updatedEventos = [];
      for (const ev of localEventos) {
        if (ev && (String(ev.ordenId) === String(o.id) || (o.folio && String(ev.ordenId) === String(o.folio))) && ev.id) {
          const cleanEvId = String(ev.id).replace('bit-', '');
          const isPaperClosureEvent = cleanEvId.startsWith('cp-');
          if (isPaperClosureEvent) {
            const stillExists = targetList[idx].bitacora.some(b => b.id === cleanEvId || b.id === ev.id || `bit-${b.id}` === ev.id);
            if (!stillExists) {
              if (window.deleteFromSupabase) {
                window.deleteFromSupabase('calendario_eventos', ev.id);
                window.deleteFromSupabase('calendario_eventos', `bit-traslado-ida-${cleanEvId}`);
                window.deleteFromSupabase('calendario_eventos', `bit-traslado-regreso-${cleanEvId}`);
              }
              continue;
            }
          }
        }
        updatedEventos.push(ev);
      }
      localStorage.setItem('sapi_calendario_eventos', JSON.stringify(updatedEventos));
    } catch (e) {
      console.warn('Error al limpiar eventos del calendario:', e);
    }

    // Crear/actualizar entradas y actualizar calendario
    expandedEntries.forEach(ee => {
      let bEntry = targetList[idx].bitacora.find(b => b.id === ee.id);
      
      const entrada = '08:00';
      const baseHour = 8;
      const totalHours = parseFloat(ee.horas);
      const endHour = baseHour + totalHours;
      const endHH = Math.floor(endHour).toString().padStart(2, '0');
      const endMM = Math.round((endHour % 1) * 60).toString().padStart(2, '0');
      const salida = `${endHH}:${endMM}`;
      
      if (bEntry) {
        bEntry.fecha = ee.fecha;
        bEntry.tecnico = ee.tecnico;
        bEntry.realizado = true;
        bEntry.entrada = entrada;
        bEntry.salida = salida;
        bEntry.horas_traslado = ee.ida || null;
        bEntry.horas_regreso = ee.regreso || null;
        if (!bEntry.nota || !bEntry.nota.includes('Cierre en papel')) {
          bEntry.nota = `Cierre en papel: ${motivo}. ` + (bEntry.nota || '');
        }
        bEntry.cierre_papel = true;
      } else {
        bEntry = {
          id: ee.id,
          fecha: ee.fecha,
          tecnico: ee.tecnico,
          tipo: 'Servicio',
          nota: `Cierre en papel: ${motivo}`,
          entrada: entrada,
          salida: salida,
          horas_traslado: ee.ida || null,
          horas_regreso: ee.regreso || null,
          realizado: true,
          cierre_papel: true,
          asignadoPorName: usuarioNombre,
          asignadoPorId: sess.userId || null
        };
        targetList[idx].bitacora.push(bEntry);
      }
      
      if (typeof actualizarEventoCalendarioDesdeBitacora === 'function') {
        try {
          actualizarEventoCalendarioDesdeBitacora(targetList[idx], bEntry);
        } catch (calErr) {
          console.warn('Error al actualizar evento de calendario:', calErr);
        }
      }
    });

    // Sincronizar en window.ordenes si difiere de targetList
    if (typeof window !== 'undefined' && Array.isArray(window.ordenes) && window.ordenes !== targetList) {
      const wIdx = window.ordenes.findIndex(x => x && (String(x.id) === String(o.id) || (x.folio && String(x.folio) === String(o.folio))));
      if (wIdx !== -1) window.ordenes[wIdx] = targetList[idx];
      else window.ordenes.push(targetList[idx]);
    }
    if (typeof ordenes !== 'undefined' && Array.isArray(ordenes) && ordenes !== targetList) {
      const oIdx = ordenes.findIndex(x => x && (String(x.id) === String(o.id) || (x.folio && String(x.folio) === String(o.folio))));
      if (oIdx !== -1) ordenes[oIdx] = targetList[idx];
      else ordenes.push(targetList[idx]);
    }

    targetList[idx]._synced = false;
    try {
      safeSetJSON('sapi_ordenes', targetList);
    } catch (err) {
      console.warn('Error al guardar en almacenamiento local:', err);
    }

    const pdfSavedLocally = typeof publicUrl === 'string' && publicUrl.startsWith('data:');
    if (pdfSavedLocally && typeof window.addToSyncQueue === 'function') {
      window.addToSyncQueue('ordenes', 'upsert', targetList[idx]);
    }
    
    let pushRes = null;
    let pushFailed = false;
    if (window.pushToSupabase) {
      try {
        pushRes = await window.pushToSupabase('ordenes', targetList[idx]);
      } catch (err) {
        pushFailed = true;
        console.error('Error al sincronizar cierre en papel con la nube:', err);
        if (typeof window.addToSyncQueue === 'function') window.addToSyncQueue('ordenes', 'upsert', targetList[idx]);
      }
    }

    const isPendingCloud = pdfSavedLocally || pushFailed || Boolean(pushRes && (pushRes.offlineQueued || pushRes.partialSync)) || (typeof targetList[idx].cierre_papel_pdf === 'string' && targetList[idx].cierre_papel_pdf.startsWith('data:'));
    mostrarNotificacion(
      isPendingCloud ? 'Cierre guardado localmente. Pendiente de subir PDF/datos a la nube al recuperar conexión.' : 'Orden cerrada correctamente.',
      isPendingCloud ? 'warning' : 'success'
    );
    
    cerrarCierrePapel();

    try {
      if (typeof verDetalle === 'function') verDetalle(o.id || ordenId);
      else if (typeof window !== 'undefined' && typeof window.verDetalle === 'function') window.verDetalle(o.id || ordenId);
    } catch (vdErr) {
      console.warn('Error al refrescar detalle:', vdErr);
    }
    
    try {
      if (typeof renderTabla === 'function') {
        renderTabla();
        renderTabla('servicios');
      } else if (typeof window !== 'undefined' && typeof window.renderTabla === 'function') {
        window.renderTabla();
        window.renderTabla('servicios');
      }
    } catch (e) {
      console.warn('Error al refrescar tablas:', e);
    }
  } catch (globalErr) {
    console.error('Error durante el cierre en papel:', globalErr);
    mostrarNotificacion('Error al procesar el cierre: ' + (globalErr.message || globalErr), 'error');
  } finally {
    if (btnSubmit) {
      btnSubmit.disabled = false;
      btnSubmit.innerHTML = originalBtnText;
      if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
    }
  }
};

// ===== CIERRE Y REAPERTURA ADMINISTRATIVA FORMAL =====
async function confirmarCierreOrdenAdmin(ordenId) {
  if (typeof document === 'undefined') return;
  const currentSession = (typeof window !== 'undefined' && window.currentSession) ? window.currentSession : null;
  const isAllowedCloseRole = currentSession && ['superadmin', 'admin', 'supervisor'].includes(currentSession.viewMode);
  if (!isAllowedCloseRole) {
    if (typeof mostrarNotificacion === 'function') mostrarNotificacion('Solo los administradores y supervisores pueden realizar el cierre formal de la orden.', 'warning');
    else if (window.mostrarNotificacion) window.mostrarNotificacion('Solo los administradores y supervisores pueden realizar el cierre formal de la orden.', 'warning');
    return;
  }

  const idTarget = ordenId || window.currentDetalleOrdenId;
  const o = ordenes.find(x => x && (x.id === idTarget || x.folio === idTarget));
  if (!o) {
    if (typeof mostrarNotificacion === 'function') mostrarNotificacion('Orden no encontrada.', 'error');
    else if (window.mostrarNotificacion) window.mostrarNotificacion('Orden no encontrada.', 'error');
    return;
  }

  const folioText = o.folio || o.id;
  const sinFirmas = (!o.firma_cliente_base64 || o.firma_cliente_base64 === '__DELETED__') && !o.cierre_papel_pdf;
  const advertenciaFirmas = sinFirmas ? '<br><br><span style="color:#d97706;font-size:0.85rem;">⚠️ <strong>Nota:</strong> Esta orden aún no cuenta con firma de cliente ni cierre en papel registrado.</span>' : '';

  const confirmado = (typeof window.confirmarAccion === 'function')
    ? await window.confirmarAccion({
        titulo: 'Cierre Administrativo Formal',
        mensaje: `¿Deseas cerrar formalmente la orden <strong>${safeEscapeHTML(folioText)}</strong>?${advertenciaFirmas}<br><br>La orden pasará a estado <strong>Cerrada</strong> y saldrá de la Junta de Revisión de Pendientes.`,
        icono: 'check-circle-2',
        esPeligroso: false
      })
    : confirm(`¿Deseas cerrar formalmente la orden ${folioText}? Pasará a estado "Cerrada" y saldrá de la Junta.`);

  if (!confirmado) return;

  const idx = ordenes.findIndex(x => x && (x.id === o.id || (x.folio && x.folio === o.folio)));
  if (idx === -1) return;

  const currentUser = (typeof usuarios !== 'undefined' && Array.isArray(usuarios)) ? usuarios.find(u => u.id === currentSession.userId) : null;
  const usuarioNombre = currentUser ? currentUser.nombre : (currentSession.nombre || 'Administrador');

  ordenes[idx].estado = 'Cerrada';
  ordenes[idx].fecha_cierre_admin = new Date().toISOString();
  ordenes[idx].cerrado_por_admin = usuarioNombre;
  ordenes[idx]._synced = false;

  if (typeof window !== 'undefined' && Array.isArray(window.ordenes)) {
    const wIdx = window.ordenes.findIndex(x => x.id === ordenes[idx].id);
    if (wIdx >= 0) window.ordenes[wIdx] = ordenes[idx];
    else window.ordenes.push(ordenes[idx]);
  }

  try {
    if (typeof safeSetJSON === 'function') {
      safeSetJSON('sapi_ordenes', ordenes);
    } else {
      localStorage.setItem('sapi_ordenes', JSON.stringify(ordenes));
    }
  } catch (err) {
    console.error('[confirmarCierreOrdenAdmin] Error guardando local:', err);
  }

  let pushRes = null;
  let pushFailed = false;
  if (window.pushToSupabase) {
    try {
      pushRes = await window.pushToSupabase('ordenes', ordenes[idx]);
    } catch (err) {
      pushFailed = true;
      console.error('[confirmarCierreOrdenAdmin] Error supabase:', err);
      if (typeof window.addToSyncQueue === 'function') window.addToSyncQueue('ordenes', 'upsert', ordenes[idx]);
    }
  }

  if (window.trackTelemetryEvent) {
    window.trackTelemetryEvent('Cierre Formal de Orden (Admin)', { id: o.id, folio: o.folio, usuario: usuarioNombre });
  }

  const isPendingCloud = pushFailed || Boolean(pushRes && (pushRes.offlineQueued || pushRes.partialSync));
  const msgCierre = isPendingCloud
    ? `Orden ${folioText} cerrada localmente. Pendiente de sincronizar a la nube.`
    : `Orden ${folioText} cerrada formalmente con éxito.`;
  const tipoCierre = isPendingCloud ? 'warning' : 'success';
  if (typeof mostrarNotificacion === 'function') mostrarNotificacion(msgCierre, tipoCierre);
  else if (window.mostrarNotificacion) window.mostrarNotificacion(msgCierre, tipoCierre);

  verDetalle(o.id);

  try {
    if (typeof renderTabla === 'function') {
      renderTabla();
      renderTabla('servicios');
    }
    if (typeof renderStats === 'function') renderStats();
    if (typeof window.renderJuntaRevision === 'function' && document.getElementById('view-junta')?.classList.contains('active')) {
      window.renderJuntaRevision();
    }
  } catch (e) {
    console.error('[confirmarCierreOrdenAdmin] Error refrescando vistas:', e);
  }
}

async function confirmarReaperturaOrdenAdmin(ordenId) {
  if (typeof document === 'undefined') return;
  const currentSession = (typeof window !== 'undefined' && window.currentSession) ? window.currentSession : null;
  const isAllowedCloseRole = currentSession && ['superadmin', 'admin', 'supervisor'].includes(currentSession.viewMode);
  if (!isAllowedCloseRole) {
    if (typeof mostrarNotificacion === 'function') mostrarNotificacion('Solo los administradores y supervisores pueden reabrir una orden cerrada.', 'warning');
    else if (window.mostrarNotificacion) window.mostrarNotificacion('Solo los administradores y supervisores pueden reabrir una orden cerrada.', 'warning');
    return;
  }

  const idTarget = ordenId || window.currentDetalleOrdenId;
  const o = ordenes.find(x => x && (x.id === idTarget || x.folio === idTarget));
  if (!o) {
    if (typeof mostrarNotificacion === 'function') mostrarNotificacion('Orden no encontrada.', 'error');
    else if (window.mostrarNotificacion) window.mostrarNotificacion('Orden no encontrada.', 'error');
    return;
  }

  const folioText = o.folio || o.id;

  const confirmado = (typeof window.confirmarAccion === 'function')
    ? await window.confirmarAccion({
        titulo: 'Reabrir Orden de Servicio',
        mensaje: `¿Deseas reabrir la orden <strong>${safeEscapeHTML(folioText)}</strong>?<br><br>La orden volverá al estado <strong>Completado</strong> y volverá a mostrarse en la Junta de Revisión si tiene trámites pendientes.`,
        icono: 'rotate-ccw',
        esPeligroso: true
      })
    : confirm(`¿Deseas reabrir la orden ${folioText}? Volverá a estado "Completado".`);

  if (!confirmado) return;

  const idx = ordenes.findIndex(x => x && (x.id === o.id || (x.folio && x.folio === o.folio)));
  if (idx === -1) return;

  ordenes[idx].estado = 'Completado';
  ordenes[idx].reabierto_por_admin = currentSession.nombre || 'Administrador';
  ordenes[idx].fecha_reapertura_admin = new Date().toISOString();
  ordenes[idx]._synced = false;

  if (typeof window !== 'undefined' && Array.isArray(window.ordenes)) {
    const wIdx = window.ordenes.findIndex(x => x.id === ordenes[idx].id);
    if (wIdx >= 0) window.ordenes[wIdx] = ordenes[idx];
    else window.ordenes.push(ordenes[idx]);
  }

  try {
    if (typeof safeSetJSON === 'function') {
      safeSetJSON('sapi_ordenes', ordenes);
    } else {
      localStorage.setItem('sapi_ordenes', JSON.stringify(ordenes));
    }
  } catch (err) {
    console.error('[confirmarReaperturaOrdenAdmin] Error guardando local:', err);
  }

  let pushRes = null;
  let pushFailed = false;
  if (window.pushToSupabase) {
    try {
      pushRes = await window.pushToSupabase('ordenes', ordenes[idx], { allowStateDowngrade: true });
    } catch (err) {
      pushFailed = true;
      console.error('[confirmarReaperturaOrdenAdmin] Error supabase:', err);
      if (typeof window.addToSyncQueue === 'function') window.addToSyncQueue('ordenes', 'upsert', ordenes[idx]);
    }
  }

  if (window.trackTelemetryEvent) {
    window.trackTelemetryEvent('Reapertura de Orden (Admin)', { id: o.id, folio: o.folio });
  }

  const isPendingCloud = pushFailed || Boolean(pushRes && (pushRes.offlineQueued || pushRes.partialSync));
  const msgReap = isPendingCloud
    ? `Orden ${folioText} reabierta localmente. Pendiente de sincronizar a la nube.`
    : `Orden ${folioText} reabierta al estado Completado.`;
  const tipoReap = isPendingCloud ? 'warning' : 'info';
  if (typeof mostrarNotificacion === 'function') mostrarNotificacion(msgReap, tipoReap);
  else if (window.mostrarNotificacion) window.mostrarNotificacion(msgReap, tipoReap);

  verDetalle(o.id);

  try {
    if (typeof renderTabla === 'function') {
      renderTabla();
      renderTabla('servicios');
    }
    if (typeof renderStats === 'function') renderStats();
    if (typeof window.renderJuntaRevision === 'function' && document.getElementById('view-junta')?.classList.contains('active')) {
      window.renderJuntaRevision();
    }
  } catch (e) {
    console.error('[confirmarReaperturaOrdenAdmin] Error refrescando vistas:', e);
  }
}

// ===== LOGICA DEL CANVAS DE FIRMA =====
let canvasesFirma = {
  tecnico: { canvas: null, ctx: null, dibujando: false },
  cliente: { canvas: null, ctx: null, dibujando: false }
};

function inicializarCanvasFirma(tipo) {
  if (typeof document === 'undefined') return;
  const c = document.getElementById(`firma-${tipo}-canvas`);
  if (!c) return;
  const ctx = c.getContext('2d');
  
  canvasesFirma[tipo].canvas = c;
  canvasesFirma[tipo].ctx = ctx;
  
  // Asegurar dimensiones reales de renderizado para evitar deformación por escala CSS y desfases de toque
  const parentWidth = c.parentElement ? c.parentElement.clientWidth : 0;
  c.width = c.offsetWidth || c.clientWidth || parentWidth || 320;
  c.height = c.offsetHeight || c.clientHeight || 150;
  
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#000000';

  // Manejo responsivo y fluido ante rotación o redimensionamiento del celular del técnico
  if (canvasesFirma[tipo].resizeHandler) {
    window.removeEventListener('resize', canvasesFirma[tipo].resizeHandler);
  }
  
  const resizeHandler = () => {
    if (!c) return;
    const currentWidth = c.offsetWidth || c.clientWidth || (c.parentElement ? c.parentElement.clientWidth : 0) || 320;
    if (c.width !== currentWidth) {
      let tempImage = null;
      try {
        tempImage = ctx.getImageData(0, 0, c.width, c.height);
      } catch(e) {}
      
      c.width = currentWidth;
      c.height = c.offsetHeight || c.clientHeight || 150;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#000000';
      
      if (tempImage) {
        try {
          ctx.putImageData(tempImage, 0, 0);
        } catch(e) {}
      }
    }
  };
  
  canvasesFirma[tipo].resizeHandler = resizeHandler;
  window.addEventListener('resize', resizeHandler);

  const startDraw = (e) => { canvasesFirma[tipo].dibujando = true; ctx.beginPath(); ctx.moveTo(getX(e, c), getY(e, c)); e.preventDefault(); };
  const draw = (e) => { if(!canvasesFirma[tipo].dibujando) return; ctx.lineTo(getX(e, c), getY(e, c)); ctx.stroke(); e.preventDefault(); };
  const stopDraw = () => { canvasesFirma[tipo].dibujando = false; ctx.closePath(); };

  const getX = (e, canvas) => e.touches ? e.touches[0].clientX - canvas.getBoundingClientRect().left : e.clientX - canvas.getBoundingClientRect().left;
  const getY = (e, canvas) => e.touches ? e.touches[0].clientY - canvas.getBoundingClientRect().top : e.clientY - canvas.getBoundingClientRect().top;

  c.addEventListener('mousedown', startDraw);
  c.addEventListener('mousemove', draw);
  c.addEventListener('mouseup', stopDraw);
  c.addEventListener('mouseout', stopDraw);
  
  c.addEventListener('touchstart', startDraw, {passive: false});
  c.addEventListener('touchmove', draw, {passive: false});
  c.addEventListener('touchend', stopDraw);
}

function borrarCanvasFirma(tipo) {
  if (typeof document === 'undefined') return;
  const c = canvasesFirma[tipo].canvas;
  const ctx = canvasesFirma[tipo].ctx;
  if (ctx && c) {
    ctx.clearRect(0, 0, c.width, c.height);
  }
}

async function guardarFirmaCanvas(ordenId, tipo) {
  if (typeof document === 'undefined') return;
  const c = canvasesFirma[tipo].canvas;
  const ctx = canvasesFirma[tipo].ctx;
  if (!c) return;
  
  const isBlank = !ctx.getImageData(0, 0, c.width, c.height).data.some(channel => channel !== 0);
  if (isBlank) {
    mostrarNotificacion(`Por favor firme como ${tipo} antes de guardar.`, 'warning');
    return;
  }

  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = c.width;
  tempCanvas.height = c.height;
  const tCtx = tempCanvas.getContext('2d');
  tCtx.fillStyle = '#FFFFFF';
  tCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
  tCtx.drawImage(c, 0, 0);
  
  const base64Firma = tempCanvas.toDataURL('image/jpeg', 0.5);
  
  const idx = ordenes.findIndex(o => o.id === ordenId);
  if (idx !== -1) {
    if (ordenes[idx].cierre_papel_pdf) {
      mostrarNotificacion('No se pueden registrar firmas en una orden cerrada en papel.', 'error');
      return;
    }
    const fechaFirma = new Date().toISOString();
    
    const ev = ordenes[idx].evidencias || {};
    const oObj = ordenes[idx];
    const tieneUbicacionSitio = !!(oObj.ubicacion_sitio && oObj.ubicacion_sitio.trim());
    const tieneOperador = !!(oObj.operador && oObj.operador.trim());
    const tieneObligatorias = !!(ev.fotoInicio && ev.fotoFin);
    
    if (!tieneObligatorias || !tieneUbicacionSitio || !tieneOperador) {
      let faltantes = [];
      if (!tieneUbicacionSitio) faltantes.push("Ubicación en Sitio");
      if (!tieneOperador) faltantes.push("Operador");
      if (!tieneObligatorias) faltantes.push("Fotos de Inicio y Fin");
      mostrarNotificacion('Debes registrar: ' + faltantes.join(', ') + ' antes de guardar la firma.', 'error');
      return;
    }

    const saveBtn = document.getElementById(`btn-guardar-firma-${tipo}`);
    const origBtnText = saveBtn ? saveBtn.textContent : '';
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Subiendo firma...';
    }

    if (tipo === 'tecnico') {
      const currentUser = usuarios.find(u => u.id === currentSession.userId);
      ordenes[idx].firma_tecnico_base64 = base64Firma;
      ordenes[idx].firma_tecnico_nombre = currentUser ? currentUser.nombre : (currentSession.nombre || ordenes[idx].tecnico || 'Técnico');
      ordenes[idx].firma_tecnico_fecha = fechaFirma;
    } else {
      ordenes[idx].firma_cliente_base64 = base64Firma;
      ordenes[idx].firma_cliente_nombre = document.getElementById('nombre-firma-cliente')?.value || ordenes[idx].cliente || 'Cliente';
      ordenes[idx].firma_cliente_fecha = fechaFirma;
    }
    
    ordenes[idx].estado = calcularEstadoOrden(ordenes[idx]);
    ordenes[idx]._synced = false;

    if (typeof window !== 'undefined' && Array.isArray(window.ordenes)) {
      const wIdx = window.ordenes.findIndex(x => x.id === ordenes[idx].id);
      if (wIdx >= 0) window.ordenes[wIdx] = ordenes[idx];
      else window.ordenes.push(ordenes[idx]);
    }
    
    try {
      safeSetJSON('sapi_ordenes', ordenes);
    } catch (err) {
      console.error(err);
      mostrarNotificacion('Error de almacenamiento local. La firma puede no guardarse si no hay espacio.', 'error');
    }

    // Respaldo inmediato en cola offline ANTES de iniciar la red (protección si se cierra Safari o se acaba la batería)
    if (typeof window !== 'undefined' && typeof window.addToSyncQueue === 'function') {
      try { window.addToSyncQueue('ordenes', 'upsert', ordenes[idx]); } catch (eQ) {}
    }

    let firmaCloudOk = false;
    try {
      // Ruta prioritaria rápida: subir primero Storage + orden_firmas + estado sin esperar queries pesados de bitácora
      if (typeof window !== 'undefined' && typeof window.syncOrdenFirmaDirecta === 'function') {
        const resDirect = await window.syncOrdenFirmaDirecta(ordenes[idx]);
        if (resDirect && resDirect.ok) {
          firmaCloudOk = true;
        }
      }

      if (typeof window !== 'undefined' && typeof window.pushToSupabase === 'function') {
        const pushRes = await window.pushToSupabase('ordenes', ordenes[idx]);
        if (!firmaCloudOk && pushRes && !pushRes.offlineQueued) {
          const curVal = tipo === 'tecnico' ? ordenes[idx].firma_tecnico_base64 : ordenes[idx].firma_cliente_base64;
          if (curVal && !String(curVal).startsWith('data:')) {
            firmaCloudOk = true;
          }
        }
      }
    } catch (err) {
      console.error('Error guardando firma en Supabase:', err);
      firmaCloudOk = false;
    }

    if (firmaCloudOk) {
      ordenes[idx]._synced = true;
      if (typeof window !== 'undefined' && typeof window.removeFromSyncQueue === 'function') {
        try { window.removeFromSyncQueue('ordenes', ordenes[idx].id); } catch (eRm) {}
      }
      try { safeSetJSON('sapi_ordenes', ordenes); } catch (eS) {}
      mostrarNotificacion(`Firma del ${tipo} guardada y sincronizada en la nube.`, 'success');
    } else {
      ordenes[idx]._synced = false;
      if (typeof window !== 'undefined' && typeof window.addToSyncQueue === 'function') {
        try { window.addToSyncQueue('ordenes', 'upsert', ordenes[idx]); } catch (eQ2) {}
      }
      try { safeSetJSON('sapi_ordenes', ordenes); } catch (eS) {}
      mostrarNotificacion(`Firma del ${tipo} guardada solo en este dispositivo (sin conexión). Se subirá automáticamente al recuperar señal.`, 'warning');
    }

    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = origBtnText || (tipo === 'tecnico' ? 'Guardar Firma Técnico' : 'Guardar Firma Cliente');
    }

    if (window.trackTelemetryEvent) {
      const act = tipo === 'tecnico' ? 'Firma de Técnico (Orden Completada)' : 'Firma de Cliente (Orden Firmada)';
      window.trackTelemetryEvent(act, { id: ordenId, folio: ordenes[idx].folio, cliente: ordenes[idx].cliente, synced: firmaCloudOk });
    }
    
    verDetalle(ordenId); 
    renderTabla();
    renderTabla('servicios');
  }
}

async function limpiarFirma(ordenId, tipo) {
  if (typeof document === 'undefined') return;
  try {
    const confirmado = await window.confirmarAccion({
      titulo: 'Borrar Firma',
      mensaje: `¿Estás seguro de que deseas borrar la firma del ${tipo === 'tecnico' ? 'técnico' : 'cliente'}?`,
      esPeligroso: true,
      icono: 'eraser'
    });
    if (!confirmado) return;
    const idx = ordenes.findIndex(o => o.id === ordenId);
    if (idx !== -1) {
      if (ordenes[idx].cierre_papel_pdf) {
        mostrarNotificacion('No se pueden modificar firmas en una orden cerrada en papel.', 'error');
        return;
      }
      if (tipo === 'tecnico') ordenes[idx].firma_tecnico_base64 = '__DELETED__';
      else ordenes[idx].firma_cliente_base64 = '__DELETED__';
      
      ordenes[idx].estado = calcularEstadoOrden(ordenes[idx]);
      ordenes[idx]._synced = false;
      
      safeSetJSON('sapi_ordenes', ordenes);
      if (window.syncOrdenFirmaDirecta) {
        try { await window.syncOrdenFirmaDirecta(ordenes[idx]); } catch (eD) {}
      }
      if (window.pushToSupabase) {
        try { await window.pushToSupabase('ordenes', ordenes[idx], { allowStateDowngrade: true }); } catch (eP) {}
      }
      verDetalle(ordenId); 
    }
  } catch (err) {
    console.error('Error en limpiarFirma:', err);
    if (window.mostrarNotificacion) {
      window.mostrarNotificacion('Error al borrar firma: ' + err.message, 'error');
    } else {
      alert('Error: ' + err.message);
    }
  }
}

export {
  renderEvidenciasFotograficas,
  previsualizarImagenCompleta,
  abrirImagenEnPestana,
  subirEvidenciaFoto,
  subirFotoRefaccion,
  eliminarEvidenciaFoto,
  verDetalle,
  agregarRenglonTecnicoCierre,
  abrirCierrePapel,
  cerrarCierrePapel,
  confirmarCierrePapel,
  confirmarCierreOrdenAdmin,
  confirmarReaperturaOrdenAdmin,
  inicializarCanvasFirma,
  borrarCanvasFirma,
  guardarFirmaCanvas,
  limpiarFirma
};

if (typeof window !== "undefined") {
  window.renderEvidenciasFotograficas = renderEvidenciasFotograficas;
  window.previsualizarImagenCompleta = previsualizarImagenCompleta;
  window.abrirImagenEnPestana = abrirImagenEnPestana;
  window.subirEvidenciaFoto = subirEvidenciaFoto;
  window.subirFotoRefaccion = subirFotoRefaccion;
  window.eliminarEvidenciaFoto = eliminarEvidenciaFoto;
  window.verDetalle = verDetalle;
  window.agregarRenglonTecnicoCierre = agregarRenglonTecnicoCierre;
  window.abrirCierrePapel = abrirCierrePapel;
  window.cerrarCierrePapel = cerrarCierrePapel;
  window.confirmarCierrePapel = confirmarCierrePapel;
  window.confirmarCierreOrdenAdmin = confirmarCierreOrdenAdmin;
  window.confirmarReaperturaOrdenAdmin = confirmarReaperturaOrdenAdmin;
  window.inicializarCanvasFirma = inicializarCanvasFirma;
  window.borrarCanvasFirma = borrarCanvasFirma;
  window.guardarFirmaCanvas = guardarFirmaCanvas;
  window.limpiarFirma = limpiarFirma;
  const allModuleExports = {
    renderEvidenciasFotograficas,
    previsualizarImagenCompleta,
    abrirImagenEnPestana,
    subirEvidenciaFoto,
    subirFotoRefaccion,
    eliminarEvidenciaFoto,
    verDetalle,
    agregarRenglonTecnicoCierre,
    abrirCierrePapel,
    cerrarCierrePapel,
    confirmarCierrePapel,
    confirmarCierreOrdenAdmin,
    confirmarReaperturaOrdenAdmin,
    inicializarCanvasFirma,
    borrarCanvasFirma,
    guardarFirmaCanvas,
    limpiarFirma
  };
  window.OrdenesDetalle = allModuleExports;
}
