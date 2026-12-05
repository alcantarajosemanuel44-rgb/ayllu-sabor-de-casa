
/* ==========================================
   AYLLU RESTAURANT
   JAVASCRIPT GENERAL DE LA PÁGINA
========================================== */

// ==========================================
// INICIAR APLICACIÓN
// ==========================================

document.addEventListener("DOMContentLoaded", () => {

    inicializarNavegacion();
    inicializarCierreVentanas();
    inicializarAnimaciones();
    inicializarEnlaces();

    console.log("AYLLU RESTAURANT iniciado correctamente.");

});


// ==========================================
// NAVEGACIÓN
// ==========================================

function inicializarNavegacion() {

    const menuBoton = document.querySelector(".menu-toggle");
    const navegacion = document.querySelector(".nav-links");

    if (!menuBoton || !navegacion) return;

    menuBoton.addEventListener("click", () => {

        const abierto = navegacion.classList.toggle("active");

        menuBoton.setAttribute("aria-expanded", abierto);

    });

    navegacion.querySelectorAll("a").forEach(enlace => {

        enlace.addEventListener("click", () => {

            navegacion.classList.remove("active");
            menuBoton.setAttribute("aria-expanded", "false");

        });

    });

}


// ==========================================
// CERRAR CARRITO Y FORMULARIO
// ==========================================

function inicializarCierreVentanas() {

    const carrito = document.getElementById("cartSidebar");
    const formulario = document.getElementById("checkoutOverlay");

    // Cerrar haciendo clic fuera del formulario

    if (formulario) {

        formulario.addEventListener("click", event => {

            if (event.target === formulario) {
                cerrarFormularioPedido();
            }

        });

    }

    // Cerrar ventanas con la tecla ESC

    document.addEventListener("keydown", event => {

        if (event.key === "Escape") {

            if (formulario?.classList.contains("active")) {

                cerrarFormularioPedido();

            } else if (carrito?.classList.contains("active")) {

                cerrarCarrito();

            }

        }

    });

}


// ==========================================
// ANIMACIONES AL DESPLAZARSE
// ==========================================

function inicializarAnimaciones() {

    const elementos = document.querySelectorAll(
        ".benefit-item, .product-card, .promo-small, .experience-content"
    );

    if (!("IntersectionObserver" in window)) return;

    const observador = new IntersectionObserver((entradas, observer) => {

        entradas.forEach(entrada => {

            if (entrada.isIntersecting) {

                entrada.target.classList.add("visible");

                observer.unobserve(entrada.target);

            }

        });

    }, {
        threshold: 0.12
    });

    elementos.forEach(elemento => {

        elemento.classList.add("reveal");

        observador.observe(elemento);

    });

}


// ==========================================
// ENLACES Y NAVEGACIÓN ACTIVA
// ==========================================

function inicializarEnlaces() {

    const paginaActual = window.location.pathname.split("/").pop() || "index.html";

    document.querySelectorAll(".nav-links a").forEach(enlace => {

        const destino = enlace.getAttribute("href");

        if (destino === paginaActual) {

            enlace.classList.add("active");

        } else {

            enlace.classList.remove("active");

        }

    });

}
