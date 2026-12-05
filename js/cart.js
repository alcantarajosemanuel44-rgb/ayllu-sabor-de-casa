
// ==========================================
// AYLLU RESTAURANT - CARRITO DE COMPRAS
// ==========================================

const NUMERO_WHATSAPP = "51938411599";
const API_URL = "http://localhost:3000";

let carrito = JSON.parse(localStorage.getItem("aylluCarrito")) || [];

// ==========================================
// UTILIDADES
// ==========================================

function escaparHTML(texto) {
    return String(texto ?? "").replace(/[&<>"']/g, caracter => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[caracter]);
}

function formatoPrecio(precio) {
    return Number(precio || 0).toFixed(2);
}

// ==========================================
// GUARDAR CARRITO
// ==========================================

function guardarCarrito() {
    localStorage.setItem("aylluCarrito", JSON.stringify(carrito));
    actualizarCarrito();
}

// ==========================================
// AGREGAR PRODUCTO
// ==========================================

function agregarAlCarrito(idProducto) {
    const producto = productos.find(p => String(p.id) === String(idProducto));

    if (!producto) {
        alert("No encontramos este producto.");
        return;
    }

    const existente = carrito.find(item => String(item.id) === String(idProducto));

    if (existente) {
        existente.cantidad++;
    } else {
        carrito.push({
            id: producto.id,
            nombre: producto.nombre,
            precio: Number(producto.precio),
            cantidad: 1
        });
    }

    guardarCarrito();
    abrirCarrito();
}

// ==========================================
// AUMENTAR CANTIDAD
// ==========================================

function aumentarCantidad(idProducto) {
    const producto = carrito.find(item => String(item.id) === String(idProducto));

    if (producto) {
        producto.cantidad++;
        guardarCarrito();
    }
}

// ==========================================
// DISMINUIR CANTIDAD
// ==========================================

function disminuirCantidad(idProducto) {
    const producto = carrito.find(item => String(item.id) === String(idProducto));

    if (!producto) return;

    producto.cantidad--;

    if (producto.cantidad <= 0) {
        eliminarDelCarrito(idProducto);
    } else {
        guardarCarrito();
    }
}

// ==========================================
// ELIMINAR PRODUCTO
// ==========================================

function eliminarDelCarrito(idProducto) {
    carrito = carrito.filter(item => String(item.id) !== String(idProducto));
    guardarCarrito();
}

// ==========================================
// CALCULAR TOTAL VISUAL
// ==========================================

function calcularTotal() {
    return carrito.reduce(
        (total, item) => total + Number(item.precio) * Number(item.cantidad),
        0
    );
}

// ==========================================
// ACTUALIZAR INTERFAZ DEL CARRITO
// ==========================================

function actualizarCarrito() {
    const contenedor = document.getElementById("cartItems");
    const totalElemento = document.getElementById("cartTotal");
    const contador = document.getElementById("cart-count");

    const cantidadTotal = carrito.reduce(
        (total, item) => total + Number(item.cantidad),
        0
    );

    if (contador) {
        contador.textContent = cantidadTotal;
    }

    if (totalElemento) {
        totalElemento.textContent = `S/ ${formatoPrecio(calcularTotal())}`;
    }

    if (!contenedor) return;

    if (carrito.length === 0) {
        contenedor.innerHTML = `
            <div class="cart-empty">
                <i class="fas fa-shopping-basket"></i>
                <p>Tu carrito está vacío.</p>
                <span>¡Agrega tus platos favoritos!</span>
            </div>
        `;
        return;
    }

    contenedor.innerHTML = carrito.map(item => `
        <div class="cart-item">

            <div class="cart-item-info">

                <h4>${escaparHTML(item.nombre)}</h4>

                <p>
                    S/ ${formatoPrecio(item.precio * item.cantidad)}
                </p>

                <div class="cart-quantity">

                    <button
                        type="button"
                        onclick="disminuirCantidad('${escaparHTML(item.id)}')">
                        −
                    </button>

                    <span>${Number(item.cantidad)}</span>

                    <button
                        type="button"
                        onclick="aumentarCantidad('${escaparHTML(item.id)}')">
                        +
                    </button>

                </div>

            </div>

            <button
                class="cart-remove"
                type="button"
                onclick="eliminarDelCarrito('${escaparHTML(item.id)}')"
                title="Eliminar producto">

                <i class="fas fa-trash"></i>

            </button>

        </div>
    `).join("");
}

// ==========================================
// ABRIR Y CERRAR CARRITO
// ==========================================

function abrirCarrito() {
    const sidebar = document.getElementById("cartSidebar");

    if (sidebar) {
        sidebar.classList.add("active");
    }
}

function cerrarCarrito() {
    const sidebar = document.getElementById("cartSidebar");

    if (sidebar) {
        sidebar.classList.remove("active");
    }
}

// ==========================================
// ABRIR FORMULARIO DEL CLIENTE
// ==========================================

function abrirFormularioPedido() {

    if (carrito.length === 0) {
        alert("Tu carrito está vacío. Agrega algún producto.");
        return;
    }

    const formulario = document.getElementById("checkoutOverlay");

    if (!formulario) {
        alert("No encontramos el formulario de pedido.");
        return;
    }

    cerrarCarrito();
    formulario.classList.add("active");
}

// ==========================================
// CERRAR FORMULARIO
// ==========================================

function cerrarFormularioPedido() {
    const formulario = document.getElementById("checkoutOverlay");

    if (formulario) {
        formulario.classList.remove("active");
    }
}

// ==========================================
// CONFIGURAR DELIVERY Y RECOJO
// ==========================================

function configurarTipoPedido() {

    const tipoPedido = document.getElementById("tipoPedido");
    const datosDelivery = document.getElementById("datosDelivery");
    const direccion = document.getElementById("clienteDireccion");

    if (!tipoPedido || !datosDelivery || !direccion) return;

    function actualizarCampos() {
        const esDelivery = tipoPedido.value === "delivery";

        datosDelivery.style.display = esDelivery ? "block" : "none";
        direccion.required = esDelivery;
    }

    tipoPedido.addEventListener("change", actualizarCampos);
    actualizarCampos();
}

// ==========================================
// CONSTRUIR MENSAJE DE WHATSAPP
// ==========================================

function construirMensajePedido(datos, pedidoId, totalServidor) {

    let mensaje = "🍽️ *NUEVO PEDIDO - AYLLU RESTAURANT*\n";
    mensaje += "━━━━━━━━━━━━━━━━━━\n\n";

    mensaje += `🧾 *Pedido N.º ${pedidoId}*\n\n`;

    mensaje += "👤 *DATOS DEL CLIENTE*\n";
    mensaje += `Nombre: ${datos.nombre}\n`;
    mensaje += `Celular: ${datos.celular}\n`;
    mensaje += `Modalidad: ${datos.tipoPedido === "delivery" ? "Delivery" : "Recojo en local"}\n`;
    mensaje += `Método de pago: ${datos.metodoPago}\n`;

    if (datos.tipoPedido === "delivery") {
        mensaje += `Dirección: ${datos.direccion}\n`;
        mensaje += `Referencia: ${datos.referencia || "No indicada"}\n`;
    }

    mensaje += `Indicaciones: ${datos.observaciones || "Ninguna"}\n\n`;

    mensaje += "🛒 *DETALLE DEL PEDIDO*\n";
    mensaje += "━━━━━━━━━━━━━━━━━━\n";

    carrito.forEach(item => {
        mensaje += `🍽️ ${item.nombre}\n`;
        mensaje += `Cantidad: ${item.cantidad}\n`;
        mensaje += `Precio unitario referencial: S/ ${formatoPrecio(item.precio)}\n`;
        mensaje += `Subtotal referencial: S/ ${formatoPrecio(item.precio * item.cantidad)}\n\n`;
    });

    mensaje += "━━━━━━━━━━━━━━━━━━\n";
    mensaje += `💰 *TOTAL REGISTRADO: S/ ${formatoPrecio(totalServidor)}*\n`;
    mensaje += "━━━━━━━━━━━━━━━━━━\n\n";
    mensaje += "Por favor, confirmen mi pedido y el costo del delivery, si corresponde. ¡Gracias!";

    return mensaje;
}

// ==========================================
// REGISTRAR PEDIDO EN SQL SERVER
// ==========================================

async function enviarPedidoCliente(event) {

    event.preventDefault();

    if (carrito.length === 0) {
        alert("Tu carrito está vacío.");
        cerrarFormularioPedido();
        return;
    }

    const formulario = document.getElementById("checkoutForm");
    const botonEnviar = formulario?.querySelector('[type="submit"]');

    const nombre = document.getElementById("clienteNombre").value.trim();
    const celular = document.getElementById("clienteCelular").value.trim();
    const tipoPedido = document.getElementById("tipoPedido").value;
    const direccion = document.getElementById("clienteDireccion").value.trim();
    const referencia = document.getElementById("clienteReferencia").value.trim();
    const observaciones = document.getElementById("clienteIndicaciones").value.trim();

    // Este selector debe agregarse al HTML.
    const selectorPago = document.getElementById("metodoPago");
    const metodoPago = selectorPago ? selectorPago.value : "";

    // ======================================
    // VALIDACIONES
    // ======================================

    if (!nombre) {
        alert("Ingresa tu nombre y apellidos.");
        return;
    }

    if (!/^[0-9]{9}$/.test(celular)) {
        alert("Ingresa un número de celular válido de 9 dígitos.");
        return;
    }

    if (tipoPedido === "delivery" && !direccion) {
        alert("Ingresa la dirección donde recibirás tu pedido.");
        return;
    }

    if (!["delivery", "recojo"].includes(tipoPedido)) {
        alert("Selecciona una modalidad de pedido válida.");
        return;
    }

    if (!["Efectivo", "Yape", "Transferencia"].includes(metodoPago)) {
        alert("Selecciona un método de pago.");
        return;
    }

    if (carrito.some(item =>
        !Number.isInteger(Number(item.cantidad)) ||
        Number(item.cantidad) <= 0 ||
        !Number.isInteger(Number(item.id))
    )) {
        alert("Hay productos con datos inválidos en tu carrito.");
        return;
    }

    const datos = {
        nombre,
        celular,
        tipoPedido,
        direccion,
        referencia,
        metodoPago,
        observaciones
    };

    // Abrimos una ventana para evitar que el navegador
    // bloquee WhatsApp después de la petición al servidor.
    const ventanaWhatsApp = window.open("about:blank", "_blank");

    if (botonEnviar) {
        botonEnviar.disabled = true;
        botonEnviar.textContent = "Registrando pedido...";
    }

    try {

        // ==================================
        // ENVIAR PEDIDO AL BACKEND
        // ==================================

        const respuesta = await fetch(`${API_URL}/api/pedidos`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                ...datos,
                productos: carrito.map(item => ({
                    id: Number(item.id),
                    cantidad: Number(item.cantidad)
                }))
            })
        });

        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.mensaje || resultado.error || "No se pudo registrar el pedido.");
        }

        const pedidoId = resultado.IdPedido ?? resultado.idPedido;
        const totalServidor = resultado.Total ?? resultado.total;

        if (!pedidoId || totalServidor === undefined || totalServidor === null) {
            throw new Error("El servidor no devolvió correctamente los datos del pedido.");
        }

        // ==================================
        // CREAR MENSAJE DE WHATSAPP
        // ==================================

        const mensaje = construirMensajePedido(
            datos,
            pedidoId,
            totalServidor
        );

        const enlace = `https://wa.me/${NUMERO_WHATSAPP}?text=${encodeURIComponent(mensaje)}`;

        // ==================================
        // LIMPIAR CARRITO TRAS REGISTRO
        // ==================================

        carrito = [];
        guardarCarrito();

        cerrarFormularioPedido();

        alert(`¡Pedido N.º ${pedidoId} registrado correctamente! Ahora confirma tu pedido por WhatsApp.`);

        // Abrir WhatsApp
        if (ventanaWhatsApp && !ventanaWhatsApp.closed) {
            ventanaWhatsApp.location.href = enlace;
        } else {
            window.location.href = enlace;
        }

    } catch (error) {

        if (ventanaWhatsApp && !ventanaWhatsApp.closed) {
            ventanaWhatsApp.close();
        }

        console.error("Error al registrar pedido:", error);

        alert(
            "No pudimos registrar tu pedido.\n\n" +
            error.message +
            "\n\nTu carrito se ha conservado. Inténtalo nuevamente."
        );

    } finally {

        if (botonEnviar) {
            botonEnviar.disabled = false;
            botonEnviar.textContent = "Enviar pedido por WhatsApp";
        }

    }
}

// ==========================================
// INICIAR CARRITO Y FORMULARIO
// ==========================================

document.addEventListener("DOMContentLoaded", function () {

    actualizarCarrito();
    configurarTipoPedido();

    const formulario = document.getElementById("checkoutForm");

    if (formulario) {
        formulario.addEventListener("submit", enviarPedidoCliente);
    }

});
