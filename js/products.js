
// ==========================================
// AYLLU RESTAURANT
// CATÁLOGO DINÁMICO DESDE SQL SERVER
// ==========================================

const API_PRODUCTOS = "http://localhost:3000/api/productos";
const API_CATEGORIAS = "http://localhost:3000/api/categorias";
const API_BASE = "http://localhost:3000";

let productos = [];
let categorias = [];
let categoriaActual = "todos";

const contenedorProductos = document.getElementById("menuProducts");
const buscador = document.getElementById("productSearch");
const contenedorFiltros = document.querySelector(".menu-filters");

// ==========================================
// CONVERTIR CATEGORÍAS A IDENTIFICADORES WEB
// ==========================================

function convertirCategoria(categoria) {
    const nombre = String(categoria || "").trim().toLowerCase();

    const equivalencias = {
        "parrillas": "parrillas",
        "combos parrilleros": "parrillas",
        "mostritos": "mostritos",
        "alitas": "alitas",
        "pastas y salteados": "pastas",
        "pastas": "pastas",
        "guarniciones": "guarniciones",
        "bebidas": "bebidas"
    };

    return equivalencias[nombre] || nombre
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, "-");
}

// ==========================================
// NOMBRES VISIBLES DE LOS FILTROS
// ==========================================

const nombresCategorias = {
    parrillas: "Parrillas",
    mostritos: "Mostritos",
    alitas: "Alitas",
    pastas: "Pastas",
    guarniciones: "Guarniciones",
    bebidas: "Bebidas"
};

// ==========================================
// ESCAPAR HTML
// ==========================================

function escaparHTML(texto) {
    return String(texto ?? "").replace(/[&<>"']/g, caracter => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[caracter]);
}

// ==========================================
// CONSTRUIR RUTA DE IMAGEN
// ==========================================

function obtenerRutaImagen(ruta) {
    if (!ruta) return "";

    let imagen = String(ruta).trim().replace(/\\/g, "/");

    if (!imagen) return "";

    // Imágenes externas
    if (/^https?:\/\//i.test(imagen)) {
        return imagen;
    }

    // Codificar espacios y caracteres especiales
    const codificarRuta = valor => valor
        .split("/")
        .map(segmento => encodeURIComponent(decodeURIComponentSafe(segmento)))
        .join("/");

    // Imágenes antiguas de la carpeta img
    if (/^\/?img\//i.test(imagen)) {
        return codificarRuta(imagen.replace(/^\/+/, ""));
    }

    // Imágenes subidas desde el administrador
    if (/^\/?uploads\//i.test(imagen)) {
        return `${API_BASE}/${codificarRuta(imagen.replace(/^\/+/, ""))}`;
    }

    // Rutas absolutas del servidor
    if (imagen.startsWith("/")) {
        return `${API_BASE}${codificarRuta(imagen)}`;
    }

    return codificarRuta(imagen);
}

// ==========================================
// DECODIFICAR RUTAS SEGURAMENTE
// ==========================================

function decodeURIComponentSafe(valor) {
    try {
        return decodeURIComponent(valor);
    } catch (error) {
        return valor;
    }
}

// ==========================================
// CARGAR CATEGORÍAS DESDE SQL SERVER
// ==========================================

async function cargarCategorias() {
    try {
        const respuesta = await fetch(API_CATEGORIAS);

        if (!respuesta.ok) {
            throw new Error("No se pudieron cargar las categorías.");
        }

        categorias = await respuesta.json();

        console.log(
            "AYLLU: categorías cargadas:",
            categorias.length
        );

        return categorias;

    } catch (error) {
        console.error("Error al cargar categorías:", error);
        return [];
    }
}

// ==========================================
// MOSTRAR FILTROS DINÁMICOS
// ==========================================

function mostrarCategorias() {
    if (!contenedorFiltros) return;

    const categoriasUnicas = new Map();

    categorias.forEach(categoria => {
        const nombre = categoria.Nombre || categoria.nombre;

        if (!nombre) return;

        const clave = convertirCategoria(nombre);

        if (!categoriasUnicas.has(clave)) {
            categoriasUnicas.set(clave, nombre);
        }
    });

    if (categoriasUnicas.size === 0) {
        productos.forEach(producto => {
            if (!categoriasUnicas.has(producto.categoria)) {
                categoriasUnicas.set(
                    producto.categoria,
                    nombresCategorias[producto.categoria] ||
                    producto.categoria
                );
            }
        });
    }

    const iconos = {
        parrillas: "fa-fire",
        mostritos: "fa-drumstick-bite",
        alitas: "fa-utensils",
        pastas: "fa-bowl-food",
        guarniciones: "fa-carrot",
        bebidas: "fa-glass-water"
    };

    let html = `
        <button
            class="menu-filter active"
            type="button"
            data-filter="todos">
            Todos
        </button>
    `;

    categoriasUnicas.forEach((nombre, clave) => {
        const nombreVisible = nombresCategorias[clave] || nombre;
        const icono = iconos[clave] || "fa-utensils";

        html += `
            <button
                class="menu-filter"
                type="button"
                data-filter="${escaparHTML(clave)}">

                <i class="fa-solid ${icono}"></i>

                ${escaparHTML(nombreVisible)}

            </button>
        `;
    });

    contenedorFiltros.innerHTML = html;
}

// ==========================================
// CARGAR PRODUCTOS DESDE SQL SERVER
// ==========================================

async function cargarProductos() {
    if (!contenedorProductos) return;

    contenedorProductos.innerHTML = `
        <div class="menu-empty">
            <i class="fa-solid fa-spinner fa-spin"></i>
            <p>Cargando nuestra carta...</p>
        </div>
    `;

    try {
        const [respuestaProductos] = await Promise.all([
            fetch(API_PRODUCTOS),
            cargarCategorias()
        ]);

        if (!respuestaProductos.ok) {
            throw new Error("No se pudieron obtener los productos.");
        }

        const datos = await respuestaProductos.json();

        if (!Array.isArray(datos)) {
            throw new Error("La respuesta de productos no es válida.");
        }

        // ======================================
        // MAPEAR PRODUCTOS
        // CORRECCIÓN DEL ID PARA LOS PEDIDOS
        // ======================================

        productos = datos.map(producto => ({
            // ID REAL NUMÉRICO DE SQL SERVER
            id: Number(producto.IdProducto),

            // CONSERVAR EL CÓDIGO WEB ORIGINAL
            codigoWeb: producto.CodigoWeb || "",

            // ID DE SQL SERVER
            idProducto: Number(producto.IdProducto),

            nombre: producto.Nombre || "",

            precio: Number(producto.Precio),

            categoria: convertirCategoria(producto.Categoria),

            imagen: producto.Imagen || "",

            descripcion: producto.Descripcion || ""

        })).filter(producto =>
            Number.isInteger(producto.id) &&
            producto.id > 0 &&
            producto.nombre &&
            Number.isFinite(producto.precio)
        );

        mostrarCategorias();
        aplicarFiltros();

        console.log("AYLLU: catálogo cargado correctamente.");
        console.log("Productos:", productos.length);
        console.log("Categorías:", categorias.length);

    } catch (error) {
        console.error("Error al cargar el catálogo:", error);

        contenedorProductos.innerHTML = `
            <div class="menu-empty">
                <i class="fa-solid fa-triangle-exclamation"></i>
                <h3>No pudimos cargar nuestra carta</h3>
                <p>Comprueba que el servidor esté funcionando.</p>
                <button type="button" id="btnRecargarProductos">
                    Volver a intentar
                </button>
            </div>
        `;

        document
            .getElementById("btnRecargarProductos")
            ?.addEventListener("click", cargarProductos);
    }
}

// ==========================================
// MOSTRAR PRODUCTOS
// ==========================================

function mostrarProductos(lista) {
    if (!contenedorProductos) return;

    if (lista.length === 0) {
        contenedorProductos.innerHTML = `
            <div class="menu-empty">
                <i class="fa-solid fa-utensils"></i>
                <p>No encontramos productos con esa búsqueda.</p>
            </div>
        `;
        return;
    }

    contenedorProductos.innerHTML = lista.map(producto => {
        const nombre = escaparHTML(producto.nombre);
        const descripcion = escaparHTML(producto.descripcion);
        const imagen = escaparHTML(
            obtenerRutaImagen(producto.imagen)
        );

        const id = escaparHTML(producto.id);

        return `
            <article class="product-card">

                <div class="product-image">

                    ${
                        imagen
                        ? `
                            <img
                                src="${imagen}"
                                alt="${nombre}"
                                loading="lazy"
                                onerror="
                                    this.style.display='none';
                                    this.parentElement.classList.add('image-placeholder');
                                "
                            >
                        `
                        : `
                            <div class="image-placeholder">
                                <i class="fa-solid fa-utensils"></i>
                            </div>
                        `
                    }

                </div>

                <div class="product-info">

                    <h3>${nombre}</h3>

                    ${
                        descripcion
                        ? `<p>${descripcion}</p>`
                        : ""
                    }

                    <div class="product-bottom">

                        <span class="product-price">
                            S/ ${producto.precio.toFixed(2)}
                        </span>

                        <button
                            class="btn-add-cart"
                            type="button"
                            data-product-id="${id}">

                            <i class="fas fa-cart-plus"></i>

                            Agregar

                        </button>

                    </div>

                </div>

            </article>
        `;
    }).join("");
}

// ==========================================
// EVENTOS DE FILTROS Y CARRITO
// ==========================================

function configurarEventosCatalogo() {

    if (contenedorFiltros) {
        contenedorFiltros.addEventListener("click", evento => {

            const boton = evento.target.closest("[data-filter]");

            if (!boton) return;

            contenedorFiltros
                .querySelectorAll("[data-filter]")
                .forEach(btn => btn.classList.remove("active"));

            boton.classList.add("active");

            categoriaActual = boton.dataset.filter;

            aplicarFiltros();
        });
    }

    if (buscador) {
        buscador.addEventListener("input", aplicarFiltros);
    }

    if (contenedorProductos) {
        contenedorProductos.addEventListener("click", evento => {

            const boton = evento.target.closest("[data-product-id]");

            if (!boton) return;

            if (typeof agregarAlCarrito !== "function") {
                console.error(
                    "No se encontró la función agregarAlCarrito."
                );
                return;
            }

            agregarAlCarrito(boton.dataset.productId);
        });
    }
}

// ==========================================
// APLICAR FILTROS Y BÚSQUEDA
// ==========================================

function aplicarFiltros() {

    const texto = buscador
        ? buscador.value.toLowerCase().trim()
        : "";

    const resultado = productos.filter(producto => {

        const coincideCategoria =
            categoriaActual === "todos" ||
            producto.categoria === categoriaActual;

        const contenido = (
            producto.nombre + " " +
            producto.descripcion
        ).toLowerCase();

        const coincideTexto = contenido.includes(texto);

        return coincideCategoria && coincideTexto;
    });

    mostrarProductos(resultado);
}

// ==========================================
// INICIAR CATÁLOGO
// ==========================================

configurarEventosCatalogo();
cargarProductos();
