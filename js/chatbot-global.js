
document.addEventListener("DOMContentLoaded", () => {

    // =====================================
    // 1. CREAR CHATBOT AUTOMÁTICAMENTE
    // =====================================

    if (document.querySelector(".chatbot-widget")) return;

    const estructuraChatbot = `
        <div class="chatbot-widget">

            <button id="chatbot-toggle" class="chatbot-toggle"
                aria-label="Abrir asistente virtual">
                <span>💬</span>
            </button>

            <section id="chatbot-window" class="chatbot-window">

                <div class="chatbot-header">
                    <div class="chatbot-avatar">A</div>

                    <div class="chatbot-title">
                        <h3>AYLLU RESTAURANT</h3>
                        <span>● Asistente virtual</span>
                    </div>

                    <button id="chatbot-close" class="chatbot-close"
                        aria-label="Cerrar chatbot">×</button>
                </div>

                <div id="chatbot-messages" class="chatbot-messages"></div>

                <div class="chatbot-footer">
                    <p>Atención virtual de AYLLU</p>
                </div>

            </section>
        </div>
    `;

    document.body.insertAdjacentHTML("beforeend", estructuraChatbot);


    // =====================================
    // 2. ELEMENTOS Y DATOS
    // =====================================

    const boton = document.getElementById("chatbot-toggle");
    const ventana = document.getElementById("chatbot-window");
    const cerrar = document.getElementById("chatbot-close");
    const mensajes = document.getElementById("chatbot-messages");

    const WHATSAPP = "51938411599";

    const DIRECCION =
        "La Esperanza, parte alta, Trujillo. Fraternidad II Etapa, Mz. 28, Lt. 14.";

    const REFERENCIA =
        "Desde el Puente Capricornio, 6 cuadras hacia arriba y 1 cuadra y media a la derecha.";

    const HORARIO = "Todos los días de 5:00 p. m. a 11:30 p. m.";

    const URL_MAPA =
        "https://www.google.com/maps/search/?api=1&query=Fraternidad+II+Etapa+Mz+28+Lt+14+La+Esperanza+Trujillo+Peru";


    // =====================================
    // 3. ABRIR Y CERRAR CHAT
    // =====================================

    boton.addEventListener("click", () => {
        ventana.classList.toggle("active");
    });

    cerrar.addEventListener("click", () => {
        ventana.classList.remove("active");
    });


    // =====================================
    // 4. AGREGAR MENSAJES
    // =====================================

    function agregarMensaje(texto, tipo = "bot") {

        const mensaje = document.createElement("div");

        mensaje.className = `chat-message ${tipo}`;
        mensaje.textContent = texto;

        mensajes.appendChild(mensaje);
        mensajes.scrollTop = mensajes.scrollHeight;

    }


    // =====================================
    // 5. AGREGAR ENLACES
    // =====================================

    function agregarEnlace(texto, url) {

        const contenedor = document.createElement("div");
        contenedor.className = "chat-message bot";

        const enlace = document.createElement("a");

        enlace.href = url;
        enlace.textContent = texto;
        enlace.target = "_blank";
        enlace.rel = "noopener noreferrer";

        contenedor.appendChild(enlace);
        mensajes.appendChild(contenedor);

        mensajes.scrollTop = mensajes.scrollHeight;
    }


    // =====================================
    // 6. MENÚ DE OPCIONES
    // =====================================

    function mostrarOpciones() {

        const anterior = mensajes.querySelector(".chat-options");

        if (anterior) anterior.remove();

        const contenedor = document.createElement("div");
        contenedor.className = "chat-message bot chat-options";

        const etiqueta = document.createElement("p");
        etiqueta.textContent = "¿En qué podemos ayudarte?";

        contenedor.appendChild(etiqueta);

        const select = document.createElement("select");
        select.className = "chat-select";

        const inicial = document.createElement("option");

        inicial.value = "";
        inicial.textContent = "Selecciona una opción...";

        select.appendChild(inicial);

        const opciones = [
            ["📖 Ver nuestra carta", "carta"],
            ["🔥 Ver promociones", "promociones"],
            ["🛵 Solicitar delivery", "delivery"],
            ["📍 Dirección del restaurante", "direccion"],
            ["📌 Compartir mi ubicación", "ubicacion"],
            ["🕒 Horarios de atención", "horario"],
            ["💳 Métodos de pago", "pagos"],
            ["💬 Hablar por WhatsApp", "whatsapp"]
        ];

        opciones.forEach(([nombre, valor]) => {

            const opcion = document.createElement("option");

            opcion.value = valor;
            opcion.textContent = nombre;

            select.appendChild(opcion);
        });

        select.addEventListener("change", () => {

            const valor = select.value;

            if (!valor) return;

            select.disabled = true;

            ejecutarOpcion(valor);
        });

        contenedor.appendChild(select);
        mensajes.appendChild(contenedor);

        mensajes.scrollTop = mensajes.scrollHeight;
    }


    // =====================================
    // 7. COMPARTIR UBICACIÓN
    // =====================================

    function compartirUbicacion() {

        if (!navigator.geolocation) {

            agregarMensaje(
                "Tu navegador no permite obtener la ubicación. Puedes compartirla por WhatsApp."
            );

            agregarEnlace(
                "Compartir por WhatsApp",
                `https://wa.me/${WHATSAPP}?text=${encodeURIComponent("Hola AYLLU, deseo solicitar delivery. ¿Cómo puedo compartir mi ubicación?")}`
            );

            return;
        }

        agregarMensaje(
            "📍 Necesitamos tu ubicación actual para coordinar tu delivery. Tu navegador te solicitará permiso."
        );

        navigator.geolocation.getCurrentPosition(

            (posicion) => {

                const lat = posicion.coords.latitude;
                const lon = posicion.coords.longitude;

                const mapa = `https://www.google.com/maps?q=${lat},${lon}`;

                agregarMensaje(
                    "¡Perfecto! Obtuvimos tu ubicación. Ahora puedes enviarla al restaurante. 📍"
                );

                agregarEnlace("Ver mi ubicación en el mapa", mapa);

                const mensaje = encodeURIComponent(
                    `Hola AYLLU RESTAURANT, deseo solicitar delivery.\nMi ubicación actual es: ${mapa}`
                );

                agregarEnlace(
                    "📲 Enviar ubicación por WhatsApp",
                    `https://wa.me/${WHATSAPP}?text=${mensaje}`
                );

            },

            () => {

                agregarMensaje(
                    "No pudimos obtener tu ubicación. Puedes compartirla manualmente por WhatsApp."
                );

                agregarEnlace(
                    "📲 Compartir ubicación por WhatsApp",
                    `https://wa.me/${WHATSAPP}?text=${encodeURIComponent("Hola AYLLU, deseo solicitar delivery y compartir mi ubicación.")}`
                );

            },

            {
                enableHighAccuracy: true,
                timeout: 15000,
                maximumAge: 0
            }
        );
    }


    // =====================================
    // 8. EJECUTAR OPCIONES
    // =====================================

    function ejecutarOpcion(opcion) {

        switch (opcion) {

            case "carta":

                agregarMensaje(
                    "¡Claro! 🍽️ Aquí puedes consultar todos nuestros platos y precios."
                );

                agregarEnlace(
                    "📖 ABRIR CARTA DE AYLLU",
                    "menu.html"
                );

                break;

            case "promociones":

                agregarMensaje(
                    "🔥 ¡Tenemos opciones deliciosas! Revisa nuestras promociones."
                );

                agregarEnlace(
                    "VER PROMOCIONES",
                    "promociones.html"
                );

                break;

            case "delivery":

                agregarMensaje(
                    "¡Perfecto! 🛵 Realizamos delivery. El costo de envío se coordina directamente con el restaurante."
                );

                agregarEnlace(
                    "📲 Coordinar delivery por WhatsApp",
                    `https://wa.me/${WHATSAPP}?text=${encodeURIComponent("Hola AYLLU, deseo solicitar delivery.")}`
                );

                agregarMensaje(
                    "También puedes compartir tu ubicación desde el menú de opciones."
                );

                break;

            case "direccion":

                agregarMensaje(
                    `📍 Nos encontramos en ${DIRECCION}\n\nReferencia: ${REFERENCIA}`
                );

                agregarEnlace("VER EN GOOGLE MAPS", URL_MAPA);

                break;

            case "ubicacion":

                compartirUbicacion();

                break;

            case "horario":

                agregarMensaje(
                    `🕒 Nuestro horario de atención es: ${HORARIO}`
                );

                break;

            case "pagos":

                agregarMensaje(
                    "💳 Aceptamos efectivo, Yape y transferencias bancarias."
                );

                break;

            case "whatsapp":

                agregarMensaje(
                    "¡Estamos listos para atenderte! Escríbenos directamente. 📲"
                );

                agregarEnlace(
                    "CONTACTAR CON AYLLU",
                    `https://wa.me/${WHATSAPP}`
                );

                break;
        }

        mostrarOpciones();
    }


    // =====================================
    // 9. BIENVENIDA
    // =====================================

    agregarMensaje(
        "¡Hola! 👋 Bienvenido a AYLLU RESTAURANT. Soy tu asistente virtual y estoy aquí para ayudarte con nuestra carta, promociones y pedidos."
    );

    mostrarOpciones();

});
