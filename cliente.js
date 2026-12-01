/* ===== PORTAL DE CLIENTES - EUROREP JS ===== */

// Wrapper seguro para Lucide Icons
window.safeCreateIcons = function() {
  if (typeof lucide !== 'undefined' && lucide.createIcons) {
    try {
      lucide.createIcons();
    } catch(e) {
      console.warn('[Lucide Error] Falló al inicializar iconos:', e);
    }
  }
};

// Variable segura para formatear fechas sin lanzar excepciones RangeError




// Variables globales para el estado local
let currentSession = null;
let usuarios = [];
let clientesDb = [];
let maquinariaDb = [];
let sitiosDb = [];
let tickets = [];
let ordenes = [];
let rentas = [];

let nombreEmpresaLogged = null;
const CLOSED_ORDER_STATUSES = ['finalizado', 'firmado', 'cerrado', 'completado', 'closed', 'cerrada', 'signed'];
let currentTicketFiltro = 'todos';
let currentTicketFiltroPrio = '';
let currentTicketOrden = 'reciente';
let selectedTicketPhotoBase64 = null;
let currentMaquinariaFiltro = 'todos';
let currentRentasFiltro = 'todas';
let currentServiciosFiltro = 'todos';
let currentServiciosFiltroTipo = '';
let currentServiciosOrden = 'reciente';

// ===== SANDBOX / MODO PRUEBAS =====
function isTestData(item) {
  if (!item) return false;

  if (item.esPrueba === true || item.isTest === true || item.es_prueba === true) return true;
  
  try {
    let notesObj = null;
    if (typeof item.notas === 'string') {
      const trimmed = item.notas.trim();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        notesObj = JSON.parse(trimmed);
      }
    } else {
      notesObj = item.notas;
    }
    if (notesObj && (notesObj.esPrueba === true || notesObj.isTest === true || notesObj.es_prueba === true)) {
      return true;
    }
  } catch (e) {}
  
  const fieldsToCheck = [
    item.folio,
    item.asunto,
    item.titulo,
    item.title,
    item.descripcion,
    item.description,
    item.serie,
    item.modelo,
    item.ordenFolio,
    item.ordenId,
    item.id,
    item.soporte,
    item.numero_orden,
    item.cliente
  ];
  for (const field of fieldsToCheck) {
    if (field && typeof field === 'string') {
      const upper = field.trim().toUpperCase();
      if (
        upper.includes('[PRUEBA]') || 
        upper.includes('[TEST]') || 
        upper.includes('OS-PRUEBA') || 
        upper.includes('TKT-PRUEBA') || 
        upper.includes('REN-PRUEBA') || 
        upper.includes('SP-PRUEBA') || 
        upper.includes('SNP-PRUEBA') || 
        upper.startsWith('ENV-PRUEBA') ||
        upper.includes('ENV-PRUEBA') || 
        upper.includes('LEV-PRUEBA') ||
        upper.startsWith('TEST-') ||
        upper.startsWith('PRUEBA-') ||
        upper === 'CLIENTE PRUEBA' ||
        upper === 'CLIENTE DE PRUEBA' ||
        upper === 'TEST CLIENT'
      ) {
        return true;
      }
    }
  }

  const folioUpper = String(item.folio || '').trim().toUpperCase();
  if (/^TKT-OS00\d+/i.test(folioUpper) || /^OS-PRUEBA/i.test(folioUpper) || /^TKT-PRUEBA/i.test(folioUpper) || /^REN-PRUEBA/i.test(folioUpper) || /^SP-PRUEBA/i.test(folioUpper) || /^SNP-PRUEBA/i.test(folioUpper) || /^ENV-PRUEBA/i.test(folioUpper)) {
    return true;
  }

  if (item.soporte) {
    const t = (window.tickets || tickets || []).find(x => x && (x.id === item.soporte || x.folio === item.soporte));
    if (t && (t.esPrueba === true || t.isTest === true || (t.folio && t.folio.toUpperCase().includes('PRUEBA')) || /^TKT-OS00\d+/i.test(String(t.folio || '')))) {
      return true;
    }
  }

  // Técnico explícito de prueba o evento asignado a técnico de prueba
  const tec = item.tecnicoNombre || item.tecnico || item.asignado_a || item.asignadoA;
  if (tec && typeof tec === 'string') {
    const tecClean = tec.trim().toLowerCase();
    if (
      tecClean === 'test' || 
      tecClean === 'prueba' || 
      tecClean.startsWith('test ') || 
      tecClean.endsWith(' test') || 
      tecClean.includes('técnico de prueba') || 
      tecClean.includes('tecnico de prueba') ||
      tecClean.includes('[prueba]') ||
      tecClean.includes('[test]')
    ) {
      return true;
    }
    if (typeof isTestUser === 'function' && isTestUser({ nombre: tec })) {
      return true;
    }
  }

  // Descripción o nota con etiqueta de prueba
  const descNota = (item.descripcion || item.nota || '').toString().toUpperCase();
  if (descNota.includes('[PRUEBA]') || descNota.includes('[TEST]')) {
    return true;
  }

  if (item.ordenId && typeof ordenes !== 'undefined' && Array.isArray(ordenes)) {
    const assocOrd = ordenes.find(o => o && o.id === item.ordenId);
    if (assocOrd && (assocOrd.esPrueba === true || assocOrd.isTest === true || (assocOrd.folio && assocOrd.folio.toUpperCase().includes('PRUEBA')))) {
      return true;
    }
  }

  return false;
}



function isTestUserAccount(user) {
  if (!user) return false;
  if (typeof window.isTestUser === 'function') {
    return window.isTestUser(user);
  }
  const name = (user.nombre || '').toLowerCase();
  const email = (user.email || '').toLowerCase();
  return name.includes('prueba') || name.includes('test') || email.includes('prueba') || email.includes('test');
}

function getActiveRole() {
  if (!currentSession) return '';
  const isSuperAdmin = (currentSession.realRol === 'superadmin' || currentSession.viewMode === 'superadmin');
  const simUserId = isSuperAdmin ? (localStorage.getItem('superadmin_simulated_user_id') || '') : '';
  const simUser = simUserId ? usuarios.find(u => u.id === simUserId) : null;
  const user = simUser || currentSession;
  return String(user.rol || user.viewMode || '').toLowerCase().trim();
}

function isTestModeActive() {
  if (!currentSession) return false;
  
  const isSuperAdmin = (currentSession.realRol === 'superadmin' || currentSession.viewMode === 'superadmin');
  const simUserId = isSuperAdmin ? (localStorage.getItem('superadmin_simulated_user_id') || '') : '';
  const simUser = simUserId ? usuarios.find(u => u.id === simUserId) : null;
  const user = simUser || currentSession;
  
  // Si no es cuenta de pruebas y tampoco es SuperAdmin, nunca está en sandbox
  if (!isTestUserAccount(user) && !isSuperAdmin) return false;
  
  // Si es cuenta de pruebas o SuperAdmin, respetar localStorage si está definido
  const testModeLocal = localStorage.getItem('eurorep_cliente_test_mode');
  if (testModeLocal === 'true') return true;
  if (testModeLocal === 'false') return false;
  
  // Si no hay localStorage, las cuentas de prueba inician en true (sandbox) y los superadmins en false (producción)
  if (isTestUserAccount(user)) return true;
  return false;
}

window.sincronizarSandboxToggle = function() {
  const sbToggle = document.getElementById('sandbox-mode-toggle');
  const sbContainer = document.querySelector('.sandbox-toggle-container');
  if (!sbContainer) return;

  if (!currentSession) {
    sbContainer.style.display = 'none';
    return;
  }

  const isSuperAdmin = (currentSession.realRol === 'superadmin' || currentSession.viewMode === 'superadmin');
  const simUserId = isSuperAdmin ? (localStorage.getItem('superadmin_simulated_user_id') || '') : '';
  const simUser = simUserId ? usuarios.find(u => u.id === simUserId) : null;
  const user = simUser || currentSession;

  const isTestAcc = isTestUserAccount(user) || isSuperAdmin;
  
  if (isTestAcc) {
    sbContainer.style.display = 'flex';
    if (sbToggle) {
      sbToggle.checked = isTestModeActive();
      sbToggle.disabled = false; // ¡Habilitado para que el usuario pueda alternarlo!
      sbContainer.removeAttribute('title');
      sbContainer.style.opacity = '1';
    }
  } else {
    sbContainer.style.display = 'none';
  }
};

function toggleClientSandboxMode(checked) {
  localStorage.setItem('eurorep_cliente_test_mode', checked ? 'true' : 'false');
  doRender();
}

// Catálogos e Iconos de marcas
const MARCAS_RENDER = {
  'ETP': 'ESSER TWIN PIPES', 'BCR': 'BCR', 'PTZ': 'PUTZMEISTER', 'SCH': 'SCHWING',
  'CIF': 'CIFA', 'MTM': 'MTM', 'MCN': 'MCNELIUS', 'LON': 'LONDON', 'CAS': 'CASAGRANDE',
  'OTM': 'OTRAS MARCAS', 'CNF': 'CONFORMS', 'TFB': 'TEUFELBERGER', 'RBC': 'REBEL CRUSHER',
  'RBM': 'RUBBLE MASTER', 'FIO': 'FIORI', 'EVE': 'EVERDIGM', 'POR': 'PORTAFILL',
  'SIM': 'SIMEM', 'TUR': 'TURBOSOL', 'MBC': 'MB CUCHARAS', 'DOR': 'DORNER',
  'KNK': 'KINGKONG', 'HYU': 'HYUNDAI EVERDIGM', 'HER': 'HERRAMIENTA', 'EBS': 'EBOSS',
  'RCR': 'RUBBLE CRUSHER'
};

// Inicialización del Portal
async function inicializarPortal() {
  // Inicializar Tema (Oscuro por defecto)
  const isLight = localStorage.getItem('theme_mode') === 'light' || localStorage.getItem('eurorep_darkmode') === 'false';
  if (isLight) {
    document.body.classList.add('light-mode');
    const icon = document.getElementById('theme-icon');
    if (icon) icon.setAttribute('data-lucide', 'moon');
  } else {
    document.body.classList.remove('light-mode');
    const icon = document.getElementById('theme-icon');
    if (icon) icon.setAttribute('data-lucide', 'sun');
  }
  
  // Lucide Icons
  window.safeCreateIcons();

  // Verificar Auth y Rol
  await verificarSesionCliente();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', inicializarPortal);
} else {
  inicializarPortal();
}

// Verificación de sesión y restricciones
async function verificarSesionCliente() {
  const loader = document.getElementById('loader-screen');
  const loginScr = document.getElementById('login-screen');
  const appWrap = document.getElementById('app-wrapper');
  
  try {
    // 1. Intentar cargar sesión guardada en localStorage
    let sessionObj = null;
    try {
      sessionObj = JSON.parse(localStorage.getItem('eurorep_session') || '{}');
    } catch(e) {}

    // 2. Si no hay sesión local o está incompleta, verificar Supabase Auth
    if (!sessionObj || !sessionObj.userId || !sessionObj.email) {
      if (window.supabaseClient) {
        const { data: { session } } = await window.supabaseClient.auth.getSession();
        if (session) {
          // Obtener rol desde base de datos
          const { data: roleData, error } = await window.supabaseClient
            .from('user_roles')
            .select('rol, activo, nombre, empresa, email, telefono')
            .eq('id', session.user.id)
            .single();

          if (!error && roleData && roleData.activo !== false) {
            sessionObj = {
              userId: session.user.id,
              viewMode: roleData.rol,
              nombre: roleData.nombre,
              empresa: roleData.empresa,
              email: roleData.email || session.user.email,
              realUserId: session.user.id,
              realRol: roleData.rol
            };
            localStorage.setItem('eurorep_session', JSON.stringify(sessionObj));
          }
        }
      }
    }

    // 3. Validar si tenemos una sesión autenticada con rol adecuado
    if (sessionObj && sessionObj.userId) {
      const rol = String(sessionObj.viewMode || '').toLowerCase().trim();
      
      // Restricción: Si el rol es admin/supervisor/tecnico, regresarlo al panel principal
      if (['admin', 'supervisor', 'tecnico', 'consulta'].includes(rol)) {
        showToast('Acceso administrativo detectado. Redirigiendo...', 'info');
        setTimeout(() => { window.location.href = 'index.html'; }, 1000);
        return;
      }

      // Si es empresa, cliente, cliente-consultor o superadmin, permitir el paso
      if (rol === 'empresa' || rol === 'cliente' || rol === 'cliente-consultor' || rol === 'superadmin') {
        currentSession = sessionObj;
        
        // Validar que la sesión en Supabase esté activa si estamos online
        let isSupaSessionActive = true;
        if (window.supabaseClient && navigator.onLine) {
          try {
            const { data: { session } } = await window.supabaseClient.auth.getSession();
            if (!session) {
              isSupaSessionActive = false;
            }
          } catch(e) {
            console.error('[Auth] Error al comprobar sesión de Supabase:', e);
          }
        }

        if (!isSupaSessionActive) {
          console.warn('[Auth] Sesión de Supabase expirada. Redirigiendo a Login...');
          localStorage.removeItem('eurorep_session');
          loginScr.style.display = 'flex';
          appWrap.classList.remove('visible');
          loader.classList.add('fade-out');
          loader.style.display = 'none';
          return;
        }

        const isSuperAdmin = (currentSession.realRol === 'superadmin' || currentSession.viewMode === 'superadmin');
        if (isSuperAdmin) {
          const savedCliente = localStorage.getItem('superadmin_selected_cliente');
          if (savedCliente) {
            nombreEmpresaLogged = savedCliente.toLowerCase().trim();
          } else {
            nombreEmpresaLogged = '';
          }
        } else {
          nombreEmpresaLogged = String(currentSession.empresa || currentSession.nombre).toLowerCase().trim();
        }
        
        loginScr.style.display = 'none';
        appWrap.classList.add('visible');
        
        // Cargar Datos
        await inicializarDatos();
        
        // Sincronizar switch de Sandbox
        if (typeof window.sincronizarSandboxToggle === 'function') {
          window.sincronizarSandboxToggle();
        }

        loader.classList.add('fade-out');
        loader.style.display = 'none';
        return;
      }
    }
    
    // 4. Si falló la autenticación, mostrar login
    localStorage.removeItem('eurorep_session');
    loginScr.style.display = 'flex';
    appWrap.classList.remove('visible');
    loader.classList.add('fade-out');
    loader.style.display = 'none';

  } catch (err) {
    console.error('[Auth Error]', err);
    loader.classList.add('fade-out');
    loader.style.display = 'none';
    loginScr.style.display = 'flex';
  }
}

// Iniciar sesión desde el formulario
async function iniciarSesionCliente(e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const pass = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');
  
  errEl.textContent = '';
  
  if (!window.supabaseClient) {
    errEl.textContent = 'Error: no hay conexión con Supabase.';
    return;
  }

  // Mostrar spinner en botón
  const btn = e.target.querySelector('button[type="submit"]');
  const origHtml = btn.innerHTML;
  btn.innerHTML = '<div class="spinner" style="width:20px; height:20px; border-width:2px; margin:0 auto;"></div>';
  btn.disabled = true;

  try {
    // 1. Autenticar en Supabase Auth
    let userEmail = email;
    if (email && !email.includes('@')) {
      userEmail = email.replace(/\s+/g, '') + '@eurorep.mx';
    }

    const { data, error } = await window.supabaseClient.auth.signInWithPassword({
      email: userEmail,
      password: pass
    });

    if (error) throw error;

    // 2. Obtener rol y datos de perfil
    const { data: roleData, error: roleErr } = await window.supabaseClient
      .from('user_roles')
      .select('rol, activo, nombre, empresa, email, telefono')
      .eq('id', data.user.id)
      .single();

    if (roleErr || !roleData) {
      throw new Error('No se encontró configuración de roles para esta cuenta.');
    }

    if (roleData.activo === false) {
      throw new Error('Esta cuenta ha sido desactivada por el administrador.');
    }

    const rol = String(roleData.rol || '').toLowerCase().trim();
    if (!['empresa', 'cliente', 'cliente-consultor', 'superadmin'].includes(rol)) {
      // Si tiene otro rol, mandarlo al index.html
      currentSession = {
        userId: data.user.id,
        viewMode: roleData.rol,
        nombre: roleData.nombre,
        realUserId: data.user.id,
        realRol: roleData.rol
      };
      localStorage.setItem('eurorep_session', JSON.stringify(currentSession));
      window.location.href = 'index.html';
      return;
    }

    // Guardar sesión de cliente
    currentSession = {
      userId: data.user.id,
      viewMode: roleData.rol,
      nombre: roleData.nombre,
      empresa: roleData.empresa,
      email: roleData.email || data.user.email,
      realUserId: data.user.id,
      realRol: roleData.rol
    };
    localStorage.setItem('eurorep_session', JSON.stringify(currentSession));
    nombreEmpresaLogged = String(currentSession.empresa || currentSession.nombre).toLowerCase().trim();

    showToast('Sesión iniciada con éxito', 'success');
    
    // Recargar la app
    document.getElementById('login-screen').style.display = 'none';
    document.getElementById('app-wrapper').classList.add('visible');
    
    // Cargar datos
    const loader = document.getElementById('loader-screen');
    loader.classList.remove('fade-out');
    
    await inicializarDatos();
    if (window.setupRealtime) {
      window.setupRealtime();
    }
    
    loader.classList.add('fade-out');
    loader.style.display = 'none';

  } catch (err) {
    console.error('[Login Error]', err);
    errEl.textContent = err.message || 'Error al iniciar sesión. Verifica tus credenciales.';
  } finally {
    btn.innerHTML = origHtml;
    btn.disabled = false;
  }
}

// Cerrar sesión
async function cerrarSesionCliente() {
  if (window.supabaseRealtimeChannel && window.supabaseClient) {
    try {
      window.supabaseClient.removeChannel(window.supabaseRealtimeChannel);
      window.supabaseRealtimeChannel = null;
    } catch (e) {}
  }
  if (window.supabaseClient) {
    await window.supabaseClient.auth.signOut().catch(() => {});
  }
  localStorage.removeItem('eurorep_session');
  localStorage.removeItem('superadmin_simulated_user_id');
  localStorage.removeItem('superadmin_selected_cliente');
  currentSession = null;
  nombreEmpresaLogged = null;
  
  // Limpiar campos de login
  document.getElementById('login-email').value = '';
  document.getElementById('login-password').value = '';
  document.getElementById('login-error').textContent = '';
  
  document.getElementById('app-wrapper').classList.remove('visible');
  document.getElementById('login-screen').style.display = 'flex';
  
  showToast('Sesión cerrada correctamente', 'info');
}

// Carga e Inicialización de datos
function cargarDatosLocales() {
  try {
    usuarios = JSON.parse(localStorage.getItem('eurorep_usuarios') || '[]');
    clientesDb = JSON.parse(localStorage.getItem('sapi_clientes_db') || '[]');
    maquinariaDb = JSON.parse(localStorage.getItem('sapi_maquinaria_db') || '[]');
    sitiosDb = JSON.parse(localStorage.getItem('sapi_sitios_db') || '[]');
    tickets = JSON.parse(localStorage.getItem('sapi_tickets') || '[]');
    ordenes = JSON.parse(localStorage.getItem('sapi_ordenes') || '[]');
    rentas = JSON.parse(localStorage.getItem('sapi_rentas') || '[]');
    window.rentas = rentas;
  } catch(e) {
    console.error('Error al cargar datos desde LocalStorage', e);
  }
}

// Helper para obtener nombres de empresas (en minúsculas y sin espacios) asociadas a la sesión actual
function getAllowedCompanyNames() {
  const isSuperAdmin = (currentSession && (currentSession.realRol === 'superadmin' || currentSession.viewMode === 'superadmin'));
  const simUserId = isSuperAdmin ? (localStorage.getItem('superadmin_simulated_user_id') || '') : '';
  const simUser = simUserId ? usuarios.find(u => u.id === simUserId) : null;
  
  if (isSuperAdmin && !simUser) {
    // Si es superadmin y no simula a nadie, tiene acceso a todas las empresas
    return clientesDb.map(c => String(c.nombre || '').toLowerCase().trim());
  }

  const userToCheck = simUser || currentSession;
  if (!userToCheck) return [];

  const assocEmpresas = userToCheck.empresas || [];
  const legacyEmp = userToCheck.empresa ? userToCheck.empresa.toLowerCase().trim() : '';

  const names = [];
  clientesDb.forEach(c => {
    const valNorm = c.id.toLowerCase().trim();
    const textNorm = c.nombre.toLowerCase().trim();
    if (assocEmpresas.includes(c.id) || (legacyEmp && (valNorm === legacyEmp || textNorm === legacyEmp))) {
      names.push(textNorm);
    }
  });

  if (names.length === 0 && legacyEmp) {
    names.push(legacyEmp);
  }
  return names;
}

async function inicializarDatos() {
  // 1. Intentar descargar datos frescos de la nube en segundo plano (no bloqueante)
  if (window.cargarDatosDeSupabase) {
    window.cargarDatosDeSupabase().catch(e => {
      console.warn('[Sync] Falló la sincronización en tiempo real en segundo plano.', e);
    });
  }

  // 2. Extraer datos locales de LocalStorage
  cargarDatosLocales();

  const isSuperAdmin = (currentSession && (currentSession.realRol === 'superadmin' || currentSession.viewMode === 'superadmin'));
  const simUserId = isSuperAdmin ? (localStorage.getItem('superadmin_simulated_user_id') || '') : '';
  const simUser = simUserId ? usuarios.find(u => u.id === simUserId) : null;

  let allowedClients = [...clientesDb];

  if (!isSuperAdmin && currentSession) {
    const assocEmpresas = currentSession.empresas || [];
    const legacyEmp = currentSession.empresa ? currentSession.empresa.toLowerCase().trim() : '';
    allowedClients = clientesDb.filter(c => {
      const valNorm = c.id.toLowerCase().trim();
      const textNorm = c.nombre.toLowerCase().trim();
      return assocEmpresas.includes(c.id) || (legacyEmp && (valNorm === legacyEmp || textNorm === legacyEmp));
    });
  }

  if (isSuperAdmin) {
    if (simUser) {
      const assocEmpresas = simUser.empresas || [];
      const legacyEmp = simUser.empresa ? simUser.empresa.toLowerCase().trim() : '';
      allowedClients = clientesDb.filter(c => {
        const valNorm = c.id.toLowerCase().trim();
        const textNorm = c.nombre.toLowerCase().trim();
        return assocEmpresas.includes(c.id) || (legacyEmp && (valNorm === legacyEmp || textNorm === legacyEmp));
      });
    }

    const savedCliente = localStorage.getItem('superadmin_selected_cliente');
    if (savedCliente && (savedCliente === 'todos' || allowedClients.some(c => String(c.nombre || '').toLowerCase().trim() === savedCliente.toLowerCase().trim()))) {
      nombreEmpresaLogged = savedCliente.toLowerCase().trim();
    } else if (allowedClients.length > 1) {
      nombreEmpresaLogged = 'todos';
      localStorage.setItem('superadmin_selected_cliente', 'todos');
    } else if (allowedClients.length === 1) {
      nombreEmpresaLogged = String(allowedClients[0].nombre || '').toLowerCase().trim();
      localStorage.setItem('superadmin_selected_cliente', nombreEmpresaLogged);
    } else {
      nombreEmpresaLogged = '';
    }
  } else {
    const savedCliente = localStorage.getItem('client_selected_company');
    if (savedCliente && (savedCliente === 'todos' || allowedClients.some(c => String(c.nombre || '').toLowerCase().trim() === savedCliente.toLowerCase().trim()))) {
      nombreEmpresaLogged = savedCliente.toLowerCase().trim();
    } else if (allowedClients.length > 1) {
      nombreEmpresaLogged = 'todos';
      localStorage.setItem('client_selected_company', 'todos');
    } else if (allowedClients.length === 1) {
      nombreEmpresaLogged = String(allowedClients[0].nombre || '').toLowerCase().trim();
      localStorage.setItem('client_selected_company', nombreEmpresaLogged);
    } else {
      nombreEmpresaLogged = String(currentSession.empresa || currentSession.nombre).toLowerCase().trim();
    }
  }

  // 3. Rellenar Perfil de Sidebar
  const avatar = document.getElementById('sidebar-avatar');
  const nameEl = document.getElementById('sidebar-name');
  const companyEl = document.getElementById('sidebar-empresa');
  const headerComp = document.getElementById('header-company-name');
  
  const maqSearchInput = document.getElementById('maq-search-input');
  if (maqSearchInput) maqSearchInput.value = '';
  const tktSearchInput = document.getElementById('tkt-search-input');
  if (tktSearchInput) tktSearchInput.value = '';
  const srvSearchInput = document.getElementById('srv-search-input');
  if (srvSearchInput) srvSearchInput.value = '';

  const uName = simUser ? simUser.nombre : (currentSession.nombre || 'Cliente');
  let cName = currentSession.empresa || 'Empresa';

  if (avatar) avatar.textContent = uName.charAt(0).toUpperCase();
  if (nameEl) {
    if (simUser) {
      nameEl.innerHTML = `<span style="color:var(--accent); font-weight:600;">${simUser.nombre}</span> <span style="font-size:0.7rem; opacity:0.8;">(Simulado)</span>`;
    } else {
      nameEl.textContent = uName;
    }
  }

  const dbClient = allowedClients.find(c => String(c.nombre || '').toLowerCase().trim() === nombreEmpresaLogged);
  if (isSuperAdmin || clientesDb.length > 1) {
    cName = dbClient ? dbClient.nombre : (nombreEmpresaLogged || (isSuperAdmin ? 'Super Admin' : 'Empresa'));
  } else if (dbClient) {
    cName = dbClient.nombre;
  }

  if (companyEl) companyEl.textContent = cName;

  if (headerComp) {
    if (isSuperAdmin) {
      // 1. Selector de Usuarios
      let userSelectHtml = `<select id="superadmin-user-selector" style="padding:0.4rem 0.5rem; border-radius:6px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-primary); font-size:0.8rem; font-weight:600; outline:none; cursor:pointer;">`;
      userSelectHtml += `<option value="">[Sin simular usuario - Ver Todo]</option>`;
      
      const sortedUsers = [...usuarios].filter(usr => usr.nombre && (usr.rol === 'empresa' || usr.rol === 'cliente' || usr.rol === 'cliente-consultor')).sort((a,b) => (a.nombre || '').localeCompare(b.nombre || ''));
      sortedUsers.forEach(usr => {
        const isCurrent = usr.id === simUserId ? 'selected' : '';
        const roleLabel = usr.rol ? ` (${usr.rol})` : '';
        userSelectHtml += `<option value="${usr.id}" ${isCurrent}>${usr.nombre}${roleLabel}</option>`;
      });
      userSelectHtml += `</select>`;

      // 2. Selector de Empresas
      let clientSelectHtml = `<select id="superadmin-cliente-selector" style="padding:0.4rem 0.5rem; border-radius:6px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-primary); font-size:0.8rem; font-weight:600; outline:none; cursor:pointer;">`;
      if (allowedClients.length === 0) {
        clientSelectHtml += `<option value="">Sin empresas asociadas</option>`;
      } else {
        if (allowedClients.length > 1) {
          const selectedAttr = (nombreEmpresaLogged === 'todos') ? 'selected' : '';
          clientSelectHtml += `<option value="todos" ${selectedAttr}>[Todos - Vista General]</option>`;
        }
        allowedClients.forEach(c => {
          const cNorm = String(c.nombre || '').toLowerCase().trim();
          const selectedAttr = (cNorm === nombreEmpresaLogged) ? 'selected' : '';
          clientSelectHtml += `<option value="${cNorm}" ${selectedAttr}>${c.nombre}</option>`;
        });
      }
      clientSelectHtml += `</select>`;

      headerComp.innerHTML = `
        <div style="display:flex; align-items:center; gap:1rem; flex-wrap:wrap;">
          <div style="display:flex; align-items:center; gap:0.35rem; font-size:0.8rem; color:var(--text-secondary);">
            <i data-lucide="user" style="width:14px; height:14px;"></i> Usuario: ${userSelectHtml}
          </div>
          <div style="display:flex; align-items:center; gap:0.35rem; font-size:0.8rem; color:var(--text-secondary);">
            <i data-lucide="building-2" style="width:14px; height:14px;"></i> Cliente: ${clientSelectHtml}
          </div>
        </div>
      `;

      // Event Listeners
      const userSel = document.getElementById('superadmin-user-selector');
      if (userSel) {
        userSel.addEventListener('change', (e) => {
          const newUserId = e.target.value;
          localStorage.setItem('superadmin_simulated_user_id', newUserId);
          
          // Reset de selección de cliente para recalcular la primera permitida
          localStorage.removeItem('superadmin_selected_cliente');
          nombreEmpresaLogged = '';
          
          inicializarDatos().then(() => {
            if (typeof window.sincronizarSandboxToggle === 'function') {
              window.sincronizarSandboxToggle();
            }
          });
          showToast(newUserId ? 'Simulando perfil de usuario' : 'Restablecida simulación de usuario', 'info');
        });
      }

      const clientSel = document.getElementById('superadmin-cliente-selector');
      if (clientSel) {
        clientSel.addEventListener('change', (e) => {
          const newClient = e.target.value;
          nombreEmpresaLogged = newClient;
          localStorage.setItem('superadmin_selected_cliente', newClient);
          
          doRender();
          
          const dbClient = allowedClients.find(c => String(c.nombre || '').toLowerCase().trim() === newClient);
          const cNameDisplay = dbClient ? dbClient.nombre : (newClient === 'todos' ? 'Todas las empresas' : newClient);
          if (companyEl) companyEl.textContent = cNameDisplay;
          
          showToast(`Cargando vista de: ${cNameDisplay}`, 'info');
        });
      }
      
      try { lucide.createIcons(); } catch(err) {}

    } else if (allowedClients.length > 1) {
      const selectId = 'client-company-selector';
      let selectHtml = `<select id="${selectId}" style="padding:0.4rem 0.5rem; border-radius:6px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-primary); font-size:0.8rem; font-weight:600; outline:none; cursor:pointer;">`;
      const selectedAttr = (nombreEmpresaLogged === 'todos') ? 'selected' : '';
      selectHtml += `<option value="todos" ${selectedAttr}>[Todos - Vista General]</option>`;
      
      allowedClients.forEach(c => {
        const cNorm = String(c.nombre || '').toLowerCase().trim();
        const selectedAttr = (cNorm === nombreEmpresaLogged) ? 'selected' : '';
        selectHtml += `<option value="${cNorm}" ${selectedAttr}>${c.nombre}</option>`;
      });
      selectHtml += `</select>`;
      headerComp.innerHTML = `Empresa: ${selectHtml}`;

      const selector = document.getElementById(selectId);
      if (selector) {
        selector.addEventListener('change', (e) => {
          const newClient = e.target.value;
          nombreEmpresaLogged = newClient;
          localStorage.setItem('client_selected_company', newClient);
          
          doRender();
          
          const dbClient = allowedClients.find(c => String(c.nombre || '').toLowerCase().trim() === newClient);
          const cNameDisplay = dbClient ? dbClient.nombre : (newClient === 'todos' ? 'Todas las empresas' : newClient);
          if (companyEl) companyEl.textContent = cNameDisplay;
          
          showToast(`Cargando vista de: ${cNameDisplay}`, 'info');
        });
      }
    } else {
      headerComp.textContent = cName;
    }
  }

  // Botón dinámico para regresar al panel administrativo para superadmins
  if (isSuperAdmin) {
    const sidebarFooter = document.querySelector('.sidebar-footer');
    if (sidebarFooter && !document.getElementById('btn-ir-admin')) {
      const btnAdmin = document.createElement('button');
      btnAdmin.id = 'btn-ir-admin';
      btnAdmin.className = 'btn-go-admin';
      btnAdmin.style.marginBottom = '0.5rem';
      btnAdmin.innerHTML = `<i data-lucide="arrow-left-right"></i> <span>Volver a Admin</span>`;
      btnAdmin.onclick = () => {
        try {
          const session = JSON.parse(localStorage.getItem('eurorep_session') || '{}');
          if (session.realRol) {
            session.viewMode = session.realRol;
            localStorage.setItem('eurorep_session', JSON.stringify(session));
          }
          localStorage.removeItem('superadmin_simulated_user_id');
        } catch (e) {}
        window.location.href = 'index.html';
      };
      
      const logoutBtn = sidebarFooter.querySelector('.btn-logout');
      if (logoutBtn) {
        sidebarFooter.insertBefore(btnAdmin, logoutBtn);
      } else {
        sidebarFooter.appendChild(btnAdmin);
      }
      try { lucide.createIcons(); } catch(e){}
    }
  } else {
    const btnAdmin = document.getElementById('btn-ir-admin');
    if (btnAdmin) btnAdmin.remove();
  }

  // 4. Renderizar Vistas
  doRender();
  
  // 5. Vincular clics de navegación
  vincularNavegacion();
}

// Enlace de eventos de navegación
function vincularNavegacion() {
  const navs = document.querySelectorAll('.nav-item, .mobile-nav-item');
  navs.forEach(nav => {
    // Evitar duplicar listeners
    nav.removeEventListener('click', handleNavClick);
    nav.addEventListener('click', handleNavClick);
  });
}

function handleNavClick(e) {
  // Evitar clicks de FAB móviles que llaman funciones rápidas
  if (e.currentTarget.classList.contains('fab-btn') && window.innerWidth <= 768) {
    return;
  }
  
  e.preventDefault();
  const target = e.currentTarget.dataset.target;
  navegarA(target);
}

function navegarA(targetView) {
  // 1. Remover clases activas de la navegación
  document.querySelectorAll('.nav-item, .mobile-nav-item').forEach(item => {
    if (item.dataset.target === targetView) {
      item.classList.add('active');
    } else {
      item.classList.remove('active');
    }
  });

  // 2. Ocultar todas las vistas y mostrar la activa
  document.querySelectorAll('.view').forEach(view => {
    view.classList.remove('active');
  });
  
  const targetEl = document.getElementById('view-' + targetView);
  if (targetEl) targetEl.classList.add('active');

  // 3. Modificar título en header
  const titleMap = {
    'dashboard': 'Dashboard',
    'maquinaria': 'Mis Equipos',
    'rentas': 'Mis Equipos en Renta',
    'tickets': 'Tickets',
    'servicios': 'Órdenes de Servicio',
    'sitios': 'Mis Sitios',
    'envios': 'Envíos',
    'soporte': 'Soporte',
    'preferencias': 'Preferencias'
  };
  
  const titleEl = document.getElementById('view-title');
  if (titleEl) titleEl.textContent = titleMap[targetView] || 'Portal';
  
  // Desplazar arriba
  const viewContainer = document.querySelector('.views-container');
  if (viewContainer) viewContainer.scrollTop = 0;

  if (targetView === 'soporte') {
    try {
      markClientChatAsRead();
    } catch(e) {}
  }

  // Renderizar de nuevo por si se actualizaron datos
  doRender();
}

// Renderizados generales
function doRender() {
  if (!nombreEmpresaLogged) return;

  // --- FILTRADOS DE SEGURIDAD ESTRICTOS POR CLIENTE ---
  const allowedNames = getAllowedCompanyNames();
  const allowedIds = clientesDb
    .filter(c => allowedNames.includes(String(c.nombre || '').toLowerCase().trim()))
    .map(c => c.id);

  const clienteObj = nombreEmpresaLogged === 'todos' ? null : clientesDb.find(c => String(c.nombre || '').toLowerCase().trim() === nombreEmpresaLogged);

  // Obtener equipos del cliente
  const misEquipos = maquinariaDb.filter(m => {
    const mCli = String(m.cliente || '').toLowerCase().trim();
    if (nombreEmpresaLogged === 'todos') {
      return allowedNames.includes(mCli) || allowedIds.includes(m.cliente);
    }
    return mCli === nombreEmpresaLogged || (clienteObj && m.cliente === clienteObj.id);
  });
  
  // Agregar también máquinas incrustadas en el objeto cliente por si no están en maquinariaDb
  if (nombreEmpresaLogged === 'todos') {
    clientesDb.filter(c => allowedNames.includes(String(c.nombre || '').toLowerCase().trim())).forEach(cli => {
      if (cli.maquinas) {
        cli.maquinas.forEach(m => {
          if (!misEquipos.some(x => x.id === m.id || (m.idInterno && x.idInterno === m.idInterno))) {
            misEquipos.push({ ...m, cliente: cli.nombre });
          }
        });
      }
    });
  } else if (clienteObj && clienteObj.maquinas) {
    clienteObj.maquinas.forEach(m => {
      if (!misEquipos.some(x => x.id === m.id || (m.idInterno && x.idInterno === m.idInterno))) {
        misEquipos.push({ ...m, cliente: clienteObj.nombre });
      }
    });
  }

  // Sitios del cliente
  const misSitios = sitiosDb.filter(s => {
    const sCli = String(s.cliente || '').toLowerCase().trim();
    if (nombreEmpresaLogged === 'todos') {
      return allowedNames.includes(sCli) || allowedIds.includes(s.cliente);
    }
    return sCli === nombreEmpresaLogged || (clienteObj && s.cliente === clienteObj.id);
  });

  if (nombreEmpresaLogged === 'todos') {
    clientesDb.filter(c => allowedNames.includes(String(c.nombre || '').toLowerCase().trim())).forEach(cli => {
      if (cli.sitios) {
        cli.sitios.forEach(s => {
          const sName = s.nombre || s.direccion || '';
          if (sName && !misSitios.some(x => x.nombre === sName || x.id === s.id)) {
            misSitios.push({ ...s, cliente: cli.nombre });
          }
        });
      }
    });
  } else if (clienteObj && clienteObj.sitios) {
    clienteObj.sitios.forEach(s => {
      const sName = s.nombre || s.direccion || '';
      if (sName && !misSitios.some(x => x.nombre === sName || x.id === s.id)) {
        misSitios.push({ ...s, cliente: clienteObj.nombre });
      }
    });
  }

  // Tickets del cliente
  const misTickets = tickets.filter(t => {
    const tcli = String(t.cliente || '').toLowerCase().trim();
    const tsol = String(t.solicitante || '').toLowerCase().trim();
    if (nombreEmpresaLogged === 'todos') {
      return allowedNames.includes(tcli) || allowedNames.includes(tsol) || allowedIds.includes(t.cliente);
    }
    return tcli === nombreEmpresaLogged || tsol === nombreEmpresaLogged || (clienteObj && t.cliente === clienteObj.id);
  });

  // Ordenes del cliente
  const misOrdenes = ordenes.filter(o => {
    const ocli = String(o.cliente || '').toLowerCase().trim();
    let fromTicket = false;
    if (o.soporte) {
      const tick = tickets.find(t => t.id === o.soporte);
      if (tick) {
        const tcli = String(tick.cliente || '').toLowerCase().trim();
        const tsol = String(tick.solicitante || '').toLowerCase().trim();
        if (nombreEmpresaLogged === 'todos') {
          if (allowedNames.includes(tcli) || allowedNames.includes(tsol) || allowedIds.includes(tick.cliente)) fromTicket = true;
        } else {
          if (tcli === nombreEmpresaLogged || tsol === nombreEmpresaLogged || (clienteObj && tick.cliente === clienteObj.id)) fromTicket = true;
        }
      }
    }
    if (nombreEmpresaLogged === 'todos') {
      return allowedNames.includes(ocli) || allowedIds.includes(o.cliente) || fromTicket;
    }
    return ocli === nombreEmpresaLogged || (clienteObj && o.cliente === clienteObj.id) || fromTicket;
  });

  // Rentas del cliente
  const misRentas = (rentas || []).filter(r => {
    if (!r) return false;
    const rCli = String(r.cliente || '').toLowerCase().trim();
    if (nombreEmpresaLogged === 'todos') {
      return allowedNames.includes(rCli) || allowedIds.includes(r.cliente) || (r.cliente_id && allowedIds.includes(r.cliente_id));
    }
    return rCli === nombreEmpresaLogged || (clienteObj && (r.cliente === clienteObj.id || r.cliente_id === clienteObj.id));
  });

  // --- FILTRADO POR MODO SANDBOX ---
  const activeSandbox = isTestModeActive();
  const misEquiposFiltered = misEquipos.filter(m => isTestData(m) === activeSandbox);
  const misRentasFiltered = misRentas.filter(r => isTestData(r) === activeSandbox);
  const misTicketsFiltered = misTickets.filter(t => isTestData(t) === activeSandbox && t.categoria !== 'Soporte General');
  const misOrdenesFiltered = misOrdenes.filter(o => isTestData(o) === activeSandbox);

  // Calcular estado dinámico para cada renta
  misRentasFiltered.forEach(r => {
    r._estadoCalculado = (typeof window.calcularEstadoRenta === 'function')
      ? window.calcularEstadoRenta(r)
      : (typeof calcularEstadoRenta === 'function' ? calcularEstadoRenta(r) : (r.estado || 'Activa'));
  });

  // --- RENDERIZAR METRICAS (KPIs) ---
  const activeTicketsCount = misTicketsFiltered.filter(t => t.estado && t.estado.toLowerCase() !== 'cerrado').length;
  const activeServicesCount = misOrdenesFiltered.filter(o => o.estado && !CLOSED_ORDER_STATUSES.includes(o.estado.toLowerCase())).length;
  const activeRentasCount = misRentasFiltered.filter(r => r._estadoCalculado === 'Activa' || r._estadoCalculado === 'Por Vencer').length;

  const kpiEquipos = document.getElementById('kpi-equipos');
  const kpiRentas = document.getElementById('kpi-rentas');
  const kpiTickets = document.getElementById('kpi-tickets');
  const kpiServicios = document.getElementById('kpi-servicios');

  if (kpiEquipos) kpiEquipos.textContent = misEquiposFiltered.length;
  if (kpiRentas) kpiRentas.textContent = activeRentasCount;
  if (kpiTickets) kpiTickets.textContent = activeTicketsCount;
  if (kpiServicios) kpiServicios.textContent = activeServicesCount;

  // Actualizar badge de Rentas en Sidebar
  const navBadgeRentas = document.getElementById('nav-badge-rentas-cliente');
  if (navBadgeRentas) {
    const rentasPorVencer = misRentasFiltered.filter(r => r._estadoCalculado === 'Por Vencer' || r._estadoCalculado === 'Vencida').length;
    if (rentasPorVencer > 0) {
      navBadgeRentas.textContent = rentasPorVencer;
      navBadgeRentas.style.display = 'inline-flex';
      navBadgeRentas.style.background = '#ef4444';
      navBadgeRentas.style.color = '#fff';
    } else if (activeRentasCount > 0) {
      navBadgeRentas.textContent = activeRentasCount;
      navBadgeRentas.style.display = 'inline-flex';
      navBadgeRentas.style.background = 'rgba(16,185,129,0.2)';
      navBadgeRentas.style.color = '#10b981';
    } else {
      navBadgeRentas.style.display = 'none';
    }
  }

  // --- CALCULAR KPI DE FLOTA CIRCULAR ---
  const fleetKpiEl = document.getElementById('fleet-health-kpi-container');
  if (fleetKpiEl) {
    if (misEquiposFiltered.length > 0) {
      fleetKpiEl.style.display = 'flex';
      
      const machinesInMaintenance = new Set();
      misOrdenesFiltered.filter(o => o.estado && !CLOSED_ORDER_STATUSES.includes(o.estado.toLowerCase())).forEach(o => {
        const match = misEquiposFiltered.find(m => {
          if (m.id === o.maquinaria_id || m.idInterno === o.maquinaria_id || m.id === o.maquina || m.idInterno === o.maquina) return true;
          const equipoString = o.equipo || '';
          const names = equipoString.split(',').map(n => n.trim()).filter(Boolean);
          return names.some(name => {
            return (
              (m.idInterno && name.includes(`[${m.idInterno}]`)) ||
              (m.serie && name.includes(`(SN: ${m.serie})`)) ||
              name === m.idInterno ||
              name === m.serie
            );
          });
        });
        if (match) {
          machinesInMaintenance.add(match.id || match.idInterno || match.serie);
        }
      });

      const countMaintenance = machinesInMaintenance.size;
      const countOperando = Math.max(0, misEquiposFiltered.length - countMaintenance);
      const availabilityPercent = Math.round((countOperando / misEquiposFiltered.length) * 100);

      // Actualizar UI del anillo
      const ringEl = document.getElementById('fleet-health-ring');
      const percentEl = document.getElementById('fleet-health-percent');
      const descEl = document.getElementById('fleet-health-desc');
      const opCountEl = document.getElementById('fleet-count-operando');
      const maintCountEl = document.getElementById('fleet-count-mantenimiento');

      if (percentEl) percentEl.textContent = `${availabilityPercent}%`;
      if (ringEl) {
        ringEl.style.background = `conic-gradient(var(--green) 0% ${availabilityPercent}%, var(--bg-hover) ${availabilityPercent}% 100%)`;
      }
      if (descEl) {
        if (availabilityPercent === 100) {
          descEl.textContent = 'Todos tus equipos operan en condiciones normales.';
        } else if (availabilityPercent >= 80) {
          descEl.textContent = 'La mayor parte de tu flota está operativa.';
        } else {
          descEl.textContent = 'Varios equipos requieren mantenimiento activo.';
        }
      }
      if (opCountEl) opCountEl.textContent = countOperando;
      if (maintCountEl) maintCountEl.textContent = countMaintenance;
    } else {
      fleetKpiEl.style.display = 'none';
    }
  }

  // --- EJECUTAR COMPONENTES INDIVIDUALES ---
  renderDashboardSection(misOrdenesFiltered, activeServicesCount);
  renderMachinerySection(misEquiposFiltered, misOrdenesFiltered);
  renderRentasSection(misRentasFiltered);
  renderTicketsSection(misSitios, misEquiposFiltered, misTicketsFiltered);
  renderServicesSection(misOrdenesFiltered);
  renderLocationsSection(misSitios, misEquiposFiltered);
  renderGeneralSupportChatSection();
  try { window.updateClientSidebarChatBadge(); } catch(e) {}

  // --- APLICAR RESTRICCIONES DE CLIENTE CONSULTOR ---
  if (getActiveRole() === 'cliente-consultor') {
    const btnReportarDashboard = document.getElementById('btn-reportar-falla-dashboard');
    if (btnReportarDashboard) btnReportarDashboard.style.display = 'none';
    
    const btnReportarMobile = document.getElementById('btn-reportar-falla-mobile');
    if (btnReportarMobile) btnReportarMobile.style.display = 'none';
    
    const formNuevoTicket = document.getElementById('container-nuevo-ticket-form');
    if (formNuevoTicket) formNuevoTicket.style.display = 'none';
  } else {
    const btnReportarDashboard = document.getElementById('btn-reportar-falla-dashboard');
    if (btnReportarDashboard) btnReportarDashboard.style.display = '';
    
    const btnReportarMobile = document.getElementById('btn-reportar-falla-mobile');
    if (btnReportarMobile) btnReportarMobile.style.display = '';
    
    const formNuevoTicket = document.getElementById('container-nuevo-ticket-form');
    if (formNuevoTicket) formNuevoTicket.style.display = '';
  }
}

// 1. Dashboard UI
function renderDashboardSection(misOrdenes, activeServicesCount) {
  const container = document.getElementById('active-services-list');
  if (!container) return;

  const activeOrders = misOrdenes.filter(o => o.estado && !CLOSED_ORDER_STATUSES.includes(o.estado.toLowerCase()));

  if (activeOrders.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <i data-lucide="check-circle-2" style="color:var(--green); width:36px; height:36px;"></i>
        <p style="margin-top:0.5rem; font-weight:500;">No tienes servicios activos en curso.</p>
        <span style="font-size:0.8rem; color:var(--text-muted);">Tus equipos operan con normalidad.</span>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  // Renderizar lista de órdenes activas con un indicador visual de progreso
  let html = '';
  activeOrders.slice(0, 3).forEach(o => {
    const fechaFormat = safeFormatDate(o.fecha, { day:'numeric', month:'short' }, 'Hoy');
    const tecnicoNombre = o.tecnico || 'Asignando Ingeniero...';
    
    // Porcentaje de progreso según estado de la orden
    let pct = 25;
    let label = 'Reporte Recibido';
    let color = 'var(--blue)';
    
    const est = String(o.estado || '').toLowerCase().trim();
    if (est === 'en camino' || est === 'camino') {
      pct = 50;
      label = 'Técnico en Camino';
      color = 'var(--orange)';
    } else if (est === 'en proceso' || est === 'proceso') {
      pct = 75;
      label = 'En Reparación';
      color = 'var(--accent)';
    }

    html += `
      <div style="background:var(--bg-primary); border:1px solid var(--border); border-radius:var(--radius-md); padding:1rem; margin-bottom:0.75rem; cursor:pointer;" onclick="abrirDetalleOrdenCliente('${o.id}')">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem;">
          <strong style="font-size:0.95rem;">${o.folio || 'Servicio'}</strong>
          <span class="status-pill ${est}" style="font-size:0.7rem;">${o.estado || 'Pendiente'}</span>
        </div>
        <p style="font-size:0.85rem; color:var(--text-secondary); margin-bottom:0.5rem;">
          <i data-lucide="wrench" style="width:14px; height:14px; vertical-align:middle; margin-right:4px;"></i> ${o.tipo || 'Servicio Técnico'} – ${o.modelo || o.equipo || 'Maquinaria'}
        </p>
        <div style="font-size:0.8rem; color:var(--text-muted); display:flex; justify-content:space-between; align-items:center; margin-bottom:0.8rem;">
          <span>Técnico: <strong>${tecnicoNombre}</strong></span>
          <span>${fechaFormat}</span>
        </div>
        
        <!-- Barra de progreso visual -->
        <div style="width:100%; height:6px; background:var(--bg-hover); border-radius:3px; overflow:hidden; position:relative;">
          <div style="width:${pct}%; height:100%; background:${color}; transition: width 0.5s ease;"></div>
        </div>
        <div style="display:flex; justify-content:space-between; font-size:0.75rem; color:var(--text-muted); margin-top:0.35rem;">
          <span>Reporte</span>
          <span style="color:${pct >= 50 ? 'var(--text-primary)' : ''}">Camino</span>
          <span style="color:${pct >= 75 ? 'var(--text-primary)' : ''}">En Sitio</span>
          <span style="color:${pct === 100 ? 'var(--text-primary)' : ''}">Terminado</span>
        </div>
      </div>
    `;
  });
  
  container.innerHTML = html;
  lucide.createIcons();
}

// 2. Machinery UI
// 2. Machinery UI
function renderMachinerySection(misEquipos, misOrdenes) {
  const container = document.getElementById('machinery-container');
  if (!container) return;

  const btnTodos = document.getElementById('btn-maq-filtro-todos');
  const btnOperando = document.getElementById('btn-maq-filtro-operando');
  const btnMantenimiento = document.getElementById('btn-maq-filtro-mantenimiento');
  
  if (btnTodos) btnTodos.className = currentMaquinariaFiltro === 'todos' ? 'btn-primary' : 'btn-secondary';
  if (btnOperando) btnOperando.className = currentMaquinariaFiltro === 'operando' ? 'btn-primary' : 'btn-secondary';
  if (btnMantenimiento) btnMantenimiento.className = currentMaquinariaFiltro === 'mantenimiento' ? 'btn-primary' : 'btn-secondary';

  if (misEquipos.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1/-1;">
        <i data-lucide="settings-2" style="width:48px; height:48px;"></i>
        <p style="margin-top:0.75rem; font-weight:600; font-size:1.1rem;">No tienes maquinaria vinculada</p>
        <p style="font-size:0.85rem;">Si tienes equipos de Eurorep y no los visualizas, ponte en contacto para enlazarlos.</p>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  // Calculate dynamic status for each machine first
  const machinesWithStatus = misEquipos.map(m => {
    const ordenesMaquina = misOrdenes.filter(o => {
      if (o.maquinaria_id === m.id || o.maquinaria_id === m.idInterno || o.maquina === m.id || o.maquina === m.idInterno) return true;
      const equipoString = o.equipo || '';
      const names = equipoString.split(',').map(n => n.trim()).filter(Boolean);
      return names.some(name => {
        return (
          (m.idInterno && name.includes(`[${m.idInterno}]`)) ||
          (m.serie && name.includes(`(SN: ${m.serie})`)) ||
          name === m.idInterno ||
          name === m.serie
        );
      });
    });
    const tieneServicioActivo = ordenesMaquina.some(o => o.estado && !CLOSED_ORDER_STATUSES.includes(o.estado.toLowerCase()));
    const statusLabel = tieneServicioActivo ? 'En Mantenimiento' : 'Operando';
    const statusClass = tieneServicioActivo ? 'proceso' : 'operando';
    return { machine: m, statusLabel, statusClass, ordenesMaquina };
  });

  const searchInput = document.getElementById('maq-search-input');
  const q = searchInput ? searchInput.value.toLowerCase().trim() : '';

  // Filter based on selected filter and search term
  const filtered = machinesWithStatus.filter(item => {
    const m = item.machine;
    
    // 1. Filtrar por Estado
    if (currentMaquinariaFiltro === 'operando' && item.statusLabel !== 'Operando') {
      return false;
    }
    if (currentMaquinariaFiltro === 'mantenimiento' && item.statusLabel !== 'En Mantenimiento') {
      return false;
    }
    
    // 2. Filtrar por buscador
    if (q) {
      const id = String(m.id || '').toLowerCase();
      const idInterno = String(m.idInterno || '').toLowerCase();
      const serie = String(m.serie || '').toLowerCase();
      const modelo = String(m.modelo || '').toLowerCase();
      const marca = String(m.marca || '').toLowerCase();
      const ubicacion = String(m.ubicacion || m.customData?.ubicacion || '').toLowerCase();
      const cliente = String(m.cliente || '').toLowerCase();
      
      return (
        id.includes(q) ||
        idInterno.includes(q) ||
        serie.includes(q) ||
        modelo.includes(q) ||
        marca.includes(q) ||
        ubicacion.includes(q) ||
        cliente.includes(q)
      );
    }
    
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1/-1;">
        <i data-lucide="settings-2" style="width:48px; height:48px;"></i>
        <p style="margin-top:0.75rem; font-weight:600; font-size:1.1rem;">No hay maquinaria en esta categoría</p>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  let html = '';
  filtered.forEach(item => {
    const m = item.machine;
    const statusLabel = item.statusLabel;
    const statusClass = item.statusClass;
    const ordenesMaquina = item.ordenesMaquina;
    const codMarca = (m.marca || '').toLowerCase().trim();
    const logoImg = getLogoByBrand(codMarca);
    const marcaCompleta = MARCAS_RENDER[(m.marca || '').toUpperCase()] || m.marca || 'Genérico';
    let horometroVal = m.horometro || m.customData?.horometro || 0;
    const ordenConHorometro = [...ordenesMaquina]
      .sort((a, b) => new Date(b.fecha || 0).getTime() - new Date(a.fecha || 0).getTime())
      .find(o => o.horometro_real || o.horometro);
    if (ordenConHorometro) {
      horometroVal = ordenConHorometro.horometro_real || ordenConHorometro.horometro;
    }
    const ubicacionVal = m.ubicacion || m.customData?.ubicacion || 'Sin Ubicación';

    // Calcular progreso al siguiente mantenimiento preventivo (250h cycle)
    const horasCiclo = Number(horometroVal) % 250;
    const pctCiclo = Math.round((horasCiclo / 250) * 100);
    const horasFaltantes = Math.max(0, 250 - horasCiclo);

    html += `
      <div class="machine-card" style="display:flex; flex-direction:column; justify-content:space-between; height:100%; min-height:430px;">
        <div>
          <div class="machine-header">
            <img src="${logoImg}" alt="${marcaCompleta}" class="machine-brand-logo" />
            <span class="status-pill ${statusClass}">${statusLabel}</span>
          </div>
          
          <div class="machine-body" style="padding:1.25rem;">
            <h3 class="machine-name" style="margin-bottom:0.25rem; font-size:1.15rem; font-weight:700;">${m.modelo || 'Modelo no registrado'}</h3>
            <p class="machine-sn" style="font-size:0.75rem; color:var(--text-secondary); margin-bottom:1.25rem; font-weight:500;">
              No. Económico: <strong>${m.idInterno || 'N/A'}</strong> | Serie: <strong>${m.serie || 'S/N'}</strong>
            </p>
            
            <!-- Detalles de Horómetro y Ubicación -->
            <div class="machine-details" style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; margin-bottom:1.25rem;">
              <div style="background:var(--bg-primary); padding:0.6rem 0.8rem; border-radius:var(--radius-sm); border:1px solid var(--border);">
                <span style="font-size:0.7rem; color:var(--text-muted); font-weight:600; text-transform:uppercase; letter-spacing:0.02em; display:block; margin-bottom:0.15rem;">Horómetro</span>
                <strong style="font-size:1.05rem; color:var(--text-primary);"><i data-lucide="timer" style="width:14px; height:14px; color:var(--accent); vertical-align:middle; margin-right:3px;"></i> ${Number(horometroVal).toLocaleString()} h</strong>
              </div>
              <div style="background:var(--bg-primary); padding:0.6rem 0.8rem; border-radius:var(--radius-sm); border:1px solid var(--border);">
                <span style="font-size:0.7rem; color:var(--text-muted); font-weight:600; text-transform:uppercase; letter-spacing:0.02em; display:block; margin-bottom:0.15rem;">Ubicación</span>
                <strong style="font-size:0.8rem; color:var(--text-primary); text-overflow:ellipsis; overflow:hidden; white-space:nowrap; display:block; margin-top:2px;" title="${ubicacionVal}"><i data-lucide="map-pin" style="width:12px; height:12px; color:var(--accent); vertical-align:middle; margin-right:3px;"></i> ${ubicacionVal}</strong>
              </div>
            </div>
            
            <!-- Progreso al siguiente mantenimiento preventivo (250h cycle) -->
            <div style="margin-bottom:1.5rem; background:var(--bg-primary); padding:0.85rem; border-radius:var(--radius-sm); border:1px solid var(--border);">
              <div style="display:flex; justify-content:space-between; font-size:0.75rem; font-weight:600; margin-bottom:0.35rem;">
                <span style="color:var(--text-secondary);"><i data-lucide="shield-check" style="width:12px; height:12px; color:var(--green); vertical-align:middle; margin-right:3px;"></i> Próx. Mantenimiento</span>
                <span style="color:var(--text-primary);">${horasFaltantes} horas</span>
              </div>
              <div style="width:100%; height:6px; background:var(--bg-hover); border-radius:3px; overflow:hidden;">
                <div style="width:${pctCiclo}%; height:100%; background:${pctCiclo > 85 ? 'var(--red)' : 'var(--green)'}; border-radius:3px; transition:width 0.4s ease;"></div>
              </div>
            </div>
          </div>
        </div>
        
        <div>
          <!-- Historial de Servicios (Collapsible) -->
          <details style="border-top:1px solid var(--border); background:var(--bg-primary); cursor:pointer;">
            <summary style="padding:0.75rem 1.25rem; font-size:0.8rem; font-weight:700; color:var(--text-secondary); outline:none; display:flex; justify-content:space-between; align-items:center; list-style:none;">
              <span>Servicios Recientes (${ordenesMaquina.length})</span>
              <i data-lucide="chevron-down" style="width:14px; height:14px; transition:transform 0.2s ease;"></i>
            </summary>
            <div style="padding:0 1.25rem 1rem 1.25rem; max-height:120px; overflow-y:auto;">
              ${ordenesMaquina.length === 0 ? '<div style="font-size:0.75rem; color:var(--text-muted); padding:0.25rem 0;">Sin historial de servicios.</div>' : ''}
              ${ordenesMaquina.slice(0, 5).map(o => `
                <div class="history-item" onclick="abrirDetalleOrdenCliente('${o.id}')" style="display:flex; justify-content:space-between; padding:0.4rem 0; border-bottom:1px dashed var(--border); font-size:0.75rem; cursor:pointer;">
                  <span style="font-weight:600; color:var(--accent);">${o.folio || 'Orden'} | <span style="color:var(--text-primary); font-weight:500;">${o.tipo || 'Servicio'}</span></span>
                  <span style="color:var(--text-muted); font-weight:600;">${safeFormatDate(o.fecha, { day:'numeric', month:'short' })}</span>
                </div>
              `).join('')}
            </div>
          </details>
          
          <!-- Acciones de Falla -->
          ${getActiveRole() === 'cliente-consultor' ? '' : `
          <div class="machine-actions" style="padding:1rem 1.25rem; border-top:1px solid var(--border); display:flex; background:var(--bg-hover);">
            <button class="btn-primary" onclick="reportarFallaDeMaquina('${m.idInterno || m.id}', '${m.modelo || ''}', '${m.serie || ''}', '${m.ubicacion || ''}')" style="width:100%; display:flex; align-items:center; justify-content:center; gap:0.5rem; font-size:0.85rem; padding:0.6rem;">
              <i data-lucide="alert-triangle" style="width:14px; height:14px;"></i> Reportar Falla
            </button>
          </div>
          `}
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
  
  // Agregar rotación de flecha interactiva para los tags <details>
  document.querySelectorAll('details').forEach(el => {
    el.addEventListener('toggle', () => {
      const icon = el.querySelector('[data-lucide="chevron-down"]');
      if (icon) {
        icon.style.transform = el.open ? 'rotate(180deg)' : 'rotate(0deg)';
      }
    });
  });

  lucide.createIcons();
}

// 3. Tickets UI & Logic
function renderTicketsSection(misSitios, misEquipos, misTickets) {
  // Rellenar combos del formulario de ticket
  const comboEmpresa = document.getElementById('t-empresa');
  const groupEmpresa = document.getElementById('t-empresa-group');
  const comboSitios = document.getElementById('t-sitio');
  const comboEquipos = document.getElementById('t-equipo');

  const allowedNames = getAllowedCompanyNames();
  const allowedClients = clientesDb.filter(c => allowedNames.includes(String(c.nombre || '').toLowerCase().trim()));
  const isVistaGeneral = nombreEmpresaLogged === 'todos';
  const tieneMultiplesEmpresas = allowedClients.length > 1;

  if (isVistaGeneral && tieneMultiplesEmpresas && groupEmpresa && comboEmpresa) {
    groupEmpresa.style.display = 'block';
    comboEmpresa.required = true;

    const currentEmpresaVal = comboEmpresa.value;
    const listEmpresas = allowedClients.map(c => {
      return `<option value="${c.nombre}">${c.nombre}</option>`;
    }).join('');

    comboEmpresa.innerHTML = `<option value="" disabled ${!currentEmpresaVal ? 'selected' : ''}>Selecciona empresa...</option>` + listEmpresas;

    if (currentEmpresaVal && allowedClients.some(c => c.nombre === currentEmpresaVal)) {
      comboEmpresa.value = currentEmpresaVal;
      onTicketEmpresaChange(currentEmpresaVal);
    } else {
      if (comboSitios) {
        comboSitios.innerHTML = `<option value="" disabled selected>Selecciona primero una empresa...</option>`;
      }
      if (comboEquipos) {
        comboEquipos.innerHTML = `<option value="" disabled selected>Selecciona primero una empresa...</option><option value="Otra / No registrada">Otra / No registrada</option>`;
      }
    }
  } else {
    if (groupEmpresa) groupEmpresa.style.display = 'none';
    if (comboEmpresa) {
      comboEmpresa.required = false;
      comboEmpresa.value = '';
    }

    if (comboSitios) {
      const selectedVal = comboSitios.value;
      const listOptions = misSitios.map(s => {
        const val = s.nombre || s.direccion || '';
        return `<option value="${val}">${val}</option>`;
      }).join('');
      comboSitios.innerHTML = `<option value="" disabled selected>Selecciona ubicación...</option>` + listOptions;
      if (selectedVal && misSitios.some(s => (s.nombre || s.direccion) === selectedVal)) {
        comboSitios.value = selectedVal;
      }
    }

    if (comboEquipos) {
      const selectedVal = comboEquipos.value;
      const listOptions = misEquipos.map(m => {
        const codMarca = (m.marca || '').toUpperCase();
        const mFullName = MARCAS_RENDER[codMarca] || m.marca || 'Equipo';
        const cleanId = m.idInterno || m.id || '';
        const isUUID = cleanId && cleanId.length > 30 && cleanId.includes('-');
        const idDisplay = (cleanId && !isUUID) ? `[${cleanId}] ` : '';
        const text = `${idDisplay}${mFullName} ${m.modelo || ''} (SN: ${m.serie || ''})`.trim();
        return `<option value="${text}">${text}</option>`;
      }).join('');
      comboEquipos.innerHTML = `<option value="" disabled selected>Selecciona equipo...</option><option value="Otra / No registrada">Otra / No registrada</option>` + listOptions;
      if (selectedVal) {
        comboEquipos.value = selectedVal;
      }
    }
  }

  // Renderizar historial de tickets
  const historyList = document.getElementById('tickets-history-list');
  if (!historyList) return;

  // Filtrar y ordenar según controles activos (excluyendo tickets de chat de soporte general)
  let filtered = misTickets.filter(t => t.categoria !== 'Soporte General');
  
  // Calcular contadores de cada etapa de tickets
  const ticketsForCounts = misTickets.filter(t => t.categoria !== 'Soporte General');
  
  let countTktTodos = ticketsForCounts.length;
  let countTktReportado = 0;
  let countTktAsignado = 0;
  let countTktEnCurso = 0;
  let countTktCotizado = 0;
  let countTktProceso = 0;
  let countTktServicio = 0;
  let countTktCerrado = 0;

  ticketsForCounts.forEach(t => {
    const asignadoVal = String(t.asignado || '').trim().toLowerCase();
    const tieneTecnico = asignadoVal && asignadoVal !== 'sin asignar' && asignadoVal !== 'asignando...';
    const estLower = String(t.estado || 'Abierto').toLowerCase().trim();
    const tieneCotizacion = !!(t.cotizacionSAP || t.cotizacion_sap) || (estLower === 'cotización' || estLower === 'cotizacion' || estLower === 'cerrado');
    const cotAceptadaVal = String(t.cotAceptada || t.cot_aceptada || '').trim().toLowerCase();
    const tienePedido = !!(t.pedidoSAP || t.pedido_sap);

    // Buscar ordenes ligadas por ID o Folio
    const ordenesTicket = ordenes.filter(o => o.soporte === t.id || o.soporte === t.folio);
    const tieneOrdenes = ordenesTicket.length > 0;
    const todasOrdenesCerradas = !tieneOrdenes || ordenesTicket.every(o => o.estado && CLOSED_ORDER_STATUSES.includes(o.estado.toLowerCase()));
    const enServicio = tieneOrdenes && !todasOrdenesCerradas;

    const esCerrado = tieneOrdenes ? todasOrdenesCerradas : (estLower === 'cerrado');
    const esServicio = (enServicio || tienePedido) && !esCerrado;

    if (esCerrado) {
      countTktCerrado++;
    } else if (esServicio) {
      countTktServicio++;
    } else if (cotAceptadaVal === 'si') {
      countTktProceso++;
    } else if (tieneCotizacion) {
      countTktCotizado++;
    } else if (tieneTecnico) {
      countTktEnCurso++;
    } else {
      countTktReportado++;
    }
  });

  const cntTReportado = document.getElementById('cnt-tkt-reportado');
  const cntTAsignado = document.getElementById('cnt-tkt-asignado');
  const cntTEnCurso = document.getElementById('cnt-tkt-encurso');
  const cntTCotizado = document.getElementById('cnt-tkt-cotizado');
  const cntTProceso = document.getElementById('cnt-tkt-proceso');
  const cntTServicio = document.getElementById('cnt-tkt-servicio');
  const cntTCerrado = document.getElementById('cnt-tkt-cerrado');
  const cntTTodos = document.getElementById('cnt-tkt-todos');

  if (cntTReportado) cntTReportado.textContent = countTktReportado;
  if (cntTAsignado) cntTAsignado.textContent = countTktAsignado;
  if (cntTEnCurso) cntTEnCurso.textContent = countTktEnCurso;
  if (cntTCotizado) cntTCotizado.textContent = countTktCotizado;
  if (cntTProceso) cntTProceso.textContent = countTktProceso;
  if (cntTServicio) cntTServicio.textContent = countTktServicio;
  if (cntTCerrado) cntTCerrado.textContent = countTktCerrado;
  if (cntTTodos) cntTTodos.textContent = countTktTodos;
  
  // 1. Filtrar por estado/etapa correspondiente
  if (currentTicketFiltro === 'reportado') {
    filtered = filtered.filter(t => {
      const asignadoVal = String(t.asignado || '').trim().toLowerCase();
      const tieneTecnico = asignadoVal && asignadoVal !== 'sin asignar' && asignadoVal !== 'asignando...';
      const estLower = String(t.estado || 'Abierto').toLowerCase().trim();
      const cotAceptadaVal = String(t.cotAceptada || t.cot_aceptada || '').trim().toLowerCase();
      const tienePedido = !!(t.pedidoSAP || t.pedido_sap);
      const ordenesTicket = ordenes.filter(o => o.soporte === t.id || o.soporte === t.folio);
      const tieneOrdenes = ordenesTicket.length > 0;
      const todasOrdenesCerradas = !tieneOrdenes || ordenesTicket.every(o => o.estado && CLOSED_ORDER_STATUSES.includes(o.estado.toLowerCase()));
      const enServicio = tieneOrdenes && !todasOrdenesCerradas;

      const esCerrado = tieneOrdenes ? todasOrdenesCerradas : (estLower === 'cerrado');
      const esServicio = (enServicio || tienePedido) && !esCerrado;

      return !tieneTecnico && estLower !== 'cerrado' && cotAceptadaVal !== 'si' && !esCerrado && !esServicio;
    });
  } else if (currentTicketFiltro === 'asignado') {
    filtered = []; // El estado "Asignado" ahora transiciona directamente a "En Curso"
  } else if (currentTicketFiltro === 'en curso') {
    filtered = filtered.filter(t => {
      const asignadoVal = String(t.asignado || '').trim().toLowerCase();
      const tieneTecnico = asignadoVal && asignadoVal !== 'sin asignar' && asignadoVal !== 'asignando...';
      const estLower = String(t.estado || 'Abierto').toLowerCase().trim();
      const tieneCotizacion = !!(t.cotizacionSAP || t.cotizacion_sap) || (estLower === 'cotización' || estLower === 'cotizacion' || estLower === 'cerrado');
      const cotAceptadaVal = String(t.cotAceptada || t.cot_aceptada || '').trim().toLowerCase();
      const tienePedido = !!(t.pedidoSAP || t.pedido_sap);
      const ordenesTicket = ordenes.filter(o => o.soporte === t.id || o.soporte === t.folio);
      const tieneOrdenes = ordenesTicket.length > 0;
      const todasOrdenesCerradas = !tieneOrdenes || ordenesTicket.every(o => o.estado && CLOSED_ORDER_STATUSES.includes(o.estado.toLowerCase()));
      const enServicio = tieneOrdenes && !todasOrdenesCerradas;

      const esCerrado = tieneOrdenes ? todasOrdenesCerradas : (estLower === 'cerrado');
      const esServicio = (enServicio || tienePedido) && !esCerrado;

      return tieneTecnico && !tieneCotizacion && cotAceptadaVal !== 'si' && !esCerrado && !esServicio;
    });
  } else if (currentTicketFiltro === 'cotizado') {
    filtered = filtered.filter(t => {
      const estLower = String(t.estado || 'Abierto').toLowerCase().trim();
      const tieneCotizacion = !!(t.cotizacionSAP || t.cotizacion_sap) || (estLower === 'cotización' || estLower === 'cotizacion' || estLower === 'cerrado');
      const cotAceptadaVal = String(t.cotAceptada || t.cot_aceptada || '').trim().toLowerCase();
      const tienePedido = !!(t.pedidoSAP || t.pedido_sap);
      const ordenesTicket = ordenes.filter(o => o.soporte === t.id || o.soporte === t.folio);
      const tieneOrdenes = ordenesTicket.length > 0;
      const todasOrdenesCerradas = !tieneOrdenes || ordenesTicket.every(o => o.estado && CLOSED_ORDER_STATUSES.includes(o.estado.toLowerCase()));
      const enServicio = tieneOrdenes && !todasOrdenesCerradas;

      const esCerrado = tieneOrdenes ? todasOrdenesCerradas : (estLower === 'cerrado');
      const esServicio = (enServicio || tienePedido) && !esCerrado;

      return tieneCotizacion && cotAceptadaVal !== 'si' && !esCerrado && !esServicio;
    });
  } else if (currentTicketFiltro === 'proceso') {
    filtered = filtered.filter(t => {
      const estLower = String(t.estado || 'Abierto').toLowerCase().trim();
      const cotAceptadaVal = String(t.cotAceptada || t.cot_aceptada || '').trim().toLowerCase();
      const tienePedido = !!(t.pedidoSAP || t.pedido_sap);
      const ordenesTicket = ordenes.filter(o => o.soporte === t.id || o.soporte === t.folio);
      const tieneOrdenes = ordenesTicket.length > 0;
      const todasOrdenesCerradas = !tieneOrdenes || ordenesTicket.every(o => o.estado && CLOSED_ORDER_STATUSES.includes(o.estado.toLowerCase()));
      const enServicio = tieneOrdenes && !todasOrdenesCerradas;

      const esCerrado = tieneOrdenes ? todasOrdenesCerradas : (estLower === 'cerrado');
      const esServicio = (enServicio || tienePedido) && !esCerrado;

      return cotAceptadaVal === 'si' && !esCerrado && !esServicio;
    });
  } else if (currentTicketFiltro === 'servicio') {
    filtered = filtered.filter(t => {
      const estLower = String(t.estado || 'Abierto').toLowerCase().trim();
      const tienePedido = !!(t.pedidoSAP || t.pedido_sap);
      const ordenesTicket = ordenes.filter(o => o.soporte === t.id || o.soporte === t.folio);
      const tieneOrdenes = ordenesTicket.length > 0;
      const todasOrdenesCerradas = !tieneOrdenes || ordenesTicket.every(o => o.estado && CLOSED_ORDER_STATUSES.includes(o.estado.toLowerCase()));
      const enServicio = tieneOrdenes && !todasOrdenesCerradas;

      const esCerrado = tieneOrdenes ? todasOrdenesCerradas : (estLower === 'cerrado');
      const esServicio = (enServicio || tienePedido) && !esCerrado;

      return esServicio;
    });
  } else if (currentTicketFiltro === 'cerrado') {
    filtered = filtered.filter(t => {
      const estLower = String(t.estado || 'Abierto').toLowerCase().trim();
      const tienePedido = !!(t.pedidoSAP || t.pedido_sap);
      const ordenesTicket = ordenes.filter(o => o.soporte === t.id || o.soporte === t.folio);
      const tieneOrdenes = ordenesTicket.length > 0;
      const todasOrdenesCerradas = !tieneOrdenes || ordenesTicket.every(o => o.estado && CLOSED_ORDER_STATUSES.includes(o.estado.toLowerCase()));

      const esCerrado = tieneOrdenes ? todasOrdenesCerradas : (estLower === 'cerrado');

      return esCerrado;
    });
  }

  // 2. Filtrar por prioridad
  if (currentTicketFiltroPrio) {
    filtered = filtered.filter(t => String(t.prioridad || '').toLowerCase() === currentTicketFiltroPrio.toLowerCase());
  }

  // 2b. Filtrar por buscador
  const searchInput = document.getElementById('tkt-search-input');
  const q = searchInput ? searchInput.value.toLowerCase().trim() : '';
  if (q) {
    filtered = filtered.filter(t => {
      const folio = String(t.folio || '').toLowerCase();
      const asunto = String(t.asunto || '').toLowerCase();
      const desc = String(t.descripcion || '').toLowerCase();
      const modelo = String(t.modelo || '').toLowerCase();
      const serie = String(t.serie || '').toLowerCase();
      const cat = String(t.categoria || '').toLowerCase();
      const cliente = String(t.cliente || '').toLowerCase();
      
      return (
        folio.includes(q) ||
        asunto.includes(q) ||
        desc.includes(q) ||
        modelo.includes(q) ||
        serie.includes(q) ||
        cat.includes(q) ||
        cliente.includes(q)
      );
    });
  }

  // 3. Ordenar
  filtered.sort((a, b) => {
    if (currentTicketOrden === 'reciente') {
      const da = a.fechaCreacion ? new Date(a.fechaCreacion).getTime() : 0;
      const db = b.fechaCreacion ? new Date(b.fechaCreacion).getTime() : 0;
      return db - da; // Más nuevo primero
    } else if (currentTicketOrden === 'antiguo') {
      const da = a.fechaCreacion ? new Date(a.fechaCreacion).getTime() : 0;
      const db = b.fechaCreacion ? new Date(b.fechaCreacion).getTime() : 0;
      return da - db; // Más antiguo primero
    } else if (currentTicketOrden === 'prioridad') {
      const pVal = { 'Alta': 3, 'Media': 2, 'Baja': 1 };
      const pa = pVal[a.prioridad] || 0;
      const pb = pVal[b.prioridad] || 0;
      return pb - pa; // Mayor prioridad primero
    } else if (currentTicketOrden === 'estado') {
      return String(a.estado || '').localeCompare(String(b.estado || ''));
    }
    return 0;
  });

  // Ajustar botones de filtro activos
  const btnReportado = document.getElementById('btn-filtro-t-reportado');
  const btnAsignado = document.getElementById('btn-filtro-t-asignado');
  const btnEnCurso = document.getElementById('btn-filtro-t-encurso');
  const btnCotizado = document.getElementById('btn-filtro-t-cotizado');
  const btnProceso = document.getElementById('btn-filtro-t-proceso');
  const btnServicio = document.getElementById('btn-filtro-t-servicio');
  const btnCerrado = document.getElementById('btn-filtro-t-cerrado');
  const btnTodos = document.getElementById('btn-filtro-t-todos');
  
  if (btnReportado) btnReportado.className = currentTicketFiltro === 'reportado' ? 'btn-primary' : 'btn-secondary';
  if (btnAsignado) btnAsignado.className = currentTicketFiltro === 'asignado' ? 'btn-primary' : 'btn-secondary';
  if (btnEnCurso) btnEnCurso.className = currentTicketFiltro === 'en curso' ? 'btn-primary' : 'btn-secondary';
  if (btnCotizado) btnCotizado.className = currentTicketFiltro === 'cotizado' ? 'btn-primary' : 'btn-secondary';
  if (btnProceso) btnProceso.className = currentTicketFiltro === 'proceso' ? 'btn-primary' : 'btn-secondary';
  if (btnServicio) btnServicio.className = currentTicketFiltro === 'servicio' ? 'btn-primary' : 'btn-secondary';
  if (btnCerrado) btnCerrado.className = currentTicketFiltro === 'cerrado' ? 'btn-primary' : 'btn-secondary';
  if (btnTodos) btnTodos.className = currentTicketFiltro === 'todos' ? 'btn-primary' : 'btn-secondary';

  if (filtered.length === 0) {
    historyList.innerHTML = `
      <div class="empty-state">
        <i data-lucide="ticket"></i>
        <p>No hay solicitudes de servicio registradas.</p>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  let html = '';
  filtered.forEach(t => {
    const fechaFormat = t.fechaCreacion ? new Date(t.fechaCreacion).toLocaleDateString('es-MX', { day:'numeric', month:'long', year:'numeric' }) : 'Reciente';
    const est = String(t.estado || 'Abierto').toLowerCase().trim();
    
    // Configuración de color por prioridad
    const prioColor = t.prioridad === 'Alta' ? 'var(--red)' : (t.prioridad === 'Baja' ? 'var(--blue)' : 'var(--orange)');
    const prioBadge = `<span style="background:${prioColor}15; color:${prioColor}; border:1px solid ${prioColor}30; padding:0.15rem 0.45rem; border-radius:4px; font-size:0.65rem; font-weight:600; text-transform:uppercase; letter-spacing:0.02em;">${t.prioridad || 'Media'}</span>`;
    
    // Iconos de categoría
    const catIcons = {
      'Correctivo': '<i data-lucide="alert-triangle" style="width:16px; height:16px; color:var(--red); flex-shrink:0;"></i>',
      'Preventivo': '<i data-lucide="shield-check" style="width:16px; height:16px; color:var(--green); flex-shrink:0;"></i>',
      'Refacciones': '<i data-lucide="settings" style="width:16px; height:16px; color:var(--accent); flex-shrink:0;"></i>',
      'Otros': '<i data-lucide="help-circle" style="width:16px; height:16px; color:var(--blue); flex-shrink:0;"></i>'
    };
    const iconHtml = catIcons[t.categoria] || '<i data-lucide="ticket" style="width:16px; height:16px; color:var(--accent); flex-shrink:0;"></i>';

    // Determinar pasos activos para la mini línea de tiempo de 6 etapas
    let step1Class = 'active';
    let step2Class = '';
    let step3Class = '';
    let step4Class = '';
    let step5Class = '';
    let step6Class = '';

    const asignadoVal = String(t.asignado || '').trim().toLowerCase();
    const tieneTecnico = asignadoVal && asignadoVal !== 'sin asignar' && asignadoVal !== 'asignando...';
    
    const tieneTrabajoEnCurso = tieneTecnico && (est === 'en proceso' || est === 'refacciones' || est === 'cotización' || est === 'cotizacion' || est === 'cerrado');
    const tieneCotizacion = !!(t.cotizacionSAP || t.cotizacion_sap) || (est === 'cotización' || est === 'cotizacion' || est === 'cerrado');
    
    const cotAceptadaVal = String(t.cotAceptada || t.cot_aceptada || '').trim().toLowerCase();
    const tienePedido = !!(t.pedidoSAP || t.pedido_sap);

    const ordenesTicket = ordenes.filter(o => o.soporte === t.id || o.soporte === t.folio);
    const tieneOrdenes = ordenesTicket.length > 0;
    const todasOrdenesCerradas = !tieneOrdenes || ordenesTicket.every(o => o.estado && CLOSED_ORDER_STATUSES.includes(o.estado.toLowerCase()));
    const enServicio = tieneOrdenes && !todasOrdenesCerradas;

    const esCerrado = tieneOrdenes ? todasOrdenesCerradas : (est === 'cerrado');
    const esServicio = (enServicio || tienePedido) && !esCerrado;

    // Asignación secuencial de clases activas
    if (esCerrado) {
      step2Class = 'active';
      step3Class = 'active';
      step4Class = 'active';
      step5Class = 'active';
      step6Class = 'active';
    } else if (esServicio) {
      step2Class = 'active';
      step3Class = 'active';
      step4Class = 'active';
      step5Class = 'active';
    } else if (cotAceptadaVal === 'si') {
      step2Class = 'active';
      step3Class = 'active';
      step4Class = 'active';
    } else if (tieneCotizacion) {
      step2Class = 'active';
      step3Class = 'active';
    } else if (tieneTecnico) {
      step2Class = 'active';
    }
    
    let displayEstado = t.estado || 'Abierto';
    let displayEstClass = est;
    if (esCerrado) {
      displayEstado = 'Cerrado';
      displayEstClass = 'cerrado';
    } else if (esServicio) {
      displayEstado = 'Orden de Servicio';
      displayEstClass = 'programado';
    } else if (cotAceptadaVal === 'si') {
      displayEstado = 'En Proceso';
      displayEstClass = 'proceso';
    }
    
    html += `
      <div class="ticket-card-premium" style="border-left: 4px solid ${prioColor};" onclick="abrirDetalleTicketCliente('${t.id}')">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:0.5rem; flex-wrap:wrap; gap:0.5rem;">
          <h4 style="margin:0; font-size:0.95rem; font-weight:700; display:flex; align-items:center; gap:0.4rem; color:var(--text-primary);">
            ${iconHtml} ${t.asunto || 'Sin Asunto'}
          </h4>
          <span class="status-pill ${displayEstClass}">${displayEstado}</span>
        </div>
        
        <p style="font-size:0.82rem; color:var(--text-secondary); margin-bottom:0.75rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
          ${t.descripcion || 'Sin descripción...'}
        </p>

        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.25rem;">
          <div style="display:flex; gap:0.75rem; font-size:0.75rem; color:var(--text-muted); flex-wrap:wrap;">
            <span style="display:inline-flex; align-items:center; gap:0.25rem;"><i data-lucide="calendar" style="width:12px; height:12px;"></i> ${fechaFormat}</span>
            <span style="display:inline-flex; align-items:center; gap:0.25rem;"><i data-lucide="map-pin" style="width:12px; height:12px;"></i> ${t.sitio || 'General'}</span>
            <span style="display:inline-flex; align-items:center; gap:0.25rem;"><i data-lucide="cpu" style="width:12px; height:12px;"></i> ${t.equipo || 'Genérico'}</span>
          </div>
          <div style="display:flex; align-items:center; gap:0.4rem; font-size:0.75rem;">
            <span>Folio: <strong>${t.folio || 'N/A'}</strong></span>
            ${prioBadge}
          </div>
        </div>

        <div class="ticket-progress-mini">
          <span class="ticket-progress-step ${step1Class}" style="${step1Class ? 'color:var(--text-primary); font-weight:600;' : ''}"><i data-lucide="send" style="width:10px; height:10px;"></i> Reportado</span>
          <span class="ticket-progress-step ${step2Class}" style="${step2Class ? 'color:var(--orange); font-weight:600;' : ''}"><i data-lucide="clock" style="width:10px; height:10px;"></i> En Curso</span>
          <span class="ticket-progress-step ${step3Class}" style="${step3Class ? 'color:#a855f7; font-weight:600;' : ''}"><i data-lucide="file-text" style="width:10px; height:10px;"></i> Cotizado</span>
          <span class="ticket-progress-step ${step4Class}" style="${step4Class ? 'color:#f59e0b; font-weight:600;' : ''}"><i data-lucide="refresh-cw" style="width:10px; height:10px;"></i> En Proceso</span>
          <span class="ticket-progress-step ${step5Class}" style="${step5Class ? 'color:#06b6d4; font-weight:600;' : ''}"><i data-lucide="truck" style="width:10px; height:10px;"></i> Orden de Servicio</span>
          <span class="ticket-progress-step ${step6Class}" style="${step6Class ? 'color:var(--green); font-weight:600;' : ''}"><i data-lucide="check-circle" style="width:10px; height:10px;"></i> Cerrado</span>
        </div>
      </div>
    `;
  });

  historyList.innerHTML = html;
  lucide.createIcons();
}

function filtrarHistorialTickets(filtro) {
  currentTicketFiltro = filtro;
  doRender();
}

function filtrarMaquinariaEstado(filtro) {
  currentMaquinariaFiltro = filtro;
  doRender();
}

function onHistorialFiltroChange() {
  currentTicketFiltroPrio = document.getElementById('historial-filtro-prio')?.value || '';
  currentTicketOrden = document.getElementById('historial-ordenar')?.value || 'reciente';
  doRender();
}

// Acción de cambiar de empresa en formulario de ticket (cuando está en Vista General con múltiples empresas)
window.onTicketEmpresaChange = function(empresaNombre) {
  const comboSitios = document.getElementById('t-sitio');
  const comboEquipos = document.getElementById('t-equipo');
  if (!comboSitios || !comboEquipos) return;

  if (!empresaNombre) {
    comboSitios.innerHTML = `<option value="" disabled selected>Selecciona primero una empresa...</option>`;
    comboEquipos.innerHTML = `<option value="" disabled selected>Selecciona primero una empresa...</option><option value="Otra / No registrada">Otra / No registrada</option>`;
    onTicketEquipoChange('');
    return;
  }

  const norm = String(empresaNombre).toLowerCase().trim();
  const cliObj = clientesDb.find(c => String(c.nombre || '').toLowerCase().trim() === norm);
  const cliId = cliObj ? cliObj.id : null;
  const activeSandbox = isTestModeActive();

  // 1. Sitios de la empresa seleccionada
  const sitiosEmpresa = [];
  sitiosDb.forEach(s => {
    const sCli = String(s.cliente || '').toLowerCase().trim();
    if (sCli === norm || (cliId && s.cliente === cliId)) {
      const sName = s.nombre || s.direccion || '';
      if (sName && !sitiosEmpresa.some(x => x.nombre === sName || x.id === s.id)) {
        sitiosEmpresa.push({ ...s, cliente: empresaNombre });
      }
    }
  });
  if (cliObj && cliObj.sitios) {
    cliObj.sitios.forEach(s => {
      const sName = s.nombre || s.direccion || '';
      if (sName && !sitiosEmpresa.some(x => x.nombre === sName || x.id === s.id)) {
        sitiosEmpresa.push({ ...s, cliente: cliObj.nombre });
      }
    });
  }

  const prevSitio = comboSitios.value;
  const sitiosHtml = sitiosEmpresa.map(s => {
    const val = s.nombre || s.direccion || '';
    return `<option value="${val}">${val}</option>`;
  }).join('');
  comboSitios.innerHTML = `<option value="" disabled selected>Selecciona ubicación...</option>` + sitiosHtml;
  if (prevSitio && sitiosEmpresa.some(s => (s.nombre || s.direccion) === prevSitio)) {
    comboSitios.value = prevSitio;
  }

  // 2. Equipos de la empresa seleccionada
  const equiposEmpresa = [];
  maquinariaDb.forEach(m => {
    const mCli = String(m.cliente || '').toLowerCase().trim();
    const matchCli = mCli === norm || (cliId && m.cliente === cliId);
    if (matchCli && isTestData(m) === activeSandbox) {
      if (!equiposEmpresa.some(x => x.id === m.id || (m.idInterno && x.idInterno === m.idInterno))) {
        equiposEmpresa.push({ ...m, cliente: empresaNombre });
      }
    }
  });
  if (cliObj && cliObj.maquinas) {
    cliObj.maquinas.forEach(m => {
      if (isTestData(m) === activeSandbox) {
        if (!equiposEmpresa.some(x => x.id === m.id || (m.idInterno && x.idInterno === m.idInterno))) {
          equiposEmpresa.push({ ...m, cliente: cliObj.nombre });
        }
      }
    });
  }

  const prevEquipo = comboEquipos.value;
  const equiposHtml = equiposEmpresa.map(m => {
    const codMarca = (m.marca || '').toUpperCase();
    const mFullName = MARCAS_RENDER[codMarca] || m.marca || 'Equipo';
    const cleanId = m.idInterno || m.id || '';
    const isUUID = cleanId && cleanId.length > 30 && cleanId.includes('-');
    const idDisplay = (cleanId && !isUUID) ? `[${cleanId}] ` : '';
    const text = `${idDisplay}${mFullName} ${m.modelo || ''} (SN: ${m.serie || ''})`.trim();
    return `<option value="${text}">${text}</option>`;
  }).join('');
  comboEquipos.innerHTML = `<option value="" disabled selected>Selecciona equipo...</option><option value="Otra / No registrada">Otra / No registrada</option>` + equiposHtml;
  if (prevEquipo && comboEquipos.querySelector(`option[value="${prevEquipo}"]`)) {
    comboEquipos.value = prevEquipo;
  }

  onTicketEquipoChange(comboEquipos.value);
  try { lucide.createIcons(); } catch(e) {}
};

// Acción de cambiar de maquina en ticket para habilitar campo de horómetro
function onTicketEquipoChange(val) {
  const group = document.getElementById('t-horometro-group');
  if (!group) return;
  
  if (val && val !== 'Otra / No registrada') {
    group.style.display = 'block';
  } else {
    group.style.display = 'none';
    document.getElementById('t-horometro').value = '';
  }
}

// Subida de imagen y preview para Ticket
function previewFotoTicket(input) {
  const container = document.getElementById('ticket-photo-preview');
  if (!container) return;
  
  container.innerHTML = '';
  selectedTicketPhotoBase64 = null;
  
  if (input.files && input.files[0]) {
    const file = input.files[0];
    
    // Validar tamaño
    if (file.size > 5 * 1024 * 1024) {
      showToast('La imagen supera el límite de 5MB.', 'error');
      input.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = function(e) {
      selectedTicketPhotoBase64 = e.target.result;
      
      container.innerHTML = `
        <div class="image-preview">
          <img src="${selectedTicketPhotoBase64}" alt="Vista previa" />
          <button type="button" class="image-preview-delete" onclick="eliminarFotoTicketPreview()">✕</button>
        </div>
      `;
    };
    reader.readAsDataURL(file);
  }
}

function eliminarFotoTicketPreview() {
  const input = document.getElementById('t-foto');
  const container = document.getElementById('ticket-photo-preview');
  
  if (input) input.value = '';
  if (container) container.innerHTML = '';
  selectedTicketPhotoBase64 = null;
}

// Enviar creación de Ticket
async function crearTicketCliente(e) {
  e.preventDefault();
  
  if (getActiveRole() === 'cliente-consultor') {
    showToast('Tu cuenta tiene perfil de consulta. No tienes permisos para crear tickets.', 'error');
    return;
  }
  
  if (!window.supabaseClient) {
    showToast('No hay conexión activa con la base de datos.', 'error');
    return;
  }

  const btn = e.target.querySelector('button[type="submit"]');
  const origHtml = btn.innerHTML;
  btn.innerHTML = '<div class="spinner" style="width:18px; height:18px; border-width:2px; margin:0 auto;"></div> Enviando...';
  btn.disabled = true;

  try {
    const groupEmpresa = document.getElementById('t-empresa-group');
    const comboEmpresa = document.getElementById('t-empresa');
    let ticketCliente = '';

    if (groupEmpresa && groupEmpresa.style.display !== 'none' && comboEmpresa) {
      ticketCliente = comboEmpresa.value;
      if (!ticketCliente) {
        showToast('Por favor selecciona la empresa para la solicitud.', 'warning');
        btn.innerHTML = origHtml;
        btn.disabled = false;
        return;
      }
    } else if (nombreEmpresaLogged && nombreEmpresaLogged !== 'todos') {
      const dbClient = clientesDb.find(c => String(c.nombre || '').toLowerCase().trim() === nombreEmpresaLogged);
      ticketCliente = dbClient ? dbClient.nombre : (currentSession.empresa || currentSession.nombre);
    } else {
      ticketCliente = currentSession.empresa || currentSession.nombre;
    }

    const sitioVal = document.getElementById('t-sitio').value;
    const equipoVal = document.getElementById('t-equipo').value;
    const horometroVal = document.getElementById('t-horometro')?.value.trim() || '';
    const prioridadVal = document.getElementById('t-prioridad').value;
    const categoriaVal = document.getElementById('t-categoria').value;
    const asuntoVal = document.getElementById('t-asunto').value.trim();
    const descripcionVal = document.getElementById('t-descripcion').value.trim();

    // Generar Folio consecutivo centralizado atómico o local temporal
    const isSandbox = isTestModeActive();
    let newFolio = '';
    if (typeof window.obtenerSiguienteFolioTicket === 'function') {
      newFolio = await window.obtenerSiguienteFolioTicket(isSandbox);
    } else {
      const yearStr = new Date().getFullYear().toString().slice(-2);
      const prefix = isSandbox ? 'TKT-PRUEBA-' : `TKT-${yearStr}`;
      const ticketsDelAnio = tickets.filter(t => t && t.folio && t.folio.startsWith(prefix));
      let maxConsecutivo = 0;
      ticketsDelAnio.forEach(t => {
        const numStr = t.folio.substring(prefix.length);
        const num = parseInt(numStr, 10);
        if (!isNaN(num) && num > maxConsecutivo) maxConsecutivo = num;
      });
      newFolio = `${prefix}${(maxConsecutivo + 1).toString().padStart(3, '0')}`;
    }

    // Obtener correo registrado con fallback dinámico de la sesión de Supabase si el caché local no lo tiene
    let emailContacto = currentSession.email || '';
    if (!emailContacto && window.supabaseClient) {
      try {
        const { data: { session } } = await window.supabaseClient.auth.getSession();
        if (session && session.user && session.user.email) {
          emailContacto = session.user.email;
        }
      } catch (errSession) {
        console.error('[Ticket] Fallback de sesión no pudo obtener correo:', errSession);
      }
    }

    // Construir Objeto Ticket
    const ticketId = crypto.randomUUID();
    const newTicket = {
      id: ticketId,
      _synced: false,
      folio: newFolio,
      fecha: new Date().toISOString(),
      fechaCreacion: new Date().toISOString(),
      fechaModificacion: new Date().toISOString(),
      modificadoPor: currentSession.nombre || 'Cliente',
      fechaCierre: null,
      canal: 'portal',
      contacto: emailContacto || '',
      asunto: isSandbox ? `[PRUEBA] ${asuntoVal}` : asuntoVal,
      cliente: ticketCliente,
      sitio: sitioVal,
      solicitante: currentSession.nombre,
      creadoPor: currentSession.nombre,
      area: 'Soporte Clientes',
      categoria: categoriaVal,
      prioridad: prioridadVal,
      asignado: 'Sin asignar', // Inicial
      descripcion: descripcionVal,
      equipo: equipoVal,
      horometro: horometroVal,
      notas: selectedTicketPhotoBase64 ? `[H:${horometroVal}]\nFalla reportada con evidencia fotográfica en el portal.` : (horometroVal ? `[H:${horometroVal}]` : ''),
      estado: 'Abierto',
      cotizacionSAP: '',
      montoCotizacion: null,
      cotAceptada: '',
      motivoRechazo: '',
      pedidoSAP: '',
      tecnicosAsignados: [],
      pdfPedido: null,
      pdfCotizacion: selectedTicketPhotoBase64 || null, // Guardamos la foto en la columna pdfCotizacion o similar si no hay storage configurado, o directo a Supabase.
      esPrueba: isSandbox
    };

    // Subir foto a columna correspondiente en base de datos.
    // Nota: El backend mapea ticketToRow que inserta en la tabla tickets.
    // Si hay evidencia de foto de falla, la inyectamos en pdf_cotizacion o notas.
    // Para simplificar, si hay Base64, el RLS de Supabase lo subirá.
    
    // Guardar en array local
    tickets.unshift(newTicket);
    localStorage.setItem('sapi_tickets', JSON.stringify(tickets));

    // Sincronizar en la nube
    await window.pushToSupabase('tickets', newTicket);

    if (typeof window.ejecutarAutomatizacion === 'function') {
      window.ejecutarAutomatizacion('Nuevo ticket creado por el cliente', {
        email: emailContacto || (typeof currentSession !== 'undefined' && currentSession?.email) || '',
        nombre_cliente: (typeof currentSession !== 'undefined' && currentSession?.nombre) || newTicket.cliente || 'Cliente',
        folio_ticket: newTicket.folio,
        asunto: newTicket.asunto,
        asunto_ticket: newTicket.asunto,
        descripcion_ticket: newTicket.descripcion,
        estatus_ticket: newTicket.estado,
        link: window.location.origin + '/cliente'
      });
    }

    showToast('Solicitud creada y enviada correctamente', 'success');

    // Limpiar Formulario
    document.getElementById('form-nuevo-ticket').reset();
    eliminarFotoTicketPreview();
    onTicketEquipoChange('');
    if (groupEmpresa && groupEmpresa.style.display !== 'none') {
      onTicketEmpresaChange('');
    }

    // Actualizar Vistas
    doRender();

  } catch (err) {
    console.error('Error al guardar ticket', err);
    showToast('Falla al enviar la solicitud: ' + (err.message || err), 'error');
  } finally {
    btn.innerHTML = origHtml;
    btn.disabled = false;
  }
}

// 4. Service Orders UI
function renderServicesSection(misOrdenes) {
  const tbody = document.getElementById('services-table-body');
  if (!tbody) return;

  // Calcular contadores sobre la lista completa de órdenes permitidas (misOrdenes)
  let countTodos = misOrdenes.length;
  let countPendiente = 0;
  let countProceso = 0;
  let countRefacciones = 0;
  let countFinalizado = 0;

  misOrdenes.forEach(o => {
    let est = String(o.estado || 'Pendiente').toLowerCase().trim();
    
    // Encontrar programación futura en bitácora
    const programado = (o.bitacora || [])
      .filter(b => b.realizado === false || !b.realizado)
      .sort((a, b) => new Date(`${a.fecha}T${a.entrada || '00:00'}`) - new Date(`${b.fecha}T${b.entrada || '00:00'}`))[0];

    if (programado && (est === 'pendiente' || est === 'abierto' || est === 'open')) {
      est = 'programado';
    }

    const isPend = ['pendiente', 'abierto', 'open', 'falla', 'reportado', 'breakdown', 'programado'].includes(est);
    const isProc = ['en proceso', 'ejecucion', 'proceso', 'in-progress', 'cotizacion', 'cotización'].includes(est);
    const isRef = ['refacciones', 'refacciones pendientes'].includes(est);
    const isComp = ['finalizado', 'firmado', 'cerrado', 'completado', 'closed', 'cerrada', 'signed'].includes(est);

    if (isPend) {
      countPendiente++;
    } else if (isProc) {
      countProceso++;
    } else if (isRef) {
      countRefacciones++;
    } else if (isComp) {
      countFinalizado++;
    } else {
      // Fallback para cualquier estado no previsto
      countPendiente++;
    }
  });

  const cntTodos = document.getElementById('cnt-srv-todos');
  const cntPendiente = document.getElementById('cnt-srv-pendiente');
  const cntProceso = document.getElementById('cnt-srv-proceso');
  const cntRefacciones = document.getElementById('cnt-srv-refacciones');
  const cntFinalizado = document.getElementById('cnt-srv-finalizado');

  if (cntTodos) cntTodos.textContent = countTodos;
  if (cntPendiente) cntPendiente.textContent = countPendiente;
  if (cntProceso) cntProceso.textContent = countProceso;
  if (cntRefacciones) cntRefacciones.textContent = countRefacciones;
  if (cntFinalizado) cntFinalizado.textContent = countFinalizado;

  // Filtrar y ordenar según controles activos
  let filtered = [...misOrdenes];

  // 1. Filtrar por Estado
  if (currentServiciosFiltro !== 'todos') {
    filtered = filtered.filter(o => {
      let est = String(o.estado || 'Pendiente').toLowerCase().trim();
      
      // Encontrar programación futura en bitácora
      const programado = (o.bitacora || [])
        .filter(b => b.realizado === false || !b.realizado)
        .sort((a, b) => new Date(`${a.fecha}T${a.entrada || '00:00'}`) - new Date(`${b.fecha}T${b.entrada || '00:00'}`))[0];

      if (programado && (est === 'pendiente' || est === 'abierto' || est === 'open')) {
        est = 'programado';
      }

      const isPend = ['pendiente', 'abierto', 'open', 'falla', 'reportado', 'breakdown', 'programado'].includes(est);
      const isProc = ['en proceso', 'ejecucion', 'proceso', 'in-progress', 'cotizacion', 'cotización'].includes(est);
      const isRef = ['refacciones', 'refacciones pendientes'].includes(est);
      const isComp = ['finalizado', 'firmado', 'cerrado', 'completado', 'closed', 'cerrada', 'signed'].includes(est);

      if (currentServiciosFiltro === 'pendiente') {
        return isPend || (!isProc && !isRef && !isComp);
      }
      if (currentServiciosFiltro === 'proceso') {
        return isProc;
      }
      if (currentServiciosFiltro === 'refacciones') {
        return isRef;
      }
      if (currentServiciosFiltro === 'finalizado') {
        return isComp;
      }
      return true;
    });
  }

  // 2. Filtrar por Tipo de Servicio
  if (currentServiciosFiltroTipo) {
    filtered = filtered.filter(o => {
      const tipo = String(o.tipo || '').toLowerCase().trim();
      return tipo.includes(currentServiciosFiltroTipo.toLowerCase());
    });
  }

  // 3. Filtrar por buscador
  const searchInput = document.getElementById('srv-search-input');
  const q = searchInput ? searchInput.value.toLowerCase().trim() : '';
  if (q) {
    filtered = filtered.filter(o => {
      const folio = String(o.folio || '').toLowerCase();
      const equipo = String(o.equipo || o.modelo || '').toLowerCase();
      const tipo = String(o.tipo || '').toLowerCase();
      const tecnico = String(o.tecnico || '').toLowerCase();
      const estado = String(o.estado || '').toLowerCase();
      
      return (
        folio.includes(q) ||
        equipo.includes(q) ||
        tipo.includes(q) ||
        tecnico.includes(q) ||
        estado.includes(q)
      );
    });
  }

  // 4. Ordenación
  filtered.sort((a, b) => {
    if (currentServiciosOrden === 'reciente') {
      const da = a.fecha ? new Date(a.fecha).getTime() : 0;
      const db = b.fecha ? new Date(b.fecha).getTime() : 0;
      return db - da; // Más nuevo primero
    } else if (currentServiciosOrden === 'antiguo') {
      const da = a.fecha ? new Date(a.fecha).getTime() : 0;
      const db = b.fecha ? new Date(b.fecha).getTime() : 0;
      return da - db; // Más antiguo primero
    } else if (currentServiciosOrden === 'folio') {
      return String(a.folio || '').localeCompare(String(b.folio || ''));
    }
    return 0;
  });

  // Ajustar estilos activos en las tarjetas del Grid KPI
  const cards = {
    todos: document.getElementById('card-srv-todos'),
    pendiente: document.getElementById('card-srv-pendiente'),
    proceso: document.getElementById('card-srv-proceso'),
    refacciones: document.getElementById('card-srv-refacciones'),
    finalizado: document.getElementById('card-srv-finalizado')
  };

  Object.keys(cards).forEach(key => {
    const card = cards[key];
    if (!card) return;
    if (currentServiciosFiltro === key) {
      card.style.setProperty('transform', 'scale(1.025)', 'important');
      card.style.setProperty('box-shadow', 'var(--shadow-md)', 'important');
      card.style.setProperty('border-color', 'var(--accent)', 'important');
      card.style.setProperty('background', 'rgba(255, 255, 255, 0.04)', 'important');
    } else {
      card.style.setProperty('transform', 'none', 'important');
      card.style.setProperty('box-shadow', 'none', 'important');
      card.style.setProperty('border-color', 'var(--border)', 'important');
      card.style.setProperty('background', 'var(--bg-card)', 'important');
    }
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-state" style="text-align: center;">No hay órdenes de servicio registradas.</td></tr>`;
  } else {
    let html = '';
    filtered.forEach(o => {
      const fechaFormat = safeFormatDate(o.fecha, { day:'numeric', month:'short', year:'numeric' }, 'N/A');
      
      // Encontrar programación futura en bitácora
      const programado = (o.bitacora || [])
        .filter(b => b.realizado === false || !b.realizado)
        .sort((a, b) => new Date(`${a.fecha}T${a.entrada || '00:00'}`) - new Date(`${b.fecha}T${b.entrada || '00:00'}`))[0];

      let est = String(o.estado || 'Pendiente').toLowerCase().trim();
      let estadoText = o.estado || 'Pendiente';
      
      if (programado && (est === 'pendiente' || est === 'abierto')) {
        est = 'programado';
        estadoText = 'Programado';
      }

      const tieneEvidenciasFotos = !!(o.evidencias && (o.evidencias.fotoInicio || o.evidencias.fotoFin || (Array.isArray(o.evidencias.adicionales) && o.evidencias.adicionales.length > 0)));
      const tieneReporte = !!(o.firma_cliente_base64 || o.firma_tecnico_base64 || o.evidenciaBase64 || tieneEvidenciasFotos || o.estado === 'Completado' || o.estado === 'Cerrado' || o.estado === 'Cerrada' || (o.bitacora && o.bitacora.length > 0));
      const actionBtn = tieneReporte ? 
        `<div style="display:flex; gap:0.25rem;">
           <button class="btn-secondary" style="padding:0.35rem 0.6rem; font-size:0.8rem; margin:0; display:inline-flex; align-items:center; gap:0.25rem;" onclick="abrirReportePdfCliente(event, '${o.id}', true)" title="Ver PDF"><i data-lucide="eye" style="width:13px; height:13px;"></i> Ver</button>
           <button class="btn-primary" style="padding:0.35rem 0.6rem; font-size:0.8rem; margin:0; display:inline-flex; align-items:center; gap:0.25rem;" onclick="abrirReportePdfCliente(event, '${o.id}', false)" title="Descargar PDF"><i data-lucide="download" style="width:13px; height:13px;"></i></button>
         </div>` : 
        `<span style="font-size:0.75rem; color:var(--text-muted);">Pendiente</span>`;

      // Mostrar técnico programado y horario si aplica
      let tecnicoColHtml = o.tecnico || 'Sin asignar';
      if (programado) {
        const fechaProgFormat = safeFormatDate(programado.fecha, { day:'numeric', month:'short' }, 'N/A');
        tecnicoColHtml = `
          <strong>${programado.tecnico}</strong>
          <div style="font-size:0.72rem; color:var(--text-muted); display:flex; align-items:center; gap:0.25rem; margin-top:2px;">
            <i data-lucide="calendar" style="width:12px; height:12px;"></i> ${fechaProgFormat} (${programado.entrada || ''} - ${programado.salida || ''})
          </div>
        `;
      }

      let ticketFolioHtml = '<span style="color:var(--text-muted); font-size:0.8rem;">—</span>';
      if (o.soporte) {
        const tick = tickets.find(t => t.id === o.soporte);
        if (tick) {
          ticketFolioHtml = `<span style="font-family: monospace; font-weight:600; color:var(--accent);">${tick.folio || 'Soporte'}</span>`;
        }
      }

      html += `
        <tr onclick="abrirDetalleOrdenCliente('${o.id}')" style="cursor:pointer;">
          <td><strong>${o.folio || 'N/A'}</strong></td>
          <td>${ticketFolioHtml}</td>
          <td>${o.modelo || o.equipo || 'Maquinaria'}</td>
          <td>${o.tipo || 'Servicio'}</td>
          <td>${fechaFormat}</td>
          <td>${tecnicoColHtml}</td>
          <td><span class="status-pill ${est}">${estadoText}</span></td>
          <td style="text-align:right;" onclick="event.stopPropagation()">${actionBtn}</td>
        </tr>
      `;
    });
    tbody.innerHTML = html;
  }


  lucide.createIcons();
}

function filtrarServiciosEstado(filtro) {
  currentServiciosFiltro = filtro;
  doRender();
}

function onServiciosFiltroChange() {
  currentServiciosFiltroTipo = document.getElementById('servicios-filtro-tipo')?.value || '';
  currentServiciosOrden = document.getElementById('servicios-ordenar')?.value || 'reciente';
  doRender();
}

// 5. Locations UI
function renderLocationsSection(misSitios, misEquipos) {
  const tbody = document.getElementById('locations-table-body');
  if (!tbody) return;

  if (misSitios.length === 0) {
    tbody.innerHTML = `<tr><td colspan="3" class="empty-state" style="text-align: center;">No hay frentes de trabajo vinculados.</td></tr>`;
    return;
  }

  let html = '';
  misSitios.forEach(s => {
    const sName = s.nombre || s.direccion || '';
    
    // Filtrar equipos en este sitio específico
    const eqEnSitio = misEquipos.filter(m => {
      const ubi = String(m.ubicacion || m.customData?.ubicacion || '').toLowerCase().trim();
      return ubi === String(sName).toLowerCase().trim() || m.sitio_id === s.id;
    });

    const listEqs = eqEnSitio.length === 0 ? 
      '<span style="color:var(--text-muted); font-size:0.8rem;">Ningún equipo en sitio</span>' :
      eqEnSitio.map(m => `<span class="status-pill operando" style="margin-right:0.3rem; margin-bottom:0.3rem; font-size:0.7rem;">${m.modelo || 'Equipo'}</span>`).join('');

    html += `
      <tr>
        <td><strong>${s.nombre || 'Sin nombre'}</strong></td>
        <td>
          <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem; width:100%;">
            <span><i data-lucide="map-pin" style="width:12px; height:12px; vertical-align:middle; color:var(--text-muted); margin-right:4px;"></i> ${s.direccion || 'Sin dirección registrada'}</span>
            <button class="btn-secondary" style="padding:0.25rem 0.45rem; font-size:0.7rem; display:inline-flex; align-items:center; gap:0.25rem; margin:0;" onclick="abrirEditarDireccionSitio('${s.id}', '${(s.nombre || '').replace(/'/g, "\\'")}', '${(s.direccion || '').replace(/'/g, "\\'")}')">
              <i data-lucide="edit-2" style="width:10px; height:10px;"></i> Editar
            </button>
          </div>
        </td>
        <td><div style="display:flex; flex-wrap:wrap;">${listEqs}</div></td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
  lucide.createIcons();
}

// ============================================================
// 6. RENTAS UI (PORTAL DE CLIENTES)
// ============================================================

function filtrarRentasClienteEstado(filtro) {
  currentRentasFiltro = filtro;

  // Actualizar botones de filtro
  const filtros = ['todas', 'activas', 'reservadas', 'por_vencer', 'finalizadas'];
  filtros.forEach(f => {
    const btn = document.getElementById('btn-renta-filtro-' + f);
    if (btn) {
      if (f === filtro) {
        btn.classList.add('active');
        btn.style.background = 'var(--accent)';
        btn.style.color = '#fff';
      } else {
        btn.classList.remove('active');
        btn.style.background = '';
        btn.style.color = '';
      }
    }
  });

  // Resaltar tarjeta KPI si aplica
  const cards = ['todas', 'activas', 'por_vencer', 'finalizadas'];
  cards.forEach(c => {
    const card = document.getElementById('card-renta-' + (c === 'por_vencer' ? 'por-vencer' : c));
    if (card) {
      if (c === filtro) {
        card.style.transform = 'translateY(-2px)';
        card.style.boxShadow = '0 6px 20px rgba(232, 130, 12, 0.2)';
      } else {
        card.style.transform = '';
        card.style.boxShadow = '';
      }
    }
  });

  doRender();
}
window.filtrarRentasClienteEstado = filtrarRentasClienteEstado;

function renderRentasSection(misRentas) {
  const container = document.getElementById('rentas-cards-container');
  if (!container) return;

  const list = Array.isArray(misRentas) ? [...misRentas] : [];

  // Calcular métricas / contadores
  const total = list.length;
  const activas = list.filter(r => r._estadoCalculado === 'Activa' || r._estadoCalculado === 'Por Vencer').length;
  const porVencer = list.filter(r => r._estadoCalculado === 'Por Vencer').length;
  const finalizadas = list.filter(r => r._estadoCalculado === 'Finalizada').length;

  const cntTotal = document.getElementById('cnt-renta-total');
  const cntActivas = document.getElementById('cnt-renta-activas');
  const cntPorVencer = document.getElementById('cnt-renta-por-vencer');
  const cntFinalizadas = document.getElementById('cnt-renta-finalizadas');

  if (cntTotal) cntTotal.textContent = total;
  if (cntActivas) cntActivas.textContent = activas;
  if (cntPorVencer) cntPorVencer.textContent = porVencer;
  if (cntFinalizadas) cntFinalizadas.textContent = finalizadas;

  // Filtrar por píldora / estado seleccionado
  let filtered = list;
  if (currentRentasFiltro === 'activas') {
    filtered = list.filter(r => r._estadoCalculado === 'Activa');
  } else if (currentRentasFiltro === 'reservadas') {
    filtered = list.filter(r => r._estadoCalculado === 'Reservada');
  } else if (currentRentasFiltro === 'por_vencer') {
    filtered = list.filter(r => r._estadoCalculado === 'Por Vencer');
  } else if (currentRentasFiltro === 'finalizadas') {
    filtered = list.filter(r => r._estadoCalculado === 'Finalizada');
  }

  // Filtrar por buscador
  const searchInput = document.getElementById('renta-search-input');
  const q = searchInput ? searchInput.value.toLowerCase().trim() : '';
  if (q) {
    filtered = filtered.filter(r => {
      const folio = String(r.folio || '').toLowerCase();
      const eq = String(r.equipo || '').toLowerCase();
      const sn = String(r.serie || '').toLowerCase();
      const sit = String(r.sitio || '').toLowerCase();
      const cli = String(r.cliente || '').toLowerCase();
      const asesor = String(r.asesor_comercial || '').toLowerCase();
      const notas = String(r.notas || '').toLowerCase();
      return folio.includes(q) || eq.includes(q) || sn.includes(q) || sit.includes(q) || cli.includes(q) || asesor.includes(q) || notas.includes(q);
    });
  }

  // Ordenar: activas y por vencer primero, luego más recientes
  filtered.sort((a, b) => {
    const ordenEstados = { 'Por Vencer': 1, 'Activa': 2, 'Reservada': 3, 'Vencida': 4, 'Finalizada': 5, 'Cancelada': 6 };
    const pA = ordenEstados[a._estadoCalculado] || 99;
    const pB = ordenEstados[b._estadoCalculado] || 99;
    if (pA !== pB) return pA - pB;
    return new Date(b.created_at || b.fecha_inicio || 0) - new Date(a.created_at || a.fecha_inicio || 0);
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1/-1;">
        <i data-lucide="key-round" style="width:48px; height:48px; opacity:0.35;"></i>
        <p style="margin-top:0.75rem; font-weight:600; font-size:1.05rem;">No se encontraron equipos en renta</p>
        <p style="font-size:0.85rem; color:var(--text-secondary);">No hay maquinaria que coincida con los filtros seleccionados.</p>
      </div>
    `;
    safeCreateIcons();
    return;
  }

  let html = '';
  filtered.forEach(r => {
    const estado = r._estadoCalculado || 'Activa';
    let badgeHtml = '';
    if (typeof window.obtenerBadgeRenta === 'function') {
      badgeHtml = window.obtenerBadgeRenta(estado);
    } else {
      badgeHtml = `<span class="badge" style="background:rgba(16,185,129,0.15);color:#10b981;font-weight:600;">${estado}</span>`;
    }

    const fIni = r.fecha_inicio ? r.fecha_inicio.substring(0, 10).split('-').reverse().join('/') : '-';
    const fFin = r.fecha_fin_estimada ? r.fecha_fin_estimada.substring(0, 10).split('-').reverse().join('/') : 'Indefinido';
    const tarifaMonto = Number(r.monto_renta || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const tipoTarifa = r.tarifa_tipo ? `/${r.tarifa_tipo}` : '';

    const eqNombre = r.equipo || 'Maquinaria en Arrendamiento';
    const eqSerie = r.serie || 'S/N';
    const sitioNombre = r.sitio || 'Ubicación General';

    // Cálculo de días restantes
    let diasRestantesTexto = '';
    if (r.fecha_fin_estimada && estado !== 'Finalizada' && estado !== 'Cancelada') {
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      const fFinDate = new Date(r.fecha_fin_estimada + 'T23:59:59');
      const diff = Math.ceil((fFinDate.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
      if (diff > 0) {
        diasRestantesTexto = `<span style="font-size:0.75rem; color:${diff <= 7 ? '#f59e0b' : 'var(--text-secondary)'}; font-weight:600;"><i data-lucide="clock" style="width:11px;height:11px;display:inline-block;vertical-align:middle;margin-right:2px;"></i> ${diff} días restantes</span>`;
      } else if (diff === 0) {
        diasRestantesTexto = `<span style="font-size:0.75rem; color:#ef4444; font-weight:700;"><i data-lucide="alert-circle" style="width:11px;height:11px;display:inline-block;vertical-align:middle;margin-right:2px;"></i> Vence hoy</span>`;
      } else {
        diasRestantesTexto = `<span style="font-size:0.75rem; color:#ef4444; font-weight:700;"><i data-lucide="alert-octagon" style="width:11px;height:11px;display:inline-block;vertical-align:middle;margin-right:2px;"></i> Vencido hace ${Math.abs(diff)} días</span>`;
      }
    }

    // Horómetro
    let horoTexto = '';
    if (r.horometro_final != null) {
      const horasUso = Math.max(0, Number(r.horometro_final) - Number(r.horometro_inicial || 0));
      horoTexto = `Fin: <strong>${r.horometro_final} hrs</strong> <span style="color:var(--text-muted); font-size:0.72rem;">(Uso: ${horasUso.toFixed(1)}h)</span>`;
    } else {
      horoTexto = `Inicial: <strong>${r.horometro_inicial || 0} hrs</strong>`;
    }

    const eqEscaped = String(eqNombre).replace(/'/g, "\\'").replace(/"/g, '&quot;');
    const snEscaped = String(eqSerie).replace(/'/g, "\\'").replace(/"/g, '&quot;');
    const sitEscaped = String(sitioNombre).replace(/'/g, "\\'").replace(/"/g, '&quot;');

    html += `
      <div class="machinery-card" style="display:flex; flex-direction:column; justify-content:space-between; border-radius:12px; background:var(--bg-card); border:1px solid var(--border); padding:1.25rem; transition: transform 0.2s, box-shadow 0.2s;">
        
        <!-- Header de la Tarjeta -->
        <div>
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:0.75rem; gap:0.5rem;">
            <div style="display:flex; align-items:center; gap:0.5rem;">
              <div style="background:rgba(232, 130, 12, 0.1); color:var(--accent); width:36px; height:36px; border-radius:8px; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                <i data-lucide="key-round" style="width:18px; height:18px;"></i>
              </div>
              <div>
                <span style="font-family:var(--font-mono, monospace); font-weight:700; font-size:0.85rem; color:var(--text-primary);">${r.folio || 'REN-0000'}</span>
                <div style="font-size:0.75rem; color:var(--text-muted);">${r.asesor_comercial ? `Asesor: ${r.asesor_comercial}` : 'Eurorep Arrendamiento'}</div>
              </div>
            </div>
            <div>${badgeHtml}</div>
          </div>

          <!-- Título del Equipo -->
          <h3 style="font-size:1.05rem; font-weight:700; color:var(--text-primary); margin:0 0 0.35rem 0; line-height:1.3;">
            ${eqNombre}
          </h3>

          <div style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:0.85rem; display:flex; flex-wrap:wrap; gap:0.75rem;">
            <span style="font-family:var(--font-mono, monospace);"><i data-lucide="hash" style="width:12px; height:12px; display:inline-block; vertical-align:middle; margin-right:2px; color:var(--text-muted);"></i> SN: <strong>${eqSerie}</strong></span>
            <span><i data-lucide="map-pin" style="width:12px; height:12px; display:inline-block; vertical-align:middle; margin-right:2px; color:var(--accent);"></i> ${sitioNombre}</span>
          </div>

          <!-- Info Grid -->
          <div style="background:var(--bg-primary); border:1px solid var(--border); border-radius:8px; padding:0.75rem; margin-bottom:1rem; font-size:0.8rem; display:grid; grid-template-columns: 1fr 1fr; gap:0.5rem;">
            <div>
              <span style="color:var(--text-muted); display:block; font-size:0.7rem; text-transform:uppercase; font-weight:600;">Periodo</span>
              <span style="font-weight:600; color:var(--text-primary);">${fIni} ➔ ${fFin}</span>
              ${diasRestantesTexto ? `<div style="margin-top:2px;">${diasRestantesTexto}</div>` : ''}
            </div>
            <div>
              <span style="color:var(--text-muted); display:block; font-size:0.7rem; text-transform:uppercase; font-weight:600;">Tarifa</span>
              <span style="font-weight:700; color:#10b981; font-size:0.95rem;">$${tarifaMonto}</span>
              <span style="font-size:0.7rem; color:var(--text-muted);">${tipoTarifa}</span>
            </div>
            <div style="grid-column: 1 / -1; border-top:1px dashed var(--border); padding-top:0.4rem; display:flex; justify-content:space-between; align-items:center;">
              <div>
                <span style="color:var(--text-muted); font-size:0.7rem; text-transform:uppercase; font-weight:600;">Horómetro:</span>
                <span style="font-size:0.78rem; color:var(--text-primary); margin-left:4px;">${horoTexto}</span>
              </div>
              ${r.limite_horas_mes ? `<span style="font-size:0.72rem; color:var(--text-secondary);">Límite: ${r.limite_horas_mes}h</span>` : ''}
            </div>
          </div>
        </div>

        <!-- Botones de Acción -->
        <div style="display:flex; flex-direction:column; gap:0.45rem; border-top:1px solid var(--border); padding-top:0.85rem;">
          <div style="display:flex; gap:0.45rem;">
            <button class="btn-primary" onclick="verDetalleRentaCliente('${r.id}')" style="flex:1; justify-content:center; font-size:0.8rem; padding:0.45rem 0.6rem; border-radius:6px;">
              <i data-lucide="eye"></i> Ver Ficha
            </button>
            <button class="btn-secondary" onclick="solicitarSoporteParaRenta('${eqEscaped}', '${snEscaped}', '${sitEscaped}')" style="flex:1; justify-content:center; font-size:0.8rem; padding:0.45rem 0.6rem; border-radius:6px; color:#f59e0b; border-color:rgba(245,158,11,0.3);" title="Reportar falla o pedir mantenimiento para este equipo">
              <i data-lucide="alert-triangle"></i> Soporte
            </button>
          </div>
          <button class="btn-secondary" onclick="window.generarContratoRentaPDF ? window.generarContratoRentaPDF('${r.id}') : showToast('Generador de contrato no disponible', 'info')" style="width:100%; justify-content:center; font-size:0.78rem; padding:0.35rem; border-radius:6px; color:var(--text-secondary);">
            <i data-lucide="file-text"></i> Descargar Contrato PDF
          </button>
        </div>

      </div>
    `;
  });

  container.innerHTML = html;
  safeCreateIcons();
}
window.renderRentasSection = renderRentasSection;

function verDetalleRentaCliente(idRenta) {
  const r = (rentas || window.rentas || []).find(x => x && x.id === idRenta);
  if (!r) {
    showToast('Contrato de renta no encontrado.', 'error');
    return;
  }

  const titleEl = document.getElementById('modal-renta-folio');
  const subEl = document.getElementById('modal-renta-sub');
  const bodyEl = document.getElementById('modal-renta-body');
  const actionsLeftEl = document.getElementById('modal-renta-actions-left');

  const estadoCalc = (typeof window.calcularEstadoRenta === 'function') ? window.calcularEstadoRenta(r) : (r.estado || 'Activa');
  let badgeHtml = '';
  if (typeof window.obtenerBadgeRenta === 'function') {
    badgeHtml = window.obtenerBadgeRenta(estadoCalc);
  } else {
    badgeHtml = `<span class="badge" style="background:rgba(16,185,129,0.15);color:#10b981;font-weight:600;">${estadoCalc}</span>`;
  }

  if (titleEl) titleEl.innerHTML = `Contrato: <span style="font-family:var(--font-mono, monospace); font-weight:800; color:var(--accent);">${r.folio || 'REN-0000'}</span> ${badgeHtml}`;
  if (subEl) subEl.textContent = `Cliente: ${r.cliente || 'Empresa'} • Sitio: ${r.sitio || 'General'}`;

  const fIni = r.fecha_inicio ? r.fecha_inicio.substring(0, 10).split('-').reverse().join('/') : 'N/A';
  const fFin = r.fecha_fin_estimada ? r.fecha_fin_estimada.substring(0, 10).split('-').reverse().join('/') : 'Indefinida';
  const fDev = r.fecha_devolucion_real ? r.fecha_devolucion_real.substring(0, 10).split('-').reverse().join('/') : '-';

  let horasUso = 0;
  if (r.horometro_final != null) {
    horasUso = Math.max(0, Number(r.horometro_final) - Number(r.horometro_inicial || 0));
  }
  const horasExcedentes = (r.limite_horas_mes && horasUso > r.limite_horas_mes) ? (horasUso - r.limite_horas_mes) : 0;
  const cargoExcedente = horasExcedentes * (Number(r.costo_hora_excedente) || 0);

  if (bodyEl) {
    bodyEl.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:1.25rem;">
        
        <!-- Grid Superior -->
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap:1rem;">
          
          <!-- Card Equipo -->
          <div style="background:var(--bg-primary); border:1px solid var(--border); border-radius:8px; padding:1rem;">
            <h4 style="margin:0 0 0.75rem 0; font-size:0.85rem; color:var(--accent); display:flex; align-items:center; gap:0.4rem; text-transform:uppercase; letter-spacing:0.5px;">
              <i data-lucide="settings-2" style="width:15px; height:15px;"></i> Equipo en Arrendamiento
            </h4>
            <div style="font-size:0.85rem; line-height:1.7;">
              <div><strong>Equipo:</strong> ${r.equipo || 'Maquinaria'}</div>
              <div><strong>No. de Serie:</strong> <span style="font-family:var(--font-mono, monospace); font-weight:600;">${r.serie || 'S/N'}</span></div>
              <div><strong>Frente / Sitio:</strong> ${r.sitio || 'General'}</div>
              <div><strong>Horómetro Inicial:</strong> ${r.horometro_inicial || 0} hrs</div>
              ${r.horometro_final != null ? `<div><strong>Horómetro Final:</strong> ${r.horometro_final} hrs</div>` : ''}
              ${r.horometro_final != null ? `<div style="color:#10b981; font-weight:700;"><strong>Horas Utilizadas:</strong> ${horasUso.toFixed(1)} hrs</div>` : ''}
            </div>
          </div>

          <!-- Card Económica -->
          <div style="background:var(--bg-primary); border:1px solid var(--border); border-radius:8px; padding:1rem;">
            <h4 style="margin:0 0 0.75rem 0; font-size:0.85rem; color:var(--accent); display:flex; align-items:center; gap:0.4rem; text-transform:uppercase; letter-spacing:0.5px;">
              <i data-lucide="dollar-sign" style="width:15px; height:15px;"></i> Condiciones Comerciales
            </h4>
            <div style="font-size:0.85rem; line-height:1.7;">
              <div><strong>Tarifa Pactada:</strong> <span style="color:#10b981; font-weight:700;">$${Number(r.monto_renta || 0).toLocaleString('es-MX', { minimumFractionDigits: 2 })} MXN</span> (${r.tarifa_tipo || 'mensual'})</div>
              ${r.deposito_garantia ? `<div><strong>Depósito en Garantía:</strong> $${Number(r.deposito_garantia).toLocaleString('es-MX', { minimumFractionDigits: 2 })}</div>` : ''}
              <div><strong>Límite de Uso:</strong> ${r.limite_horas_mes || 200} hrs/${r.tarifa_tipo || 'mes'}</div>
              ${r.costo_hora_excedente ? `<div><strong>Costo por Hora Extra:</strong> $${Number(r.costo_hora_excedente).toLocaleString('es-MX', { minimumFractionDigits: 2 })}/hr</div>` : ''}
              ${horasExcedentes > 0 ? `<div style="color:#ef4444; font-weight:700;"><strong>Excedente (${horasExcedentes.toFixed(1)} hrs):</strong> $${cargoExcedente.toLocaleString('es-MX', { minimumFractionDigits: 2 })}</div>` : ''}
            </div>
          </div>

          <!-- Card Periodo -->
          <div style="background:var(--bg-primary); border:1px solid var(--border); border-radius:8px; padding:1rem;">
            <h4 style="margin:0 0 0.75rem 0; font-size:0.85rem; color:var(--accent); display:flex; align-items:center; gap:0.4rem; text-transform:uppercase; letter-spacing:0.5px;">
              <i data-lucide="calendar" style="width:15px; height:15px;"></i> Vigencia del Contrato
            </h4>
            <div style="font-size:0.85rem; line-height:1.7;">
              <div><strong>Fecha de Entrega:</strong> ${fIni}</div>
              <div><strong>Fecha Fin Estimada:</strong> ${fFin}</div>
              <div><strong>Fecha Devolución Real:</strong> ${fDev}</div>
              <div><strong>Asesor Comercial:</strong> ${r.asesor_comercial || 'Eurorep'}</div>
            </div>
          </div>

        </div>

        <!-- Checklists de Entrega y Devolución -->
        <div style="background:var(--bg-primary); border:1px solid var(--border); border-radius:8px; padding:1rem;">
          <h4 style="margin:0 0 0.75rem 0; font-size:0.85rem; color:var(--accent); display:flex; align-items:center; gap:0.4rem; text-transform:uppercase; letter-spacing:0.5px;">
            <i data-lucide="clipboard-check" style="width:15px; height:15px;"></i> Checklist de Inspección Física
          </h4>
          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap:1rem; font-size:0.85rem;">
            <div style="border-right:1px solid var(--border); padding-right:0.75rem;">
              <strong style="color:var(--text-primary); display:block; margin-bottom:0.35rem;"><i data-lucide="truck" style="width:13px;height:13px;display:inline-block;vertical-align:middle;"></i> Entrega Inicial (Check-in):</strong>
              <div><strong>Condición Física:</strong> ${r.checklist_entrega?.condicion || 'Excelente'}</div>
              <div><strong>Nivel de Combustible:</strong> ${r.checklist_entrega?.combustible || '100%'}</div>
              <div><strong>Accesorios Entregados:</strong> ${r.checklist_entrega?.accesorios || 'Estándar'}</div>
              <div><strong>Responsable de Entrega:</strong> ${r.checklist_entrega?.responsable || r.asesor_comercial || 'Eurorep'}</div>
            </div>
            <div>
              <strong style="color:var(--text-primary); display:block; margin-bottom:0.35rem;"><i data-lucide="check-square" style="width:13px;height:13px;display:inline-block;vertical-align:middle;"></i> Recepción / Retorno (Check-out):</strong>
              ${r.checklist_devolucion ? `
                <div><strong>Condición Final:</strong> ${r.checklist_devolucion.condicion || 'Buen estado'}</div>
                <div><strong>Combustible de Retorno:</strong> ${r.checklist_devolucion.combustible || 'N/A'}</div>
                <div><strong>Daños o Faltantes:</strong> ${r.checklist_devolucion.danos || 'Ninguno'}</div>
                <div><strong>Recibido por:</strong> ${r.checklist_devolucion.recibido_por || 'Eurorep'}</div>
              ` : '<div style="color:var(--text-muted); font-style:italic;">Equipo actualmente operando en tus instalaciones.</div>'}
            </div>
          </div>
        </div>

        ${r.notas ? `
          <div style="background:rgba(232,130,12,0.06); border:1px dashed var(--accent); border-radius:8px; padding:0.75rem 1rem; font-size:0.85rem;">
            <strong style="color:var(--accent); display:block; margin-bottom:0.25rem;">Observaciones y Términos Específicos:</strong>
            <p style="margin:0; color:var(--text-secondary); white-space:pre-wrap;">${r.notas}</p>
          </div>
        ` : ''}

      </div>
    `;
  }

  const eqEscaped = String(r.equipo || '').replace(/'/g, "\\'").replace(/"/g, '&quot;');
  const snEscaped = String(r.serie || '').replace(/'/g, "\\'").replace(/"/g, '&quot;');
  const sitEscaped = String(r.sitio || '').replace(/'/g, "\\'").replace(/"/g, '&quot;');

  if (actionsLeftEl) {
    actionsLeftEl.innerHTML = `
      <button class="btn-primary" onclick="solicitarSoporteParaRenta('${eqEscaped}', '${snEscaped}', '${sitEscaped}')" style="font-size:0.82rem; background:#f59e0b; border-color:#f59e0b;">
        <i data-lucide="alert-triangle"></i> Reportar Falla de este Equipo
      </button>
      <button class="btn-secondary" onclick="window.generarContratoRentaPDF ? window.generarContratoRentaPDF('${r.id}') : showToast('Generador de PDF no disponible', 'info')" style="font-size:0.82rem;">
        <i data-lucide="printer"></i> Descargar Contrato PDF
      </button>
    `;
  }

  abrirModal('modal-renta-detalle-cliente');
  safeCreateIcons();
}
window.verDetalleRentaCliente = verDetalleRentaCliente;

function solicitarSoporteParaRenta(equipo, serie, sitio) {
  cerrarModal('modal-renta-detalle-cliente');
  navegarA('tickets');

  setTimeout(() => {
    const asuntoEl = document.getElementById('t-asunto');
    const descEl = document.getElementById('t-descripcion');
    const prioEl = document.getElementById('t-prioridad');
    const catEl = document.getElementById('t-categoria');
    const sitioEl = document.getElementById('t-sitio');

    if (asuntoEl) asuntoEl.value = `Soporte en Equipo en Renta: ${equipo}`;
    if (prioEl) prioEl.value = 'Media';
    if (catEl) catEl.value = 'Correctivo';

    if (descEl) {
      descEl.value = `Solicito asistencia técnica para el equipo en renta:\n- Equipo: ${equipo}\n- No. de Serie: ${serie || 'S/N'}\n- Ubicación / Sitio: ${sitio || 'Ubicación General'}\n\nDescripción de la falla o requerimiento:\n`;
      descEl.focus();
    }

    if (sitioEl && sitio) {
      for (let i = 0; i < sitioEl.options.length; i++) {
        if (sitioEl.options[i].text.toLowerCase().includes(sitio.toLowerCase())) {
          sitioEl.selectedIndex = i;
          break;
        }
      }
    }

    showToast(`Formulario de ticket pre-cargado para: ${equipo}`, 'info');
  }, 150);
}
window.solicitarSoporteParaRenta = solicitarSoporteParaRenta;

function abrirModalSolicitarRenta() {
  const form = document.getElementById('form-solicitar-renta-cliente');
  if (form) form.reset();

  // Fecha de inicio sugerida: mañana
  const manana = new Date();
  manana.setDate(manana.getDate() + 1);
  const fIniInput = document.getElementById('sol-renta-fecha-inicio');
  if (fIniInput) fIniInput.value = manana.toISOString().substring(0, 10);

  // Poblar sitios del cliente
  const selectSitio = document.getElementById('sol-renta-sitio');
  if (selectSitio) {
    const allowedNames = getAllowedCompanyNames();
    const allowedIds = clientesDb
      .filter(c => allowedNames.includes(String(c.nombre || '').toLowerCase().trim()))
      .map(c => c.id);
    const clienteObj = nombreEmpresaLogged === 'todos' ? null : clientesDb.find(c => String(c.nombre || '').toLowerCase().trim() === nombreEmpresaLogged);

    const misSitios = sitiosDb.filter(s => {
      const sCli = String(s.cliente || '').toLowerCase().trim();
      if (nombreEmpresaLogged === 'todos') {
        return allowedNames.includes(sCli) || allowedIds.includes(s.cliente);
      }
      return sCli === nombreEmpresaLogged || (clienteObj && s.cliente === clienteObj.id);
    });

    selectSitio.innerHTML = '<option value="">-- Ubicación General / A convenir --</option>';
    misSitios.forEach(s => {
      const sNom = s.nombre || s.direccion || '';
      if (sNom) {
        selectSitio.innerHTML += `<option value="${sNom}">${sNom} (${s.direccion || 'Sin dirección'})</option>`;
      }
    });
  }

  abrirModal('modal-solicitar-renta-cliente');
  safeCreateIcons();
}
window.abrirModalSolicitarRenta = abrirModalSolicitarRenta;

async function solicitarNuevaRentaSubmit(event) {
  event.preventDefault();

  const tipoEquipo = document.getElementById('sol-renta-tipo-equipo')?.value.trim() || 'Equipo de Arrendamiento';
  const fechaInicio = document.getElementById('sol-renta-fecha-inicio')?.value || '';
  const duracion = document.getElementById('sol-renta-duracion')?.value || '1 mes';
  const sitio = document.getElementById('sol-renta-sitio')?.value || 'Ubicación General';
  const notas = document.getElementById('sol-renta-notas')?.value.trim() || '';

  const activeUser = (typeof simUser !== 'undefined' && simUser) ? simUser : (typeof currentSession !== 'undefined' ? currentSession : null);
  const clienteNombre = nombreEmpresaLogged && nombreEmpresaLogged !== 'todos' 
    ? nombreEmpresaLogged 
    : (activeUser ? (activeUser.empresa || activeUser.nombre) : 'Cliente');

  const folio = 'TKT-REN-' + Date.now().toString().slice(-5);
  const nuevoTicket = {
    id: 'ticket_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    folio: folio,
    cliente: clienteNombre,
    solicitante: activeUser ? activeUser.nombre : clienteNombre,
    email: activeUser ? activeUser.email : '',
    sitio: sitio,
    equipo: tipoEquipo,
    prioridad: 'Media',
    categoria: 'Rentas',
    asunto: `Solicitud de Renta: ${tipoEquipo}`,
    descripcion: `SOLICITUD DE COTIZACIÓN / ARRENDAMIENTO:\n- Equipo Requerido: ${tipoEquipo}\n- Fecha de Inicio Estimada: ${fechaInicio}\n- Duración Estimada: ${duracion}\n- Sitio de Operación: ${sitio}\n\nRequerimientos Adicionales:\n${notas || 'Sin comentarios adicionales.'}`,
    estado: 'Reportado',
    fechaCreacion: new Date().toISOString(),
    esPrueba: isTestModeActive(),
    origen: 'Portal Clientes - Módulo Rentas'
  };

  // Guardar localmente
  tickets.unshift(nuevoTicket);
  localStorage.setItem('sapi_tickets', JSON.stringify(tickets));

  // Push a Supabase
  if (window.supabaseClient && typeof window.pushToSupabase === 'function') {
    try {
      await window.pushToSupabase('tickets', nuevoTicket);
    } catch(err) {
      console.warn('[Rentas] Error enviando solicitud a Supabase:', err);
    }
  }

  cerrarModal('modal-solicitar-renta-cliente');
  showToast('¡Solicitud de renta enviada con éxito! Nuestro equipo comercial se comunicará contigo.', 'success');
  doRender();
}
window.solicitarNuevaRentaSubmit = solicitarNuevaRentaSubmit;

// Reportar falla rápido desde Dashboard
function abrirReportarFallaRapida() {
  navegarA('tickets');
}

// Reportar falla rápido en móvil (botón central del nav bar)
function abrirReportarFallaRapidaMobile(e) {
  e.preventDefault();
  navegarA('tickets');
}

// Reportar falla rápido vinculando máquina
function reportarFallaDeMaquina(id, modelo, serie, ubicacion) {
  navegarA('tickets');
  
  // Rellenar combos del formulario
  const comboEquipos = document.getElementById('t-equipo');
  const comboSitios = document.getElementById('t-sitio');
  
  if (comboEquipos) {
    // Buscar la opción correspondiente
    for (let i = 0; i < comboEquipos.options.length; i++) {
      const optVal = comboEquipos.options[i].value;
      if ((id && optVal.includes(`[${id}]`)) || (serie && optVal.includes(`(SN: ${serie})`))) {
        comboEquipos.value = optVal;
        onTicketEquipoChange(optVal);
        break;
      }
    }
  }

  if (comboSitios && ubicacion) {
    // Seleccionar sitio
    for (let i = 0; i < comboSitios.options.length; i++) {
      if (comboSitios.options[i].value === ubicacion) {
        comboSitios.value = ubicacion;
        break;
      }
    }
  }
}

// Modales interactivos
function abrirModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function cerrarModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.remove('open');
  document.body.style.overflow = '';
}

// Detalle del Ticket en Modal
function abrirDetalleTicketCliente(id) {
  const t = tickets.find(x => x.id === id);
  if (!t) return;

  const title = document.getElementById('modal-ticket-title');
  const body = document.getElementById('modal-ticket-body');
  
  if (title) title.textContent = `Ticket: ${t.folio || 'Detalle'}`;
  
  const est = String(t.estado || 'Abierto').toLowerCase().trim();
  const fechaFormat = safeFormatDate(t.fechaCreacion, { day:'numeric', month:'numeric', year:'numeric', hour:'2-digit', minute:'2-digit' }, 'N/A');
  
  // Calcular clases y textos detallados de la línea de tiempo de rastreo premium (5 etapas)
  const asignadoValDetail = String(t.asignado || '').trim().toLowerCase();
  const tieneTecnicoDetail = asignadoValDetail && asignadoValDetail !== 'sin asignar' && asignadoValDetail !== 'asignando...';
  
  const estLowerDetail = est.toLowerCase();
  const tieneTrabajoEnCursoDetail = tieneTecnicoDetail && (estLowerDetail === 'en proceso' || estLowerDetail === 'refacciones' || estLowerDetail === 'cotización' || estLowerDetail === 'cotizacion' || estLowerDetail === 'cerrado');
  const tieneCotizacionDetail = !!(t.cotizacionSAP || t.cotizacion_sap) || (estLowerDetail === 'cotización' || estLowerDetail === 'cotizacion' || estLowerDetail === 'cerrado');
  const cotAceptadaValDetail = String(t.cotAceptada || t.cot_aceptada || '').trim().toLowerCase();
  const tienePedidoDetail = !!(t.pedidoSAP || t.pedido_sap);
  const ordenesTicketDetail = ordenes.filter(o => o.soporte === t.id || o.soporte === t.folio);
  const tieneOrdenesDetail = ordenesTicketDetail.length > 0;
  const todasOrdenesCerradasDetail = !tieneOrdenesDetail || ordenesTicketDetail.every(o => o.estado && CLOSED_ORDER_STATUSES.includes(o.estado.toLowerCase()));
  const enServicioDetail = tieneOrdenesDetail && !todasOrdenesCerradasDetail;

  const esCerradoDetail = tieneOrdenesDetail ? todasOrdenesCerradasDetail : (estLowerDetail === 'cerrado');
  const esServicioDetail = (enServicioDetail || tienePedidoDetail) && !esCerradoDetail;

  let detailEstado = t.estado || 'Abierto';
  let detailEstClass = est;
  if (esCerradoDetail) {
    detailEstado = 'Cerrado';
    detailEstClass = 'cerrado';
  } else if (esServicioDetail) {
    detailEstado = 'Orden de Servicio';
    detailEstClass = 'programado';
  } else if (cotAceptadaValDetail === 'si') {
    detailEstado = 'En Proceso';
    detailEstClass = 'proceso';
  }

  const steps = [
    {
      title: 'Reportado',
      desc: 'Tu solicitud de servicio fue recibida por nuestro sistema.',
      time: safeFormatDate(t.fechaCreacion, { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' }, ''),
      status: 'completed'
    },
    {
      title: 'En Curso',
      desc: tieneTecnicoDetail ? `Técnico asignado: ${t.asignado}` : 'Asignando el técnico idóneo para tu equipo...',
      time: '',
      status: tieneTecnicoDetail ? 'completed' : 'active'
    },
    {
      title: 'Cotizado',
      desc: tieneCotizacionDetail ? (t.cotizacionSAP ? `Cotización disponible: ${t.cotizacionSAP} ($${Number(t.montoCotizacion || 0).toLocaleString('es-MX')} MXN)` : 'Cotización generada y en revisión.') : 'Pendiente de cotización.',
      time: '',
      status: tieneCotizacionDetail ? 'completed' : (tieneTecnicoDetail ? 'active' : 'pending')
    },
    {
      title: 'En Proceso',
      desc: (cotAceptadaValDetail === 'si') ? 'Cotización aprobada por el cliente. En proceso de asignación de Pedido SAP.' : 'Pendiente de aceptación de cotización.',
      time: '',
      status: (cotAceptadaValDetail === 'si') ? 'completed' : (tieneCotizacionDetail ? 'active' : 'pending')
    },
    {
      title: 'Orden de Servicio',
      desc: tienePedidoDetail ? (tieneOrdenesDetail ? 'Orden de servicio en ejecución por el técnico.' : 'Pedido SAP procesado. Programando técnico.') : 'Pendiente de asignación de Pedido SAP.',
      time: '',
      status: tienePedidoDetail ? 'completed' : (cotAceptadaValDetail === 'si' ? 'active' : 'pending')
    },
    {
      title: 'Cerrado',
      desc: esCerradoDetail ? 'Servicio finalizado y reporte firmado.' : 'Pendiente de cierre de servicio.',
      time: '',
      status: esCerradoDetail ? 'completed' : (esServicioDetail ? 'active' : 'pending')
    }
  ];

  // Asegurar herencia de estados anteriores en la cadena
  let activeFoundState = null; // can be 'completed', 'active', or null
  for (let i = steps.length - 1; i >= 0; i--) {
    if (activeFoundState === 'completed' || activeFoundState === 'active') {
      steps[i].status = 'completed';
    }
    
    if (steps[i].status === 'completed') {
      activeFoundState = 'completed';
    } else if (steps[i].status === 'active' && activeFoundState !== 'completed') {
      activeFoundState = 'active';
    }
  }

  const trackerHtml = `
    <div class="service-tracker">
      ${steps.map(s => `
        <div class="tracker-step ${s.status}">
          <div class="tracker-icon-container">
            <div class="tracker-icon"></div>
          </div>
          <div class="tracker-info">
            <div class="tracker-title">
              ${s.title}
              ${s.time ? `<span class="tracker-time">${s.time}</span>` : ''}
            </div>
            <div class="tracker-desc">${s.desc}</div>
          </div>
        </div>
      `).join('')}
    </div>
  `;

  let cotizacionHtml = '';
  // Si tiene cotización y el estado es Cotización/Cerrado, mostrar detalles
  if (t.cotizacionSAP) {
    let statusText = 'Pendiente de Aceptación';
    let statusStyle = 'color:var(--orange);';
    let actionGroupHtml = '';
    
    const cotAceptadaClean = String(t.cotAceptada || '').toLowerCase().trim();
    
    if (cotAceptadaClean === 'si') {
      statusText = '<i data-lucide="check-circle" style="width:14px; height:14px; vertical-align:middle; display:inline-block; margin-right:4px;"></i> Aprobada';
      statusStyle = 'color:var(--green);';
    } else if (cotAceptadaClean === 'no') {
      statusText = '<i data-lucide="x-circle" style="width:14px; height:14px; vertical-align:middle; display:inline-block; margin-right:4px;"></i> Rechazada';
      statusStyle = 'color:var(--red);';
      if (t.motivoRechazo) {
        statusText += `
          <div style="grid-column: span 2; margin-top: 0.5rem; font-size:0.8rem; color:var(--text-secondary); background:rgba(239, 68, 68, 0.05); padding:0.5rem; border-radius:6px; border:1px solid rgba(239, 68, 68, 0.15); font-weight:normal; text-transform:none;">
            <strong>Motivo del rechazo:</strong> ${t.motivoRechazo}
          </div>
        `;
      }
    } else {
      // Mostrar botones de aceptación/rechazo
      actionGroupHtml = `
        <!-- Cotización Actions -->
        <div id="cotizacion-actions-group" style="display:flex; gap:0.5rem; margin-top:1rem; border-top:1px solid rgba(255,255,255,0.06); padding-top:1rem;">
          <button type="button" class="btn-primary" style="flex:1; justify-content:center; padding:0.5rem; font-size:0.8rem;" onclick="window.mostrarFormAceptacionCotizacion()">
            <i data-lucide="check-circle" style="width:14px; height:14px; vertical-align:middle; margin-right:4px;"></i> Aceptar Cotización
          </button>
          <button type="button" class="btn-secondary" style="flex:1; justify-content:center; padding:0.5rem; font-size:0.8rem; border-color:var(--red); color:var(--red); background:rgba(239, 68, 68, 0.05);" onclick="mostrarFormRechazoCotizacion()">
            <i data-lucide="x-circle" style="width:14px; height:14px; vertical-align:middle; margin-right:4px;"></i> Rechazar
          </button>
        </div>
        
        <!-- Aceptación Form (Hidden by default) -->
        <div id="aceptacion-cotizacion-form" style="display:none; flex-direction:column; gap:0.6rem; margin-top:1rem; border-top:1px solid rgba(255,255,255,0.06); padding-top:1rem; text-align:left;">
          <label style="font-size:0.8rem; font-weight:600; color:var(--green);">Subir Orden de Compra (PDF, Opcional):</label>
          <div style="display:flex; align-items:center; gap:0.5rem; margin-bottom:0.25rem;">
            <input type="file" id="cot-pdf-pedido-input" accept=".pdf" style="display:none;" onchange="window.handleCotPdfPedidoSelected(this)" />
            <button type="button" class="btn-secondary" style="font-size:0.75rem; padding:0.35rem 0.7rem; cursor:pointer; display:inline-flex; align-items:center; gap:0.25rem;" onclick="document.getElementById('cot-pdf-pedido-input').click()">
              <i data-lucide="upload" style="width:13px; height:13px;"></i> Seleccionar PDF
            </button>
            <span id="cot-pdf-pedido-filename" style="font-size:0.75rem; color:var(--text-muted); font-style:italic; text-overflow:ellipsis; overflow:hidden; white-space:nowrap; max-width:200px;">Ningún archivo seleccionado</span>
          </div>
          <div style="display:flex; gap:0.5rem; margin-top:0.25rem;">
            <button type="button" class="btn-primary" style="flex:1; justify-content:center; padding:0.4rem; background:var(--green); border-color:var(--green); font-size:0.8rem; display:inline-flex; align-items:center; gap:0.25rem;" onclick="window.responderCotizacionConPedidoCliente('${t.id}')">
              <i data-lucide="check-circle" style="width:13px; height:13px;"></i> Confirmar y Aceptar
            </button>
            <button type="button" class="btn-secondary" style="padding:0.4rem; font-size:0.8rem;" onclick="window.ocultarFormAceptacionCotizacion()">
              Cancelar
            </button>
          </div>
        </div>
        
        <!-- Rechazo Form (Hidden by default) -->
        <div id="rechazo-cotizacion-form" style="display:none; flex-direction:column; gap:0.5rem; margin-top:1rem; border-top:1px solid rgba(255,255,255,0.06); padding-top:1rem; text-align:left;">
          <label style="font-size:0.8rem; font-weight:600; color:var(--red);">Motivo del Rechazo:</label>
          <textarea id="cot-motivo-rechazo-input" placeholder="Indica el motivo del rechazo..." style="width:100%; min-height:60px; padding:0.5rem; border-radius:6px; border:1px solid var(--border); background:var(--bg-primary); color:var(--text-primary); font-size:0.8rem; resize:vertical; outline:none;"></textarea>
          <div style="display:flex; gap:0.5rem;">
            <button type="button" class="btn-primary" style="flex:1; justify-content:center; padding:0.4rem; background:var(--red); border-color:var(--red); font-size:0.8rem;" onclick="responderCotizacionCliente('${t.id}', 'no')">
              Confirmar Rechazo
            </button>
            <button type="button" class="btn-secondary" style="padding:0.4rem; font-size:0.8rem;" onclick="ocultarFormRechazoCotizacion()">
              Cancelar
            </button>
          </div>
        </div>
      `;
    }

    cotizacionHtml = `
      <div style="background:var(--accent-light); border:1px solid var(--accent); border-radius:var(--radius-md); padding:1rem; margin-top:1.5rem;">
        <h4 style="color:var(--accent); font-weight:700; font-size:0.95rem; margin-bottom:0.5rem;"><i data-lucide="file-text" style="width:16px; height:16px; vertical-align:middle; margin-right:4px;"></i> Cotización SAP Asociada</h4>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem; font-size:0.85rem; margin-bottom:0.75rem;">
          <span>No. Cotización: <strong>${t.cotizacionSAP}</strong></span>
          <span>Monto: <strong>$${Number(t.montoCotizacion || 0).toLocaleString('es-MX')} MXN</strong></span>
          <span style="grid-column: span 2;">Aceptada: <strong style="${statusStyle}">${statusText}</strong></span>
          ${t.pedidoSAP ? `<span>Pedido SAP: <strong>${t.pedidoSAP}</strong></span>` : ''}
        </div>
        
        <div style="display:flex; flex-direction:column; gap:0.75rem;">
          ${t.pdfCotizacion ? `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:1rem; padding:0.5rem; background:rgba(255,255,255,0.05); border-radius:6px; border:1px solid rgba(255,255,255,0.05);">
              <span style="font-size:0.8rem; font-weight:600;"><i data-lucide="file-text" style="width:14px; height:14px; vertical-align:middle; margin-right:4px; color:var(--accent);"></i> Archivo de Cotización</span>
              <div style="display:flex; gap:0.35rem;">
                <button type="button" class="btn-secondary" style="font-size:0.75rem; padding:0.35rem 0.6rem; display:inline-flex; align-items:center; gap:0.25rem; cursor:pointer;" onclick="visualizarTicketPdf('${t.id}', 'cotizacion')"><i data-lucide="eye" style="width:13px; height:13px;"></i> Ver</button>
                <button type="button" class="btn-primary" style="font-size:0.75rem; padding:0.35rem 0.6rem; display:inline-flex; align-items:center; gap:0.25rem; cursor:pointer;" onclick="descargarTicketPdf('${t.id}', 'cotizacion')"><i data-lucide="download" style="width:13px; height:13px;"></i> Descargar</button>
              </div>
            </div>
          ` : ''}
          ${t.pdfPedido ? `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:1rem; padding:0.5rem; background:rgba(255,255,255,0.05); border-radius:6px; border:1px solid rgba(255,255,255,0.05);">
              <span style="font-size:0.8rem; font-weight:600;"><i data-lucide="file-text" style="width:14px; height:14px; vertical-align:middle; margin-right:4px; color:var(--accent);"></i> Orden de Compra</span>
              <div style="display:flex; gap:0.35rem;">
                <button type="button" class="btn-secondary" style="font-size:0.75rem; padding:0.35rem 0.6rem; display:inline-flex; align-items:center; gap:0.25rem; cursor:pointer;" onclick="visualizarTicketPdf('${t.id}', 'pedido')"><i data-lucide="eye" style="width:13px; height:13px;"></i> Ver</button>
                <button type="button" class="btn-primary" style="font-size:0.75rem; padding:0.35rem 0.6rem; display:inline-flex; align-items:center; gap:0.25rem; cursor:pointer;" onclick="descargarTicketPdf('${t.id}', 'pedido')"><i data-lucide="download" style="width:13px; height:13px;"></i> Descargar</button>
              </div>
            </div>
          ` : ''}
        </div>
        ${actionGroupHtml}
      </div>
    `;
  }

  // Foto evidencia o documento si existe
  let photoHtml = '';
  const rawEvidencia = (t.pdfCotizacion && t.pdfCotizacion !== '__HAS_PDF__') 
    ? t.pdfCotizacion 
    : (t.foto || t.evidencia || t.pdf_cotizacion || '');
  const isPlaceholder = t.pdfCotizacion === '__HAS_PDF__';
  const hasNotesEvidence = (!rawEvidencia && !isPlaceholder && t.notas && String(t.notas).toLowerCase().includes('evidencia fotográfica'));

  if (rawEvidencia || isPlaceholder || hasNotesEvidence) {
    const isPdfFile = rawEvidencia && (rawEvidencia.startsWith('data:application/pdf') || rawEvidencia.toLowerCase().includes('.pdf'));

    if (isPdfFile) {
      photoHtml = `
        <div style="margin-top:1.5rem;" id="t-evidence-section-${t.id}">
          <h4 style="font-size:0.9rem; font-weight:600; color:var(--text-secondary); margin-bottom:0.5rem;">Documento de Evidencia</h4>
          <div style="padding:0.85rem 1rem; border-radius:var(--radius-md); border:1px solid var(--border); background:var(--bg-card); display:flex; align-items:center; justify-content:space-between; gap:1rem;">
            <div style="display:flex; align-items:center; gap:0.5rem; color:var(--text-primary); font-size:0.85rem; font-weight:600;">
              <i data-lucide="file-text" style="width:20px; height:20px; color:var(--accent);"></i>
              <span>Evidencia adjunta (PDF)</span>
            </div>
            <a href="${rawEvidencia}" target="_blank" download="Evidencia_Ticket_${t.folio || t.id}.pdf" class="btn-secondary" style="font-size:0.8rem; padding:0.4rem 0.8rem; display:inline-flex; align-items:center; gap:0.4rem; text-decoration:none;">
              <i data-lucide="download" style="width:14px; height:14px;"></i> Ver / Descargar PDF
            </a>
          </div>
        </div>
      `;
    } else {
      photoHtml = `
        <div style="margin-top:1.5rem;" id="t-evidence-section-${t.id}">
          <h4 style="font-size:0.9rem; font-weight:600; color:var(--text-secondary); margin-bottom:0.5rem;">Evidencia Fotográfica</h4>
          <div id="t-evidence-img-container-${t.id}" style="width:100%; max-height:280px; border-radius:var(--radius-md); overflow:hidden; border:1px solid var(--border); display:flex; align-items:center; justify-content:center; background:var(--bg-card); position:relative; min-height:60px; padding:0.5rem;">
            <img id="t-evidence-img-${t.id}" src="${rawEvidencia}" alt="Evidencia de Falla" style="max-width:100%; max-height:260px; object-fit:contain; border-radius:6px; display:${rawEvidencia ? 'block' : 'none'}; cursor:pointer;" onclick="window.previsualizarImagenCompleta(this.src, 'Evidencia del Ticket ${t.folio || ''}')" title="Clic para ampliar" onerror="this.style.display='none'; const sec = document.getElementById('t-evidence-section-${t.id}'); if(sec) sec.style.display='none';" />
            ${(isPlaceholder || hasNotesEvidence) ? `<span id="t-evidence-loading-${t.id}" style="font-size:0.8rem; color:var(--text-secondary); padding:0.5rem;"><i data-lucide="loader" class="rotating" style="width:14px; height:14px; vertical-align:middle; margin-right:4px; display:inline-block;"></i> Cargando evidencia...</span>` : ''}
          </div>
        </div>
      `;
    }
  }

  const listHtml = (t.comentariosClientes && t.comentariosClientes.length > 0)
    ? t.comentariosClientes.map(c => {
        const isMe = c.usuario !== 'Soporte' && c.usuario !== 'EuroRep' && !usuarios.some(u => u.nombre === c.usuario);
        const alignStyle = isMe
          ? 'align-self: flex-end; background: rgba(232, 130, 12, 0.08); border-left: 3px solid var(--accent);'
          : 'align-self: flex-start; background: var(--bg-card); border-left: 3px solid var(--border);';
        
        return `
          <div style="max-width: 85%; padding: 0.6rem 0.8rem; border-radius: 8px; box-shadow: var(--shadow-sm); ${alignStyle}">
            <div style="display: flex; justify-content: space-between; gap: 1rem; margin-bottom: 0.25rem; align-items: center;">
              <span style="font-weight: 700; font-size: 0.75rem; color: ${isMe ? 'var(--accent)' : 'var(--text-primary)'};">${c.usuario}</span>
              <span style="font-size: 0.65rem; color: var(--text-muted); font-family: monospace;">${formatFechaHoraAmigable(c.fecha)}</span>
            </div>
            <div style="font-size: 0.85rem; white-space: pre-wrap; color: var(--text-primary); line-height: 1.35; font-family: inherit;">${c.texto}</div>
          </div>
        `;
      }).join('')
    : `<div style="text-align: center; color: var(--text-muted); font-style: italic; font-size: 0.8rem; padding: 1.5rem 0;">No hay mensajes registrados.</div>`;

  const commentsHtml = `
    <div class="detalle-section" style="border-top:1px dashed var(--border); padding-top:1.25rem; margin-top:1.5rem; text-align: left;">
      <div class="detalle-section-title" style="display:flex; align-items:center; gap:0.5rem; text-transform: uppercase; font-size:0.9rem; font-weight:600; color:var(--text-secondary); margin-bottom:0.5rem;"><i data-lucide="message-square" style="width:16px;height:16px;"></i> Comentarios y Mensajes</div>
      
      <div class="chat-container" style="max-height: 200px; overflow-y: auto; padding: 0.75rem; background: var(--bg-hover); border: 1px solid var(--border); border-radius: 8px; margin-bottom: 1rem; display: flex; flex-direction: column; gap: 0.75rem; box-shadow: inset 0 2px 4px rgba(0,0,0,0.02);">
        ${listHtml}
      </div>

      <div class="chat-input-wrapper" style="display: flex; gap: 0.5rem; align-items: stretch;">
        <textarea id="chat-new-comment-externo" placeholder="Escribe un mensaje..." rows="2" style="flex: 1; resize: none; padding: 0.6rem; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); font-family: inherit; font-size: 0.85rem; outline: none; transition: border-color 0.2s;" onfocus="this.style.borderColor='var(--accent)'" onblur="this.style.borderColor='var(--border)'"></textarea>
        <button type="button" class="btn-primary" onclick="window.agregarComentarioExterno('${t.id}')" style="background: var(--accent); border-color: var(--accent); border-radius: 8px; padding: 0 1rem; display: flex; align-items: center; justify-content: center; gap: 0.35rem; cursor: pointer; font-weight: 600; font-size: 0.85rem; color: white;">
          <i data-lucide="send" style="width: 14px; height: 14px;"></i> Enviar
        </button>
      </div>
    </div>
  `;

  body.innerHTML = `
    ${trackerHtml}
    
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem; margin-bottom:1.5rem; font-size:0.9rem; border-top:1px solid var(--border); padding-top:1.5rem;">
      <div>
        <span style="color:var(--text-muted); font-size:0.75rem; display:block;">Asunto</span>
        <strong>${t.asunto || 'Sin Asunto'}</strong>
      </div>
      <div>
        <span style="color:var(--text-muted); font-size:0.75rem; display:block;">Estado</span>
        <span class="status-pill ${detailEstClass}">${detailEstado}</span>
      </div>
      <div>
        <span style="color:var(--text-muted); font-size:0.75rem; display:block;">Equipo</span>
        <span>${t.equipo || 'Genérico'}</span>
      </div>
      <div>
        <span style="color:var(--text-muted); font-size:0.75rem; display:block;">Horómetro</span>
        <span>${t.horometro ? `${t.horometro} h` : 'N/A'}</span>
      </div>
      <div>
        <span style="color:var(--text-muted); font-size:0.75rem; display:block;">Prioridad</span>
        <span>${t.prioridad || 'Media'}</span>
      </div>
      <div>
        <span style="color:var(--text-muted); font-size:0.75rem; display:block;">Fecha de Reporte</span>
        <span>${fechaFormat}</span>
      </div>
      <div style="grid-column: 1/-1;">
        <span style="color:var(--text-muted); font-size:0.75rem; display:block;">Ingeniero Asignado</span>
        <strong><i data-lucide="user" style="width:14px; height:14px; vertical-align:middle; margin-right:4px;"></i> ${t.asignado || 'Asignando...'}</strong>
      </div>
    </div>
    
    <div style="border-top:1px solid var(--border); padding-top:1rem;">
      <h4 style="font-size:0.9rem; font-weight:600; color:var(--text-secondary); margin-bottom:0.5rem;">Descripción del Reporte</h4>
      <p style="font-size:0.9rem; line-height:1.5; color:var(--text-primary); white-space:pre-wrap; background:var(--bg-primary); padding:1rem; border-radius:var(--radius-sm); border:1px solid var(--border);">${t.descripcion || 'Sin descripción detallada.'}</p>
    </div>

    ${photoHtml}
    ${cotizacionHtml}
    ${commentsHtml}
  `;

  abrirModal('modal-ticket');
  lucide.createIcons();

  if (t.pdfCotizacion === '__HAS_PDF__' || (!t.pdfCotizacion && t.notas && String(t.notas).toLowerCase().includes('evidencia fotográfica'))) {
    // Descargar evidencia fotográfica bajo demanda
    setTimeout(async () => {
      try {
        const { data, error } = await window.supabaseClient
          .from('tickets')
          .select('pdf_cotizacion')
          .eq('id', t.id)
          .single();
        
        if (error) throw error;
        
        const base64 = data ? data.pdf_cotizacion : null;
        const loaderEl = document.getElementById(`t-evidence-loading-${t.id}`);
        const img = document.getElementById(`t-evidence-img-${t.id}`);
        const sec = document.getElementById(`t-evidence-section-${t.id}`);

        if (base64) {
          t.pdfCotizacion = base64; // Guardar localmente
          const isPdf = base64.startsWith('data:application/pdf') || base64.toLowerCase().includes('.pdf');
          if (isPdf) {
            if (sec) {
              sec.innerHTML = `
                <h4 style="font-size:0.9rem; font-weight:600; color:var(--text-secondary); margin-bottom:0.5rem;">Documento de Evidencia</h4>
                <div style="padding:0.85rem 1rem; border-radius:var(--radius-md); border:1px solid var(--border); background:var(--bg-card); display:flex; align-items:center; justify-content:space-between; gap:1rem;">
                  <div style="display:flex; align-items:center; gap:0.5rem; color:var(--text-primary); font-size:0.85rem; font-weight:600;">
                    <i data-lucide="file-text" style="width:20px; height:20px; color:var(--accent);"></i>
                    <span>Evidencia adjunta (PDF)</span>
                  </div>
                  <a href="${base64}" target="_blank" download="Evidencia_Ticket_${t.folio || t.id}.pdf" class="btn-secondary" style="font-size:0.8rem; padding:0.4rem 0.8rem; display:inline-flex; align-items:center; gap:0.4rem; text-decoration:none;">
                    <i data-lucide="download" style="width:14px; height:14px;"></i> Ver / Descargar PDF
                  </a>
                </div>
              `;
              lucide.createIcons();
            }
          } else {
            if (img) {
              img.src = base64;
              img.style.display = 'block';
            }
            if (loaderEl) loaderEl.style.display = 'none';
          }
        } else {
          if (sec) sec.style.display = 'none';
        }
      } catch (err) {
        console.error('Error cargando evidencia fotográfica:', err);
        const sec = document.getElementById(`t-evidence-section-${t.id}`);
        if (sec) sec.style.display = 'none';
      }
    }, 50);
  }
}

// Descargar PDFs de cotización o pedidos desde tickets
async function descargarTicketPdf(ticketId, tipo) {
  if (window.descargarPdfOnDemand) {
    try {
      await window.descargarPdfOnDemand(ticketId, tipo);
    } catch(e) {
      showToast('Error al descargar el PDF.', 'error');
    }
  } else {
    showToast('Módulo de descarga no disponible.', 'error');
  }
}

// Visualizar PDFs de cotización o pedidos desde tickets
async function visualizarTicketPdf(ticketId, tipo) {
  if (window.visualizarPdfOnDemand) {
    try {
      await window.visualizarPdfOnDemand(ticketId, tipo);
    } catch(e) {
      showToast('Error al visualizar el PDF.', 'error');
    }
  } else {
    showToast('Módulo de visualización no disponible.', 'error');
  }
}

// Visualización de PDF bajo demanda en una pestaña nueva
window.visualizarPdfOnDemand = async function(ticketId, tipo) {
  const t = tickets.find(x => x.id === ticketId);
  if (!t) {
    showToast('Ticket no encontrado.', 'error');
    return;
  }

  const label = tipo === 'pedido' ? 'pdfPedido' : 'pdfCotizacion';
  const dbCol = tipo === 'pedido' ? 'pdf_pedido' : 'pdf_cotizacion';

  const showPdf = (base64Data) => {
    let base64Pure = base64Data;
    if (base64Data.startsWith('data:')) {
      base64Pure = base64Data.split(',')[1];
    }
    try {
      const byteCharacters = atob(base64Pure);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], { type: 'application/pdf' });
      const fileURL = URL.createObjectURL(blob);
      window.open(fileURL, '_blank');
    } catch (e) {
      console.error('Error al decodificar Base64:', e);
      window.open(base64Data, '_blank');
    }
  };

  const localVal = t[label];
  if (localVal && localVal.startsWith('data:')) {
    showPdf(localVal);
    return;
  }

  if (!window.supabaseClient) {
    showToast('No hay conexión con la base de datos para visualizar el PDF.', 'error');
    return;
  }

  showToast('Cargando archivo PDF...', 'info');

  try {
    const { data, error } = await window.supabaseClient
      .from('tickets')
      .select(dbCol)
      .eq('id', ticketId)
      .single();

    if (error) throw error;

    const dbVal = data ? data[dbCol] : null;
    if (!dbVal) {
      showToast('El archivo no está disponible en el servidor.', 'error');
      return;
    }

    showPdf(dbVal);
  } catch (err) {
    console.error('[PDF View] Error:', err);
    showToast('Error al cargar el archivo: ' + err.message, 'error');
  }
};

// Descarga de PDF bajo demanda desde Supabase
window.descargarPdfOnDemand = async function(ticketId, tipo) {
  const t = tickets.find(x => x.id === ticketId);
  if (!t) {
    showToast('Ticket no encontrado.', 'error');
    return;
  }

  const label = tipo === 'pedido' ? 'pdfPedido' : 'pdfCotizacion';
  const dbCol = tipo === 'pedido' ? 'pdf_pedido' : 'pdf_cotizacion';
  const folio = t.folio || 'ticket';

  const localVal = t[label];
  if (localVal && localVal.startsWith('data:')) {
    const link = document.createElement('a');
    link.href = localVal;
    link.download = `${tipo === 'pedido' ? 'Pedido' : 'Cotizacion'}_${folio}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return;
  }

  if (!window.supabaseClient) {
    showToast('No hay conexión con la base de datos para descargar el PDF.', 'error');
    return;
  }

  showToast('Descargando archivo PDF...', 'info');

  try {
    const { data, error } = await window.supabaseClient
      .from('tickets')
      .select(dbCol)
      .eq('id', ticketId)
      .single();

    if (error) throw error;

    const dbVal = data ? data[dbCol] : null;
    if (!dbVal) {
      showToast('El archivo no está disponible en el servidor.', 'error');
      return;
    }

    const link = document.createElement('a');
    link.href = dbVal;
    link.download = `${tipo === 'pedido' ? 'Pedido' : 'Cotizacion'}_${folio}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch (err) {
    console.error('[PDF Download] Error:', err);
    showToast('Error al descargar el archivo: ' + err.message, 'error');
  }
};

// Función para unificar y formatear la bitácora diaria (avances) del cliente
function renderBitacoraCliente(o) {
  let html = '';
  const items = [...(o.bitacora || [])];

  // Unificación inteligente reactiva con eventos de calendario locales
  try {
    const localEventos = JSON.parse(localStorage.getItem('sapi_calendario_eventos') || '[]');
    localEventos.forEach(ev => {
      if (ev.ordenId === o.id) {
        // Extraer fecha ISO simple (YYYY-MM-DD)
        const fISO = (ev.fechaInicio || ev.start || '').substring(0, 10);
        if (!fISO) return;

        // Extraer horas de entrada y salida
        let ent = '';
        let sal = '';
        try {
          if (ev.fechaInicio || ev.start) {
            const dI = new Date(ev.fechaInicio || ev.start);
            ent = `${String(dI.getUTCHours()).padStart(2, '0')}:${String(dI.getUTCMinutes()).padStart(2, '0')}`;
          }
          if (ev.fechaFin || ev.end) {
            const dF = new Date(ev.fechaFin || ev.end);
            sal = `${String(dF.getUTCHours()).padStart(2, '0')}:${String(dF.getUTCMinutes()).padStart(2, '0')}`;
          }
        } catch(e){}

        // Verificar si ya existe en la bitácora
        const existe = items.some(b => b.id === ev.id || (b.fecha === fISO && b.tecnico === ev.tecnicoNombre && b.entrada === ent));
        
        if (!existe) {
          items.push({
            id: ev.id,
            fecha: fISO,
            tecnico: ev.tecnicoNombre || 'Sin Asignar',
            nota: ev.descripcion || "Programado por supervisor. Pendiente de llenado por el técnico.",
            entrada: ent,
            salida: sal,
            realizado: false
          });
        }
      }
    });
  } catch(e){}

  // Separar pendientes de realizados
  const pendientes = items.filter(b => b.realizado === false || (b.nota && b.nota.includes('Programado por supervisor') && b.realizado !== true));
  const realizados = items.filter(b => b.realizado === true || (!pendientes.some(p => p.id === b.id)));

  // 1. Renderizar Visitas Programadas (Pendientes)
  if (pendientes.length > 0) {
    html += `
      <div style="margin-bottom:1.25rem; background:rgba(139, 92, 246, 0.03); border: 1px solid rgba(139, 92, 246, 0.15); border-radius:var(--radius-md); padding:1rem;">
        <h4 style="font-size:0.8rem; font-weight:700; color:#8b5cf6; text-transform:uppercase; margin-bottom:0.75rem; display:flex; align-items:center; gap:0.4rem; letter-spacing:0.5px; border-bottom:1px solid rgba(139, 92, 246, 0.15); padding-bottom:0.4rem; margin-top:0;">
          <i data-lucide="calendar" style="width:14px; height:14px;"></i> Visitas Programadas (Pendientes)
        </h4>
        <div style="display:flex; flex-direction:column; gap:0.75rem;">
    `;
    
    pendientes.forEach(b => {
      let horasHtml = '';
      if (b.entrada && b.salida) {
        horasHtml = `<span style="display:inline-flex; align-items:center; gap:0.25rem; background:rgba(139, 92, 246, 0.1); color:#8b5cf6; padding:0.15rem 0.45rem; border-radius:12px; font-size:0.68rem; font-weight:600;"><i data-lucide="clock" style="width:11px;height:11px;"></i> ${b.entrada} - ${b.salida}</span>`;
      }
      
      const fechaFormateada = safeFormatDate(b.fecha, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, b.fecha);
      const capitalizeFecha = fechaFormateada.charAt(0).toUpperCase() + fechaFormateada.slice(1);

      html += `
        <div style="background:var(--bg-primary); border: 1px solid var(--border); border-left: 4px solid #8b5cf6; border-radius:var(--radius-sm); padding:0.75rem 0.85rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.35rem; flex-wrap:wrap; gap:0.5rem;">
            <div style="display:flex; align-items:center; gap:0.4rem;">
              <div style="width:22px; height:22px; border-radius:50%; background:#8b5cf6; color:white; display:flex; align-items:center; justify-content:center; font-size:0.65rem; font-weight:bold;">
                ${(b.tecnico || 'T').charAt(0).toUpperCase()}
              </div>
              <div>
                <span style="font-size:0.8rem; font-weight:600; color:var(--text-primary);">${b.tecnico || 'Sin asignar'}</span>
                <div style="font-size:0.7rem; color:var(--text-muted);">${capitalizeFecha}</div>
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:0.4rem;">
              <span style="background:rgba(139, 92, 246, 0.1); color:#8b5cf6; border-radius:99px; padding:0.15rem 0.45rem; font-size:0.6rem; font-weight:700;">PROGRAMADO</span>
              ${horasHtml}
            </div>
          </div>
          <div style="font-size:0.78rem; color:var(--text-secondary); white-space:pre-wrap; padding-left:1.8rem; line-height:1.4; font-style:italic;">${b.nota}</div>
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
    <h4 style="font-size:0.82rem; font-weight:700; color:#10b981; text-transform:uppercase; margin-bottom:0.75rem; display:flex; align-items:center; gap:0.4rem; letter-spacing:0.5px; border-bottom:1px solid var(--border); padding-bottom:0.4rem; margin-top: 1rem;">
      <i data-lucide="clipboard-check" style="width:14px; height:14px;"></i> Bitácora de Trabajos Diarios
    </h4>
  `;

  if (realizados.length === 0) {
    html += '<p style="color:var(--text-muted); font-size:0.8rem; margin-bottom:1rem; text-align:center; padding:1.25rem; background:var(--bg-primary); border-radius:var(--radius-sm); border:1px dashed var(--border);">Aún no hay reportes de trabajo diarios registrados.</p>';
  } else {
    // Agrupar por día
    const agrupado = {};
    realizados.forEach(b => {
      let fechaDia = b.fecha;
      let fechaDObj = null;
      try {
        fechaDObj = new Date(b.fecha);
        if (!isNaN(fechaDObj)) {
          fechaDia = safeFormatDate(b.fecha, { year: 'numeric', month: '2-digit', day: '2-digit' });
        }
      } catch(e){}
      if (!agrupado[fechaDia]) agrupado[fechaDia] = { objDate: fechaDObj, entries: [] };
      agrupado[fechaDia].entries.push(b);
    });

    // Ordenar días del más reciente al más antiguo
    const diasSorted = Object.keys(agrupado).sort((a, b) => b.localeCompare(a));

    html += '<div style="display:flex; flex-direction:column; gap:1rem; margin-bottom:1.25rem;">';
    
    diasSorted.forEach(diaKey => {
      const diaData = agrupado[diaKey];
      const displayDia = safeFormatDate(diaKey, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, diaKey);
      const capitalizeDia = displayDia.charAt(0).toUpperCase() + displayDia.slice(1);

      // Ordenar entradas dentro del día (por hora de entrada si existe)
      diaData.entries.sort((a,b) => (a.entrada || '').localeCompare(b.entrada || ''));

      let entriesHtml = diaData.entries.map(b => {
        let horasHtml = '';
        let desvHtml = '';

        if (b.desviacion) {
          if (b.desviacion === 'Alineado') {
            desvHtml = `<span style="display:inline-flex; align-items:center; gap:0.2rem; background:rgba(16, 185, 129, 0.08); color:#10b981; padding:0.12rem 0.4rem; border-radius:12px; font-size:0.62rem; font-weight:600; border:1px solid rgba(16, 185, 129, 0.2); margin-left:0.35rem;" title="Programado original: ${b.programadoEntrada} a ${b.programadoSalida}"><i data-lucide="check-circle" style="width:10px;height:10px;"></i> Alineado</span>`;
          } else if (b.desviacion.startsWith('+')) {
            desvHtml = `<span style="display:inline-flex; align-items:center; gap:0.2rem; background:rgba(59, 130, 246, 0.08); color:#3b82f6; padding:0.12rem 0.4rem; border-radius:12px; font-size:0.62rem; font-weight:600; border:1px solid rgba(59, 130, 246, 0.2); margin-left:0.35rem;" title="Programado original: ${b.programadoEntrada} a ${b.programadoSalida}"><i data-lucide="trending-up" style="width:10px;height:10px;"></i> Desviación: ${b.desviacion}</span>`;
          } else {
            desvHtml = `<span style="display:inline-flex; align-items:center; gap:0.2rem; background:rgba(239, 68, 68, 0.08); color:#ef4444; padding:0.12rem 0.4rem; border-radius:12px; font-size:0.62rem; font-weight:600; border:1px solid rgba(239, 68, 68, 0.2); margin-left:0.35rem;" title="Programado original: ${b.programadoEntrada} a ${b.programadoSalida}"><i data-lucide="trending-down" style="width:10px;height:10px;"></i> Desviación: ${b.desviacion}</span>`;
          }
        }

        if (b.entrada && b.salida) {
          const [hE, mE] = b.entrada.split(':').map(Number);
          const [hS, mS] = b.salida.split(':').map(Number);
          let diff = (hS * 60 + mS) - (hE * 60 + mE);
          if (diff < 0) diff += 24 * 60;
          const hrs = Math.floor(diff / 60);
          const mns = diff % 60;
          const durStr = `${hrs}h ${mns > 0 ? mns + 'm' : ''}`.trim();
          horasHtml = `<span style="display:inline-flex; align-items:center; gap:0.25rem; background:rgba(16, 185, 129, 0.1); color:#10b981; padding:0.15rem 0.45rem; border-radius:12px; font-size:0.68rem; font-weight:600;"><i data-lucide="clock" style="width:11px;height:11px;"></i> ${b.entrada} - ${b.salida} (${durStr})</span>${desvHtml}`;
        } else if (b.entrada || b.salida) {
          horasHtml = `<span style="font-size:0.68rem; color:var(--text-muted);"><i data-lucide="clock" style="width:11px;height:11px;vertical-align:middle;"></i> ${b.entrada || '--:--'} a ${b.salida || '--:--'}</span>${desvHtml}`;
        }

        return `
          <div style="background:var(--bg-primary); border-left: 3px solid #10b981; border-radius:var(--radius-xs); padding:0.65rem 0.85rem; margin-top:0.5rem; border: 1px solid var(--border); border-left-width: 3px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.35rem; flex-wrap:wrap; gap:0.5rem;">
              <div style="display:flex; align-items:center; gap:0.4rem;">
                <div style="width:20px; height:20px; border-radius:50%; background:#10b981; color:white; display:flex; align-items:center; justify-content:center; font-size:0.62rem; font-weight:bold;">
                  ${(b.tecnico || 'U').charAt(0).toUpperCase()}
                </div>
                <span style="font-size:0.78rem; font-weight:600; color:var(--text-primary);">${b.tecnico || 'Técnico'}</span>
              </div>
              <div style="display:flex; align-items:center; gap:0.4rem;">
                <span style="background:rgba(16, 185, 129, 0.1); color:#10b981; border-radius:99px; padding:0.12rem 0.4rem; font-size:0.6rem; font-weight:700;">REPORTADO</span>
                ${horasHtml}
              </div>
            </div>
            <div style="font-size:0.78rem; color:var(--text-secondary); white-space:pre-wrap; padding-left:1.6rem; line-height:1.4;">${b.nota || 'Sin comentarios registrados.'}</div>
          </div>
        `;
      }).join('');

      html += `
        <div style="background:var(--bg-hover); border:1px solid var(--border); border-radius:var(--radius-md); padding:0.85rem; margin-bottom: 0.5rem;">
          <div style="font-size:0.8rem; font-weight:700; color:var(--text-secondary); display:flex; align-items:center; gap:0.35rem; border-bottom:1px dashed var(--border); padding-bottom:0.45rem; margin-bottom:0.25rem;">
            <i data-lucide="calendar-days" style="width:14px; height:14px; color:var(--accent);"></i> ${capitalizeDia}
          </div>
          ${entriesHtml}
        </div>
      `;
    });

    html += '</div>';
  }

  return html;
}

// Detalle de la Orden de Servicio en Modal
function abrirDetalleOrdenCliente(id) {
  const o = ordenes.find(x => x.id === id);
  if (!o) return;

  const title = document.getElementById('modal-order-title');
  const body = document.getElementById('modal-order-body');
  const btnDownload = document.getElementById('btn-download-pdf');
  
  if (title) title.textContent = `Orden de Servicio: ${o.folio || 'Detalle'}`;
  
  const programado = (o.bitacora || [])
    .filter(b => b.realizado === false || !b.realizado)
    .sort((a, b) => new Date(`${a.fecha}T${a.entrada || '00:00'}`) - new Date(`${b.fecha}T${b.entrada || '00:00'}`))[0];

  let est = String(o.estado || 'Pendiente').toLowerCase().trim();
  let estadoText = o.estado || 'Pendiente';
  
  if (programado && (est === 'pendiente' || est === 'abierto')) {
    est = 'programado';
    estadoText = 'Programado';
  }

  const fechaFormat = safeFormatDate(o.fecha, { day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' }, 'N/A');
  const fechaFinFormat = safeFormatDate(o.fechaFin, { day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' }, 'En Proceso');

  // Sincronizar el botón de descargar PDF si la orden contiene evidencias/firmas
  const btnView = document.getElementById('btn-view-pdf');
  const tieneEvidenciasFotos = !!(o.evidencias && (o.evidencias.fotoInicio || o.evidencias.fotoFin || (Array.isArray(o.evidencias.adicionales) && o.evidencias.adicionales.length > 0)));
  const tieneReporte = !!(o.firma_cliente_base64 || o.firma_tecnico_base64 || o.evidenciaBase64 || tieneEvidenciasFotos || o.estado === 'Completado' || o.estado === 'Cerrado' || o.estado === 'Cerrada' || (o.bitacora && o.bitacora.length > 0));
  if (btnDownload) {
    if (tieneReporte) {
      btnDownload.style.display = 'inline-flex';
      btnDownload.onclick = (e) => abrirReportePdfCliente(e, o.id, false);
    } else {
      btnDownload.style.display = 'none';
    }
  }
  if (btnView) {
    if (tieneReporte) {
      btnView.style.display = 'inline-flex';
      btnView.onclick = (e) => abrirReportePdfCliente(e, o.id, true);
    } else {
      btnView.style.display = 'none';
    }
  }

  // Actividades completadas (si existen)
  let actividadesHtml = '<span style="color:var(--text-muted); font-size:0.85rem;">En proceso de llenado por el técnico.</span>';
  const tieneReporteTecnico = !!(o.falla || o.trabajos || o.dictamen || o.condiciones || o.observaciones || o.pendientes || o.horometro);
  if (tieneReporteTecnico) {
    actividadesHtml = `
      <div style="background:var(--bg-primary); border:1px solid var(--border); border-radius:var(--radius-md); padding:1rem; font-size:0.85rem; line-height:1.5; display:flex; flex-direction:column; gap:0.75rem;">
        ${o.horometro ? `<div><strong>Horómetro registrado:</strong> <strong>${Number(o.horometro).toLocaleString()} h</strong></div>` : ''}
        ${o.falla ? `<div><strong>Síntoma / Falla Reportada:</strong><br><span style="color:var(--text-secondary);">${o.falla.replace(/\n/g, '<br>')}</span></div>` : ''}
        ${o.trabajos ? `<div><strong>Trabajos Realizados:</strong><br><span style="color:var(--text-secondary);">${o.trabajos.replace(/\n/g, '<br>')}</span></div>` : ''}
        ${o.dictamen ? `<div><strong>Dictamen Técnico:</strong><br><span style="color:var(--text-secondary);">${o.dictamen.replace(/\n/g, '<br>')}</span></div>` : ''}
        ${o.condiciones ? `<div><strong>Condiciones del Equipo:</strong><br><span style="color:var(--text-secondary);">${o.condiciones.replace(/\n/g, '<br>')}</span></div>` : ''}
        ${o.observaciones ? `<div><strong>Observaciones adicionales:</strong><br><span style="color:var(--text-secondary);">${o.observaciones.replace(/\n/g, '<br>')}</span></div>` : ''}
        ${o.pendientes ? `<div><strong>Trabajos Pendientes / Recomendaciones:</strong><br><span style="color:var(--text-secondary);">${o.pendientes.replace(/\n/g, '<br>')}</span></div>` : ''}
      </div>
    `;
  }

  // Bitácora Diaria / Avances
  const bitacoraHtml = renderBitacoraCliente(o);

  // Registro de Jornadas semanales (dias)
  let diasHtml = '';
  if (o.dias) {
    const DIAS_KEYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
    const DIAS_LABELS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    const activeDays = DIAS_KEYS.filter(dia => o.dias[dia] && o.dias[dia].fecha);
    
    if (activeDays.length > 0) {
      diasHtml = `
        <div style="border-top:1px solid var(--border); padding-top:1.25rem; margin-top:1.25rem;">
          <h4 style="font-size:0.9rem; font-weight:700; color:var(--text-secondary); margin-bottom:0.75rem;"><i data-lucide="clock" style="width:16px; height:16px; vertical-align:middle; margin-right:4px; color:var(--accent);"></i> Jornadas de Trabajo</h4>
          <div style="background:var(--bg-primary); border:1px solid var(--border); border-radius:var(--radius-sm); overflow:hidden;">
            <table style="width:100%; border-collapse:collapse; font-size:0.75rem; text-align:left;">
              <thead>
                <tr style="background:var(--bg-hover); border-bottom:1px solid var(--border); color:var(--text-secondary);">
                  <th style="padding:0.4rem 0.6rem;">Día</th>
                  <th style="padding:0.4rem 0.6rem;">Fecha</th>
                  <th style="padding:0.4rem 0.6rem;">Entrada</th>
                  <th style="padding:0.4rem 0.6rem;">Salida</th>
                  <th style="padding:0.4rem 0.6rem; text-align:right;">Normales</th>
                  <th style="padding:0.4rem 0.6rem; text-align:right;">Extras</th>
                </tr>
              </thead>
              <tbody>
                ${DIAS_KEYS.map((dia, idx) => {
                  const d = o.dias[dia];
                  if (!d || !d.fecha) return '';
                  return `
                    <tr style="border-bottom:1px dashed var(--border);">
                      <td style="padding:0.4rem 0.6rem; font-weight:600;">${DIAS_LABELS[idx]}</td>
                      <td style="padding:0.4rem 0.6rem;">${d.fecha}</td>
                      <td style="padding:0.4rem 0.6rem;">${d.entrada || '—'}</td>
                      <td style="padding:0.4rem 0.6rem;">${d.salida || '—'}</td>
                      <td style="padding:0.4rem 0.6rem; text-align:right;">${d.normales || 0} h</td>
                      <td style="padding:0.4rem 0.6rem; text-align:right;">${d.extras || 0} h</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }
  }

  // Refacciones Necesarias / Utilizadas
  let refaccionesHtml = '';
  const tieneUtilizadas = o.ref_utilizadas && o.ref_utilizadas.length > 0;
  const tieneNecesarias = o.ref_necesarias && o.ref_necesarias.length > 0;
  if (tieneUtilizadas || tieneNecesarias) {
    refaccionesHtml = `
      <div style="border-top:1px solid var(--border); padding-top:1.25rem; margin-top:1.25rem;">
        <h4 style="font-size:0.9rem; font-weight:700; color:var(--text-secondary); margin-bottom:0.75rem;"><i data-lucide="package" style="width:16px; height:16px; vertical-align:middle; margin-right:4px; color:var(--accent);"></i> Refacciones y Materiales</h4>
        <div style="display:grid; grid-template-columns: ${tieneUtilizadas && tieneNecesarias ? '1fr 1fr' : '1fr'}; gap:1rem;">
          ${tieneUtilizadas ? `
            <div>
              <div style="font-size:0.8rem; font-weight:600; color:var(--green); margin-bottom:0.35rem;">Utilizadas en Servicio</div>
              <div style="background:var(--bg-primary); border:1px solid var(--border); border-radius:var(--radius-sm); overflow:hidden;">
                <table style="width:100%; border-collapse:collapse; font-size:0.75rem; text-align:left;">
                  <thead>
                    <tr style="background:var(--bg-hover); border-bottom:1px solid var(--border); color:var(--text-secondary);">
                      <th style="padding:0.4rem 0.6rem;">Refacción</th>
                      <th style="padding:0.4rem 0.6rem;">Cant.</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${o.ref_utilizadas.map(r => `
                      <tr style="border-bottom:1px dashed var(--border);">
                        <td style="padding:0.4rem 0.6rem;"><strong>${r.clave || ''}</strong><br><span style="color:var(--text-muted); font-size:0.7rem;">${r.descripcion || ''}</span></td>
                        <td style="padding:0.4rem 0.6rem; font-weight:600;">${r.cantidad || 1}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ''}
          
          ${tieneNecesarias ? `
            <div>
              <div style="font-size:0.8rem; font-weight:600; color:var(--orange); margin-bottom:0.35rem;">Recomendadas / Necesarias</div>
              <div style="background:var(--bg-primary); border:1px solid var(--border); border-radius:var(--radius-sm); overflow:hidden;">
                <table style="width:100%; border-collapse:collapse; font-size:0.75rem; text-align:left;">
                  <thead>
                    <tr style="background:var(--bg-hover); border-bottom:1px solid var(--border); color:var(--text-secondary);">
                      <th style="padding:0.4rem 0.6rem;">Refacción</th>
                      <th style="padding:0.4rem 0.6rem;">Cant.</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${o.ref_necesarias.map(r => `
                      <tr style="border-bottom:1px dashed var(--border);">
                        <td style="padding:0.4rem 0.6rem;"><strong>${r.clave || ''}</strong><br><span style="color:var(--text-muted); font-size:0.7rem;">${r.descripcion || ''}</span></td>
                        <td style="padding:0.4rem 0.6rem; font-weight:600;">${r.cantidad || 1}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  // Evidencias Fotográficas
  let fotosHtml = '';
  let ev = o.evidencias || {};
  if (typeof ev === 'string') {
    try { ev = JSON.parse(ev); } catch(e) { ev = {}; }
  }
  const adicionales = Array.isArray(ev.adicionales) ? ev.adicionales : (ev.adicionales ? Object.values(ev.adicionales) : []);
  const tieneFotos = !!(ev.fotoInicio || ev.fotoFin || adicionales.length > 0 || o.evidenciaBase64);
  if (tieneFotos) {
    const todasLasFotos = [];
    if (ev.fotoInicio) todasLasFotos.push({ label: 'Entrada / Inicio', url: ev.fotoInicio });
    if (ev.fotoFin) todasLasFotos.push({ label: 'Salida / Fin', url: ev.fotoFin });
    adicionales.forEach((f, idx) => {
      if (f) todasLasFotos.push({ label: `Adicional ${idx + 1}`, url: f });
    });
    if (todasLasFotos.length === 0 && o.evidenciaBase64) {
      todasLasFotos.push({ label: 'Evidencia Principal', url: o.evidenciaBase64 });
    }

    fotosHtml = `
      <div style="border-top:1px solid var(--border); padding-top:1.25rem; margin-top:1.25rem;">
        <h4 style="font-size:0.9rem; font-weight:700; color:var(--text-secondary); margin-bottom:0.75rem;"><i data-lucide="image" style="width:16px; height:16px; vertical-align:middle; margin-right:4px; color:var(--accent);"></i> Evidencia Fotográfica</h4>
        <div style="display:flex; gap:0.75rem; overflow-x:auto; padding-bottom:0.5rem; scrollbar-width:thin;">
          ${todasLasFotos.map(f => `
            <div style="flex: 0 0 140px; background:var(--bg-primary); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.25rem; text-align:center;">
              <div style="width:100%; height:90px; border-radius:var(--radius-xs); overflow:hidden; background:black; position:relative; cursor:pointer;" onclick="window.previsualizarImagenCompleta('${f.url}', '${f.label}')" title="Clic para ampliar">
                <img src="${f.url}" alt="${f.label}" style="width:100%; height:100%; object-fit:cover; transition:transform 0.2s;" onmouseover="this.style.transform='scale(1.08)'" onmouseout="this.style.transform='scale(1)'"/>
              </div>
              <span style="font-size:0.7rem; font-weight:600; color:var(--text-secondary); display:block; margin-top:0.35rem;">${f.label}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  // Firmas de Conformidad
  let firmasHtml = '';
  const tieneTecnicoFirma = !!o.firma_tecnico_base64;
  const tieneClienteFirma = !!o.firma_cliente_base64;
  if (tieneTecnicoFirma || tieneClienteFirma) {
    firmasHtml = `
      <div style="border-top:1px solid var(--border); padding-top:1.25rem; margin-top:1.25rem;">
        <h4 style="font-size:0.9rem; font-weight:700; color:var(--text-secondary); margin-bottom:0.75rem;"><i data-lucide="pen-tool" style="width:16px; height:16px; vertical-align:middle; margin-right:4px; color:var(--accent);"></i> Firmas de Conformidad</h4>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:1rem;">
          ${tieneTecnicoFirma ? `
            <div style="background:var(--bg-primary); border:1px solid var(--border); border-radius:var(--radius-md); padding:0.75rem; text-align:center;">
              <span style="font-size:0.7rem; color:var(--text-muted); font-weight:600; text-transform:uppercase; display:block; margin-bottom:0.5rem;">Firma Técnico</span>
              <div style="background:white; border-radius:var(--radius-sm); padding:0.5rem; display:inline-block; width:100%; max-width:180px;">
                <img src="${o.firma_tecnico_base64}" alt="Firma Técnico" style="max-height:80px; max-width:100%; object-fit:contain; filter:contrast(1.2);"/>
              </div>
              <strong style="font-size:0.8rem; color:var(--text-primary); display:block; margin-top:0.5rem;">${o.firma_tecnico_nombre || o.tecnico || 'Ingeniero'}</strong>
              ${o.firma_tecnico_fecha ? `<span style="font-size:0.7rem; color:var(--text-muted); display:block; margin-top:0.15rem;">${safeFormatDate(o.firma_tecnico_fecha, { day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' })}</span>` : ''}
            </div>
          ` : ''}
          
          ${tieneClienteFirma ? `
            <div style="background:var(--bg-primary); border:1px solid var(--border); border-radius:var(--radius-md); padding:0.75rem; text-align:center;">
              <span style="font-size:0.7rem; color:var(--text-muted); font-weight:600; text-transform:uppercase; display:block; margin-bottom:0.5rem;">Firma Cliente</span>
              <div style="background:white; border-radius:var(--radius-sm); padding:0.5rem; display:inline-block; width:100%; max-width:180px;">
                <img src="${o.firma_cliente_base64}" alt="Firma Cliente" style="max-height:80px; max-width:100%; object-fit:contain; filter:contrast(1.2);"/>
              </div>
              <strong style="font-size:0.8rem; color:var(--text-primary); display:block; margin-top:0.5rem;">${o.firma_cliente_nombre || 'Representante'}</strong>
              ${o.firma_cliente_fecha ? `<span style="font-size:0.7rem; color:var(--text-muted); display:block; margin-top:0.15rem;">${safeFormatDate(o.firma_cliente_fecha, { day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' })}</span>` : ''}
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  // Mapear marca formateada
  const MARCAS_RENDER = {'ETP':'ESSER TWIN PIPES','BCR':'BCR','PTZ':'PUTZMEISTER','SCH':'SCHWING','CIF':'CIFA','MTM':'MTM','MCN':'MCNELIUS','LON':'LONDON','CAS':'CASAGRANDE','OTM':'OTRAS MARCAS','CNF':'CONFORMS','TFB':'TEUFELBERGER','RBC':'REBEL CRUSHER','RBM':'RUBBLE MASTER','FIO':'FIORI','EVE':'EVERDIGM','POR':'PORTAFILL','SIM':'SIMEM','TUR':'TURBOSOL','MBC':'MB CUCHARAS','DOR':'DORNER','KNK':'KINGKONG','HYU':'HYUNDAI EVERDIGM','HER':'HERRAMIENTA','EBS':'EBOSS','RCR':'RUBBLE CRUSHER'};
  let mBrand = o.marca || (o.equipo ? o.equipo.split(' ')[0] : '');
  const marcaText = MARCAS_RENDER[mBrand.toUpperCase()] || mBrand || '—';

  let maq = null;
  const mDb = maquinariaDb || [];
  const cDb = clientesDb || [];
  if (o.maquinaria_id) {
    maq = mDb.find(m => m.id === o.maquinaria_id || m.idInterno === o.maquinaria_id);
    if (!maq) {
      cDb.forEach(c => {
        if (c.maquinas) {
          const found = c.maquinas.find(m => m.id === o.maquinaria_id || m.idInterno === o.maquinaria_id);
          if (found) maq = found;
        }
      });
    }
  } else if (o.serie) {
    maq = mDb.find(m => m.serie === o.serie);
    if (!maq) {
      cDb.forEach(c => {
        if (c.maquinas) {
          const found = c.maquinas.find(m => m.serie === o.serie);
          if (found) maq = found;
        }
      });
    }
  } else if (o.modelo && o.cliente) {
    maq = mDb.find(m => m.modelo === o.modelo && m.cliente === o.cliente);
    if (!maq) {
      cDb.forEach(c => {
        if (c.maquinas && c.nombre === o.cliente) {
          const found = c.maquinas.find(m => m.modelo === o.modelo);
          if (found) maq = found;
        }
      });
    }
  }
  const idMaquinaText = maq && (maq.idInterno || maq.id) ? maq.idInterno || maq.id : '—';

  // Buscar Ticket de Soporte de origen
  const tktSoporte = (tickets || []).find(x => x.id === o.soporte);
  const ticketSoporteText = tktSoporte ? (tktSoporte.folio || tktSoporte.id.slice(0,8)) : o.soporte || '—';

  // Layout de los bloques de información general
  const infoGeneralHtml = `
    <div style="margin-bottom:1.5rem; border-top:1px solid var(--border); padding-top:1.25rem;">
      <h4 style="font-size:0.85rem; font-weight:700; color:var(--text-secondary); text-transform:uppercase; letter-spacing:0.5px; margin-bottom:0.75rem;"><i data-lucide="info" style="width:14px; height:14px; vertical-align:middle; margin-right:4px; color:var(--accent);"></i> Información General</h4>
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:1rem; font-size:0.85rem; line-height:1.4;">
        <div>
          <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Folio de Orden</span>
          <strong>${o.folio || '—'}</strong>
        </div>
        <div>
          <span style="color:var(--text-muted); font-size:0.72rem; display:block;">No. Pedido / PO</span>
          <strong>${o.pedido || '—'}</strong>
        </div>
        <div>
          <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Fecha de Registro</span>
          <span>${safeFormatDate(o.fecha, { day:'numeric', month:'short', year:'numeric' }, '—')}</span>
        </div>
        <div>
          <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Ubicación (Ticket)</span>
          <span>${o.ubicacion || '—'}</span>
        </div>
        <div>
          <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Ubicación en Sitio</span>
          <span>${o.ubicacion_sitio || '—'}</span>
        </div>
        <div>
          <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Operador</span>
          <span>${o.operador || '—'}</span>
        </div>
        <div>
          <span style="color:var(--text-muted); font-size:0.72rem; display:block;">No. ECO</span>
          <span>${o.eco || '—'}</span>
        </div>
        <div>
          <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Horómetro Real</span>
          <span>${o.horometro_real ? Number(o.horometro_real).toLocaleString() + ' h' : '—'}</span>
        </div>
        <div>
          <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Marca</span>
          <span>${marcaText}</span>
        </div>
        <div>
          <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Modelo</span>
          <span>${o.modelo || '—'}</span>
        </div>
        <div>
          <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Número de Serie</span>
          <span style="font-family:monospace; font-size:0.8rem;">${o.serie || '—'}</span>
        </div>
        <div>
          <span style="color:var(--text-muted); font-size:0.72rem; display:block;">ID Máquina</span>
          <span style="font-family:monospace; font-size:0.8rem; font-weight:600; color:var(--accent);">${idMaquinaText}</span>
        </div>
        <div>
          <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Ticket Soporte</span>
          <strong>${ticketSoporteText}</strong>
        </div>
      </div>
    </div>
  `;

  // Layout de kilómetros / traslado (si existen)
  let viajeHtml = '';
  if (o.km_ida || o.km_vuelta || o.km_total) {
    viajeHtml = `
      <div style="border-top:1px dashed var(--border); padding-top:1.25rem; margin-top:1.25rem; margin-bottom:1.5rem;">
        <h4 style="font-size:0.85rem; font-weight:700; color:var(--text-secondary); text-transform:uppercase; letter-spacing:0.5px; margin-bottom:0.75rem;"><i data-lucide="map" style="width:14px; height:14px; vertical-align:middle; margin-right:4px; color:var(--accent);"></i> Kilómetros y Traslado</h4>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:1rem; font-size:0.85rem; line-height:1.4;">
          <div>
            <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Origen → Frente de Trabajo</span>
            <span>${o.km_ida ? o.km_ida + ' km' : '—'}</span>
          </div>
          <div>
            <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Frente de Trabajo → Origen</span>
            <span>${o.km_vuelta ? o.km_vuelta + ' km' : '—'}</span>
          </div>
          <div>
            <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Distancia Total</span>
            <strong>${o.km_total ? o.km_total + ' km' : '—'}</strong>
          </div>
        </div>
      </div>
    `;
  }

  // Layout de programación si existe
  let programacionHtml = '';
  if (programado) {
    const fechaProg = safeFormatDate(programado.fecha, { day:'numeric', month:'long', year:'numeric' }, 'N/A');
    programacionHtml = `
      <div style="background:rgba(99, 102, 241, 0.08); border:1px solid rgba(99, 102, 241, 0.2); border-radius:var(--radius-md); padding:1rem; margin-bottom:1.5rem; font-size:0.85rem; line-height:1.5;">
        <h4 style="font-size:0.9rem; font-weight:700; color:#818cf8; margin-bottom:0.5rem; display:flex; align-items:center; gap:0.4rem;">
          <i data-lucide="calendar-days" style="width:16px; height:16px;"></i> Programación de Visita
        </h4>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:0.5rem;">
          <div><strong>Técnico Programado:</strong> ${programado.tecnico}</div>
          <div><strong>Fecha Programada:</strong> ${fechaProg}</div>
          <div><strong>Horario Estimado:</strong> ${programado.entrada || '—'} a ${programado.salida || '—'}</div>
        </div>
        ${programado.nota ? `<div style="margin-top:0.4rem; font-style:italic; color:var(--text-secondary); border-top: 1px dashed rgba(255, 255, 255, 0.05); padding-top: 0.4rem;">Nota: "${programado.nota}"</div>` : ''}
      </div>
    `;
  }

  body.innerHTML = `
    <!-- Cabecera rápida de labores -->
    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(140px, 1fr)); gap:1rem; margin-bottom:1.5rem; background:var(--bg-hover); border:1px solid var(--border); border-radius:var(--radius-md); padding:1rem; font-size:0.85rem; line-height:1.4;">
      <div>
        <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Estado del Servicio</span>
        <span class="status-pill ${est}">${estadoText}</span>
      </div>
      <div>
        <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Tipo de Servicio</span>
        <strong>${o.tipo || 'Servicio Técnico'}</strong>
      </div>
      <div>
        <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Ingeniero Asignado</span>
        <strong><i data-lucide="user" style="width:13px; height:13px; vertical-align:middle; margin-right:2px; color:var(--accent);"></i> ${o.tecnico || 'Por asignar'}</strong>
      </div>
      <div>
        <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Inicio de Labores</span>
        <span>${fechaFormat}</span>
      </div>
      <div>
        <span style="color:var(--text-muted); font-size:0.72rem; display:block;">Fin de Labores</span>
        <span>${fechaFinFormat}</span>
      </div>
    </div>
    
    ${programacionHtml}

    <!-- Información General -->
    ${infoGeneralHtml}

    <!-- Traslado / Viáticos -->
    ${viajeHtml}
    
    <!-- Reporte Técnico y Actividades -->
    <div style="border-top:1px solid var(--border); padding-top:1.25rem; margin-top:1.25rem;">
      <h4 style="font-size:0.9rem; font-weight:700; color:var(--text-secondary); margin-bottom:0.75rem;"><i data-lucide="clipboard-list" style="width:16px; height:16px; vertical-align:middle; margin-right:4px; color:var(--accent);"></i> Reporte Técnico y Actividades</h4>
      ${actividadesHtml}
    </div>

    ${bitacoraHtml}
    ${diasHtml}
    ${refaccionesHtml}
    ${fotosHtml}
    ${firmasHtml}
  `;

  abrirModal('modal-order');
  lucide.createIcons();
}

// Helper para convertir URLs de imágenes a Base64 Data URI con soporte Supabase Storage, Fetch Blob y Canvas
async function urlToDataUri(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed === '__DELETED__') return null;
  if (trimmed.startsWith('data:image')) return trimmed;

  // Intento 1: Descarga directa mediante Supabase Storage Client (evita cualquier restricción de CORS)
  if (window.supabaseClient && trimmed.includes('/evidencias/')) {
    try {
      const parts = trimmed.split('/evidencias/');
      let filePath = parts[1] || '';
      if (filePath) {
        filePath = decodeURIComponent(filePath.split('?')[0]);
        const { data: blob, error } = await window.supabaseClient.storage.from('evidencias').download(filePath);
        if (!error && blob && blob.size > 0) {
          const dataUri = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
          });
          if (dataUri && dataUri.startsWith('data:image')) return dataUri;
        }
      }
    } catch (err) {
      console.warn('[urlToDataUri] Supabase storage download fallback:', err);
    }
  }

  // Intento 2: Fetch como Blob estándar
  try {
    const res = await fetch(trimmed, { mode: 'cors' });
    if (res.ok) {
      const blob = await res.blob();
      if (blob && blob.size > 0) {
        const dataUri = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        });
        if (dataUri && dataUri.startsWith('data:image')) return dataUri;
      }
    }
  } catch (err) {
    console.warn('[urlToDataUri] Fetch blob fallback:', err);
  }

  // Intento 3: Fetch con cache-busting
  if (trimmed.startsWith('http')) {
    try {
      const cbUrl = trimmed.includes('?') ? `${trimmed}&_t=${Date.now()}` : `${trimmed}?_t=${Date.now()}`;
      const res = await fetch(cbUrl, { mode: 'cors' });
      if (res.ok) {
        const blob = await res.blob();
        if (blob && blob.size > 0) {
          const dataUri = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
          });
          if (dataUri && dataUri.startsWith('data:image')) return dataUri;
        }
      }
    } catch (err) {
      console.warn('[urlToDataUri] Fetch cb fallback:', err);
    }
  }

  // Intento 4: Elemento Image con crossOrigin y Canvas
  try {
    const dataUri = await new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || img.width || 300;
          canvas.height = img.naturalHeight || img.height || 200;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/jpeg', 0.95));
        } catch (e) {
          reject(e);
        }
      };
      img.onerror = reject;
      img.src = trimmed;
    });
    if (dataUri && dataUri.startsWith('data:image')) return dataUri;
  } catch (err) {
    console.warn('[urlToDataUri] Canvas conversion fallback:', err);
  }

  return trimmed;
}

window.previsualizarImagenCompleta = function(url, titulo) {
  if (!url) return;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay open';
  overlay.style.zIndex = '100000';
  overlay.style.background = 'rgba(0,0,0,0.85)';
  overlay.style.display = 'flex';
  overlay.style.alignItems = 'center';
  overlay.style.justifyContent = 'center';
  overlay.onclick = (e) => {
    if (e.target === overlay) overlay.remove();
  };
  overlay.innerHTML = `
    <div style="position:relative; max-width:92%; max-height:92%; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:0.75rem; outline:none;" onclick="event.stopPropagation()">
      <h3 style="color:white; margin:0; font-size:1.05rem; font-weight:600; text-shadow:0 2px 4px rgba(0,0,0,0.6);">${titulo || 'Evidencia Fotográfica'}</h3>
      <div style="max-height:80vh; overflow:hidden; border-radius:8px; box-shadow:0 10px 30px rgba(0,0,0,0.5); display:flex; align-items:center; justify-content:center;">
        <img src="${url}" style="max-width:100%; max-height:80vh; object-fit:contain; border-radius:8px;" />
      </div>
      <div style="display:flex; gap:0.75rem; align-items:center;">
        <a href="${url}" target="_blank" download class="btn-secondary" style="font-size:0.8rem; padding:0.4rem 0.8rem; color:white; border-color:rgba(255,255,255,0.3); text-decoration:none; display:inline-flex; align-items:center; gap:0.3rem;"><i data-lucide="external-link" style="width:14px;height:14px;"></i> Abrir original</a>
        <button onclick="this.closest('.modal-overlay').remove()" class="btn-primary" style="font-size:0.8rem; padding:0.4rem 0.8rem; cursor:pointer;">Cerrar</button>
      </div>
      <button onclick="this.closest('.modal-overlay').remove()" style="position:absolute; top:-35px; right:-15px; background:none; border:none; color:white; font-size:2rem; cursor:pointer; line-height:1;" title="Cerrar">&times;</button>
    </div>
  `;
  document.body.appendChild(overlay);
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
};

// Descargar/Imprimir Reporte PDF de la Orden
async function abrirReportePdfCliente(e, orderId, soloVisualizar = false) {
  if (e) e.stopPropagation();
  
  // Asegurar que el modal está poblado con los datos de esta orden
  abrirDetalleOrdenCliente(orderId);
  
  const o = ordenes.find(x => x.id === orderId);
  if (!o) return;

  showToast(soloVisualizar ? 'Generando vista previa del PDF...' : 'Generando archivo PDF...', 'info');

  const formatFecha = (fStr) => {
    if (!fStr) return '—';
    if (fStr.includes('T')) {
      const parts = fStr.split('T')[0].split('-');
      if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return fStr;
  };

  const badgeEstado = (estado) => {
    if (estado === 'En Proceso') return 'badge-proceso';
    if (estado === 'Completado') return 'badge-completado';
    return 'badge-pendiente';
  };

  const seccion = (title, content) => `
    <div class="detalle-section">
      <div class="detalle-section-title">${title}</div>
      ${content}
    </div>`;

  const field = (label, val, span = 1) => `
    <div class="detalle-field col-span-${span}">
      <div class="detalle-label">${label}</div>
      <div class="detalle-value">${val || '—'}</div>
    </div>`;

  const refTable = (items, hasPrice) => {
    if (!items?.length) return '<p style="color:#64748b; font-size:0.82rem; margin:0;">Sin refacciones</p>';
    return `<table class="detalle-ref-table">
      <thead><tr>
        <th>Descripción</th><th>Clave</th><th>Cant.</th>
        ${hasPrice ? '<th>Precio</th>' : ''}
      </tr></thead>
      <tbody>${items.map(r => `<tr>
        <td>${r.descripcion||'—'}</td>
        <td>${r.clave||'—'}</td>
        <td>${r.cantidad||'—'}</td>
        ${hasPrice ? `<td>$${r.precio||'0'}</td>` : ''}
      </tr>`).join('')}</tbody>
    </table>`;
  };

  // Bitácora Diaria (Impresión)
  let bitacoraHtml = '';
  const bitacoraItems = [...(o.bitacora || [])];
  if (bitacoraItems.length === 0) {
    bitacoraHtml = '<p style="color:#64748b; font-size:0.8rem; font-style:italic; margin:0;">Sin registros en la bitácora.</p>';
  } else {
    const sortedBitacora = bitacoraItems.sort((a, b) => {
      const dateA = a.fecha || '';
      const dateB = b.fecha || '';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      const timeA = a.entrada || '';
      const timeB = b.entrada || '';
      return timeA.localeCompare(timeB);
    });

    bitacoraHtml += `
      <table class="bitacora-print-table" style="width:100%; border-collapse:collapse; font-size:0.75rem; margin-top:0.5rem; color:#334155;">
        <thead>
          <tr style="background:#f8fafc; text-align:left; color:#475569;">
            <th style="padding:0.6rem 0.75rem; border-top:1px solid #cbd5e1; border-bottom:2px solid #cbd5e1; font-weight:600; width:15%; text-transform:uppercase; font-size:0.68rem;">Fecha</th>
            <th style="padding:0.6rem 0.75rem; border-top:1px solid #cbd5e1; border-bottom:2px solid #cbd5e1; font-weight:600; width:20%; text-transform:uppercase; font-size:0.68rem;">Técnico</th>
            <th style="padding:0.6rem 0.75rem; border-top:1px solid #cbd5e1; border-bottom:2px solid #cbd5e1; font-weight:600; width:20%; text-transform:uppercase; font-size:0.68rem;">Horario</th>
            <th style="padding:0.6rem 0.75rem; border-top:1px solid #cbd5e1; border-bottom:2px solid #cbd5e1; font-weight:600; width:15%; text-transform:uppercase; font-size:0.68rem;">Estado</th>
            <th style="padding:0.6rem 0.75rem; border-top:1px solid #cbd5e1; border-bottom:2px solid #cbd5e1; font-weight:600; width:30%; text-transform:uppercase; font-size:0.68rem;">Actividad / Avances Reportados</th>
          </tr>
        </thead>
        <tbody>
    `;

    sortedBitacora.forEach(b => {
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
      }

      let estadoStr = b.realizado ? 'REPORTADO' : 'PROGRAMADO';
      if (b.realizado && b.desviacion) {
        estadoStr += ` (${b.desviacion})`;
      }

      bitacoraHtml += `
        <tr style="border-bottom:1px solid #e2e8f0;">
          <td style="padding:0.6rem 0.75rem; white-space:nowrap;">${fFormateada}</td>
          <td style="padding:0.6rem 0.75rem; font-weight:500;">${b.tecnico || '—'}</td>
          <td style="padding:0.6rem 0.75rem; white-space:nowrap;">${hrsStr}</td>
          <td style="padding:0.6rem 0.75rem; font-size:0.7rem; font-weight:600;">${estadoStr}</td>
          <td style="padding:0.6rem 0.75rem; white-space:pre-wrap; line-height:1.3; color:#334155;">${b.nota || '—'}</td>
        </tr>
      `;
    });

    bitacoraHtml += `
        </tbody>
      </table>
    `;
  }

  // Evidencias (Impresión con Pre-carga asíncrona a Data URI)
  let ev = o.evidencias || {};
  if (typeof ev === 'string') {
    try { ev = JSON.parse(ev); } catch(e) { ev = {}; }
  }
  const rawAdicionales = Array.isArray(ev.adicionales) ? ev.adicionales : (ev.adicionales ? Object.values(ev.adicionales) : []);
  
  // Siempre usar el logo corporativo de Eurorep en el encabezado
  const logoSrc = 'logo_transparent.png';

  // Pre-cargar todas las imágenes a Data URIs de forma paralela
  const [
    logoDataUri,
    fotoInicioDataUri,
    fotoFinDataUri,
    firmaTecnicoDataUri,
    firmaClienteDataUri,
    legacyEvidenciaDataUri,
    ...adicionalesDataUris
  ] = await Promise.all([
    urlToDataUri(logoSrc),
    urlToDataUri(ev.fotoInicio),
    urlToDataUri(ev.fotoFin),
    urlToDataUri(o.firma_tecnico_base64),
    urlToDataUri(o.firma_cliente_base64),
    urlToDataUri(o.evidenciaBase64),
    ...rawAdicionales.map(u => urlToDataUri(u))
  ]);

  const fotoInicioFinal = fotoInicioDataUri || ev.fotoInicio;
  const fotoFinFinal = fotoFinDataUri || ev.fotoFin;
  const logoFinal = logoDataUri || logoSrc;
  const firmaTecnicoFinal = firmaTecnicoDataUri || o.firma_tecnico_base64;
  const firmaClienteFinal = firmaClienteDataUri || o.firma_cliente_base64;
  const adicionalesFinales = rawAdicionales.map((url, idx) => adicionalesDataUris[idx] || url);

  const tieneInicio = !!fotoInicioFinal;
  const tieneFin = !!fotoFinFinal;

  let printEvidenciasHtml = '';
  if (tieneInicio || tieneFin || adicionalesFinales.length > 0 || legacyEvidenciaDataUri) {
    printEvidenciasHtml += `
      <div style="display:block; margin-top:0.5rem;">
        <div style="display:block; text-align:left;">
    `;

    if (tieneInicio) {
      printEvidenciasHtml += `
        <div style="display:inline-block; vertical-align:top; width:330px; margin-right:1.5rem; margin-bottom:1.5rem; border:1px solid #d1d5db; border-radius:6px; padding:0.75rem; background:#f9fafb; text-align:center; page-break-inside:avoid; break-inside:avoid; box-sizing:border-box;">
          <div style="font-size:0.75rem; font-weight:700; color:#374151; margin-bottom:0.5rem; text-transform:uppercase;">Foto de Inicio (Entrada)</div>
          <div style="height:220px; background:#fff; border:1px solid #e5e7eb; border-radius:4px; text-align:center; line-height:216px; padding:2px; box-sizing:border-box;">
            <img crossorigin="anonymous" src="${fotoInicioFinal}" style="max-width:310px; max-height:210px; width:auto; height:auto; display:inline-block; vertical-align:middle;" />
          </div>
        </div>
      `;
    }

    if (tieneFin) {
      printEvidenciasHtml += `
        <div style="display:inline-block; vertical-align:top; width:330px; margin-bottom:1.5rem; border:1px solid #d1d5db; border-radius:6px; padding:0.75rem; background:#f9fafb; text-align:center; page-break-inside:avoid; break-inside:avoid; box-sizing:border-box;">
          <div style="font-size:0.75rem; font-weight:700; color:#374151; margin-bottom:0.5rem; text-transform:uppercase;">Foto de Fin (Salida)</div>
          <div style="height:220px; background:#fff; border:1px solid #e5e7eb; border-radius:4px; text-align:center; line-height:216px; padding:2px; box-sizing:border-box;">
            <img crossorigin="anonymous" src="${fotoFinFinal}" style="max-width:310px; max-height:210px; width:auto; height:auto; display:inline-block; vertical-align:middle;" />
          </div>
        </div>
      `;
    }

    if (!tieneInicio && !tieneFin && legacyEvidenciaDataUri) {
      printEvidenciasHtml += `
        <div style="display:inline-block; vertical-align:top; width:330px; margin-bottom:1.5rem; border:1px solid #d1d5db; border-radius:6px; padding:0.75rem; background:#f9fafb; text-align:center; page-break-inside:avoid; break-inside:avoid; box-sizing:border-box;">
          <div style="font-size:0.75rem; font-weight:700; color:#374151; margin-bottom:0.5rem; text-transform:uppercase;">Evidencia Principal</div>
          <div style="height:220px; background:#fff; border:1px solid #e5e7eb; border-radius:4px; text-align:center; line-height:216px; padding:2px; box-sizing:border-box;">
            <img crossorigin="anonymous" src="${legacyEvidenciaDataUri}" style="max-width:310px; max-height:210px; width:auto; height:auto; display:inline-block; vertical-align:middle;" />
          </div>
        </div>
      `;
    }

    printEvidenciasHtml += `
        </div>
    `;

    if (adicionalesFinales.length > 0) {
      printEvidenciasHtml += `
        <div style="margin-top:1.5rem;">
          <div style="font-size:0.75rem; font-weight:700; color:#374151; margin-bottom:0.75rem; text-transform:uppercase;">Evidencias Adicionales</div>
          <div style="display:block; text-align:left;">
      `;

      adicionalesFinales.forEach((url, idx) => {
        printEvidenciasHtml += `
          <div style="display:inline-block; vertical-align:top; border:1px solid #d1d5db; border-radius:6px; padding:0.5rem; background:#f9fafb; text-align:center; width:210px; margin-right:1.2rem; margin-bottom:1.2rem; page-break-inside:avoid; break-inside:avoid; box-sizing:border-box;">
            <div style="font-size:0.65rem; font-weight:600; color:#4b5563; margin-bottom:0.35rem;">Adicional ${idx + 1}</div>
            <div style="height:140px; background:#fff; border:1px solid #e5e7eb; border-radius:4px; text-align:center; line-height:136px; padding:2px; box-sizing:border-box;">
              <img crossorigin="anonymous" src="${url}" style="max-width:196px; max-height:134px; width:auto; height:auto; display:inline-block; vertical-align:middle;" />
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
    printEvidenciasHtml = '<p style="color:#64748b; font-size:0.8rem; font-style:italic; margin:0;">Sin fotos de evidencia cargadas.</p>';
  }

  // Crear contenedor temporal para el renderizado del PDF
  const clone = document.createElement('div');
  clone.className = 'admin-pdf-render-container';

  clone.innerHTML = `
    <style>
      .admin-pdf-render-container {
        width: 740px;
        background: #ffffff;
        color: #0f172a;
        padding: 20px;
        font-family: 'Outfit', 'Inter', sans-serif;
        box-sizing: border-box;
        --accent: #e8820c;
        --accent-light: rgba(232, 133, 10, 0.12);
        --border: #e2e8f0;
        --text-primary: #0f172a;
        --text-secondary: #334155;
        --text-muted: #64748b;
        --bg-card: #f8fafc;
      }
      .admin-pdf-render-container .header {
        margin-bottom: 2rem;
        padding-bottom: 1.5rem;
        border-bottom: 2px solid #e8820c;
      }
      .admin-pdf-render-container .detalle-section {
        margin-bottom: 2rem;
        page-break-inside: avoid;
        break-inside: avoid;
      }
      .admin-pdf-render-container .detalle-section-title {
        font-size: 0.8rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #0f172a;
        margin-bottom: 1rem;
        padding: 0.35rem 0.6rem;
        background: #f1f5f9;
        border-left: 4px solid #e8820c;
      }
      .admin-pdf-render-container .detalle-grid {
        display: grid !important;
        grid-template-columns: repeat(3, 1fr) !important;
        gap: 0.6rem 1.5rem !important;
      }
      .admin-pdf-render-container .col-span-1 { grid-column: span 1 !important; }
      .admin-pdf-render-container .col-span-2 { grid-column: span 2 !important; }
      .admin-pdf-render-container .col-span-3 { grid-column: span 3 !important; }
      .admin-pdf-render-container .evidencias-inicio-fin-grid {
        display: grid !important;
        grid-template-columns: repeat(2, 1fr) !important;
        gap: 1.5rem !important;
      }
      .admin-pdf-render-container .evidencias-grid {
        display: grid !important;
        grid-template-columns: repeat(3, 1fr) !important;
        gap: 1rem !important;
      }
      .admin-pdf-render-container .detalle-field {
        border-bottom: 1px solid #e2e8f0;
        padding-bottom: 0.35rem;
        page-break-inside: avoid;
        break-inside: avoid;
      }
      .admin-pdf-render-container .detalle-label {
        font-size: 0.65rem;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #64748b;
        margin-bottom: 0.2rem;
      }
      .admin-pdf-render-container .detalle-value {
        font-size: 0.85rem;
        font-weight: 500;
        word-break: break-word;
        color: #0f172a;
        line-height: 1.3;
      }
      .admin-pdf-render-container .detalle-ref-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.8rem;
        margin-top: 0.5rem;
      }
      .admin-pdf-render-container .detalle-ref-table th {
        background: #f8fafc;
        padding: 0.6rem 0.75rem;
        text-align: left;
        font-size: 0.68rem;
        font-weight: 600;
        color: #475569;
        text-transform: uppercase;
        border-top: 1px solid #cbd5e1;
        border-bottom: 2px solid #cbd5e1;
      }
      .admin-pdf-render-container .detalle-ref-table td {
        padding: 0.6rem 0.75rem;
        border-bottom: 1px solid #e2e8f0;
        color: #334155;
      }
      .admin-pdf-render-container .badge {
        display: inline-block;
        padding: 0.15rem 0.45rem;
        border-radius: 4px;
        font-size: 0.75rem;
        font-weight: 700;
        text-transform: uppercase;
      }
      .admin-pdf-render-container .badge-proceso {
        background: rgba(232, 133, 10, 0.12);
        color: #e8820c;
      }
      .admin-pdf-render-container .badge-completado {
        background: rgba(16, 185, 129, 0.12);
        color: #10b981;
      }
      .admin-pdf-render-container .badge-pendiente {
        background: rgba(239, 68, 68, 0.12);
        color: #ef4444;
      }
      .admin-pdf-render-container .badge-servicio-preventivo { background: rgba(232, 133, 10, 0.12); color: #e8820c; }
      .admin-pdf-render-container .badge-garantia { background: rgba(139, 92, 246, 0.12); color: #8b5cf6; }
      .admin-pdf-render-container .badge-inspeccion { background: rgba(14, 165, 233, 0.12); color: #0ea5e9; }
      .admin-pdf-render-container .badge-entrega-y-puesta-en-marcha { background: rgba(16, 185, 129, 0.12); color: #10b981; }
      .admin-pdf-render-container .badge-pre-entrega { background: rgba(249, 115, 22, 0.12); color: #f97316; }
      .admin-pdf-render-container .badge-entrega-refacciones { background: rgba(244, 63, 94, 0.12); color: #f43f5e; }
      .admin-pdf-render-container .badge-otro { background: rgba(248, 250, 252, 1); color: #334155; }
    </style>

    <div class="header" style="display: flex; justify-content: space-between; align-items: flex-start;">
      <div style="text-align: left;">
        <img crossorigin="anonymous" src="${logoFinal}" alt="Eurorep Logo" style="height: 60px; object-fit: contain; margin-bottom: 0.5rem;" />
        <div style="font-size: 0.75rem; color: #64748b; line-height: 1.4;">
          <strong>EURO REPRESENTACIONES S.A. DE C.V.</strong><br>
          Servicio Técnico Especializado en Maquinaria<br>
          Ptalctes@eurorep.mx | www.eurorep.mx
        </div>
      </div>
      <div style="text-align: right;">
        <h2 style="margin: 0; font-size: 1.4rem; color: #0f172a; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em;">Orden de Servicio</h2>
        <div style="font-size: 1.15rem; color: #e8820c; font-weight: 700; margin-top: 0.25rem;">${o.folio || ''}</div>
        <div style="font-size: 0.8rem; color: #64748b; margin-top: 0.5rem;">
          <strong>Fecha Emisión:</strong> ${formatFecha(o.fecha)}
        </div>
      </div>
    </div>

    ${seccion('Información General', `
      <div class="detalle-grid">
        ${field('Folio', o.folio, 1)} ${field('Pedido', o.pedido, 1)} ${field('Fecha', formatFecha(o.fecha), 1)}
        ${field('Cliente', o.cliente, 2)} ${field('Ubicación (Ticket)', o.ubicacion, 1)}
        ${field('Ubicación en Sitio', o.ubicacion_sitio, 3)}
        ${field('Operador', o.operador, 1)} ${field('No. ECO', o.eco, 1)} ${field('Horómetro (Ticket)', o.horometro, 1)}
        ${field('Horómetro Real', o.horometro_real, 1)}
        ${field('Marca', (() => { 
          const MARCAS_RENDER = {'ETP':'ESSER TWIN PIPES','BCR':'BCR','PTZ':'PUTZMEISTER','SCH':'SCHWING','CIF':'CIFA','MTM':'MTM','MCN':'MCNELIUS','LON':'LONDON','CAS':'CASAGRANDE','OTM':'OTRAS MARCAS','CNF':'CONFORMS','TFB':'TEUFELBERGER','RBC':'REBEL CRUSHER','RBM':'RUBBLE MASTER','FIO':'FIORI','EVE':'EVERDIGM','POR':'PORTAFILL','SIM':'SIMEM','TUR':'TURBOSOL','MBC':'MB CUCHARAS','DOR':'DORNER','KNK':'KINGKONG','HYU':'HYUNDAI EVERDIGM','HER':'HERRAMIENTA','EBS':'EBOSS','RCR':'RUBBLE CRUSHER'};
          let m = o.marca || (o.equipo ? o.equipo.split(' ')[0] : '');
          return MARCAS_RENDER[m.toUpperCase()] || m || '—';
        })(), 1)} ${field('Modelo', o.modelo, 1)} ${field('Serie', o.serie, 1)}
        ${field('ID Máquina', (() => {
          let maq = null;
          const mDb = maquinariaDb || [];
          const cDb = clientesDb || [];
          if (o.maquinaria_id) {
            maq = mDb.find(m => m.id === o.maquinaria_id || m.idInterno === o.maquinaria_id);
            if (!maq) {
              cDb.forEach(c => {
                if (c.maquinas) {
                  const found = c.maquinas.find(m => m.id === o.maquinaria_id || m.idInterno === o.maquinaria_id);
                  if (found) maq = found;
                }
              });
            }
          } else if (o.serie) {
            maq = mDb.find(m => m.serie === o.serie);
            if (!maq) {
              cDb.forEach(c => {
                if (c.maquinas) {
                  const found = c.maquinas.find(m => m.serie === o.serie);
                  if (found) maq = found;
                }
              });
            }
          } else if (o.modelo && o.cliente) {
            maq = mDb.find(m => m.modelo === o.modelo && m.cliente === o.cliente);
            if (!maq) {
              cDb.forEach(c => {
                if (c.maquinas && c.nombre === o.cliente) {
                  const found = c.maquinas.find(m => m.modelo === o.modelo);
                  if (found) maq = found;
                }
              });
            }
          }
          return maq && (maq.idInterno || maq.id) ? `<span style="font-family:monospace; font-weight:600; color:#e8820c; background:rgba(232, 133, 10, 0.12); padding:0.15rem 0.4rem; border-radius:4px; border:1px solid rgba(232, 133, 10, 0.3);">${maq.idInterno || maq.id}</span>` : '—';
        })(), 1)}
        ${field('Técnico', o.tecnico, 1)}
        ${field('Ticket Soporte', (() => { const t = (tickets || []).find(x => x.id === o.soporte); return t ? (t.folio || t.id.slice(0,8)) : o.soporte || null; })(), 3)}
      </div>`)}

    ${seccion('Kilómetros / Tipo', `
      <div class="detalle-grid">
        ${field('Origen → Trabajo', (o.km_ida != null && o.km_ida !== '') ? o.km_ida + ' km' : null, 1)}
        ${field('Trabajo → Origen', (o.km_vuelta != null && o.km_vuelta !== '') ? o.km_vuelta + ' km' : null, 1)}
        ${field('Total Km', (o.km_total != null && o.km_total !== '') ? o.km_total + ' km' : null, 1)}
        ${field('Tipo de Visita', `<span class="badge badge-${(o.tipo||'otro').toLowerCase().replace(/ /g, '-').replace('é','e').replace('í','i')}">${o.tipo}</span>`, 2)}
        ${field('Estado', `<span class="badge ${badgeEstado(o.estado)}">${o.estado}</span>`, 1)}
      </div>`)}

    ${seccion('Diagnóstico y Trabajos', `
      ${field('Falla reportada', o.falla, 3)}
      <div style="margin-top:0.5rem">${field('Trabajos realizados', o.trabajos, 3)}</div>
      <div style="margin-top:0.5rem">${field('Dictamen', o.dictamen, 3)}</div>
      <div style="margin-top:0.5rem">${field('Condiciones del equipo', o.condiciones, 3)}</div>
      <div style="margin-top:0.5rem">${field('Observaciones', o.observaciones, 3)}</div>
      <div style="margin-top:0.5rem">${field('Pendientes', o.pendientes, 3)}</div>`)}

    ${seccion('Refacciones Utilizadas', refTable(o.ref_utilizadas, false))}
    ${seccion('Refacciones Necesarias', refTable(o.ref_necesarias, false))}

    ${(o.noches || o.alimentacion || o.traslado_costo) ? seccion('Servicio', `
      <div class="detalle-grid">
        ${field('No. Noches', o.noches, 1)} ${field('Alimentación', o.alimentacion ? o.alimentacion : '', 1)} ${field('Traslado', o.traslado_costo ? o.traslado_costo : '', 1)}
      </div>`) : ''}

    ${seccion('Bitácora Diaria', bitacoraHtml)}
    ${seccion('Evidencias Fotográficas', printEvidenciasHtml)}

    ${seccion('Firmas de Conformidad', `
      <div style="display:flex; flex-wrap:wrap; gap:2rem; margin-top:1rem; justify-content:center;">
        <!-- TECNICO -->
        <div style="flex:1; min-width:280px; max-width:350px; display:flex; flex-direction:column; align-items:center;">
          <h4 style="margin-bottom:1rem; color:#0f172a; font-size:0.95rem; font-weight:600; text-align:center;">Firma del Técnico</h4>
          ${firmaTecnicoFinal 
            ? `<div style="border:1px solid #e2e8f0; border-radius:8px; padding:1rem; background:white; width:100%; text-align:center; box-sizing:border-box;">
                 <img crossorigin="anonymous" src="${firmaTecnicoFinal}" alt="Firma del técnico" style="max-width:100%; max-height:120px; display:block; margin:0 auto;"/>
                 <p style="text-align:center; color:#0f172a; font-weight:600; font-size:0.85rem; margin-top:0.5rem; margin-bottom:0;">${o.firma_tecnico_nombre || o.tecnico || 'Técnico'}</p>
                 ${o.firma_tecnico_fecha ? `<p style="text-align:center; color:#64748b; font-size:0.75rem; margin-top:0.25rem; margin-bottom:0;">${new Date(o.firma_tecnico_fecha).toLocaleString('es-MX', {dateStyle: 'short', timeStyle: 'short'})}</p>` : ''}
               </div>`
            : `<p style="color:#64748b; font-size:0.85rem; font-style:italic; text-align:center;">Sin firma del técnico</p>`
          }
        </div>

        <!-- CLIENTE -->
        <div style="flex:1; min-width:280px; max-width:350px; display:flex; flex-direction:column; align-items:center;">
          <h4 style="margin-bottom:1rem; color:#0f172a; font-size:0.95rem; font-weight:600; text-align:center;">Firma del Cliente</h4>
          ${firmaClienteFinal 
            ? `<div style="border:1px solid #e2e8f0; border-radius:8px; padding:1rem; background:white; width:100%; text-align:center; box-sizing:border-box;">
                 <img crossorigin="anonymous" src="${firmaClienteFinal}" alt="Firma del cliente" style="max-width:100%; max-height:120px; display:block; margin:0 auto;"/>
                 <p style="text-align:center; color:#0f172a; font-weight:600; font-size:0.85rem; margin-top:0.5rem; margin-bottom:0;">${o.firma_cliente_nombre || o.cliente || 'Cliente'}</p>
                 ${o.firma_cliente_fecha ? `<p style="text-align:center; color:#64748b; font-size:0.75rem; margin-top:0.25rem; margin-bottom:0;">${new Date(o.firma_cliente_fecha).toLocaleString('es-MX', {dateStyle: 'short', timeStyle: 'short'})}</p>` : ''}
               </div>`
            : `<p style="color:#64748b; font-size:0.85rem; font-style:italic; text-align:center;">Sin firma del cliente</p>`
          }
        </div>
      </div>
    `)}
  `;

  const tempContainer = document.createElement('div');
  tempContainer.style.position = 'absolute';
  tempContainer.style.left = '-9999px';
  tempContainer.style.top = '-9999px';
  tempContainer.style.background = '#ffffff';
  tempContainer.appendChild(clone);
  document.body.appendChild(tempContainer);

  // Esperar a que todas las imágenes estén decodificadas y listas en el DOM
  const imgElements = Array.from(clone.querySelectorAll('img'));
  await Promise.all(imgElements.map(img => {
    if (img.complete && img.naturalWidth > 0) {
      return typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
    }
    return new Promise(resolve => {
      img.onload = () => (typeof img.decode === 'function' ? img.decode().then(resolve).catch(resolve) : resolve());
      img.onerror = resolve;
      setTimeout(resolve, 3000);
    });
  }));

  const folio = o.folio || orderId;
  const opt = {
    margin:       10,
    filename:     `Reporte_Servicio_${folio}.pdf`,
    image:        { type: 'jpeg', quality: 0.98 },
    html2canvas:  { scale: 2, useCORS: true, allowTaint: true, letterRendering: true, logging: false },
    jsPDF:        { unit: 'mm', format: 'letter', orientation: 'portrait' }
  };

  try {
    if (typeof html2pdf === 'function') {
      if (soloVisualizar) {
        const pdfBase64 = await html2pdf().from(clone).set(opt).outputPdf('datauristring');
        const base64Data = pdfBase64.split(',')[1];
        
        const raw = window.atob(base64Data);
        const rawLength = raw.length;
        const array = new Uint8Array(new ArrayBuffer(rawLength));
        for (let i = 0; i < rawLength; i++) {
          array[i] = raw.charCodeAt(i);
        }
        const blob = new Blob([array], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
      } else {
        await html2pdf().from(clone).set(opt).save();
      }
    } else {
      console.warn('html2pdf library is not loaded, calling window.print()');
      window.print();
    }
  } catch (err) {
    console.error('Error generating PDF:', err);
    showToast('Error al compilar el PDF. Iniciando impresión estándar.', 'error');
    window.print();
  } finally {
    if (tempContainer.parentNode) {
      document.body.removeChild(tempContainer);
    }
  }
}

// Ayudante de logos de marca
function getLogoByBrand(brand) {
  if (!brand) return 'logo_transparent.png';
  const b = brand.toLowerCase();
  if (b.includes('cifa')) return 'logo_cifa.png';
  if (b.includes('casagrande') || b.includes('casa grande') || b.includes('cas')) return 'logo_casagrande.png';
  if (b.includes('fiori') || b.includes('fio')) return 'logo_fiori.png';
  if (b.includes('hyundai') || b.includes('hyu')) return 'logo_hyundai.png';
  if (b.includes('rubble') || b.includes('rublemaster') || b.includes('rubble master') || b.includes('rbm')) return 'logo_rublemaster.svg';
  if (b.includes('simem') || b.includes('sim')) return 'logo_simem.png';
  return 'logo_transparent.png';
}

// Tema Oscuro / Claro
function toggleTheme(forceDark) {
  let isLight;
  if (typeof forceDark === 'boolean') {
    isLight = !forceDark;
    if (isLight) {
      document.body.classList.add('light-mode');
    } else {
      document.body.classList.remove('light-mode');
    }
  } else {
    isLight = document.body.classList.toggle('light-mode');
  }

  localStorage.setItem('theme_mode', isLight ? 'light' : 'dark');
  localStorage.setItem('eurorep_darkmode', isLight ? 'false' : 'true');

  const icon = document.getElementById('theme-icon');
  if (icon && icon.parentElement) {
    icon.parentElement.innerHTML = '<i data-lucide="' + (isLight ? 'moon' : 'sun') + '" id="theme-icon"></i>';
  }
  if (typeof window.safeCreateIcons === 'function') {
    window.safeCreateIcons();
  } else if (typeof lucide !== 'undefined' && lucide.createIcons) {
    try { lucide.createIcons(); } catch (e) {}
  }
  return !isLight;
}
window.toggleTheme = toggleTheme;

// Toast Notifications
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  
  let icon = 'info';
  if (type === 'success') icon = 'check-circle-2';
  if (type === 'error') icon = 'alert-octagon';
  
  toast.innerHTML = `
    <i data-lucide="${icon}" style="width:20px; height:20px; flex-shrink:0;"></i>
    <span>${message}</span>
  `;
  
  container.appendChild(toast);
  lucide.createIcons();

  // Auto remove
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// Escuchar cambios de Supabase en segundo plano (Opcional, recarga reactiva)
window.addEventListener('supabase_datos_cargados', () => {
  console.log('[Sync Event] Datos sincronizados desde Supabase Auth. Re-renderizando portal...');
  cargarDatosLocales();
  doRender();
});

// Mostrar/Ocultar formularios de registro
function mostrarRegistroCliente(e) {
  if (e) e.preventDefault();
  document.getElementById('login-step-login').style.display = 'none';
  document.getElementById('login-step-register').style.display = 'block';
  document.getElementById('reg-error').textContent = '';
  lucide.createIcons();
}

function mostrarLoginCliente(e) {
  if (e) e.preventDefault();
  document.getElementById('login-step-register').style.display = 'none';
  document.getElementById('login-step-login').style.display = 'block';
  document.getElementById('login-error').textContent = '';
  lucide.createIcons();
}

// Envío del formulario de registro de cliente
async function registrarClienteSubmit(e) {
  e.preventDefault();
  const nombre = document.getElementById('reg-nombre').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const empresa = document.getElementById('reg-empresa').value.trim();
  const pass = document.getElementById('reg-password').value;
  const passConfirm = document.getElementById('reg-password-confirm').value;
  const errEl = document.getElementById('reg-error');

  errEl.textContent = '';

  if (!nombre) { errEl.textContent = 'El nombre es obligatorio.'; return; }
  if (!email) { errEl.textContent = 'El correo electrónico es obligatorio.'; return; }
  if (!empresa) { errEl.textContent = 'La empresa es obligatoria.'; return; }
  if (pass.length < 6) { errEl.textContent = 'La contraseña debe tener al menos 6 caracteres.'; return; }
  if (pass !== passConfirm) { errEl.textContent = 'Las contraseñas no coinciden.'; return; }

  if (!window.supabaseClient) {
    errEl.textContent = 'Error: no hay conexión con Supabase.';
    return;
  }

  // Spinner en botón
  const btn = e.target.querySelector('button[type="submit"]');
  const origHtml = btn.innerHTML;
  btn.innerHTML = '<div class="spinner" style="width:18px; height:18px; border-width:2px; margin:0 auto;"></div> Registrando...';
  btn.disabled = true;

  try {
    // 1. Crear usuario en Supabase Auth
    const { data, error } = await window.supabaseClient.auth.signUp({
      email: email,
      password: pass,
      options: {
        data: {
          nombre: nombre,
          empresa: empresa,
          rol: 'empresa'
        }
      }
    });

    if (error) throw error;

    if (data?.user) {
      // 2. Insertar/Actualizar rol en user_roles automáticamente como 'empresa' y con la empresa seleccionada
      // Usamos upsert para evitar el conflicto con el trigger automático handle_new_user de Supabase
      const { error: roleErr } = await window.supabaseClient.from('user_roles').upsert({
        id: data.user.id,
        nombre: nombre,
        email: email,
        rol: 'empresa',
        empresa: empresa,
        activo: false
      });

      if (roleErr) {
        console.warn('[SignUp Client] No se pudo guardar el registro en user_roles:', roleErr.message);
      }
    }

    // Regresar al login con mensaje de éxito
    mostrarLoginCliente();
    const loginErrorEl = document.getElementById('login-error');
    if (loginErrorEl) {
      loginErrorEl.textContent = 'Cuenta registrada. Tu acceso debe ser aprobado por un administrador.';
      loginErrorEl.style.color = 'var(--green)';
    }
    showToast('Cuenta creada con éxito. Pendiente de aprobación.', 'success');

  } catch (err) {
    console.error('[Registration Error]', err);
    errEl.textContent = err.message || 'Ocurrió un error al registrar la cuenta.';
    errEl.style.color = 'var(--red)';
  } finally {
    btn.innerHTML = origHtml;
    btn.disabled = false;
  }
}

// Funciones para Aceptación / Rechazo de Cotizaciones por el Cliente
window.mostrarFormAceptacionCotizacion = function() {
  const actionsGroup = document.getElementById('cotizacion-actions-group');
  const formAceptacion = document.getElementById('aceptacion-cotizacion-form');
  const formRechazo = document.getElementById('rechazo-cotizacion-form');
  if (actionsGroup) actionsGroup.style.display = 'none';
  if (formRechazo) formRechazo.style.display = 'none';
  if (formAceptacion) formAceptacion.style.display = 'flex';
};

window.ocultarFormAceptacionCotizacion = function() {
  const actionsGroup = document.getElementById('cotizacion-actions-group');
  const formAceptacion = document.getElementById('aceptacion-cotizacion-form');
  if (actionsGroup) actionsGroup.style.display = 'flex';
  if (formAceptacion) formAceptacion.style.display = 'none';
  
  // Limpiar inputs
  const fileInput = document.getElementById('cot-pdf-pedido-input');
  if (fileInput) fileInput.value = '';
  const filenameSpan = document.getElementById('cot-pdf-pedido-filename');
  if (filenameSpan) filenameSpan.textContent = 'Ningún archivo seleccionado';
  window.selectedPedidoPdfBase64 = null;
};

window.handleCotPdfPedidoSelected = function(input) {
  const filenameSpan = document.getElementById('cot-pdf-pedido-filename');
  if (!input.files || input.files.length === 0) {
    if (filenameSpan) filenameSpan.textContent = 'Ningún archivo seleccionado';
    window.selectedPedidoPdfBase64 = null;
    return;
  }
  
  const file = input.files[0];
  if (file.type !== 'application/pdf') {
    showToast('Solo se permiten archivos en formato PDF.', 'error');
    input.value = '';
    if (filenameSpan) filenameSpan.textContent = 'Ningún archivo seleccionado';
    window.selectedPedidoPdfBase64 = null;
    return;
  }

  if (file.size > 5 * 1024 * 1024) { // 5MB limit
    showToast('El archivo es demasiado grande (máximo 5MB).', 'error');
    input.value = '';
    if (filenameSpan) filenameSpan.textContent = 'Ningún archivo seleccionado';
    window.selectedPedidoPdfBase64 = null;
    return;
  }

  if (filenameSpan) filenameSpan.textContent = file.name;

  const reader = new FileReader();
  reader.onload = function(e) {
    window.selectedPedidoPdfBase64 = e.target.result;
  };
  reader.onerror = function() {
    showToast('Error al leer el archivo PDF.', 'error');
    window.selectedPedidoPdfBase64 = null;
  };
  reader.readAsDataURL(file);
};

window.responderCotizacionConPedidoCliente = async function(ticketId) {
  const t = tickets.find(x => x.id === ticketId);
  if (!t) return;
  
  if (window.selectedPedidoPdfBase64) {
    t.pdfPedido = window.selectedPedidoPdfBase64;
  } else {
    t.pdfPedido = null;
  }
  
  // Limpiar el estado de selección antes del renderizado
  window.selectedPedidoPdfBase64 = null;
  
  // Continuar con la aceptación regular
  await responderCotizacionCliente(ticketId, 'si');
};

function mostrarFormRechazoCotizacion() {
  const actionsGroup = document.getElementById('cotizacion-actions-group');
  const formRechazo = document.getElementById('rechazo-cotizacion-form');
  const formAceptacion = document.getElementById('aceptacion-cotizacion-form');
  if (actionsGroup) actionsGroup.style.display = 'none';
  if (formAceptacion) formAceptacion.style.display = 'none';
  if (formRechazo) formRechazo.style.display = 'flex';
}

function ocultarFormRechazoCotizacion() {
  const actionsGroup = document.getElementById('cotizacion-actions-group');
  const formRechazo = document.getElementById('rechazo-cotizacion-form');
  if (actionsGroup) actionsGroup.style.display = 'flex';
  if (formRechazo) formRechazo.style.display = 'none';
}

async function responderCotizacionCliente(ticketId, respuesta) {
  const t = tickets.find(x => x.id === ticketId);
  if (!t) return;

  let motivo = null;
  if (respuesta === 'no') {
    const input = document.getElementById('cot-motivo-rechazo-input');
    motivo = input ? input.value.trim() : '';
    if (!motivo) {
      showToast('Por favor, indica el motivo del rechazo.', 'warning');
      return;
    }
  }

  try {
    showToast('Procesando respuesta...', 'info');

    t.cotAceptada = respuesta;
    t.motivoRechazo = respuesta === 'no' ? motivo : null;
    t.fechaModificacion = new Date().toISOString();
    t.modificadoPor = (typeof currentSession !== 'undefined' && currentSession?.nombre) || 'Cliente';

    // Sincronizar en la nube
    await window.pushToSupabase('tickets', t);

    // Actualizar localStorage y array global
    localStorage.setItem('sapi_tickets', JSON.stringify(tickets));

    if (respuesta === 'si' && typeof window.ejecutarAutomatizacion === 'function') {
      window.ejecutarAutomatizacion('Cotización SAP aceptada por el cliente', {
        email: t.contacto || (typeof currentSession !== 'undefined' && currentSession?.email) || '',
        nombre_cliente: (typeof currentSession !== 'undefined' && currentSession?.nombre) || t.cliente || 'Cliente',
        folio_ticket: t.folio,
        monto_cotizacion: t.montoCotizacion ? (typeof window.formatMontoConComas === 'function' ? window.formatMontoConComas(t.montoCotizacion) : `$${Number(t.montoCotizacion).toLocaleString('es-MX', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`) : '',
        estatus_ticket: t.estado,
        link: window.location.origin + '/cliente'
      });
    }

    showToast(respuesta === 'si' ? 'Cotización aceptada y aprobada con éxito.' : 'Cotización rechazada.', 'success');

    // Re-renderizar
    doRender();
    
    // Re-abrir modal con datos actualizados
    abrirDetalleTicketCliente(ticketId);

  } catch (err) {
    console.error('[Responder Cotización Error]', err);
    showToast('Error al procesar la respuesta: ' + (err.message || err), 'error');
  }
}

// Abrir modal para editar dirección de sitio
window.abrirEditarDireccionSitio = function(id, nombre, direccion) {
  const modal = document.getElementById('modal-edit-sitio');
  if (!modal) return;
  
  document.getElementById('edit-sitio-id').value = id || '';
  document.getElementById('edit-sitio-nombre').value = nombre || '';
  document.getElementById('edit-sitio-direccion').value = (direccion === 'Sin dirección registrada' ? '' : direccion) || '';
  
  modal.classList.add('open');
  lucide.createIcons();
};

// Guardar la nueva dirección del sitio
window.guardarDireccionSitio = async function(event) {
  if (event) event.preventDefault();
  
  const id = document.getElementById('edit-sitio-id').value;
  const direccion = document.getElementById('edit-sitio-direccion').value.trim();
  
  if (!id || !direccion) {
    showToast('La dirección es obligatoria', 'error');
    return;
  }
  
  try {
    // 1. Obtener la lista local de sitios
    const localSitios = JSON.parse(localStorage.getItem('sapi_sitios_db') || '[]');
    const idx = localSitios.findIndex(s => s.id === id);
    
    if (idx === -1) {
      showToast('No se encontró el sitio a editar', 'error');
      return;
    }
    
    // 2. Modificar la dirección del sitio
    const sitioObj = localSitios[idx];
    sitioObj.direccion = direccion;
    
    // 3. Guardar localmente
    localStorage.setItem('sapi_sitios_db', JSON.stringify(localSitios));
    
    // Actualizar variable global sitiosDb
    sitiosDb = localSitios;
    
    // 4. Empujar los cambios a Supabase en segundo plano
    if (window.pushToSupabase) {
      await window.pushToSupabase('sitios', sitioObj);
    }
    
    // 5. Ocultar modal y redibujar vistas
    cerrarModal('modal-edit-sitio');
    doRender();
    
    showToast('Dirección de sitio guardada correctamente', 'success');
  } catch (error) {
    console.error('[Sitio] Error al guardar dirección:', error);
    showToast('Ocurrió un error al guardar los cambios: ' + error.message, 'error');
  }
};
function getClientChatUnreadCount() {
  const activeSandbox = isTestModeActive();
  const chatTicket = tickets.find(t => t.categoria === 'Soporte General' && isTestData(t) === activeSandbox && (String(t.cliente || '').toLowerCase().trim() === nombreEmpresaLogged || String(t.solicitante || '').toLowerCase().trim() === nombreEmpresaLogged));
  
  if (!chatTicket || !chatTicket.comentariosClientes || chatTicket.comentariosClientes.length === 0) return 0;
  
  // Si la vista actual es la de soporte, entonces el usuario está leyendo, por lo que el count es 0
  const activeViewEl = document.getElementById('view-soporte');
  if (activeViewEl && activeViewEl.classList.contains('active')) {
    return 0;
  }
  
  let lastOpenedMap = {};
  try {
    lastOpenedMap = JSON.parse(localStorage.getItem('sapi_client_chat_last_opened') || '{}');
  } catch(e) {}
  
  const lastOpenedStr = lastOpenedMap[chatTicket.id];
  const lastOpened = lastOpenedStr ? new Date(lastOpenedStr).getTime() : 0;
  
  const currentClientName = nombreEmpresaLogged || 'Cliente';
  
  let unreadCount = 0;
  chatTicket.comentariosClientes.forEach(c => {
    const isMe = c.usuario === currentClientName || c.usuario === 'Cliente' || String(c.usuario || '').toLowerCase().includes(String(currentClientName).toLowerCase());
    if (!isMe) {
      const msgTime = new Date(c.fecha).getTime();
      if (msgTime > lastOpened) {
        unreadCount++;
      }
    }
  });
  
  return unreadCount;
}

function markClientChatAsRead() {
  const activeSandbox = isTestModeActive();
  const chatTicket = tickets.find(t => t.categoria === 'Soporte General' && isTestData(t) === activeSandbox && (String(t.cliente || '').toLowerCase().trim() === nombreEmpresaLogged || String(t.solicitante || '').toLowerCase().trim() === nombreEmpresaLogged));
  
  if (!chatTicket) return;
  
  try {
    let lastOpenedMap = JSON.parse(localStorage.getItem('sapi_client_chat_last_opened') || '{}');
    lastOpenedMap[chatTicket.id] = new Date().toISOString();
    localStorage.setItem('sapi_client_chat_last_opened', JSON.stringify(lastOpenedMap));
  } catch(e) {}
}

window.updateClientSidebarChatBadge = function() {
  const badge = document.getElementById('nav-badge-soporte-cliente');
  if (!badge) return;
  
  const unreadCount = getClientChatUnreadCount();
  
  if (unreadCount > 0) {
    badge.textContent = unreadCount;
    badge.style.display = 'inline-flex';
    badge.classList.add('visible');
  } else {
    badge.style.display = 'none';
    badge.classList.remove('visible');
  }
};

// Renderizar sección de chat de soporte general
function renderGeneralSupportChatSection() {
  const container = document.getElementById('general-support-chat-container');
  if (!container) return;

  const btn = document.getElementById('general-support-chat-send-btn');
  const textarea = document.getElementById('general-support-chat-new-msg');

  if (nombreEmpresaLogged === 'todos') {
    container.innerHTML = `<div style="text-align: center; color: var(--text-muted); font-style: italic; font-size: 0.85rem; padding: 2rem 0;">Por favor, selecciona una empresa específica en la parte superior para chatear con soporte.</div>`;
    if (btn) btn.disabled = true;
    if (textarea) {
      textarea.disabled = true;
      textarea.value = '';
      textarea.placeholder = "Selecciona una empresa específica para chatear...";
    }
    return;
  }

  if (btn) btn.disabled = false;
  if (textarea) {
    textarea.disabled = false;
    textarea.placeholder = "Escribe tu mensaje para soporte técnico aquí...";
  }

  const activeSandbox = isTestModeActive();
  // Buscar el ticket de soporte general del cliente
  let chatTicket = tickets.find(t => t.categoria === 'Soporte General' && isTestData(t) === activeSandbox && (String(t.cliente || '').toLowerCase().trim() === nombreEmpresaLogged || String(t.solicitante || '').toLowerCase().trim() === nombreEmpresaLogged));
  
  if (chatTicket) {
    markClientChatAsRead();
    try { window.updateClientSidebarChatBadge(); } catch(e) {}
  } else {
    // Si no existe, se creará al enviar el primer mensaje, por ahora mostramos estado vacío
    container.innerHTML = `<div style="text-align: center; color: var(--text-muted); font-style: italic; font-size: 0.85rem; padding: 2rem 0;">No hay mensajes en este chat de soporte. Escribe un mensaje abajo para iniciar.</div>`;
    return;
  }

  const currentClientName = nombreEmpresaLogged || 'Cliente';

  const listHtml = (chatTicket.comentariosClientes && chatTicket.comentariosClientes.length > 0)
    ? chatTicket.comentariosClientes.map(c => {
        const isMe = c.usuario === currentClientName || c.usuario === 'Cliente' || String(c.usuario || '').toLowerCase().includes(String(currentClientName).toLowerCase());
        const alignStyle = isMe
          ? 'align-self: flex-end; background: rgba(232, 130, 12, 0.08); border-left: 3px solid var(--accent);'
          : 'align-self: flex-start; background: var(--bg-hover); border-left: 3px solid var(--border);';
        
        return `
          <div style="max-width: 85%; padding: 0.6rem 0.8rem; border-radius: 8px; box-shadow: var(--shadow-sm); ${alignStyle}">
            <div style="display: flex; justify-content: space-between; gap: 1rem; margin-bottom: 0.25rem; align-items: center;">
              <span style="font-weight: 700; font-size: 0.75rem; color: ${isMe ? 'var(--accent)' : 'var(--blue)'};">${c.usuario}</span>
              <span style="font-size: 0.65rem; color: var(--text-muted); font-family: monospace;">${formatFechaHoraAmigable(c.fecha)}</span>
            </div>
            <div style="font-size: 0.85rem; white-space: pre-wrap; color: var(--text-primary); line-height: 1.35; font-family: inherit;">${c.texto}</div>
          </div>
        `;
      }).join('')
    : `<div style="text-align: center; color: var(--text-muted); font-style: italic; font-size: 0.85rem; padding: 2rem 0;">No hay mensajes en este chat de soporte. Escribe un mensaje abajo para iniciar.</div>`;

  container.innerHTML = listHtml;
  container.scrollTop = container.scrollHeight;
}

// Enviar un mensaje en el chat de soporte general
window.enviarMensajeSoporteGeneral = async function() {
  const textarea = document.getElementById('general-support-chat-new-msg');
  if (!textarea) return;
  const text = textarea.value.trim();
  if (!text) return;

  const currentClientName = nombreEmpresaLogged || 'Cliente';

  const activeSandbox = isTestModeActive();

  // Buscar o crear ticket de soporte general
  let chatTicket = tickets.find(t => t.categoria === 'Soporte General' && isTestData(t) === activeSandbox && (String(t.cliente || '').toLowerCase().trim() === nombreEmpresaLogged || String(t.solicitante || '').toLowerCase().trim() === nombreEmpresaLogged));
  
  if (!chatTicket) {
    chatTicket = {
      id: 'chat_' + Math.random().toString(36).substring(2, 15),
      folio: activeSandbox ? 'PRUEBA-SOP-' + Math.random().toString(36).substring(2, 6).toUpperCase() : 'SOP-' + Math.random().toString(36).substring(2, 6).toUpperCase(),
      fecha: new Date().toISOString(),
      fechaCreacion: new Date().toISOString(),
      asunto: activeSandbox ? '[PRUEBA] Chat de Soporte General' : 'Chat de Soporte General',
      cliente: nombreEmpresaLogged,
      solicitante: nombreEmpresaLogged,
      categoria: 'Soporte General',
      prioridad: 'Media',
      estado: 'Abierto',
      descripcion: 'Canal de comunicación directa con soporte de Eurorep.',
      comentariosClientes: [],
      comentariosInternos: [],
      esPrueba: activeSandbox,
      notas: activeSandbox ? JSON.stringify({ esPrueba: true }) : ''
    };
    tickets.push(chatTicket);
  }

  const activeUser = simUser || currentSession;
  const userName = activeUser ? activeUser.nombre : 'Cliente';
  const companyCapitalized = activeUser ? (activeUser.empresa || activeUser.nombre) : 'Cliente';
  const commentAuthor = `${companyCapitalized} (${userName})`;

  const nuevoMensaje = {
    usuario: commentAuthor,
    fecha: new Date().toISOString(),
    texto: text
  };

  if (!chatTicket.comentariosClientes) {
    chatTicket.comentariosClientes = [];
  }
  chatTicket.comentariosClientes.push(nuevoMensaje);
  chatTicket.fechaModificacion = new Date().toISOString();
  chatTicket.modificadoPor = commentAuthor;

  // Guardar localmente
  try {
    localStorage.setItem('sapi_tickets', JSON.stringify(tickets));
  } catch (err) {
    console.error('Error al guardar localmente:', err);
  }

  // Limpiar e inmediatamente re-renderizar
  textarea.value = '';
  markClientChatAsRead();
  doRender();

  // Guardar en Supabase
  if (window.supabaseClient) {
    try {
      await window.pushToSupabase('tickets', chatTicket);
      showToast('Mensaje enviado a soporte.', 'success');
    } catch (err) {
      console.error('Error al guardar mensaje en Supabase:', err);
      showToast('Error al enviar mensaje.', 'error');
    }
  }
};

// Registrar Service Worker para soporte PWA (sólo en producción, no en localhost)
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    if (!location.hostname.includes('localhost') && !location.hostname.includes('127.0.0.1')) {
      navigator.serviceWorker.register('/sw.js')
        .then(reg => console.log('[PWA] Service Worker registrado con éxito:', reg.scope))
        .catch(err => console.error('[PWA] Fallo al registrar Service Worker:', err));
    }
  });
}

// Subir y asociar comprobante de pago PDF a un ticket existente
window.subirComprobantePago = async function(ticketId, fileInput) {
  const file = fileInput.files[0];
  if (!file) return;

  if (file.type !== 'application/pdf') {
    showToast('Por favor selecciona un archivo PDF válido.', 'error');
    return;
  }

  const t = tickets.find(x => x.id === ticketId);
  if (!t) {
    showToast('Ticket no encontrado.', 'error');
    return;
  }

  showToast('Procesando comprobante...', 'info');

  const reader = new FileReader();
  reader.onload = async function(e) {
    const base64 = e.target.result;
    t.comprobantePago = base64;
    t.fechaModificacion = new Date().toISOString();
    t.modificadoPor = (typeof currentSession !== 'undefined' && currentSession?.nombre) || 'Cliente';

    // Guardar en Supabase
    if (window.supabaseClient) {
      try {
        await window.pushToSupabase('tickets', t);
      } catch (err) {
        console.error('Error al guardar comprobante en Supabase:', err);
      }
    }

    localStorage.setItem('sapi_tickets', JSON.stringify(tickets));
    showToast('Comprobante de pago subido correctamente.', 'success');
    abrirDetalleTicketCliente(ticketId);
  };
  reader.readAsDataURL(file);
};

window.agregarComentarioCliente = async function(ticketId) {
  const textarea = document.getElementById('chat-new-comment-externo');
  if (!textarea) return;
  const text = textarea.value.trim();
  if (!text) return;

  const t = tickets.find(x => x.id === ticketId);
  if (!t) {
    showToast('Ticket no encontrado.', 'error');
    return;
  }

  const activeUser = (typeof simUser !== 'undefined' && simUser) ? simUser : (typeof currentSession !== 'undefined' ? currentSession : null);
  const userName = activeUser ? activeUser.nombre : 'Cliente';

  const now = new Date().toISOString();
  const nuevoMensaje = {
    usuario: userName,
    fecha: now,
    texto: text
  };

  if (!t.comentariosClientes) {
    t.comentariosClientes = [];
  }
  t.fechaModificacion = now;
  t.modificadoPor = userName;

  if (window.supabaseClient) {
    try {
      const tClone = JSON.parse(JSON.stringify(t));
      if (!tClone.comentariosClientes) tClone.comentariosClientes = [];
      tClone.comentariosClientes.push(nuevoMensaje);
      tClone.fechaModificacion = now;
      tClone.modificadoPor = userName;
      
      await window.pushToSupabase('tickets', tClone);
      
      t.comentariosClientes.push(nuevoMensaje);
      localStorage.setItem('sapi_tickets', JSON.stringify(tickets));
      showToast('Comentario enviado.', 'success');
      
      // Refrescar modal de detalle en cliente
      abrirDetalleTicketCliente(ticketId);
    } catch (err) {
      console.error('Error al guardar comentario en Supabase:', err);
      showToast('Error al guardar el comentario. Verifica tu conexión.', 'error');
    }
  } else {
    t.comentariosClientes.push(nuevoMensaje);
    localStorage.setItem('sapi_tickets', JSON.stringify(tickets));
    showToast('Comentario guardado localmente.', 'success');
    abrirDetalleTicketCliente(ticketId);
  }
};

window.crearModalVisorManualClienteSiNoExiste = function() {
  let overlay = document.getElementById('modal-visor-manual-cliente-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'modal-visor-manual-cliente-overlay';
    overlay.className = 'modal-overlay';
    overlay.style.zIndex = '999999';
    overlay.setAttribute('onclick', 'window.cerrarVisorManualCliente(event)');
    overlay.innerHTML = `
      <div class="modal" onclick="event.stopPropagation()" style="max-width: 1150px; width: 95vw; height: 90vh; max-height: 90vh; display: flex; flex-direction: column; background: var(--bg-card, #1e293b); color: var(--text-primary, #f8fafc); border: 1px solid var(--border, rgba(255,255,255,0.1)); border-radius: 14px; overflow: hidden; box-shadow: 0 20px 45px rgba(0,0,0,0.6);">
        <div class="modal-header" style="padding: 0.85rem 1.25rem; background: var(--bg-secondary, #1a1d27); border-bottom: 1px solid var(--border, rgba(255,255,255,0.1)); display: flex; justify-content: space-between; align-items: center; flex-shrink: 0; gap: 1rem;">
          <div style="display: flex; align-items: center; gap: 0.75rem; min-width: 0;">
            <div style="width: 36px; height: 36px; border-radius: 8px; background: rgba(37,99,235,0.15); color: var(--primary, #2563eb); display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
              <i data-lucide="book-open" style="width: 18px; height: 18px;"></i>
            </div>
            <div style="min-width: 0;">
              <h2 style="margin: 0; font-size: 1.05rem; font-weight: 700; color: var(--text-primary, #f8fafc); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Manual del Cliente (SAPI)</h2>
              <div style="font-size: 0.75rem; color: var(--text-muted, #94a3b8); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Visor interactivo oficial para clientes</div>
            </div>
          </div>
          <div style="display: flex; align-items: center; gap: 0.5rem; flex-shrink: 0;">
            <button type="button" class="btn-secondary" onclick="window.imprimirManualClienteIframe()" title="Imprimir manual" style="padding: 0.4rem 0.75rem; font-size: 0.8rem; font-weight: 600; display: inline-flex; align-items: center; gap: 0.35rem; border-radius: 8px; cursor: pointer; border: 1px solid var(--border, rgba(255,255,255,0.1)); background: var(--bg-card, #1e293b); color: var(--text-primary, #f8fafc);">
              <i data-lucide="printer" style="width: 14px; height: 14px;"></i>
              <span>Imprimir</span>
            </button>
            <a href="manuales/manual_cliente.pdf" download class="btn-secondary" title="Descargar documento PDF" style="padding: 0.4rem 0.75rem; font-size: 0.8rem; font-weight: 600; text-decoration: none; display: inline-flex; align-items: center; gap: 0.35rem; border-radius: 8px; cursor: pointer; border: 1px solid var(--border, rgba(255,255,255,0.1)); background: var(--bg-card, #1e293b); color: var(--text-primary, #f8fafc);">
              <i data-lucide="download" style="width: 14px; height: 14px;"></i>
              <span>Descargar PDF</span>
            </a>
            <a href="manuales/manual_cliente.html" target="_blank" class="btn-secondary" title="Abrir en pestaña nueva" style="padding: 0.4rem 0.75rem; font-size: 0.8rem; font-weight: 600; text-decoration: none; display: inline-flex; align-items: center; gap: 0.35rem; border-radius: 8px; cursor: pointer; border: 1px solid var(--border, rgba(255,255,255,0.1)); background: var(--bg-card, #1e293b); color: var(--text-primary, #f8fafc);">
              <i data-lucide="external-link" style="width: 14px; height: 14px;"></i>
              <span>Pestaña Nueva</span>
            </a>
            <button type="button" class="modal-close" onclick="window.cerrarVisorManualCliente()" style="background: transparent; border: none; color: var(--text-muted); font-size: 1.3rem; cursor: pointer; padding: 0.2rem 0.4rem; line-height: 1; border-radius: 6px; margin-left: 0.25rem;" title="Cerrar visor">✕</button>
          </div>
        </div>
        <div class="modal-body" style="flex: 1; padding: 0; overflow: hidden; background: #ffffff; position: relative; display: flex; flex-direction: column;">
          <div id="modal-visor-manual-cliente-loading" style="position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; background: var(--bg-card, #1e293b); color: var(--text-muted, #94a3b8); z-index: 2; transition: opacity 0.2s ease;">
            <div class="spinner" style="width: 32px; height: 32px; border: 3px solid rgba(37,99,235,0.2); border-top-color: var(--primary, #2563eb); border-radius: 50%; animation: spin 0.8s linear infinite; margin-bottom: 0.75rem;"></div>
            <div style="font-size: 0.85rem; font-weight: 500;">Cargando documento en pantalla...</div>
          </div>
          <iframe id="modal-visor-manual-cliente-iframe" src="about:blank" style="width: 100%; height: 100%; border: none; flex: 1; background: #ffffff;" title="Manual del Cliente SAPI"></iframe>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
  }
  return overlay;
};

window.abrirVisorManualCliente = function() {
  const overlay = window.crearModalVisorManualClienteSiNoExiste();
  if (!overlay) return;

  const iframe = document.getElementById('modal-visor-manual-cliente-iframe');
  const loading = document.getElementById('modal-visor-manual-cliente-loading');

  if (loading) {
    loading.style.display = 'flex';
    loading.style.opacity = '1';
  }

  if (iframe) {
    iframe.onload = function() {
      if (loading) {
        loading.style.opacity = '0';
        setTimeout(function() {
          loading.style.display = 'none';
        }, 200);
      }
    };
    iframe.src = 'manuales/manual_cliente.html';
  }

  overlay.classList.add('open');
  overlay.style.display = 'flex';
  overlay.style.visibility = 'visible';
  overlay.style.opacity = '1';
  overlay.style.pointerEvents = 'auto';
  overlay.style.zIndex = '999999';
  document.body.style.overflow = 'hidden';

  if (typeof lucide !== 'undefined' && lucide.createIcons) {
    try { lucide.createIcons({ root: overlay }); } catch(e) {}
  }
};

window.cerrarVisorManualCliente = function(e) {
  if (e && e.target) {
    const isOverlay = e.target.id === 'modal-visor-manual-cliente-overlay' || e.target.classList.contains('modal-overlay');
    const isCloseBtn = e.target.classList.contains('modal-close') || e.target.closest('.modal-close');
    if (!isOverlay && !isCloseBtn) return;
  }
  const overlay = document.getElementById('modal-visor-manual-cliente-overlay');
  if (overlay) {
    overlay.classList.remove('open');
    overlay.style.display = 'none';
    overlay.style.visibility = 'hidden';
    overlay.style.opacity = '0';
    overlay.style.pointerEvents = 'none';
    document.body.style.overflow = '';
  }
  const iframe = document.getElementById('modal-visor-manual-cliente-iframe');
  if (iframe) {
    iframe.src = 'about:blank';
  }
};

window.imprimirManualClienteIframe = function() {
  const iframe = document.getElementById('modal-visor-manual-cliente-iframe');
  if (iframe && iframe.contentWindow) {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      return;
    } catch(err) {
      console.warn('Error al imprimir iframe cliente:', err);
    }
  }
  window.print();
};




