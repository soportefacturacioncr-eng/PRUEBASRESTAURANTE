// ==========================================
// 1. CONFIGURACIÓN DE FIREBASE Y SERVICIOS
// ==========================================
const firebaseConfig = {
    apiKey: "AIzaSyDaVZY3c9ehOl2CZjocKmp_qMfiRECMSuk",
    authDomain: "rest-cusko.firebaseapp.com",
    projectId: "rest-cusko",
    storageBucket: "rest-cusko.firebasestorage.app",
    messagingSenderId: "901515726022",
    appId: "1:901515726022:web:998984ec30b08bc98a9bc7",
    measurementId: "G-3Q94Z2S24L"
};

if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
    // 🚀 Activamos persistencia offline con soporte para múltiples pestañas
    firebase.firestore().enablePersistence({ synchronizeTabs: true }).catch(err => {
        console.warn("Persistencia offline no disponible:", err);
    });
}
window.dbNube = firebase.firestore();
window.dbNube = firebase.firestore();

// 🔥 ELIMINADOR DE CACHÉ REBELDE (Destruye el Service Worker que bloquea el Tiempo Real en celulares)
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(function(registrations) {
        for(let registration of registrations) {
            registration.unregister();
            console.log('✅ Caché móvil eliminado y comunicación liberada');
        }
    });
}

// ==========================================
// PARCHE NINJA iOS: RECONEXIÓN FORZADA DE FIREBASE
// ==========================================
document.addEventListener('visibilitychange', function() {
    // Cuando el mesero desbloquea el iPhone o vuelve a la pestaña del POS
    if (document.visibilityState === 'visible' && typeof window.dbNube !== 'undefined') {
        console.log('⚡ Dispositivo despertó: Forzando reconexión del túnel de Firebase...');
        window.dbNube.enableNetwork().catch(err => console.error("Fallo reconexión iOS:", err));
    }
});

window.addEventListener('online', function() {
    // Cuando el dispositivo recupera la señal Wi-Fi
    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.enableNetwork();
    }
});

// ==========================================
// 2. BASES DE DATOS GLOBALES Y SEGURIDAD (MODO MIXTO / OFFLINE-FIRST)
// ==========================================
// 🚫 SE ELIMINA LA DEPENDENCIA DE LOCALSTORAGE PARA DATOS CRÍTICOS
window.baseDeDatosComandas = {}; // Se llenará estrictamente en tiempo real desde la nube
window.ventasDelDia = [];        // Se llenará estrictamente en tiempo real desde la nube

window.elementoActivoId = null; 
window.zonaActivaModal = null; 

window.catalogoMenu = [];
window.dbCategoriasBase = [];
window.dbSubcategorias = [];
window.dbModificadores = [];
window.dbExtras = [];

window.configuracionSistema = { 
    nombre: "", dueno: "", cedula: "", telefono: "", piePagina: "", ipRestaurante: "", bloquearRed: false 
};

window.cajeroActual = "Cajero Principal"; 
window.rolActual = localStorage.getItem('rolUsuarioPOS') || 'manager'; // Mantenemos solo el rol de sesión local
window.consecutivoCocinaGlobal = 1; // Este valor será inyectado asíncronamente más adelante

window.variantesTemporales = [];
window.filtroActualCategoria = "Todas";
window.filtroActualSubcategoria = "";

// 🔒 CANDADOS DE PROTECCIÓN ANTI-BORRADO
window.estadoSincronizacion = { comandasListas: false, ventasListas: false };

// 🚀 GUARDADO MIXTO OPTIMISTA (Escritura local inmediata, sincronización en fondo en 2-5 segundos)
window.guardarBDComandas = function() {
    // SOLO opera si ya descargó los datos iniciales para evitar sobreescrituras por latencia
    if (typeof window.dbNube !== 'undefined' && window.estadoSincronizacion.comandasListas) {
        
        // Ejecución asíncrona no bloqueante: la interfaz continúa en 0 milisegundos
        window.dbNube.collection("estado_restaurante")
            .doc("comandas_activas")
            .set(window.baseDeDatosComandas)
            .then(() => {
                // Sincronización exitosa en segundo plano
                console.log("☁️ Sincronización en la nube completada con éxito.");
            })
            .catch((err) => {
                console.error("Error en sincronización de fondo Firebase:", err);
                // Si la red fluctúa, la caché interna retiene los cambios de forma segura
                if (typeof window.mostrarNotificacion === 'function') {
                    window.mostrarNotificacion("⚠️ Cambios retenidos localmente. Esperando red.", "advertencia");
                }
            });

    } else {
        console.warn("⏳ Intento de guardado bloqueado: Firebase aún no ha sincronizado el estado inicial.");
    }
};

// ==========================================
// 3. INVENTARIO DE ZONAS DINÁMICAS
// ==========================================
const zonasPorDefecto = [
    'Rancho', 'Barra Principal', 'Barra Isla', 'Barra L', 
    'Barras Laterales', 'Mesas Centro', 'Mesas Redondas', 'Mesas Entrada'
];

window.zonasRestaurante = JSON.parse(localStorage.getItem('zonasRestauranteList')) || zonasPorDefecto;

window.guardarZonas = function() {
    localStorage.setItem('zonasRestauranteList', JSON.stringify(window.zonasRestaurante));
    if (typeof window.guardarConfiguracionGlobalNube === 'function') window.guardarConfiguracionGlobalNube();
};

window.agregarZonaConfig = function() {
    const input = document.getElementById('input-nueva-zona');
    const nombreZona = input ? input.value.trim() : '';
    
    if (nombreZona !== "" && !window.zonasRestaurante.includes(nombreZona)) {
        window.zonasRestaurante.push(nombreZona);
        window.guardarZonas();
        if(input) input.value = "";
        if(typeof window.renderizarZonasMapa === 'function') window.renderizarZonasMapa();
        if(typeof window.renderizarZonasConfig === 'function') window.renderizarZonasConfig();
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Zona agregada correctamente.");
    }
};

window.eliminarZonaConfig = function(nombreZona) {
    if(confirm(`¿Seguro que deseas eliminar el área "${nombreZona}"?`)) {
        window.zonasRestaurante = window.zonasRestaurante.filter(z => z !== nombreZona);
        window.guardarZonas();
        if(typeof window.renderizarZonasMapa === 'function') window.renderizarZonasMapa();
        if(typeof window.renderizarZonasConfig === 'function') window.renderizarZonasConfig();
    }
};

window.renderizarZonasMapa = function() {
    const contenedorMapa = document.getElementById('contenedor-zonas-dinamicas');
    if (!contenedorMapa) return;
    contenedorMapa.innerHTML = '';

    window.zonasRestaurante.forEach(zona => {
        let cuentasActivas = Object.values(window.baseDeDatosComandas).filter(c => c && c.zona === zona).length;

        let icono = '📍';
        const nombreLower = zona.toLowerCase();
        if (nombreLower.includes('rancho')) icono = '🛖';
        else if (nombreLower.includes('barra')) icono = '🍷';
        else if (nombreLower.includes('mesa')) icono = '🍽️';
        else if (nombreLower.includes('isla')) icono = '🏝️';
        else if (nombreLower.includes('vip')) icono = '⭐';

        const btnMapa = document.createElement('button');
        btnMapa.type = "button";
        btnMapa.className = 'btn-asiento-grid';
        btnMapa.style.cssText = 'height: 115px; font-size: 1.1rem; background: var(--color-blanco); box-shadow: var(--sombra-suave); position: relative; border: 2px solid var(--color-borde); display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 8px;';
        
        let htmlInner = `<span style="font-size: 2.2rem;">${icono}</span> <span style="font-weight: 700; text-align: center; line-height: 1.1;">${zona}</span>`;
        
        if (cuentasActivas > 0) {
            btnMapa.style.borderColor = 'var(--color-exito)';
            htmlInner += `<span style="position: absolute; top: 10px; right: 10px; background: var(--color-peligro); color: white; border-radius: 50%; width: 28px; height: 28px; font-size: 14px; display: flex; align-items: center; justify-content: center; font-weight: bold; box-shadow: 0 2px 4px rgba(0,0,0,0.3);">${cuentasActivas}</span>`;
        }
        
        btnMapa.innerHTML = htmlInner;
        btnMapa.onclick = () => { if(typeof window.abrirModalZona === 'function') window.abrirModalZona(zona); };
        contenedorMapa.appendChild(btnMapa);
    });
};

window.renderizarZonasConfig = function() {
    const listaConfig = document.getElementById('lista-zonas-config');
    if (!listaConfig) return;
    
    listaConfig.innerHTML = window.zonasRestaurante.map(zona => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:15px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; margin-bottom:10px;">
            <strong style="color:var(--color-primario); font-size:1.1rem;">${zona}</strong>
            <button type="button" onclick="window.eliminarZonaConfig('${zona}')" style="background:#ef4444; color:white; border:none; padding:8px 15px; border-radius:6px; cursor:pointer; font-weight:bold;">🗑️ Borrar</button>
        </div>`).join('');
};

// ==========================================
// 4. VISTAS E INTERACTIVIDAD DE CUENTAS
// ==========================================
window.cambiarVista = function(vista) {
    if (vista === 'creditos' && !document.getElementById('vista-creditos')) {
        if (typeof window.inicializarModuloCreditos === 'function') window.inicializarModuloCreditos();
    }

    document.querySelectorAll('.contenedor-modulo-vista').forEach(v => v.classList.add('oculto'));
    document.querySelectorAll('.btn-nav-link').forEach(b => b.classList.remove('activo'));
    
    const vistaDestino = document.getElementById(`vista-${vista}`);
    if (vistaDestino) vistaDestino.classList.remove('oculto');
    
    const btnActivo = document.getElementById(`btn-vista-${vista}`);
    if (btnActivo) btnActivo.classList.add('activo');

    if (vista === 'mapa' && typeof window.renderizarZonasMapa === 'function') window.renderizarZonasMapa();
    else if (vista === 'cuentas') window.renderizarCuentasGlobales();
    else if (vista === 'articulos' && typeof window.actualizarTablaArticulos === 'function') window.actualizarTablaArticulos();
    else if (vista === 'ventas' && typeof window.renderizarVentasDia === 'function') window.renderizarVentasDia();
    else if (vista === 'sistema' && typeof window.cargarConfiguracionSistemaUI === 'function') window.cargarConfiguracionSistemaUI();
};

window.abrirModalZona = function(nombreZona) {
    window.zonaActivaModal = nombreZona.trim(); 
    const modal = document.getElementById('modal-seleccion-zona');
    if (!modal) return;
    document.getElementById('titulo-modal-zona').innerText = 'Área: ' + nombreZona.toUpperCase();
    
    const inputNombre = document.getElementById('input-nueva-cuenta');
    if (inputNombre) {
        inputNombre.value = ""; 
        // 🚀 Limpiamos la memoria para no arrastrar clientes de otras mesas
        inputNombre.dataset.clienteId = "";
        inputNombre.dataset.clienteTel = "";
        inputNombre.dataset.clienteEmail = "";
        
        inputNombre.setAttribute("autocomplete", "off");
        
        inputNombre.onkeyup = function() { window.filtrarClientesParaNuevaCuenta(this.value); };
        inputNombre.onclick = function() { window.filtrarClientesParaNuevaCuenta(this.value); };
        
        let dropdown = document.getElementById('dropdown-nueva-cuenta');
        if (!dropdown) {
            inputNombre.parentNode.style.position = 'relative';
            dropdown = document.createElement('div');
            dropdown.id = 'dropdown-nueva-cuenta';
            dropdown.style.cssText = 'display:none; position:absolute; top:100%; left:0; width:100%; background:white; border:1px solid #cbd5e1; border-radius:0 0 12px 12px; max-height:200px; overflow-y:auto; z-index:99999; box-shadow:0 10px 25px -5px rgba(0,0,0,0.2);';
            inputNombre.parentNode.appendChild(dropdown);
        }
        dropdown.style.display = 'none';
    }

    window.renderizarCuentasEnZonaActiva();
    modal.classList.remove('oculto');
    setTimeout(() => {
        if(inputNombre) inputNombre.focus();
    }, 100);
};

// 🚀 BUSCADOR UNIFICADO (Busca Empleados y Clientes al igual que facturación)
window.filtrarClientesParaNuevaCuenta = function(texto) {
    const dropdown = document.getElementById('dropdown-nueva-cuenta');
    if(!dropdown) return;
    const q = texto.toLowerCase().trim();

    let coincidenciasClientes = [];
    let coincidenciasEmpleados = [];

    if (q === "") {
        coincidenciasClientes = window.dbClientesCredito || [];
    } else {
        coincidenciasClientes = (window.dbClientesCredito || []).filter(c => c.nombre.toLowerCase().includes(q) || (c.telefono && c.telefono.includes(q)));
    }

    if (window.dbUsuariosSistema) {
        let empleadosActivos = window.dbUsuariosSistema.filter(u => u.nombre !== 'Manager Principal');
        if (q === "") {
            coincidenciasEmpleados = empleadosActivos;
        } else {
            coincidenciasEmpleados = empleadosActivos.filter(u => u.nombre.toLowerCase().includes(q) || (u.telefono && u.telefono.includes(q)));
        }
    }

    if (coincidenciasClientes.length === 0 && coincidenciasEmpleados.length === 0) {
        dropdown.innerHTML = `<div style="padding:12px; text-align:center; color:#64748b; font-size:0.9rem;"><i>Presione 'Abrir Cuenta' para registrar a "${texto || 'Cliente General'}"</i></div>`;
    } else {
        let html = '';
        
        coincidenciasEmpleados.forEach(e => {
            let n = e.nombre.replace(/'/g, "\\'");
            let clienteExistente = (window.dbClientesCredito || []).find(c => c.nombre.toLowerCase() === e.nombre.toLowerCase());
            let idUsar = clienteExistente ? clienteExistente.id : '';

            html += `<div style="padding:12px 15px; border-bottom:1px solid #e2e8f0; cursor:pointer; display:flex; justify-content:space-between; align-items:center; transition:background 0.2s; background:#f0fdf4;" onmouseover="this.style.background='#dcfce7'" onmouseout="this.style.background='#f0fdf4'" onclick="window.aplicarClienteNuevaCuenta('${idUsar}', '${n}', '${e.telefono||''}', '${e.correo||''}')">
                <div>
                    <strong style="color:#166534;">${e.nombre}</strong>
                    <span style="background:#bbf7d0; color:#166534; font-size:0.7rem; padding:2px 6px; border-radius:10px; margin-left:8px; font-weight:bold;">🧑‍🍳 EMPLEADO</span>
                </div>
                <span style="color:#64748b; font-size:0.85rem;">📞 ${e.telefono||'Sin tel'}</span>
            </div>`;
        });

        coincidenciasClientes.forEach(c => {
            let esEmpleado = coincidenciasEmpleados.some(e => e.nombre.toLowerCase() === c.nombre.toLowerCase());
            if (esEmpleado) return;

            let n = c.nombre.replace(/'/g, "\\'");
            html += `<div style="padding:12px 15px; border-bottom:1px solid #e2e8f0; cursor:pointer; display:flex; justify-content:space-between; align-items:center; transition:background 0.2s; background:white;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='white'" onclick="window.aplicarClienteNuevaCuenta('${c.id}', '${n}', '${c.telefono||''}', '${c.email||''}')">
                <strong style="color:var(--color-primario);">${c.nombre}</strong>
                <span style="color:#64748b; font-size:0.85rem;">📞 ${c.telefono||'Sin tel'}</span>
            </div>`;
        });
        dropdown.innerHTML = html;
    }
    dropdown.style.display = 'block';
};

window.aplicarClienteNuevaCuenta = function(id, nom, tel, email) {
    const input = document.getElementById('input-nueva-cuenta');
    const dropdown = document.getElementById('dropdown-nueva-cuenta');
    if(input) {
        input.value = nom;
        // 🚀 Guardamos temporalmente los datos en el input
        input.dataset.clienteId = id;
        input.dataset.clienteTel = tel;
        input.dataset.clienteEmail = email;
        input.focus();
    }
    if(dropdown) dropdown.style.display = 'none';
};

// Ocultar buscador si se hace clic afuera
document.addEventListener('click', function(e) {
    if (e.target && e.target.id !== 'input-nueva-cuenta') {
        const d = document.getElementById('dropdown-nueva-cuenta');
        if(d) d.style.display = 'none';
    }
});

window.cerrarModalZona = function() {
    window.zonaActivaModal = null;
    const modal = document.getElementById('modal-seleccion-zona');
    if (modal) modal.classList.add('oculto');
    
    const dropdown = document.getElementById('dropdown-nueva-cuenta');
    if (dropdown) dropdown.style.display = 'none';
};

window.renderizarCuentasEnZonaActiva = function() {
    const grid = document.getElementById('grid-cuentas-zona');
    if (!grid) return;
    grid.innerHTML = ''; 
    
    const cuentasDeZona = Object.values(window.baseDeDatosComandas).filter(c => c && c.zona === window.zonaActivaModal);

    if (cuentasDeZona.length === 0) {
        grid.innerHTML = '<p style="color:#7f8c8d; grid-column: 1/-1;">No hay cuentas activas en esta área.</p>';
        return;
    }

    cuentasDeZona.forEach(cuenta => {
        if(!cuenta) return;
        
        // 🚀 DETALLE DE AUDITORÍA: Muestra quién y a qué hora abrió la mesa
        let infoApertura = cuenta.horaApertura 
            ? `<div style="font-size:0.75rem; color:#64748b; margin-top:5px; text-align:center; line-height:1.2; background:#f1f5f9; padding:4px; border-radius:6px; width:95%;">🧑‍🍳 ${cuenta.mesero || 'General'}<br>🕒 ${cuenta.fechaApertura} | ${cuenta.horaApertura}</div>` 
            : `<div style="font-size:0.75rem; color:#64748b; margin-top:5px; text-align:center; background:#f1f5f9; padding:4px; border-radius:6px; width:95%;">🧑‍🍳 ${cuenta.mesero || 'General'}</div>`;

        let btn = document.createElement('div');
        btn.className = `btn-asiento-grid estado-ocupado`;
        btn.style.height = 'auto';
        btn.style.minHeight = '120px';
        btn.style.position = 'relative';
        btn.style.cursor = 'pointer';
        btn.style.paddingBottom = '8px';
        
        // Se actualizó para usar el diseño con la "x" que enviaste en el CSS
        btn.innerHTML = `
            <button type="button" class="btn-eliminar-cuenta" onclick="event.stopPropagation(); window.confirmarEliminarCuenta('${cuenta.id}', '${cuenta.nombre}')" title="Eliminar cuenta por error">✖</button>
            <div style="display:flex; flex-direction:column; justify-content:center; align-items:center; height:100%; width:100%;">
                <span style="font-size:1.1rem; font-weight:bold; width:85%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; text-align:center; padding-top:5px;">${cuenta.nombre}</span>
                <span style="font-size:1rem; color:var(--color-acento); margin-top:5px; text-align:center; font-weight:900;">₡${(cuenta.total || 0).toFixed(0)}</span>
                <span style="font-size:0.8rem; margin-top:3px; opacity:0.8; text-align:center; margin-bottom:5px;">${cuenta.articulos ? cuenta.articulos.length : 0} Items</span>
                ${infoApertura}
            </div>
        `;
        btn.onclick = () => { window.cerrarModalZona(); if(typeof window.prepararComanda === 'function') window.prepararComanda(cuenta.id); };
        grid.appendChild(btn);
    });
};

window.confirmarEliminarCuenta = function(idComanda, nombre) {
    if(confirm(`¿Estás seguro de eliminar la cuenta de "${nombre}" creada por error?\n\nEsta acción borrará la mesa inmediatamente.`)) {
        delete window.baseDeDatosComandas[idComanda];
        window.guardarBDComandas();
        window.renderizarCuentasEnZonaActiva();
        if(typeof window.renderizarZonasMapa === 'function') window.renderizarZonasMapa();
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Cuenta eliminada con éxito");
    }
};

window.crearCuentaEnZonaActiva = function() {
    const inputNombre = document.getElementById('input-nueva-cuenta');
    if (!inputNombre) return;
    let nombreCuenta = inputNombre.value.trim() === "" ? "Cliente General" : inputNombre.value.trim();
    const idUnico = 'cta_' + Date.now();

    const ahora = new Date();
    const fechaAperturaF = ahora.toLocaleDateString('es-CR');
    const horaAperturaF = ahora.toLocaleTimeString('es-CR', { hour: '2-digit', minute: '2-digit' });

    window.baseDeDatosComandas[idUnico] = { 
        id: idUnico, 
        zona: window.zonaActivaModal, 
        nombre: nombreCuenta, 
        // 🚀 HEREDAMOS LOS DATOS DEL CLIENTE A LA MESA
        clienteId: inputNombre.dataset.clienteId || "",
        clienteTelefono: inputNombre.dataset.clienteTel || "",
        clienteEmail: inputNombre.dataset.clienteEmail || "",
        mesero: window.cajeroActual, 
        fechaApertura: fechaAperturaF,
        horaApertura: horaAperturaF,
        articulos: [], 
        total: 0, 
        aplicaServicio: false 
    };
    window.guardarBDComandas();
    window.cerrarModalZona();
    if(typeof window.prepararComanda === 'function') window.prepararComanda(idUnico);
};

window.renderizarCuentasGlobales = function() {
    const grid = document.getElementById('contenedor-cuentas-globales');
    if (!grid) return;
    grid.innerHTML = '';
    
    const todasLasCuentas = Object.values(window.baseDeDatosComandas).filter(c => c);

    if (todasLasCuentas.length === 0) {
        grid.innerHTML = '<p style="color:#7f8c8d; font-size:1.1rem;">No hay ninguna cuenta activa en este momento.</p>';
        return;
    }

    todasLasCuentas.forEach(cuenta => {
        if(!cuenta) return;
        
        // 🚀 DETALLE DE AUDITORÍA: Muestra quién y a qué hora abrió la mesa en la vista global
        let infoApertura = cuenta.horaApertura 
            ? `<div style="font-size:0.8rem; color:#64748b; margin-top:8px; text-align:center; line-height:1.2; background:#f1f5f9; padding:6px; border-radius:6px; width:90%; border:1px dashed #cbd5e1;">🧑‍🍳 ${cuenta.mesero || 'General'}<br>🕒 ${cuenta.fechaApertura} | ${cuenta.horaApertura}</div>` 
            : `<div style="font-size:0.8rem; color:#64748b; margin-top:8px; text-align:center; background:#f1f5f9; padding:6px; border-radius:6px; width:90%; border:1px dashed #cbd5e1;">🧑‍🍳 ${cuenta.mesero || 'General'}</div>`;

        let btn = document.createElement('button');
        btn.type = "button";
        btn.className = `btn-asiento-grid estado-ocupado`;
        btn.style.height = 'auto';
        btn.style.minHeight = '140px';
        btn.style.display = 'flex';
        btn.style.flexDirection = 'column';
        btn.style.alignItems = 'center';
        btn.style.justifyContent = 'center';
        btn.style.padding = '10px';
        
        btn.innerHTML = `
            <span style="font-size:0.8rem; background:rgba(0,0,0,0.1); padding:4px 10px; border-radius:10px; margin-bottom:5px; color: var(--color-primario);">${cuenta.zona.toUpperCase()}</span>
            <span style="font-size:1.1rem; font-weight:bold; width:100%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${cuenta.nombre}</span>
            <span style="font-size:1.1rem; color:var(--color-acento); margin-top:5px; font-weight:900;">₡${(cuenta.total || 0).toFixed(0)}</span>
            ${infoApertura}
        `;
        btn.onclick = () => window.abrirComandaDesdeFila(cuenta.id);
        grid.appendChild(btn);
    });
};

window.abrirComandaDesdeFila = function(idCuenta) {
    if(typeof window.prepararComanda === 'function') window.prepararComanda(idCuenta);
};

// ==========================================
// 5. AJUSTES: CATÁLOGO Y MOTOR CSV
// ==========================================

window.importarCatalogoCSV = function(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function(e) {
        const text = e.target.result;
        const lineas = text.split(/\r?\n/);
        
        if(lineas.length < 2) { alert("El archivo CSV está vacío o tiene formato incorrecto."); return; }

        let reemplazar = confirm("¿Deseas reemplazar TODO el catálogo actual por este archivo? \n\n[Aceptar] = Reemplazar todo\n[Cancelar] = Solo agregar platos nuevos");
        let nuevoMenu = reemplazar ? [] : [...window.catalogoMenu];
        
        let mapaProductos = {};
        if (!reemplazar) {
            nuevoMenu.forEach(p => {
                let idLimpio = p.nombre.toLowerCase().replace(/[^a-z0-9]/g, '');
                mapaProductos[idLimpio] = p;
            });
        }

        for(let i = 1; i < lineas.length; i++) {
            let linea = lineas[i].trim();
            if(!linea) continue;

            let columnas = linea.split(',');
            if(columnas.length < 5) continue;

            let categoria = columnas[0].trim().toUpperCase();
            let nombreItem = columnas[2].trim();
            let nombreVariante = columnas[3].trim();
            let precio = parseFloat(columnas[4].trim()) || 0;

            if (!nombreItem) continue;

            let idItem = nombreItem.toLowerCase().replace(/[^a-z0-9]/g, '');

            if (!mapaProductos[idItem]) {
                mapaProductos[idItem] = {
                    id: 'prod_' + Date.now() + Math.floor(Math.random() * 1000) + i,
                    nombre: nombreItem, categoria: categoria, precio: precio, 
                    variantes: [], listaTerminos: [], listaGuarniciones: [], listaExtras: []
                };
                nuevoMenu.push(mapaProductos[idItem]);
            }

            if (nombreVariante && nombreVariante !== '.' && nombreVariante.toLowerCase() !== 'unit') {
                let existeVar = mapaProductos[idItem].variantes.find(v => v.nombre.toLowerCase() === nombreVariante.toLowerCase());
                if(!existeVar) mapaProductos[idItem].variantes.push({ nombre: nombreVariante, precio: precio });
                mapaProductos[idItem].precio = 0; 
            }
        }

        window.catalogoMenu = nuevoMenu;
        window.guardarMenuConfig(); 
        window.renderizarListaPlatosConfig(); 
        if(typeof window.actualizarTablaArticulos === 'function') window.actualizarTablaArticulos();
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion(`✅ ${nuevoMenu.length} productos procesados del CSV.`, "exito");
        event.target.value = ''; 
    };
    reader.readAsText(file);
};

window.renderizarListaPlatosConfig = function() {
    let contenedor = document.getElementById('lista-platos-config');
    
    if (!contenedor) {
        const vistaSistema = document.getElementById('vista-sistema');
        if (vistaSistema) {
            vistaSistema.insertAdjacentHTML('beforeend', `<div id="lista-platos-config" style="margin-top:30px;"></div>`);
            contenedor = document.getElementById('lista-platos-config');
        } else return;
    }

    // Memoria del buscador para no perder el texto al re-renderizar
    let valorBuscador = document.getElementById('buscador-platos-config') ? document.getElementById('buscador-platos-config').value : '';

    let htmlFinal = `
        <div id="area-importar-csv" style="background:#eff6ff; border:2px dashed #3b82f6; padding:20px; border-radius:12px; margin-bottom:20px; text-align:center; box-shadow:0 4px 6px rgba(0,0,0,0.05);">
            <h3 style="margin:0 0 5px 0; color:#1e40af;">⚙️ Gestión del Catálogo de Productos</h3>
            <p style="font-size:0.9rem; color:#475569; margin:0 0 15px 0;">Importa tu inventario desde Excel o agrega platos manualmente.</p>
            
            <div style="display:flex; justify-content:center; gap:15px; flex-wrap:wrap; margin-bottom:20px;">
                <input type="file" id="input-csv-menu" accept=".csv" onchange="window.importarCatalogoCSV(event)" style="display:none;">
                <button type="button" class="btn-accion-primario" style="background:#2563eb; font-size:1rem; padding:12px 20px; border-radius:8px; box-shadow:0 4px 6px rgba(37,99,235,0.3);" onclick="document.getElementById('input-csv-menu').click()">📂 Importar CSV</button>
                <button type="button" class="btn-accion-primario" style="background:#10b981; font-size:1rem; padding:12px 20px; border-radius:8px; box-shadow:0 4px 6px rgba(16,185,129,0.3);" onclick="window.mostrarModalPlato(-1)">➕ Nuevo Plato Manual</button>
            </div>

            <div style="position:relative; max-width:600px; margin:0 auto;">
                <input type="text" id="buscador-platos-config" class="input-pos-control" placeholder="🔍 Buscar plato para editar..." onkeyup="window.filtrarBuscadorConfig(this.value)" value="${valorBuscador}" style="width:100%; border:2px solid #3b82f6; font-size:1.1rem; padding:12px; border-radius:10px; box-sizing:border-box;">
            </div>
        </div>
    `;

    let categoriasAgrupadas = {};
    window.catalogoMenu.forEach((plato, index) => {
        let cat = plato.categoria || 'SIN CATEGORÍA';
        if (!categoriasAgrupadas[cat]) categoriasAgrupadas[cat] = [];
        categoriasAgrupadas[cat].push({ plato, index });
    });

    for (let cat in categoriasAgrupadas) {
        let htmlItems = categoriasAgrupadas[cat].map(item => {
            let plato = item.plato;
            let txtPrecio = plato.variantes && plato.variantes.length > 0 ? `<span style="color:#f59e0b; font-size:0.85rem;">(Múltiples Variantes)</span>` : `₡${plato.precio}`;
            
            // Inyectamos las clases de búsqueda
            return `
            <div class="item-plato-config" data-nombre="${plato.nombre.replace(/"/g, '&quot;')}" style="display:flex; justify-content:space-between; align-items:center; padding:15px; border-bottom:1px solid #e2e8f0; background:white; transition:0.2s;">
                <div>
                    <strong style="color:var(--color-primario); font-size:1.05rem;">${plato.nombre}</strong><br>
                    <span style="color:var(--color-acento); font-weight:900;">${txtPrecio}</span>
                </div>
                <div style="display:flex; gap:8px;">
                    <button type="button" onclick="window.mostrarModalPlato(${item.index})" style="background:#f59e0b; color:white; border:none; padding:8px 15px; border-radius:6px; cursor:pointer; font-weight:bold;">✏️ Editar</button>
                    <button type="button" onclick="window.eliminarPlatoConfig(${item.index})" style="background:#ef4444; color:white; border:none; padding:8px 15px; border-radius:6px; cursor:pointer; font-weight:bold;">❌</button>
                </div>
            </div>`;
        }).join('');

        htmlFinal += `
            <details class="cat-details-config" style="margin-bottom:15px; border:1px solid #cbd5e1; border-radius:10px; overflow:hidden; background:#f8fafc; box-shadow:0 2px 4px rgba(0,0,0,0.05);">
                <summary style="padding:15px; background:var(--color-primario); color:white; font-weight:bold; cursor:pointer; font-size:1.1rem; user-select:none; display:flex; align-items:center; gap:10px; outline:none;">
                    📁 ${cat} <span style="background:rgba(255,255,255,0.2); padding:2px 10px; border-radius:12px; font-size:0.85rem; margin-left:auto;">${categoriasAgrupadas[cat].length} Platos</span>
                </summary>
                <div style="padding:0;">${htmlItems}</div>
            </details>
        `;
    }

    if (window.catalogoMenu.length === 0) {
        htmlFinal += '<p style="text-align:center; color:#64748b; padding:30px; font-size:1.1rem; border:2px dashed #cbd5e1; border-radius:12px;">El catálogo está vacío.<br>Sube tu archivo CSV arriba para cargar el menú.</p>';
    }

    contenedor.innerHTML = htmlFinal;

    // Re-aplicar el filtro si el input tenía texto (para cuando se guarda un plato editado)
    if (valorBuscador) {
        window.filtrarBuscadorConfig(valorBuscador);
        setTimeout(() => {
            let input = document.getElementById('buscador-platos-config');
            if(input) {
                input.focus();
                let val = input.value;
                input.value = '';
                input.value = val;
            }
        }, 50);
    }
};

window.filtrarBuscadorConfig = function(texto) {
    const query = texto.toLowerCase().trim();
    const items = document.querySelectorAll('.item-plato-config');
    
    items.forEach(item => {
        const nombre = item.getAttribute('data-nombre').toLowerCase();
        if (nombre.includes(query)) {
            item.style.display = 'flex';
        } else {
            item.style.display = 'none';
        }
    });

    // Abrir automáticamente las categorías si hay búsqueda
    const details = document.querySelectorAll('details.cat-details-config');
    if (query !== '') {
        details.forEach(det => det.setAttribute('open', 'true'));
    } else {
        details.forEach(det => det.removeAttribute('open'));
    }
};

window.platoEditandoIndex = -1;

window.inyectarModalPlatoSiNoExiste = function() {
    if (document.getElementById('modal-editar-plato')) return;
    const modalHtml = `
    <div id="modal-editar-plato" class="modal-overlay-sistema oculto" style="z-index: 99999; display:flex; justify-content:center; align-items:center; position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(0,0,0,0.6);">
        <div class="ventana-modal-wrapper" style="background:white; border-radius:12px; max-width:650px; width:95%; max-height:90vh; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 25px 50px -12px rgba(0,0,0,0.5);">
            <header class="modal-encabezado-header" style="background:var(--color-primario); padding:20px; display:flex; justify-content:space-between; align-items:center;">
                <h2 id="modal-titulo-plato" style="color:white; margin:0; font-size:1.4rem;">Editar Plato</h2>
                <button type="button" onclick="window.cerrarModalPlato()" style="color:white; border:none; background:none; font-size:2rem; cursor:pointer; line-height:1;">&times;</button>
            </header>
            <main class="modal-cuerpo-body" style="padding:20px; overflow-y:auto; background:#f8fafc;">
                <label style="font-weight:bold; color:var(--color-primario); margin-bottom:5px; display:block;">Nombre del Plato</label>
                <input type="text" id="plato-nombre" class="input-pos-control" placeholder="Ej: Arroz con Pollo" style="width:100%; margin-bottom:15px; font-weight:bold; font-size:1.2rem; padding:15px; box-sizing:border-box;">
                
                <div style="display:flex; gap:15px; margin-bottom:20px; flex-wrap:wrap;">
                    <div style="flex:1; min-width:150px;">
                        <label style="font-weight:bold; color:var(--color-primario); margin-bottom:5px; display:block;">Precio Base</label>
                        <input type="number" id="plato-precio" class="input-pos-control" placeholder="₡ 0.00" style="width:100%; padding:15px; font-size:1.1rem; box-sizing:border-box;">
                    </div>
                    <div style="flex:1; min-width:150px;">
                        <label style="font-weight:bold; color:var(--color-primario); margin-bottom:5px; display:block;">Categoría</label>
                        <input type="text" id="plato-categoria" class="input-pos-control" placeholder="Ej: ARROCES" style="width:100%; padding:15px; font-size:1.1rem; box-sizing:border-box;">
                    </div>
                </div>
                
                <div style="background:white; border:2px solid #e2e8f0; padding:20px; border-radius:12px; margin-bottom:20px;">
                    <h4 style="margin:0 0 15px 0; color:var(--color-primario); font-size:1.1rem;">📝 Variantes de Tamaño / Tipo</h4>
                    <div id="contenedor-variantes-config"></div>
                    <button type="button" onclick="window.agregarVarianteUI()" style="background:#3b82f6; color:white; border:none; padding:12px 15px; border-radius:8px; cursor:pointer; font-weight:bold; width:100%; font-size:1rem; margin-top:5px;">➕ Agregar Nueva Variante</button>
                </div>

                <div style="background:white; border:2px solid #e2e8f0; padding:20px; border-radius:12px; margin-bottom:20px;">
                    <h4 style="margin:0 0 15px 0; color:var(--color-primario); font-size:1.1rem;">🥑 Extras o Adiciones</h4>
                    <div id="contenedor-extras-config"></div>
                    <button type="button" onclick="window.agregarVarianteUI('','','contenedor-extras-config')" style="background:#10b981; color:white; border:none; padding:12px 15px; border-radius:8px; cursor:pointer; font-weight:bold; width:100%; font-size:1rem; margin-top:5px;">➕ Agregar Nuevo Extra</button>
                </div>
                
                <div style="display:flex; gap:15px; margin-bottom:15px; flex-wrap:wrap;">
                    <div style="flex:1; min-width:200px; background:white; border:2px solid #e2e8f0; padding:20px; border-radius:12px;">
                        <h4 style="margin:0 0 15px 0; color:var(--color-primario); font-size:1.1rem;">🔥 Términos Cocción</h4>
                        <div id="contenedor-terminos-config"></div>
                        <button type="button" onclick="window.agregarInputListaModal('contenedor-terminos-config')" style="background:#64748b; color:white; border:none; padding:12px; border-radius:8px; cursor:pointer; font-weight:bold; width:100%; margin-top:5px;">➕ Añadir Término</button>
                    </div>
                    <div style="flex:1; min-width:200px; background:white; border:2px solid #e2e8f0; padding:20px; border-radius:12px;">
                        <h4 style="margin:0 0 15px 0; color:var(--color-primario); font-size:1.1rem;">🍟 Guarniciones</h4>
                        <div id="contenedor-guarniciones-config"></div>
                        <button type="button" onclick="window.agregarInputListaModal('contenedor-guarniciones-config')" style="background:#64748b; color:white; border:none; padding:12px; border-radius:8px; cursor:pointer; font-weight:bold; width:100%; margin-top:5px;">➕ Añadir Guarnición</button>
                    </div>
                </div>
            </main>
            <footer style="padding:20px; background:white; border-top:2px solid #e2e8f0;">
                <button type="button" onclick="window.guardarPlatoConfig()" class="btn-accion-primario" style="background:var(--color-exito); width:100%; padding:18px; font-size:1.2rem; border-radius:10px; font-weight:900;">💾 GUARDAR PLATO</button>
            </footer>
        </div>
    </div>`;
    document.body.insertAdjacentHTML('beforeend', modalHtml);
};

window.mostrarModalPlato = function(editIndex = -1) {
    window.inyectarModalPlatoSiNoExiste(); 
    window.platoEditandoIndex = editIndex;
    const modal = document.getElementById('modal-editar-plato');
    
    document.getElementById('contenedor-variantes-config').innerHTML = '';
    document.getElementById('contenedor-terminos-config').innerHTML = '';
    document.getElementById('contenedor-guarniciones-config').innerHTML = '';
    document.getElementById('contenedor-extras-config').innerHTML = '';

    if (editIndex > -1) {
        const plato = window.catalogoMenu[editIndex];
        document.getElementById('plato-nombre').value = plato.nombre;
        document.getElementById('plato-precio').value = plato.precio;
        document.getElementById('plato-categoria').value = plato.categoria;
        
        if (plato.variantes) plato.variantes.forEach(v => window.agregarVarianteUI(v.nombre, v.precio));
        if (plato.listaTerminos) plato.listaTerminos.forEach(t => window.agregarInputListaModal('contenedor-terminos-config', t));
        if (plato.listaGuarniciones) plato.listaGuarniciones.forEach(g => window.agregarInputListaModal('contenedor-guarniciones-config', g));
        if (plato.listaExtras) plato.listaExtras.forEach(e => window.agregarVarianteUI(e.nombre, e.precio, 'contenedor-extras-config'));
        
        document.getElementById('modal-titulo-plato').innerText = "Editar Plato";
    } else {
        document.getElementById('plato-nombre').value = "";
        document.getElementById('plato-precio').value = "";
        document.getElementById('plato-categoria').value = "";
        document.getElementById('modal-titulo-plato').innerText = "Crear Nuevo Plato";
    }
    
    modal.classList.remove('oculto');
    modal.style.display = 'flex'; 
};

window.cerrarModalPlato = function() {
    const modal = document.getElementById('modal-editar-plato');
    if (modal) {
        modal.classList.add('oculto');
        modal.style.display = 'none';
    }
};

window.agregarVarianteUI = function(nombre = '', precio = '', contenedorId = 'contenedor-variantes-config') {
    const contenedor = document.getElementById(contenedorId);
    const div = document.createElement('div');
    div.className = 'variante-item';
    div.style = "display:flex; gap:15px; margin-bottom:15px; align-items:center;";
    div.innerHTML = `
        <input type="text" class="input-pos-control var-nombre" placeholder="Nombre (Ej: Grande)" value="${nombre}" style="flex:2; padding:18px; font-size:1.2rem; border:2px solid #cbd5e1; border-radius:10px;">
        <input type="number" class="input-pos-control var-precio" placeholder="Precio (Ej: 2000)" value="${precio}" style="flex:1; padding:18px; font-size:1.2rem; border:2px solid #cbd5e1; border-radius:10px;">
        <button type="button" class="btn-eliminar" onclick="this.parentElement.remove()" tabindex="-1" style="padding:18px 22px; font-size:1.3rem; border-radius:10px; height:100%;">❌</button>
    `;
    contenedor.appendChild(div);

    const inputs = div.querySelectorAll('input');
    inputs[0].addEventListener('keydown', function(e) { 
        if (e.key === 'Enter') { e.preventDefault(); inputs[1].focus(); }
    });
    inputs[1].addEventListener('keydown', function(e) { 
        if (e.key === 'Enter') { 
            e.preventDefault(); 
            window.agregarVarianteUI('', '', contenedorId); 
            contenedor.lastElementChild.querySelector('input').focus(); 
        }
    });
};

window.agregarInputListaModal = function(idContenedor, valor = '') {
    const contenedor = document.getElementById(idContenedor);
    const div = document.createElement('div');
    div.style = "display:flex; gap:15px; margin-bottom:15px; align-items:center;";
    div.innerHTML = `
        <input type="text" class="input-pos-control item-lista-simple" placeholder="Escriba opción y presione Enter" value="${valor}" style="flex:1; padding:18px; font-size:1.2rem; border:2px solid #cbd5e1; border-radius:10px;">
        <button type="button" class="btn-eliminar" onclick="this.parentElement.remove()" tabindex="-1" style="padding:18px 22px; font-size:1.3rem; border-radius:10px; height:100%;">❌</button>
    `;
    contenedor.appendChild(div);

    const input = div.querySelector('input');
    input.addEventListener('keydown', function(e) { 
        if (e.key === 'Enter') { 
            e.preventDefault(); 
            window.agregarInputListaModal(idContenedor, ''); 
            contenedor.lastElementChild.querySelector('input').focus(); 
        }
    });
};

window.guardarPlatoConfig = function() {
    const nombre = document.getElementById('plato-nombre').value.trim();
    const precio = parseFloat(document.getElementById('plato-precio').value) || 0;
    const categoria = document.getElementById('plato-categoria').value.trim() || 'General';

    if (nombre === '') { if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("⚠️ El nombre es obligatorio", "error"); return; }

    const variantes = [];
    document.querySelectorAll('#contenedor-variantes-config .variante-item').forEach(div => {
        const nom = div.querySelector('.var-nombre').value.trim();
        const prec = parseFloat(div.querySelector('.var-precio').value) || 0;
        if (nom) variantes.push({ nombre: nom, precio: prec });
    });

    const extras = [];
    document.querySelectorAll('#contenedor-extras-config .variante-item').forEach(div => {
        const nom = div.querySelector('.var-nombre').value.trim();
        const prec = parseFloat(div.querySelector('.var-precio').value) || 0;
        if (nom) extras.push({ nombre: nom, precio: prec });
    });

    const terminos = Array.from(document.querySelectorAll('#contenedor-terminos-config .item-lista-simple')).map(input => input.value.trim()).filter(v => v !== '');
    const guarniciones = Array.from(document.querySelectorAll('#contenedor-guarniciones-config .item-lista-simple')).map(input => input.value.trim()).filter(v => v !== '');

    const nuevoPlato = { 
        id: window.platoEditandoIndex > -1 ? window.catalogoMenu[window.platoEditandoIndex].id : 'prod_' + Date.now(),
        nombre, precio: variantes.length > 0 ? 0 : precio, categoria, variantes, 
        listaTerminos: terminos, listaGuarniciones: guarniciones, listaExtras: extras 
    };

    if (window.platoEditandoIndex > -1) { window.catalogoMenu[window.platoEditandoIndex] = nuevoPlato; } 
    else { window.catalogoMenu.push(nuevoPlato); }

    window.guardarMenuConfig(); 
    window.cerrarModalPlato(); 
    window.renderizarListaPlatosConfig(); 
    if(typeof window.actualizarTablaArticulos === 'function') window.actualizarTablaArticulos();
    if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Plato guardado correctamente");
};

window.eliminarPlatoConfig = function(index) {
    if (confirm("¿Seguro que desea eliminar este plato del menú?")) {
        window.catalogoMenu.splice(index, 1);
        window.guardarMenuConfig(); 
        window.renderizarListaPlatosConfig(); 
        if(typeof window.actualizarTablaArticulos === 'function') window.actualizarTablaArticulos();
    }
};

window.guardarMenuConfig = function() {
    localStorage.setItem('catalogoMenu', JSON.stringify(window.catalogoMenu));
    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("estado_restaurante").doc("menu_catalogo").set({ menu: window.catalogoMenu }).catch(e => console.error(e));
    }
};

// ==========================================
// 6. CATÁLOGO POS Y FILTROS MENÚ
// ==========================================
window.cargarMenuPOS = function() {
    window.filtroActualCategoria = "Todas";
    window.filtroActualSubcategoria = "";
    const buscador = document.getElementById('buscador-menu');
    if (buscador) buscador.value = "";
    
    const contenedorCategorias = document.getElementById('contenedor-botones-categorias-dinamicas');
    if (contenedorCategorias) {
        let htmlCategorias = `<button type="button" class="btn-categoria activo" onclick="window.filtrarPorCategoria('Todas')">Todas las Categorías</button>`;
        window.dbCategoriasBase.forEach(cat => { htmlCategorias += `<button type="button" class="btn-categoria" onclick="window.filtrarPorCategoria('${cat}')">${cat}</button>`; });
        contenedorCategorias.innerHTML = htmlCategorias;
    }
    window.renderizarChipsSubcategorias();
    window.filtrarMenuPanel();
};

window.filtrarPorCategoria = function(categoria) {
    window.filtroActualCategoria = categoria;
    window.filtroActualSubcategoria = ""; 
    document.querySelectorAll('.btn-categoria').forEach(btn => {
        if(btn.innerText === categoria || (categoria === 'Todas' && btn.innerText === 'Todas las Categorías')) btn.classList.add('activo');
        else btn.classList.remove('activo');
    });
    window.renderizarChipsSubcategorias();
    window.filtrarMenuPanel();
};

window.renderizarChipsSubcategorias = function() {
    const contenedorChips = document.getElementById('filtro-subcategorias');
    if (!contenedorChips) return;
    
    let productosValidos = window.filtroActualCategoria !== "Todas" ? window.catalogoMenu.filter(p => p && p.categoria === window.filtroActualCategoria) : window.catalogoMenu.filter(p => p);
    const subcatsUnicas = [...new Set(productosValidos.map(p => p.subcategoria).filter(Boolean))];
    
    let htmlChips = `<button type="button" class="chip-filtro activo" onclick="window.aplicarFiltroSubcategoria('')">Todas</button>`;
    subcatsUnicas.forEach(sub => { htmlChips += `<button type="button" class="chip-filtro" onclick="window.aplicarFiltroSubcategoria('${sub}')">${sub}</button>`; });
    contenedorChips.innerHTML = htmlChips;
};

window.filtrarMenuPanel = function() {
    const buscador = document.getElementById('buscador-menu');
    const texto = buscador ? buscador.value.toLowerCase().trim() : "";
    
    const filtrados = window.catalogoMenu.filter(p => {
        if (!p) return false; 
        
        const nombreSeguro = p.nombre ? String(p.nombre).toLowerCase() : "";
        
        let coincidenciaTexto = nombreSeguro.includes(texto);
        
        if (!coincidenciaTexto && p.variantes && Array.isArray(p.variantes)) {
            coincidenciaTexto = p.variantes.some(v => v && v.nombre && String(v.nombre).toLowerCase().includes(texto));
        }
        
        if (!coincidenciaTexto && p.listaExtras && Array.isArray(p.listaExtras)) {
            coincidenciaTexto = p.listaExtras.some(e => e && e.nombre && String(e.nombre).toLowerCase().includes(texto));
        }

        const coincidenciaCat = window.filtroActualCategoria === "Todas" || p.categoria === window.filtroActualCategoria;
        const coincidenciaSub = window.filtroActualSubcategoria === "" || p.subcategoria === window.filtroActualSubcategoria;
        
        return coincidenciaTexto && coincidenciaCat && coincidenciaSub;
    });
    
    if(typeof window.renderizarBotonesMenu === 'function') {
        window.renderizarBotonesMenu(filtrados);
    }
};

window.renderizarPlatosFiltradosPOS = function() {
    if (!window.catalogoMenu || !Array.isArray(window.catalogoMenu) || window.catalogoMenu.length === 0) {
        return;
    }

    let platosAMostrar = [...window.catalogoMenu]; 

    if (window.busquedaActivaPOS && window.busquedaActivaPOS.trim() !== '') {
        const query = window.busquedaActivaPOS.toLowerCase().trim();
        
        platosAMostrar = window.catalogoMenu.filter(p => {
            if (!p) return false;
            
            const n = p.nombre ? String(p.nombre).toLowerCase() : '';
            const c = p.categoria ? String(p.categoria).toLowerCase() : '';
            const s = p.subcategoria ? String(p.subcategoria).toLowerCase() : '';
            
            let coincideEnVariantes = false;
            if (p.variantes && Array.isArray(p.variantes) && p.variantes.length > 0) {
                coincideEnVariantes = p.variantes.some(v => 
                    v && v.nombre && String(v.nombre).toLowerCase().includes(query)
                );
            }
            
            let coincideEnExtras = false;
            if (p.listaExtras && Array.isArray(p.listaExtras) && p.listaExtras.length > 0) {
                coincideEnExtras = p.listaExtras.some(e => 
                    e && e.nombre && String(e.nombre).toLowerCase().includes(query)
                );
            }
            
            let comodinEstructura = false;
            try {
                comodinEstructura = JSON.stringify(p).toLowerCase().includes(query);
            } catch (e) {
                comodinEstructura = false;
            }
            
            return n.includes(query) || c.includes(query) || s.includes(query) || coincideEnVariantes || coincideEnExtras || comodinEstructura;
        });
        
        const botonesCategorias = document.querySelectorAll('#categorias-menu .btn-categoria, #categorias-menu-pos .btn-categoria');
        if (botonesCategorias && botonesCategorias.forEach) {
            botonesCategorias.forEach(b => b.classList.remove('activo'));
        }
        
    } 
    else if (window.categoriaSeleccionadaPOS && 
             String(window.categoriaSeleccionadaPOS).toUpperCase() !== 'TODAS' && 
             String(window.categoriaSeleccionadaPOS).toUpperCase() !== 'TODOS') {
        
        platosAMostrar = window.catalogoMenu.filter(p => 
            p && p.categoria === window.categoriaSeleccionadaPOS
        );
    } 
    else {
        platosAMostrar.sort((a, b) => (b.frecuenciaPOS || 0) - (a.frecuenciaPOS || 0));
    }

    if (typeof window.renderizarBotonesMenu === 'function') {
        window.renderizarBotonesMenu(platosAMostrar);
    }
};

// ==========================================
// 7. ASISTENTE MODULAR: TÉRMINOS, GUARNICIONES Y EXTRAS + BUSCADOR POS
// ==========================================
window.personalizacionActual = { producto: null, nombreBase: "", precioBase: 0, terminoElegido: "", guarnicionesElegidas: [], extrasElegidos: [] };

window.categoriaSeleccionadaPOS = 'TODAS';
window.busquedaActivaPOS = '';

window.cargarMenuPOS = function() {
    const catContainer = document.getElementById('categorias-menu');
    const gridContainer = document.getElementById('items-menu') || document.getElementById('grid-catalogo-pos');
    
    if (!catContainer || !gridContainer) return;

    // 🚀 INYECTOR EXTREMO: Fuerza al contenedor padre a apilar los elementos correctamente
    let buscadorPos = document.getElementById('contenedor-buscador-seguro');
    if (!buscadorPos) {
        const padreGrid = catContainer.parentNode;
        
        // Blindaje contra diseños que aplastan el buscador
        padreGrid.style.display = 'flex';
        padreGrid.style.flexDirection = 'column'; 
        
        const contenedorBuscador = document.createElement('div');
        contenedorBuscador.id = 'contenedor-buscador-seguro';
        contenedorBuscador.style.cssText = 'width:100%; padding:0 0 15px 0; flex-shrink:0; z-index:50;';
        contenedorBuscador.innerHTML = `
            <input type="text" id="buscador-rapido-pos" class="input-pos-control" placeholder="🔍 Escribe para buscar un plato rápidamente..." autocomplete="off" onkeyup="window.filtrarPlatosPOS(this.value)" style="width:100%; padding:15px; font-size:1.2rem; border:2px solid #0ea5e9; border-radius:10px; box-shadow:0 4px 6px rgba(0,0,0,0.1); font-weight:bold; color:#0f172a; box-sizing:border-box; background:white;">
        `;
        padreGrid.insertBefore(contenedorBuscador, catContainer);
    }

    let categoriasUnicas = [...new Set(window.catalogoMenu.map(p => p.categoria || 'General'))];
    
    catContainer.innerHTML = `<button type="button" class="btn-categoria ${window.categoriaSeleccionadaPOS === 'TODAS' ? 'activo' : ''}" onclick="window.seleccionarCategoriaPOS('TODAS')">🌟 TODAS</button>` + 
        categoriasUnicas.map(cat => `<button type="button" class="btn-categoria ${window.categoriaSeleccionadaPOS === cat ? 'activo' : ''}" onclick="window.seleccionarCategoriaPOS('${cat}')">📁 ${cat}</button>`).join('');
        
    window.renderizarPlatosFiltradosPOS();
};

window.seleccionarCategoriaPOS = function(cat) {
    window.categoriaSeleccionadaPOS = cat;
    window.busquedaActivaPOS = ''; 
    const buscador = document.getElementById('buscador-rapido-pos');
    if (buscador) buscador.value = '';
    window.cargarMenuPOS(); 
};

window.filtrarPlatosPOS = function(texto) {
    window.busquedaActivaPOS = texto.toLowerCase().trim();
    window.renderizarPlatosFiltradosPOS();
};

window.filtrarMenuPanel = function() {
    const buscador = document.getElementById('buscador-menu');
    const texto = buscador ? buscador.value.toLowerCase().trim() : "";
    
    const filtrados = window.catalogoMenu.filter(p => {
        if (!p) return false; 
        
        const nombreSeguro = p.nombre ? String(p.nombre).toLowerCase() : "";
        
        let coincidenciaTexto = nombreSeguro.includes(texto);
        
        if (!coincidenciaTexto && p.variantes && Array.isArray(p.variantes)) {
            coincidenciaTexto = p.variantes.some(v => v && v.nombre && String(v.nombre).toLowerCase().includes(texto));
        }
        
        if (!coincidenciaTexto && p.listaExtras && Array.isArray(p.listaExtras)) {
            coincidenciaTexto = p.listaExtras.some(e => e && e.nombre && String(e.nombre).toLowerCase().includes(texto));
        }

        const coincidenciaCat = window.filtroActualCategoria === "Todas" || p.categoria === window.filtroActualCategoria;
        const coincidenciaSub = window.filtroActualSubcategoria === "" || p.subcategoria === window.filtroActualSubcategoria;
        
        return coincidenciaTexto && coincidenciaCat && coincidenciaSub;
    });
    
    if(typeof window.renderizarBotonesMenu === 'function') {
        window.renderizarBotonesMenu(filtrados);
    }
};

window.renderizarPlatosFiltradosPOS = function() {
    if (!window.catalogoMenu || !Array.isArray(window.catalogoMenu) || window.catalogoMenu.length === 0) {
        return;
    }

    let platosAMostrar = [...window.catalogoMenu]; 

    if (window.busquedaActivaPOS && window.busquedaActivaPOS.trim() !== '') {
        const query = window.busquedaActivaPOS.toLowerCase().trim();
        
        platosAMostrar = window.catalogoMenu.filter(p => {
            if (!p) return false;
            
            const n = p.nombre ? String(p.nombre).toLowerCase() : '';
            const c = p.categoria ? String(p.categoria).toLowerCase() : '';
            const s = p.subcategoria ? String(p.subcategoria).toLowerCase() : '';
            
            let coincideEnVariantes = false;
            if (p.variantes && Array.isArray(p.variantes) && p.variantes.length > 0) {
                coincideEnVariantes = p.variantes.some(v => 
                    v && v.nombre && String(v.nombre).toLowerCase().includes(query)
                );
            }
            
            let coincideEnExtras = false;
            if (p.listaExtras && Array.isArray(p.listaExtras) && p.listaExtras.length > 0) {
                coincideEnExtras = p.listaExtras.some(e => 
                    e && e.nombre && String(e.nombre).toLowerCase().includes(query)
                );
            }
            
            let comodinEstructura = false;
            try {
                comodinEstructura = JSON.stringify(p).toLowerCase().includes(query);
            } catch (e) {
                comodinEstructura = false;
            }
            
            return n.includes(query) || c.includes(query) || s.includes(query) || coincideEnVariantes || coincideEnExtras || comodinEstructura;
        });
        
        const botonesCategorias = document.querySelectorAll('#categorias-menu .btn-categoria, #categorias-menu-pos .btn-categoria');
        if (botonesCategorias && botonesCategorias.forEach) {
            botonesCategorias.forEach(b => b.classList.remove('activo'));
        }
        
    } 
    else if (window.categoriaSeleccionadaPOS && 
             String(window.categoriaSeleccionadaPOS).toUpperCase() !== 'TODAS' && 
             String(window.categoriaSeleccionadaPOS).toUpperCase() !== 'TODOS') {
        
        platosAMostrar = window.catalogoMenu.filter(p => 
            p && p.categoria === window.categoriaSeleccionadaPOS
        );
    } 
    else {
        platosAMostrar.sort((a, b) => (b.frecuenciaPOS || 0) - (a.frecuenciaPOS || 0));
    }

    if (typeof window.renderizarBotonesMenu === 'function') {
        window.renderizarBotonesMenu(platosAMostrar);
    }
};

window.renderizarBotonesMenu = function(listaFiltrada) {
    const grid = document.getElementById('items-menu') || document.getElementById('grid-catalogo-pos');
    if (!grid) return;
    grid.innerHTML = ''; 
    
    if (listaFiltrada.length === 0) {
        grid.innerHTML = "<div style='grid-column:1/-1; text-align:center; padding:30px; border:2px dashed #cbd5e1; border-radius:12px; color:#64748b; font-size:1.1rem;'>No se encontraron productos con esa búsqueda.</div>";
        return;
    }

    // Capturamos lo que el usuario está escribiendo en el buscador
    const queryActiva = (window.busquedaActivaPOS || "").toLowerCase().trim();

    listaFiltrada.forEach(producto => {
        if (!producto || !producto.nombre) return; 
        
        const btn = document.createElement('div');
        btn.className = 'btn-producto-pos tarjeta-item-menu';
        
        btn.style.cssText = 'background:white; border:1px solid #cbd5e1; border-radius:12px; padding:10px; cursor:pointer; display:grid; grid-template-rows: 1fr auto; gap:8px; box-shadow:0 4px 6px rgba(0,0,0,0.05); transition:transform 0.1s, box-shadow 0.1s; height:100%; min-height:120px; box-sizing:border-box; overflow:hidden;';
        
        let txtPrecio = producto.variantes && producto.variantes.length > 0 ? 'Opciones' : `₡${producto.precio || 0}`;
        
        // 🚀 MAGIA VISUAL: Si hay una búsqueda y coincide con una variante, la mostramos en el botón
        let nombreVisual = producto.nombre;
        if (queryActiva !== "" && producto.variantes && producto.variantes.length > 0) {
            let varianteCoincidente = producto.variantes.find(v => v && v.nombre && String(v.nombre).toLowerCase().includes(queryActiva));
            if (varianteCoincidente) {
                // Añadimos la variante que encontró justo debajo del nombre principal
                nombreVisual = `${producto.nombre}<br><span style="color:#f59e0b; font-size:0.85rem; display:block; margin-top:5px;">👉 Incluye: ${varianteCoincidente.nombre}</span>`;
            }
        }
        
        btn.innerHTML = `
            <div style="font-weight:900; font-size:0.95rem; color:var(--color-primario); display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; line-height:1.2; width:100%; overflow-wrap:break-word; word-wrap:break-word; hyphens:auto;">
                ${nombreVisual}
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; width:100%; gap:5px; border-top:1px dashed #e2e8f0; padding-top:8px;">
                <span style="font-size:0.75rem; background:#f1f5f9; color:#64748b; padding:4px 6px; border-radius:8px; font-weight:bold; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; flex:1; text-align:left;">${producto.categoria || 'General'}</span>
                <span style="font-weight:900; color:var(--color-acento); font-size:1rem; white-space:nowrap; flex-shrink:0;">${txtPrecio}</span>
            </div>
        `;
        
        btn.onclick = () => {
            window.personalizacionActual = {
                producto: producto, nombreBase: producto.nombre, precioBase: producto.precio || 0,
                terminoElegido: "", guarnicionesElegidas: [], extrasElegidos: []
            };

            if (producto.variantes && producto.variantes.length > 0) window.solicitarVariantesEstructuradas(producto);
            else window.lanzarAsistentePersonalizacion();
        };
        grid.appendChild(btn);
    });
};

window.solicitarVariantesEstructuradas = function(producto) {
    const modal = document.createElement('div');
    modal.className = 'modal-personalizar';
    modal.id = 'modal-personalizar-activo';

    let botonesVariantesHTML = producto.variantes.map((v, index) => `
        <button type="button" class="btn-variante" onclick="window.seleccionarVarianteEstructurada(${index})">${v.nombre} (₡${v.precio})</button>
    `).join('');

    modal.innerHTML = `
        <div class="contenedor-personalizar">
            <div class="header-personalizar">SELECCIONAR TAMAÑO / TIPO</div>
            <div class="cuerpo-personalizar">${botonesVariantesHTML}</div>
            <div class="footer-personalizar"><button type="button" class="btn-cancelar-plato" style="width:100%" onclick="window.cerrarModalPersonalizar()">CANCELAR</button></div>
        </div>
    `;
    document.body.appendChild(modal);
};

window.seleccionarVarianteEstructurada = function(index) {
    const v = window.personalizacionActual.producto.variantes[index];
    window.personalizacionActual.nombreBase = `${window.personalizacionActual.producto.nombre} (${v.nombre})`;
    window.personalizacionActual.precioBase = v.precio;
    window.cerrarModalPersonalizar();
    window.lanzarAsistentePersonalizacion();
};

window.filtrarModificadoresModal = function(texto) {
    const query = texto.toLowerCase();
    const labels = document.querySelectorAll('#modal-personalizar-activo .opcion-check');
    const detalles = document.querySelectorAll('#modal-personalizar-activo details');
    
    labels.forEach(lbl => {
        if (lbl.innerText.toLowerCase().includes(query)) {
            lbl.style.display = 'flex';
        } else {
            lbl.style.display = 'none';
        }
    });

    if (query !== '') {
        detalles.forEach(det => det.setAttribute('open', 'true'));
    } else {
        detalles.forEach(det => det.removeAttribute('open'));
    }
};

window.lanzarAsistentePersonalizacion = function() {
    window.cerrarModalPersonalizar(); 
    const p = window.personalizacionActual.producto;
    const modal = document.createElement('div');
    modal.className = 'modal-personalizar';
    modal.id = 'modal-personalizar-activo';

    const buscadorHTML = `
        <div style="position:sticky; top:0; background:#e2e8f0; z-index:10; padding-bottom:15px; margin-bottom:10px;">
            <input type="text" class="input-pos-control" placeholder="🔍 Buscar guarnición o extra..." onkeyup="window.filtrarModificadoresModal(this.value)" style="width:100%; border:2px solid var(--color-primario); border-radius:8px;">
        </div>
    `;

    let terminosHTML = '';
    if (p.listaTerminos && p.listaTerminos.length > 0) {
        terminosHTML = `
            <details style="margin-bottom:15px; border:1px solid var(--color-borde); border-radius:8px; overflow:hidden;">
                <summary style="padding:12px; background:var(--color-primario); color:white; font-weight:bold; cursor:pointer; outline:none; user-select:none;">
                    🥩 1. Término de la carne
                </summary>
                <div style="padding:15px; background:#f8fafc;">
                    <select id="select-termino-pos" class="select-pos-control" style="width:100%;">
                        <option value="">-- Sin término específico --</option>
                        ${p.listaTerminos.map(t => `<option value="${t}">${t}</option>`).join('')}
                    </select>
                </div>
            </details>`;
    }

    let guarnicionesHTML = '';
    if (p.listaGuarniciones && p.listaGuarniciones.length > 0) {
        guarnicionesHTML = `
            <details style="margin-bottom:15px; border:1px solid var(--color-borde); border-radius:8px; overflow:hidden;">
                <summary style="padding:12px; background:#3b82f6; color:white; font-weight:bold; cursor:pointer; outline:none; user-select:none;">
                    🥗 2. Guarniciones (Acompañamientos)
                </summary>
                <div style="padding:15px; background:#f8fafc; display:flex; flex-direction:column; gap:8px;">
                    ${p.listaGuarniciones.map(g => `
                        <label class="opcion-check" style="padding:12px; background:white; border:1px solid #cbd5e1; border-radius:8px; display:flex; align-items:center; gap:10px; cursor:pointer; transition:0.2s;">
                            <input type="checkbox" class="chk-guarnicion-pos" value="${g}" style="transform:scale(1.2);"> 
                            <span style="font-size:1rem; font-weight:500;">${g}</span>
                        </label>
                    `).join('')}
                </div>
            </details>`;
    }

    let extrasHTML = '';
    if (p.listaExtras && p.listaExtras.length > 0) {
        extrasHTML = `
            <details style="margin-bottom:15px; border:1px solid var(--color-borde); border-radius:8px; overflow:hidden;">
                <summary style="padding:12px; background:var(--color-exito); color:white; font-weight:bold; cursor:pointer; outline:none; user-select:none;">
                    ➕ 3. Extras Adicionales
                </summary>
                <div style="padding:15px; background:#f8fafc; display:flex; flex-direction:column; gap:8px;">
                    ${p.listaExtras.map(e => `
                        <label class="opcion-check" style="padding:12px; background:white; border:1px solid #cbd5e1; border-radius:8px; display:flex; justify-content:space-between; align-items:center; cursor:pointer; transition:0.2s;">
                            <div style="display:flex; align-items:center; gap:10px;">
                                <input type="checkbox" class="chk-extra-pos" value="${e.nombre}" data-precio="${e.precio}" style="transform:scale(1.2);"> 
                                <span style="font-size:1rem; font-weight:500;">${e.nombre}</span>
                            </div>
                            <span style="color:var(--color-exito); font-weight:900;">+₡${e.precio}</span>
                        </label>
                    `).join('')}
                </div>
            </details>`;
    }

    let adicionalesViejosHTML = '';
    if (!p.listaExtras && p.adicionales && p.adicionales !== "undefined" && p.adicionales.trim() !== "") {
        const listaExtrasViejos = p.adicionales.split(',').map(e => e.trim());
        adicionalesViejosHTML = `
            <details style="margin-bottom:15px; border:1px solid var(--color-borde); border-radius:8px; overflow:hidden;">
                <summary style="padding:12px; background:#64748b; color:white; font-weight:bold; cursor:pointer; outline:none; user-select:none;">
                    📦 Opciones (Versión Antigua)
                </summary>
                <div style="padding:15px; background:#f8fafc; display:flex; flex-direction:column; gap:8px;">
                    <p style="font-size:0.8rem; color:#ef4444; text-align:center; font-weight:bold;">⚠️ Edita este plato en Catálogo para activar los nuevos menús separados.</p>
                    ${listaExtrasViejos.map(extra => {
                        let px = 0; const match = extra.match(/\(\+₡(\d+)\)/); if(match) px = parseInt(match[1]);
                        return `
                        <label class="opcion-check" style="padding:12px; background:white; border:1px solid #cbd5e1; border-radius:8px; display:flex; align-items:center; gap:10px; cursor:pointer;">
                            <input type="checkbox" class="chk-extra-viejos-pos" value="${extra}" data-precio="${px}" style="transform:scale(1.2);"> 
                            <span style="font-size:1rem; font-weight:500;">${extra}</span>
                        </label>`;
                    }).join('')}
                </div>
            </details>`;
    }

    if(terminosHTML === '' && guarnicionesHTML === '' && extrasHTML === '' && adicionalesViejosHTML === '') {
        window.inyectarPlatoAComanda(window.personalizacionActual.nombreBase, window.personalizacionActual.precioBase);
        return;
    }

    modal.innerHTML = `
        <div class="contenedor-personalizar" style="max-width:520px;">
            <div class="header-personalizar">Personalizar Pedido</div>
            <div class="cuerpo-personalizar" style="max-height:70vh; overflow-y:auto; padding:15px; background:#e2e8f0;">
                <h3 style="text-align:center; color:var(--color-primario); margin-bottom:15px; font-weight:900;">${window.personalizacionActual.nombreBase}</h3>
                ${buscadorHTML}
                ${terminosHTML} 
                ${guarnicionesHTML} 
                ${extrasHTML} 
                ${adicionalesViejosHTML}
            </div>
            <div class="footer-personalizar" style="display:flex; gap:10px;">
                <button type="button" class="btn-confirmar-plato" style="flex:2; font-size:1.1rem; padding:15px;" onclick="window.procesarInyeccionEstructurada()">✅ Agregar a la Orden</button>
                <button type="button" class="btn-cancelar-plato" style="flex:1; font-size:1.1rem; padding:15px;" onclick="window.cerrarModalPersonalizar()">Cancelar</button>
            </div>
        </div>
    `;

    modal.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            window.procesarInyeccionEstructurada();
        }
    });

    document.body.appendChild(modal);
    
    setTimeout(() => {
        const buscador = modal.querySelector('input[type="text"]');
        if(buscador) buscador.focus();
    }, 100);
};

window.procesarInyeccionEstructurada = function() {
    const selectTermino = document.getElementById('select-termino-pos');
    if (selectTermino && selectTermino.value !== "") window.personalizacionActual.terminoElegido = selectTermino.value;

    document.querySelectorAll('.chk-guarnicion-pos:checked').forEach(chk => window.personalizacionActual.guarnicionesElegidas.push(chk.value));

    let precioFinalCalculado = window.personalizacionActual.precioBase;
    
    document.querySelectorAll('.chk-extra-pos:checked').forEach(chk => {
        window.personalizacionActual.extrasElegidos.push(chk.value);
        precioFinalCalculado += parseFloat(chk.getAttribute('data-precio')) || 0;
    });

    let extrasViejosAcumulados = [];
    document.querySelectorAll('.chk-extra-viejos-pos:checked').forEach(chk => {
        extrasViejosAcumulados.push(chk.value);
        precioFinalCalculado += parseFloat(chk.getAttribute('data-precio')) || 0;
    });

    let detallesRenglon = '';
    if (window.personalizacionActual.terminoElegido) detallesRenglon += `<br><span style="font-size:12px; color:var(--color-peligro); font-weight:bold; padding-left:10px;">🥩 Término: ${window.personalizacionActual.terminoElegido}</span>`;
    
    if (window.personalizacionActual.guarnicionesElegidas.length > 0) detallesRenglon += `<br><span style="font-size:12px; color:var(--color-primario); padding-left:10px;">🥗 Guarnición: ${window.personalizacionActual.guarnicionesElegidas.join(', ')}</span>`;
    if (window.personalizacionActual.extrasElegidos.length > 0) detallesRenglon += `<br><span style="font-size:12px; color:var(--color-exito); padding-left:10px;">➕ Extra: ${window.personalizacionActual.extrasElegidos.join(', ')}</span>`;
    
    if (extrasViejosAcumulados.length > 0) detallesRenglon += `<br><span style="font-size:12px; color:#64748b; padding-left:10px;">📦 Opciones: ${extrasViejosAcumulados.join(', ')}</span>`;

    const nombreCompletoConDesglose = `${window.personalizacionActual.nombreBase}${detallesRenglon}`;
    
    window.cerrarModalPersonalizar();
    window.inyectarPlatoAComanda(nombreCompletoConDesglose, parseFloat(precioFinalCalculado.toFixed(2)));
};

window.cerrarModalPersonalizar = function() {
    const modal = document.getElementById('modal-personalizar-activo');
    if (modal) modal.remove();
};

window.inyectarPlatoAComanda = function(nombre, precioUnitario) {
    // 🚀 RESTRICCIÓN DE CAJA
    if (window.rolActual === 'caja') {
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("⛔ La Caja solo puede cobrar facturas, no inyectar pedidos.", "error");
        return;
    }

    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    if (!cuenta) return; 
    
    let esPorPeso = nombre.toLowerCase().includes('peso');
    let itemExistente = null;
    let meseroActual = window.cajeroActual || 'General';
    
    // 🚀 CRUCIAL PARA LA MATEMÁTICA DEL 10%: Capturar la categoría en el momento de la venta
    let categoriaGuardada = 'General';
    if (window.personalizacionActual && window.personalizacionActual.producto && window.personalizacionActual.producto.categoria) {
        categoriaGuardada = window.personalizacionActual.producto.categoria;
    } else {
        // Respaldo de seguridad por si es una venta rápida
        let platoRef = window.catalogoMenu.find(p => nombre.includes(p.nombre));
        if (platoRef) categoriaGuardada = platoRef.categoria;
    }
    
    if (!esPorPeso) {
        // 🚀 BÚSQUEDA BLINDADA: Ahora exige que coincida el nombre, el precio Y ESTRICTAMENTE EL EMPLEADO QUE LO AGREGA
        itemExistente = cuenta.articulos.find(item => 
            item && 
            item.nombre === nombre && 
            item.precioUnitario === precioUnitario && 
            (item.usuarioAgrego === meseroActual || item.mesero === meseroActual)
        );
    }
    
    if (itemExistente) {
        itemExistente.cantidad += 1;
        itemExistente.precioTotal = parseFloat((itemExistente.cantidad * itemExistente.precioUnitario).toFixed(2));
    } else {
        cuenta.articulos.push({ 
            nombre: nombre, 
            precioUnitario: precioUnitario, 
            cantidad: 1, 
            precioTotal: precioUnitario,
            mesero: meseroActual, // Mantenemos esta variable por si Firebase la necesita para otra cosa
            usuarioAgrego: meseroActual, // 🚀 FIRMA CRÍTICA: Inyectada para cálculo exacto en RRHH y vista en el tiquete
            categoria: categoriaGuardada 
        });
    }

    // 🧠 1. AUMENTAR FRECUENCIA PARA PANTALLA INTELIGENTE
    if (window.personalizacionActual && window.personalizacionActual.producto) {
        let platoCatalogo = window.catalogoMenu.find(p => p.nombre === window.personalizacionActual.producto.nombre);
        if (platoCatalogo) {
            platoCatalogo.frecuenciaPOS = (platoCatalogo.frecuenciaPOS || 0) + 1;
            localStorage.setItem('catalogoMenu', JSON.stringify(window.catalogoMenu));
        }
    }

    // 🧹 2. AUTOLIMPIAR BARRA DE BÚSQUEDA Y VOLVER AL INICIO
    window.busquedaActivaPOS = '';
    const inputBusqueda = document.getElementById('buscador-rapido-pos'); 
    if (inputBusqueda) {
        inputBusqueda.value = '';
    }
    
    if (typeof window.renderizarPlatosFiltradosPOS === 'function') {
        window.renderizarPlatosFiltradosPOS();
    }
    
    if(typeof window.actualizarInterfazTiquete === 'function') window.actualizarInterfazTiquete();
    
    // ☁️ FIREBASE: Al llamar a guardarBDComandas, se empuja el cambio a la nube con las firmas de usuario inyectadas
    window.guardarBDComandas();
};

// ==========================================
// 8. ACCIONES DE TICKET Y COCINA (IMPRESIÓN ESTRUCTURADA)
// ==========================================
window.modificarCantidad = function(index, cambio) {
    // 🚀 RESTRICCIÓN DE CAJA
    if (window.rolActual === 'caja') {
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("⛔ La Caja no puede modificar pedidos de la mesa.", "error");
        return;
    }

    if (!window.elementoActivoId || !window.baseDeDatosComandas[window.elementoActivoId]) return;

    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    if (!cuenta.articulos || !cuenta.articulos[index]) return;

    const item = cuenta.articulos[index];
    let nuevaCantidad = item.cantidad + cambio;

    if (nuevaCantidad <= 0) {
        window.eliminarArticuloDeComanda(index);
    } else {
        item.cantidad = nuevaCantidad;
        let esPorPeso = item.nombre.toLowerCase().includes('peso');
        if (esPorPeso) {
            let costoExtra = item.precioUnitario - 1;
            if (costoExtra < 0) costoExtra = 0;
            item.precioTotal = parseFloat((item.cantidad + costoExtra).toFixed(2));
        } else {
            item.precioTotal = parseFloat((item.cantidad * (item.precioUnitario || item.precio)).toFixed(2));
        }
        if ((item.cantidadEnviada || 0) > item.cantidad) item.cantidadEnviada = item.cantidad;
        
        // Recalcular el total general del documento respetando el 10% si aplica
        let subtotalCta = cuenta.articulos.reduce((sum, art) => sum + (art.precioTotal || 0), 0);
        cuenta.total = cuenta.aplicaServicio ? (subtotalCta * 1.10) : subtotalCta;

        if(typeof window.actualizarInterfazTiquete === 'function') window.actualizarInterfazTiquete();
        window.guardarBDComandas(); 
    }
};

window.eliminarArticuloDeComanda = function(index) {
    // 🚀 RESTRICCIÓN DE CAJA
    if (window.rolActual === 'caja') {
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("⛔ La Caja no puede borrar productos.", "error");
        return;
    }

    if (!window.elementoActivoId || !window.baseDeDatosComandas[window.elementoActivoId]) return;

    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    if (!cuenta.articulos || !cuenta.articulos[index]) return;

    cuenta.articulos.splice(index, 1);

    // Recalcular el total general tras la eliminación
    let subtotalCta = cuenta.articulos.reduce((sum, art) => sum + (art.precioTotal || 0), 0);
    cuenta.total = cuenta.aplicaServicio ? (subtotalCta * 1.10) : subtotalCta;

    if(typeof window.actualizarInterfazTiquete === 'function') window.actualizarInterfazTiquete();
    window.guardarBDComandas(); 
};

window.guardarComandaActual = function() {
    if (!window.elementoActivoId) return;
    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    if (cuenta && cuenta.articulos && cuenta.articulos.some(item => (item.cantidad - (item.cantidadEnviada || 0)) > 0)) {
        if (!confirm("⚠️ TIENES ARTÍCULOS SIN ENVIAR A COCINA.\n\n¿Estás seguro que deseas salir y dejarlos sin pedir?")) return; 
    }
    window.guardarBDComandas();
    if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ ¡Cuenta guardada exitosamente!");
    if(typeof window.cerrarComanda === 'function') window.cerrarComanda(); 
};

// ==========================================
// MOTOR DE CONSECUTIVOS ATÓMICOS (FIREBASE TRANSACTIONS)
// ==========================================
window.obtenerConsecutivoTransaccional = async function(tipo) {
    // 'tipo' puede ser 'cocina' o 'factura'
    if (typeof window.dbNube === 'undefined') throw new Error("Firebase no inicializado");
    
    const docRef = window.dbNube.collection("estado_restaurante").doc("consecutivos_globales");
    
    try {
        return await window.dbNube.runTransaction(async (transaction) => {
            const doc = await transaction.get(docRef);
            let nuevoValor = 1;
            
            if (!doc.exists) {
                let data = {};
                data[tipo] = nuevoValor;
                transaction.set(docRef, data);
            } else {
                nuevoValor = (doc.data()[tipo] || 0) + 1;
                let data = {};
                data[tipo] = nuevoValor;
                transaction.update(docRef, data);
            }
            return nuevoValor;
        });
    } catch (error) {
        console.error(`Error crítico generando consecutivo de ${tipo}:`, error);
        if(typeof window.mostrarNotificacion === 'function') {
            window.mostrarNotificacion(`❌ Error de red al generar consecutivo de ${tipo}.`, "error");
        }
        throw error; // Falla rápido para no duplicar números
    }
};

// ==========================================
// FUNCIÓN UNIFICADA: ENVIAR PEDIDO A COCINA (ASÍNCRONA)
// ==========================================
window.enviarPedidoACocina = async function() {
    if (!window.elementoActivoId || !window.baseDeDatosComandas[window.elementoActivoId]) return;

    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    
    // 1. Validaciones iniciales
    if (!cuenta || !cuenta.articulos || cuenta.articulos.length === 0) { 
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("⚠️ La cuenta está vacía", "error"); 
        return; 
    }

    // 2. Extraer solo los artículos pendientes, respetando el dueño de la línea (Regla 6)
    let articulosParaEnviar = [];
    cuenta.articulos.forEach(item => {
        let pendiente = item.cantidad - (item.cantidadEnviada || 0);
        if (pendiente > 0) {
            articulosParaEnviar.push({ 
                nombre: item.nombre, 
                cantidad: pendiente, 
                mesero: item.usuarioAgrego || window.cajeroActual || 'General'
            });
            item.cantidadEnviada = item.cantidad; 
        }
    });

    if (articulosParaEnviar.length === 0) { 
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✔️ Todos los artículos ya fueron enviados", "exito"); 
        return; 
    }

    // 3. Obtener Consecutivo Atómico de Cocina
    let numeroTurnoReal;
    try {
        numeroTurnoReal = await window.obtenerConsecutivoTransaccional('cocina');
    } catch (e) {
        return; // Si falla la red, detenemos el envío para no corromper la cola
    }

    // 4. Enviar a la cola de impresión en la nube
    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("cola_impresion").add({
            cuenta: {
                id: cuenta.id || window.elementoActivoId,
                zona: cuenta.zona || 'General',
                nombre: cuenta.nombre || 'Mesa General'
            },
            articulos: articulosParaEnviar,
            numeroTurno: numeroTurnoReal,
            timestamp: firebase.firestore.FieldValue.serverTimestamp()
        }).then(() => {
            if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion(`🔥 Pedido #${numeroTurnoReal} enviado a cocina`);
            
            window.guardarBDComandas();
            if (typeof window.actualizarInterfazTiquete === 'function') window.actualizarInterfazTiquete(); 
            
        }).catch(e => {
            console.error("Error al enviar a la cola de la nube:", e);
            if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("❌ Error de conexión", "error"); 
        });
    }
};

window.imprimirComandaCocina = function(cuenta, articulos, numeroTurno) {
    const fechaHora = new Date().toLocaleTimeString('es-CR', {hour: '2-digit', minute:'2-digit'});
    const numeroFormateado = numeroTurno.toString().padStart(3, '0');

    const comandaHTML = `
        <div class="ticket-termico-simplificado" style="font-size: 18px; font-family: 'Courier New', Courier, monospace; width: 280px; padding: 5px; background: white; color: black; font-weight: 900;">
            <div style="text-align: center;">
                <h1 style="font-size: 60px; margin:0; padding:5px 0; font-weight:900; color: black;">#${numeroFormateado}</h1>
                <div style="border-top: 3px dashed black; margin: 5px 0;"></div>
                <div style="font-size: 22px; font-weight:900; color: black; margin-bottom: 5px;">ÁREA: ${cuenta.zona.toUpperCase()}</div>
                <div style="font-size: 22px; font-weight:900; color: black; margin-bottom: 5px;">MESA/REF: ${cuenta.nombre.toUpperCase()}</div>
                <div style="font-size: 18px; font-weight:900; color: black;">HORA: ${fechaHora} | CAJA: ${(window.cajeroActual || 'SISTEMA').toUpperCase()}</div>
            </div>
            <div style="border-top: 3px dashed black; margin: 15px 0;"></div>
            <table style="width: 100%; text-align: left; border-collapse:collapse; color: black;">
                ${articulos.map(item => {
                    let nombreFormateadoCocina = item.nombre.replace(/<br>/g, '<br>&nbsp;&nbsp;').replace(/🥩/g, '*').replace(/🥗/g, '*').replace(/➕/g, '*').replace(/<[^>]*>?/gm, ''); 
                    
                    let firmaMesero = item.mesero ? `<br><span style="font-size:20px; color:black; font-weight:900; display:block; padding-top:6px; margin-top:4px;">=> Por: ${item.mesero.toUpperCase()}</span>` : '';
                    
                    return `
                    <tr style="border-bottom: 3px dashed black;">
                        <td style="font-size: 35px; font-weight:900; vertical-align: top; width: 55px; padding: 15px 0; color: black;">${item.cantidad}x</td>
                        <td style="font-size: 24px; padding: 15px 0; font-weight:900; line-height:1.2; color: black;">${nombreFormateadoCocina.toUpperCase()} ${firmaMesero}</td>
                    </tr>`
                }).join('')}
            </table>
            <div style="border-top: 3px dashed black; margin: 15px 0;"></div>
            <div style="text-align: center; font-size: 18px; font-weight:900; color: black;">--- FIN DE PEDIDO ---</div>
        </div>
    `;
    
    let oldIframe = document.getElementById('iframe-cocina');
    if (oldIframe) {
        oldIframe.remove();
    }

    let iframe = document.createElement('iframe');
    iframe.id = 'iframe-cocina';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    let doc = iframe.contentWindow.document;
    doc.open();
    doc.write('<html><head><title>Cocina</title></head><body style="margin:0;">' + comandaHTML + '</body></html>');
    doc.close();

    setTimeout(() => { 
        iframe.contentWindow.focus();
        iframe.contentWindow.print(); 
    }, 500);
};

window.mostrarNotificacion = function(mensaje, tipo = "exito") {
    const toast = document.createElement('div');
    toast.textContent = mensaje;
    toast.style.cssText = `position:fixed; top:0px; left:50%; transform:translateX(-50%); background-color:${tipo === "error" ? 'var(--color-peligro)' : 'var(--color-exito)'}; color:white; padding:15px 30px; border-radius:30px; box-shadow:0 10px 25px rgba(0,0,0,0.2); font-size:1.1rem; font-weight:bold; z-index:99999; transition:all 0.3s ease; opacity:0;`;
    document.body.appendChild(toast);
    setTimeout(() => { toast.style.opacity = '1'; toast.style.top = '40px'; }, 10);
    setTimeout(() => { toast.style.opacity = '0'; toast.style.top = '0px'; setTimeout(() => toast.remove(), 300); }, 2000);
};

// ==========================================
// 9. PAGOS Y FACTURACIÓN CON BÚSQUEDA UNIVERSAL
// ==========================================
window.saldoPendienteActual = 0; 
window.metodoPagoSeleccionado = 'Efectivo'; 
window.pagosParcialesRealizados = [];

window.abrirModalPagos = function() {
    if (!window.elementoActivoId || !window.baseDeDatosComandas[window.elementoActivoId] || window.baseDeDatosComandas[window.elementoActivoId].articulos.length === 0) {
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("⚠️ La cuenta está vacía.", "error"); return;
    }
    const modalBody = document.querySelector('#modal-pagos .modal-cuerpo-body');
    if (!document.getElementById('info-cliente-factura') && modalBody) {
        modalBody.insertAdjacentHTML('afterbegin', `
            <div id="info-cliente-factura" style="background:#f8fafc; border:1px solid #cbd5e1; padding:15px; border-radius:12px; margin-bottom:15px;">
                <label style="font-size:0.85rem; font-weight:bold; color:var(--color-primario); margin-bottom:5px; display:block;">👤 Información para el Tiquete / Crédito</label>
                
                <div style="position:relative; margin-bottom:10px;">
                    <input type="text" id="fac-busqueda" class="input-pos-control" placeholder="🔍 Buscar o elegir cliente..." autocomplete="off" onkeyup="window.filtrarDirectorioModal(this.value)" onclick="window.filtrarDirectorioModal(this.value)" style="width:100%; border:2px solid var(--color-acento); font-weight:bold; color:var(--color-primario);">
                    <div id="dropdown-busqueda-clientes" style="display:none; position:absolute; top:100%; left:0; width:100%; background:white; border:1px solid #94a3b8; border-radius:0 0 8px 8px; max-height:180px; overflow-y:auto; z-index:9999; box-shadow:0 10px 15px -3px rgba(0,0,0,0.1);"></div>
                </div>

                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                    <input type="text" id="fac-tel" class="input-pos-control" placeholder="📞 Teléfono (Opc.)">
                    <input type="email" id="fac-email" class="input-pos-control" placeholder="📧 Email (Opc.)">
                </div>
                <input type="hidden" id="fac-id-cliente" value="">
            </div>`);
    }
    
    if (!document.getElementById('btn-abrir-division-modal')) {
        const gridMetodos = document.querySelector('.contenedor-metodos-pago-grid');
        if(gridMetodos) gridMetodos.insertAdjacentHTML('beforebegin', `<button type="button" id="btn-abrir-division-modal" class="btn-categoria" style="width: 100%; margin-bottom: 20px; padding: 15px; background: var(--color-secundario); color: white; border-radius: 12px; font-size: 1.1rem; border: 2px dashed #94a3b8;" onclick="window.abrirModalDividirCuenta()">➗ Dividir Cuenta (Por Monto o Artículos)</button>`);
    }
    
    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    window.saldoPendienteActual = cuenta.total;
    window.pagosParcialesRealizados = [];
    
    const facBusqueda = document.getElementById('fac-busqueda');
    // Pre-cargamos el nombre si no es "Cliente General"
    if(facBusqueda) facBusqueda.value = (cuenta.nombre !== 'Cliente General' && cuenta.nombre !== 'Cliente') ? cuenta.nombre : "";
    
    // 🚀 AQUÍ OCURRE LA MAGIA: Si la mesa trae teléfono/correo, lo inyectamos directamente en el formulario de cobro
    if(document.getElementById('fac-tel')) document.getElementById('fac-tel').value = cuenta.clienteTelefono || "";
    if(document.getElementById('fac-email')) document.getElementById('fac-email').value = cuenta.clienteEmail || "";
    if(document.getElementById('fac-id-cliente')) document.getElementById('fac-id-cliente').value = cuenta.clienteId || "";
    if(document.getElementById('dropdown-busqueda-clientes')) document.getElementById('dropdown-busqueda-clientes').style.display = 'none';

    if(document.getElementById('pago-total-cuenta')) document.getElementById('pago-total-cuenta').innerText = cuenta.total.toFixed(2);
    window.seleccionarMetodoPago('Efectivo', document.querySelector('.btn-metodo'));
    window.actualizarUIModalPagos();
    const modalPagos = document.getElementById('modal-pagos');
    if(modalPagos) modalPagos.classList.remove('oculto');

    setTimeout(() => {
        const inputMonto = document.getElementById('input-monto-pago');
        if(inputMonto) {
            inputMonto.focus();
            inputMonto.onkeydown = function(e) {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    window.registrarPagoParcial();
                }
            };
        }
    }, 150);
};

window.filtrarDirectorioModal = function(texto) {
    const dropdown = document.getElementById('dropdown-busqueda-clientes');
    if(!dropdown) return;
    const q = texto.toLowerCase().trim();

    let coincidenciasClientes = [];
    let coincidenciasEmpleados = [];

    if (q === "") {
        coincidenciasClientes = window.dbClientesCredito || [];
    } else {
        coincidenciasClientes = (window.dbClientesCredito || []).filter(c => c.nombre.toLowerCase().includes(q) || (c.telefono && c.telefono.includes(q)));
    }

    if (window.dbUsuariosSistema) {
        let empleadosActivos = window.dbUsuariosSistema.filter(u => u.nombre !== 'Manager Principal');
        if (q === "") {
            coincidenciasEmpleados = empleadosActivos;
        } else {
            coincidenciasEmpleados = empleadosActivos.filter(u => u.nombre.toLowerCase().includes(q) || (u.telefono && u.telefono.includes(q)));
        }
    }

    if (coincidenciasClientes.length === 0 && coincidenciasEmpleados.length === 0) {
        dropdown.innerHTML = `<div style="padding:12px; text-align:center; color:#64748b; font-size:0.9rem;"><i>Escriba para registrar nuevo cliente o empleado.</i></div>`;
    } else {
        let html = '';
        
        coincidenciasEmpleados.forEach(e => {
            let n = e.nombre.replace(/'/g, "\\'");
            let clienteExistente = (window.dbClientesCredito || []).find(c => c.nombre.toLowerCase() === e.nombre.toLowerCase());
            let idUsar = clienteExistente ? clienteExistente.id : '';

            html += `<div style="padding:12px 15px; border-bottom:1px solid #e2e8f0; cursor:pointer; display:flex; justify-content:space-between; align-items:center; transition:background 0.2s; background:#f0fdf4;" onmouseover="this.style.background='#dcfce7'" onmouseout="this.style.background='#f0fdf4'" onclick="window.aplicarClienteBuscado('${idUsar}', '${n}', '${e.telefono||''}', '${e.correo||''}')">
                <div>
                    <strong style="color:#166534;">${e.nombre}</strong>
                    <span style="background:#bbf7d0; color:#166534; font-size:0.7rem; padding:2px 6px; border-radius:10px; margin-left:8px; font-weight:bold;">🧑‍🍳 EMPLEADO</span>
                </div>
                <span style="color:#64748b; font-size:0.85rem;">📞 ${e.telefono||'Sin tel'}</span>
            </div>`;
        });

        coincidenciasClientes.forEach(c => {
            let esEmpleado = coincidenciasEmpleados.some(e => e.nombre.toLowerCase() === c.nombre.toLowerCase());
            if (esEmpleado) return;

            let n = c.nombre.replace(/'/g, "\\'");
            html += `<div style="padding:12px 15px; border-bottom:1px solid #e2e8f0; cursor:pointer; display:flex; justify-content:space-between; align-items:center; transition:background 0.2s; background:white;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='white'" onclick="window.aplicarClienteBuscado('${c.id}', '${n}', '${c.telefono||''}', '${c.email||''}')">
                <strong style="color:var(--color-primario);">${c.nombre}</strong>
                <span style="color:#64748b; font-size:0.85rem;">📞 ${c.telefono||'Sin tel'}</span>
            </div>`;
        });
        
        dropdown.innerHTML = html;
    }
    dropdown.style.display = 'block';
};

window.aplicarClienteBuscado = function(id, nom, tel, email) {
    if(document.getElementById('fac-id-cliente')) document.getElementById('fac-id-cliente').value = id;
    if(document.getElementById('fac-busqueda')) document.getElementById('fac-busqueda').value = nom;
    if(document.getElementById('fac-tel')) document.getElementById('fac-tel').value = tel;
    if(document.getElementById('fac-email')) document.getElementById('fac-email').value = email;
    if(document.getElementById('dropdown-busqueda-clientes')) document.getElementById('dropdown-busqueda-clientes').style.display = 'none';
};

document.addEventListener('click', function(e) {
    if (e.target && e.target.id !== 'fac-busqueda') {
        const d = document.getElementById('dropdown-busqueda-clientes');
        if(d) d.style.display = 'none';
    }
});

window.cerrarModalPagos = function() { 
    const modalPagos = document.getElementById('modal-pagos');
    if(modalPagos) modalPagos.classList.add('oculto'); 
};

window.seleccionarMetodoPago = function(metodo, btnElement) {
    window.metodoPagoSeleccionado = metodo;
    document.querySelectorAll('.btn-metodo').forEach(b => b.classList.remove('activo'));
    if(btnElement) btnElement.classList.add('activo');
    else document.querySelectorAll('.btn-metodo').forEach(b => { if(b.innerText.includes(metodo)) b.classList.add('activo'); });
    const secVuelto = document.getElementById('seccion-vuelto');
    if(secVuelto) secVuelto.style.display = (metodo === 'Efectivo') ? 'block' : 'none';
    window.calcularVuelto();
};

window.calcularVuelto = function() {
    if(window.metodoPagoSeleccionado !== 'Efectivo') return;
    const inputPago = document.getElementById('input-monto-pago');
    if(!inputPago) return;
    let inputStr = inputPago.value || "0";
    let montoLimpio = inputStr.replace(/,/g, '.').replace(/[^0-9.]/g, '');
    let montoIngresado = parseFloat(montoLimpio) || 0;
    let vuelto = montoIngresado - window.saldoPendienteActual;
    const txtVuelto = document.getElementById('texto-vuelto');
    if(txtVuelto) txtVuelto.innerText = vuelto > 0 ? vuelto.toFixed(2) : "0.00";
};

window.actualizarUIModalPagos = function() {
    if(document.getElementById('pago-saldo-pendiente')) document.getElementById('pago-saldo-pendiente').innerText = window.saldoPendienteActual.toFixed(2);
    if(document.getElementById('input-monto-pago')) document.getElementById('input-monto-pago').value = window.saldoPendienteActual.toFixed(2);
    window.calcularVuelto();
    const lista = document.getElementById('lista-pagos-parciales');
    if (lista) lista.innerHTML = window.pagosParcialesRealizados.map(p => `<li><span>💳 ${p.metodo}</span> <span>₡${p.monto.toFixed(2)}</span></li>`).join('');
};

window.registrarPagoParcial = function() {
    try {
        const inputMonto = document.getElementById('input-monto-pago');
        if(!inputMonto) return;
        let inputStr = inputMonto.value || "0";
        let montoLimpio = inputStr.replace(/,/g, '.').replace(/[^0-9.]/g, '');
        let montoIngresado = parseFloat(montoLimpio) || 0;
        
        if (montoIngresado <= 0) { if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("⚠️ Ingrese un monto válido mayor a 0.", "error"); return; }

        let nomBuscador = document.getElementById('fac-busqueda') ? document.getElementById('fac-busqueda').value.trim() : "";
        let idClientGuardado = document.getElementById('fac-id-cliente') ? document.getElementById('fac-id-cliente').value : "";

        if (nomBuscador && !idClientGuardado) {
            let existe = window.dbClientesCredito.find(c => c.nombre.toLowerCase() === nomBuscador.toLowerCase());
            if (existe) {
                idClientGuardado = existe.id;
            } else {
                idClientGuardado = 'cred_' + Date.now();
                window.dbClientesCredito.push({
                    id: idClientGuardado, nombre: nomBuscador,
                    telefono: document.getElementById('fac-tel') ? document.getElementById('fac-tel').value.trim() : "",
                    email: document.getElementById('fac-email') ? document.getElementById('fac-email').value.trim() : "",
                    historial: []
                });
                if(typeof window.guardarDBCreditos === 'function') window.guardarDBCreditos();
            }
            if(document.getElementById('fac-id-cliente')) document.getElementById('fac-id-cliente').value = idClientGuardado;
        }

        if (window.metodoPagoSeleccionado === 'Crédito' && !idClientGuardado) {
            alert("⚠️ Debe ingresar el nombre del cliente para facturar a crédito."); return;
        }

        let montoAplicadoACuenta = montoIngresado;
        if (window.metodoPagoSeleccionado === 'Efectivo' && montoIngresado > window.saldoPendienteActual) montoAplicadoACuenta = window.saldoPendienteActual; 
        else if (window.metodoPagoSeleccionado !== 'Efectivo' && montoIngresado > window.saldoPendienteActual) { if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("⚠️ No puede pagar de más con Tarjeta o Sinpe.", "error"); return; }

        window.pagosParcialesRealizados.push({ 
            metodo: window.metodoPagoSeleccionado, monto: montoAplicadoACuenta, entregado: montoIngresado, 
            vuelto: montoIngresado > window.saldoPendienteActual ? (montoIngresado - window.saldoPendienteActual) : 0,
            idClienteCredito: idClientGuardado 
        });
        
        window.saldoPendienteActual -= montoAplicadoACuenta;
        
        if (window.saldoPendienteActual <= 0.01) {
            window.finalizarComanda();
        } else {
            window.actualizarUIModalPagos(); 
        }
    } catch (e) { console.error("Error en pago:", e); alert("Error en pago: " + e.message); }
};

// 🚀 FACTURACIÓN ASÍNCRONA: Conexión blindada con Firebase y Consecutivo Inquebrantable
window.finalizarComanda = async function() {
    try {
        window.cerrarModalPagos();
        let cuentaAFacturar = (typeof window.cuentaVirtualEnCobro !== 'undefined' && window.cuentaVirtualEnCobro) ? window.cuentaVirtualEnCobro : window.baseDeDatosComandas[window.elementoActivoId];
        if (!cuentaAFacturar) return;

        // 🚀 1. OBTENER CONSECUTIVO INQUEBRANTABLE DE LA NUBE (SIN FALLBACK LOCAL)
        let consecutivoReal;
        try {
            consecutivoReal = await window.obtenerConsecutivoTransaccional('factura');
        } catch (e) {
            alert("⚠️ No se pudo cobrar. Se perdió la conexión con el servidor de facturación. Intente de nuevo.");
            return; // Bloquea la facturación para evitar duplicados en offline
        }

        const ahora = new Date();
        const fechaHora = ahora.toLocaleString('es-CR');
        
        let fechaOperativaObj = new Date(ahora);
        if (ahora.getHours() < 6) {
            fechaOperativaObj.setDate(fechaOperativaObj.getDate() - 1);
        }
        
        const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' });
        const fechaOperativaCalc = formatter.format(fechaOperativaObj);
        
        // Registrar créditos si aplica
        window.pagosParcialesRealizados.forEach(pago => {
            if (pago.metodo === 'Crédito' && pago.idClienteCredito) {
                let cli = window.dbClientesCredito.find(c => c.id === pago.idClienteCredito);
                if (cli) {
                    if (!cli.historial) cli.historial = [];
                    cli.historial.push({
                        idMovimiento: 'mov_' + Date.now(), fecha: fechaHora, tipo: 'cargo', monto: pago.monto,
                        detalle: `Factura #${consecutivoReal.toString().padStart(6, '0')}`, usuario: window.cajeroActual || 'Caja'
                    });
                    if(typeof window.guardarDBCreditos === 'function') window.guardarDBCreditos();
                }
            }
        });

        const clienteData = { 
            nombre: document.getElementById('fac-busqueda')?.value || cuentaAFacturar.nombre || 'Cliente General', 
            tel: document.getElementById('fac-tel')?.value || '', 
            email: (document.getElementById('fac-email')?.value || '').toLowerCase() 
        };
        const metodosUsados = window.pagosParcialesRealizados.map(p => p.metodo).join(' / ');
        const cajeroVendedor = cuentaAFacturar.mesero || window.cajeroActual || 'Caja';
        
        // Estructurar el objeto de venta final
        const registroVenta = { 
            consecutivo: consecutivoReal, 
            fecha: fechaHora, 
            fechaOperativa: fechaOperativaCalc, 
            mesaAsiento: cuentaAFacturar.zona || 'General', 
            clienteData: clienteData || {}, 
            cajero: cajeroVendedor, 
            total: cuentaAFacturar.total || 0, 
            pagos: window.pagosParcialesRealizados || [], 
            articulos: cuentaAFacturar.articulos || [], 
            metodoPagoPrincipal: metodosUsados || 'Efectivo' 
        };
        
        const registroVentaLimpio = JSON.parse(JSON.stringify(registroVenta));

        // Subida garantizada a Firestore
        if (typeof window.dbNube !== 'undefined') {
            await window.dbNube.collection("ventas_historico").doc(consecutivoReal.toString()).set(registroVentaLimpio);
        }

        // 🚀 CONTROL DE IMPRESIÓN (Pregunta al usuario)
        let quiereImprimir = confirm(`Factura #${consecutivoReal} generada.\n¿Desea imprimir el tiquete?`);

        if (quiereImprimir) {
            const esCelular = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
            
            if (esCelular && typeof window.dbNube !== 'undefined') {
                window.dbNube.collection("cola_facturacion").add({
                    cuenta: cuentaAFacturar,
                    pagos: window.pagosParcialesRealizados,
                    consecutivo: consecutivoReal,
                    fechaHora: fechaHora,
                    cajero: cajeroVendedor,
                    clienteData: clienteData,
                    timestamp: firebase.firestore.FieldValue.serverTimestamp()
                }).catch(e => console.error("Error al enviar factura a la cola:", e));
                if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("🖨️ Factura enviada a imprimir en caja");
            } else {
                window.generarEImprimirTiquete(cuentaAFacturar, window.pagosParcialesRealizados, consecutivoReal, fechaHora, cajeroVendedor, clienteData);
            }
        }

        // Limpieza y cierre de mesa
        if (typeof window.cuentaVirtualEnCobro !== 'undefined' && window.cuentaVirtualEnCobro) {
            if (typeof window.rebajarArticulosDeCuentaOriginal === 'function') window.rebajarArticulosDeCuentaOriginal(window.itemsOriginalesParaRebajar, window.baseDeDatosComandas[window.elementoActivoId]);
            let cuentaMesa = window.baseDeDatosComandas[window.elementoActivoId];
            if (cuentaMesa && (!cuentaMesa.articulos || cuentaMesa.articulos.length === 0)) { delete window.baseDeDatosComandas[window.elementoActivoId]; if(typeof window.cerrarComanda === 'function') window.cerrarComanda(); } 
            else if(typeof window.actualizarInterfazTiquete === 'function') window.actualizarInterfazTiquete(); 
            window.cuentaVirtualEnCobro = null; window.itemsOriginalesParaRebajar = null; window.guardarBDComandas();
            if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Facturado correctamente");
        } else {
            delete window.baseDeDatosComandas[window.elementoActivoId]; window.guardarBDComandas(); if(typeof window.cerrarComanda === 'function') window.cerrarComanda(); 
            if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Facturado correctamente");
        }
    } catch (crashFatal) { 
        console.error("Fallo fatal en facturación:", crashFatal); 
    }
};

window.generarEImprimirTiquete = function(cuenta, pagos, consecutivo, fechaHora, cajero, clienteData) {
    try {
        const config = window.configuracionSistema || {};
        const contenedorImpresion = document.getElementById('recipiente-ticket-impresion');
        
        let htmlArticulos = cuenta.articulos.map(item => { 
            let nombreLimpio = String(item.nombre || 'Plato').replace(/<[^>]*>?/gm, ' '); 
            return `<tr>
                        <td style="vertical-align: top; width: 40px; padding: 3px 0;">${item.cantidad}x</td>
                        <td style="padding: 3px 0;">${nombreLimpio}</td>
                        <td style="text-align:right; padding: 3px 0;">₡${parseFloat(item.precioTotal || 0).toFixed(2)}</td>
                    </tr>`; 
        }).join('');
        
        let htmlPagos = pagos.map(p => `
            <tr>
                <td colspan="2" style="padding: 3px 0;">PAGO (${p.metodo})</td>
                <td style="text-align:right; padding: 3px 0;">₡${parseFloat(p.monto || 0).toFixed(2)}</td>
            </tr>
            ${p.vuelto > 0 ? `<tr><td colspan="2" style="padding: 3px 0;">VUELTO ENTREGADO</td><td style="text-align:right; padding: 3px 0;">₡${parseFloat(p.vuelto || 0).toFixed(2)}</td></tr>` : ''}`
        ).join('');
        
        let cuentaTotal = parseFloat(cuenta.total || 0); 
        let servicioFila = cuenta.aplicaServicio ? `<tr><td colspan="2" style="padding: 3px 0;">SERVICIO (10%)</td><td style="text-align:right; padding: 3px 0;">₡${(cuentaTotal - (cuentaTotal/1.1)).toFixed(2)}</td></tr>` : '';
        
        const ticketHTML = `
            <div style="font-family: 'Courier New', Courier, monospace !important; font-weight: 900 !important; color: #000000 !important; width: 100%; max-width: 280px; padding: 5px; -webkit-font-smoothing: none !important; font-size: 16px !important; line-height: 1.2 !important;">
                
                <div style="text-align:center;">
                    <div style="font-size: 22px; font-weight: 900; margin-bottom: 5px;">${config.nombre || 'Restaurante Genérico'}</div>
                    ${config.dueno ? `<div>Prop: ${config.dueno}</div>` : ''}
                    ${config.cedula ? `<div>Cédula: ${config.cedula}</div>` : ''}
                    ${config.telefono ? `<div>Tel: ${config.telefono}</div>` : ''}
                    <div>Régimen Simplificado</div>
                    <div style="border-top: 2px solid #000; margin: 10px 0;"></div>
                    <div>Factura Nº: <strong style="font-size:18px;">${consecutivo.toString().padStart(6, '0')}</strong></div>
                    <div>Fecha: ${fechaHora}</div>
                    <div>Atendió: ${cajero}</div>
                    <div style="border-top: 2px solid #000; margin: 10px 0;"></div>
                    <div style="text-align:left;">
                        <strong>Cliente:</strong> ${clienteData.nombre}<br>
                        ${clienteData.tel ? `<strong>Tel:</strong> ${clienteData.tel}<br>` : ''}
                        ${clienteData.email ? `<strong>Email:</strong> ${clienteData.email}` : ''}
                    </div>
                </div>
                
                <div style="border-top: 2px solid #000; margin: 10px 0;"></div>
                
                <table style="width: 100%; border-collapse: collapse; font-weight: 900;">
                    ${htmlArticulos}
                    <tr><td colspan="3"><div style="border-top: 2px solid #000; margin: 5px 0;"></div></td></tr>
                    ${servicioFila}
                    <tr style="font-size: 18px;">
                        <td colspan="2" style="padding: 5px 0;">TOTAL A PAGAR</td>
                        <td style="text-align:right; padding: 5px 0;">₡${cuentaTotal.toFixed(2)}</td>
                    </tr>
                    <tr><td colspan="3"><div style="border-top: 2px dashed #000; margin: 5px 0;"></div></td></tr>
                    ${htmlPagos}
                </table>
                
                <div style="border-top: 2px solid #000; margin: 10px 0;"></div>
                <div style="text-align:center;">
                    <p style="font-size:14px;">${config.piePagina || '¡Gracias por su compra!'}</p>
                </div>
            </div>`;
        
        if (contenedorImpresion) contenedorImpresion.innerHTML = ticketHTML;

        let oldIframe = document.getElementById('iframe-factura');
        if (oldIframe) { oldIframe.remove(); }

        let iframe = document.createElement('iframe');
        iframe.id = 'iframe-factura';
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        document.body.appendChild(iframe);

        let doc = iframe.contentWindow.document;
        doc.open();
        doc.write('<html><head><title>Impresión Tiquete</title></head><body style="margin:0; padding:0;">' + ticketHTML + '</body></html>');
        doc.close();

        setTimeout(() => { 
            iframe.contentWindow.focus(); 
            iframe.contentWindow.print(); 
        }, 500); 

    } catch(errImp) {
        console.error("Error en la impresión del tiquete:", errImp);
    }
};
            
// ==========================================
// 10. BACK-OFFICE: FORMULARIOS Y ESTRUCTURAS
// ==========================================

window.marcarChecksGlobal = function(clase, estado) {
    document.querySelectorAll('.' + clase).forEach(chk => chk.checked = estado);
};

window.cargarListasEnFormulario = function() {
    try {
        // 🚀 FORZAMOS EL ORDEN ALFABÉTICO ANTES DE DIBUJAR EL FORMULARIO
        if(typeof window.ordenarListasAlfabeticamente === 'function') window.ordenarListasAlfabeticamente();

        const selectCat = document.getElementById('form-categoria');
        if (selectCat) { selectCat.innerHTML = ''; if (Array.isArray(window.dbCategoriasBase)) window.dbCategoriasBase.forEach(cat => { selectCat.innerHTML += `<option value="${cat}">${cat}</option>`; }); }

        const selectSub = document.getElementById('form-subcategoria');
        if (selectSub) { selectSub.innerHTML = '<option value="">Ninguna / No Aplica</option>'; if (Array.isArray(window.dbSubcategorias)) window.dbSubcategorias.forEach(sub => { selectSub.innerHTML += `<option value="${sub}">${sub}</option>`; }); }

        const cajaMod = document.getElementById('contenedor-modificadores');
        if (cajaMod) {
            cajaMod.innerHTML = `
                <div style="display:flex; justify-content:space-between; margin-bottom:10px; align-items:center; background:#f1f5f9; padding:8px; border-radius:6px;">
                    <span style="font-weight:bold; color:#475569; font-size:0.9rem;">Selección Rápida:</span>
                    <div style="display:flex; gap:10px;">
                        <button type="button" onclick="window.marcarChecksGlobal('chk-guarnicion-form', true)" style="background:#10b981; color:white; border:none; padding:5px 10px; border-radius:4px; cursor:pointer; font-weight:bold;">✅ Todas</button>
                        <button type="button" onclick="window.marcarChecksGlobal('chk-guarnicion-form', false)" style="background:#ef4444; color:white; border:none; padding:5px 10px; border-radius:4px; cursor:pointer; font-weight:bold;">❌ Ninguna</button>
                    </div>
                </div>
            `;
            if (Array.isArray(window.dbModificadores)) window.dbModificadores.forEach(mod => { cajaMod.innerHTML += `<label style="display:inline-flex; align-items:center; gap:5px; margin-right:15px; margin-bottom:8px; cursor:pointer;"><input type="checkbox" class="chk-guarnicion-form" value="${mod}" style="transform:scale(1.3);"> ${mod}</label>`; });
        }

        const cajaExtra = document.getElementById('contenedor-extras');
        if (cajaExtra) {
            cajaExtra.innerHTML = `
                <div style="display:flex; justify-content:space-between; margin-bottom:10px; align-items:center; background:#f1f5f9; padding:8px; border-radius:6px;">
                    <span style="font-weight:bold; color:#475569; font-size:0.9rem;">Selección Rápida:</span>
                    <div style="display:flex; gap:10px;">
                        <button type="button" onclick="window.marcarChecksGlobal('chk-extra-form', true)" style="background:#10b981; color:white; border:none; padding:5px 10px; border-radius:4px; cursor:pointer; font-weight:bold;">✅ Todas</button>
                        <button type="button" onclick="window.marcarChecksGlobal('chk-extra-form', false)" style="background:#ef4444; color:white; border:none; padding:5px 10px; border-radius:4px; cursor:pointer; font-weight:bold;">❌ Ninguna</button>
                    </div>
                </div>
            `;
            if (Array.isArray(window.dbExtras)) window.dbExtras.forEach(ext => { let nom = typeof ext === 'string' ? ext : ext.nombre; let prec = typeof ext === 'string' ? 0 : ext.precio; cajaExtra.innerHTML += `<label style="display:inline-flex; align-items:center; gap:5px; margin-right:15px; margin-bottom:8px; cursor:pointer;"><input type="checkbox" class="chk-extra-form" data-precio="${prec}" value="${nom}" style="transform:scale(1.3);"> ${nom} (+₡${prec})</label>`; });
        }

        // 🚀 BLOQUE DE TÉRMINOS ELIMINADO: Se limpió por completo a solicitud del usuario.
        let divTerminosAnterior = document.getElementById('contenedor-terminos-carne');
        if (divTerminosAnterior && divTerminosAnterior.parentElement) {
            divTerminosAnterior.parentElement.remove();
        }

    } catch (err) { console.error("Error al rellenar listas:", err); }
};

window.abrirFormularioArticulo = function() {
    try {
        let btnClonar = document.getElementById('btn-clonar-masivo-pos');
        if (btnClonar) btnClonar.remove();

        if(document.getElementById('form-id')) document.getElementById('form-id').value = ''; 
        if(document.getElementById('form-nombre')) document.getElementById('form-nombre').value = ''; 
        if(document.getElementById('form-venta')) document.getElementById('form-venta').value = '';
        
        if (document.getElementById('check-variantes')) document.getElementById('check-variantes').checked = false;
        window.toggleVariantesUI(); window.variantesTemporales = []; window.renderVariantesLocal();
        window.cargarListasEnFormulario();
        
        if(document.getElementById('titulo-form-articulo')) document.getElementById('titulo-form-articulo').innerText = 'AÑADIR ARTÍCULO';
        const modal = document.getElementById('modal-formulario-articulo');
        if(modal) modal.classList.remove('oculto');
        setTimeout(() => { if(document.getElementById('form-nombre')) document.getElementById('form-nombre').focus(); }, 100);
    } catch (err) { console.error("Error al abrir formulario:", err); }
};

window.cerrarFormularioArticulo = function() { 
    const modal = document.getElementById('modal-formulario-articulo');
    if(modal) modal.classList.add('oculto'); 
};

window.guardarArticulo = function() {
    const idElem = document.getElementById('form-id');
    const id = idElem ? idElem.value : '';
    const nombre = document.getElementById('form-nombre') ? document.getElementById('form-nombre').value : '';
    const categoria = document.getElementById('form-categoria') ? document.getElementById('form-categoria').value : '';
    const subcategoria = document.getElementById('form-subcategoria') ? document.getElementById('form-subcategoria').value : '';

    let guarnicionesSeleccionadas = []; document.querySelectorAll('.chk-guarnicion-form:checked').forEach(chk => guarnicionesSeleccionadas.push(chk.value));
    let extrasSeleccionados = []; document.querySelectorAll('.chk-extra-form:checked').forEach(chk => { extrasSeleccionados.push({ nombre: chk.value, precio: parseFloat(chk.getAttribute('data-precio')) || 0 }); });

    const chkVar = document.getElementById('check-variantes');
    const usaVariantes = chkVar ? chkVar.checked : false;
    let ventaBase = 0;
    
    if (!usaVariantes) {
        ventaBase = document.getElementById('form-venta') ? parseFloat(document.getElementById('form-venta').value) || 0 : 0;
        if (nombre.trim() === '' || ventaBase <= 0) { alert("El nombre y el precio base son obligatorios."); return; }
    } else { 
        if (nombre.trim() === '' || window.variantesTemporales.length === 0) { alert("Agrega al menos una variante con precio."); return; } 
    }

    const nuevoRegistro = {
        id: id ? id : 'prod_' + Date.now(),
        nombre, categoria, subcategoria, precio: ventaBase,
        listaGuarniciones: guarnicionesSeleccionadas, listaTerminos: [], listaExtras: extrasSeleccionados,
        variantes: usaVariantes ? [...window.variantesTemporales] : []
    };

    if (id) { 
        const index = window.catalogoMenu.findIndex(a => String(a.id) === String(id)); 
        if (index !== -1) window.catalogoMenu[index] = nuevoRegistro; 
        else window.catalogoMenu.push(nuevoRegistro);
    } 
    else window.catalogoMenu.push(nuevoRegistro);

    localStorage.setItem('catalogoMenu', JSON.stringify(window.catalogoMenu));
    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("catalogo").doc(nuevoRegistro.id.toString()).set(nuevoRegistro)
            .then(() => { if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("✅ Artículo guardado en catálogo"); })
            .catch((error) => { console.error("Error al guardar:", error); });
    }
    window.cerrarFormularioArticulo(); 
    window.actualizarTablaArticulos();
};

// 🚀 LA MAGIA: CLONACIÓN INTELIGENTE POR SUBCATEGORÍA
window.clonarOpcionesMasivas = function(idOriginal) {
    const articuloBase = window.catalogoMenu.find(a => String(a.id) === String(idOriginal));
    if (!articuloBase) return;

    let guarnicionesSeleccionadas = []; document.querySelectorAll('.chk-guarnicion-form:checked').forEach(chk => guarnicionesSeleccionadas.push(chk.value));
    let extrasSeleccionados = []; document.querySelectorAll('.chk-extra-form:checked').forEach(chk => { extrasSeleccionados.push({ nombre: chk.value, precio: parseFloat(chk.getAttribute('data-precio')) || 0 }); });

    let criterioClonacion = articuloBase.subcategoria ? articuloBase.subcategoria : articuloBase.categoria;
    let tipoClonacion = articuloBase.subcategoria ? 'SUBCATEGORÍA' : 'CATEGORÍA';

    if (!confirm(`⚠️ ATENCIÓN: ¿Aplicar estas configuraciones a TODOS los platos de la ${tipoClonacion} "${criterioClonacion}"?\n\n- ${guarnicionesSeleccionadas.length} Guarniciones\n- ${extrasSeleccionados.length} Extras\n\nEsto actualizará masivamente tu menú en un segundo.`)) return;

    let conteo = 0;
    window.catalogoMenu.forEach(plato => {
        let criterioPlato = articuloBase.subcategoria ? plato.subcategoria : plato.categoria;
        
        if (criterioPlato === criterioClonacion) {
            plato.listaGuarniciones = [...guarnicionesSeleccionadas];
            plato.listaTerminos = [];
            plato.listaExtras = JSON.parse(JSON.stringify(extrasSeleccionados));
            conteo++;
        }
    });

    localStorage.setItem('catalogoMenu', JSON.stringify(window.catalogoMenu));
    
    if (typeof window.dbNube !== 'undefined') {
        const batch = window.dbNube.batch();
        window.catalogoMenu.forEach(plato => {
            let criterioPlato = articuloBase.subcategoria ? plato.subcategoria : plato.categoria;
            if (criterioPlato === criterioClonacion) {
                const docRef = window.dbNube.collection("catalogo").doc(plato.id.toString());
                batch.set(docRef, plato);
            }
        });
        batch.commit().then(() => {
            if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion(`✅ ${conteo} platos actualizados masivamente.`);
        }).catch(e => console.error(e));
    } else {
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion(`✅ ${conteo} platos actualizados localmente.`);
    }
    
    window.cerrarFormularioArticulo();
    window.actualizarTablaArticulos();
};

window.editarArticulo = function(id) {
    const articulo = window.catalogoMenu.find(a => String(a.id) === String(id));
    if (!articulo) return;

    window.abrirFormularioArticulo(); 
    document.getElementById('form-id').value = articulo.id;
    const formNombreInput = document.getElementById('form-nombre');
    if (formNombreInput) formNombreInput.value = articulo.nombre;
    
    document.getElementById('form-categoria').value = articulo.categoria;
    document.getElementById('form-subcategoria').value = articulo.subcategoria || '';
    
    if (articulo.variantes && articulo.variantes.length > 0) {
        document.getElementById('check-variantes').checked = true;
        window.toggleVariantesUI(); 
        window.variantesTemporales = [...articulo.variantes]; 
        window.renderVariantesLocal();
    } else {
        document.getElementById('form-venta').value = articulo.precio;
    }

    if (articulo.listaGuarniciones) { document.querySelectorAll('.chk-guarnicion-form').forEach(chk => { if(articulo.listaGuarniciones.includes(chk.value)) chk.checked = true; }); }
    if (articulo.listaExtras) {
        const nombresExtrasGuardados = articulo.listaExtras.map(e => e.nombre);
        document.querySelectorAll('.chk-extra-form').forEach(chk => { if(nombresExtrasGuardados.includes(chk.value)) chk.checked = true; });
    }
    if (articulo.adicionales && (!articulo.listaExtras || articulo.listaExtras.length === 0)) {
        const extrasViejos = articulo.adicionales.split(',').map(e => e.trim());
        document.querySelectorAll('.chk-guarnicion-form').forEach(chk => { if(extrasViejos.includes(chk.value)) chk.checked = true; });
        document.querySelectorAll('.chk-extra-form').forEach(chk => { const label = `${chk.value} (+₡${chk.getAttribute('data-precio')})`; if(extrasViejos.includes(label)) chk.checked = true; });
    }

    const header = document.getElementById('titulo-form-articulo');
    if (header) {
        header.innerText = 'EDITAR ARTÍCULO';
    }
    
    // 🚀 INYECTAR BOTÓN DE CLONACIÓN MASIVA DIRECTAMENTE ARRIBA DEL INPUT "NOMBRE"
    let btnClonar = document.getElementById('btn-clonar-masivo-pos');
    if (btnClonar) btnClonar.remove();
    
    let criterioClonacion = articulo.subcategoria ? articulo.subcategoria : articulo.categoria;
    let tipoClonacion = articulo.subcategoria ? 'SUBCATEGORÍA' : 'CATEGORÍA';
    
    if (formNombreInput) {
        formNombreInput.insertAdjacentHTML('beforebegin', `
            <button type="button" id="btn-clonar-masivo-pos" onclick="window.clonarOpcionesMasivas('${id}')" style="width:100%; background:linear-gradient(135deg, #f59e0b, #d97706); color:white; border:none; padding:15px; border-radius:8px; font-weight:900; font-size:1.1rem; cursor:pointer; margin-bottom:20px; box-shadow:0 4px 6px rgba(245,158,11,0.3); border:2px dashed #fff; text-transform:uppercase;">
                🔄 CLONAR ESTA CONFIGURACIÓN A LA ${tipoClonacion} "${criterioClonacion}"
            </button>
        `);
    }
};

window.eliminarArticulo = function(id) {
    if (confirm("¿Eliminar este artículo permanentemente?")) {
        window.catalogoMenu = window.catalogoMenu.filter(a => String(a.id) !== String(id)); 
        localStorage.setItem('catalogoMenu', JSON.stringify(window.catalogoMenu));
        if (typeof window.dbNube !== 'undefined') {
            window.dbNube.collection("catalogo").doc(id.toString()).delete().then(() => { if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("🗑️ Eliminado"); });
        }
        window.actualizarTablaArticulos();
    }
};

window.toggleVariantesUI = function() {
    const isChecked = document.getElementById('check-variantes') ? document.getElementById('check-variantes').checked : false;
    const cajaBase = document.getElementById('caja-precio-base');
    const cajaVar = document.getElementById('caja-variantes');
    if (isChecked) { 
        if(cajaBase) cajaBase.classList.add('oculto'); 
        if(cajaVar) cajaVar.classList.remove('oculto'); 
    } else { 
        if(cajaBase) cajaBase.classList.remove('oculto'); 
        if(cajaVar) cajaVar.classList.add('oculto'); 
    }
};

window.agregarVarianteLocal = function() {
    const nom = document.getElementById('input-variante-nombre') ? document.getElementById('input-variante-nombre').value.trim() : ''; 
    const prec = document.getElementById('input-variante-precio') ? parseFloat(document.getElementById('input-variante-precio').value) : NaN;
    if(nom && !isNaN(prec)) { 
        window.variantesTemporales.push({nombre: nom, precio: prec}); 
        document.getElementById('input-variante-nombre').value = ''; 
        document.getElementById('input-variante-precio').value = ''; 
        window.renderVariantesLocal(); 
    }
};

window.renderVariantesLocal = function() {
    const lista = document.getElementById('lista-variantes-local');
    if (lista) lista.innerHTML = window.variantesTemporales.map((v, index) => `<li><span>${v.nombre} - ₡${v.precio}</span> <button type="button" class="btn-eliminar" onclick="window.borrarVarianteLocal(${index})">X</button></li>`).join('');
};

window.borrarVarianteLocal = function(index) { 
    window.variantesTemporales.splice(index, 1); 
    window.renderVariantesLocal(); 
};

// ==========================================
// 11. MANTENEDOR DE TABLAS (AJUSTES Y BUSCADORES)
// ==========================================

// 🚀 ORDENADOR ALFABÉTICO AUTOMÁTICO PARA TODAS LAS LISTAS
window.ordenarListasAlfabeticamente = function() {
    if(window.dbCategoriasBase) window.dbCategoriasBase.sort((a, b) => a.localeCompare(b));
    if(window.dbSubcategorias) window.dbSubcategorias.sort((a, b) => a.localeCompare(b));
    if(window.dbModificadores) window.dbModificadores.sort((a, b) => a.localeCompare(b));
    if(window.dbExtras) window.dbExtras.sort((a, b) => {
        let nomA = typeof a === 'string' ? a : a.nombre;
        let nomB = typeof b === 'string' ? b : b.nombre;
        return nomA.localeCompare(nomB);
    });
};

window.abrirTabListas = function(evt, nombreTab) {
    document.querySelectorAll('.tab-contenido-lista').forEach(tab => tab.classList.add('oculto'));
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('activo'));
    const tabDestino = document.getElementById(nombreTab);
    if(tabDestino) tabDestino.classList.remove('oculto'); 
    if(evt && evt.currentTarget) evt.currentTarget.classList.add('activo');
    
    if (nombreTab === 'tab-catalogo') window.actualizarTablaArticulos();
    if (nombreTab === 'tab-categorias-base') window.renderizarListasBackend('categoria-base');
    if (nombreTab === 'tab-subcategorias') window.renderizarListasBackend('subcategoria');
    if (nombreTab === 'tab-guarniciones') window.renderizarListasBackend('guarnicion');
    if (nombreTab === 'tab-extras') window.renderizarListasBackend('extra');
};

window.renderizarListasBackend = function(tipo) {
    window.ordenarListasAlfabeticamente(); // Siempre lo ordenamos antes de dibujarlo
    let html = ''; 
    const btnAcciones = (index) => `<button type="button" class="btn-editar" style="padding: 6px 12px;" onclick="window.editarElementoLista('${tipo}', ${index})">✏️</button> <button type="button" class="btn-eliminar" style="padding: 6px 12px;" onclick="window.eliminarElementoLista('${tipo}', ${index})">❌</button>`;
    
    if (tipo === 'categoria-base') { 
        window.dbCategoriasBase.forEach((item, index) => { html += `<li><span>${item}</span> <div style="display:flex; gap:5px;">${btnAcciones(index)}</div></li>`; }); 
        const cont = document.getElementById('lista-gestion-categorias-base'); if(cont) cont.innerHTML = html; 
    }
    else if (tipo === 'subcategoria') { 
        window.dbSubcategorias.forEach((item, index) => { html += `<li><span>${item}</span> <div style="display:flex; gap:5px;">${btnAcciones(index)}</div></li>`; }); 
        const cont = document.getElementById('lista-gestion-subcategorias'); if(cont) cont.innerHTML = html; 
    } 
    else if (tipo === 'guarnicion') { 
        window.dbModificadores.forEach((item, index) => { html += `<li><span>${item}</span> <div style="display:flex; gap:5px;">${btnAcciones(index)}</div></li>`; }); 
        const cont = document.getElementById('lista-gestion-guarniciones'); if(cont) cont.innerHTML = html; 
    }
    else if (tipo === 'extra') { 
        window.dbExtras.forEach((item, index) => { 
            let nombreExtra = typeof item === 'string' ? item : item.nombre; 
            let precioExtra = typeof item === 'string' ? 0 : item.precio; 
            html += `<li><span>${nombreExtra} (+₡${precioExtra})</span> <div style="display:flex; gap:5px;">${btnAcciones(index)}</div></li>`; 
        }); 
        const cont = document.getElementById('lista-gestion-extras'); if(cont) cont.innerHTML = html; 
    }
};

window.editarElementoLista = function(tipo, index) {
    let valorAntiguo = '';
    if (tipo === 'categoria-base') { 
        valorAntiguo = window.dbCategoriasBase[index]; 
        let nuevoValor = prompt("Editar Categoría:", valorAntiguo); 
        if (nuevoValor && nuevoValor.trim() !== "") { 
            window.dbCategoriasBase[index] = nuevoValor.trim(); 
            window.ordenarListasAlfabeticamente();
            localStorage.setItem('dbCategoriasBase', JSON.stringify(window.dbCategoriasBase)); 
            window.catalogoMenu.forEach(p => { if (p.categoria === valorAntiguo) p.categoria = nuevoValor.trim(); }); 
            localStorage.setItem('catalogoMenu', JSON.stringify(window.catalogoMenu)); 
        } 
    }
    else if (tipo === 'subcategoria') { 
        valorAntiguo = window.dbSubcategorias[index]; 
        let nuevoValor = prompt("Editar Subcategoría:", valorAntiguo); 
        if (nuevoValor && nuevoValor.trim() !== "") { 
            window.dbSubcategorias[index] = nuevoValor.trim(); 
            window.ordenarListasAlfabeticamente();
            localStorage.setItem('dbSubcategorias', JSON.stringify(window.dbSubcategorias)); 
            window.catalogoMenu.forEach(p => { if (p.subcategoria === valorAntiguo) p.subcategoria = nuevoValor.trim(); }); 
            localStorage.setItem('catalogoMenu', JSON.stringify(window.catalogoMenu)); 
        } 
    }
    else if (tipo === 'guarnicion') { 
        valorAntiguo = window.dbModificadores[index]; 
        let nuevoValor = prompt("Editar Guarnición:", valorAntiguo); 
        if (nuevoValor && nuevoValor.trim() !== "") { 
            window.dbModificadores[index] = nuevoValor.trim(); 
            window.ordenarListasAlfabeticamente();
            localStorage.setItem('dbModificadores', JSON.stringify(window.dbModificadores)); 
        } 
    }
    else if (tipo === 'extra') { 
        let item = window.dbExtras[index]; 
        valorAntiguo = typeof item === 'string' ? item : item.nombre; 
        let nuevoNombre = prompt("Editar Nombre del Extra:", valorAntiguo); 
        if (nuevoNombre && nuevoNombre.trim() !== "") { 
            let precioAntiguo = typeof item === 'string' ? 0 : item.precio; 
            let nuevoPrecio = prompt("Editar Precio del Extra:", precioAntiguo); 
            window.dbExtras[index] = { nombre: nuevoNombre.trim(), precio: parseFloat(nuevoPrecio) || 0 }; 
            window.ordenarListasAlfabeticamente();
            localStorage.setItem('dbExtras', JSON.stringify(window.dbExtras)); 
        } 
    }
    
    if (typeof window.guardarConfiguracionGlobalNube === 'function') window.guardarConfiguracionGlobalNube();
    window.renderizarListasBackend(tipo); 
    window.cargarListasEnFormulario(); 
    window.actualizarTablaArticulos(); 
    if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("✅ Elemento editado correctamente");
};

window.agregarElementoLista = function(tipo) {
    if (tipo === 'categoria-base') { const val = document.getElementById('nueva-categoria-base-input') ? document.getElementById('nueva-categoria-base-input').value.trim() : ''; if(val) { window.dbCategoriasBase.push(val); document.getElementById('nueva-categoria-base-input').value = ''; } window.ordenarListasAlfabeticamente(); localStorage.setItem('dbCategoriasBase', JSON.stringify(window.dbCategoriasBase)); }
    else if (tipo === 'subcategoria') { const val = document.getElementById('nueva-subcategoria-input') ? document.getElementById('nueva-subcategoria-input').value.trim() : ''; if(val) { window.dbSubcategorias.push(val); document.getElementById('nueva-subcategoria-input').value = ''; } window.ordenarListasAlfabeticamente(); localStorage.setItem('dbSubcategorias', JSON.stringify(window.dbSubcategorias)); } 
    else if (tipo === 'guarnicion') { const val = document.getElementById('nueva-guarnicion-input') ? document.getElementById('nueva-guarnicion-input').value.trim() : ''; if(val) { window.dbModificadores.push(val); document.getElementById('nueva-guarnicion-input').value = ''; } window.ordenarListasAlfabeticamente(); localStorage.setItem('dbModificadores', JSON.stringify(window.dbModificadores)); }
    else if (tipo === 'extra') { const nom = document.getElementById('nuevo-extra-nombre') ? document.getElementById('nuevo-extra-nombre').value.trim() : ''; const prec = document.getElementById('nuevo-extra-precio') ? parseFloat(document.getElementById('nuevo-extra-precio').value) : NaN; if(nom && !isNaN(prec)) { window.dbExtras.push({nombre: nom, precio: prec}); document.getElementById('nuevo-extra-nombre').value = ''; document.getElementById('nuevo-extra-precio').value = ''; } window.ordenarListasAlfabeticamente(); localStorage.setItem('dbExtras', JSON.stringify(window.dbExtras)); }
    
    if (typeof window.guardarConfiguracionGlobalNube === 'function') window.guardarConfiguracionGlobalNube();
    window.renderizarListasBackend(tipo); 
    window.cargarListasEnFormulario();
};

window.eliminarElementoLista = function(tipo, index) {
    if(confirm("¿Eliminar permanentemente?")) {
        if (tipo === 'categoria-base') { window.dbCategoriasBase.splice(index, 1); localStorage.setItem('dbCategoriasBase', JSON.stringify(window.dbCategoriasBase)); }
        if (tipo === 'subcategoria') { window.dbSubcategorias.splice(index, 1); localStorage.setItem('dbSubcategorias', JSON.stringify(window.dbSubcategorias)); }
        if (tipo === 'guarnicion') { window.dbModificadores.splice(index, 1); localStorage.setItem('dbModificadores', JSON.stringify(window.dbModificadores)); }
        if (tipo === 'extra') { window.dbExtras.splice(index, 1); localStorage.setItem('dbExtras', JSON.stringify(window.dbExtras)); }
        if (typeof window.guardarConfiguracionGlobalNube === 'function') window.guardarConfiguracionGlobalNube();
        window.renderizarListasBackend(tipo);
    }
};

// 🚀 BUSCADOR INTELIGENTE PARA LA TABLA GENERAL
window.filtrarCatalogoGeneral = function(texto) {
    let q = texto.toLowerCase().trim();
    let filas = document.querySelectorAll('#cuerpo-tabla-articulos tr');
    filas.forEach(fila => {
        if (fila.innerText.toLowerCase().includes(q)) {
            fila.style.display = '';
        } else {
            fila.style.display = 'none';
        }
    });
};

window.actualizarTablaArticulos = function() {
    try {
        const tbody = document.getElementById('cuerpo-tabla-articulos');
        if (!tbody) return;
        
        // 🚀 Inyectar buscador si no existe
        let contenedorTabla = tbody.closest('table').parentNode;
        if (contenedorTabla && !document.getElementById('buscador-catalogo-general')) {
            let buscadorHtml = `
                <div style="margin-bottom:20px; background:#f8fafc; padding:15px; border-radius:12px; border:2px dashed #cbd5e1;">
                    <input type="text" id="buscador-catalogo-general" class="input-pos-control" placeholder="🔍 Buscar plato por nombre, categoría o subcategoría..." onkeyup="window.filtrarCatalogoGeneral(this.value)" style="width:100%; border:2px solid var(--color-primario); font-size:1.1rem; padding:12px; border-radius:8px; font-weight:bold;">
                </div>`;
            contenedorTabla.insertAdjacentHTML('beforebegin', buscadorHtml);
        }

        tbody.innerHTML = '';
        if (!window.catalogoMenu || !Array.isArray(window.catalogoMenu) || window.catalogoMenu.length === 0) { 
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#7f8c8d; padding:20px;"><i>No hay productos registrados. Presiona Añadir Artículo.</i></td></tr>`; 
            return; 
        }

        // Ordenamos el catálogo alfabéticamente antes de mostrarlo
        let catalogoOrdenado = [...window.catalogoMenu].sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));

        catalogoOrdenado.forEach(articulo => {
            let precioInfo = `₡${articulo.precio || 0}`;
            if (articulo.variantes && Array.isArray(articulo.variantes) && articulo.variantes.length > 0) precioInfo = articulo.variantes.map(v => `${v.nombre || 'Opción'}: ₡${v.precio || 0}`).join('<br>');
            
            let extrasMostrados = '';
            if (articulo.listaGuarniciones && articulo.listaGuarniciones.length > 0) extrasMostrados += `Guarnición: ${articulo.listaGuarniciones.length} disp. `;
            if (articulo.listaTerminos && articulo.listaTerminos.length > 0) extrasMostrados += `Términos: Sí. `;
            if (articulo.listaExtras && articulo.listaExtras.length > 0) extrasMostrados += `Extras: ${articulo.listaExtras.length} disp.`;
            if (extrasMostrados === '' && articulo.adicionales && articulo.adicionales !== "undefined") extrasMostrados = articulo.adicionales;

            let btnOpciones = `
                <button type="button" class="btn-editar" onclick="window.editarArticulo('${articulo.id}')">Editar</button> 
                <button type="button" class="btn-eliminar solo-manager" onclick="window.eliminarArticulo('${articulo.id}')">Borrar</button>
            `;

            tbody.innerHTML += `<tr><td><strong>${articulo.nombre || 'Sin Nombre'}</strong></td><td>${articulo.categoria || '-'}</td><td>${articulo.subcategoria || '-'}</td><td style="color: #7f8c8d; font-size:13px;">${extrasMostrados || '-'}</td><td style="color: var(--color-exito); font-weight: bold; font-size:14px;">${precioInfo}</td><td>${btnOpciones}</td></tr>`;
        });
    } catch (globalError) { console.error("Error al cargar la tabla:", globalError); }
};

// ==========================================
// 12. VENTAS DEL DÍA, CIERRES, TURNOS Y DASHBOARD ANALÍTICO
// ==========================================
window.filtroMetodoPagoActivo = null;

// --- 🔒 SISTEMA DE TURNOS Y CONTROL DE EFECTIVO ---
window.estadoCajaPOS = JSON.parse(localStorage.getItem('estadoCajaPOS')) || {
    abierto: false,
    cajeroApertura: null,
    horaApertura: null,
    fondoInicial: 0,
    idTurno: null
};

// 🚀 Sincronización en tiempo real del estado de la caja
if (typeof window.dbNube !== 'undefined') {
    window.dbNube.collection("estado_restaurante").doc("estado_caja").onSnapshot((doc) => {
        if (doc.exists) {
            window.estadoCajaPOS = doc.data();
            localStorage.setItem('estadoCajaPOS', JSON.stringify(window.estadoCajaPOS)); 
            
            // Refrescar el panel si alguien lo tiene abierto en la pantalla
            const vistaVentas = document.getElementById('vista-ventas');
            if (vistaVentas && !vistaVentas.classList.contains('oculto')) {
                if (typeof window.renderizarVentasDia === 'function') window.renderizarVentasDia();
            }
        }
    });
}

// Hook de Seguridad: Bloquea el módulo de cobro si la caja está cerrada O si están en un celular
if (!window.abrirModalPagosOriginalGuardado) {
    window.abrirModalPagosOriginalGuardado = window.abrirModalPagos;
    window.abrirModalPagos = function() {
        
        // 1. RESTRICCIÓN DE DISPOSITIVO Y ROL (Solo PC y perfil Caja/Manager)
        const esMovil = /Mobi|Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
        
        if (esMovil || (window.rolActual !== 'caja' && window.rolActual !== 'manager')) {
            if(typeof window.mostrarNotificacion === 'function') {
                window.mostrarNotificacion("⛔ COBRO DENEGADO. Los pagos solo se procesan en la PC de Caja.", "error");
            } else {
                alert("⛔ COBRO DENEGADO.\nLos cobros y facturación solo se pueden realizar en la computadora principal con el perfil de Caja.");
            }
            return;
        }

        // 2. RESTRICCIÓN DE TURNO ABIERTO
        if (!window.estadoCajaPOS.abierto) {
            if(typeof window.mostrarNotificacion === 'function') {
                window.mostrarNotificacion("⛔ CAJA CERRADA. Debe abrir el turno en la PC con el perfil de Caja.", "error");
            } else {
                alert("⛔ ATENCIÓN: LA CAJA ESTÁ CERRADA.\nDebe abrir el turno en la PC con el perfil de Caja antes de poder cobrar.");
            }
            return;
        }
        
        // Si pasa las dos pruebas, abre la ventana de pagos normalmente
        window.abrirModalPagosOriginalGuardado();
    };
}

window.abrirModalControlTurno = function(tipo) {
    if (document.getElementById('modal-control-turno')) document.getElementById('modal-control-turno').remove();

    let titulo = tipo === 'ABRIR' ? '🟢 ABRIR TURNO DE CAJA' : '🔴 CERRAR TURNO E IMPRIMIR';
    let labelMonto = tipo === 'ABRIR' ? 'Fondo base para iniciar (₡):' : 'Dinero que dejarás en caja (Base próxima) ₡:';
    let accionBtn = tipo === 'ABRIR' ? 'window.procesarAperturaTurno()' : 'window.procesarCierreTurno()';
    let colorBtn = tipo === 'ABRIR' ? 'var(--color-exito)' : 'var(--color-peligro)';

    const modalHtml = `
        <div id="modal-control-turno" class="modal-overlay-sistema" style="z-index: 999999; display:flex; justify-content:center; align-items:center; position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(15,23,42,0.85); backdrop-filter:blur(8px);">
            <div style="background:white; padding:30px; border-radius:16px; width:100%; max-width:400px; box-shadow:0 25px 50px -12px rgba(0,0,0,0.5); position:relative; text-align:center;">
                <button type="button" onclick="document.getElementById('modal-control-turno').remove()" style="position:absolute; top:15px; right:15px; background:#f1f5f9; border:none; font-size:1.2rem; cursor:pointer; color:#64748b; border-radius:50%; width:35px; height:35px; display:flex; align-items:center; justify-content:center;">✖</button>
                <h2 style="margin:0 0 15px 0; color:var(--color-primario); font-size:1.5rem;">${titulo}</h2>
                
                <div style="margin-bottom:20px; text-align:left;">
                    <label style="font-weight:bold; color:#475569; display:block; margin-bottom:5px;">Tu PIN de seguridad:</label>
                    <input type="password" id="input-turno-pin" class="input-pos-control" placeholder="****" style="text-align:center; font-size:2rem; letter-spacing:8px; font-weight:bold;">
                </div>

                <div style="margin-bottom:25px; text-align:left;">
                    <label style="font-weight:bold; color:#475569; display:block; margin-bottom:5px;">${labelMonto}</label>
                    <input type="number" id="input-turno-monto" class="input-pos-control" placeholder="0" style="text-align:center; font-size:1.8rem; color:var(--color-acento); font-weight:900;">
                </div>

                <button type="button" onclick="${accionBtn}" style="background:${colorBtn}; color:white; width:100%; padding:15px; border:none; border-radius:8px; font-weight:900; font-size:1.1rem; cursor:pointer; box-shadow:0 4px 6px rgba(0,0,0,0.1);">Confirmar y Ejecutar</button>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHtml);
    setTimeout(() => document.getElementById('input-turno-pin').focus(), 100);
};

window.procesarAperturaTurno = function() {
    const pin = document.getElementById('input-turno-pin').value;
    const monto = parseFloat(document.getElementById('input-turno-monto').value) || 0;
    
    let usuario = window.dbUsuariosSistema.find(u => String(u.pin) === String(pin));
    if (!usuario) { alert("❌ PIN INCORRECTO o Usuario no encontrado."); return; }
    
    window.estadoCajaPOS = {
        abierto: true,
        cajeroApertura: usuario.nombre,
        horaApertura: new Date().getTime(),
        fondoInicial: monto,
        idTurno: 'turno_' + Date.now()
    };
    
    localStorage.setItem('estadoCajaPOS', JSON.stringify(window.estadoCajaPOS));
    
    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("estado_restaurante").doc("estado_caja").set(window.estadoCajaPOS).catch(e => console.error(e));
    }
    
    document.getElementById('modal-control-turno').remove();
    if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion(`✅ Turno abierto por ${usuario.nombre}`);
    window.renderizarVentasDia(); 
};

window.procesarCierreTurno = function() {
    const pin = document.getElementById('input-turno-pin').value;
    const montoQueda = parseFloat(document.getElementById('input-turno-monto').value) || 0;
    
    let usuario = window.dbUsuariosSistema.find(u => String(u.pin) === String(pin));
    if (!usuario) { alert("❌ PIN INCORRECTO o Usuario no encontrado."); return; }
    
    let fApertura = window.estadoCajaPOS.horaApertura;
    let fCierre = new Date().getTime();
    
    let ventasTurno = window.ventasDelDia.filter(v => {
        if (!v.fecha) return false;
        let tVenta = window.parseFechaCR(v.fecha).getTime();
        return tVenta >= fApertura && tVenta <= fCierre;
    });

    let totalEfectivo = 0, totalSinpe = 0, totalTarjeta = 0;
    
    ventasTurno.forEach(venta => {
        if (venta.pagos && venta.pagos.length > 0) {
            venta.pagos.forEach(p => {
                let met = p.metodo.toUpperCase();
                if (met.includes('EFECTIVO')) totalEfectivo += p.monto;
                if (met.includes('SINPE')) totalSinpe += p.monto;
                if (met.includes('TARJETA')) totalTarjeta += p.monto;
            });
        } else {
            let met = (venta.metodoPagoPrincipal || 'Efectivo').toUpperCase();
            if (met.includes('EFECTIVO')) totalEfectivo += venta.total;
            if (met.includes('SINPE')) totalSinpe += venta.total;
            if (met.includes('TARJETA')) totalTarjeta += venta.total;
        }
    });

    let fondoInicial = window.estadoCajaPOS.fondoInicial;
    let efectivoEsperado = fondoInicial + totalEfectivo;
    let efectivoBolsita = efectivoEsperado - montoQueda; 

    let datosCorte = {
        idTurno: window.estadoCajaPOS.idTurno,
        apertura: new Date(window.estadoCajaPOS.horaApertura).toLocaleString('es-CR'),
        cierre: new Date().toLocaleString('es-CR'),
        cajeroApertura: window.estadoCajaPOS.cajeroApertura,
        cajeroCierre: usuario.nombre,
        fondoInicial: fondoInicial,
        fondoQueda: montoQueda,
        ventasEfectivo: totalEfectivo,
        ventasSinpe: totalSinpe,
        ventasTarjeta: totalTarjeta,
        efectivoBolsita: efectivoBolsita,
        efectivoEsperado: efectivoEsperado
    };

    window.imprimirTicketCierreTurno(datosCorte);
    
    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("cortes_turno").doc(datosCorte.idTurno).set(datosCorte).catch(e => console.log(e));
    }

    window.estadoCajaPOS = { abierto: false, cajeroApertura: null, horaApertura: null, fondoInicial: 0, idTurno: null };
    localStorage.setItem('estadoCajaPOS', JSON.stringify(window.estadoCajaPOS));
    
    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("estado_restaurante").doc("estado_caja").set(window.estadoCajaPOS).catch(e => console.error(e));
    }
    
    document.getElementById('modal-control-turno').remove();
    if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion(`🔴 Turno cerrado por ${usuario.nombre}. Efectivo a depositar: ₡${efectivoBolsita.toFixed(2)}`);
    window.renderizarVentasDia();
};

window.imprimirTicketCierreTurno = function(datos) {
    const htmlCorte = `
        <div style="font-family: 'Courier New', Courier, monospace !important; width:280px; padding:5px; background:white; color:black; font-size:14px; font-weight:900;">
            <div style="text-align:center;">
                <h2 style="margin:0; font-size:24px; font-weight:900; text-transform:uppercase;">CORTE DE CAJA</h2>
                <div style="font-size:12px; margin-top:5px; font-weight:bold;">${window.configuracionSistema?.nombre || 'Restaurante'}</div>
                <div style="border-top:2px dashed #000; margin:10px 0;"></div>
                <div style="text-align:left; font-size:13px; line-height:1.4;">
                    <div><strong>Apertura:</strong> ${datos.apertura}</div>
                    <div><strong>Por:</strong> ${datos.cajeroApertura}</div>
                    <div><strong>Cierre:</strong> ${datos.cierre}</div>
                    <div><strong>Por:</strong> ${datos.cajeroCierre}</div>
                </div>
                <div style="border-top:2px dashed #000; margin:10px 0;"></div>
            </div>
            
            <div style="display:flex; justify-content:space-between; margin-bottom:8px; font-size:14px;">
                <span>Fondo Base (Inicio):</span> <strong>₡${datos.fondoInicial.toFixed(2)}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:8px; font-size:14px;">
                <span>(+) Ventas Efectivo:</span> <strong>₡${datos.ventasEfectivo.toFixed(2)}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:8px; font-size:15px; border-bottom:1px dotted #000; padding-bottom:5px;">
                <span>(=) EFECTIVO ESPERADO:</span> <strong>₡${datos.efectivoEsperado.toFixed(2)}</strong>
            </div>
            
            <div style="display:flex; justify-content:space-between; margin-bottom:8px; font-size:14px; margin-top:10px;">
                <span>(-) Base Próximo Turno:</span> <strong>- ₡${datos.fondoQueda.toFixed(2)}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:8px; font-size:16px; border:2px solid #000; padding:5px; margin-top:5px; text-transform:uppercase;">
                <span><strong>A BOLSITA:</strong></span> <strong>₡${datos.efectivoBolsita.toFixed(2)}</strong>
            </div>

            <div style="border-top:2px dashed #000; margin:15px 0 10px 0;"></div>
            <div style="text-align:center; font-size:14px; font-weight:bold; margin-bottom:8px;">
                --- DIGITALES (NO SUMAN A CAJA) ---
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:8px; font-size:14px;">
                <span>SINPE MÓVIL:</span> <strong>₡${datos.ventasSinpe.toFixed(2)}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:8px; font-size:14px;">
                <span>TARJETAS:</span> <strong>₡${datos.ventasTarjeta.toFixed(2)}</strong>
            </div>

            <div style="border-top:2px dashed #000; margin:20px 0;"></div>
            <div style="text-align:center; font-size:13px; font-weight:bold; margin-top:30px;">
                Firma de Cierre Conforme<br><br><br>
                ______________________<br>
                ${datos.cajeroCierre}
            </div>
            <div style="text-align:center; font-size:12px; font-weight:bold; margin-top:15px;">
                --- FIN DEL CORTE ---
            </div>
        </div>
    `;
    
    let iframe = document.getElementById('iframe-corte');
    if(!iframe) {
        iframe = document.createElement('iframe');
        iframe.id = 'iframe-corte';
        iframe.style.position = 'fixed'; iframe.style.right = '0'; iframe.style.bottom = '0'; iframe.style.width = '0'; iframe.style.height = '0'; iframe.style.border = '0';
        document.body.appendChild(iframe);
    }
    let doc = iframe.contentWindow.document;
    doc.open();
    doc.write('<html><head><title>Corte Turno</title></head><body style="margin:0;">' + htmlCorte + '</body></html>');
    doc.close();

    setTimeout(() => { iframe.contentWindow.focus(); iframe.contentWindow.print(); }, 500);
};

window.parseFechaCR = function(fechaStr) {
    if (!fechaStr) return new Date();
    try {
        let fechaSola = String(fechaStr).split(',')[0].trim();
        if (fechaSola.includes('/')) {
            let partes = fechaSola.split('/');
            if(partes.length === 3) {
                return new Date(parseInt(partes[2]), parseInt(partes[1]) - 1, parseInt(partes[0]));
            }
        } else if (fechaSola.includes('-')) {
            let partes = fechaSola.split('-');
            if(partes.length === 3) {
                return new Date(parseInt(partes[0]), parseInt(partes[1]) - 1, parseInt(partes[2]));
            }
        }
    } catch(e) {
        console.warn("No se pudo parsear la fecha:", fechaStr);
    }
    return new Date(fechaStr);
};

window.resetearFiltroFechasHoy = function() {
    const fDesde = document.getElementById('filtro-fecha-desde');
    const fHasta = document.getElementById('filtro-fecha-hasta');
    
    if (fDesde && (!fDesde.value || !fHasta.value)) {
        const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' });
        const hoyStr = formatter.format(new Date()); 
        if(fDesde) fDesde.value = hoyStr;
        if(fHasta) fHasta.value = hoyStr;
    }
    
    window.renderizarVentasDia();
    if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Datos Refrescados");
};

window.renderizarVentasDia = function() {
    const vistaVentas = document.getElementById('vista-ventas');
    if (!vistaVentas) return;

    // 🚀 Limpiar duplicados de la memoria global para que no afecte Cierres de Caja
    let mapaGlobalUnicas = new Map();
    window.ventasDelDia.forEach(v => {
        if(v && v.consecutivo) mapaGlobalUnicas.set(v.consecutivo, v);
    });
    window.ventasDelDia = Array.from(mapaGlobalUnicas.values());

    setTimeout(() => {
        const btnHoy = document.querySelector('button[onclick*="resetearFiltroFechasHoy"]');
        if (btnHoy) {
            btnHoy.innerHTML = "🔄 Refrescar";
            btnHoy.style.background = "var(--color-secundario)";
        }
    }, 100);

    if (!document.getElementById('dashboard-cierres-inyectado')) {
        const contenedorTabla = document.querySelector('.tabla-contenedor') || vistaVentas.querySelector('table').parentNode;
        
        const htmlDashboard = `
            <div id="dashboard-cierres-inyectado" style="margin-bottom: 25px;">
                <div id="panel-control-turno" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px; background:white; padding:15px 25px; border-radius:12px; border:2px solid var(--color-borde); box-shadow:var(--sombra-suave); flex-wrap:wrap; gap:15px;">
                </div>
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 15px; margin-bottom: 15px;">
                    <div onclick="window.filtrarDashboardPorPago('Efectivo')" class="dash-card" style="background: white; border: 2px solid #cbd5e1; border-radius: 12px; padding: 15px; cursor: pointer; transition: 0.2s; box-shadow: 0 4px 6px rgba(0,0,0,0.05); text-align: center;">
                        <h4 style="margin: 0; color: #64748b; font-size: 0.9rem;">💵 Efectivo</h4>
                        <h2 id="dash-card-efectivo" style="margin: 5px 0 0 0; color: var(--color-primario); font-size: 1.5rem;">₡0.00</h2>
                    </div>
                    <div onclick="window.filtrarDashboardPorPago('SINPE')" class="dash-card" style="background: white; border: 2px solid #cbd5e1; border-radius: 12px; padding: 15px; cursor: pointer; transition: 0.2s; box-shadow: 0 4px 6px rgba(0,0,0,0.05); text-align: center;">
                        <h4 style="margin: 0; color: #64748b; font-size: 0.9rem;">📱 SINPE Móvil</h4>
                        <h2 id="dash-card-sinpe" style="margin: 5px 0 0 0; color: var(--color-primario); font-size: 1.5rem;">₡0.00</h2>
                    </div>
                    <div onclick="window.filtrarDashboardPorPago('Tarjeta')" class="dash-card" style="background: white; border: 2px solid #cbd5e1; border-radius: 12px; padding: 15px; cursor: pointer; transition: 0.2s; box-shadow: 0 4px 6px rgba(0,0,0,0.05); text-align: center;">
                        <h4 style="margin: 0; color: #64748b; font-size: 0.9rem;">💳 Tarjeta</h4>
                        <h2 id="dash-card-tarjeta" style="margin: 5px 0 0 0; color: var(--color-primario); font-size: 1.5rem;">₡0.00</h2>
                    </div>
                    <div onclick="window.filtrarDashboardPorPago('Crédito')" class="dash-card" style="background: white; border: 2px solid #cbd5e1; border-radius: 12px; padding: 15px; cursor: pointer; transition: 0.2s; box-shadow: 0 4px 6px rgba(0,0,0,0.05); text-align: center;">
                        <h4 style="margin: 0; color: #ef4444; font-size: 0.9rem;">📝 Créditos Pendientes</h4>
                        <h2 id="dash-card-credito" style="margin: 5px 0 0 0; color: #ef4444; font-size: 1.5rem;">₡0.00</h2>
                    </div>
                    <div class="dash-card" style="background: #f0fdf4; border: 2px dashed #10b981; border-radius: 12px; padding: 15px; text-align: center;">
                        <h4 style="margin: 0; color: #047857; font-size: 0.9rem;">💸 Abonos Recibidos</h4>
                        <h2 id="dash-card-abonos" style="margin: 5px 0 0 0; color: #10b981; font-size: 1.5rem;">₡0.00</h2>
                    </div>
                </div>
            </div>
        `;
        if (contenedorTabla) contenedorTabla.insertAdjacentHTML('beforebegin', htmlDashboard);
    }

    let panelTurno = document.getElementById('panel-control-turno');
    if (panelTurno) {
        let txtEstado = window.estadoCajaPOS.abierto ? 
            `<div style="display:flex; flex-direction:column;"><span style="color:var(--color-exito); font-weight:900; font-size:1.2rem;">🟢 CAJA ABIERTA</span><span style="font-size:0.9rem; color:#64748b;">Turno activo por <b>${window.estadoCajaPOS.cajeroApertura}</b> desde las ${new Date(window.estadoCajaPOS.horaApertura).toLocaleTimeString('es-CR')}</span></div>` : 
            `<div style="display:flex; flex-direction:column;"><span style="color:var(--color-peligro); font-weight:900; font-size:1.2rem;">🔴 CAJA CERRADA</span><span style="font-size:0.9rem; color:#64748b;">Debe abrir caja para poder registrar cobros e imprimir cortes.</span></div>`;
            
        let btnTurno = window.estadoCajaPOS.abierto ? 
            `<button type="button" onclick="window.abrirModalControlTurno('CERRAR')" style="background:var(--color-peligro); color:white; padding:12px 20px; border-radius:8px; border:none; font-weight:900; font-size:1.1rem; cursor:pointer; box-shadow:0 4px 6px rgba(239,68,68,0.3);">🔴 CERRAR TURNO E IMPRIMIR</button>` : 
            `<button type="button" onclick="window.abrirModalControlTurno('ABRIR')" style="background:var(--color-exito); color:white; padding:12px 20px; border-radius:8px; border:none; font-weight:900; font-size:1.1rem; cursor:pointer; box-shadow:0 4px 6px rgba(16,185,129,0.3);">🟢 ABRIR CAJA</button>`;
            
        panelTurno.innerHTML = `${txtEstado}<div>${btnTurno}</div>`;
    }

    const tbody = document.getElementById('cuerpo-tabla-ventas-dia');
    const spanTotal = document.getElementById('total-ventas-calculado-dia');
    if (!tbody || !spanTotal) return;

    const fDesdeInput = document.getElementById('filtro-fecha-desde');
    const fHastaInput = document.getElementById('filtro-fecha-hasta');
    
    if (fDesdeInput && !fDesdeInput.value) {
        const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' });
        const hoyStr = formatter.format(new Date()); 
        fDesdeInput.value = hoyStr;
        if(fHastaInput) fHastaInput.value = hoyStr;
    }

    let fechaDesdeObj = fDesdeInput && fDesdeInput.value ? new Date(fDesdeInput.value + "T00:00:00") : new Date();
    fechaDesdeObj.setHours(0,0,0,0);
    
    let fechaHastaObj = fHastaInput && fHastaInput.value ? new Date(fHastaInput.value + "T23:59:59") : new Date();
    fechaHastaObj.setHours(23,59,59,999);

    let ventasFiltradasPorFecha = window.ventasDelDia.filter(venta => {
        let dVenta;
        if (venta.fechaOperativa) {
            dVenta = new Date(venta.fechaOperativa + "T12:00:00"); 
        } else if (venta.fecha) {
            dVenta = window.parseFechaCR(venta.fecha);
        } else {
            return false;
        }
        return dVenta >= fechaDesdeObj && dVenta <= fechaHastaObj;
    });

    // 🚀 Ordenar de la más nueva a la más vieja
    ventasFiltradasPorFecha.sort((a, b) => b.consecutivo - a.consecutivo);

    let sumaTotalCaja = 0;
    let sumaTotalAbonos = 0; 
    let resumenPagos = { 'Efectivo': 0, 'SINPE Móvil': 0, 'Tarjeta': 0, 'Crédito': 0 };

    ventasFiltradasPorFecha.forEach(venta => {
        sumaTotalCaja += venta.total;

        if (venta.mesaAsiento === "ABONO DE CRÉDITO") {
            sumaTotalAbonos += venta.total;
        }

        if (venta.pagos && venta.pagos.length > 0) {
            venta.pagos.forEach(p => {
                let metodoMatch = p.metodo;
                if (metodoMatch.includes('SINPE')) metodoMatch = 'SINPE Móvil'; 
                if (resumenPagos[metodoMatch] !== undefined) resumenPagos[metodoMatch] += p.monto;
            });
        } else {
            let metodoMatch = venta.metodoPagoPrincipal || 'Efectivo';
            if (metodoMatch.includes('SINPE')) metodoMatch = 'SINPE Móvil';
            if (resumenPagos[metodoMatch] !== undefined) resumenPagos[metodoMatch] += venta.total;
        }
    });

    const eEfectivo = document.getElementById('dash-card-efectivo');
    const eSinpe = document.getElementById('dash-card-sinpe');
    const eTarjeta = document.getElementById('dash-card-tarjeta');
    const eCredito = document.getElementById('dash-card-credito');
    const eAbonos = document.getElementById('dash-card-abonos');

    if (eEfectivo) eEfectivo.innerText = `₡${resumenPagos['Efectivo'].toFixed(2)}`;
    if (eSinpe) eSinpe.innerText = `₡${resumenPagos['SINPE Móvil'].toFixed(2)}`;
    if (eTarjeta) eTarjeta.innerText = `₡${resumenPagos['Tarjeta'].toFixed(2)}`;
    if (eCredito) eCredito.innerText = `₡${resumenPagos['Crédito'].toFixed(2)}`;
    if (eAbonos) eAbonos.innerText = `₡${sumaTotalAbonos.toFixed(2)}`;
    if (spanTotal) spanTotal.innerText = sumaTotalCaja.toFixed(2);

    let ventasAMostrar = ventasFiltradasPorFecha;
    
    document.querySelectorAll('.dash-card').forEach(card => card.style.borderColor = '#cbd5e1');
    if (window.filtroMetodoPagoActivo) {
        document.querySelectorAll('.dash-card h4').forEach(h4 => {
            if (h4.innerText.includes(window.filtroMetodoPagoActivo)) {
                h4.parentElement.style.borderColor = 'var(--color-acento)';
                h4.parentElement.style.borderWidth = '3px';
            }
        });

        ventasAMostrar = ventasFiltradasPorFecha.filter(v => {
            if (v.pagos && v.pagos.length > 0) {
                return v.pagos.some(p => p.metodo.includes(window.filtroMetodoPagoActivo));
            }
            return (v.metodoPagoPrincipal || '').includes(window.filtroMetodoPagoActivo);
        });
    }

    tbody.innerHTML = '';

    if (ventasAMostrar.length === 0) {
        let msg = window.filtroMetodoPagoActivo ? `No hay facturas pagadas con ${window.filtroMetodoPagoActivo} en estas fechas.` : `No hay ventas registradas en el periodo seleccionado.`;
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#7f8c8d; padding:30px;">${msg}</td></tr>`; 
        return;
    }

    ventasAMostrar.forEach(venta => {
        let subtotalFila = venta.articulos ? venta.articulos.reduce((s, a) => s + (a.precioTotal || 0), 0) : venta.total;
        let servFila = venta.total - subtotalFila;
        let badgeServicio = servFila > 1 ? `<br><span style="font-size:0.75rem; background:#ecfdf5; color:#10b981; padding:2px 6px; border-radius:6px; border:1px solid #10b981; display:inline-block; margin-top:4px;">+10% (₡${servFila.toFixed(0)})</span>` : '';
        
        let claseAbono = venta.mesaAsiento === "ABONO DE CRÉDITO" ? 'background:#f0fdf4;' : '';

        tbody.innerHTML += `
            <tr style="${claseAbono}">
                <td><strong>#${venta.consecutivo.toString().padStart(6, '0')}</strong><br><small style="color:#64748b;">${venta.fecha}</small></td>
                <td>${venta.mesaAsiento || 'N/A'}</td>
                <td>${venta.clienteData ? venta.clienteData.nombre : 'Sin nombre'}</td>
                <td>${venta.cajero} ${badgeServicio}</td>
                <td>${venta.metodoPagoPrincipal}</td>
                <td style="color:var(--color-primario); font-weight:bold;">₡${venta.total.toFixed(2)}</td>
                <td>
                    <button type="button" class="btn-editar" onclick="window.reimprimirTiquete(${venta.consecutivo})" title="Imprimir Copia">🖨️</button> 
                    <button type="button" class="btn-editar solo-manager" style="background:var(--color-advertencia); margin-left:5px; color:black;" onclick="window.editarFacturaCerrada(${venta.consecutivo})" title="Reabrir a Mesa">🔙</button>
                    <button type="button" class="btn-eliminar solo-manager" style="background:var(--color-peligro); margin-left:5px; color:white; border:none; padding:8px; border-radius:6px; font-weight:bold; cursor:pointer;" onclick="window.eliminarFacturaCerrada(${venta.consecutivo})" title="Eliminar Permanente">🗑️</button>
                </td>
            </tr>`;
    });
};

window.filtrarDashboardPorPago = function(metodo) {
    if (window.filtroMetodoPagoActivo === metodo) {
        window.filtroMetodoPagoActivo = null; 
    } else {
        window.filtroMetodoPagoActivo = metodo; 
    }
    window.renderizarVentasDia();
};

window.editarFacturaCerrada = function(consecutivo) {
    if (window.rolActual !== 'manager') { 
        if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("⚠️ Acceso denegado. Solo el Manager puede reabrir mesas.", "error"); 
        return; 
    }
    
    const index = window.ventasDelDia.findIndex(v => String(v.consecutivo) === String(consecutivo));
    
    if (index === -1) {
        alert("❌ No se encontró la factura en la base de datos local.");
        return;
    }

    let ventaExistente = window.ventasDelDia[index];

    let esAbono = ventaExistente.mesaAsiento === "ABONO DE CRÉDITO" || !ventaExistente.articulos || ventaExistente.articulos.length === 0;

    if (esAbono) {
        alert("⚠️ Esta transacción es un ABONO (no tiene productos de comida).\n\nPara devolver el dinero: Usa el botón rojo de la papelera 🗑️ para eliminar esta línea y haz el ajuste manual en el módulo de Créditos.");
        return;
    }

    if (confirm(`¿Reabrir la factura #${consecutivo}?\n\nSe borrará de las ventas cerradas y volverá a la sección de mesas para que la puedas modificar.`)) {
        let ventaAnulada = window.ventasDelDia[index];
        window.ventasDelDia.splice(index, 1); 
        localStorage.setItem('ventasDelDia', JSON.stringify(window.ventasDelDia));
        
        if (typeof window.dbNube !== 'undefined') {
            window.dbNube.collection("ventas_historico").doc(String(consecutivo)).delete().catch(e => console.log(e));
        }
        if (typeof window.guardarVentasNube === 'function') window.guardarVentasNube();
        
        const idReabierto = 'cta_reabierta_' + Date.now();
        window.baseDeDatosComandas[idReabierto] = { 
            id: idReabierto, 
            zona: ventaAnulada.mesaAsiento || ventaAnulada.zona || 'General', 
            nombre: (ventaAnulada.clienteData && ventaAnulada.clienteData.nombre) ? ventaAnulada.clienteData.nombre : 'Cuenta Reabierta', 
            mesero: ventaAnulada.cajero,
            articulos: ventaAnulada.articulos, 
            total: ventaAnulada.total, 
            aplicaServicio: (ventaAnulada.total - ventaAnulada.articulos.reduce((s, a) => s + (a.precioTotal || 0), 0)) > 1
        };
        
        window.guardarBDComandas();
        window.cambiarVista('mapa'); 
        if(typeof window.prepararComanda === 'function') window.prepararComanda(idReabierto); 
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Factura devuelta a las mesas exitosamente.");
    }
};

window.eliminarFacturaCerrada = function(consecutivo) {
    if (window.rolActual !== 'manager') { if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("⚠️ Solo el Manager puede borrar facturas.", "error"); return; }
    if (confirm(`⚠️ ALERTA: ¿Estás seguro de ELIMINAR PERMANENTEMENTE la factura #${consecutivo}?\n\nEsta acción no se puede deshacer y los datos se borrarán de la caja y de la nube.`)) {
        const index = window.ventasDelDia.findIndex(v => v.consecutivo === consecutivo);
        if (index > -1) {
            window.ventasDelDia.splice(index, 1);
            localStorage.setItem('ventasDelDia', JSON.stringify(window.ventasDelDia));
            if (typeof window.dbNube !== 'undefined') {
                window.dbNube.collection("ventas_historico").doc(consecutivo.toString()).delete().catch(e=>e);
            }
            if (typeof window.guardarVentasNube === 'function') window.guardarVentasNube();
            window.renderizarVentasDia();
            if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("🗑️ Factura eliminada correctamente.");
        }
    }
};

window.reimprimirTiquete = function(consecutivo) {
    const venta = window.ventasDelDia.find(v => v.consecutivo === consecutivo);
    if(venta) { 
        let aplicaServ = (venta.total - venta.articulos.reduce((s, a) => s + (a.precioTotal||0), 0)) > 1;
        const cuentaFalsa = { total: venta.total, aplicaServicio: aplicaServ, articulos: venta.articulos }; 
        if(typeof window.generarEImprimirTiquete==='function') window.generarEImprimirTiquete(cuentaFalsa, venta.pagos, venta.consecutivo, venta.fecha + " (COPIA)", venta.cajero, venta.clienteData); 
    }
};

// ==========================================
// 13. MÓDULO DE DIVISIÓN DE CUENTAS EXACTA
// ==========================================
window.cuentaDivisionTemporal = []; 

window.inyectarModalDivision = function() {
    if(document.getElementById('modal-dividir-cuenta')) document.getElementById('modal-dividir-cuenta').remove(); 
    const htmlModal = `
        <div id="modal-dividir-cuenta" class="modal-overlay-sistema oculto" style="z-index: 6000 !important;">
            <div class="ventana-modal-wrapper" style="max-width: 550px;">
                <header class="modal-encabezado-header">
                    <h2>Separar Cuenta</h2>
                    <button type="button" class="btn-cerrar-modal-x" onclick="window.cerrarModalDividirCuenta()">&times;</button>
                </header>
                <main class="modal-cuerpo-body">
                    <div style="margin-bottom: 25px; padding-bottom: 20px; border-bottom: 2px dashed var(--color-borde);">
                        <h4 style="margin-bottom: 15px; color: var(--color-secundario);">A) Calculadora por Personas (Monto exacto):</h4>
                        <div style="display: flex; gap: 10px; align-items: center;">
                            <input type="number" id="input-div-personas" class="input-pos-control" placeholder="Ej: 4" min="2" style="width: 120px; font-size: 1.2rem; text-align: center; font-weight: bold;">
                            <button type="button" class="btn-categoria" onclick="window.calcularDivisionPorInput()" style="flex:1; padding: 12px; background: var(--color-primario); color: white; border-radius: 8px;">Calcular Cuota</button>
                        </div>
                    </div>
                    <div>
                        <h4 style="margin-bottom: 15px; color: var(--color-secundario);">B) Seleccionar Artículos para Separar:</h4>
                        <div id="lista-articulos-dividir" style="display:flex; flex-direction:column; gap:10px; max-height: 220px; overflow-y:auto; border:1px solid var(--color-borde); padding:10px; border-radius:10px; background: #f8fafc;"></div>
                    </div>
                    <div style="margin-top: 25px; background: #eff6ff; padding: 15px; border-radius: 10px; text-align: center; border: 2px solid #bfdbfe;">
                        <span style="font-size:1.1rem; font-weight:bold; color:var(--color-primario);">Monto Seleccionado: </span>
                        <span style="font-size:1.6rem; font-weight:bold; color:var(--color-acento);">₡<span id="total-division-calculado">0.00</span></span>
                    </div>
                </main>
                <footer class="modal-pie-footer" style="display:flex; flex-direction:column; gap:10px; width:100%;">
                    <div style="display:flex; gap:10px; width:100%;">
                        <button type="button" class="btn-modal-ejecutar-guardar" onclick="window.procesarSeparacionCuenta('cobrar')" style="background-color: var(--color-exito); flex:1; padding:14px;">💳 Cobrar Ya</button>
                        <button type="button" class="btn-modal-ejecutar-guardar" onclick="window.procesarSeparacionCuenta('mesa')" style="background-color: var(--color-acento); flex:1; padding:14px;">📌 Dejar en Mesa</button>
                    </div>
                    <button type="button" class="btn-modal-cerrar-default" onclick="window.cerrarModalDividirCuenta()" style="width:100%; background:#94a3b8;">Volver al Cobro General</button>
                </footer>
            </div>
        </div>`;
    document.body.insertAdjacentHTML('beforeend', htmlModal);
};

window.abrirModalDividirCuenta = function() {
    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    if (!cuenta || !cuenta.articulos || cuenta.articulos.length === 0) { if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("⚠️ No hay nada que dividir", "error"); return; }
    const tDiv = document.getElementById('total-division-calculado');
    if(tDiv) tDiv.innerText = "0.00";
    const iDiv = document.getElementById('input-div-personas');
    if (iDiv) iDiv.value = "";
    window.cuentaDivisionTemporal = []; 

    const contenedorArticulos = document.getElementById('lista-articulos-dividir');
    if(!contenedorArticulos) return;
    
    contenedorArticulos.innerHTML = cuenta.articulos.map((art, index) => {
        if(!art) return '';
        let extrasHTML = (art.adicionales && String(art.adicionales).trim() !== "undefined") ? `<div style="font-size:0.8rem; color:#7f8c8d; margin-top:3px;">${art.adicionales}</div>` : '';
        window.cuentaDivisionTemporal[index] = { nombre: art.nombre, precioUnitario: art.precioUnitario, cantidadMax: art.cantidad, cantidadSeleccionada: 0 };
        return `
            <div style="display:flex; justify-content:space-between; align-items:center; padding: 12px; background: white; border: 1px solid var(--color-borde); border-radius: 8px;">
                <div style="flex:1; padding-right:10px;">
                    <div style="font-weight:bold; color:var(--color-primario); font-size:1rem;">${art.nombre}</div>
                    <div style="color:var(--color-acento); font-weight:bold; font-size:0.95rem;">₡${art.precioUnitario} <span style="color:#94a3b8; font-size:0.8rem; font-weight:normal;">(Disp: ${art.cantidad})</span></div>
                    ${extrasHTML}
                </div>
                <div style="display:flex; align-items:center; gap:8px; background: #f1f5f9; padding: 5px; border-radius: 8px;">
                    <button type="button" onclick="window.cambiarCantDivision(${index}, -1)" style="width:34px; height:34px; border-radius:6px; border:none; background:var(--color-peligro); color:white; font-weight:bold; font-size:1.3rem; cursor:pointer;">-</button>
                    <span id="cant-div-${index}" style="font-weight:900; font-size:1.2rem; width:25px; text-align:center; color:var(--color-primario);">0</span>
                    <button type="button" onclick="window.cambiarCantDivision(${index}, 1)" style="width:34px; height:34px; border-radius:6px; border:none; background:var(--color-exito); color:white; font-weight:bold; font-size:1.3rem; cursor:pointer;">+</button>
                </div>
            </div>`;
    }).join('');
    const modal = document.getElementById('modal-dividir-cuenta');
    if(modal) modal.classList.remove('oculto');
};

window.cambiarCantDivision = function(index, cambio) {
    let item = window.cuentaDivisionTemporal[index];
    if (!item) return;
    let nuevaCant = item.cantidadSeleccionada + cambio;
    if (nuevaCant >= 0 && nuevaCant <= item.cantidadMax) {
        item.cantidadSeleccionada = nuevaCant;
        const elCant = document.getElementById(`cant-div-${index}`);
        if(elCant) elCant.innerText = nuevaCant;
        const iDiv = document.getElementById('input-div-personas');
        if (iDiv) iDiv.value = "";
        window.recalcularTotalDivision();
    }
};

window.calcularDivisionPorInput = function() {
    const input = document.getElementById('input-div-personas');
    if(!input) return;
    let partes = parseInt(input.value);
    if(isNaN(partes) || partes < 2) { if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("⚠️ Ingrese un número válido de personas (mín. 2)", "error"); return; }
    
    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    if(!cuenta) return;
    let montoDividido = cuenta.total / partes;

    window.cuentaDivisionTemporal.forEach((item, index) => {
        if(item) item.cantidadSeleccionada = 0; 
        const span = document.getElementById(`cant-div-${index}`); 
        if(span) span.innerText = "0";
    });
    const tDiv = document.getElementById('total-division-calculado');
    if(tDiv) tDiv.innerText = parseFloat(montoDividido).toFixed(2);
    if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion(`Calculado para ${partes} personas`);
};

window.recalcularTotalDivision = function() {
    let total = 0;
    window.cuentaDivisionTemporal.forEach(item => { 
        if(item) total += (item.cantidadSeleccionada * item.precioUnitario); 
    });
    
    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    if (cuenta && cuenta.aplicaServicio) total += (total * 0.10);
    
    const tDiv = document.getElementById('total-division-calculado');
    if(tDiv) tDiv.innerText = parseFloat(total).toFixed(2); 
};

window.procesarSeparacionCuenta = function(accion) {
    try {
        const elTotal = document.getElementById('total-division-calculado');
        if(!elTotal) return;
        let totalCalculado = parseFloat(elTotal.innerText);
        if (totalCalculado <= 0) { if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("⚠️ Selecciona artículos o calcula un monto primero", "error"); return; }
        
        let itemsSeleccionados = window.cuentaDivisionTemporal.filter(item => item && item.cantidadSeleccionada > 0);

        if (itemsSeleccionados.length > 0) {
            window.extraerPlatosYCrearSubCuenta(itemsSeleccionados, accion);
        } else {
            if (accion === 'mesa') { if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("⚠️ Para dejar en mesa debes seleccionar qué platos específicos se separan.", "error"); return; }
            window.cerrarModalDividirCuenta(); 
            const inputPago = document.getElementById('input-monto-pago');
            if (inputPago) { 
                inputPago.value = totalCalculado.toFixed(2); 
                if(typeof window.calcularVuelto==='function') window.calcularVuelto(); 
                if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion(`✅ Cuota cargada en caja: ₡${totalCalculado.toFixed(2)}`); 
            }
        }
    } catch (e) { console.error("Error al procesar separación:", e); }
};

window.extraerPlatosYCrearSubCuenta = function(itemsExtraidos, accion) {
    try {
        let cuentaOriginal = window.baseDeDatosComandas[window.elementoActivoId];
        if (!cuentaOriginal || !cuentaOriginal.articulos) return; 
        
        let nuevosArticulos = [];

        itemsExtraidos.forEach(itemSelec => {
            let indexEnOriginal = cuentaOriginal.articulos.findIndex(art => art && art.nombre === itemSelec.nombre && art.precioUnitario === itemSelec.precioUnitario);
            if(indexEnOriginal !== -1) {
                let artOriginal = cuentaOriginal.articulos[indexEnOriginal];
                nuevosArticulos.push({ 
                    nombre: artOriginal.nombre, 
                    precioUnitario: parseFloat(artOriginal.precioUnitario) || 0, 
                    cantidad: itemSelec.cantidadSeleccionada, 
                    cantidadEnviada: itemSelec.cantidadSeleccionada, 
                    precioTotal: parseFloat((itemSelec.cantidadSeleccionada * (parseFloat(artOriginal.precioUnitario) || 0)).toFixed(2)), 
                    adicionales: artOriginal.adicionales,
                    mesero: artOriginal.mesero || window.cajeroActual || 'General',
                    categoria: artOriginal.categoria || 'General' // 📌 Arrastramos la categoría (Crucial para el 10%)
                });
            }
        });

        const idSubCuenta = 'cta_' + Date.now();
        let divisionesExistentes = Object.values(window.baseDeDatosComandas).filter(c => c && c.zona === cuentaOriginal.zona).length;
        
        let subtotalSub = 0; 
        nuevosArticulos.forEach(a => subtotalSub += a.precioTotal);
        
        // 🔒 Cálculo matemático blindado
        let servSub = cuentaOriginal.aplicaServicio ? parseFloat((subtotalSub * 0.10).toFixed(2)) : 0;
        
        let subCuentaTemporal = { 
            id: idSubCuenta, 
            zona: cuentaOriginal.zona, 
            nombre: cuentaOriginal.nombre + ` (Sep ${divisionesExistentes})`,
            mesero: cuentaOriginal.mesero || window.cajeroActual,
            articulos: nuevosArticulos, 
            total: parseFloat((subtotalSub + servSub).toFixed(2)), 
            aplicaServicio: cuentaOriginal.aplicaServicio 
        };

        if (accion === 'cobrar') {
            window.cuentaVirtualEnCobro = subCuentaTemporal;
            window.itemsOriginalesParaRebajar = itemsExtraidos;
            
            window.cerrarModalDividirCuenta();
            if(typeof window.cerrarModalPagos==='function') window.cerrarModalPagos(); 
            
            setTimeout(() => { 
                window.abrirModalPagosEspecial(window.cuentaVirtualEnCobro);
            }, 300);
            
        } else {
            window.baseDeDatosComandas[idSubCuenta] = subCuentaTemporal;
            window.rebajarArticulosDeCuentaOriginal(itemsExtraidos, cuentaOriginal);
            window.guardarBDComandas();
            window.cerrarModalDividirCuenta();
            
            const pos = document.getElementById('pantalla-pos');
            if(pos) pos.classList.add('oculto'); 
            
            const nav = document.querySelector('.barra-navegacion-global');
            if(nav) nav.classList.remove('oculto');
            
            window.elementoActivoId = null; 
            if(typeof window.cambiarVista==='function') window.cambiarVista('mapa'); 
            if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("📌 Cuenta separada con éxito en la mesa.");
        }
    } catch(e) { console.error("Error al extraer:", e); }
};

window.rebajarArticulosDeCuentaOriginal = function(itemsExtraidos, cuentaOriginal) {
    if(!cuentaOriginal) return;
    itemsExtraidos.forEach(itemSelec => {
        let indexEnOriginal = cuentaOriginal.articulos.findIndex(art => art && art.nombre === itemSelec.nombre && art.precioUnitario === itemSelec.precioUnitario);
        if(indexEnOriginal !== -1) {
            let artOriginal = cuentaOriginal.articulos[indexEnOriginal];
            artOriginal.cantidad -= itemSelec.cantidadSeleccionada;
            artOriginal.precioTotal = parseFloat((artOriginal.cantidad * artOriginal.precioUnitario).toFixed(2));
            if((artOriginal.cantidadEnviada || 0) > artOriginal.cantidad) artOriginal.cantidadEnviada = artOriginal.cantidad;
        }
    });

    cuentaOriginal.articulos = cuentaOriginal.articulos.filter(art => art && art.cantidad > 0);
    let subtotalOrig = 0; 
    cuentaOriginal.articulos.forEach(a => { if (a) subtotalOrig += a.precioTotal; });
    let servOrig = cuentaOriginal.aplicaServicio ? subtotalOrig * 0.10 : 0;
    cuentaOriginal.total = parseFloat((subtotalOrig + servOrig).toFixed(2));
};

window.abrirModalPagosEspecial = function(cuentaEspecial) {
    const modalBody = document.querySelector('#modal-pagos .modal-cuerpo-body');
    if (!document.getElementById('info-cliente-factura') && modalBody) {
        modalBody.insertAdjacentHTML('afterbegin', `
            <div id="info-cliente-factura" class="grid-cliente-factura">
                <input type="text" id="fac-nombre" class="input-pos-control" placeholder="Nombre Cliente (Opcional)">
                <input type="text" id="fac-tel" class="input-pos-control" placeholder="Teléfono (Opcional)">
                <input type="email" id="fac-email" class="input-pos-control" placeholder="Email (Opcional)">
            </div>`);
    }
    
    window.saldoPendienteActual = cuentaEspecial.total;
    window.pagosParcialesRealizados = [];
    const elNombre = document.getElementById('fac-nombre');
    if(elNombre) elNombre.value = cuentaEspecial.nombre;

    const elTotal = document.getElementById('pago-total-cuenta');
    if(elTotal) elTotal.innerText = cuentaEspecial.total.toFixed(2);
    
    if(typeof window.seleccionarMetodoPago==='function') window.seleccionarMetodoPago('Efectivo', document.querySelector('.btn-metodo'));
    if(typeof window.actualizarUIModalPagos==='function') window.actualizarUIModalPagos();
    
    const modalPagos = document.getElementById('modal-pagos');
    if(modalPagos) modalPagos.classList.remove('oculto');
    
    setTimeout(() => { 
        const inputMonto = document.getElementById('input-monto-pago');
        if(inputMonto) inputMonto.focus(); 
    }, 100);
};

window.cerrarModalDividirCuenta = function() { 
    const modal = document.getElementById('modal-dividir-cuenta'); 
    if (modal) modal.classList.add('oculto'); 
};

// ==========================================
// 14. NÚCLEO DE SINCRONIZACIÓN Y ARRANQUE
// ==========================================

window.guardarConfiguracionGlobalNube = function() {
    if(typeof window.dbNube === 'undefined') return;
    
    // 🛡️ ESCUDO PROTECTOR: Recuperar IP y Candado si el formulario los borró accidentalmente
    const configGuardada = JSON.parse(localStorage.getItem('configuracionSistema')) || {};
    
    if (!window.configuracionSistema.ipRestaurante) {
        window.configuracionSistema.ipRestaurante = configGuardada.ipRestaurante || "";
    }
    if (window.configuracionSistema.bloquearRed === undefined) {
        window.configuracionSistema.bloquearRed = configGuardada.bloquearRed || false;
    }

    // Guardar localmente la versión corregida antes de subir
    localStorage.setItem('configuracionSistema', JSON.stringify(window.configuracionSistema));

    // Subir a la nube de forma segura
    window.dbNube.collection("estado_restaurante").doc("configuracion_global").set({
        zonas: window.zonasRestaurante || [], 
        categorias: window.dbCategoriasBase || [], 
        subcategorias: window.dbSubcategorias || [],
        guarniciones: window.dbModificadores || [], 
        extras: window.dbExtras || [], 
        configSistema: window.configuracionSistema, 
        consecutivoCocina: window.consecutivoCocinaGlobal || 1
    }).catch(err => console.error("Error sincronizando configuración global: ", err));
};

window.guardarVentasNube = function() { 
    localStorage.setItem('ventasDelDia', JSON.stringify(window.ventasDelDia));
    if(typeof window.dbNube !== 'undefined' && window.estadoSincronizacion.ventasListas) {
        window.dbNube.collection("estado_restaurante").doc("ventas_hoy").set({ ventas: window.ventasDelDia }).catch(err => console.error(err)); 
    }
};

window.forzarSubidaNube = function() {
    if(!confirm("⚠️ ADVERTENCIA: ¿Estás seguro de enviar todos los datos de esta PC a la nube? Si esta PC está vacía, borrará los datos de los celulares.")) return;
    
    window.guardarConfiguracionGlobalNube();
    if (window.catalogoMenu && window.catalogoMenu.length > 0 && typeof window.dbNube !== 'undefined') { 
        window.catalogoMenu.forEach(item => { 
            window.dbNube.collection("catalogo").doc(item.id.toString()).set(item).catch(err => console.error(err)); 
        }); 
    }
    if(typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("estado_restaurante").doc("comandas_activas").set(window.baseDeDatosComandas);
    }
    window.guardarVentasNube();
    
    if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("☁️ ¡Datos subidos con éxito!");
};

window.sincronizarConNube = function() {
    if(typeof window.dbNube === 'undefined') return;
    
    window.dbNube.collection("catalogo").onSnapshot((querySnapshot) => {  
        if (!querySnapshot.empty) {
            let menuActualizado = []; 
            querySnapshot.forEach((doc) => { menuActualizado.push(doc.data()); });
            window.catalogoMenu = menuActualizado; 
            localStorage.setItem('catalogoMenu', JSON.stringify(window.catalogoMenu));
            if(typeof window.actualizarTablaArticulos==='function') window.actualizarTablaArticulos(); 
            const pos = document.getElementById('pantalla-pos');
            if (pos && !pos.classList.contains('oculto')) {
                if(typeof window.cargarMenuPOS==='function') window.cargarMenuPOS();
            }
        }
    });

    window.dbNube.collection("estado_restaurante").doc("comandas_activas").onSnapshot((doc) => {
        window.estadoSincronizacion.comandasListas = true; 
        if (doc.exists) {
            const datosNube = doc.data();

            if (datosNube && Object.keys(datosNube).length > 0) {
                window.baseDeDatosComandas = datosNube; 
                localStorage.setItem('bdComandas', JSON.stringify(window.baseDeDatosComandas));
            } else {
                window.baseDeDatosComandas = {};
            }
            
            const vMapa = document.getElementById('vista-mapa');
            if (vMapa && !vMapa.classList.contains('oculto') && typeof window.renderizarZonasMapa==='function') window.renderizarZonasMapa();
            
            const vCuentas = document.getElementById('vista-cuentas');
            if (vCuentas && !vCuentas.classList.contains('oculto') && typeof window.renderizarCuentasGlobales==='function') window.renderizarCuentasGlobales();
            
            const vPos = document.getElementById('pantalla-pos');
            if (window.elementoActivoId && vPos && !vPos.classList.contains('oculto') && typeof window.actualizarInterfazTiquete==='function') window.actualizarInterfazTiquete(); 

            const modalZona = document.getElementById('modal-seleccion-zona');
            if (modalZona && !modalZona.classList.contains('oculto') && typeof window.renderizarCuentasEnZonaActiva === 'function') {
                window.renderizarCuentasEnZonaActiva();
            }
        }
    });

    window.dbNube.collection("estado_restaurante").doc("configuracion_global").onSnapshot((doc) => {
        if (doc.exists) {
            const data = doc.data();
            window.zonasRestaurante = data.zonas || window.zonasRestaurante; 
            window.dbCategoriasBase = data.categorias || window.dbCategoriasBase; 
            window.dbSubcategorias = data.subcategorias || window.dbSubcategorias; 
            window.dbModificadores = data.guarniciones || window.dbModificadores; 
            window.dbExtras = data.extras || window.dbExtras; 
            window.configuracionSistema = data.configSistema || window.configuracionSistema; 
            window.consecutivoCocinaGlobal = data.consecutivoCocina || window.consecutivoCocinaGlobal;
            
            localStorage.setItem('zonasRestauranteList', JSON.stringify(window.zonasRestaurante)); 
            localStorage.setItem('dbCategoriasBase', JSON.stringify(window.dbCategoriasBase)); 
            localStorage.setItem('dbSubcategorias', JSON.stringify(window.dbSubcategorias)); 
            localStorage.setItem('dbModificadores', JSON.stringify(window.dbModificadores)); 
            localStorage.setItem('dbExtras', JSON.stringify(window.dbExtras)); 
            localStorage.setItem('configuracionSistema', JSON.stringify(window.configuracionSistema)); 
            localStorage.setItem('consecutivoCocinaGlobal', window.consecutivoCocinaGlobal.toString());
            
            const vMapa = document.getElementById('vista-mapa');
            if (vMapa && !vMapa.classList.contains('oculto') && typeof window.renderizarZonasMapa==='function') window.renderizarZonasMapa();
            
            const vSis = document.getElementById('vista-sistema');
            if (vSis && !vSis.classList.contains('oculto') && typeof window.cargarConfiguracionSistemaUI==='function') window.cargarConfiguracionSistemaUI();
            
            if(typeof window.cargarListasEnFormulario==='function') window.cargarListasEnFormulario();
        }
    });

    window.dbNube.collection("estado_restaurante").doc("ventas_hoy").onSnapshot((doc) => {
        window.estadoSincronizacion.ventasListas = true; 
        if (doc.exists) {
            const data = doc.data(); 
            if (data.ventas && data.ventas.length > 0) {
                window.ventasDelDia = data.ventas; 
                localStorage.setItem('ventasDelDia', JSON.stringify(window.ventasDelDia));
            }
            const vVen = document.getElementById('vista-ventas');
            if (vVen && !vVen.classList.contains('oculto') && typeof window.renderizarVentasDia==='function') window.renderizarVentasDia();
        }
    });

    window.dbNube.collection("estado_restaurante").doc("usuarios_pos").onSnapshot((doc) => {
        if (doc.exists) {
            const data = doc.data();
            if (data.lista && data.lista.length > 0) {
                window.dbUsuariosSistema = data.lista;
                localStorage.setItem('dbUsuariosSistema', JSON.stringify(window.dbUsuariosSistema));
                
                if (typeof window.renderizarListaUsuariosAdmin === 'function') window.renderizarListaUsuariosAdmin();
                
                const selectChecador = document.getElementById('checador-select-usuario');
                if (selectChecador) {
                    let valorSeleccionado = selectChecador.value;
                    selectChecador.innerHTML = window.dbUsuariosSistema.map(u => `<option value="${u.nombre}">${u.nombre} (${(u.rol || 'empleado').toUpperCase()})</option>`).join('');
                    if (valorSeleccionado) selectChecador.value = valorSeleccionado;
                }
            }
        }
    });

    // 🚀 NUEVO ESCUCHADOR EN TIEMPO REAL: Sincroniza la lista de créditos en todos los dispositivos
    window.dbNube.collection("estado_restaurante").doc("creditos").onSnapshot((doc) => {
        if (doc.exists) {
            const data = doc.data();
            if (data.lista) {
                window.dbClientesCredito = data.lista;
                localStorage.setItem('dbClientesCredito', JSON.stringify(window.dbClientesCredito));
                
                // Si la vista de créditos está abierta en pantalla, la refresca de inmediato
                const vCred = document.getElementById('vista-creditos');
                if (vCred && !vCred.classList.contains('oculto') && typeof window.renderizarClientesCredito === 'function') {
                    window.renderizarClientesCredito();
                }
            }
        }
    });

    // 🖨️ ESCUCHADORES DE COLA DE IMPRESIÓN (SOLO PARA PC / KIOSCO)
    const esCelular = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    if (!esCelular) {
        console.log("🖥️ Kiosco detectado: Conectando con las colas de impresión de Cocina y Facturación...");
        
        window.dbNube.collection("cola_impresion").orderBy("timestamp", "asc").onSnapshot((snapshot) => {
            snapshot.docChanges().forEach((change) => {
                if (change.type === "added") {
                    let data = change.doc.data();
                    if(typeof window.imprimirComandaCocina === 'function') {
                        window.imprimirComandaCocina(data.cuenta, data.articulos, data.numeroTurno);
                    }
                    window.dbNube.collection("cola_impresion").doc(change.doc.id).delete()
                        .then(() => console.log("✅ Tiquete de Cocina procesado y borrado de la cola."))
                        .catch(e => console.error("Error al borrar el tiquete de cocina:", e));
                }
            });
        });

        window.dbNube.collection("cola_facturacion").orderBy("timestamp", "asc").onSnapshot((snapshot) => {
            snapshot.docChanges().forEach((change) => {
                if (change.type === "added") {
                    let data = change.doc.data();
                    if(typeof window.generarEImprimirTiquete === 'function') {
                        window.generarEImprimirTiquete(data.cuenta, data.pagos, data.consecutivo, data.fechaHora, data.cajero, data.clienteData);
                    }
                    window.dbNube.collection("cola_facturacion").doc(change.doc.id).delete()
                        .then(() => console.log("✅ Factura procesada y borrada de la cola."))
                        .catch(e => console.error("Error al borrar factura de la cola:", e));
                }
            });
        });

    } else {
        console.log("📱 Dispositivo móvil detectado: Impresoras físicas deshabilitadas. Operando por colas en la nube.");
    }
};
            
// ==========================================
// 15. CONTROL DE ACCESO, USUARIOS Y CANDADOS DE SEGURIDAD
// ==========================================

window.dbUsuariosSistema = JSON.parse(localStorage.getItem('dbUsuariosSistema')) || [
    { 
        nombre: "Manager Principal", pin: "1234", rol: "manager", 
        perms: { mapa: true, cuentas: true, articulos: true, ventas: true, sistema: true, creditos: true } 
    }
];

if (!localStorage.getItem('dbUsuariosSistema')) {
    localStorage.setItem('dbUsuariosSistema', JSON.stringify(window.dbUsuariosSistema));
}

window.inyectarPantallaLoginUI = function() {
    if (document.getElementById('pantalla-bloqueo-login')) return;

    // 🚀 AUTO-LOGIN (PERSISTENCIA DE SESIÓN): Si el dispositivo recuerda el PIN, entra directo
    const pinGuardado = localStorage.getItem('pinGuardadoPOS');
    if (pinGuardado && window.dbUsuariosSistema.some(u => String(u.pin) === String(pinGuardado))) {
        window.verificarPinInstantaneo(pinGuardado, true);
        return; 
    }

    const htmlLogin = `
        <div id="pantalla-bloqueo-login" style="position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: linear-gradient(135deg, #0f172a, #1e293b); z-index: 99999; display: flex; align-items: center; justify-content: center; font-family: sans-serif;">
            <div style="background: white; padding: 30px; border-radius: 20px; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.3); width: 340px; text-align: center;">
                <h2 style="margin: 0 0 5px 0; color: #1e293b; font-size: 1.6rem; font-weight: 800;">🔐 ACCESO AL POS</h2>
                <p style="margin: 0 0 20px 0; color: #64748b; font-size: 0.9rem;">Ingrese su PIN para abrir perfil</p>
                
                <input type="password" id="input-pin-pos" readonly style="width: 100%; padding: 15px; font-size: 2rem; text-align: center; border: 2px solid #cbd5e1; border-radius: 12px; margin-bottom: 20px; background: #f8fafc; letter-spacing: 10px; color: #1e293b; font-weight: bold; box-sizing: border-box;">
                
                <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 15px;">
                    ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num => `
                        <button type="button" onclick="window.teclearPinLogin('${num}')" style="padding: 18px; font-size: 1.5rem; font-weight: bold; background: #f1f5f9; border: none; border-radius: 12px; color: #1e293b; cursor: pointer; transition: 0.1s; box-shadow: 0 2px 4px rgba(0,0,0,0.05); text-align:center;">${num}</button>
                    `).join('')}
                    <button type="button" onclick="window.teclearPinLogin('borrar')" style="padding: 18px; font-size: 1.1rem; font-weight: bold; background: #fee2e2; border: none; border-radius: 12px; color: #ef4444; cursor: pointer; text-align:center;">⌫</button>
                    <button type="button" onclick="window.teclearPinLogin('0')" style="padding: 18px; font-size: 1.5rem; font-weight: bold; background: #f1f5f9; border: none; border-radius: 12px; color: #1e293b; cursor: pointer; text-align:center;">0</button>
                    <button type="button" onclick="window.teclearPinLogin('limpiar')" style="padding: 18px; font-size: 1rem; font-weight: bold; background: #e2e8f0; border: none; border-radius: 12px; color: #64748b; cursor: pointer; text-align:center;">C</button>
                </div>
                <div id="mensaje-error-login" style="color:#ef4444; font-size:0.85rem; font-weight:bold; height:40px; line-height:1.2;"></div>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', htmlLogin);
};

window.teclearPinLogin = function(valor) {
    const input = document.getElementById('input-pin-pos');
    const msgError = document.getElementById('mensaje-error-login');
    if (!input) return;
    if (msgError) msgError.innerText = "";

    if (valor === 'limpiar') {
        input.value = "";
    } else if (valor === 'borrar') {
        input.value = input.value.slice(0, -1);
    } else {
        if (input.value.length < 6) {
            input.value += valor;
            
            // 🔒 RESTRICCIÓN DE LONGITUD: Solo valida si el empleado ya digitó 4 o más números
            if (input.value.length >= 4) {
                window.verificarPinInstantaneo(input.value);
            }
        }
    }
};

window.verificarPinInstantaneo = async function(pinAsumido, esAutoLogin = false) {
    const usuarioLogueado = window.dbUsuariosSistema.find(u => String(u.pin) === String(pinAsumido));
    
    if (usuarioLogueado) {
        const msgError = document.getElementById('mensaje-error-login');
        const input = document.getElementById('input-pin-pos');

        let rolVerificado = usuarioLogueado.rol ? usuarioLogueado.rol.toLowerCase() : 'mesero';
        if (rolVerificado === 'empleado') rolVerificado = 'mesero'; 

        const esMovil = /Mobi|Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

        if (rolVerificado === 'caja' && esMovil) {
            if (input) input.value = "";
            if (msgError) msgError.innerText = "⛔ DENEGADO: El perfil de Caja es exclusivo para Computadoras (PC).";
            localStorage.removeItem('pinGuardadoPOS');
            return; 
        }

        if ((rolVerificado === 'mesero' || rolVerificado === 'cocina') && !esMovil) {
            if (input) input.value = "";
            if (msgError) msgError.innerText = "⛔ DENEGADO: Los perfiles de Mesero y Cocina solo abren en Celulares.";
            localStorage.removeItem('pinGuardadoPOS');
            return; 
        }

        // 🔒 Validación de Candado de Red con Timeout Seguro
        if ((rolVerificado === 'mesero' || rolVerificado === 'cocina') && window.configuracionSistema.bloquearRed && window.configuracionSistema.ipRestaurante) {
            if (msgError) msgError.innerText = "📡 Verificando red local...";
            try {
                // Creamos un timeout de 4 segundos para no dejar la app colgada
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 4000);
                
                const response = await fetch('https://api.ipify.org?format=json', { signal: controller.signal });
                clearTimeout(timeoutId);
                
                const data = await response.json();
                if (data.ip !== window.configuracionSistema.ipRestaurante) {
                    if (input) input.value = "";
                    if (msgError) msgError.innerText = "⛔ ACCESO DENEGADO: Conéctese al Wi-Fi local del restaurante.";
                    localStorage.removeItem('pinGuardadoPOS');
                    return; 
                }
            } catch (error) {
                if (input) input.value = "";
                if (error.name === 'AbortError') {
                    if (msgError) msgError.innerText = "⚠️ La verificación de red tardó demasiado. Compruebe su internet.";
                } else {
                    if (msgError) msgError.innerText = "⚠️ Error de red al validar ubicación geográfica.";
                }
                localStorage.removeItem('pinGuardadoPOS');
                return;
            }
        }

        // Si pasó todos los filtros, guardamos la sesión
        localStorage.setItem('pinGuardadoPOS', String(pinAsumido));

        window.cajeroActual = usuarioLogueado.nombre;
        window.rolActual = rolVerificado;
        localStorage.setItem('rolUsuarioPOS', window.rolActual);
        
        window.aplicarPermisosSeguridadRol();
        
        const pantallaBloqueo = document.getElementById('pantalla-bloqueo-login');
        if (pantallaBloqueo) pantallaBloqueo.remove();
        
        if(!esAutoLogin && typeof window.mostrarNotificacion === 'function') {
            window.mostrarNotificacion(`🧑‍🍳 Perfil: ${window.cajeroActual} (${window.rolActual.toUpperCase()})`, "exito");
        }
        
        if(typeof window.cambiarVista === 'function') window.cambiarVista('mapa');
        window.inyectarBotonCerrarSesion();
    } else {
        const msgError = document.getElementById('mensaje-error-login');
        if (msgError) msgError.innerText = "❌ PIN INCORRECTO. Intente de nuevo.";
        const input = document.getElementById('input-pin-pos');
        if (input) input.value = "";
    }
};

window.aplicarPermisosSeguridadRol = function() {
    const user = window.dbUsuariosSistema.find(u => u.nombre === window.cajeroActual);
    if (!user) return;
    
    const perms = (window.rolActual === 'manager') ? 
        { mapa: true, cuentas: true, articulos: true, ventas: true, sistema: true, creditos: true } : 
        (user.perms || { mapa: true, cuentas: true, articulos: false, ventas: false, sistema: false, creditos: false });

    if (document.getElementById('btn-vista-mapa')) document.getElementById('btn-vista-mapa').style.display = perms.mapa ? '' : 'none';
    if (document.getElementById('btn-vista-cuentas')) document.getElementById('btn-vista-cuentas').style.display = perms.cuentas ? '' : 'none';
    if (document.getElementById('btn-vista-articulos')) document.getElementById('btn-vista-articulos').style.display = perms.articulos ? '' : 'none';
    if (document.getElementById('btn-vista-ventas')) document.getElementById('btn-vista-ventas').style.display = perms.ventas ? '' : 'none';
    if (document.getElementById('btn-vista-sistema')) document.getElementById('btn-vista-sistema').style.display = perms.sistema ? '' : 'none';
    if (document.getElementById('btn-vista-creditos')) document.getElementById('btn-vista-creditos').style.display = perms.creditos ? '' : 'none';
    
    if (document.getElementById('btn-vista-rrhh')) {
        document.getElementById('btn-vista-rrhh').style.setProperty('display', window.rolActual === 'manager' ? '' : 'none', 'important');
    }

    if (document.getElementById('btn-vista-gastos')) {
        document.getElementById('btn-vista-gastos').style.display = (window.rolActual === 'manager' || window.rolActual === 'caja') ? '' : 'none';
    }
    
    document.querySelectorAll('.solo-manager').forEach(el => el.style.setProperty('display', window.rolActual === 'manager' ? '' : 'none', 'important'));
};

window.inyectarBotonCerrarSesion = function() {
    if (document.getElementById('btn-logout-global')) return;
    const barraNav = document.querySelector('.barra-navegacion-global');
    if (barraNav) {
        barraNav.insertAdjacentHTML('beforeend', `<button type="button" id="btn-logout-global" onclick="window.cerrarSesionPOS()" style="background: #ef4444; color: white; border: none; padding: 10px 15px; border-radius: 8px; font-weight: bold; cursor: pointer; margin-left: auto;">🔒 Salir Turno</button>`);
    }
};

window.cerrarSesionPOS = function() {
    // 🚀 BORRAMOS LA MEMORIA DEL DISPOSITIVO AL CERRAR SESIÓN VOLUNTARIAMENTE
    localStorage.removeItem('pinGuardadoPOS');

    window.cajeroActual = "Cajero Principal";
    window.rolActual = "mesero";
    localStorage.removeItem('rolUsuarioPOS');
    window.elementoActivoId = null;
    const pantallaPos = document.getElementById('pantalla-pos');
    if (pantallaPos) pantallaPos.classList.add('oculto');
    const navGlobal = document.querySelector('.barra-navegacion-global');
    if (navGlobal) navGlobal.classList.remove('oculto');
    window.inyectarPantallaLoginUI();
};

window.inyectarPanelUsuariosEnAjustes = function() {
    const panelSync = document.getElementById('panel-sync-maestro');
    if (panelSync && !document.getElementById('panel-wifi-candado-admin')) {
        let textoIp = window.configuracionSistema.ipRestaurante ? `<span style="color:#10b981;">Protegido (IP: ${window.configuracionSistema.ipRestaurante})</span>` : `<span style="color:#ef4444;">Sin configurar</span>`;
        let checkBloqueo = window.configuracionSistema.bloquearRed ? 'checked' : '';

        const htmlWifi = `
            <div id="panel-wifi-candado-admin" style="background: white; border: 2px solid var(--color-borde); padding: 20px; border-radius: 12px; margin-bottom: 25px; box-shadow: var(--sombra-suave);">
                <h3 style="color: var(--color-primario); margin: 0 0 15px 0; font-size: 1.2rem; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px;">🌐 Candado de Red (Wi-Fi del Local)</h3>
                <div style="background: #f8fafc; border: 1px solid #cbd5e1; padding: 15px; border-radius: 8px;">
                    <p style="font-size:0.9rem; color:#475569; margin-top:0;">Si se activa, los meseros y cocineros <b>sólo podrán iniciar sesión si están conectados al Wi-Fi del restaurante</b>.</p>
                    <label style="display:flex; align-items:center; gap:10px; font-weight:bold; font-size:1.1rem; color:#1e293b; margin-bottom:15px; cursor:pointer;">
                        <input type="checkbox" id="check-candado-red" ${checkBloqueo} onchange="window.alternarCandadoRed()" style="transform:scale(1.3);"> 
                        Bloquear acceso fuera del local
                    </label>
                    <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; background:white; padding:10px; border-radius:8px; border:1px dashed #94a3b8;">
                        <div><strong style="color:#64748b;">Estado de la red:</strong> <span id="estado-red-ip">${textoIp}</span></div>
                        <button type="button" class="btn-accion-primario" onclick="window.registrarIpRestaurante(event)" style="background:#3b82f6; padding:8px 15px; font-size:0.9rem;">📍 Registrar mi Wi-Fi actual como Local</button>
                    </div>
                </div>
            </div>
        `;
        panelSync.insertAdjacentHTML('afterend', htmlWifi);
    }
};

window.renderizarListaUsuariosAdmin = function() {
    const lista = document.getElementById('lista-usuarios-pos-admin');
    if (!lista) return;

    lista.innerHTML = window.dbUsuariosSistema.map((user, index) => {
        let rolPuro = user.rol ? user.rol.toLowerCase() : 'mesero';
        let rolSeguro = rolPuro === 'empleado' ? 'mesero' : rolPuro; 
        let nombreSeguro = user.nombre ? user.nombre : 'Desconocido';
        let pinSeguro = user.pin ? user.pin : '---';

        let etiquetaSalario = "";
        if (rolSeguro === 'mesero' || rolSeguro === 'cocina') {
            etiquetaSalario = user.salarioHora ? `<span style="color:#0284c7; font-size:0.85rem; font-weight:bold; margin-left:10px; background:#e0f2fe; padding:2px 6px; border-radius:6px;">₡${user.salarioHora}/h</span>` : `<span style="color:#64748b; font-size:0.85rem; font-weight:bold; margin-left:10px;">(Sin Salario)</span>`;
        }

        // 🚀 AQUÍ ESTÁ EL PARCHE: Aseguramos que el botón llame a window.abrirModalEdicionUsuario
        let botonesAccion = `
            <button type="button" onclick="window.abrirModalEdicionUsuario('${nombreSeguro}')" style="background:#0ea5e9; color:white; border:none; padding:6px 12px; border-radius:6px; cursor:pointer; font-weight:bold; font-size:0.9rem;" title="Editar perfil y permisos">✏️ Editar / Permisos</button>
        `;
        
        if (index === 0) {
            botonesAccion += `<i style="font-size:0.8rem; color:#94a3b8; margin-left:10px;">Maestro</i>`;
        } else {
            botonesAccion += `<button type="button" class="btn-eliminar" onclick="window.eliminarUsuarioPOS(${index})" style="padding:6px 12px; font-size:0.9rem; margin-left:5px;">❌</button>`;
        }

        return `
        <li style="display: flex; justify-content: space-between; align-items: center; padding: 10px 15px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px;">
            <div>
                <strong style="color:var(--color-primario); font-size:1.05rem;">${nombreSeguro}</strong> 
                <span style="font-size:0.8rem; background:#cbd5e1; padding:2px 8px; border-radius:10px; margin-left:8px; font-weight:bold; color:#475569;">${rolSeguro.toUpperCase()}</span>
                ${etiquetaSalario}
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
                <span style="font-family:monospace; font-weight:bold; background:#e2e8f0; padding:4px 10px; border-radius:6px; margin-right:5px;">PIN: ${pinSeguro}</span>
                ${botonesAccion}
            </div>
        </li>
    `}).join('');
};
window.abrirModalEdicionUsuario = function(nombre) {
    const usuario = window.dbUsuariosSistema.find(u => u.nombre === nombre);
    if (!usuario) return;

    let modal = document.getElementById('modal-edicion-usuario');
    if (!modal) {
        const htmlModal = `
        <div id="modal-edicion-usuario" class="modal-overlay-sistema oculto" style="z-index: 99999 !important; display:none; justify-content:center; align-items:center; position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(0,0,0,0.6);">
            <div class="ventana-modal-wrapper" style="background:white; padding:25px; border-radius:12px; width:95%; max-width:550px; box-shadow:0 10px 25px rgba(0,0,0,0.2); position:relative;">
                <header style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:15px; margin-bottom:15px;">
                    <h2 style="margin:0; color:var(--color-primario); font-size:1.5rem;">⚙️ Editar Perfil y Permisos</h2>
                    <button type="button" onclick="window.cerrarModalEdicionUsuario()" style="background:none; border:none; font-size:2rem; cursor:pointer; color:#64748b; line-height:1;">&times;</button>
                </header>
                <main>
                    <input type="hidden" id="edit-usuario-original">
                    
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:15px; margin-bottom:20px;">
                        <div>
                            <label style="font-weight:bold; font-size:0.9rem; color:#475569;">Nombre de Empleado:</label>
                            <input type="text" id="edit-usuario-nombre" class="input-pos-control" style="width:100%; padding:10px; box-sizing:border-box;">
                        </div>
                        <div>
                            <label style="font-weight:bold; font-size:0.9rem; color:#475569;">PIN de Acceso:</label>
                            <input type="text" id="edit-usuario-pin" class="input-pos-control" style="width:100%; padding:10px; box-sizing:border-box;">
                        </div>
                        <div>
                            <label style="font-weight:bold; font-size:0.9rem; color:#475569;">Rol Principal:</label>
                            <select id="edit-usuario-rol" class="select-pos-control" style="width:100%; padding:10px; box-sizing:border-box;">
                                <option value="mesero">Mesero</option>
                                <option value="cocina">Cocina</option>
                                <option value="caja">Caja</option>
                                <option value="manager">Manager</option>
                            </select>
                        </div>
                        <div>
                            <label style="font-weight:bold; font-size:0.9rem; color:#475569;">Salario por Hora (₡):</label>
                            <input type="number" id="edit-usuario-salario" class="input-pos-control" style="width:100%; padding:10px; box-sizing:border-box; border:2px solid #0ea5e9;">
                        </div>
                    </div>

                    <h4 style="margin:0 0 10px 0; color:#1e293b; border-bottom:1px solid #e2e8f0; padding-bottom:5px;">🛡️ Permisos de Acceso al Sistema</h4>
                    
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; background:#f8fafc; padding:15px; border-radius:8px; border:1px solid #e2e8f0;">
                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-weight:500;">
                            <input type="checkbox" id="perm-mapa" style="width:20px; height:20px; cursor:pointer;"> 📍 Zonas / Mapa
                        </label>
                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-weight:500;">
                            <input type="checkbox" id="perm-cuentas" style="width:20px; height:20px; cursor:pointer;"> 📋 Ver Cuentas Activas
                        </label>
                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-weight:500;">
                            <input type="checkbox" id="perm-articulos" style="width:20px; height:20px; cursor:pointer;"> 📦 Editar Menú
                        </label>
                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-weight:500;">
                            <input type="checkbox" id="perm-ventas" style="width:20px; height:20px; cursor:pointer;"> 📊 Cierres / Facturación
                        </label>
                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-weight:500;">
                            <input type="checkbox" id="perm-creditos" style="width:20px; height:20px; cursor:pointer;"> 👥 Dar Créditos
                        </label>
                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-weight:500; color:#ef4444;">
                            <input type="checkbox" id="perm-sistema" style="width:20px; height:20px; cursor:pointer;"> 🛠️ Ajustes y RRHH
                        </label>
                    </div>
                </main>
                <footer style="margin-top:25px; display:flex; gap:10px;">
                    <button type="button" class="btn-accion-primario" onclick="window.guardarEdicionUsuario()" style="flex:1; padding:12px; font-size:1.1rem; background:var(--color-primario);">💾 Guardar Cambios</button>
                    <button type="button" onclick="window.cerrarModalEdicionUsuario()" style="flex:1; padding:12px; font-size:1.1rem; background:#cbd5e1; color:#1e293b; border:none; border-radius:8px; cursor:pointer; font-weight:bold;">Cancelar</button>
                </footer>
            </div>
        </div>`;
        document.body.insertAdjacentHTML('beforeend', htmlModal);
        modal = document.getElementById('modal-edicion-usuario');
    }

    document.getElementById('edit-usuario-original').value = usuario.nombre;
    document.getElementById('edit-usuario-nombre').value = usuario.nombre;
    document.getElementById('edit-usuario-pin').value = usuario.pin;
    
    let rolParaSelector = usuario.rol ? usuario.rol.toLowerCase() : 'mesero';
    if (rolParaSelector === 'empleado') rolParaSelector = 'mesero';
    document.getElementById('edit-usuario-rol').value = rolParaSelector;
    document.getElementById('edit-usuario-salario').value = usuario.salarioHora || "";

    const perms = usuario.perms || {};
    document.getElementById('perm-mapa').checked = !!perms.mapa;
    document.getElementById('perm-cuentas').checked = !!perms.cuentas;
    document.getElementById('perm-articulos').checked = !!perms.articulos;
    document.getElementById('perm-ventas').checked = !!perms.ventas;
    document.getElementById('perm-creditos').checked = !!perms.creditos;
    document.getElementById('perm-sistema').checked = !!perms.sistema;

    modal.style.display = 'flex';
    modal.classList.remove('oculto');
};

window.cerrarModalEdicionUsuario = function() {
    const modal = document.getElementById('modal-edicion-usuario');
    if (modal) {
        modal.style.display = 'none';
        modal.classList.add('oculto');
    }
};

window.guardarEdicionUsuario = function() {
    const nombreOriginal = document.getElementById('edit-usuario-original').value;
    const nombreNuevo = document.getElementById('edit-usuario-nombre').value.trim();
    const pinNuevo = document.getElementById('edit-usuario-pin').value.trim();
    const rolNuevo = document.getElementById('edit-usuario-rol').value;
    let salarioNuevo = document.getElementById('edit-usuario-salario').value.trim();

    if (!nombreNuevo || !pinNuevo) {
        alert("⚠️ El nombre y el PIN no pueden estar vacíos.");
        return;
    }

    const index = window.dbUsuariosSistema.findIndex(u => u.nombre === nombreOriginal);
    if (index === -1) return;

    if (pinNuevo !== window.dbUsuariosSistema[index].pin && window.dbUsuariosSistema.some(u => String(u.pin) === String(pinNuevo))) {
        alert("❌ Este PIN ya le pertenece a otro usuario.");
        return;
    }

    if (rolNuevo === 'manager' || rolNuevo === 'caja') {
        salarioNuevo = "";
    }

    const nuevosPermisos = {
        mapa: document.getElementById('perm-mapa').checked,
        cuentas: document.getElementById('perm-cuentas').checked,
        articulos: document.getElementById('perm-articulos').checked,
        ventas: document.getElementById('perm-ventas').checked,
        creditos: document.getElementById('perm-creditos').checked,
        sistema: document.getElementById('perm-sistema').checked
    };

    window.dbUsuariosSistema[index].nombre = nombreNuevo;
    window.dbUsuariosSistema[index].pin = pinNuevo;
    window.dbUsuariosSistema[index].rol = rolNuevo;
    window.dbUsuariosSistema[index].salarioHora = salarioNuevo;
    window.dbUsuariosSistema[index].perms = nuevosPermisos;

    window.guardarUsuariosSistema();
    window.renderizarListaUsuariosAdmin();
    window.cerrarModalEdicionUsuario();

    if (typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Perfil y permisos actualizados");
};

window.crearUsuarioPOS = function() {
    const nom = document.getElementById('admin-user-nombre') ? document.getElementById('admin-user-nombre').value.trim() : '';
    const pin = document.getElementById('admin-user-pin') ? document.getElementById('admin-user-pin').value.trim() : '';
    const elRol = document.getElementById('admin-user-rol');
    const rol = elRol ? elRol.value : 'mesero';
    let salario = document.getElementById('admin-user-salario') ? document.getElementById('admin-user-salario').value.trim() : '';
    
    if (nom === "" || pin === "") { alert("Nombre y PIN son requeridos."); return; }
    if (window.dbUsuariosSistema.some(u => String(u.pin) === String(pin))) { alert("❌ Este PIN ya está asignado a otro usuario."); return; }
    
    if (rol === 'manager' || rol === 'caja') {
        salario = "";
    }

    let permisosDefault = { mapa: true, cuentas: true, articulos: false, ventas: false, sistema: false, creditos: false };
    if (rol === 'manager') permisosDefault = { mapa: true, cuentas: true, articulos: true, ventas: true, sistema: true, creditos: true };

    window.dbUsuariosSistema.push({ 
        nombre: nom, 
        pin: String(pin), 
        rol: rol,
        salarioHora: salario,
        perms: permisosDefault
    });
    
    window.guardarUsuariosSistema();
    if(document.getElementById('admin-user-nombre')) document.getElementById('admin-user-nombre').value = ""; 
    if(document.getElementById('admin-user-pin')) document.getElementById('admin-user-pin').value = "";
    if(document.getElementById('admin-user-salario')) document.getElementById('admin-user-salario').value = "";
    window.renderizarListaUsuariosAdmin(); 
    if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Usuario creado con éxito");
};

window.eliminarUsuarioPOS = function(index) {
    if (index === 0) {
        alert("⚠️ Por seguridad, no puedes eliminar el perfil Maestro del sistema.");
        return;
    }
    if (confirm("¿Eliminar este perfil permanentemente?")) {
        window.dbUsuariosSistema.splice(index, 1); 
        window.guardarUsuariosSistema(); 
        window.renderizarListaUsuariosAdmin();
    }
};

window.guardarUsuariosSistema = function() {
    localStorage.setItem('dbUsuariosSistema', JSON.stringify(window.dbUsuariosSistema));
    if (typeof window.dbNube !== 'undefined') { window.dbNube.collection("estado_restaurante").doc("usuarios_pos").set({ lista: window.dbUsuariosSistema }).catch(err => console.error(err)); }
};

// ==========================================
// MÓDULO DE AJUSTES: CONFIGURACIÓN, IP Y RED (VERSIÓN DEFINITIVA)
// ==========================================

window.cargarConfiguracionSistemaUI = function() {
    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("estado_restaurante").doc("configuracion").onSnapshot((doc) => {
            if (doc.exists) {
                // Combinamos lo que llega de la nube con lo que ya existe
                window.configuracionSistema = Object.assign(window.configuracionSistema || {}, doc.data());
                
                // Leemos los IDs EXACTOS de tu HTML
                const elNombre = document.getElementById('sys-nombre-restaurante');
                if(elNombre) elNombre.value = window.configuracionSistema.nombre || window.configuracionSistema.nombreComercial || "";
                
                const elDueno = document.getElementById('sys-nombre-dueno');
                if(elDueno) elDueno.value = window.configuracionSistema.dueno || window.configuracionSistema.dueño || "";
                
                const elCedula = document.getElementById('sys-cedula-juridica');
                if(elCedula) elCedula.value = window.configuracionSistema.cedula || "";
                
                const elTel = document.getElementById('sys-telefono');
                if(elTel) elTel.value = window.configuracionSistema.telefono || "";
                
                const elPie = document.getElementById('sys-pie-pagina');
                if(elPie) elPie.value = window.configuracionSistema.piePagina || window.configuracionSistema.pieTiquete || "";
            }
        }, (error) => {
            console.error("Error sincronizando ajustes:", error);
        });
    }
};

window.guardarConfiguracionSistema = function() {
    const val = (id) => {
        const el = document.getElementById(id);
        return el ? el.value.trim() : "";
    };

    const nuevaConfig = {
        nombre: val('sys-nombre-restaurante'),
        dueno: val('sys-nombre-dueno'),
        cedula: val('sys-cedula-juridica'),
        telefono: val('sys-telefono'),
        piePagina: val('sys-pie-pagina')
    };

    // Fusionamos para no borrar la IP ni el estado del candado de red
    window.configuracionSistema = Object.assign(window.configuracionSistema || {}, nuevaConfig);

    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("estado_restaurante").doc("configuracion").set(nuevaConfig, { merge: true })
        .then(() => {
            if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Datos guardados en la nube");
        })
        .catch(err => {
            console.error("Error guardando ajustes:", err);
            if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("⚠️ Cambios guardados localmente.", "advertencia");
        });
    }
};

window.registrarIpRestaurante = async function(evento) {
    if (evento) evento.preventDefault();
    
    try {
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("📡 Detectando tu Wi-Fi actual...");
        
        // Petición automática para detectar la IP del internet del local
        const response = await fetch('https://api.ipify.org?format=json');
        const data = await response.json();
        const ip = data.ip;
        
        if (!ip) throw new Error("No se pudo leer la IP.");

        window.configuracionSistema.ipRestaurante = ip;
        
        if (typeof window.dbNube !== 'undefined') {
            await window.dbNube.collection("estado_restaurante").doc("configuracion")
                .set({ ipRestaurante: ip }, { merge: true });
                
            if (typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Red Local Asegurada (IP: " + ip + ")");
            
            // Actualizar el texto en pantalla visualmente
            const labelIp = document.getElementById('estado-red-ip');
            if (labelIp) labelIp.innerHTML = `<span style="color:#10b981;">Protegido (IP: ${ip})</span>`;
        }
    } catch (error) {
        console.error("Error detectando IP:", error);
        alert("⚠️ Error de red. No se pudo detectar el Wi-Fi. Revisa tu conexión a internet.");
    }
};

window.alternarCandadoRed = function(evento) {
    let bloqueado = false;
    if (evento && evento.target) {
        bloqueado = evento.target.checked;
    } else {
        const checkboxCandado = document.getElementById('checkbox-candado-red');
        bloqueado = checkboxCandado ? checkboxCandado.checked : false;
    }

    window.configuracionSistema.bloquearRed = bloqueado;

    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("estado_restaurante").doc("configuracion")
            .set({ bloquearRed: bloqueado }, { merge: true })
            .then(() => {
                let msj = bloqueado ? "🔒 Red bloqueada (Solo local)" : "🔓 Red abierta (Acceso global)";
                if (typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion(msj);
            })
            .catch(e => console.error("Error guardando candado:", e));
    }
};

// Carga inicial automática al abrir el sistema
setTimeout(() => {
    if(typeof window.cargarConfiguracionSistemaUI === 'function') {
        window.cargarConfiguracionSistemaUI();
    }
}, 1500);

window.alternarCandadoRed = function() {
    const check = document.getElementById('check-candado-red');
    window.configuracionSistema.bloquearRed = check ? check.checked : false;
    window.guardarConfiguracionSistema();
    
    let estado = window.configuracionSistema.bloquearRed ? "activado" : "desactivado";
    if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion(`🔒 Candado Wi-Fi ${estado}`);
};

// ==========================================
// 16. MOTOR DE INTERFAZ DEL TIQUETE Y COMANDAS (RESTAURADO)
// ==========================================

window.actualizarInterfazTiquete = function() {
    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    const ulArticulos = document.getElementById('lista-articulos');
    const spanSubtotal = document.getElementById('subtotal-cuenta');
    const spanServicio = document.getElementById('monto-servicio');
    const spanTotal = document.getElementById('total-cuenta');
    
    const btnFlotanteMobile = document.getElementById('btn-flotante-cuenta');
    
    if (!cuenta) return;
    
    if (ulArticulos) ulArticulos.innerHTML = '';
    let subtotal = 0;
    let totalItemsMobile = 0;
    
    cuenta.articulos.forEach((art, index) => {
        if (!art) return;
        subtotal += art.precioTotal;
        totalItemsMobile += art.cantidad;
        
        let extrasHTML = (art.adicionales && String(art.adicionales).trim() !== "undefined") ? `<div style="font-size:0.8rem; color:#64748b; margin-top:4px;">${art.adicionales}</div>` : '';
        let vendedorLinea = art.mesero ? `<div style="font-size:0.75rem; color:#0ea5e9; font-weight:bold; margin-top:3px;">🧑‍🍳 Agregó: ${art.mesero}</div>` : '';
        
        let controlesHTML = '';
        if (window.rolActual === 'caja') {
            controlesHTML = `<div style="text-align:right; width:100%; color:#ef4444; font-size:0.8rem; font-weight:bold;">🔒 MODO CAJA (Solo lectura) - Cant: ${art.cantidad}</div>`;
        } else {
            controlesHTML = `
                <div style="display:flex; align-items:center; gap:12px;">
                    <button type="button" onclick="window.modificarCantidad(${index}, -1)" style="background:#cbd5e1; color:#333; border:none; width:42px; height:42px; border-radius:50%; font-size:1.6rem; font-weight:bold; cursor:pointer; display:flex; justify-content:center; align-items:center; -webkit-tap-highlight-color:transparent;">-</button>
                    <span onclick="window.cambiarCantidadManual(${index})" style="cursor:pointer; background: white; padding: 4px 12px; border-radius: 6px; border: 1px solid #cbd5e1; font-weight:bold; font-size:1.1rem; min-width:30px; text-align:center;" title="Tocar para editar manual">${art.cantidad}</span>
                    <button type="button" onclick="window.modificarCantidad(${index}, 1)" style="background:var(--color-primario); color:white; border:none; width:42px; height:42px; border-radius:50%; font-size:1.6rem; font-weight:bold; cursor:pointer; display:flex; justify-content:center; align-items:center; -webkit-tap-highlight-color:transparent;">+</button>
                </div>
                <button type="button" onclick="window.eliminarArticuloDeComanda(${index})" style="background:#fee2e2; color:#ef4444; border:1px solid #fecaca; border-radius:8px; padding: 10px 15px; font-size:1rem; cursor:pointer; display:flex; align-items:center; gap:5px; font-weight:bold; -webkit-tap-highlight-color:transparent;">
                    🗑️ <span style="font-size:0.9rem;">Borrar</span>
                </button>
            `;
        }

        if (ulArticulos) {
            let li = document.createElement('li');
            li.className = 'item-comanda-li';
            li.style.cssText = 'display:flex; flex-direction:column; padding: 12px 5px; border-bottom:1px solid #e2e8f0; gap:8px;';
            li.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; width:100%;">
                    <span style="font-weight:bold; font-size:1rem; color:#333; flex:1; padding-right:10px;">${art.nombre}</span>
                    <span style="font-weight:bold; font-size:1.1rem; color:var(--color-primario); white-space:nowrap;">₡${art.precioTotal.toFixed(2)}</span>
                </div>
                ${extrasHTML}
                ${vendedorLinea}
                <div style="display:flex; justify-content:space-between; align-items:center; width:100%; margin-top:5px; background:#f8fafc; padding:8px; border-radius:8px; box-sizing:border-box;">
                    ${controlesHTML}
                </div>
            `;
            ulArticulos.appendChild(li);
        }
    });
    
    let montoServicio = cuenta.aplicaServicio ? (subtotal * 0.10) : 0;
    cuenta.total = subtotal + montoServicio;
    
    if(spanSubtotal) spanSubtotal.innerText = subtotal.toFixed(2);
    if(spanServicio) spanServicio.innerText = montoServicio.toFixed(2);
    if(spanTotal) spanTotal.innerText = cuenta.total.toFixed(2);
    
    if (btnFlotanteMobile) {
        btnFlotanteMobile.innerText = `🛒 Ver Cuenta (${totalItemsMobile} Items - ₡${cuenta.total.toFixed(0)})`;
        btnFlotanteMobile.style.color = cuenta.total > 0 ? "#ffd700" : "#ffffff";
    }
    
    const checkServicio = document.getElementById('check-servicio');
    if(checkServicio) checkServicio.checked = cuenta.aplicaServicio;

    let contenedorBotones = document.querySelector('.acciones-disparadores-tiquete');
    if (contenedorBotones && !document.getElementById('btn-guardar-comanda-dinamico')) {
        contenedorBotones.style.flexWrap = "wrap"; 
        contenedorBotones.insertAdjacentHTML('afterbegin', `
            <button id="btn-guardar-comanda-dinamico" class="btn-retorno-control-panel" style="flex: 1; min-width: 45%; background-color: var(--color-secundario); color: white; border-radius: 8px; font-size: 0.95rem; padding: 15px; text-align: center; justify-content: center;" onclick="window.guardarComandaActual()">
                💾 Guardar
            </button>
            <button id="btn-ocultar-mobile-dinamico" class="btn-retorno-control-panel" style="flex: 1; min-width: 45%; background-color: var(--color-primario); color: white; border-radius: 8px; font-size: 0.95rem; padding: 15px; text-align: center; justify-content: center; display: none;" onclick="window.toggleTiqueteMobile()">
                📱 Seguir Agregando
            </button>
        `);
        if (!document.getElementById('style-mobile-parche')) {
            const style = document.createElement('style');
            style.id = 'style-mobile-parche';
            style.innerHTML = `@media (max-width: 768px) { #btn-ocultar-mobile-dinamico { display: flex !important; } }`;
            document.head.appendChild(style);
        }
    }
};

window.toggleServicio = function() {
    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    if (!cuenta) return;
    const checkServicio = document.getElementById('check-servicio');
    cuenta.aplicaServicio = checkServicio ? checkServicio.checked : false;
    window.actualizarInterfazTiquete();
    window.guardarBDComandas();
};

window.renderizarComanda = window.actualizarInterfazTiquete;

window.guardarNombre = function() {
    const input = document.getElementById('nombre-cliente');
    if(!input) return;
    const inputStr = input.value;
    if(window.elementoActivoId && window.baseDeDatosComandas[window.elementoActivoId]) {
        window.baseDeDatosComandas[window.elementoActivoId].nombre = inputStr || "Cliente General";
        window.guardarBDComandas();
    }
};

window.cerrarComanda = function() {
    window.elementoActivoId = null;
    const pantallaPos = document.getElementById('pantalla-pos');
    if (pantallaPos) pantallaPos.classList.add('oculto');
    const nav = document.querySelector('.barra-navegacion-global');
    if (nav) nav.classList.remove('oculto');
    if(typeof window.cambiarVista==='function') window.cambiarVista('mapa');
};

window.toggleTiqueteMobile = function() {
    const panel = document.getElementById('panel-tiquete');
    if (panel) panel.classList.toggle('activo');
};

// ==========================================
// 17 DIRECTORIO UNIVERSAL Y CUENTAS POR COBRAR (CRÉDITOS)
// ==========================================
window.dbClientesCredito = JSON.parse(localStorage.getItem('dbClientesCredito')) || [];

window.inicializarModuloCreditos = function() {
    const nav = document.querySelector('.barra-navegacion-global');
    if (nav && !document.getElementById('btn-vista-creditos')) {
        const btnHtml = `<button type="button" id="btn-vista-creditos" class="btn-nav-link" onclick="window.cambiarVista('creditos')">👥 Directorio & Créditos</button>`;
        nav.insertAdjacentHTML('beforeend', btnHtml);
    }

    if (!document.getElementById('vista-creditos')) {
        const vistaHtml = `
        <div id="vista-creditos" class="contenedor-modulo-vista oculto" style="padding: 20px; max-width: 1000px; margin: 0 auto; padding-bottom:100px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px; flex-wrap:wrap; gap:10px;">
                <h2 style="color:var(--color-primario); margin:0;">👥 Directorio y Cuentas por Cobrar</h2>
                <button type="button" class="btn-accion-primario" style="background:var(--color-primario);" onclick="window.auditarYRepararCreditos()">🔄 Refrescar Créditos</button>
            </div>
            
            <div style="background:#eff6ff; border:2px dashed #3b82f6; padding:20px; border-radius:12px; margin-bottom:20px; text-align:center;">
                <h4 style="margin:0; color:#1e40af; font-size:1.1rem;">💰 Capital Total en la Calle (Créditos)</h4>
                <h1 id="total-global-creditos" style="margin:5px 0 0 0; color:#2563eb; font-size:3rem; font-weight:900;">₡0.00</h1>
            </div>

            <div style="margin-bottom:20px;">
                <input type="text" class="input-pos-control" placeholder="🔍 Buscar cliente por nombre o teléfono..." onkeyup="window.filtrarClientesCredito(this.value)" style="width:100%; border:2px solid #94a3b8;">
            </div>

            <div id="grid-clientes-credito" style="display:grid; grid-template-columns:repeat(auto-fill, minmax(280px, 1fr)); gap:15px;">
                </div>
        </div>
        `;
        const contenedorPadre = document.querySelector('.contenedor-modulo-vista')?.parentNode;
        if (contenedorPadre) contenedorPadre.insertAdjacentHTML('beforeend', vistaHtml);
    }
    window.renderizarClientesCredito();
};

window.calcularSaldoCliente = function(cliente) {
    if (!cliente.historial) return 0;
    let saldo = 0;
    cliente.historial.forEach(mov => {
        if (mov.tipo === 'cargo') saldo += parseFloat(mov.monto || 0);
        if (mov.tipo === 'abono') saldo -= parseFloat(mov.monto || 0);
    });
    return saldo;
};

window.renderizarClientesCredito = function(filtroTexto = "") {
    const grid = document.getElementById('grid-clientes-credito');
    const spanGlobal = document.getElementById('total-global-creditos');
    if (!grid) return;

    grid.innerHTML = '';
    let capitalGlobal = 0;
    const textoBusqueda = filtroTexto.toLowerCase();

    const clientesValidos = window.dbClientesCredito.filter(c => c && c.nombre);

    if (clientesValidos.length === 0) {
        grid.innerHTML = `<p style="color:#64748b; grid-column:1/-1; text-align:center; padding:20px;">No hay clientes en el directorio. Registre un crédito en la caja o pulse Refrescar.</p>`;
        if(spanGlobal) spanGlobal.innerText = "₡0.00";
        return;
    }

    let clientesMostrados = 0;

    clientesValidos.forEach((cliente) => {
        let saldoActual = window.calcularSaldoCliente(cliente);
        capitalGlobal += saldoActual;

        if (saldoActual <= 0.01 && textoBusqueda === "") return;

        if (textoBusqueda && !cliente.nombre.toLowerCase().includes(textoBusqueda) && !(cliente.telefono && cliente.telefono.includes(textoBusqueda))) return;

        clientesMostrados++;
        let colorSaldo = saldoActual > 0 ? '#ef4444' : '#10b981';

        grid.innerHTML += `
            <div style="background:white; border:1px solid #cbd5e1; border-radius:12px; padding:15px; box-shadow:0 6px 12px rgba(0,0,0,0.08); display:flex; flex-direction:column; justify-content:space-between;">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:10px;">
                    <div>
                        <h3 style="margin:0 0 5px 0; color:var(--color-primario); font-size:1.2rem; word-break:break-word;">${cliente.nombre}</h3>
                        <p style="margin:0; color:#64748b; font-size:0.85rem;">📞 ${cliente.telefono || 'Sin teléfono'}</p>
                        ${cliente.email ? `<p style="margin:0; color:#94a3b8; font-size:0.8rem;">📧 ${cliente.email}</p>` : ''}
                    </div>
                    <button type="button" onclick="window.editarPerfilCliente('${cliente.id}')" style="background:linear-gradient(135deg, #f59e0b, #d97706); color:white; border:none; border-radius:6px; padding:8px 12px; cursor:pointer; font-size:1rem; box-shadow:0 3px 6px rgba(245,158,11,0.3);">✏️</button>
                </div>
                
                <div style="background:#f8fafc; padding:10px; border-radius:8px; margin-bottom:15px; text-align:center; border:1px dashed #cbd5e1;">
                    <span style="font-size:0.85rem; color:#475569; font-weight:bold;">SALDO PENDIENTE</span><br>
                    <span style="font-size:1.8rem; font-weight:900; color:${colorSaldo};">₡${saldoActual.toFixed(2)}</span>
                </div>
                
                <div style="display:flex; gap:10px; margin-top:auto;">
                    <button type="button" style="flex:2; background:linear-gradient(135deg, #0ea5e9, #2563eb); color:white; border:none; padding:12px 5px; font-size:0.95rem; font-weight:bold; border-radius:8px; cursor:pointer; box-shadow:0 4px 6px rgba(37,99,235,0.3);" onclick="window.abrirPerfilCredito('${cliente.id}')">📄 Historial</button>
                    <button type="button" style="flex:1; background:linear-gradient(135deg, #f43f5e, #e11d48); color:white; border:none; padding:12px 5px; font-size:0.95rem; font-weight:bold; border-radius:8px; cursor:pointer; box-shadow:0 4px 6px rgba(225,29,72,0.3);" onclick="window.eliminarPerfilCliente('${cliente.id}')">🗑️ Borrar</button>
                </div>
            </div>
        `;
    });

    if (clientesMostrados === 0 && textoBusqueda === "") {
        grid.innerHTML = `<p style="color:#10b981; font-weight:bold; grid-column:1/-1; text-align:center; padding:20px; font-size:1.2rem;">¡Excelente! Ningún cliente tiene cuentas pendientes de pago.</p>`;
    }

    if(spanGlobal) spanGlobal.innerText = `₡${capitalGlobal.toFixed(2)}`;
};

window.eliminarPerfilCliente = function(idCliente) {
    const cliente = window.dbClientesCredito.find(c => c.id === idCliente);
    if (!cliente) return;
    
    let saldoActual = window.calcularSaldoCliente(cliente);
    
    if (saldoActual > 0) {
        alert(`⚠️ ALERTA DE SEGURIDAD:\n\nNo puedes borrar el perfil de ${cliente.nombre} porque aún te debe ₡${saldoActual.toFixed(2)}.\n\nDebes registrar abonos hasta que su cuenta quede en ₡0.00 antes de eliminarlo del sistema.`);
        return;
    }

    if (confirm(`¿Estás completamente seguro de eliminar el perfil de ${cliente.nombre} y todo su historial de recibos de forma permanente?`)) {
        window.dbClientesCredito = window.dbClientesCredito.filter(c => c.id !== idCliente);
        window.guardarDBCreditos();
        window.renderizarClientesCredito();
        if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("🗑️ Cliente eliminado del directorio.");
    }
};

window.filtrarClientesCredito = function(texto) { window.renderizarClientesCredito(texto); };

window.auditarYRepararCreditos = function() {
    let huboCambios = false;
    
    window.ventasDelDia.forEach(venta => {
        let esCredito = false;
        let montoCredito = 0;
        
        if (venta.pagos && venta.pagos.length > 0) {
            let pagoCred = venta.pagos.find(p => p.metodo && p.metodo.includes('Crédito'));
            if (pagoCred) { esCredito = true; montoCredito = pagoCred.monto; }
        } else if ((venta.metodoPagoPrincipal || '').includes('Crédito')) {
            esCredito = true; montoCredito = venta.total;
        }

        if (esCredito) {
            let nombreCli = (venta.clienteData && venta.clienteData.nombre) ? venta.clienteData.nombre.trim() : 'Desconocido';
            if (nombreCli === '' || nombreCli === 'Cliente General' || nombreCli === 'Cliente') return; 
            
            let cli = window.dbClientesCredito.find(c => c.nombre.toLowerCase() === nombreCli.toLowerCase());
            if (!cli) {
                cli = { id: 'cred_rec_' + Date.now() + Math.floor(Math.random()*1000), nombre: nombreCli, telefono: venta.clienteData?.tel || '', email: '', historial: [] };
                window.dbClientesCredito.push(cli);
                huboCambios = true;
            }

            if (!cli.historial) cli.historial = [];
            let consecutivoLimpio = venta.consecutivo ? venta.consecutivo.toString().padStart(6, '0') : '000000';
            let stringFactura = `Factura #${consecutivoLimpio}`;
            
            let yaExiste = cli.historial.some(h => h.detalle && h.detalle.includes(stringFactura));
            
            if (!yaExiste) {
                cli.historial.push({
                    idMovimiento: 'mov_rec_' + Date.now() + Math.floor(Math.random()*1000),
                    fecha: venta.fecha || new Date().toLocaleString('es-CR'),
                    tipo: 'cargo',
                    monto: montoCredito,
                    detalle: stringFactura,
                    usuario: venta.cajero || 'Sistema'
                });
                huboCambios = true;
            }
        }
    });

    if (huboCambios) {
        window.guardarDBCreditos();
        window.renderizarClientesCredito();
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Historial de créditos sincronizado y reparado con éxito.", "exito");
    } else {
        window.renderizarClientesCredito();
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✔️ Todo está al día. No se encontraron créditos faltantes.");
    }
};

window.editarPerfilCliente = function(idCliente) {
    let cli = window.dbClientesCredito.find(c => c.id === idCliente);
    if (!cli) return;

    let nom = prompt("👤 Editar Nombre:", cli.nombre);
    if (nom === null) return; 
    let tel = prompt("📞 Editar Teléfono:", cli.telefono || "");
    if (tel === null) return;
    let email = prompt("📧 Editar Correo:", cli.email || "");
    if (email === null) return;

    cli.nombre = nom.trim() !== "" ? nom.trim() : cli.nombre;
    cli.telefono = tel.trim();
    cli.email = email.trim();

    window.guardarDBCreditos();
    window.renderizarClientesCredito();
    if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("✅ Perfil actualizado");
};

window.abrirPerfilCredito = function(idCliente) {
    const cliente = window.dbClientesCredito.find(c => c.id === idCliente);
    if (!cliente) return;
    
    if (document.getElementById('modal-perfil-credito')) document.getElementById('modal-perfil-credito').remove();

    let saldoActual = window.calcularSaldoCliente(cliente);
    let historialHtml = '';

    let fechaDesdeFiltro = document.getElementById(`temp-desde-${idCliente}`) ? document.getElementById(`temp-desde-${idCliente}`).value : '';
    let fechaHastaFiltro = document.getElementById(`temp-hasta-${idCliente}`) ? document.getElementById(`temp-hasta-${idCliente}`).value : '';
    
    let fDesdeObj = fechaDesdeFiltro ? new Date(fechaDesdeFiltro + "T00:00:00") : null;
    let fHastaObj = fechaHastaFiltro ? new Date(fechaHastaFiltro + "T23:59:59") : null;

    let historialFiltrado = cliente.historial || [];
    if (fDesdeObj || fHastaObj) {
        historialFiltrado = historialFiltrado.filter(m => {
            if(!m.fecha) return false;
            let dMov = window.parseFechaCR ? window.parseFechaCR(m.fecha) : new Date(m.fecha);
            let cumpleDesde = fDesdeObj ? dMov >= fDesdeObj : true;
            let cumpleHasta = fHastaObj ? dMov <= fHastaObj : true;
            return cumpleDesde && cumpleHasta;
        });
    }

    if (historialFiltrado.length === 0) {
        historialHtml = `<p style="text-align:center; color:#94a3b8; padding:20px;">No hay movimientos registrados en este periodo.</p>`;
    } else {
        const historialInvertido = [...historialFiltrado].reverse();
        historialInvertido.forEach(mov => {
            let esCargo = mov.tipo === 'cargo';
            let colorMonto = esCargo ? '#ef4444' : '#10b981';
            let signo = esCargo ? '+' : '-';
            let icono = esCargo ? '📝 Factura' : '💸 Abono';
            
            let btnVerFactura = '';
            let btnTrasladar = '';
            let btnAnular = '';
            
            if (esCargo && mov.detalle.includes("Factura #")) {
                let consecutivoExtracted = parseInt(mov.detalle.replace("Factura #", ""));
                btnVerFactura = `<button type="button" onclick="window.reimprimirTiquete(${consecutivoExtracted})" style="background:white; border:1px solid #cbd5e1; padding:4px 8px; border-radius:6px; font-size:0.8rem; cursor:pointer;" title="Ver Detalle de Factura">👁️ Ver</button>`;
                
                if (window.rolActual === 'manager') {
                    btnTrasladar = `<button type="button" onclick="window.trasladarMovimientoCredito('${cliente.id}', '${mov.idMovimiento}')" style="background:#e0f2fe; border:1px solid #7dd3fc; color:#0284c7; padding:4px 8px; border-radius:6px; font-size:0.8rem; cursor:pointer;" title="Trasladar a otro cliente">🔄 Trasladar</button>`;
                }
            }
            
            if (window.rolActual === 'manager') {
                btnAnular = `<button type="button" onclick="window.anularMovimientoCredito('${cliente.id}', '${mov.idMovimiento}')" style="background:#fee2e2; border:1px solid #fca5a5; color:#ef4444; padding:4px 8px; border-radius:6px; font-size:0.8rem; cursor:pointer;" title="Eliminar este movimiento">❌ Anular</button>`;
            }
            
            historialHtml += `
                <div style="display:flex; justify-content:space-between; align-items:center; padding:12px; border-bottom:1px solid #e2e8f0; background:${esCargo ? '#fff' : '#f0fdf4'};">
                    <div style="flex:1;">
                        <div style="font-weight:bold; color:#1e293b;">${icono}: ${mov.detalle}</div>
                        <div style="font-size:0.8rem; color:#64748b; margin-bottom:5px;">${mov.fecha} | Atendió: ${mov.usuario}</div>
                        <div style="display:flex; gap:5px; margin-top:5px;">${btnVerFactura} ${btnTrasladar} ${btnAnular}</div>
                    </div>
                    <div style="font-weight:900; font-size:1.1rem; color:${colorMonto}; text-align:right;">
                        ${signo}₡${parseFloat(mov.monto).toFixed(2)}
                    </div>
                </div>
            `;
        });
    }

    const modal = `
        <div id="modal-perfil-credito" class="modal-overlay-sistema" style="z-index: 99999;">
            <div class="ventana-modal-wrapper" style="max-width:600px;">
                <header class="modal-encabezado-header" style="background:var(--color-primario);">
                    <h2 style="color:white; margin:0;">Perfil: ${cliente.nombre}</h2>
                    <button type="button" class="btn-cerrar-modal-x" style="color:white;" onclick="document.getElementById('modal-perfil-credito').remove()">&times;</button>
                </header>
                <main class="modal-cuerpo-body" style="padding:0; background:#f8fafc;">
                    <div style="padding:20px; background:white; border-bottom:2px solid #e2e8f0; text-align:center;">
                        <h4 style="margin:0; color:#64748b;">Deuda Total Actual</h4>
                        <h1 style="margin:5px 0 0 0; color:${saldoActual > 0 ? '#ef4444' : '#10b981'}; font-size:3rem; font-weight:900;">₡${saldoActual.toFixed(2)}</h1>
                    </div>
                    <div style="display:flex; gap:10px; padding:15px; background:#e2e8f0;">
                        <button type="button" class="btn-accion-primario" style="flex:1; background:#10b981;" onclick="window.registrarAbonoCliente('${cliente.id}')">💵 Recibir Abono</button>
                    </div>
                    <div style="padding:15px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:10px;">
                            <h4 style="color:var(--color-primario); margin:0;">Historial de Movimientos</h4>
                            <div style="display:flex; gap:5px; align-items:center;">
                                <input type="date" id="temp-desde-${cliente.id}" class="input-pos-control" style="padding:4px;" value="${fechaDesdeFiltro}" onchange="window.abrirPerfilCredito('${cliente.id}')">
                                <span>-</span>
                                <input type="date" id="temp-hasta-${cliente.id}" class="input-pos-control" style="padding:4px;" value="${fechaHastaFiltro}" onchange="window.abrirPerfilCredito('${cliente.id}')">
                            </div>
                        </div>
                        <div style="border:1px solid #cbd5e1; border-radius:8px; max-height:300px; overflow-y:auto; background:white;">
                            ${historialHtml}
                        </div>
                    </div>
                </main>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modal);
};

window.trasladarMovimientoCredito = function(idOrigen, idMovimiento) {
    if (window.rolActual !== 'manager') return;

    const clienteOrigen = window.dbClientesCredito.find(c => c.id === idOrigen);
    if (!clienteOrigen || !clienteOrigen.historial) return;

    const indexMov = clienteOrigen.historial.findIndex(m => m.idMovimiento === idMovimiento);
    if (indexMov === -1) return;

    const movimiento = clienteOrigen.historial[indexMov];

    // 1. Eliminar modal si ya existe (prevención de duplicados)
    let modalExistente = document.getElementById('modal-traslado-credito');
    if (modalExistente) modalExistente.remove();

    // 2. Inyectar el nuevo Modal Personalizado
    const modalHtml = `
        <div id="modal-traslado-credito" class="modal-overlay-sistema" style="z-index: 999999; display:flex; justify-content:center; align-items:center; position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(0,0,0,0.6);">
            <div style="background:white; padding:25px; border-radius:12px; width:90%; max-width:400px; box-shadow:0 10px 25px rgba(0,0,0,0.2); position:relative;">
                <h3 style="margin:0 0 10px 0; color:var(--color-primario); font-size:1.3rem;">🔄 Trasladar Factura</h3>
                <p style="color:#64748b; font-size:0.9rem; margin-top:0;">Origen: <b>${clienteOrigen.nombre}</b></p>
                
                <label style="font-weight:bold; font-size:0.85rem; color:#475569;">Escriba o seleccione el nombre del nuevo deudor:</label>
                <div style="position:relative; margin-top:5px; margin-bottom:20px;">
                    <input type="text" id="input-traslado-busqueda" class="input-pos-control" placeholder="🔍 Buscar cliente o empleado..." autocomplete="off" style="width:100%; box-sizing:border-box; border:2px solid #0ea5e9; padding:10px; font-weight:bold; color:var(--color-primario);">
                    <div id="dropdown-traslado-resultados" style="display:none; position:absolute; top:100%; left:0; width:100%; background:white; border:1px solid #cbd5e1; border-radius:0 0 8px 8px; max-height:180px; overflow-y:auto; z-index:1000; box-shadow:0 4px 6px rgba(0,0,0,0.1);"></div>
                </div>

                <div style="display:flex; gap:10px;">
                    <button type="button" id="btn-confirmar-traslado" style="flex:1; background:#0ea5e9; color:white; border:none; padding:12px; border-radius:8px; font-weight:bold; cursor:pointer;">✅ Confirmar</button>
                    <button type="button" onclick="document.getElementById('modal-traslado-credito').remove()" style="flex:1; background:#e2e8f0; color:#475569; border:none; padding:12px; border-radius:8px; font-weight:bold; cursor:pointer;">Cancelar</button>
                </div>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHtml);

    const inputBusqueda = document.getElementById('input-traslado-busqueda');
    const dropdown = document.getElementById('dropdown-traslado-resultados');

    setTimeout(() => inputBusqueda.focus(), 100);

    // Lógica del buscador inteligente
    const buscarOpciones = function() {
        const q = inputBusqueda.value.toLowerCase().trim();
        let coincidenciasClientes = [];
        let coincidenciasEmpleados = [];

        if (q === "") {
            coincidenciasClientes = window.dbClientesCredito || [];
            coincidenciasEmpleados = (window.dbUsuariosSistema || []).filter(u => u.nombre !== 'Manager Principal');
        } else {
            coincidenciasClientes = (window.dbClientesCredito || []).filter(c => c.nombre.toLowerCase().includes(q));
            coincidenciasEmpleados = (window.dbUsuariosSistema || []).filter(u => u.nombre !== 'Manager Principal' && u.nombre.toLowerCase().includes(q));
        }

        let html = '';
        
        coincidenciasEmpleados.forEach(e => {
            let n = e.nombre.replace(/'/g, "\\'");
            html += `<div class="item-busqueda-traslado" data-nombre="${n}" style="padding:10px 15px; border-bottom:1px solid #e2e8f0; cursor:pointer; background:#f0fdf4; display:flex; justify-content:space-between; align-items:center;">
                <strong style="color:#166534;">${e.nombre}</strong>
                <span style="font-size:0.7rem; background:#bbf7d0; color:#166534; padding:2px 6px; border-radius:10px; font-weight:bold;">🧑‍🍳 EMPLEADO</span>
            </div>`;
        });

        coincidenciasClientes.forEach(c => {
            let esEmpleado = coincidenciasEmpleados.some(emp => emp.nombre.toLowerCase() === c.nombre.toLowerCase());
            if(esEmpleado) return;
            let n = c.nombre.replace(/'/g, "\\'");
            html += `<div class="item-busqueda-traslado" data-nombre="${n}" style="padding:10px 15px; border-bottom:1px solid #e2e8f0; cursor:pointer; background:white;">
                <strong style="color:#1e293b;">${c.nombre}</strong>
            </div>`;
        });

        if(html === '' && q !== '') {
            html = `<div style="padding:12px; text-align:center; color:#64748b; font-style:italic;">Crear nuevo cliente: "${q}"</div>`;
        }

        dropdown.innerHTML = html;
        dropdown.style.display = 'block';

        dropdown.querySelectorAll('.item-busqueda-traslado').forEach(item => {
            item.onclick = function() {
                inputBusqueda.value = this.getAttribute('data-nombre');
                dropdown.style.display = 'none';
            };
        });
    };

    inputBusqueda.addEventListener('keyup', buscarOpciones);
    inputBusqueda.addEventListener('click', buscarOpciones);

    // Ocultar dropdown al hacer clic fuera de él
    inputBusqueda.addEventListener('blur', () => {
        setTimeout(() => { if(dropdown) dropdown.style.display = 'none'; }, 200);
    });

    // 3. Confirmar y ejecutar Traslado
    document.getElementById('btn-confirmar-traslado').onclick = function() {
        let nuevoNombre = inputBusqueda.value.trim();
        if(!nuevoNombre) {
            alert("Debe escribir o seleccionar un nombre de la lista.");
            return;
        }

        if (nuevoNombre.toLowerCase() === clienteOrigen.nombre.toLowerCase()) {
            alert("⚠️ El nombre ingresado es el mismo. Seleccione una persona diferente.");
            return;
        }

        if (!confirm(`¿Seguro que deseas sacar este cargo de la cuenta de ${clienteOrigen.nombre} y pasarlo a "${nuevoNombre}"?`)) return;

        let clienteDestino = window.dbClientesCredito.find(c => c.nombre.toLowerCase() === nuevoNombre.toLowerCase());
        
        if (!clienteDestino) {
            clienteDestino = { id: 'cred_' + Date.now(), nombre: nuevoNombre, telefono: '', email: '', historial: [] };
            window.dbClientesCredito.push(clienteDestino);
        }
        if (!clienteDestino.historial) clienteDestino.historial = [];

        clienteOrigen.historial.splice(indexMov, 1);
        clienteDestino.historial.push(movimiento);

        let consecutivoExtracted = parseInt(movimiento.detalle.replace("Factura #", ""));
        if (!isNaN(consecutivoExtracted)) {
            let venta = window.ventasDelDia.find(v => v.consecutivo === consecutivoExtracted);
            if (venta) {
                if(!venta.clienteData) venta.clienteData = {};
                venta.clienteData.nombre = clienteDestino.nombre;
                localStorage.setItem('ventasDelDia', JSON.stringify(window.ventasDelDia));
                if (typeof window.guardarVentasNube === 'function') window.guardarVentasNube();
                if (typeof window.dbNube !== 'undefined') window.dbNube.collection("ventas_historico").doc(consecutivoExtracted.toString()).update({"clienteData.nombre": clienteDestino.nombre}).catch(e=>e);
            }
        }

        window.guardarDBCreditos();
        document.getElementById('modal-traslado-credito').remove();
        
        window.abrirPerfilCredito(idOrigen); 
        window.renderizarClientesCredito();
        
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion(`✅ Factura trasladada con éxito a ${clienteDestino.nombre}`);
    };
};

// 🚀 NUEVA FUNCIÓN: ANULAR UN MOVIMIENTO ESPECÍFICO DEL HISTORIAL
window.anularMovimientoCredito = function(idCliente, idMovimiento) {
    if (window.rolActual !== 'manager') {
        alert("⚠️ Acceso denegado. Solo el Manager puede anular movimientos de crédito.");
        return;
    }
    
    if (confirm("⚠️ ¿Estás seguro de ANULAR este movimiento?\nEl saldo del cliente se recalculará automáticamente.")) {
        const cliente = window.dbClientesCredito.find(c => c.id === idCliente);
        if (cliente && cliente.historial) {
            cliente.historial = cliente.historial.filter(m => m.idMovimiento !== idMovimiento);
            window.guardarDBCreditos();
            window.abrirPerfilCredito(idCliente);
            window.renderizarClientesCredito();
            if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("🗑️ Movimiento anulado exitosamente");
        }
    }
};

window.registrarAbonoCliente = function(idCliente) {
    const cliente = window.dbClientesCredito.find(c => c.id === idCliente);
    if (!cliente) return;

    let saldoActual = window.calcularSaldoCliente(cliente);
    if (saldoActual <= 0) { alert("✔️ Este cliente no tiene deudas pendientes."); return; }

    let montoAbono = prompt(`💵 ¿Cuánto va a abonar el cliente?\n(Deuda actual: ₡${saldoActual.toFixed(2)})`);
    if (!montoAbono) return;
    
    montoAbono = parseFloat(montoAbono.replace(/,/g, '.').replace(/[^0-9.]/g, ''));
    if (isNaN(montoAbono) || montoAbono <= 0) { alert("Monto inválido."); return; }
    if (montoAbono > saldoActual) { alert("⚠️ El abono no puede ser mayor que la deuda."); return; }

    let metodo = prompt("¿Método de pago del abono?\n1 = Efectivo\n2 = SINPE\n3 = Tarjeta");
    let nombreMetodo = "Efectivo";
    if (metodo === "2") nombreMetodo = "SINPE Móvil";
    if (metodo === "3") nombreMetodo = "Tarjeta";

    const fechaHora = new Date().toLocaleString('es-CR');

    cliente.historial.push({
        idMovimiento: 'abn_' + Date.now(),
        fecha: fechaHora,
        tipo: 'abono',
        monto: montoAbono,
        detalle: `Abono en ${nombreMetodo}`,
        usuario: window.cajeroActual || 'Caja'
    });
    window.guardarDBCreditos();

    const consecutivo = window.ventasDelDia.length + 1;
    const registroAbonoCaja = { 
        consecutivo: consecutivo, fecha: fechaHora, mesaAsiento: "ABONO DE CRÉDITO", 
        clienteData: { nombre: cliente.nombre, tel: cliente.telefono }, cajero: window.cajeroActual, total: montoAbono, 
        pagos: [{metodo: nombreMetodo, monto: montoAbono}], 
        articulos: [{nombre: `Abono de Deuda (${cliente.nombre})`, cantidad: 1, precioUnitario: montoAbono, precioTotal: montoAbono}], 
        metodoPagoPrincipal: nombreMetodo 
    };
    window.ventasDelDia.push(registroAbonoCaja);
    localStorage.setItem('ventasDelDia', JSON.stringify(window.ventasDelDia));
    if (typeof window.dbNube !== 'undefined') window.dbNube.collection("ventas_historico").doc(consecutivo.toString()).set(registroAbonoCaja).catch(e=>e);
    if (typeof window.guardarVentasNube === 'function') window.guardarVentasNube();

    if(typeof window.mostrarNotificacion==='function') window.mostrarNotificacion("✅ Abono registrado correctamente en la cuenta y en la caja.", "exito");
    window.abrirPerfilCredito(idCliente); 
    window.renderizarClientesCredito(); 
};

window.guardarDBCreditos = function() {
    localStorage.setItem('dbClientesCredito', JSON.stringify(window.dbClientesCredito));
    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("estado_restaurante").doc("creditos").set({ lista: window.dbClientesCredito })
            .catch(err => console.error(err));
    }
};

// ==========================================
// 18. INICIALIZACIÓN FINAL DEL SISTEMA
// ==========================================
window.editarNombreComanda = function() {
    if (!window.elementoActivoId) return;
    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    if (!cuenta) return;
    
    let nuevoNombre = prompt("✏️ Editar nombre del cliente o número de mesa:", cuenta.nombre);
    if (nuevoNombre !== null && nuevoNombre.trim() !== "") {
        cuenta.nombre = nuevoNombre.trim();
        window.guardarBDComandas();
        
        // Actualizamos el título visualmente
        const titulo = document.getElementById('titulo-comanda-pos');
        if (titulo) {
            titulo.innerHTML = `${cuenta.zona} - ${cuenta.nombre} <span style="font-size:0.8em; background:rgba(255,255,255,0.2); padding:4px 8px; border-radius:8px; margin-left:10px;">✏️</span>`;
        }
        
        // Actualizamos el input oculto por si acaso
        const inputNombre = document.getElementById('nombre-cliente');
        if (inputNombre) inputNombre.value = cuenta.nombre;
        
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Nombre actualizado correctamente");
    }
};

window.prepararComanda = function(id) {
    window.elementoActivoId = id;
    if (!window.baseDeDatosComandas[id]) return;
    
    const cuenta = window.baseDeDatosComandas[id];
    const titulo = document.getElementById('titulo-comanda-pos');
    
    // Hacemos que el título sea clickeable para editar el nombre
    if (titulo) {
        titulo.innerHTML = `${cuenta.zona} - ${cuenta.nombre} <span style="font-size:0.8em; background:rgba(255,255,255,0.2); padding:4px 8px; border-radius:8px; margin-left:10px;">✏️</span>`;
        titulo.onclick = window.editarNombreComanda;
        titulo.style.cursor = 'pointer';
    }
    
    const inputNombre = document.getElementById('nombre-cliente');
    if (inputNombre) inputNombre.value = cuenta.nombre;
    
    window.actualizarInterfazTiquete();
    
    const nav = document.querySelector('.barra-navegacion-global');
    if(nav) nav.classList.add('oculto');
    
    document.querySelectorAll('.contenedor-modulo-vista').forEach(v => v.classList.add('oculto'));
    
    const pantallaPos = document.getElementById('pantalla-pos');
    if (pantallaPos) {
        pantallaPos.classList.remove('oculto');
        pantallaPos.style.display = 'block'; 
    }
    
    if (typeof window.cerrarModalZona === 'function') window.cerrarModalZona();
};

document.addEventListener('DOMContentLoaded', () => {
    const btnPagoHTML = document.querySelector('#modal-pagos .btn-modal-ejecutar-guardar');
    if(btnPagoHTML) btnPagoHTML.onclick = window.registrarPagoParcial;

    const btnGuardarConfig = document.getElementById('sys-guardar-configuracion') || document.querySelector('button[onclick="guardarConfiguracionSistema()"], button[onclick="window.guardarConfiguracionSistema()"]');
    if(btnGuardarConfig) {
        btnGuardarConfig.onclick = function(e) {
            e.preventDefault();
            window.guardarConfiguracionSistema();
        };
    }

    setTimeout(() => {
        const elNombre = document.getElementById('sys-nombre-restaurante');
        if(elNombre && window.configuracionSistema.nombre) elNombre.value = window.configuracionSistema.nombre;
        const elDueno = document.getElementById('sys-nombre-dueno');
        if(elDueno && window.configuracionSistema.dueno) elDueno.value = window.configuracionSistema.dueno;
        const elCedula = document.getElementById('sys-cedula-juridica');
        if(elCedula && window.configuracionSistema.cedula) elCedula.value = window.configuracionSistema.cedula;
        const elTel = document.getElementById('sys-telefono');
        if(elTel && window.configuracionSistema.telefono) elTel.value = window.configuracionSistema.telefono;
        const elPie = document.getElementById('sys-pie-pagina');
        if(elPie && window.configuracionSistema.piePagina) elPie.value = window.configuracionSistema.piePagina;
        
        if (typeof window.inyectarPanelUsuariosEnAjustes === 'function') window.inyectarPanelUsuariosEnAjustes();
        if (typeof window.renderizarZonasConfig === 'function') window.renderizarZonasConfig();
        if (typeof window.renderizarListaPlatosConfig === 'function') window.renderizarListaPlatosConfig();
        if (typeof window.inicializarModuloCreditos === 'function') window.inicializarModuloCreditos();
        if (typeof window.renderizarZonasMapa === 'function') window.renderizarZonasMapa();
        if (typeof window.actualizarTablaArticulos === 'function') window.actualizarTablaArticulos(); 
        if (typeof window.cargarListasEnFormulario === 'function') window.cargarListasEnFormulario(); 
        if (typeof window.inyectarModalDivision === 'function') window.inyectarModalDivision(); 
        if (typeof window.inyectarPantallaLoginUI === 'function') window.inyectarPantallaLoginUI();
        if (typeof window.aplicarPermisosSeguridadRol === 'function') window.aplicarPermisosSeguridadRol();
        if (typeof window.sincronizarConNube === 'function') window.sincronizarConNube();
    }, 800); 
});

// ==========================================
//19. NAVEGACIÓN MÓVIL Y TRAMPAS DEL HISTORIAL
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    window.history.pushState({ posApp: 'activa' }, '');

    window.addEventListener('popstate', function(event) {
        let accionRealizada = false;

        if (document.getElementById('pantalla-bloqueo-login')) {
            window.history.pushState({ posApp: 'activa' }, '');
            return;
        }

        const modalPagos = document.getElementById('modal-pagos');
        if (modalPagos && !modalPagos.classList.contains('oculto')) {
            if (typeof window.cerrarModalPagos === 'function') window.cerrarModalPagos();
            accionRealizada = true;
        }
        else if (document.getElementById('modal-dividir-cuenta') && !document.getElementById('modal-dividir-cuenta').classList.contains('oculto')) {
            if (typeof window.cerrarModalDividirCuenta === 'function') window.cerrarModalDividirCuenta();
            accionRealizada = true;
        }
        else if (document.getElementById('pantalla-pos') && !document.getElementById('pantalla-pos').classList.contains('oculto')) {
            if (typeof window.cerrarComanda === 'function') window.cerrarComanda();
            else document.getElementById('pantalla-pos').classList.add('oculto');
            accionRealizada = true;
        }
        else if (document.querySelector('.modal-overlay-sistema:not(.oculto)') || document.getElementById('modal-perfil-credito')) {
            const modalCredito = document.getElementById('modal-perfil-credito');
            if (modalCredito) {
                modalCredito.remove();
                accionRealizada = true;
            } else {
                const modales = document.querySelectorAll('.modal-overlay-sistema:not(.oculto)');
                if (modales.length > 0) {
                    modales[modales.length - 1].classList.add('oculto');
                    accionRealizada = true;
                }
            }
        }
        else {
            const vistaActiva = document.querySelector('.contenedor-modulo-vista:not(.oculto)');
            if (vistaActiva && vistaActiva.id !== 'vista-mapa') {
                if (typeof window.cambiarVista === 'function') window.cambiarVista('mapa');
                accionRealizada = true;
            }
        }

        if (accionRealizada) {
            window.history.pushState({ posApp: 'activa' }, '');
        } else {
            const confirmar = confirm("¿Deseas salir por completo del sistema POS?");
            if (!confirmar) {
                window.history.pushState({ posApp: 'activa' }, '');
            }
        }
    });
});

// ==========================================
// 20-A. MÓDULO RRHH: NÚCLEO, LOBBY VISUAL Y FUSIÓN DE NOMBRES
// ==========================================

window.dbAsistenciaLocal = JSON.parse(localStorage.getItem('dbAsistenciaLocal')) || [];
window.streamChecador = null;
window.ajustesHorasExtrasPorDia = JSON.parse(localStorage.getItem('ajustesHorasExtrasPorDia')) || {}; 
window.ultimaPlanillaCalculada = {}; 

window.obtenerFechaOperativa = function(timestamp) {
    let d = new Date(timestamp);
    if (d.getHours() < 6) { d.setDate(d.getDate() - 1); }
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' });
    return formatter.format(d);
};

window.formatearHorasMinutos = function(horasDecimales) {
    if (!horasDecimales || horasDecimales <= 0) return "0h 00m";
    let horas = Math.floor(horasDecimales);
    let minutos = Math.round((horasDecimales - horas) * 60);
    if (minutos === 60) { horas += 1; minutos = 0; }
    return `${horas}h ${minutos.toString().padStart(2, '0')}m`;
};

window.normalizarNombrePersonal = function(nombreAntiguo) {
    if (!nombreAntiguo) return 'Desconocido';
    let histLimpio = String(nombreAntiguo).toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
    
    let user = window.dbUsuariosSistema.find(u => {
        let nLimpio = String(u.nombre).toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
        return nLimpio === histLimpio || nLimpio.startsWith(histLimpio) || histLimpio.startsWith(nLimpio);
    });
    return user ? user.nombre : nombreAntiguo;
};

window.renderizarLobbyRRHH = function() {
    const contenedor = document.getElementById('rrhh-lobby-tarjetas');
    if(!contenedor) return;

    let html = '';
    window.dbUsuariosSistema.forEach(u => {
        if(u.rol === 'manager' && u.nombre === 'Manager Principal') return;

        let rolFormateado = (u.rol || 'mesero').toUpperCase();
        let icono = rolFormateado === 'COCINA' ? '👨‍🍳' : (rolFormateado === 'CAJA' ? '💻' : '🧑‍🍳');
        let txtIngreso = u.fechaIngreso ? `<div style="font-size:0.75rem; color:#94a3b8; margin-top:8px;">Ingreso: ${u.fechaIngreso}</div>` : `<div style="font-size:0.75rem; color:#cbd5e1; margin-top:8px;">Sin fecha registrada</div>`;

        html += `
        <div onclick="window.aplicarFiltroGlobalRRHH('${u.nombre}')" style="background:white; border:1px solid #cbd5e1; border-radius:12px; padding:20px; width:200px; text-align:center; cursor:pointer; box-shadow:0 4px 6px rgba(0,0,0,0.05); transition:transform 0.2s;" onmouseover="this.style.transform='scale(1.05)'" onmouseout="this.style.transform='scale(1)'">
            <div style="font-size:3.5rem; margin-bottom:10px;">${icono}</div>
            <h3 style="margin:0 0 5px 0; color:#1e293b; font-size:1.1rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${u.nombre}">${u.nombre}</h3>
            <span style="background:#e2e8f0; color:#475569; padding:3px 10px; border-radius:12px; font-size:0.75rem; font-weight:bold;">${rolFormateado}</span>
            ${txtIngreso}
        </div>`;
    });
    contenedor.innerHTML = html;
};

window.aplicarFiltroGlobalRRHH = function(nombre = null) {
    let select = document.getElementById('filtro-global-empleado');
    if (nombre && select) {
        select.innerHTML = `<option value="${nombre}">${nombre}</option><option value="TODOS">TODOS</option>`;
        select.value = nombre;
    }
    
    let empFiltrado = select ? select.value : 'TODOS';
    const lobby = document.getElementById('rrhh-pantalla-lobby');
    const dashboard = document.getElementById('rrhh-dashboard-individual');
    
    if(empFiltrado === 'TODOS') {
        if(lobby) lobby.style.display = 'block';
        if(dashboard) dashboard.style.display = 'none';
        window.renderizarLobbyRRHH();
    } else {
        if(lobby) lobby.style.display = 'none';
        if(dashboard) dashboard.style.display = 'block';
        const header = document.getElementById('rrhh-nombre-header');
        if(header) header.innerText = `Expediente Laboral: ${empFiltrado}`;
        
        const selectManual = document.getElementById('manual-rrhh-usuario');
        if(selectManual) {
            selectManual.innerHTML = `<option value="${empFiltrado}">${empFiltrado}</option>`;
            selectManual.value = empFiltrado; selectManual.disabled = true; selectManual.style.background = "#e2e8f0";
        }
    }
    if(typeof window.calcularPlanillaDashboard === 'function') window.calcularPlanillaDashboard();
};

window.inicializarModuloRRHH = function() {
    const nav = document.querySelector('.barra-navegacion-global');
    if (nav && !document.getElementById('btn-vista-rrhh')) {
        const btnSalir = document.getElementById('btn-logout-global');
        const btnHtml = `<button type="button" id="btn-vista-rrhh" class="btn-nav-link" onclick="window.cambiarVista('rrhh')">⏱️ RRHH & Planilla</button>`;
        if (btnSalir) { btnSalir.insertAdjacentHTML('beforebegin', btnHtml); } 
        else { nav.insertAdjacentHTML('beforeend', btnHtml); }
    }

    setTimeout(() => {
        const panelLogin = document.querySelector('#pantalla-bloqueo-login > div');
        if (panelLogin && !document.getElementById('btn-abrir-reloj-publico')) {
            panelLogin.insertAdjacentHTML('beforeend', `
                <button type="button" id="btn-abrir-reloj-publico" onclick="window.abrirRelojChecadorUI()" style="margin-top:15px; width:100%; padding:12px; background:#0ea5e9; color:white; border:none; border-radius:12px; font-weight:bold; font-size:1rem; cursor:pointer; box-shadow:0 4px 6px rgba(14,165,233,0.2);">⏱️ MARCAR ENTRADA / SALIDA</button>
            `);
        }
    }, 1000);

    if (!document.getElementById('vista-rrhh')) {
        const htmlBotonesFechas = `
            <div style="display:flex; gap:8px; margin-bottom:15px; flex-wrap:wrap;">
                <button type="button" onclick="window.setRangoFechasRRHH('ESTA_SEMANA')" style="background:#e2e8f0; border:none; padding:5px 12px; border-radius:6px; font-size:0.8rem; font-weight:bold; color:#475569; cursor:pointer;">Esta Semana</button>
                <button type="button" onclick="window.setRangoFechasRRHH('SEMANA_PASADA')" style="background:#e2e8f0; border:none; padding:5px 12px; border-radius:6px; font-size:0.8rem; font-weight:bold; color:#475569; cursor:pointer;">Semana Pasada</button>
                <button type="button" onclick="window.setRangoFechasRRHH('ESTE_MES')" style="background:#e2e8f0; border:none; padding:5px 12px; border-radius:6px; font-size:0.8rem; font-weight:bold; color:#475569; cursor:pointer;">Este Mes</button>
            </div>
        `;

        const vistaHtml = `
        <div id="vista-rrhh" class="contenedor-modulo-vista oculto" style="padding: 20px; max-width: 1100px; margin: 0 auto; padding-bottom:100px; font-family:sans-serif;">
            
            <div id="rrhh-pantalla-lobby">
                <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #e2e8f0; margin-bottom:20px; padding-bottom:10px; flex-wrap:wrap; gap:10px;">
                    <h2 style="color:var(--color-primario); margin:0;">👥 Personal Registrado</h2>
                    <button type="button" onclick="window.abrirModalLeyesLaborales()" style="background:linear-gradient(135deg, #f59e0b, #d97706); color:white; border:none; padding:10px 20px; border-radius:8px; font-weight:bold; font-size:1rem; cursor:pointer; box-shadow:0 4px 6px rgba(245,158,11,0.3); transition:transform 0.2s;" onmouseover="this.style.transform='scale(1.03)'" onmouseout="this.style.transform='scale(1)'">⚖️ Leyes & Liquidaciones</button>
                </div>
                
                <div id="rrhh-lobby-tarjetas" style="display:flex; gap:15px; flex-wrap:wrap; margin-bottom:40px;"></div>

                <details style="background:white; border:2px solid var(--color-borde); border-radius:12px; margin-bottom:25px; box-shadow: var(--sombra-suave);">
                    <summary style="padding:15px; font-weight:bold; font-size:1.1rem; color:var(--color-primario); cursor:pointer; outline:none;">⚙️ Panel de Gestión de Contrataciones (Añadir/Editar)</summary>
                    <div id="area-gestion-usuarios-rrhh" style="padding:15px; border-top:1px solid #e2e8f0; background:#f8fafc;">
                        <div id="form-crear-usuario-rrhh" style="display: flex; flex-direction:column; gap: 10px; margin-bottom: 25px; border:1px solid #cbd5e1; padding:15px; border-radius:8px; background:white;">
                            <input type="hidden" id="admin-user-original-name" value="">
                            <div style="display:flex; flex-wrap:wrap; gap:10px;">
                                <input type="text" id="admin-user-nombre" class="input-pos-control" placeholder="Nombre Completo" style="flex:2; min-width:150px;">
                                <input type="password" id="admin-user-pin" class="input-pos-control" placeholder="PIN Secreto" style="flex:1; min-width:100px;">
                                <select id="admin-user-rol" class="select-pos-control" style="flex:1; min-width:120px;">
                                    <option value="mesero">Mesero</option><option value="cocina">Cocina</option>
                                    <option value="caja">Caja</option><option value="manager">Manager</option>
                                </select>
                                <input type="number" id="admin-user-salario" class="input-pos-control" placeholder="Salario Base/Hora (₡)" style="flex:1; min-width:130px; border: 2px solid #0ea5e9;">
                            </div>
                            <div style="display:flex; flex-wrap:wrap; gap:10px; background:#f1f5f9; padding:10px; border-radius:8px;">
                                <input type="text" id="admin-user-cedula" class="input-pos-control" placeholder="No. Cédula" style="flex:1; min-width:120px;">
                                <input type="text" id="admin-user-telefono" class="input-pos-control" placeholder="Teléfono" style="flex:1; min-width:120px;">
                                <input type="email" id="admin-user-correo" class="input-pos-control" placeholder="Correo Electrónico" style="flex:2; min-width:150px;">
                                <div style="display:flex; align-items:center; gap:5px; flex:1; min-width:140px;">
                                    <label style="font-size:0.8rem; font-weight:bold; color:#64748b;">Ingreso:</label>
                                    <input type="date" id="admin-user-ingreso" class="input-pos-control" style="width:100%;">
                                </div>
                                <div style="display:flex; align-items:center; gap:5px; flex:1; min-width:140px; background:#f0fdf4; padding:5px; border-radius:6px; border:1px solid #bbf7d0;">
                                    <label style="font-size:0.8rem; font-weight:bold; color:#166534;">¿Aplica CCSS?</label>
                                    <select id="admin-user-ccss" class="select-pos-control" style="width:100%; border:none; background:transparent; font-weight:bold; outline:none;">
                                        <option value="NO">NO</option><option value="SI">SÍ</option>
                                    </select>
                                </div>
                            </div>
                            <button type="button" class="btn-categoria" onclick="window.crearUsuarioPOS()" style="background: var(--color-exito); color: white; padding: 12px; border-radius: 8px; font-weight:bold; font-size:1.1rem; width:100%; cursor:pointer;">💾 Guardar / Actualizar Ficha de Empleado</button>
                        </div>
                        <h4 style="margin:0 0 10px 0; color:#475569;">Lista de Registros Base:</h4>
                        <ul id="lista-usuarios-pos-admin" style="list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px;"></ul>
                    </div>
                </details>
            </div>

            <div id="rrhh-dashboard-individual" style="display:none;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px; background:white; padding:15px; border-radius:12px; box-shadow:0 4px 6px rgba(0,0,0,0.05); border:1px solid #cbd5e1; flex-wrap:wrap; gap:10px;">
                    <button class="btn-accion-primario" style="background:#475569;" onclick="window.aplicarFiltroGlobalRRHH('TODOS')">⬅️ Volver al Panel</button>
                    <h2 id="rrhh-nombre-header" style="color:var(--color-primario); margin:0;">Expediente Laboral</h2>
                    <select id="filtro-global-empleado" class="oculto"></select> 
                    <button type="button" class="btn-accion-primario" style="background:var(--color-primario);" onclick="window.resetearFiltroFechasRRHH()">🔄 Refrescar Pantalla</button>
                </div>

                <div style="display:flex; gap:20px; flex-wrap:wrap; margin-bottom:20px;">
                    <div style="flex:1; min-width:300px; background:white; border:1px solid #cbd5e1; padding:15px; border-radius:12px; box-shadow:0 2px 4px rgba(0,0,0,0.02);">
                        ${htmlBotonesFechas}
                        <div style="display:flex; align-items:center; gap:8px; margin-bottom:15px;">
                            <label style="font-weight:bold; color:#64748b;">Desde:</label>
                            <input type="date" id="rrhh-fecha-desde" class="input-pos-control" style="padding:8px;" onchange="window.calcularPlanillaDashboard()">
                        </div>
                        <div style="display:flex; align-items:center; gap:8px; margin-bottom:15px;">
                            <label style="font-weight:bold; color:#64748b;">Hasta:</label>
                            <input type="date" id="rrhh-fecha-hasta" class="input-pos-control" style="padding:8px;" onchange="window.calcularPlanillaDashboard()">
                        </div>
                        <div style="display:flex; align-items:center; justify-content:space-between; background:#ecfdf5; padding:10px; border-radius:8px; border:1px solid #10b981;">
                            <strong style="color:#047857;">💰 Propinas (10%) Globales:</strong>
                            <span id="rrhh-pozo-propinas-display" style="font-size:1.4rem; font-weight:900; color:#047857;">₡0.00</span>
                        </div>
                    </div>
                    
                    <div style="flex:1; min-width:300px; background:white; border:1px solid #cbd5e1; padding:15px; border-radius:12px; box-shadow:0 2px 4px rgba(0,0,0,0.02);">
                        <h4 style="margin:0 0 10px 0; color:#64748b; border-bottom:1px solid #e2e8f0; padding-bottom:5px;">Monitor Financiero de la Semana</h4>
                        <div id="rrhh-desglose-10-porciento" style="display:flex; flex-direction:column; gap:8px; max-height:130px; overflow-y:auto;"></div>
                    </div>
                </div>

                <div style="background:#f8fafc; border:1px dashed #64748b; padding:15px; border-radius:12px; margin-bottom:20px;">
                    <h4 style="margin:0 0 10px 0; color:#334155; display:flex; align-items:center; gap:5px;">✍️ Inyección Manual de Tiempo (Aplica a este perfil)</h4>
                    <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
                        <select id="manual-rrhh-usuario" class="select-pos-control" style="padding:8px; min-width:150px;"></select>
                        <select id="manual-rrhh-tipo" class="select-pos-control" style="padding:8px;"></select>
                        <input type="date" id="manual-rrhh-fecha" class="input-pos-control" style="padding:8px;" title="Día del turno">
                        
                        <div style="display:flex; align-items:center; gap:2px; background:white; border:2px solid #cbd5e1; border-radius:8px; padding:2px 5px;">
                            <input type="number" id="manual-rrhh-hh" class="input-pos-control" placeholder="12" min="1" max="12" style="width:50px; border:none; padding:5px; text-align:center; font-weight:bold; font-size:1rem; outline:none;">
                            <span style="font-weight:900; color:#475569;">:</span>
                            <input type="number" id="manual-rrhh-mm" class="input-pos-control" placeholder="00" min="0" max="59" style="width:50px; border:none; padding:5px; text-align:center; font-weight:bold; font-size:1rem; outline:none;">
                            <select id="manual-rrhh-ampm" class="select-pos-control" style="border:none; padding:5px; font-weight:900; cursor:pointer; outline:none; background:transparent; color:var(--color-primario);">
                                <option value="AM">AM</option><option value="PM">PM</option>
                            </select>
                        </div>
                        <button type="button" class="btn-accion-primario" style="background:var(--color-primario); padding:10px 15px; font-weight:bold;" onclick="window.agregarMarcaManualManager()">Inyectar</button>
                    </div>
                </div>

                <div style="background:white; border:1px solid #cbd5e1; border-radius:12px; padding:15px; box-shadow:0 4px 6px rgba(0,0,0,0.05); overflow-x:auto; margin-bottom:25px;">
                    <h3 style="margin:0 0 10px 0; color:var(--color-primario); border-bottom:1px solid #e2e8f0; padding-bottom:8px;">📊 Cálculo Bruto a Pagar</h3>
                    <table style="width:100%; border-collapse:collapse; text-align:left; font-size:0.95rem;">
                        <thead>
                            <tr style="background:#f1f5f9; color:#475569; border-bottom:2px solid #cbd5e1;">
                                <th style="padding:10px;">Colaborador</th><th style="padding:10px; text-align:center;">Horas Reg.</th><th style="padding:10px; text-align:center;">Horas Ext.</th><th style="padding:10px; text-align:right;">Salario Base</th><th style="padding:10px; text-align:right;">10% Generó</th><th style="padding:10px; text-align:right;">10% Gana</th><th style="padding:10px; text-align:right; font-weight:bold; color:var(--color-primario);">Total Pagar</th>
                            </tr>
                        </thead>
                        <tbody id="tbody-planilla-calculada"></tbody>
                    </table>
                </div>

                <div style="background:white; border:1px solid #cbd5e1; border-radius:12px; padding:20px; box-shadow:0 4px 6px rgba(0,0,0,0.05);">
                    <h3 style="margin:0 0 15px 0; color:var(--color-primario); font-weight:900; border-bottom:2px solid #cbd5e1; padding-bottom:10px;">📋 Libro de Auditoría (Días Laborados)</h3>
                    <div id="contenedor-tabla-excel-dias" style="overflow-x:auto;"></div>
                </div>
            </div>
        </div>`;
        
        const padre = document.querySelector('.contenedor-modulo-vista')?.parentNode;
        if (padre) {
            padre.insertAdjacentHTML('beforeend', vistaHtml);
            window.resetearFiltroFechasRRHH();
        }
    }
    setTimeout(() => { window.aplicarFiltroGlobalRRHH('TODOS'); }, 300);
    window.escucharAsistenciaTiempoReal();
};

window.crearUsuarioPOS = function() {
    const nom = document.getElementById('admin-user-nombre').value.trim();
    const pin = document.getElementById('admin-user-pin').value.trim();
    const rol = document.getElementById('admin-user-rol').value;
    const sal = parseFloat(document.getElementById('admin-user-salario').value) || 0;
    const cedula = document.getElementById('admin-user-cedula') ? document.getElementById('admin-user-cedula').value.trim() : '';
    const telefono = document.getElementById('admin-user-telefono') ? document.getElementById('admin-user-telefono').value.trim() : '';
    const correo = document.getElementById('admin-user-correo') ? document.getElementById('admin-user-correo').value.trim() : '';
    const ingreso = document.getElementById('admin-user-ingreso') ? document.getElementById('admin-user-ingreso').value : '';
    const ccss = document.getElementById('admin-user-ccss') ? document.getElementById('admin-user-ccss').value : 'NO';
    const nombreOriginal = document.getElementById('admin-user-original-name') ? document.getElementById('admin-user-original-name').value.trim() : '';

    if (!nom || !pin) { alert("Nombre y PIN son obligatorios."); return; }

    let index = -1;
    if (nombreOriginal !== '') { index = window.dbUsuariosSistema.findIndex(u => u.nombre === nombreOriginal); } 
    else { index = window.dbUsuariosSistema.findIndex(u => u.nombre.toLowerCase() === nom.toLowerCase()); }

    let nuevoUsuario = { nombre: nom, pin: pin, rol: rol, salarioHora: sal, cedula: cedula, telefono: telefono, correo: correo, fechaIngreso: ingreso, aplicaCCSS: ccss };

    if (index !== -1) {
        window.dbUsuariosSistema[index] = nuevoUsuario;
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Ficha actualizada");
    } else {
        window.dbUsuariosSistema.push(nuevoUsuario);
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Empleado creado");
    }

    window.guardarUsuariosSistema();
    if (typeof window.renderizarListaUsuariosAdmin === 'function') window.renderizarListaUsuariosAdmin();
    window.renderizarLobbyRRHH();

    document.getElementById('admin-user-nombre').value = ""; document.getElementById('admin-user-pin').value = ""; document.getElementById('admin-user-salario').value = "";
    if(document.getElementById('admin-user-cedula')) document.getElementById('admin-user-cedula').value = "";
    if(document.getElementById('admin-user-telefono')) document.getElementById('admin-user-telefono').value = "";
    if(document.getElementById('admin-user-correo')) document.getElementById('admin-user-correo').value = "";
    if(document.getElementById('admin-user-ingreso')) document.getElementById('admin-user-ingreso').value = "";
    if(document.getElementById('admin-user-ccss')) document.getElementById('admin-user-ccss').value = "NO";
    if(document.getElementById('admin-user-original-name')) document.getElementById('admin-user-original-name').value = "";
};

// ==========================================
// CORRECCIÓN FINAL: MODAL DE PERMISOS + DATOS PERSONALES COMPLETOS
// ==========================================

window.abrirModalEdicionUsuario = function(nombre) {
    const usuario = window.dbUsuariosSistema.find(u => u.nombre === nombre);
    if (!usuario) return;

    let modal = document.getElementById('modal-edicion-usuario');
    
    // Forzamos la recreación del modal para asegurar que tenga los campos nuevos
    if (modal) modal.remove(); 

    const htmlModal = `
    <div id="modal-edicion-usuario" class="modal-overlay-sistema" style="z-index: 99999 !important; display:flex; justify-content:center; align-items:center; position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(0,0,0,0.6); padding: 15px; box-sizing: border-box;">
        <div class="ventana-modal-wrapper" style="background:white; padding:20px; border-radius:12px; width:100%; max-width:550px; box-shadow:0 10px 25px rgba(0,0,0,0.2); position:relative; max-height: 95vh; overflow-y: auto;">
            <header style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:10px; margin-bottom:15px;">
                <h2 style="margin:0; color:var(--color-primario); font-size:1.3rem;">⚙️ Editar Perfil Completo</h2>
                <button type="button" onclick="window.cerrarModalEdicionUsuario()" style="background:none; border:none; font-size:2rem; cursor:pointer; color:#64748b; line-height:1;">&times;</button>
            </header>
            <main>
                <input type="hidden" id="edit-usuario-original">
                
                <h4 style="margin:0 0 10px 0; color:#1e293b; border-bottom:1px solid #e2e8f0; padding-bottom:5px;">👤 Información Laboral y Personal</h4>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:20px;">
                    <div style="grid-column: span 2;">
                        <label style="font-weight:bold; font-size:0.85rem; color:#475569;">Nombre Completo:</label>
                        <input type="text" id="edit-usuario-nombre" class="input-pos-control" style="width:100%; padding:8px; box-sizing:border-box;">
                    </div>
                    <div>
                        <label style="font-weight:bold; font-size:0.85rem; color:#475569;">PIN de Acceso:</label>
                        <input type="text" id="edit-usuario-pin" class="input-pos-control" style="width:100%; padding:8px; box-sizing:border-box;">
                    </div>
                    <div>
                        <label style="font-weight:bold; font-size:0.85rem; color:#475569;">Rol Principal:</label>
                        <select id="edit-usuario-rol" class="select-pos-control" style="width:100%; padding:8px; box-sizing:border-box;">
                            <option value="mesero">Mesero</option>
                            <option value="cocina">Cocina</option>
                            <option value="caja">Caja</option>
                            <option value="manager">Manager</option>
                        </select>
                    </div>
                    <div>
                        <label style="font-weight:bold; font-size:0.85rem; color:#475569;">Salario Base/Hora (₡):</label>
                        <input type="number" id="edit-usuario-salario" class="input-pos-control" style="width:100%; padding:8px; box-sizing:border-box; border:2px solid #0ea5e9;">
                    </div>
                    <div>
                        <label style="font-weight:bold; font-size:0.85rem; color:#475569;">No. Cédula:</label>
                        <input type="text" id="edit-usuario-cedula" class="input-pos-control" style="width:100%; padding:8px; box-sizing:border-box;">
                    </div>
                    <div>
                        <label style="font-weight:bold; font-size:0.85rem; color:#475569;">Teléfono:</label>
                        <input type="text" id="edit-usuario-telefono" class="input-pos-control" style="width:100%; padding:8px; box-sizing:border-box;">
                    </div>
                    <div>
                        <label style="font-weight:bold; font-size:0.85rem; color:#475569;">¿Aplica CCSS?:</label>
                        <select id="edit-usuario-ccss" class="select-pos-control" style="width:100%; padding:8px; box-sizing:border-box;">
                            <option value="NO">NO</option>
                            <option value="SI">SÍ</option>
                        </select>
                    </div>
                    <div style="grid-column: span 2;">
                        <label style="font-weight:bold; font-size:0.85rem; color:#475569;">Correo Electrónico:</label>
                        <input type="email" id="edit-usuario-correo" class="input-pos-control" style="width:100%; padding:8px; box-sizing:border-box;">
                    </div>
                </div>

                <h4 style="margin:0 0 10px 0; color:#1e293b; border-bottom:1px solid #e2e8f0; padding-bottom:5px;">🛡️ Permisos de Acceso al Sistema</h4>
                
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; background:#f8fafc; padding:12px; border-radius:8px; border:1px solid #e2e8f0; font-size:0.9rem;">
                    <label style="display:flex; align-items:center; gap:6px; cursor:pointer; font-weight:500;">
                        <input type="checkbox" id="perm-mapa" style="width:18px; height:18px; cursor:pointer;"> 📍 Zonas / Mapa
                    </label>
                    <label style="display:flex; align-items:center; gap:6px; cursor:pointer; font-weight:500;">
                        <input type="checkbox" id="perm-cuentas" style="width:18px; height:18px; cursor:pointer;"> 📋 Ver Cuentas
                    </label>
                    <label style="display:flex; align-items:center; gap:6px; cursor:pointer; font-weight:500;">
                        <input type="checkbox" id="perm-articulos" style="width:18px; height:18px; cursor:pointer;"> 📦 Editar Menú
                    </label>
                    <label style="display:flex; align-items:center; gap:6px; cursor:pointer; font-weight:500;">
                        <input type="checkbox" id="perm-ventas" style="width:18px; height:18px; cursor:pointer;"> 📊 Cierres
                    </label>
                    <label style="display:flex; align-items:center; gap:6px; cursor:pointer; font-weight:500;">
                        <input type="checkbox" id="perm-creditos" style="width:18px; height:18px; cursor:pointer;"> 👥 Créditos
                    </label>
                    <label style="display:flex; align-items:center; gap:6px; cursor:pointer; font-weight:500; color:#ef4444;">
                        <input type="checkbox" id="perm-sistema" style="width:18px; height:18px; cursor:pointer;"> 🛠️ Ajustes/RRHH
                    </label>
                </div>
            </main>
            <footer style="margin-top:20px; display:flex; gap:10px;">
                <button type="button" onclick="window.guardarEdicionUsuario()" style="flex:1; padding:12px; font-size:1rem; background:var(--color-primario); color:white; border:none; border-radius:8px; cursor:pointer; font-weight:bold;">💾 Guardar Todo</button>
                <button type="button" onclick="window.cerrarModalEdicionUsuario()" style="flex:1; padding:12px; font-size:1rem; background:#cbd5e1; color:#1e293b; border:none; border-radius:8px; cursor:pointer; font-weight:bold;">Cancelar</button>
            </footer>
        </div>
    </div>`;
    document.body.insertAdjacentHTML('beforeend', htmlModal);

    // Llenamos los datos existentes
    document.getElementById('edit-usuario-original').value = usuario.nombre;
    document.getElementById('edit-usuario-nombre').value = usuario.nombre;
    document.getElementById('edit-usuario-pin').value = usuario.pin;
    
    let rolParaSelector = usuario.rol ? usuario.rol.toLowerCase() : 'mesero';
    if (rolParaSelector === 'empleado') rolParaSelector = 'mesero';
    document.getElementById('edit-usuario-rol').value = rolParaSelector;
    
    document.getElementById('edit-usuario-salario').value = usuario.salarioHora || "";
    document.getElementById('edit-usuario-cedula').value = usuario.cedula || "";
    document.getElementById('edit-usuario-telefono').value = usuario.telefono || "";
    document.getElementById('edit-usuario-correo').value = usuario.correo || "";
    document.getElementById('edit-usuario-ccss').value = usuario.aplicaCCSS || "NO";

    const perms = usuario.perms || {};
    document.getElementById('perm-mapa').checked = !!perms.mapa;
    document.getElementById('perm-cuentas').checked = !!perms.cuentas;
    document.getElementById('perm-articulos').checked = !!perms.articulos;
    document.getElementById('perm-ventas').checked = !!perms.ventas;
    document.getElementById('perm-creditos').checked = !!perms.creditos;
    document.getElementById('perm-sistema').checked = !!perms.sistema;
};

window.cerrarModalEdicionUsuario = function() {
    const modal = document.getElementById('modal-edicion-usuario');
    if (modal) modal.remove(); // Destruimos el modal al cerrar para mantener el sistema limpio
};

window.guardarEdicionUsuario = function() {
    const nombreOriginal = document.getElementById('edit-usuario-original').value;
    const nombreNuevo = document.getElementById('edit-usuario-nombre').value.trim();
    const pinNuevo = document.getElementById('edit-usuario-pin').value.trim();
    const rolNuevo = document.getElementById('edit-usuario-rol').value;
    let salarioNuevo = document.getElementById('edit-usuario-salario').value.trim();
    
    // Capturamos los nuevos campos personales
    const cedulaNueva = document.getElementById('edit-usuario-cedula').value.trim();
    const telefonoNuevo = document.getElementById('edit-usuario-telefono').value.trim();
    const correoNuevo = document.getElementById('edit-usuario-correo').value.trim();
    const ccssNuevo = document.getElementById('edit-usuario-ccss').value;

    if (!nombreNuevo || !pinNuevo) {
        alert("⚠️ El nombre y el PIN son obligatorios.");
        return;
    }

    const index = window.dbUsuariosSistema.findIndex(u => u.nombre === nombreOriginal);
    if (index === -1) return;

    if (pinNuevo !== window.dbUsuariosSistema[index].pin && window.dbUsuariosSistema.some(u => String(u.pin) === String(pinNuevo))) {
        alert("❌ Este PIN ya le pertenece a otro empleado.");
        return;
    }

    if (rolNuevo === 'manager' || rolNuevo === 'caja') {
        salarioNuevo = ""; // Managers y cajas normalmente no van por hora en este POS
    }

    const nuevosPermisos = {
        mapa: document.getElementById('perm-mapa').checked,
        cuentas: document.getElementById('perm-cuentas').checked,
        articulos: document.getElementById('perm-articulos').checked,
        ventas: document.getElementById('perm-ventas').checked,
        creditos: document.getElementById('perm-creditos').checked,
        sistema: document.getElementById('perm-sistema').checked
    };

    // Actualizamos el objeto del usuario
    window.dbUsuariosSistema[index].nombre = nombreNuevo;
    window.dbUsuariosSistema[index].pin = pinNuevo;
    window.dbUsuariosSistema[index].rol = rolNuevo;
    window.dbUsuariosSistema[index].salarioHora = salarioNuevo;
    window.dbUsuariosSistema[index].cedula = cedulaNueva;
    window.dbUsuariosSistema[index].telefono = telefonoNuevo;
    window.dbUsuariosSistema[index].correo = correoNuevo;
    window.dbUsuariosSistema[index].aplicaCCSS = ccssNuevo;
    window.dbUsuariosSistema[index].perms = nuevosPermisos;

    // Guardamos en la base de datos y la nube
    if (typeof window.guardarUsuariosSistema === 'function') {
        window.guardarUsuariosSistema(); // Si usas la sincronización mixta, esto lo subirá
    } else {
        // Respaldo tradicional por si acaso
        localStorage.setItem('dbUsuariosSistema', JSON.stringify(window.dbUsuariosSistema));
        if (typeof window.dbNube !== 'undefined') {
            window.dbNube.collection("estado_restaurante").doc("usuarios_pos").set({ lista: window.dbUsuariosSistema }).catch(e=>e);
        }
    }
    
    if (typeof window.renderizarListaUsuariosAdmin === 'function') window.renderizarListaUsuariosAdmin();
    if (typeof window.renderizarLobbyRRHH === 'function') window.renderizarLobbyRRHH();
    
    window.cerrarModalEdicionUsuario();
    if (typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Ficha del empleado actualizada");
};

// ==========================================
// 20-B. MÓDULO RRHH: RELOJ CHECADOR Y CÁMARA
// ==========================================

window.evaluarEstadoBotonesChecador = function() {
    const select = document.getElementById('checador-select-usuario');
    const btnEntrada = document.getElementById('btn-checador-entrada');
    const btnSalida = document.getElementById('btn-checador-salida');

    if (!select || !btnEntrada || !btnSalida) return;

    const empleadoSeleccionado = select.value;
    let marcasEmpleado = window.dbAsistenciaLocal.filter(m => window.normalizarNombrePersonal(m.colaborador) === empleadoSeleccionado);
    marcasEmpleado.sort((a, b) => b.timestamp - a.timestamp); 

    if (marcasEmpleado.length > 0 && marcasEmpleado[0].tipo === 'ENTRADA') {
        let hoyOp = window.obtenerFechaOperativa(new Date().getTime());
        let entradaOp = window.obtenerFechaOperativa(marcasEmpleado[0].timestamp);
        
        if (hoyOp > entradaOp) {
            btnEntrada.style.display = 'block';
            btnSalida.style.display = 'none';
        } else {
            btnEntrada.style.display = 'none';
            btnSalida.style.display = 'block';
        }
    } else {
        btnEntrada.style.display = 'block';
        btnSalida.style.display = 'none';
    }
};

window.inyectarModalChecadorSiNoExiste = function() {
    if (!document.getElementById('modal-reloj-checador-pantalla')) {
        const htmlModal = `
        <div id="modal-reloj-checador-pantalla" class="modal-overlay-sistema oculto" style="z-index: 999999 !important; display:none; justify-content:center; align-items:center; position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(0,0,0,0.8);">
            <div style="background:white; padding:30px; border-radius:20px; width:340px; text-align:center; box-shadow:0 25px 50px -12px rgba(0,0,0,0.5); position:relative;">
                <button type="button" onclick="window.cerrarRelojChecadorUI()" style="position:absolute; top:15px; right:15px; background:none; border:none; font-size:1.5rem; cursor:pointer; color:#64748b;">✖</button>
                <h2 style="margin:0 0 5px 0; color:#1e293b; font-size:1.5rem;">⏱️ RELOJ CHECADOR</h2>
                <p style="margin:0 0 15px 0; font-size:0.9rem; color:#64748b;">Seleccione su nombre y digite su PIN</p>
                
                <select id="checador-select-usuario" class="select-pos-control" style="width:100%; font-size:1.1rem; padding:10px; margin-bottom:15px; font-weight:bold; border:2px solid #cbd5e1; border-radius:8px;"></select>
                
                <div style="margin-bottom:15px; background:#f1f5f9; border-radius:50%; width:100px; height:100px; margin-left:auto; margin-right:auto; overflow:hidden; border:3px dashed #94a3b8; display:flex; justify-content:center; align-items:center;">
                    <video id="checador-video-feed" autoplay playsinline style="width:100%; height:100%; object-fit:cover; transform:scaleX(-1);"></video>
                    <canvas id="checador-canvas-snapshot" width="320" height="240" style="display:none;"></canvas>
                </div>

                <input type="password" id="checador-pin-display" readonly style="width:100%; padding:10px; font-size:1.8rem; text-align:center; border:2px solid #cbd5e1; border-radius:8px; margin-bottom:15px; letter-spacing:8px; font-weight:bold;">
                
                <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:10px; margin-bottom:15px;">
                    ${[1,2,3,4,5,6,7,8,9].map(n => `<button type="button" onclick="window.teclearPinChecador('${n}')" style="padding:15px; font-size:1.3rem; font-weight:bold; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; cursor:pointer;">${n}</button>`).join('')}
                    <button type="button" onclick="window.teclearPinChecador('borrar')" style="padding:15px; font-size:1rem; font-weight:bold; background:#fee2e2; color:#ef4444; border:1px solid #fca5a5; border-radius:8px; cursor:pointer;">⌫</button>
                    <button type="button" onclick="window.teclearPinChecador('0')" style="padding:15px; font-size:1.3rem; font-weight:bold; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; cursor:pointer;">0</button>
                    <button type="button" onclick="window.teclearPinChecador('limpiar')" style="padding:15px; font-size:1rem; font-weight:bold; background:#e2e8f0; color:#64748b; border:none; border-radius:8px; cursor:pointer;">C</button>
                </div>
                
                <div id="checador-mensaje-error" style="color:#ef4444; font-size:0.85rem; font-weight:bold; min-height:20px; margin-bottom:15px;"></div>

                <div style="display:flex; gap:10px;">
                    <button type="button" id="btn-checador-entrada" onclick="window.procesarMarcaAsistencia('ENTRADA')" style="flex:1; padding:15px; background:#10b981; color:white; font-weight:bold; font-size:1.1rem; border:none; border-radius:8px; cursor:pointer; box-shadow:0 4px 6px rgba(16,185,129,0.3);">🟢 ENTRADA</button>
                    <button type="button" id="btn-checador-salida" onclick="window.procesarMarcaAsistencia('SALIDA')" style="flex:1; padding:15px; background:#ef4444; color:white; font-weight:bold; font-size:1.1rem; border:none; border-radius:8px; cursor:pointer; display:none; box-shadow:0 4px 6px rgba(239,68,68,0.3);">🔴 SALIDA</button>
                </div>
            </div>
        </div>`;
        document.body.insertAdjacentHTML('beforeend', htmlModal);
    }
};

window.abrirRelojChecadorUI = function() {
    window.inyectarModalChecadorSiNoExiste();

    const modal = document.getElementById('modal-reloj-checador-pantalla');
    const select = document.getElementById('checador-select-usuario');
    const errorEl = document.getElementById('checador-mensaje-error');
    const pinEl = document.getElementById('checador-pin-display');
    
    if(!modal) return;
    if(errorEl) errorEl.innerText = "";
    if(pinEl) pinEl.value = "";

    if (select && window.dbUsuariosSistema) {
        select.innerHTML = window.dbUsuariosSistema.map(u => `<option value="${u.nombre}">${u.nombre} (${(u.rol||'mesero').toUpperCase()})</option>`).join('');
        select.onchange = window.evaluarEstadoBotonesChecador; 
    }

    modal.style.display = 'flex';
    modal.classList.remove('oculto');
    
    setTimeout(() => { window.evaluarEstadoBotonesChecador(); }, 50);

    const video = document.getElementById('checador-video-feed');
    if (video) {
        navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: "user" } })
            .then(stream => {
                window.streamChecador = stream;
                video.srcObject = stream;
            })
            .catch(err => {
                console.error("Error activando cámara frontal:", err);
                if(errorEl) errorEl.innerText = "⚠️ Error: Se requiere cámara web para auditar marcas.";
            });
    }
};

window.cerrarRelojChecadorUI = function() {
    const modal = document.getElementById('modal-reloj-checador-pantalla');
    if (modal) {
        modal.style.display = 'none';
        modal.classList.add('oculto');
    }
    if (window.streamChecador) {
        window.streamChecador.getTracks().forEach(track => track.stop());
        window.streamChecador = null;
    }
};

window.teclearPinChecador = function(accion) {
    const display = document.getElementById('checador-pin-display');
    const err = document.getElementById('checador-mensaje-error');
    if (!display) return;
    if (err) err.innerText = "";

    if (accion === 'limpiar') { display.value = ""; } 
    else if (accion === 'borrar') { display.value = display.value.slice(0, -1); } 
    else { if (display.value.length < 6) display.value += accion; }
};

window.procesarMarcaAsistencia = function(tipoMarca) {
    const nombreUsuario = document.getElementById('checador-select-usuario').value;
    const pinIngresado = document.getElementById('checador-pin-display').value;
    const errorEl = document.getElementById('checador-mensaje-error');

    const usuarioValidado = window.dbUsuariosSistema.find(u => u.nombre === nombreUsuario && String(u.pin) === String(pinIngresado));
    if (!usuarioValidado) {
        if(errorEl) errorEl.innerText = "❌ PIN INCORRECTO. Intente de nuevo.";
        document.getElementById('checador-pin-display').value = "";
        return;
    }

    let fotoBase64 = "";
    const video = document.getElementById('checador-video-feed');
    const canvas = document.getElementById('checador-canvas-snapshot');
    if (video && canvas) {
        const ctx = canvas.getContext('2d');
        ctx.save();
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        ctx.restore();
        fotoBase64 = canvas.toDataURL('image/jpeg', 0.6);
    }

    if (window.configuracionSistema && window.configuracionSistema.bloquearRed && window.configuracionSistema.ipRestaurante) {
        if(errorEl) errorEl.innerText = "📡 Verificando conexión a la red local...";
        fetch('https://api.ipify.org?format=json')
            .then(res => res.json())
            .then(data => {
                if (data.ip !== window.configuracionSistema.ipRestaurante) {
                    if(errorEl) errorEl.innerText = "❌ CANDADO DE RED: No estás conectado al Wi-Fi del restaurante.";
                    document.getElementById('checador-pin-display').value = "";
                } else {
                    window.ejecutarSubidaMarcaAsistencia(tipoMarca, nombreUsuario, fotoBase64);
                }
            })
            .catch(() => {
                if(errorEl) errorEl.innerText = "❌ Error de red al validar tu ubicación geográfica.";
            });
    } else {
        window.ejecutarSubidaMarcaAsistencia(tipoMarca, nombreUsuario, fotoBase64);
    }
};

window.ejecutarSubidaMarcaAsistencia = function(tipoMarca, nombreUsuario, fotoBase64) {
    const ahora = new Date();
    const fechaID = ahora.toLocaleDateString('en-CA'); 
    const horaID = ahora.toLocaleTimeString('es-CR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const idMarca = 'marca_' + ahora.getTime();

    const registroMarca = {
        id: idMarca, colaborador: nombreUsuario, tipo: tipoMarca, fechaStr: fechaID, horaStr: horaID,
        timestamp: ahora.getTime(), fotoAuditoria: fotoBase64, procesada: false, autor: window.cajeroActual || 'Reloj Fijo'
    };

    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("asistencia_historico").doc(idMarca).set(registroMarca)
            .then(() => {
                alert(`✅ MARCA DE ${tipoMarca} REGISTRADA\n\nEmpleado: ${nombreUsuario}\nHora: ${horaID}`);
                window.cerrarRelojChecadorUI();
            })
            .catch(err => {
                console.error("Error subiendo marca:", err);
                alert("❌ Error de red: No se pudo subir tu marca.");
            });
    } else {
        window.dbAsistenciaLocal.push(registroMarca);
        localStorage.setItem('dbAsistenciaLocal', JSON.stringify(window.dbAsistenciaLocal));
        alert(`✅ Registrado localmente (Modo Offline)`);
        window.cerrarRelojChecadorUI();
    }
};

// ==========================================
// 20-C. MÓDULO RRHH: CÁLCULO, AUTO-REDUCCIÓN Y DÍAS LIBRES
// ==========================================

// 🚀 FASE 3: LÓGICA DE BOTONES RÁPIDOS (Esta Semana, Semana Pasada, Este Mes)
window.setRangoFechasRRHH = function(tipo) {
    const fDesde = document.getElementById('rrhh-fecha-desde');
    const fHasta = document.getElementById('rrhh-fecha-hasta');
    if(!fDesde || !fHasta) return;

    let hoy = new Date();
    const formatF = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

    if (tipo === 'ESTA_SEMANA') {
        let dia = hoy.getDay(); 
        let domingo = new Date(hoy); domingo.setDate(hoy.getDate() - dia);
        let sabado = new Date(domingo); sabado.setDate(domingo.getDate() + 6);
        fDesde.value = formatF(domingo); fHasta.value = formatF(sabado);
    } 
    else if (tipo === 'SEMANA_PASADA') {
        let dia = hoy.getDay();
        let domingo = new Date(hoy); domingo.setDate(hoy.getDate() - dia - 7);
        let sabado = new Date(domingo); sabado.setDate(domingo.getDate() + 6);
        fDesde.value = formatF(domingo); fHasta.value = formatF(sabado);
    }
    else if (tipo === 'ESTE_MES') {
        let primero = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
        let ultimo = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0);
        fDesde.value = formatF(primero); fHasta.value = formatF(ultimo);
    }
    window.calcularPlanillaDashboard();
};

window.resetearFiltroFechasRRHH = function() {
    const fDesde = document.getElementById('rrhh-fecha-desde');
    const fHasta = document.getElementById('rrhh-fecha-hasta');
    // Por defecto arranca en "ESTA SEMANA" (Domingo a Sábado)
    if (fDesde && (!fDesde.value || !fHasta.value)) {
        let hoy = new Date(); let dia = hoy.getDay(); 
        let domingo = new Date(hoy); domingo.setDate(hoy.getDate() - dia);
        let sabado = new Date(domingo); sabado.setDate(domingo.getDate() + 6);
        const formatF = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
        fDesde.value = formatF(domingo); fHasta.value = formatF(sabado);
    }
    window.calcularPlanillaDashboard();
};

window.obtenerDeudaEmpleado = function(nombreEmpleado) {
    let deuda = 0;
    let nomBuscado = window.normalizarNombrePersonal(nombreEmpleado);
    
    // Busca en el directorio exacto del Módulo 9
    if (typeof window.dbClientesCredito !== 'undefined') {
        let cli = window.dbClientesCredito.find(c => window.normalizarNombrePersonal(c.nombre) === nomBuscado);
        if (cli && cli.historial) {
            let cargos = 0; let abonos = 0;
            cli.historial.forEach(mov => {
                if (mov.tipo === 'cargo') cargos += parseFloat(mov.monto || 0);
                if (mov.tipo === 'abono') abonos += parseFloat(mov.monto || 0);
            });
            deuda += (cargos - abonos);
        }
    }

    if (typeof window.dbFacturacion !== 'undefined') {
        let facturas = window.dbFacturacion.filter(f => f.metodoPago === 'credito' && f.estado !== 'pagado' && window.normalizarNombrePersonal(f.cliente) === nomBuscado);
        facturas.forEach(f => { deuda += parseFloat(f.saldo || f.total || 0); });
    }

    return isNaN(deuda) || deuda < 0 ? 0 : deuda;
};

window.actualizarSelectManualTipos = function() {
    const select = document.getElementById('manual-rrhh-tipo');
    if (select && select.options.length <= 2) {
        select.innerHTML = `
            <option value="ENTRADA">🟢 ENTRADA</option>
            <option value="SALIDA">🔴 SALIDA</option>
            <option value="VACACIONES">🏖️ VACACIONES (8h)</option>
            <option value="INCAPACIDAD">🏥 INCAPACIDAD (4h CCSS)</option>
            <option value="PERMISO">🛑 PERMISO SIN GOCE (0h)</option>
            <option value="AUSENCIA">❌ AUSENCIA INJUSTIFICADA (0h)</option>
            <option value="LIBRE">🆓 DÍA LIBRE (0h)</option>`;
        select.onchange = function() {
            const cont = document.getElementById('contenedor-tiempo-manual');
            if(cont) cont.style.display = ['ENTRADA', 'SALIDA'].includes(this.value) ? 'flex' : 'none';
        };
        const inputsDiv = select.parentElement.querySelector('div[style*="border-radius:8px"]');
        if (inputsDiv) inputsDiv.id = 'contenedor-tiempo-manual';
    }
};

window.calcularPlanillaDashboard = async function() {
    window.actualizarSelectManualTipos();
    const tbody = document.getElementById('tbody-planilla-calculada');
    const panelDesglose = document.getElementById('rrhh-desglose-10-porciento');
    const pozoDisplay = document.getElementById('rrhh-pozo-propinas-display');
    const divExcel = document.getElementById('contenedor-tabla-excel-dias');
    if (!tbody || !divExcel) return;

    // Indicador visual mientras Firebase descarga las ventas
    tbody.innerHTML = "<tr><td colspan='8' style='text-align:center; padding:20px;'><h3 style='color:#0ea5e9;'>⏳ Consultando ventas en la nube...</h3></td></tr>"; 
    divExcel.innerHTML = "";

    const filtroGlobal = document.getElementById('filtro-global-empleado');
    if (filtroGlobal && filtroGlobal.options.length <= 0 && window.dbUsuariosSistema) {
        let optionsHtml = '<option value="TODOS">👥 VISTA GLOBAL (TODOS)</option>';
        window.dbUsuariosSistema.forEach(u => { optionsHtml += `<option value="${u.nombre}">👤 ${u.nombre} (${u.rol.toUpperCase()})</option>`; });
        filtroGlobal.innerHTML = optionsHtml;
    }
    let empFiltrado = filtroGlobal ? filtroGlobal.value : 'TODOS';

    const selectManual = document.getElementById('manual-rrhh-usuario');
    if (selectManual) {
        if (empFiltrado !== 'TODOS') { selectManual.value = empFiltrado; selectManual.disabled = true; selectManual.style.background = "#e2e8f0"; } 
        else { selectManual.disabled = false; selectManual.style.background = "white"; }
    }

    const fDesde = document.getElementById('rrhh-fecha-desde').value;
    const fHasta = document.getElementById('rrhh-fecha-hasta').value;
    
    let fDesdeObj = fDesde ? new Date(fDesde + "T12:00:00") : new Date(); 
    let fHastaObj = fHasta ? new Date(fHasta + "T12:00:00") : new Date();

    let marcasCronologicas = [...window.dbAsistenciaLocal].sort((a,b) => a.timestamp - b.timestamp);
    
    let mapaPersonal = {}; 
    window.dbUsuariosSistema.forEach(u => {
        let rPuro = u.rol ? u.rol.toLowerCase() : 'mesero';
        mapaPersonal[u.nombre] = { nombre: u.nombre, rol: (rPuro === 'empleado' ? 'mesero' : rPuro), salarioHora: parseFloat(u.salarioHora)||0, horasReg: 0, horasExt: 0, propinasNeta: 0, propinasGeneradas: 0, deducciones: 0, lineasDias: [], pendientesDePago: false };
    });

    let usuariosAgrupados = {};
    marcasCronologicas.forEach(m => {
        let empNormalizado = window.normalizarNombrePersonal(m.colaborador);
        if(!usuariosAgrupados[empNormalizado]) usuariosAgrupados[empNormalizado] = [];
        usuariosAgrupados[empNormalizado].push(m);
    });

    let turnosDeCocinaActivos = [];

    // 1. PROCESAR MARCAS REALES
    for (let emp in usuariosAgrupados) {
        if (!mapaPersonal[emp]) mapaPersonal[emp] = { nombre: emp, rol: 'mesero', salarioHora: 0, horasReg: 0, horasExt: 0, propinasNeta: 0, propinasGeneradas: 0, deducciones: 0, lineasDias: [], pendientesDePago: false };
        let marcas = usuariosAgrupados[emp]; let i = 0;
        
        while(i < marcas.length) {
            let m = marcas[i]; let dEntrada = new Date(m.timestamp);
            let fLimiteDesde = new Date(fDesdeObj); fLimiteDesde.setHours(0,0,0,0);
            let fLimiteHasta = new Date(fHastaObj); fLimiteHasta.setHours(23,59,59,999);
            
            if (dEntrada >= fLimiteDesde && dEntrada <= fLimiteHasta) {
                if (['VACACIONES', 'INCAPACIDAD', 'PERMISO', 'AUSENCIA', 'LIBRE'].includes(m.tipo)) {
                    let hReg = 0; let txtSalida = ''; let txtEntrada = '---';
                    if(m.tipo === 'VACACIONES') { hReg = 8; txtSalida = '<span style="color:#10b981;font-weight:bold;">🏖️ Vacaciones Gozadas</span>'; }
                    if(m.tipo === 'INCAPACIDAD') { hReg = 4; txtSalida = '<span style="color:#3b82f6;font-weight:bold;">🏥 Incapacidad (Ley)</span>'; }
                    if(m.tipo === 'PERMISO') { txtSalida = '<span style="color:#f59e0b;font-weight:bold;">🛑 Permiso Sin Goce</span>'; }
                    if(m.tipo === 'AUSENCIA') { txtSalida = '<span style="color:#ef4444;font-weight:bold;">❌ Ausencia Injustificada</span>'; }
                    if(m.tipo === 'LIBRE') { txtSalida = '<span style="color:#64748b;font-weight:bold;">🆓 Día Libre</span>'; }

                    let estaPagado = m.pagado === true; if (!estaPagado) mapaPersonal[emp].pendientesDePago = true;
                    mapaPersonal[emp].horasReg += hReg;

                    mapaPersonal[emp].lineasDias.push({
                        idMarca: m.id, fecha: m.fechaStr, entrada: txtEntrada, salida: txtSalida,
                        reg: hReg, extOrig: 0, extFin: 0, key: `${emp}_${m.fechaStr}_${m.id}`,
                        foto: "", tardia: false, pagado: estaPagado, tipoEspecial: m.tipo
                    });
                } 
                else if (m.tipo === 'ENTRADA') {
                    let entrada = m; let salida = null;
                    if (i+1 < marcas.length && marcas[i+1].tipo === 'SALIDA') { salida = marcas[i+1]; i++; }
                    
                    let entradaOperativa = window.obtenerFechaOperativa(entrada.timestamp);
                    let hoyOperativo = window.obtenerFechaOperativa(new Date().getTime());
                    let hReg = 0, hExt = 0; let textoSalidaTabla = '---';

                    let dEnt = new Date(entrada.timestamp); let mEntOriginal = dEnt.getMinutes(); let esTardia = false;
                    if (mEntOriginal >= 40) { dEnt.setHours(dEnt.getHours() + 1, 0, 0, 0); } else if (mEntOriginal > 0) { esTardia = true; }
                    let tsEntradaCalc = dEnt.getTime();
                    let horaEntradaAjustadaStr = dEnt.toLocaleTimeString('es-CR', { hour: '2-digit', minute: '2-digit' });
                    let textoEntradaTabla = entrada.horaStr;
                    
                    if (entrada.horaStr !== horaEntradaAjustadaStr && mEntOriginal >= 40) { textoEntradaTabla = `<div style="text-decoration:line-through; color:#94a3b8; font-size:0.75rem;">${entrada.horaStr}</div><div style="color:#10b981; font-weight:900;">${horaEntradaAjustadaStr}</div>`; }

                    if (salida) {
                        let dSal = new Date(salida.timestamp); let mSal = dSal.getMinutes();
                        if (mSal >= 45) { dSal.setHours(dSal.getHours() + 1, 0, 0, 0); } else { dSal.setMinutes(0, 0, 0); }
                        
                        let tsSalidaCalc = dSal.getTime();
                        let horaSalidaAjustadaStr = dSal.toLocaleTimeString('es-CR', { hour: '2-digit', minute: '2-digit' });
                        
                        if (salida.horaStr !== horaSalidaAjustadaStr) { textoSalidaTabla = `<div style="text-decoration:line-through; color:#94a3b8; font-size:0.75rem;">${salida.horaStr}</div><div style="color:${mSal>=45 ? '#10b981' : '#ef4444'}; font-weight:900;">${horaSalidaAjustadaStr}</div>`; } 
                        else { textoSalidaTabla = `<div>${salida.horaStr}</div>`; }

                        let horasTrabajadas = (tsSalidaCalc - tsEntradaCalc) / 3600000;
                        if (horasTrabajadas < 0) horasTrabajadas = 0; 
                        if (horasTrabajadas > 8) { hReg = 8; hExt = horasTrabajadas - 8; } else { hReg = horasTrabajadas; }
                    } else {
                        if (hoyOperativo > entradaOperativa) { hReg = 8; hExt = 0; textoSalidaTabla = '<div style="color:#f59e0b; font-weight:bold;">⚠️ Olvido (8h auto)</div>'; } 
                        else { textoSalidaTabla = '<div style="color:#10b981; font-weight:bold;">🟢 En Turno...</div>'; }
                    }
                    
                    let fechaKey = `${emp}_${entrada.fechaStr}`;
                    let hExtFinal = window.ajustesHorasExtrasPorDia[fechaKey] !== undefined ? window.ajustesHorasExtrasPorDia[fechaKey] : hExt;
                    
                    mapaPersonal[emp].horasReg += hReg; mapaPersonal[emp].horasExt += hExtFinal;
                    let estaPagado = entrada.pagado === true; if (!estaPagado) mapaPersonal[emp].pendientesDePago = true;
                    
                    mapaPersonal[emp].lineasDias.push({
                        idMarca: entrada.id, fecha: entrada.fechaStr, entrada: textoEntradaTabla, salida: textoSalidaTabla,
                        reg: hReg, extOrig: hExt, extFin: hExtFinal, key: fechaKey, foto: entrada.fotoAuditoria, tardia: esTardia, pagado: estaPagado
                    });
                    // 🚀 Capturamos los turnos de cocina para la regla del 10%
                    if (mapaPersonal[emp].rol === 'cocina') turnosDeCocinaActivos.push({ colaborador: emp, entrada: entrada.timestamp, salida: salida ? salida.timestamp : new Date(entradaOperativa + "T05:59:00").getTime() + 86400000 });
                }
            }
            i++;
        }
    }

    // 2. INYECTOR AUTOMÁTICO DE DÍAS LIBRES
    const formatterFecha = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' });
    for (let emp in mapaPersonal) {
        let p = mapaPersonal[emp];
        if(p.horasReg > 0 || window.dbUsuariosSistema.some(u=>u.nombre===emp)) {
            let fechaIteradora = new Date(fDesdeObj.getTime());
            let limiteFinal = new Date(fHastaObj.getTime());
            
            while(fechaIteradora <= limiteFinal) {
                let fStr = formatterFecha.format(fechaIteradora);
                let existeEseDia = p.lineasDias.some(d => d.fecha === fStr);
                if(!existeEseDia) {
                    p.lineasDias.push({
                        idMarca: 'auto_libre_' + fStr, fecha: fStr, entrada: '---',
                        salida: '<span style="color:#64748b;font-weight:bold;">🆓 Día Libre (Auto)</span>',
                        reg: 0, extOrig: 0, extFin: 0, key: `${emp}_${fStr}_auto`, foto: "",
                        tardia: false, pagado: true, tipoEspecial: 'LIBRE_AUTO' 
                    });
                }
                fechaIteradora.setDate(fechaIteradora.getDate() + 1);
            }
            p.lineasDias.sort((a, b) => new Date(a.fecha + "T12:00:00") - new Date(b.fecha + "T12:00:00"));
        }
    }

    // 🚀 3. CÁLCULO DE PROPINAS DEL 10% DIRECTO DE FIRESTORE (REGLAS 4 Y 5)
    let pozoTotalPeriodo = 0;
    let ventasFirebase = [];
    
    try {
        if (typeof window.dbNube !== 'undefined') {
            const snapshotVentas = await window.dbNube.collection("ventas_historico")
                .where("fechaOperativa", ">=", fDesde)
                .where("fechaOperativa", "<=", fHasta)
                .get();
            snapshotVentas.forEach(doc => ventasFirebase.push(doc.data()));
        } else {
            ventasFirebase = window.ventasDelDia; // Fallback
        }
    } catch (e) {
        console.error("Error consultando ventas en Firestore:", e);
        ventasFirebase = window.ventasDelDia; // Fallback en caso de desconexión
    }

    ventasFirebase.forEach(venta => {
        if(!venta.fecha) return; 
        let tVenta = window.parseFechaCR(venta.fecha).getTime();
        
        let subtotalFila = venta.articulos ? venta.articulos.reduce((s, a) => s + (a.precioTotal || 0), 0) : venta.total;
        let servFila = venta.total - subtotalFila;
        
        if (servFila > 1 && venta.articulos) {
            venta.articulos.forEach(art => {
                let catPlato = String(art.categoria || window.catalogoMenu.find(p => p.nombre === art.nombre)?.categoria || '').toLowerCase();
                let propinaNeta = (art.precioTotal * 0.10) * 0.95; // Descuento de tarjeta 5%
                
                if (propinaNeta > 0) {
                    let meseroAct = window.normalizarNombrePersonal(art.mesero || venta.cajero || 'Mesero General');
                    if (!mapaPersonal[meseroAct]) mapaPersonal[meseroAct] = { nombre: meseroAct, rol: 'mesero', salarioHora: 0, horasReg: 0, horasExt: 0, propinasNeta: 0, propinasGeneradas: 0, deducciones: 0, lineasDias: [], pendientesDePago: false };
                    
                    mapaPersonal[meseroAct].propinasGeneradas += propinaNeta;
                    
                    // 🚀 REGLA 4: BEBIDAS: 100% exclusivo para el mesero
                    if (/bebida|licor|cerveza|refresco|jugo|batido|coctel|vino|smoothie/i.test(catPlato)) { 
                        mapaPersonal[meseroAct].propinasNeta += propinaNeta; 
                    } 
                    // 🚀 REGLA 5: COMIDA: División equitativa (1 parte mesero, 1 parte cada cocinero activo en ESE milisegundo)
                    else {
                        let cocinaEnTurno = turnosDeCocinaActivos.filter(t => t.entrada <= tVenta && t.salida >= tVenta).map(t => t.colaborador);
                        cocinaEnTurno = [...new Set(cocinaEnTurno)]; // Evitar que alguien cuente doble si marcó 2 veces
                        
                        let porcion = propinaNeta / (1 + cocinaEnTurno.length);
                        mapaPersonal[meseroAct].propinasNeta += porcion;
                        
                        cocinaEnTurno.forEach(c => {
                            if (!mapaPersonal[c]) mapaPersonal[c] = { nombre: c, rol: 'cocina', salarioHora: 0, horasReg: 0, horasExt: 0, propinasNeta: 0, propinasGeneradas: 0, deducciones: 0, lineasDias: [], pendientesDePago: false };
                            mapaPersonal[c].propinasNeta += porcion;
                        });
                    }
                }
            });
        }
    });

    // 4. PREPARACIÓN DE TABLAS UI
    let personalOperativo = []; let personalAdministrativo = []; let propinasTotalesSumadas = 0;
    for (let emp in mapaPersonal) {
        let p = mapaPersonal[emp]; p.deducciones = window.obtenerDeudaEmpleado(p.nombre);
        propinasTotalesSumadas += p.propinasNeta;
        if (p.horasReg > 0 || p.horasExt > 0 || p.propinasNeta > 0 || p.propinasGeneradas > 0 || window.dbUsuariosSistema.some(u => u.nombre === emp)) {
            if (p.rol === 'manager' || p.rol === 'caja') personalAdministrativo.push(p); else personalOperativo.push(p);
        }
    }
    
    window.ultimaPlanillaCalculada = mapaPersonal; 
    if (pozoDisplay) pozoDisplay.innerText = `₡${propinasTotalesSumadas.toFixed(0)}`;

    let htmlDesglose = '';
    const renderFila = (p, esAdmin) => {
        let salarioBaseTotal = (p.horasReg * p.salarioHora) + (p.horasExt * (p.salarioHora * 1.5));
        let pagoFinalSuma = salarioBaseTotal + p.propinasNeta - p.deducciones;
        if (pagoFinalSuma < 0) pagoFinalSuma = 0; 

        if (p.propinasNeta > 0 || p.propinasGeneradas > 0) {
            htmlDesglose += `
                <div style="display:flex; flex-direction:column; padding:6px 0; border-bottom:1px dashed #e2e8f0;">
                    <span style="font-size:0.95rem; color:#334155; font-weight:bold;">🧑‍🍳 ${p.nombre} (${p.rol.toUpperCase()})</span>
                    <div style="display:flex; justify-content:space-between; font-size:0.85rem; color:#64748b;">
                        <span>Mesa: ₡${p.propinasGeneradas.toFixed(0)}</span>
                        <strong style="color:#10b981;">Gana Neto: ₡${p.propinasNeta.toFixed(0)}</strong>
                    </div>
                </div>`;
        }

        let estadoPagoHTML = '';
        if (p.lineasDias.length > 0 || p.propinasNeta > 0) {
            if (!p.pendientesDePago && p.lineasDias.length > 0 && p.lineasDias.some(d=> d.tipoEspecial !== 'LIBRE_AUTO')) {
                estadoPagoHTML = `<div style="margin-top:5px;"><span style="background:#10b981; color:white; padding:3px 8px; border-radius:12px; font-size:0.7rem; font-weight:bold;">✅ PAGADO</span></div>`;
            } else if (p.pendientesDePago) {
                estadoPagoHTML = `<div style="margin-top:5px;"><button type="button" onclick="window.liquidarSemanaEmpleado('${p.nombre}')" style="background:linear-gradient(135deg, #10b981, #059669); color:white; border:none; border-radius:6px; padding:4px 10px; cursor:pointer; font-size:0.8rem; font-weight:bold; box-shadow:0 2px 4px rgba(0,0,0,0.1);">💰 Liquidar</button></div>`;
            }
        }

        let estiloFila = esAdmin ? "background:#f8fafc; opacity:0.85;" : "";
        return `
            <tr style="border-bottom:1px solid #e2e8f0; ${estiloFila}">
                <td style="padding:12px; font-weight:bold; color:#1e293b;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        <button type="button" onclick="window.imprimirReciboPago('${p.nombre}')" style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:6px 10px; cursor:pointer; font-size:1.1rem; box-shadow:0 2px 4px rgba(0,0,0,0.05);" title="Imprimir Comprobante">🖨️</button>
                        <div>🧑‍🍳 ${p.nombre} <br><small style="color:#64748b;">(${p.rol})</small>${estadoPagoHTML}</div>
                    </div>
                </td>
                <td style="padding:12px; text-align:center; font-weight:500;">${window.formatearHorasMinutos(p.horasReg)}</td>
                <td style="padding:12px; text-align:center; font-weight:bold; color:#ef4444;">${window.formatearHorasMinutos(p.horasExt)}</td>
                <td style="padding:12px; text-align:right; font-weight:bold; color:#475569;">₡${salarioBaseTotal.toFixed(0)}</td>
                <td style="padding:12px; text-align:right; color:#3b82f6; font-weight:bold;">₡${p.propinasGeneradas.toFixed(0)}</td>
                <td style="padding:12px; text-align:right; color:#10b981; font-weight:900;">₡${p.propinasNeta.toFixed(0)}</td>
                <td style="padding:12px; text-align:right; color:#ef4444; font-weight:900;">- ₡${p.deducciones.toFixed(0)}</td>
                <td style="padding:12px; text-align:right; font-weight:900; color:var(--color-primario); background:#f0fdf4;">₡${pagoFinalSuma.toFixed(0)}</td>
            </tr>`;
    };

    tbody.innerHTML = "";
    personalOperativo.forEach(p => { if (empFiltrado === 'TODOS' || p.nombre === empFiltrado) tbody.innerHTML += renderFila(p, false); });
    let adminMostrados = 0; let htmlAdmin = "";
    personalAdministrativo.forEach(p => { if (empFiltrado === 'TODOS' || p.nombre === empFiltrado) { htmlAdmin += renderFila(p, true); adminMostrados++; } });

    if (adminMostrados > 0) {
        document.querySelector('#tbody-planilla-calculada').parentNode.querySelector('thead tr').innerHTML = `
            <th style="padding:10px;">Colaborador</th><th style="padding:10px; text-align:center;">Horas Reg.</th><th style="padding:10px; text-align:center;">Horas Ext.</th><th style="padding:10px; text-align:right;">Salario Base</th><th style="padding:10px; text-align:right;">10% Generó</th><th style="padding:10px; text-align:right;">10% Gana</th><th style="padding:10px; text-align:right; color:#ef4444;">Créditos</th><th style="padding:10px; text-align:right; font-weight:bold; color:var(--color-primario);">Total Pagar</th>`;
        tbody.innerHTML += `<tr><td colspan="8" style="text-align:center; background:#cbd5e1; color:#475569; font-weight:bold; font-size:0.8rem; padding:4px;">PERSONAL ADMINISTRATIVO</td></tr>` + htmlAdmin;
    }

    if (panelDesglose) panelDesglose.innerHTML = htmlDesglose || '<i style="color:#94a3b8;">Sin movimientos.</i>';

    if (empFiltrado === 'TODOS' || !mapaPersonal[empFiltrado]) {
        divExcel.innerHTML = `<p style="text-align:center; color:#64748b; padding:20px; font-style:italic;">⚠️ Seleccione un colaborador en el "Modo de Vista" arriba para desplegar su Excel diario.</p>`;
    } else {
        let elegido = mapaPersonal[empFiltrado];
        if (elegido.lineasDias.length === 0) { divExcel.innerHTML = `<p style="text-align:center; color:#ef4444; padding:20px; font-weight:bold;">❌ Este empleado no registra marcas en las fechas seleccionadas.</p>`; } 
        else {
            let filasExcel = elegido.lineasDias.map(d => {
                let esEspecial = d.tipoEspecial !== undefined;
                let actionOnClickExtra = d.pagado ? `alert('🔒 Marca liquidada.');` : (esEspecial ? `alert('No aplica hora extra en días especiales');` : `window.ajustarHorasExtrasDiaEspecifico('${empFiltrado}', '${d.key}', ${d.extOrig})`);
                
                let actionOnClickBorrar = d.tipoEspecial === 'LIBRE_AUTO' ? `alert('El Día Libre se rellena automáticamente. Si hubo ausencia, inyéctala manualmente arriba.')` : (d.pagado ? `alert('🔒 No se puede borrar una marca pagada.');` : `window.eliminarMarcaAsistencia('${d.idMarca}')`);
                
                let badgeCambio = d.extOrig !== d.extFin ? `<span style="font-size:0.7rem; color:#f59e0b; display:block;">(Modificado)</span>` : '';
                let miniSelfie = d.foto ? `<img src="${d.foto}" style="width:40px; height:40px; object-fit:cover; border-radius:6px; border:1px solid #cbd5e1;">` : '<span style="font-size:0.75rem; color:#94a3b8;">Manual / Auto</span>';
                let estiloFila = d.salida.includes('Olvido') ? "background:#fffbeb; border-left:4px solid #f59e0b;" : (d.pagado && !d.tipoEspecial ? "background:#f8fafc; opacity:0.8;" : "background:white;");
                let tardiaSpan = (d.tardia && d.reg < 8 && !esEspecial) ? `<span style="color:#ef4444; font-size:0.75rem; font-weight:bold; display:block; margin-top:3px;">Llegada tardía</span>` : '';
                let candadoHTML = d.pagado && d.tipoEspecial !== 'LIBRE_AUTO' ? `<span title="Liquidado y Pagado" style="margin-left:5px;">🔒</span>` : '';

                return `
                    <tr style="border-bottom:1px solid #cbd5e1; ${estiloFila}">
                        <td style="padding:10px; font-weight:bold; color:#334155;">${d.fecha} ${candadoHTML}</td>
                        <td style="padding:10px; text-align:center;">${miniSelfie}</td>
                        <td style="padding:10px; text-align:center;">${d.entrada}</td>
                        <td style="padding:10px; text-align:center;">${d.salida}</td>
                        <td style="padding:10px; text-align:center; font-weight:500;">${window.formatearHorasMinutos(d.reg)} ${tardiaSpan}</td>
                        <td style="padding:10px; text-align:center; font-weight:900; color:#ef4444; background:#fff1f2; cursor:pointer; border:1px dashed #f43f5e;" onclick="${actionOnClickExtra}">
                            <span style="border-bottom:1px dotted #ef4444;">${window.formatearHorasMinutos(d.extFin)} ${esEspecial ? '' : '✏️'}</span>
                            ${badgeCambio}
                        </td>
                        <td style="padding:10px; text-align:center;">
                            <button type="button" onclick="${actionOnClickBorrar}" style="background:none; border:none; cursor:pointer; font-size:1.1rem; opacity:${(d.pagado || d.tipoEspecial === 'LIBRE_AUTO') ? '0.3' : '1'};">🗑️</button>
                        </td>
                    </tr>`;
            }).join('');

            divExcel.innerHTML = `<table style="width:100%; border-collapse:collapse; border:2px solid #cbd5e1; font-size:0.9rem;">
                    <thead><tr style="background:#e2e8f0; color:#1e293b; border-bottom:2px solid #cbd5e1; font-weight:bold;">
                        <th style="padding:10px;">Fecha del Turno</th><th style="padding:10px; text-align:center;">Auditoría</th><th style="padding:10px; text-align:center;">Hora Entrada</th><th style="padding:10px; text-align:center;">Hora Salida</th><th style="padding:10px; text-align:center;">Horas Regulares</th><th style="padding:10px; text-align:center; background:#ffe4e6; color:#991b1b;">Horas Extras (Clic ✏️)</th><th style="padding:10px; text-align:center;">Acción</th>
                    </tr></thead><tbody>${filasExcel}</tbody></table>`;
        }
    }
    if (typeof window.renderizarListaUsuariosAdmin === 'function') window.renderizarListaUsuariosAdmin();
};

// ==========================================
// 20-D. MÓDULO RRHH: LIQUIDACIÓN, PDF Y CONTROL MANUAL
// ==========================================

window.liquidarSemanaEmpleado = function(nombreEmpleado) {
    if (!window.ultimaPlanillaCalculada || !window.ultimaPlanillaCalculada[nombreEmpleado]) return;
    const p = window.ultimaPlanillaCalculada[nombreEmpleado];
    let pagoFinalSuma = (p.horasReg * p.salarioHora) + (p.horasExt * (p.salarioHora * 1.5)) + p.propinasNeta - p.deducciones;
    if (pagoFinalSuma < 0) pagoFinalSuma = 0;

    let mensaje = `⚠️ ATENCIÓN: LIQUIDACIÓN DE PLANILLA\n\n¿Estás seguro de liquidar y cerrar la semana para ${p.nombre}?\n\nTotal a Pagar: ₡${pagoFinalSuma.toFixed(0)}\n\n1. 🔒 Se bloquearán las horas.\n2. 💰 Se saldarán deudas de créditos.`;
    if (!confirm(mensaje)) return;

    let idsMarcas = p.lineasDias.map(d => d.idMarca);
    window.dbAsistenciaLocal.forEach(m => { if (idsMarcas.includes(m.id)) m.pagado = true; });
    localStorage.setItem('dbAsistenciaLocal', JSON.stringify(window.dbAsistenciaLocal));

    if (typeof window.dbNube !== 'undefined') {
        const batch = window.dbNube.batch();
        idsMarcas.forEach(id => {
            // Ignoramos los días libres generados automáticamente para no ensuciar la nube
            if(!id.includes('auto_libre_')) {
                let ref = window.dbNube.collection("asistencia_historico").doc(id);
                batch.update(ref, { pagado: true });
            }
        });
        batch.commit().catch(e => console.error("Error bloqueando en nube", e));
    }

    if (p.deducciones > 0) window.abonarDeudaCréditoDesdePlanilla(p.nombre, p.deducciones);
    
    window.imprimirReciboPago(nombreEmpleado);
    if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Semana Liquidada");
    window.calcularPlanillaDashboard();
};

window.abonarDeudaCréditoDesdePlanilla = function(nombreEmpleado, monto) {
    let nomBuscado = window.normalizarNombrePersonal(nombreEmpleado).toLowerCase().trim();
    const fechaHora = new Date().toLocaleString('es-CR');
    
    // 🚀 ACTUALIZACIÓN: Procesamiento exacto sobre el directorio de créditos
    if (typeof window.dbClientesCredito !== 'undefined') {
        let cli = window.dbClientesCredito.find(c => {
            let nameNormalizado = window.normalizarNombrePersonal(c.nombre).toLowerCase().trim();
            return nameNormalizado === nomBuscado || c.nombre.toLowerCase().trim() === nombreEmpleado.toLowerCase().trim();
        });

        if (cli) {
            if (!cli.historial) cli.historial = [];
            
            // Inyectamos el abono matemático al historial del deudor
            cli.historial.push({
                idMovimiento: 'mov_planilla_' + Date.now(),
                fecha: fechaHora,
                tipo: 'abono',
                monto: parseFloat(monto) || 0,
                detalle: 'Deducción automática por Planilla',
                usuario: 'Sistema RRHH'
            });
            
            // Guarda en LocalStorage y sube el lote unificado a estado_restaurante/creditos
            if (typeof window.guardarDBCreditos === 'function') {
                window.guardarDBCreditos();
            }
            
            console.log(`✅ Deuda de créditos para ${cli.nombre} rebajada exitosamente por un monto de ₡${monto}`);
        } else {
            console.warn("⚠️ Alerta de correspondencia: No se encontró una cuenta en el directorio de créditos para:", nombreEmpleado);
        }
    }
};

window.imprimirReciboPago = function(nombreEmpleado) {
    if (!window.ultimaPlanillaCalculada || !window.ultimaPlanillaCalculada[nombreEmpleado]) return;
    const p = window.ultimaPlanillaCalculada[nombreEmpleado];
    const fDesde = document.getElementById('rrhh-fecha-desde').value || 'Inicio';
    const fHasta = document.getElementById('rrhh-fecha-hasta').value || 'Fin';
    
    let lineasDiasHTML = p.lineasDias.map(d => {
        let tardiaHTML = (d.tardia && d.reg < 8) ? `<br><span style="color:#ef4444; font-size:11px; font-weight:bold;">(Llegada tardía)</span>` : '';
        let tipoEspecialHTML = d.tipoEspecial ? `<br><span style="color:#3b82f6; font-size:11px; font-weight:bold;">(${d.tipoEspecial === 'LIBRE_AUTO' ? 'Libre' : d.tipoEspecial})</span>` : '';
        return `<tr>
            <td style="border-bottom:1px solid #ccc; padding:6px 0;">${d.fecha} ${tipoEspecialHTML}</td>
            <td style="border-bottom:1px solid #ccc; padding:6px 0; text-align:center; line-height:1.2;">${window.formatearHorasMinutos(d.reg)} ${tardiaHTML}</td>
            <td style="border-bottom:1px solid #ccc; padding:6px 0; text-align:center;">${window.formatearHorasMinutos(d.extFin)}</td>
        </tr>`;
    }).join('');

    let pagoBaseRegulares = p.horasReg * p.salarioHora; let pagoBaseExtras = p.horasExt * (p.salarioHora * 1.5); 
    let pagoFinalSuma = pagoBaseRegulares + pagoBaseExtras; let htmlPropina = '';

    if (confirm(`💰 OPCIÓN DEL 10% (PROPINAS)\nEl sistema calculó ₡${p.propinasNeta.toFixed(2)}\n¿Deseas INCLUIR este monto en el recibo impreso?`)) {
        pagoFinalSuma += p.propinasNeta;
        htmlPropina = `<div style="display:flex; justify-content:space-between; margin-bottom:5px;"><span>10% Propina (Neto):</span><span>₡${p.propinasNeta.toFixed(2)}</span></div>`;
    }

    let htmlDeducciones = '';
    if (p.deducciones > 0) {
        pagoFinalSuma -= p.deducciones;
        htmlDeducciones = `<div style="display:flex; justify-content:space-between; margin-bottom:5px; color:#ef4444;"><span>(-) Deducción Créditos:</span><span>- ₡${p.deducciones.toFixed(2)}</span></div>`;
    }

    if (pagoFinalSuma < 0) pagoFinalSuma = 0;

    const htmlRecibo = `
        <div style="font-family:sans-serif; max-width:400px; margin:0 auto; padding:20px; color:#333;">
            <div style="text-align:center; border-bottom:2px solid #000; margin-bottom:15px; padding-bottom:10px;">
                <h2 style="margin:0;">COMPROBANTE DE PAGO</h2><p style="margin:5px 0 0 0;">${window.configuracionSistema?.nombre || 'Restaurante'}</p>
            </div>
            <div style="margin-bottom:15px;">
                <strong>Colaborador:</strong> ${p.nombre} (${p.rol.toUpperCase()})<br>
                <strong>Periodo:</strong> ${fDesde} al ${fHasta}<br>
                <strong>Salario Base:</strong> ₡${p.salarioHora}/h
            </div>
            <table style="width:100%; border-collapse:collapse; margin-bottom:15px; font-size:0.9rem;">
                <thead><tr><th style="border-bottom:2px solid #000; text-align:left; padding-bottom:4px;">Fecha</th><th style="border-bottom:2px solid #000; text-align:center;">Hrs Reg.</th><th style="border-bottom:2px solid #000; text-align:center;">Hrs Ext.</th></tr></thead>
                <tbody>${lineasDiasHTML || '<tr><td colspan="3" style="text-align:center; padding:10px;">Sin marcas</td></tr>'}</tbody>
            </table>
            <div style="border-top:2px solid #000; padding-top:10px; margin-bottom:25px;">
                <div style="display:flex; justify-content:space-between; margin-bottom:5px;"><span>Pago Horas Reg. (${window.formatearHorasMinutos(p.horasReg)}):</span><span>₡${pagoBaseRegulares.toFixed(2)}</span></div>
                <div style="display:flex; justify-content:space-between; margin-bottom:5px;"><span>Pago Horas Ext. (${window.formatearHorasMinutos(p.horasExt)}):</span><span>₡${pagoBaseExtras.toFixed(2)}</span></div>
                ${htmlPropina} ${htmlDeducciones}
                <div style="display:flex; justify-content:space-between; margin-top:10px; padding-top:10px; border-top:1px dashed #000; font-weight:900; font-size:1.3rem;"><span>TOTAL A PAGAR:</span><span>₡${pagoFinalSuma.toFixed(2)}</span></div>
            </div>
            <div style="margin-top:50px; text-align:center;">
                <div style="border-top:1px solid #000; width:80%; margin:0 auto 5px auto;"></div>
                <strong>Firma de Recibido Conforme</strong><br><span style="font-size:0.8rem;">Cédula: ______________________</span><br>
            </div>
        </div>`;

    let iframe = document.getElementById('iframe-recibo');
    if(!iframe) { iframe = document.createElement('iframe'); iframe.id = 'iframe-recibo'; iframe.style.position = 'fixed'; iframe.style.right = '0'; iframe.style.bottom = '0'; iframe.style.width = '0'; iframe.style.height = '0'; iframe.style.border = '0'; document.body.appendChild(iframe); }
    let doc = iframe.contentWindow.document; doc.open(); doc.write('<html><head><title>Recibo</title></head><body style="margin:0;">' + htmlRecibo + '</body></html>'); doc.close();
    setTimeout(() => { iframe.contentWindow.focus(); iframe.contentWindow.print(); }, 500);
};

window.ajustarHorasExtrasDiaEspecifico = function(empleado, fechaKey, horasOriginales) {
    if (window.rolActual !== 'manager') return;
    let actualValue = window.ajustesHorasExtrasPorDia[fechaKey] !== undefined ? window.ajustesHorasExtrasPorDia[fechaKey] : horasOriginales;
    let nuevoValor = prompt(`⚙️ Ajuste de Horas Extras para ${empleado}\nEscriba las horas reales en decimal:`, actualValue.toFixed(2));
    if (nuevoValor !== null && nuevoValor.trim() !== "") {
        let parsed = parseFloat(nuevoValor);
        if (!isNaN(parsed) && parsed >= 0) {
            window.ajustesHorasExtrasPorDia[fechaKey] = parsed; localStorage.setItem('ajustesHorasExtrasPorDia', JSON.stringify(window.ajustesHorasExtrasPorDia));
            window.calcularPlanillaDashboard();
        }
    }
};

window.eliminarMarcaAsistencia = function(idMarca) {
    if(!confirm("⚠️ ¿Eliminar esta marca de asistencia?")) return;
    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("asistencia_historico").doc(idMarca).delete().then(() => { if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("🗑️ Marca eliminada"); }).catch(() => alert("❌ Error."));
    }
};

window.agregarMarcaManualManager = function() {
    const usuario = document.getElementById('manual-rrhh-usuario').value;
    const tipo = document.getElementById('manual-rrhh-tipo').value;
    const fechaInput = document.getElementById('manual-rrhh-fecha').value;
    
    const esDiaCompleto = ['VACACIONES', 'INCAPACIDAD', 'PERMISO', 'AUSENCIA', 'LIBRE'].includes(tipo);
    let hh = 8; let mm = 0; let ampm = 'AM';

    if (!esDiaCompleto) {
        hh = parseInt(document.getElementById('manual-rrhh-hh').value);
        mm = parseInt(document.getElementById('manual-rrhh-mm').value);
        ampm = document.getElementById('manual-rrhh-ampm').value;
        if (isNaN(hh) || isNaN(mm) || hh < 1 || hh > 12 || mm < 0 || mm > 59) { alert("⚠️ Hora inválida."); return; }
    }

    if (!usuario || !fechaInput) { alert("⚠️ Fecha obligatoria."); return; }

    let horas24 = hh;
    if (ampm === "AM" && hh === 12) horas24 = 0; else if (ampm === "PM" && hh < 12) horas24 += 12;

    let fechaBase = new Date(fechaInput + "T00:00:00");
    if (!esDiaCompleto && horas24 >= 0 && horas24 < 6) { fechaBase.setDate(fechaBase.getDate() + 1); }
    fechaBase.setHours(horas24, mm, 0, 0);
    const timestampSimulado = fechaBase.getTime();

    const formatterFecha = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' });
    const fechaStringFinal = formatterFecha.format(fechaBase);
    const horaStringFinal = fechaBase.toLocaleTimeString('es-CR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    let msgConf = esDiaCompleto ? `¿Registrar ${tipo} para ${usuario} el ${fechaStringFinal}?` : `¿Forzar marca de ${tipo} para ${usuario} a las ${horaStringFinal}?`;
    if (!confirm(msgConf)) return;

    const idMarca = 'marca_manual_' + Date.now();
    const registroMarca = {
        id: idMarca, colaborador: usuario, tipo: tipo, fechaStr: fechaStringFinal, horaStr: horaStringFinal,
        timestamp: timestampSimulado, fotoAuditoria: "", procesada: true, autor: "Manager"
    };

    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("asistencia_historico").doc(idMarca).set(registroMarca).then(() => {
            if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✍️ Marca aplicada");
            window.calcularPlanillaDashboard();
        });
    } else {
        window.dbAsistenciaLocal.push(registroMarca); localStorage.setItem('dbAsistenciaLocal', JSON.stringify(window.dbAsistenciaLocal));
        window.calcularPlanillaDashboard();
    }
};

window.escucharAsistenciaTiempoReal = function() {
    if (typeof window.dbNube === 'undefined') return;
    
    // 🚀 CORRECCIÓN CRÍTICA: Límite aumentado a 1500. 
    window.dbNube.collection("asistencia_historico").orderBy("timestamp", "desc").limit(1500).onSnapshot(querySnapshot => {
        let lista = []; 
        querySnapshot.forEach(doc => { lista.push(doc.data()); });
        
        window.dbAsistenciaLocal = lista; 
        localStorage.setItem('dbAsistenciaLocal', JSON.stringify(window.dbAsistenciaLocal));
        
        // 🗑️ Función fantasma eliminada aquí
        
        if (document.getElementById('vista-rrhh') && !document.getElementById('vista-rrhh').classList.contains('oculto')) {
            window.calcularPlanillaDashboard();
        }
    });
};

window.eliminarUsuarioPOS = function(nombreParaBorrar) {
    if (nombreParaBorrar === 'Manager Principal') { alert("⚠️ No puedes eliminar al Maestro."); return; }
    if (confirm(`¿Eliminar perfil de ${nombreParaBorrar}?`)) {
        window.dbUsuariosSistema = window.dbUsuariosSistema.filter(u => u.nombre !== nombreParaBorrar); 
        window.guardarUsuariosSistema(); 
        if(typeof window.renderizarListaUsuariosAdmin === 'function') window.renderizarListaUsuariosAdmin();
        if(typeof window.renderizarLobbyRRHH === 'function') window.renderizarLobbyRRHH();
    }
};

if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', () => setTimeout(window.inicializarModuloRRHH, 1500)); } 
else { setTimeout(window.inicializarModuloRRHH, 1500); }

// ==========================================
// 20-E. MÓDULO LEYES: AGUINALDOS Y LIQUIDACIONES
// ==========================================

window.inicializarModuloLeyesLaborales = function() {
    // 🧹 Limpieza: Eliminamos el botón viejo de la barra superior si aún estaba ahí pegado
    const btnViejo = document.querySelector('.barra-navegacion-global #btn-abrir-leyes-laborales');
    if (btnViejo) btnViejo.remove();

    if (!document.getElementById('modal-leyes-laborales')) {
        const modalHtml = `
        <div id="modal-leyes-laborales" class="modal-overlay-sistema oculto" style="z-index: 99999; display:none; justify-content:center; align-items:flex-start; position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(15,23,42,0.85); overflow-y:auto; padding:40px 20px;">
            <div style="background:white; padding:30px; border-radius:16px; width:100%; max-width:800px; box-shadow:0 25px 50px -12px rgba(0,0,0,0.5); position:relative; margin:auto;">
                <button type="button" onclick="window.cerrarModalLeyesLaborales()" style="position:absolute; top:20px; right:20px; background:#f1f5f9; border:none; font-size:1.2rem; cursor:pointer; color:#64748b; border-radius:50%; width:35px; height:35px; display:flex; align-items:center; justify-content:center; transition:background 0.2s;">✖</button>
                <h2 style="margin:0 0 5px 0; color:#b45309; font-size:1.8rem;">⚖️ Simulador de Leyes Laborales</h2>
                <p style="margin:0 0 25px 0; font-size:0.95rem; color:#64748b;">Cálculos proyectados de Aguinaldo y Liquidaciones Laborales (CCSS/MTSS)</p>

                <div style="display:flex; gap:15px; margin-bottom:20px; flex-wrap:wrap;">
                    <div style="flex:1; min-width:200px;">
                        <label style="font-weight:bold; color:#334155;">Seleccione Colaborador:</label>
                        <select id="leyes-select-empleado" class="select-pos-control" style="width:100%; padding:10px; font-size:1.1rem;" onchange="window.calcularProyeccionLeyes()"></select>
                    </div>
                    <div style="flex:1; min-width:200px;">
                        <label style="font-weight:bold; color:#334155;">Tipo de Cálculo:</label>
                        <select id="leyes-select-tipo" class="select-pos-control" style="width:100%; padding:10px; font-size:1.1rem; border-color:#f59e0b;" onchange="window.calcularProyeccionLeyes()">
                            <option value="AGUINALDO">🎁 Proyección de Aguinaldo (Diciembre)</option>
                            <option value="RENUNCIA">🚪 Liquidación por Renuncia</option>
                            <option value="DESPIDO">🚫 Liquidación por Despido (Con Responsabilidad)</option>
                        </select>
                    </div>
                </div>

                <div id="panel-variables-liquidacion" style="display:none; background:#fef3c7; border:1px solid #fcd34d; padding:15px; border-radius:12px; margin-bottom:20px; flex-wrap:wrap; gap:15px;">
                    <div style="flex:1; min-width:150px;">
                        <label style="font-size:0.85rem; font-weight:bold; color:#b45309;">Días de Vacaciones Adeudados:</label>
                        <input type="number" id="leyes-vacaciones" class="input-pos-control" value="0" min="0" style="width:100%; padding:8px;" onchange="window.calcularProyeccionLeyes()">
                    </div>
                    <div style="flex:1; min-width:150px;">
                        <label style="font-size:0.85rem; font-weight:bold; color:#b45309;">Preaviso (Días a Pagar/Cobrar):</label>
                        <input type="number" id="leyes-preaviso" class="input-pos-control" value="0" min="0" style="width:100%; padding:8px;" onchange="window.calcularProyeccionLeyes()">
                    </div>
                </div>

                <div id="resultado-leyes-box" style="background:#f8fafc; border:2px dashed #cbd5e1; padding:25px; border-radius:12px; text-align:center; min-height:200px;">
                    <h3 style="color:#94a3b8; margin-top:50px;">Seleccione un empleado para iniciar la simulación</h3>
                </div>

                <div style="margin-top:20px; padding-top:15px; border-top:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center;">
                    <span style="font-size:0.8rem; color:#94a3b8;">* Los cálculos son estimaciones basadas en el historial de marcas registrado en el sistema.</span>
                    <button class="btn-accion-primario" onclick="window.print()" style="background:#475569;">🖨️ Imprimir Borrador</button>
                </div>
            </div>
        </div>`;
        document.body.insertAdjacentHTML('beforeend', modalHtml);
    }
};

window.abrirModalLeyesLaborales = function() {
    const modal = document.getElementById('modal-leyes-laborales');
    const select = document.getElementById('leyes-select-empleado');
    if (modal && select && window.dbUsuariosSistema) {
        let opciones = window.dbUsuariosSistema
            .filter(u => u.rol !== 'manager' && u.nombre !== 'Manager Principal')
            .map(u => `<option value="${u.nombre}">${u.nombre}</option>`)
            .join('');
        select.innerHTML = '<option value="">-- Seleccionar --</option>' + opciones;
        modal.classList.remove('oculto');
        modal.style.display = 'flex';
        document.getElementById('resultado-leyes-box').innerHTML = '<h3 style="color:#94a3b8; margin-top:50px;">Seleccione un empleado para iniciar la simulación</h3>';
    }
};

window.cerrarModalLeyesLaborales = function() {
    const modal = document.getElementById('modal-leyes-laborales');
    if (modal) {
        modal.style.display = 'none';
        modal.classList.add('oculto');
    }
};

window.calcularProyeccionLeyes = function() {
    const empNombre = document.getElementById('leyes-select-empleado').value;
    const tipo = document.getElementById('leyes-select-tipo').value;
    const caja = document.getElementById('resultado-leyes-box');
    const panelVar = document.getElementById('panel-variables-liquidacion');
    
    if (!empNombre) {
        caja.innerHTML = '<h3 style="color:#94a3b8; margin-top:50px;">Seleccione un empleado para iniciar la simulación</h3>';
        panelVar.style.display = 'none'; return;
    }

    panelVar.style.display = (tipo === 'RENUNCIA' || tipo === 'DESPIDO') ? 'flex' : 'none';

    let user = window.dbUsuariosSistema.find(u => u.nombre === empNombre);
    if (!user) return;
    
    let salarioHora = parseFloat(user.salarioHora) || 0;
    let salarioDiarioAprox = salarioHora * 8; 

    let totalHorasReg = 0; 
    window.dbAsistenciaLocal.forEach(m => {
        if (m.tipo === 'ENTRADA' && window.normalizarNombrePersonal(m.colaborador) === window.normalizarNombrePersonal(empNombre)) {
            totalHorasReg += 8; 
        }
    });

    let salarioBrutoAcumulado = (totalHorasReg * salarioHora);
    let aguinaldoProyectado = salarioBrutoAcumulado / 12;

    if (tipo === 'AGUINALDO') {
        caja.innerHTML = `
            <div style="text-align:left;">
                <h3 style="color:#047857; margin-top:0;">🎁 Proyección de Aguinaldo</h3>
                <p style="color:#64748b; font-size:0.9rem;">Periodo de acumulación evaluado desde el historial registrado.</p>
                <div style="background:white; border:1px solid #cbd5e1; padding:15px; border-radius:8px; margin-top:15px;">
                    <div style="display:flex; justify-content:space-between; margin-bottom:10px; border-bottom:1px dashed #e2e8f0; padding-bottom:5px;">
                        <strong>Salario Bruto Estimado Acumulado:</strong> <span style="font-family:monospace; font-size:1.1rem;">₡${salarioBrutoAcumulado.toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; color:#10b981; font-size:1.4rem; font-weight:900; margin-top:15px;">
                        <span>MONTO AGUINALDO:</span> <span>₡${aguinaldoProyectado.toFixed(2)}</span>
                    </div>
                </div>
            </div>`;
    } 
    else {
        let diasVacaciones = parseFloat(document.getElementById('leyes-vacaciones').value) || 0;
        let diasPreaviso = parseFloat(document.getElementById('leyes-preaviso').value) || 0;
        
        let pagoVacaciones = diasVacaciones * salarioDiarioAprox;
        let pagoPreaviso = tipo === 'DESPIDO' ? (diasPreaviso * salarioDiarioAprox) : 0;
        let rebajoPreaviso = tipo === 'RENUNCIA' ? (diasPreaviso * salarioDiarioAprox) : 0;
        
        let pagoCesantia = tipo === 'DESPIDO' ? (20 * salarioDiarioAprox) : 0; 
        let totalLiquidacion = aguinaldoProyectado + pagoVacaciones + pagoPreaviso + pagoCesantia - rebajoPreaviso;

        caja.innerHTML = `
            <div style="text-align:left;">
                <h3 style="color:${tipo==='DESPIDO'?'#ef4444':'#f59e0b'}; margin-top:0;">${tipo === 'DESPIDO' ? '🚫' : '🚪'} Liquidación: ${tipo}</h3>
                <p style="color:#64748b; font-size:0.9rem;">Salario Diario Calculado (Aprox): ₡${salarioDiarioAprox.toFixed(2)} / día</p>
                <div style="background:white; border:1px solid #cbd5e1; padding:15px; border-radius:8px; margin-top:15px;">
                    <div style="display:flex; justify-content:space-between; margin-bottom:5px;"><span>Aguinaldo Proporcional:</span> <span>₡${aguinaldoProyectado.toFixed(2)}</span></div>
                    <div style="display:flex; justify-content:space-between; margin-bottom:5px;"><span>Vacaciones No Gozadas (${diasVacaciones} días):</span> <span>₡${pagoVacaciones.toFixed(2)}</span></div>
                    ${tipo === 'DESPIDO' ? `<div style="display:flex; justify-content:space-between; margin-bottom:5px;"><span>Preaviso Adeudado Patronal (${diasPreaviso} días):</span> <span>₡${pagoPreaviso.toFixed(2)}</span></div>` : ''}
                    ${tipo === 'DESPIDO' ? `<div style="display:flex; justify-content:space-between; margin-bottom:5px;"><span>Cesantía Proyectada:</span> <span>₡${pagoCesantia.toFixed(2)}</span></div>` : ''}
                    ${tipo === 'RENUNCIA' && rebajoPreaviso > 0 ? `<div style="display:flex; justify-content:space-between; margin-bottom:5px; color:#ef4444;"><span>(-) Omisión Preaviso Obrero:</span> <span>- ₡${rebajoPreaviso.toFixed(2)}</span></div>` : ''}
                    
                    <div style="display:flex; justify-content:space-between; color:#1e293b; font-size:1.4rem; font-weight:900; margin-top:15px; border-top:2px solid #e2e8f0; padding-top:10px;">
                        <span>TOTAL FINIQUITO:</span> <span>₡${totalLiquidacion.toFixed(2)}</span>
                    </div>
                </div>
            </div>`;
    }
};

setTimeout(window.inicializarModuloLeyesLaborales, 2000);

// ==========================================
// 21. MÓDULO DE CONTABILIDAD Y GASTOS (COMPRAS, SERVICIOS, PATENTES)
// ==========================================

window.dbGastosContabilidad = JSON.parse(localStorage.getItem('dbGastosContabilidad')) || [];

// Lista de categorías editable y dinámica
window.dbCategoriasGastos = JSON.parse(localStorage.getItem('dbCategoriasGastos')) || [
    '🛒 Compras / Insumos', '⚡ Servicios Públicos', '🏛️ Patentes e Impuestos', 
    '🛠️ Mantenimiento / Reparaciones', '📂 Gastos Administrativos', '👷 Pagos Extraordinarios', '📌 Otros Gastos'
];

window.inicializarModuloContabilidad = function() {
    // 1. Inyectar botón en la barra de navegación (Oculto por defecto, se muestra según rol)
    const navControles = document.querySelector('.controles-vista-nav');
    if (navControles && !document.getElementById('btn-vista-gastos')) {
        const btnHtml = `<button id="btn-vista-gastos" class="btn-nav-link" onclick="window.cambiarVista('gastos'); window.renderizarTablaGastos();" style="display:none;">📉 Contabilidad</button>`;
        navControles.insertAdjacentHTML('beforeend', btnHtml);
    }

    // Mostrar solo si es Manager o Caja
    setTimeout(() => {
        const btnGastos = document.getElementById('btn-vista-gastos');
        if (btnGastos) {
            btnGastos.style.display = (window.rolActual === 'manager' || window.rolActual === 'caja') ? '' : 'none';
        }
    }, 1000);

    // 2. Inyectar la Vista de Contabilidad en el DOM
    if (!document.getElementById('vista-gastos')) {
        const vistaHtml = `
        <main id="vista-gastos" class="contenedor-modulo-vista oculto" style="padding: 20px; max-width: 1100px; margin: 0 auto; padding-bottom:100px; font-family:sans-serif;">
            
            <header style="margin-bottom: 25px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 15px;">
                <div>
                    <h2 style="color: var(--color-primario); font-size: 1.8rem; font-weight: 900; margin: 0;">📉 Control de Compras y Gastos</h2>
                    <p style="color: #64748b; margin: 5px 0 0 0;">Registro de salidas de dinero, facturas de proveedores y servicios.</p>
                </div>
            </header>

            <div style="background:white; border:1px solid #cbd5e1; padding:15px; border-radius:12px; margin-bottom:20px; display:flex; gap:15px; flex-wrap:wrap; align-items:center; box-shadow:0 2px 4px rgba(0,0,0,0.02);">
                <div style="display:flex; align-items:center; gap:8px;">
                    <label style="font-weight:bold; color:#64748b;">Desde:</label>
                    <input type="date" id="filtro-gasto-desde" class="input-pos-control" style="padding:8px;" onchange="window.renderizarTablaGastos()">
                </div>
                <div style="display:flex; align-items:center; gap:8px;">
                    <label style="font-weight:bold; color:#64748b;">Hasta:</label>
                    <input type="date" id="filtro-gasto-hasta" class="input-pos-control" style="padding:8px;" onchange="window.renderizarTablaGastos()">
                </div>
                <button type="button" class="btn-accion-primario" style="background:var(--color-secundario);" onclick="window.resetearFiltrosGasto()">Mes Actual</button>
            </div>

            <div id="contenedor-tarjetas-gastos" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 15px; margin-bottom: 25px;">
                </div>

            <div style="background:#f8fafc; border:1px solid #94a3b8; padding:20px; border-radius:12px; margin-bottom:25px;">
                <h3 style="margin:0 0 15px 0; color:var(--color-primario); border-bottom:1px solid #cbd5e1; padding-bottom:8px;">➕ Registrar Factura / Salida de Dinero</h3>
                
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:15px; align-items:end;">
                    
                    <div>
                        <label style="font-weight:bold; font-size:0.85rem; color:#475569; display:block; margin-bottom:5px;">Fecha:</label>
                        <input type="date" id="form-gasto-fecha" class="input-pos-control" style="width:100%; box-sizing:border-box;">
                    </div>
                    
                    <div style="grid-column: span 2;">
                        <label style="font-weight:bold; font-size:0.85rem; color:#475569; display:block; margin-bottom:5px;">Categoría / Línea de Gasto:</label>
                        <div style="display:flex; gap:10px;">
                            <select id="form-gasto-categoria" class="select-pos-control" style="flex:1; box-sizing:border-box;"></select>
                            <button type="button" onclick="window.crearCategoriaGasto()" style="background:#10b981; color:white; border:none; padding:10px 15px; border-radius:8px; font-weight:bold; cursor:pointer;" title="Crear nueva categoría">➕ Nueva</button>
                        </div>
                    </div>

                    <div>
                        <label style="font-weight:bold; font-size:0.85rem; color:#475569; display:block; margin-bottom:5px;">Nº Factura:</label>
                        <input type="text" id="form-gasto-factura" class="input-pos-control" placeholder="Ej: FAC-10293" style="width:100%; box-sizing:border-box; font-weight:bold;">
                    </div>

                    <div>
                        <label style="font-weight:bold; font-size:0.85rem; color:#475569; display:block; margin-bottom:5px;">Proveedor:</label>
                        <input type="text" id="form-gasto-proveedor" class="input-pos-control" placeholder="Ej: Dos Pinos, CNFL..." style="width:100%; box-sizing:border-box;">
                    </div>

                    <div style="grid-column: span 2;">
                        <label style="font-weight:bold; font-size:0.85rem; color:#475569; display:block; margin-bottom:5px;">Concepto / Detalle:</label>
                        <input type="text" id="form-gasto-concepto" class="input-pos-control" placeholder="Ej: Compra de vegetales, pago extra..." style="width:100%; box-sizing:border-box;">
                    </div>

                    <div>
                        <label style="font-weight:bold; font-size:0.85rem; color:#475569; display:block; margin-bottom:5px;">Monto Total (₡):</label>
                        <input type="number" id="form-gasto-monto" class="input-pos-control" placeholder="0.00" style="width:100%; box-sizing:border-box; border:2px solid #ef4444; color:#b91c1c; font-weight:bold; font-size:1.1rem;">
                    </div>

                    <div style="grid-column: 1 / -1; margin-top: 10px;">
                        <button type="button" class="btn-accion-primario" onclick="window.registrarNuevoGasto()" style="background:var(--color-primario); width:100%; padding:15px; font-size:1.1rem; border-radius:8px; font-weight:bold; box-shadow:0 4px 6px rgba(0,0,0,0.1);">💾 Guardar Gasto en Contabilidad</button>
                    </div>
                </div>
            </div>

            <div class="contenedor-overflow-tabla" style="background:white; border:1px solid #cbd5e1; border-radius:12px; padding:15px; box-shadow:0 4px 6px rgba(0,0,0,0.05);">
                <h3 style="margin-top:0; color:var(--color-primario); border-bottom:1px solid #e2e8f0; padding-bottom:8px;">📄 Historial Detallado de Compras</h3>
                <table class="tabla-datos-pos" style="width:100%; text-align:left; font-size:0.95rem;">
                    <thead>
                        <tr style="background:#f1f5f9; color:#475569;">
                            <th style="padding:12px;">Fecha</th>
                            <th style="padding:12px;">Factura</th>
                            <th style="padding:12px;">Proveedor</th>
                            <th style="padding:12px;">Categoría</th>
                            <th style="padding:12px;">Concepto Detallado</th>
                            <th style="padding:12px; text-align:right;">Monto Salida</th>
                            <th style="padding:12px; text-align:center;">Acción</th>
                        </tr>
                    </thead>
                    <tbody id="tbody-gastos-lista">
                        </tbody>
                </table>
            </div>

        </main>`;
        
        const padre = document.querySelector('.contenedor-modulo-vista')?.parentNode;
        if (padre) {
            padre.insertAdjacentHTML('beforeend', vistaHtml);
            window.renderizarFormularioCategoriasGasto();
            window.resetearFiltrosGasto();
        }
    }
    
    window.escucharGastosTiempoReal();
};

window.renderizarFormularioCategoriasGasto = function() {
    const select = document.getElementById('form-gasto-categoria');
    if (!select) return;
    select.innerHTML = window.dbCategoriasGastos.map(cat => `<option value="${cat}">${cat}</option>`).join('');
};

window.crearCategoriaGasto = function() {
    const nueva = prompt("Escriba el nombre de la nueva categoría (Ej: 🚚 Envíos y Fletes):");
    if (nueva && nueva.trim() !== "") {
        window.dbCategoriasGastos.push(nueva.trim());
        localStorage.setItem('dbCategoriasGastos', JSON.stringify(window.dbCategoriasGastos));
        if (typeof window.dbNube !== 'undefined') {
            window.dbNube.collection("estado_restaurante").doc("categorias_gastos").set({ lista: window.dbCategoriasGastos }).catch(e=>e);
        }
        window.renderizarFormularioCategoriasGasto();
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Categoría agregada");
    }
};

window.resetearFiltrosGasto = function() {
    const hoy = new Date();
    const primerDiaMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
    
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' });
    
    const fDesde = document.getElementById('filtro-gasto-desde');
    const fHasta = document.getElementById('filtro-gasto-hasta');
    const fRegistro = document.getElementById('form-gasto-fecha');
    
    if(fDesde) fDesde.value = formatter.format(primerDiaMes);
    if(fHasta) fHasta.value = formatter.format(hoy);
    if(fRegistro) fRegistro.value = formatter.format(hoy);

    window.renderizarTablaGastos();
};

window.registrarNuevoGasto = function() {
    const fecha = document.getElementById('form-gasto-fecha').value;
    const categoria = document.getElementById('form-gasto-categoria').value;
    const factura = document.getElementById('form-gasto-factura').value.trim() || 'S/N';
    const proveedor = document.getElementById('form-gasto-proveedor').value.trim() || 'No especificado';
    const concepto = document.getElementById('form-gasto-concepto').value.trim();
    const monto = parseFloat(document.getElementById('form-gasto-monto').value);

    if (!fecha || !concepto || isNaN(monto) || monto <= 0) {
        alert("⚠️ Es obligatorio llenar Fecha, Concepto/Detalle y un Monto válido mayor a 0.");
        return;
    }

    if (!confirm(`¿Confirmar salida de dinero por ₡${monto.toFixed(2)}?\nProveedor: ${proveedor}\nConcepto: ${concepto}`)) return;

    const idGasto = 'gasto_' + Date.now();
    const nuevoGasto = {
        id: idGasto,
        fecha: fecha,
        categoria: categoria,
        factura: factura,
        proveedor: proveedor,
        concepto: concepto,
        monto: monto,
        cajero: window.cajeroActual || 'Caja',
        timestamp: new Date().getTime()
    };

    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("gastos_historico").doc(idGasto).set(nuevoGasto)
            .then(() => {
                if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Gasto registrado");
                document.getElementById('form-gasto-factura').value = "";
                document.getElementById('form-gasto-proveedor').value = "";
                document.getElementById('form-gasto-concepto').value = "";
                document.getElementById('form-gasto-monto').value = "";
            })
            .catch(err => alert("❌ Error al guardar en la nube. Revisa tu conexión."));
    } else {
        window.dbGastosContabilidad.push(nuevoGasto);
        localStorage.setItem('dbGastosContabilidad', JSON.stringify(window.dbGastosContabilidad));
        window.renderizarTablaGastos();
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Registrado localmente");
    }
};

window.eliminarGasto = function(idGasto) {
    if (window.rolActual !== 'manager') {
        alert("⚠️ Solo el Manager puede eliminar registros contables.");
        return;
    }
    
    if (!confirm("⚠️ ¿Estás seguro de eliminar este registro de gasto?\nEsta acción afectará los reportes y no se puede deshacer.")) return;

    if (typeof window.dbNube !== 'undefined') {
        window.dbNube.collection("gastos_historico").doc(idGasto).delete()
            .then(() => {
                if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("🗑️ Registro eliminado");
            })
            .catch(err => alert("❌ No se pudo eliminar de la nube."));
    } else {
        window.dbGastosContabilidad = window.dbGastosContabilidad.filter(g => g.id !== idGasto);
        localStorage.setItem('dbGastosContabilidad', JSON.stringify(window.dbGastosContabilidad));
        window.renderizarTablaGastos();
    }
};

window.renderizarTablaGastos = function() {
    const tbody = document.getElementById('tbody-gastos-lista');
    const contTarjetas = document.getElementById('contenedor-tarjetas-gastos');
    if (!tbody || !contTarjetas) return;

    const fDesde = document.getElementById('filtro-gasto-desde').value;
    const fHasta = document.getElementById('filtro-gasto-hasta').value;

    let fechaDesdeObj = fDesde ? new Date(fDesde + "T00:00:00") : null;
    let fechaHastaObj = fHasta ? new Date(fHasta + "T23:59:59") : null;

    let gastosFiltrados = window.dbGastosContabilidad.filter(g => {
        if (!g.fecha) return false;
        let dGasto = new Date(g.fecha + "T00:00:00");
        let cumpleDesde = fechaDesdeObj ? dGasto >= fechaDesdeObj : true;
        let cumpleHasta = fechaHastaObj ? dGasto <= fechaHastaObj : true;
        return cumpleDesde && cumpleHasta;
    });

    gastosFiltrados.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

    let sumasPorCategoria = {};
    let sumTotal = 0;

    tbody.innerHTML = "";

    if (gastosFiltrados.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:30px; color:#64748b;">No hay compras ni facturas registradas en este periodo.</td></tr>`;
    } else {
        gastosFiltrados.forEach(g => {
            sumTotal += g.monto;
            
            // Sumar al acumulador dinámico
            if (!sumasPorCategoria[g.categoria]) sumasPorCategoria[g.categoria] = 0;
            sumasPorCategoria[g.categoria] += g.monto;

            // Identificador visual de borrar (oculto si no es manager)
            let btnBorrar = window.rolActual === 'manager' ? `<button type="button" onclick="window.eliminarGasto('${g.id}')" style="background:#fee2e2; color:#ef4444; border:none; padding:6px 10px; border-radius:6px; cursor:pointer; font-weight:bold;" title="Eliminar Registro">🗑️</button>` : `<span style="font-size:0.8rem; color:#94a3b8;">Restringido</span>`;

            tbody.innerHTML += `
                <tr style="border-bottom:1px solid #e2e8f0; transition: background 0.2s;">
                    <td style="padding:12px; font-weight:bold; color:#475569;">${g.fecha}</td>
                    <td style="padding:12px; font-family:monospace; color:#334155; font-weight:bold;">${g.factura || 'S/N'}</td>
                    <td style="padding:12px; color:#1e293b;">${g.proveedor || '-'}</td>
                    <td style="padding:12px;"><span style="font-size:0.8rem; font-weight:bold; color:#0369a1; background:#e0f2fe; padding:4px 8px; border-radius:6px; white-space:nowrap;">${g.categoria}</span></td>
                    <td style="padding:12px;">
                        <div style="font-weight:bold; color:#1e293b;">${g.concepto}</div>
                        <div style="font-size:0.75rem; color:#94a3b8;">Cajero: ${g.cajero}</div>
                    </td>
                    <td style="padding:12px; text-align:right; font-weight:900; color:#ef4444;">-₡${g.monto.toFixed(2)}</td>
                    <td style="padding:12px; text-align:center;">${btnBorrar}</td>
                </tr>
            `;
        });
    }

    // Dibujar Tarjetas Dinámicas de Resumen
    let htmlTarjetas = '';
    
    for (let cat in sumasPorCategoria) {
        htmlTarjetas += `
            <div style="background: white; border: 2px solid #cbd5e1; border-radius: 12px; padding: 15px; box-shadow: 0 4px 6px rgba(0,0,0,0.05);">
                <h4 style="margin: 0; color: #64748b; font-size: 0.85rem; text-transform: uppercase;">${cat}</h4>
                <h2 style="margin: 5px 0 0 0; color: var(--color-primario); font-size: 1.5rem;">₡${sumasPorCategoria[cat].toFixed(2)}</h2>
            </div>
        `;
    }

    // Agregar siempre la Tarjeta Roja del Gran Total
    htmlTarjetas += `
        <div style="background: #fef2f2; border: 2px dashed #ef4444; border-radius: 12px; padding: 15px; box-shadow: 0 4px 6px rgba(0,0,0,0.05);">
            <h4 style="margin: 0; color: #b91c1c; font-size: 0.9rem;">🔴 TOTAL GASTOS (Periodo)</h4>
            <h2 style="margin: 5px 0 0 0; color: #ef4444; font-size: 1.8rem; font-weight:900;">₡${sumTotal.toFixed(2)}</h2>
        </div>
    `;

    contTarjetas.innerHTML = htmlTarjetas;
};

window.escucharGastosTiempoReal = function() {
    if (typeof window.dbNube === 'undefined') return;

    // Escuchar categorías dinámicas de gastos
    window.dbNube.collection("estado_restaurante").doc("categorias_gastos").onSnapshot(doc => {
        if (doc.exists && doc.data().lista) {
            window.dbCategoriasGastos = doc.data().lista;
            localStorage.setItem('dbCategoriasGastos', JSON.stringify(window.dbCategoriasGastos));
            const vistaGastos = document.getElementById('vista-gastos');
            if (vistaGastos && !vistaGastos.classList.contains('oculto')) {
                window.renderizarFormularioCategoriasGasto();
            }
        }
    });

    // 🚀 CORRECCIÓN CRÍTICA: Límite aumentado a 1500 para evitar que 
    // los gastos desaparezcan del reporte a mitad de mes si hay mucha actividad.
    window.dbNube.collection("gastos_historico").orderBy("timestamp", "desc").limit(1500)
        .onSnapshot(querySnapshot => {
            let listaActualizada = [];
            querySnapshot.forEach(doc => {
                listaActualizada.push(doc.data());
            });
            window.dbGastosContabilidad = listaActualizada;
            localStorage.setItem('dbGastosContabilidad', JSON.stringify(window.dbGastosContabilidad));
            
            const vistaGastos = document.getElementById('vista-gastos');
            if (vistaGastos && !vistaGastos.classList.contains('oculto')) {
                window.renderizarTablaGastos();
            }
        });
};

// Hook automático para iniciar el módulo de contabilidad
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(window.inicializarModuloContabilidad, 1800));
} else {
    setTimeout(window.inicializarModuloContabilidad, 1800);
}

// ==========================================
// PARCHE: TECLADO NUMÉRICO PERSONALIZADO PARA MÓVILES
// ==========================================
window.cambiarCantidadManual = function(index) {
    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    if (!cuenta || !cuenta.articulos[index]) return;
    let item = cuenta.articulos[index];

    // Crear la ventana del teclado si no existe en el HTML
    let modal = document.getElementById('modal-teclado-cantidad');
    if (!modal) {
        const htmlModal = `
        <div id="modal-teclado-cantidad" class="modal-overlay-sistema" style="z-index: 999999; display:none; justify-content:center; align-items:center; position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(0,0,0,0.7); backdrop-filter:blur(5px);">
            <div style="background:white; padding:25px; border-radius:16px; width:90%; max-width:350px; text-align:center; box-shadow:0 25px 50px -12px rgba(0,0,0,0.5); position:relative;">
                <button type="button" onclick="document.getElementById('modal-teclado-cantidad').style.display='none'" style="position:absolute; top:15px; right:15px; background:#f1f5f9; border:none; font-size:1.2rem; cursor:pointer; color:#64748b; border-radius:50%; width:35px; height:35px; display:flex; align-items:center; justify-content:center;">✖</button>
                
                <h3 id="teclado-cantidad-titulo" style="margin:0 0 5px 0; color:var(--color-primario); font-size:1.2rem; word-break:break-word;">Modificar Cantidad</h3>
                <p style="margin:0 0 15px 0; color:#64748b; font-size:0.9rem;">Ingrese el peso o cantidad exacta</p>
                
                <input type="number" id="input-teclado-cantidad" class="input-pos-control" placeholder="0.00" step="any" style="width:100%; padding:15px; font-size:2rem; text-align:center; font-weight:900; color:var(--color-acento); border:2px solid #0ea5e9; border-radius:12px; margin-bottom:20px; box-sizing:border-box;">
                
                <input type="hidden" id="teclado-cantidad-index">
                
                <button type="button" onclick="window.guardarCantidadDesdeTeclado()" style="background:var(--color-exito); color:white; width:100%; padding:15px; border:none; border-radius:10px; font-weight:900; font-size:1.2rem; cursor:pointer; box-shadow:0 4px 6px rgba(16,185,129,0.3);">✅ ACEPTAR</button>
            </div>
        </div>`;
        document.body.insertAdjacentHTML('beforeend', htmlModal);
        modal = document.getElementById('modal-teclado-cantidad');
        
        // Permitir guardar presionando "Enter" en el teclado del celular
        document.getElementById('input-teclado-cantidad').addEventListener('keydown', function(e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                window.guardarCantidadDesdeTeclado();
            }
        });
    }

    // Llenar los datos del producto seleccionado (como Chicharrones por peso)
    document.getElementById('teclado-cantidad-titulo').innerText = item.nombre;
    document.getElementById('input-teclado-cantidad').value = item.cantidad;
    document.getElementById('teclado-cantidad-index').value = index;

    // Mostrar el modal
    modal.style.display = 'flex';
    modal.classList.remove('oculto');
    
    // Enfocar automáticamente para intentar abrir el teclado numérico del celular
    setTimeout(() => {
        const input = document.getElementById('input-teclado-cantidad');
        input.focus();
        input.select(); 
    }, 100);
};

window.guardarCantidadDesdeTeclado = function() {
    const index = document.getElementById('teclado-cantidad-index').value;
    const nuevaCant = document.getElementById('input-teclado-cantidad').value;
    const modal = document.getElementById('modal-teclado-cantidad');

    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    if (!cuenta || !cuenta.articulos[index]) {
        modal.style.display = 'none';
        return;
    }

    let item = cuenta.articulos[index];

    if(nuevaCant !== null && nuevaCant.trim() !== "") {
        let parsed = parseFloat(nuevaCant);
        if(!isNaN(parsed) && parsed > 0) {
            let esPorPeso = item.nombre.toLowerCase().includes('peso');
            if (!esPorPeso && parsed > 100) {
                if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("⚠️ La cantidad máxima permitida por plato es 100.", "error");
                return;
            }

            // Cálculo exacto del total
            item.cantidad = parsed;
            if (esPorPeso) {
                let costoExtra = item.precioUnitario - 1;
                if (costoExtra < 0) costoExtra = 0;
                item.precioTotal = parseFloat((item.cantidad + costoExtra).toFixed(2));
            } else {
                item.precioTotal = parseFloat((item.cantidad * item.precioUnitario).toFixed(2));
            }
            
            window.actualizarInterfazTiquete();
            window.guardarBDComandas();
            
            modal.style.display = 'none'; // Cerramos el modal
        } else {
            if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("⚠️ Cantidad inválida", "error");
        }
    }
};

// Inyección de CSS para evitar el sombreado azul molesto al tocar números en celulares
if (!document.getElementById('css-anti-seleccion')) {
    const style = document.createElement('style');
    style.id = 'css-anti-seleccion';
    style.innerHTML = `
        .item-comanda-li span {
            -webkit-touch-callout: none;
            -webkit-user-select: none;
            -khtml-user-select: none;
            -moz-user-select: none;
            -ms-user-select: none;
            user-select: none;
        }
    `;
    document.head.appendChild(style);
}

// ==========================================
// PARCHE: CORRECCIÓN DE VISIBILIDAD DEL BOTÓN RRHH Y PERMISOS REZAGADOS
// ==========================================

window.aplicarPermisosSeguridadRol = function() {
    const user = window.dbUsuariosSistema.find(u => u.nombre === window.cajeroActual);
    if (!user) return;
    
    const perms = (window.rolActual === 'manager') ? 
        { mapa: true, cuentas: true, articulos: true, ventas: true, sistema: true, creditos: true, cobrar: true } : 
        (user.perms || { mapa: true, cuentas: true, articulos: false, ventas: false, sistema: false, creditos: false, cobrar: false });

    if (document.getElementById('btn-vista-mapa')) document.getElementById('btn-vista-mapa').style.display = perms.mapa ? '' : 'none';
    if (document.getElementById('btn-vista-cuentas')) document.getElementById('btn-vista-cuentas').style.display = perms.cuentas ? '' : 'none';
    if (document.getElementById('btn-vista-articulos')) document.getElementById('btn-vista-articulos').style.display = perms.articulos ? '' : 'none';
    if (document.getElementById('btn-vista-ventas')) document.getElementById('btn-vista-ventas').style.display = perms.ventas ? '' : 'none';
    if (document.getElementById('btn-vista-creditos')) document.getElementById('btn-vista-creditos').style.display = perms.creditos ? '' : 'none';
    
    // 🚀 VINCULAMOS AJUSTES Y RRHH AL MISMO PERMISO (Ya que comparten la casilla "Ajustes/RRHH" en tu ventana)
    if (document.getElementById('btn-vista-sistema')) document.getElementById('btn-vista-sistema').style.display = perms.sistema ? '' : 'none';
    if (document.getElementById('btn-vista-rrhh')) {
        document.getElementById('btn-vista-rrhh').style.setProperty('display', perms.sistema ? '' : 'none', 'important');
    }

    // Contabilidad sigue siendo para Manager o Caja por defecto
    if (document.getElementById('btn-vista-gastos')) {
        document.getElementById('btn-vista-gastos').style.display = (window.rolActual === 'manager' || window.rolActual === 'caja') ? '' : 'none';
    }
    
    document.querySelectorAll('.solo-manager').forEach(el => el.style.setProperty('display', window.rolActual === 'manager' ? '' : 'none', 'important'));
};

// 🚀 Forzamos una segunda barrida de permisos DESPUÉS de que se inyectan los botones tardíos de RRHH y Contabilidad
const oldInitRRHH_Seguridad = window.inicializarModuloRRHH;
window.inicializarModuloRRHH = function() {
    if(typeof oldInitRRHH_Seguridad === 'function') oldInitRRHH_Seguridad();
    setTimeout(() => {
        if(typeof window.aplicarPermisosSeguridadRol === 'function') window.aplicarPermisosSeguridadRol();
    }, 300); // 300ms después de que inyecta el botón, le aplica el candado
};

const oldInitConta_Seguridad = window.inicializarModuloContabilidad;
window.inicializarModuloContabilidad = function() {
    if(typeof oldInitConta_Seguridad === 'function') oldInitConta_Seguridad();
    setTimeout(() => {
        if(typeof window.aplicarPermisosSeguridadRol === 'function') window.aplicarPermisosSeguridadRol();
    }, 300);
};
// ==========================================
// PARCHE: SINCRONIZACIÓN DE VENTAS Y BOTÓN DE RESCATE
// ==========================================

window.finalizarComanda = async function() {
    try {
        window.cerrarModalPagos();
        let cuentaAFacturar = (typeof window.cuentaVirtualEnCobro !== 'undefined' && window.cuentaVirtualEnCobro) ? window.cuentaVirtualEnCobro : window.baseDeDatosComandas[window.elementoActivoId];
        if (!cuentaAFacturar) return;

        // 1. OBTENER CONSECUTIVO INQUEBRANTABLE
        let consecutivoReal;
        try {
            consecutivoReal = await window.obtenerConsecutivoTransaccional('factura');
        } catch (e) {
            alert("⚠️ No se pudo cobrar. Se perdió la conexión con el servidor de facturación. Intente de nuevo.");
            return; 
        }

        const ahora = new Date();
        const fechaHora = ahora.toLocaleString('es-CR');
        
        let fechaOperativaObj = new Date(ahora);
        if (ahora.getHours() < 6) {
            fechaOperativaObj.setDate(fechaOperativaObj.getDate() - 1);
        }
        
        const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' });
        const fechaOperativaCalc = formatter.format(fechaOperativaObj);
        
        // Registrar créditos si aplica
        window.pagosParcialesRealizados.forEach(pago => {
            if (pago.metodo === 'Crédito' && pago.idClienteCredito) {
                let cli = window.dbClientesCredito.find(c => c.id === pago.idClienteCredito);
                if (cli) {
                    if (!cli.historial) cli.historial = [];
                    cli.historial.push({
                        idMovimiento: 'mov_' + Date.now(), fecha: fechaHora, tipo: 'cargo', monto: pago.monto,
                        detalle: `Factura #${consecutivoReal.toString().padStart(6, '0')}`, usuario: window.cajeroActual || 'Caja'
                    });
                    if(typeof window.guardarDBCreditos === 'function') window.guardarDBCreditos();
                }
            }
        });

        const clienteData = { 
            nombre: document.getElementById('fac-busqueda')?.value || cuentaAFacturar.nombre || 'Cliente General', 
            tel: document.getElementById('fac-tel')?.value || '', 
            email: (document.getElementById('fac-email')?.value || '').toLowerCase() 
        };
        const metodosUsados = window.pagosParcialesRealizados.map(p => p.metodo).join(' / ');
        const cajeroVendedor = cuentaAFacturar.mesero || window.cajeroActual || 'Caja';
        
        // Estructurar el objeto de venta final
        const registroVenta = { 
            consecutivo: consecutivoReal, 
            fecha: fechaHora, 
            fechaOperativa: fechaOperativaCalc, 
            mesaAsiento: cuentaAFacturar.zona || 'General', 
            clienteData: clienteData || {}, 
            cajero: cajeroVendedor, 
            total: cuentaAFacturar.total || 0, 
            pagos: window.pagosParcialesRealizados || [], 
            articulos: cuentaAFacturar.articulos || [], 
            metodoPagoPrincipal: metodosUsados || 'Efectivo' 
        };
        
        const registroVentaLimpio = JSON.parse(JSON.stringify(registroVenta));

        // Subida garantizada al Historial Profundo
        if (typeof window.dbNube !== 'undefined') {
            await window.dbNube.collection("ventas_historico").doc(consecutivoReal.toString()).set(registroVentaLimpio);
        }

        // 🚀 CORRECCIÓN: INYECTAR LA VENTA EN LA PANTALLA DE CIERRES DEL DÍA
        window.ventasDelDia.push(registroVentaLimpio);
        if (typeof window.guardarVentasNube === 'function') window.guardarVentasNube();
        if (typeof window.renderizarVentasDia === 'function') window.renderizarVentasDia();

        // CONTROL DE IMPRESIÓN 
        let quiereImprimir = confirm(`Factura #${consecutivoReal} generada.\n¿Desea imprimir el tiquete?`);

        if (quiereImprimir) {
            const esCelular = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
            
            if (esCelular && typeof window.dbNube !== 'undefined') {
                window.dbNube.collection("cola_facturacion").add({
                    cuenta: cuentaAFacturar,
                    pagos: window.pagosParcialesRealizados,
                    consecutivo: consecutivoReal,
                    fechaHora: fechaHora,
                    cajero: cajeroVendedor,
                    clienteData: clienteData,
                    timestamp: firebase.firestore.FieldValue.serverTimestamp()
                }).catch(e => console.error("Error al enviar factura a la cola:", e));
                if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("🖨️ Factura enviada a imprimir en caja");
            } else {
                window.generarEImprimirTiquete(cuentaAFacturar, window.pagosParcialesRealizados, consecutivoReal, fechaHora, cajeroVendedor, clienteData);
            }
        }

        // Limpieza y cierre de mesa
        if (typeof window.cuentaVirtualEnCobro !== 'undefined' && window.cuentaVirtualEnCobro) {
            if (typeof window.rebajarArticulosDeCuentaOriginal === 'function') window.rebajarArticulosDeCuentaOriginal(window.itemsOriginalesParaRebajar, window.baseDeDatosComandas[window.elementoActivoId]);
            let cuentaMesa = window.baseDeDatosComandas[window.elementoActivoId];
            if (cuentaMesa && (!cuentaMesa.articulos || cuentaMesa.articulos.length === 0)) { delete window.baseDeDatosComandas[window.elementoActivoId]; if(typeof window.cerrarComanda === 'function') window.cerrarComanda(); } 
            else if(typeof window.actualizarInterfazTiquete === 'function') window.actualizarInterfazTiquete(); 
            window.cuentaVirtualEnCobro = null; window.itemsOriginalesParaRebajar = null; window.guardarBDComandas();
            if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Facturado correctamente");
        } else {
            delete window.baseDeDatosComandas[window.elementoActivoId]; window.guardarBDComandas(); if(typeof window.cerrarComanda === 'function') window.cerrarComanda(); 
            if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("✅ Facturado correctamente");
        }
    } catch (crashFatal) { 
        console.error("Fallo fatal en facturación:", crashFatal); 
    }
};

// 📥 FUNCIÓN DE RESCATE: Busca en Firebase las ventas invisibles de hoy y las trae a la pantalla
window.rescatarVentasNube = async function() {
    if(typeof window.dbNube === 'undefined') return;
    try {
        if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("📥 Rescatando facturas invisibles...", "advertencia");
        
        const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' });
        const hoyStr = formatter.format(new Date());
        
        const snapshot = await window.dbNube.collection("ventas_historico").where("fechaOperativa", "==", hoyStr).get();
        let recuperadas = [];
        snapshot.forEach(doc => recuperadas.push(doc.data()));
        
        if (recuperadas.length > 0) {
            window.ventasDelDia = recuperadas;
            if(typeof window.guardarVentasNube === 'function') window.guardarVentasNube();
            if(typeof window.renderizarVentasDia === 'function') window.renderizarVentasDia();
            if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion(`✅ Éxito: ${recuperadas.length} facturas recuperadas.`);
        } else {
            if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("Todo al día. No hay facturas perdidas.");
        }
    } catch (e) {
        console.error("Error al rescatar:", e);
    }
};

// Inyectar el botón naranja de "Rescatar" junto al botón de "Refrescar"
setTimeout(() => {
    const barraFiltros = document.querySelector('#vista-ventas .barra-herramientas-tabla div:nth-child(2)');
    if (barraFiltros && !document.getElementById('btn-rescate-ventas')) {
        barraFiltros.insertAdjacentHTML('beforeend', '<button id="btn-rescate-ventas" class="btn-accion-primario" style="background:#f59e0b; padding:10px; margin-left:10px; border:none; border-radius:8px; font-weight:bold; cursor:pointer;" onclick="window.rescatarVentasNube()">📥 Rescatar Ventas</button>');
    }
}, 2000);

// ==========================================
// PARCHE: ELIMINAR LÍMITE DE CANTIDAD MÁXIMA (PERMITIR COBROS ABIERTOS)
// ==========================================

window.guardarCantidadDesdeTeclado = function() {
    const index = document.getElementById('teclado-cantidad-index').value;
    const nuevaCant = document.getElementById('input-teclado-cantidad').value;
    const modal = document.getElementById('modal-teclado-cantidad');

    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    if (!cuenta || !cuenta.articulos[index]) {
        modal.style.display = 'none';
        return;
    }

    let item = cuenta.articulos[index];

    if(nuevaCant !== null && nuevaCant.trim() !== "") {
        let parsed = parseFloat(nuevaCant);
        // Permitimos cualquier número mayor a 0, SIN LÍMITE
        if(!isNaN(parsed) && parsed > 0) {
            let esPorPeso = item.nombre.toLowerCase().includes('peso');

            // Cálculo exacto del total sin el bloqueo de 100
            item.cantidad = parsed;
            if (esPorPeso) {
                let costoExtra = item.precioUnitario - 1;
                if (costoExtra < 0) costoExtra = 0;
                item.precioTotal = parseFloat((item.cantidad + costoExtra).toFixed(2));
            } else {
                item.precioTotal = parseFloat((item.cantidad * item.precioUnitario).toFixed(2));
            }
            
            window.actualizarInterfazTiquete();
            window.guardarBDComandas();
            
            modal.style.display = 'none'; 
        } else {
            if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("⚠️ Cantidad inválida", "error");
        }
    }
};

window.cambiarCantidadManual = function(index) {
    const cuenta = window.baseDeDatosComandas[window.elementoActivoId];
    if (!cuenta || !cuenta.articulos[index]) return;
    let item = cuenta.articulos[index];
    
    let nuevaCant = prompt(`Ingrese la cantidad manual para:\n${item.nombre}`, item.cantidad);
    
    if(nuevaCant !== null && nuevaCant.trim() !== "") {
        let parsed = parseFloat(nuevaCant);
        // Permitimos cualquier número mayor a 0, SIN LÍMITE
        if(!isNaN(parsed) && parsed > 0) {
            let esPorPeso = item.nombre.toLowerCase().includes('peso');

            item.cantidad = parsed;
            if (esPorPeso) {
                let costoExtra = item.precioUnitario - 1;
                if (costoExtra < 0) costoExtra = 0;
                item.precioTotal = parseFloat((item.cantidad + costoExtra).toFixed(2));
            } else {
                item.precioTotal = parseFloat((item.cantidad * item.precioUnitario).toFixed(2));
            }
            
            window.actualizarInterfazTiquete();
            window.guardarBDComandas();
        } else {
            if(typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion("⚠️ Cantidad inválida", "error");
        }
    }
};
