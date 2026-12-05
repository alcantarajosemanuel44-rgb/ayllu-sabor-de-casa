require("dotenv").config();
// ========================================
// VALIDAR CONFIGURACIÓN JWT
// ========================================

if (
    !process.env.JWT_SECRET ||
    process.env.JWT_SECRET.length < 32
) {
    console.error(
        "ERROR: JWT_SECRET no está configurada o tiene menos de 32 caracteres."
    );

    process.exit(1);
}
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const OpenAI = require("openai");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const { conectarDB, sql } = require("./config/database");

const app = express();

// ========================================
// SEGURIDAD GENERAL DEL SERVIDOR
// ========================================

// Cabeceras de seguridad HTTP
app.use(helmet({
    contentSecurityPolicy: false
}));

// Orígenes autorizados para consumir la API
const origenesPermitidos = [
    "http://localhost:5500",
    "http://127.0.0.1:5500",
    "http://localhost:5501",
    "http://127.0.0.1:5501",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173"
];

if (process.env.FRONTEND_URL) {
    origenesPermitidos.push(process.env.FRONTEND_URL);
}

app.use(cors({
    origin: (origin, callback) => {
        // Permitir solicitudes sin Origin, como algunas
        // peticiones desde herramientas de servidor.
        if (!origin || origenesPermitidos.includes(origin)) {
            return callback(null, true);
        }

        return callback(new Error("Origen no autorizado por CORS."));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
}));

// Limitar el tamaño de las peticiones JSON
app.use(express.json({
    limit: "1mb"
}));
// ========================================
// CONFIGURAR FOTOGRAFÍAS
// ========================================

const carpetaUploads = path.join(__dirname, "uploads", "productos");

fs.mkdirSync(carpetaUploads, { recursive: true });

app.use("/uploads", express.static(path.join(__dirname, "uploads")));

const almacenamientoImagenes = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, carpetaUploads);
    },

    filename: (req, file, cb) => {
        const extensiones = {
            "image/jpeg": ".jpg",
            "image/png": ".png",
            "image/webp": ".webp"
        };

        const extension = extensiones[file.mimetype];

        cb(
            null,
            `producto-${Date.now()}-${Math.round(Math.random() * 1e9)}${extension}`
        );
    }
});

const subirImagen = multer({
    storage: almacenamientoImagenes,
    limits: {
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const permitidos = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (!permitidos.includes(file.mimetype)) {
            return cb(
                new Error("Formato no permitido. Usa JPG, PNG o WEBP.")
            );
        }

        cb(null, true);
    }
});

// ========================================
// CONFIGURAR FOTOGRAFÍAS DE PROMOCIONES
// ========================================

const carpetaPromociones = path.join(
    __dirname,
    "uploads",
    "promociones"
);

fs.mkdirSync(carpetaPromociones, { recursive: true });

const almacenamientoPromociones = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, carpetaPromociones);
    },

    filename: (req, file, cb) => {
        const extensiones = {
            "image/jpeg": ".jpg",
            "image/png": ".png",
            "image/webp": ".webp"
        };

        const extension = extensiones[file.mimetype];

        cb(
            null,
            `promocion-${Date.now()}-${Math.round(Math.random() * 1e9)}${extension}`
        );
    }
});

const subirImagenPromocion = multer({
    storage: almacenamientoPromociones,
    limits: {
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const permitidos = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (!permitidos.includes(file.mimetype)) {
            return cb(
                new Error("Formato no permitido. Usa JPG, PNG o WEBP.")
            );
        }

        cb(null, true);
    }
});
// ========================================
// VERIFICAR CONTENIDO REAL DE LAS IMÁGENES
// ========================================

async function verificarImagenReal(req, res, next) {
    if (!req.file) {
        return next();
    }

    try {
        const { fileTypeFromFile } = await import("file-type");

        const tipoReal = await fileTypeFromFile(req.file.path);

        const tiposPermitidos = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (
            !tipoReal ||
            !tiposPermitidos.includes(tipoReal.mime) ||
            tipoReal.mime !== req.file.mimetype
        ) {
            await fs.promises.unlink(req.file.path);

            return res.status(400).json({
                mensaje: "El archivo no es una imagen válida JPG, PNG o WEBP."
            });
        }

        next();

    } catch (error) {
        if (req.file && req.file.path) {
            try {
                await fs.promises.unlink(req.file.path);
            } catch (_) {}
        }

        console.error("Error al verificar imagen:", error.message);

        return res.status(500).json({
            mensaje: "No se pudo verificar la imagen."
        });
    }
}
let db;
let openai = null;

// ========================================
// OPENAI OPCIONAL
// ========================================

if (process.env.OPENAI_API_KEY) {
    openai = new OpenAI({
        apiKey: process.env.OPENAI_API_KEY
    });
}

// ========================================
// FUNCIONES AUXILIARES
// ========================================

function validarTexto(valor, maximo) {
    return typeof valor === "string" &&
        valor.trim().length > 0 &&
        valor.trim().length <= maximo;
}

function validarId(valor) {
    return Number.isInteger(Number(valor)) &&
        Number(valor) > 0;
}

function validarPrecio(valor) {
    return valor !== undefined &&
        valor !== null &&
        Number.isFinite(Number(valor)) &&
        Number(valor) >= 0;
}

 // ========================================
 // REGISTRO INICIAL INSTITUCIONAL AYLLU
 // ========================================

app.post("/api/auth/setup", async (req, res) => {
        return res.status(403).json({
        mensaje: "La instalación de AYLLU ya está cerrada."
    });
    let transaction;

    try {
        const crypto = require("crypto");
        const setupSecret = req.headers["x-setup-secret"];
        const password = req.body.password;

        if (!process.env.SETUP_SECRET || !setupSecret) {
            return res.status(403).json({
                mensaje: "Autorización de instalación requerida."
            });
        }

        const claveCorrecta = Buffer.from(process.env.SETUP_SECRET);
        const claveRecibida = Buffer.from(String(setupSecret));

        if (
            claveCorrecta.length !== claveRecibida.length ||
            !crypto.timingSafeEqual(claveCorrecta, claveRecibida)
        ) {
            return res.status(403).json({
                mensaje: "Clave de instalación incorrecta."
            });
        }

        if (
            typeof password !== "string" ||
            password.length < 16 ||
            password.length > 100 ||
            !/[A-Za-z]/.test(password) ||
            !/[0-9]/.test(password)
        ) {
            return res.status(400).json({
                mensaje: "La contraseña debe tener entre 16 y 100 caracteres e incluir letras y números."
            });
        }

        transaction = new sql.Transaction(db);

        await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);

        const revision = await transaction.request().query(`
            SELECT COUNT(*) AS Total
            FROM dbo.Administradores WITH (UPDLOCK, HOLDLOCK)
        `);

        if (revision.recordset[0].Total > 0) {
            await transaction.rollback();

            return res.status(409).json({
                mensaje: "La instalación institucional ya fue realizada."
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        await transaction.request()
            .input("Usuario", sql.NVarChar(50), "ayllu")
            .input("PasswordHash", sql.NVarChar(255), passwordHash)
            .input("NombreCompleto", sql.NVarChar(150), "AYLLU RESTAURANT")
            .input("Rol", sql.NVarChar(20), "INSTITUCIONAL")
            .query(`
                INSERT INTO dbo.Administradores
                    (Usuario, PasswordHash, NombreCompleto, Rol)
                VALUES
                    (@Usuario, @PasswordHash, @NombreCompleto, @Rol)
            `);

        await transaction.commit();

        res.status(201).json({
            mensaje: "Cuenta institucional AYLLU creada correctamente.",
            usuario: "ayllu",
            rol: "INSTITUCIONAL"
        });

    } catch (error) {
        if (transaction && transaction._aborted !== true) {
            try {
                await transaction.rollback();
            } catch (_) {}
        }

        console.error("Error en instalación institucional:", error.message);

        res.status(500).json({
            mensaje: "No se pudo completar la instalación institucional."
        });
    }
});

// ========================================
// RUTA PRINCIPAL
// ========================================

app.get("/", (req, res) => {
    res.json({
        mensaje: "AYLLU RESTAURANT - API activa",
        baseDatos: db ? "Conectada" : "Desconectada"
    });
});

// ========================================
// VERIFICAR ESTADO
// ========================================

app.get("/api/health", (req, res) => {
    res.json({
        servidor: "Activo",
        baseDatos: db ? "Conectada" : "Desconectada"
    });
});

// ========================================
// CATEGORÍAS PÚBLICAS
// ========================================

app.get("/api/categorias", async (req, res) => {
    try {
        const resultado = await db.request().query(`
            SELECT
                IdCategoria,
                Nombre,
                Estado
            FROM Categorias
            WHERE Estado = 1
            ORDER BY Nombre
        `);

        res.json(resultado.recordset);

    } catch (error) {
        console.error("Error al obtener categorías:", error.message);

        res.status(500).json({
            mensaje: "No se pudieron obtener las categorías."
        });
    }
});

const { rateLimit } = require("express-rate-limit");

// ========================================
// INICIO DE SESIÓN ADMINISTRADORES
// ========================================

const limiteLogin = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        mensaje: "Demasiados intentos. Intenta nuevamente más tarde."
    }
});

app.post("/api/auth/login", limiteLogin, async (req, res) => {
    try {
        const { Usuario, Password } = req.body;

        if (
            !validarTexto(Usuario, 50) ||
            typeof Password !== "string" ||
            Password.length === 0 ||
            Password.length > 100
        ) {
            return res.status(400).json({
                mensaje: "Ingresa usuario y contraseña válidos."
            });
        }

        if (!process.env.JWT_SECRET) {
            return res.status(500).json({
                mensaje: "La configuración de seguridad está incompleta."
            });
        }

        const resultado = await db.request()
            .input("Usuario", sql.NVarChar(50), Usuario.trim())
            .query(`
                SELECT
                    IdAdministrador,
                    Usuario,
                    PasswordHash,
                    NombreCompleto,
                    Rol,
                    Activo
                FROM dbo.Administradores
                WHERE Usuario = @Usuario
            `);

        if (resultado.recordset.length === 0) {
            return res.status(401).json({
                mensaje: "Usuario o contraseña incorrectos."
            });
        }

        const admin = resultado.recordset[0];

        if (!admin.Activo) {
            return res.status(403).json({
                mensaje: "Esta cuenta está desactivada."
            });
        }

        const passwordCorrecta = await bcrypt.compare(
            Password,
            admin.PasswordHash
        );

        if (!passwordCorrecta) {
            return res.status(401).json({
                mensaje: "Usuario o contraseña incorrectos."
            });
        }

        const token = jwt.sign(
            {
                id: admin.IdAdministrador,
                usuario: admin.Usuario,
                rol: admin.Rol
            },
            process.env.JWT_SECRET,
            {
                expiresIn: process.env.JWT_EXPIRES_IN || "8h",
                algorithm: "HS256"
            }
        );

        res.json({
            mensaje: "Inicio de sesión correcto.",
            token,
            administrador: {
                id: admin.IdAdministrador,
                usuario: admin.Usuario,
                nombre: admin.NombreCompleto,
                rol: admin.Rol
            }
        });

    } catch (error) {
        console.error("Error de inicio de sesión:", error.message);

        res.status(500).json({
            mensaje: "No se pudo iniciar sesión."
        });
    }
});
// ========================================
// PROTEGER TODAS LAS RUTAS ADMIN
// ========================================

async function verificarToken(req, res, next) {
    const autorizacion = req.headers.authorization;

    if (!autorizacion || !autorizacion.startsWith("Bearer ")) {
        return res.status(401).json({
            mensaje: "Debes iniciar sesión para acceder."
        });
    }

    const token = autorizacion.split(" ")[1];

    try {
        // 1. Verificar que el token sea válido
        // y que utilice exclusivamente HS256.
        const datosToken = jwt.verify(
            token,
            process.env.JWT_SECRET,
            {
                algorithms: ["HS256"]
            }
        );

        // 2. Consultar el estado y rol actual en SQL Server
        const resultado = await db.request()
            .input("IdAdministrador", sql.Int, datosToken.id)
            .query(`
                SELECT
                    IdAdministrador,
                    Usuario,
                    NombreCompleto,
                    Rol,
                    Activo
                FROM dbo.Administradores
                WHERE IdAdministrador = @IdAdministrador
            `);

        if (resultado.recordset.length === 0) {
            return res.status(401).json({
                mensaje: "La cuenta administradora ya no existe."
            });
        }

        const admin = resultado.recordset[0];

        // 3. Comprobar que la cuenta siga activa
        if (!admin.Activo) {
            return res.status(403).json({
                mensaje: "Tu cuenta está desactivada. Contacta al responsable."
            });
        }

        // 4. Usar siempre los datos actuales de la base de datos
        req.admin = {
            id: admin.IdAdministrador,
            usuario: admin.Usuario,
            nombre: admin.NombreCompleto,
            rol: admin.Rol
        };

        next();

    } catch (error) {
        if (
            error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError"
        ) {
            return res.status(401).json({
                mensaje: "Sesión inválida o expirada."
            });
        }

        console.error("Error al verificar administrador:", error.message);

        return res.status(500).json({
            mensaje: "No se pudo verificar la sesión."
        });
    }
}
// ========================================
// CONTROL DE PERMISOS POR ROL
// ========================================

function permitirRoles(...rolesPermitidos) {
    return (req, res, next) => {

        if (!req.admin || !rolesPermitidos.includes(req.admin.rol)) {
            return res.status(403).json({
                mensaje: "No tienes permisos para realizar esta acción."
            });
        }

        next();
    };
}
app.use("/api/admin", verificarToken);
app.use(
    "/api/admin/restaurante",
    permitirRoles("INSTITUCIONAL", "DUENO")
);
app.use(
    "/api/admin/administradores",
    permitirRoles("INSTITUCIONAL", "DUENO")
);
// ========================================
// LISTAR ADMINISTRADORES
// ========================================

app.get("/api/admin/administradores", async (req, res) => {
    try {
        const resultado = await db.request().query(`
            SELECT
                IdAdministrador,
                Usuario,
                NombreCompleto,
                Rol,
                Activo,
                FechaRegistro
            FROM dbo.Administradores
            ORDER BY IdAdministrador
        `);

        res.json(resultado.recordset);

    } catch (error) {
        console.error("Error al listar administradores:", error.message);

        res.status(500).json({
            mensaje: "No se pudieron listar los administradores."
        });
    }
});

// ========================================
// REGISTRAR ADMINISTRADOR
// ========================================

app.post("/api/admin/administradores", async (req, res) => {
    let transaction;

    try {
        const { Usuario, Password, NombreCompleto, Rol } = req.body;

        if (
            !validarTexto(Usuario, 50) ||
            !validarTexto(NombreCompleto, 150) ||
            typeof Password !== "string" ||
            Password.length < 16 ||
            Password.length > 100
        ) {
            return res.status(400).json({
                mensaje: "Verifica los datos. La contraseña debe tener entre 16 y 100 caracteres."
            });
        }

        if (!["ADMIN", "DUENO"].includes(Rol)) {
            return res.status(400).json({
                mensaje: "El rol seleccionado no es válido."
            });
        }

        // El dueño solamente puede crear cuentas ADMIN.
        if (req.admin.rol === "DUENO" && Rol !== "ADMIN") {
            return res.status(403).json({
                mensaje: "El dueño solamente puede crear administradores."
            });
        }

        transaction = new sql.Transaction(db);
        await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);

        const revision = await transaction.request().query(`
            SELECT
                COUNT(*) AS Total,
                SUM(CASE WHEN Rol = 'DUENO' THEN 1 ELSE 0 END) AS TotalDuenos
            FROM dbo.Administradores WITH (UPDLOCK, HOLDLOCK)
        `);

        if (revision.recordset[0].Total >= 4) {
            await transaction.rollback();
            return res.status(409).json({
                mensaje: "Se alcanzó el límite máximo de 4 cuentas."
            });
        }

        if (
            Rol === "DUENO" &&
            revision.recordset[0].TotalDuenos >= 1
        ) {
            await transaction.rollback();
            return res.status(409).json({
                mensaje: "Ya existe una cuenta de dueño."
            });
        }

        const existente = await transaction.request()
            .input("Usuario", sql.NVarChar(50), Usuario.trim())
            .query(`
                SELECT IdAdministrador
                FROM dbo.Administradores
                WHERE Usuario = @Usuario
            `);

        if (existente.recordset.length > 0) {
            await transaction.rollback();
            return res.status(409).json({
                mensaje: "Ese nombre de usuario ya está registrado."
            });
        }

        const passwordHash = await bcrypt.hash(Password, 12);

        const resultado = await transaction.request()
            .input("Usuario", sql.NVarChar(50), Usuario.trim())
            .input("PasswordHash", sql.NVarChar(255), passwordHash)
            .input("NombreCompleto", sql.NVarChar(150), NombreCompleto.trim())
            .input("Rol", sql.NVarChar(20), Rol)
            .query(`
                INSERT INTO dbo.Administradores
                    (Usuario, PasswordHash, NombreCompleto, Rol)
                OUTPUT
                    INSERTED.IdAdministrador,
                    INSERTED.Usuario,
                    INSERTED.NombreCompleto,
                    INSERTED.Rol,
                    INSERTED.Activo,
                    INSERTED.FechaRegistro
                VALUES
                    (@Usuario, @PasswordHash, @NombreCompleto, @Rol)
            `);

        await transaction.commit();

        res.status(201).json({
            mensaje: "Cuenta creada correctamente.",
            administrador: resultado.recordset[0]
        });

    } catch (error) {
        if (transaction && transaction._aborted !== true) {
            try {
                await transaction.rollback();
            } catch (_) {}
        }

        console.error("Error al registrar administrador:", error.message);

        res.status(500).json({
            mensaje: "No se pudo registrar la cuenta."
        });
    }
});
// ========================================
// ACTIVAR / DESACTIVAR ADMINISTRADOR
// ========================================

app.patch("/api/admin/administradores/:id/estado", async (req, res) => {
    try {
        const { id } = req.params;
        const { Activo } = req.body;

        if (!validarId(id) || typeof Activo !== "boolean") {
            return res.status(400).json({
                mensaje: "ID o estado inválido."
            });
        }

        // No permitir modificar la propia cuenta.
        if (Number(id) === Number(req.admin.id)) {
            return res.status(403).json({
                mensaje: "No puedes desactivar tu propia cuenta."
            });
        }

        const cuenta = await db.request()
            .input("IdAdministrador", sql.Int, Number(id))
            .query(`
                SELECT IdAdministrador, Rol
                FROM dbo.Administradores
                WHERE IdAdministrador = @IdAdministrador
            `);

        if (cuenta.recordset.length === 0) {
            return res.status(404).json({
                mensaje: "Cuenta no encontrada."
            });
        }

        const rolObjetivo = cuenta.recordset[0].Rol;

        // Nunca se puede desactivar la cuenta institucional.
        if (rolObjetivo === "INSTITUCIONAL") {
            return res.status(403).json({
                mensaje: "La cuenta institucional está protegida."
            });
        }

        // El dueño solamente puede administrar cuentas ADMIN.
        if (req.admin.rol === "DUENO" && rolObjetivo !== "ADMIN") {
            return res.status(403).json({
                mensaje: "No puedes modificar esta cuenta."
            });
        }

        const resultado = await db.request()
            .input("IdAdministrador", sql.Int, Number(id))
            .input("Activo", sql.Bit, Activo)
            .query(`
                UPDATE dbo.Administradores
                SET Activo = @Activo
                OUTPUT
                    INSERTED.IdAdministrador,
                    INSERTED.Usuario,
                    INSERTED.Rol,
                    INSERTED.Activo
                WHERE IdAdministrador = @IdAdministrador
            `);

        res.json({
            mensaje: Activo
                ? "Cuenta activada correctamente."
                : "Cuenta desactivada correctamente.",
            administrador: resultado.recordset[0]
        });

    } catch (error) {
        console.error("Error al cambiar estado:", error.message);

        res.status(500).json({
            mensaje: "No se pudo cambiar el estado de la cuenta."
        });
    }
});
// ========================================
// LISTAR TODAS LAS CATEGORÍAS
// ========================================

app.get("/api/admin/categorias", async (req, res) => {
    try {
        const resultado = await db.request().query(`
            SELECT
                C.IdCategoria,
                C.Nombre,
                C.Estado,
                COUNT(P.IdProducto) AS TotalProductos
            FROM Categorias C
            LEFT JOIN Productos P
                ON C.IdCategoria = P.IdCategoria
            GROUP BY
                C.IdCategoria,
                C.Nombre,
                C.Estado
            ORDER BY C.Nombre
        `);

        res.json(resultado.recordset);

    } catch (error) {
        console.error("Error al listar categorías:", error.message);

        res.status(500).json({
            mensaje: "No se pudieron listar las categorías."
        });
    }
});

// ========================================
// REGISTRAR CATEGORÍA
// ========================================

app.post("/api/admin/categorias", async (req, res) => {
    try {
        const { Nombre } = req.body;

        if (!validarTexto(Nombre, 100)) {
            return res.status(400).json({
                mensaje: "El nombre es obligatorio y debe tener máximo 100 caracteres."
            });
        }

        const nombre = Nombre.trim();

        const existente = await db.request()
            .input("Nombre", sql.NVarChar(100), nombre)
            .query(`
                SELECT IdCategoria
                FROM Categorias
                WHERE LOWER(Nombre) = LOWER(@Nombre)
            `);

        if (existente.recordset.length > 0) {
            return res.status(409).json({
                mensaje: "Ya existe una categoría con ese nombre."
            });
        }

        const resultado = await db.request()
            .input("Nombre", sql.NVarChar(100), nombre)
            .query(`
                INSERT INTO Categorias (Nombre, Estado)
                OUTPUT
                    INSERTED.IdCategoria,
                    INSERTED.Nombre,
                    INSERTED.Estado
                VALUES (@Nombre, 1)
            `);

        res.status(201).json({
            mensaje: "Categoría registrada correctamente.",
            categoria: resultado.recordset[0]
        });

    } catch (error) {
        console.error("Error al registrar categoría:", error.message);

        res.status(500).json({
            mensaje: "No se pudo registrar la categoría."
        });
    }
});

// ========================================
// EDITAR CATEGORÍA
// ========================================

app.put("/api/admin/categorias/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const { Nombre } = req.body;

        if (!validarId(id) || !validarTexto(Nombre, 100)) {
            return res.status(400).json({
                mensaje: "Verifica el ID y el nombre de la categoría."
            });
        }

        const resultado = await db.request()
            .input("IdCategoria", sql.Int, Number(id))
            .input("Nombre", sql.NVarChar(100), Nombre.trim())
            .query(`
                UPDATE Categorias
                SET Nombre = @Nombre
                OUTPUT
                    INSERTED.IdCategoria,
                    INSERTED.Nombre,
                    INSERTED.Estado
                WHERE IdCategoria = @IdCategoria
            `);

        if (resultado.recordset.length === 0) {
            return res.status(404).json({
                mensaje: "Categoría no encontrada."
            });
        }

        res.json({
            mensaje: "Categoría actualizada correctamente.",
            categoria: resultado.recordset[0]
        });

    } catch (error) {
        console.error("Error al editar categoría:", error.message);

        res.status(500).json({
            mensaje: "No se pudo actualizar la categoría."
        });
    }
});

// ========================================
// ACTIVAR / DESACTIVAR CATEGORÍA
// ========================================

app.patch("/api/admin/categorias/:id/estado", async (req, res) => {
    try {
        const { id } = req.params;
        const { Estado } = req.body;

        if (!validarId(id) || typeof Estado !== "boolean") {
            return res.status(400).json({
                mensaje: "ID o estado inválido."
            });
        }

        const resultado = await db.request()
            .input("IdCategoria", sql.Int, Number(id))
            .input("Estado", sql.Bit, Estado)
            .query(`
                UPDATE Categorias
                SET Estado = @Estado
                OUTPUT
                    INSERTED.IdCategoria,
                    INSERTED.Nombre,
                    INSERTED.Estado
                WHERE IdCategoria = @IdCategoria
            `);

        if (resultado.recordset.length === 0) {
            return res.status(404).json({
                mensaje: "Categoría no encontrada."
            });
        }

        res.json({
            mensaje: "Estado de categoría actualizado.",
            categoria: resultado.recordset[0]
        });

    } catch (error) {
        console.error("Error al cambiar categoría:", error.message);

        res.status(500).json({
            mensaje: "No se pudo cambiar el estado de la categoría."
        });
    }
});

// ========================================
// PRODUCTOS PÚBLICOS
// ========================================

app.get("/api/productos", async (req, res) => {
    try {
        const resultado = await db.request().query(`
            SELECT
                P.IdProducto,
                P.CodigoWeb,
                P.IdCategoria,
                C.Nombre AS Categoria,
                P.Nombre,
                P.Descripcion,
                P.Precio,
                P.Imagen,
                P.Disponible
            FROM Productos P
            INNER JOIN Categorias C
                ON P.IdCategoria = C.IdCategoria
            WHERE P.Disponible = 1
              AND C.Estado = 1
            ORDER BY C.Nombre, P.Nombre
        `);

        res.json(resultado.recordset);

    } catch (error) {
        console.error("Error al obtener productos:", error.message);

        res.status(500).json({
            mensaje: "No se pudieron obtener los productos."
        });
    }
});

// ========================================
// LISTAR TODOS LOS PRODUCTOS PARA ADMIN
// ========================================

app.get("/api/admin/productos", async (req, res) => {
    try {
        const resultado = await db.request().query(`
            SELECT
                P.IdProducto,
                P.CodigoWeb,
                P.IdCategoria,
                C.Nombre AS Categoria,
                P.Nombre,
                P.Descripcion,
                P.Precio,
                P.Imagen,
                P.Disponible,
                P.FechaRegistro
            FROM Productos P
            INNER JOIN Categorias C
                ON P.IdCategoria = C.IdCategoria
            ORDER BY P.IdProducto DESC
        `);

        res.json(resultado.recordset);

    } catch (error) {
        console.error("Error al listar productos:", error.message);

        res.status(500).json({
            mensaje: "No se pudieron listar los productos."
        });
    }
});

// ========================================
// REGISTRAR PRODUCTO
// ========================================

app.post("/api/admin/productos", async (req, res) => {
    try {
        const {
            IdCategoria,
            Nombre,
            Descripcion,
            Precio,
            Imagen,
            Disponible
        } = req.body;

        if (
            !validarId(IdCategoria) ||
            !validarTexto(Nombre, 150) ||
            !validarPrecio(Precio)
        ) {
            return res.status(400).json({
                mensaje: "Verifica la categoría, el nombre y el precio."
            });
        }

        if (Descripcion != null &&
            (typeof Descripcion !== "string" || Descripcion.length > 500)) {
            return res.status(400).json({
                mensaje: "La descripción debe tener máximo 500 caracteres."
            });
        }

        if (Imagen != null &&
            (typeof Imagen !== "string" || Imagen.length > 255)) {
            return res.status(400).json({
                mensaje: "La ruta de imagen no es válida."
            });
        }

        if (Disponible !== undefined && typeof Disponible !== "boolean") {
            return res.status(400).json({
                mensaje: "El estado de disponibilidad no es válido."
            });
        }

        const categoria = await db.request()
            .input("IdCategoria", sql.Int, Number(IdCategoria))
            .query(`
                SELECT IdCategoria
                FROM Categorias
                WHERE IdCategoria = @IdCategoria
                  AND Estado = 1
            `);

        if (categoria.recordset.length === 0) {
            return res.status(400).json({
                mensaje: "La categoría no existe o está desactivada."
            });
        }

        const resultado = await db.request()
            .input("IdCategoria", sql.Int, Number(IdCategoria))
            .input("Nombre", sql.NVarChar(150), Nombre.trim())
            .input("Descripcion", sql.NVarChar(500), Descripcion || null)
            .input("Precio", sql.Decimal(10, 2), Number(Precio))
            .input("Imagen", sql.NVarChar(255), Imagen || null)
            .input(
                "Disponible",
                sql.Bit,
                Disponible === undefined ? true : Disponible
            )
            .query(`
                INSERT INTO Productos (
                    IdCategoria,
                    Nombre,
                    Descripcion,
                    Precio,
                    Imagen,
                    Disponible
                )
                OUTPUT
                    INSERTED.IdProducto,
                    INSERTED.IdCategoria,
                    INSERTED.Nombre,
                    INSERTED.Descripcion,
                    INSERTED.Precio,
                    INSERTED.Imagen,
                    INSERTED.Disponible
                VALUES (
                    @IdCategoria,
                    @Nombre,
                    @Descripcion,
                    @Precio,
                    @Imagen,
                    @Disponible
                )
            `);

        res.status(201).json({
            mensaje: "Producto registrado correctamente.",
            producto: resultado.recordset[0]
        });

    } catch (error) {
        console.error("Error al registrar producto:", error.message);

        res.status(500).json({
            mensaje: "No se pudo registrar el producto."
        });
    }
});

// ========================================
// EDITAR PRODUCTO
// ========================================

app.put("/api/admin/productos/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const {
            IdCategoria,
            Nombre,
            Descripcion,
            Precio,
            Imagen,
            Disponible
        } = req.body;

        if (
            !validarId(id) ||
            !validarId(IdCategoria) ||
            !validarTexto(Nombre, 150) ||
            !validarPrecio(Precio)
        ) {
            return res.status(400).json({
                mensaje: "Verifica los datos del producto."
            });
        }

        if (Descripcion != null &&
            (typeof Descripcion !== "string" || Descripcion.length > 500)) {
            return res.status(400).json({
                mensaje: "La descripción debe tener máximo 500 caracteres."
            });
        }

        if (Imagen != null &&
            (typeof Imagen !== "string" || Imagen.length > 255)) {
            return res.status(400).json({
                mensaje: "La ruta de imagen no es válida."
            });
        }

        if (Disponible !== undefined && typeof Disponible !== "boolean") {
            return res.status(400).json({
                mensaje: "El estado de disponibilidad no es válido."
            });
        }

        const categoria = await db.request()
            .input("IdCategoria", sql.Int, Number(IdCategoria))
            .query(`
                SELECT IdCategoria
                FROM Categorias
                WHERE IdCategoria = @IdCategoria
                  AND Estado = 1
            `);

        if (categoria.recordset.length === 0) {
            return res.status(400).json({
                mensaje: "La categoría no existe o está desactivada."
            });
        }

        const resultado = await db.request()
            .input("IdProducto", sql.Int, Number(id))
            .input("IdCategoria", sql.Int, Number(IdCategoria))
            .input("Nombre", sql.NVarChar(150), Nombre.trim())
            .input("Descripcion", sql.NVarChar(500), Descripcion || null)
            .input("Precio", sql.Decimal(10, 2), Number(Precio))
            .input("Imagen", sql.NVarChar(255), Imagen || null)
            .input(
                "Disponible",
                sql.Bit,
                Disponible === undefined ? true : Disponible
            )
            .query(`
                UPDATE Productos
                SET
                    IdCategoria = @IdCategoria,
                    Nombre = @Nombre,
                    Descripcion = @Descripcion,
                    Precio = @Precio,
                    Imagen = @Imagen,
                    Disponible = @Disponible
                OUTPUT
                    INSERTED.IdProducto,
                    INSERTED.IdCategoria,
                    INSERTED.Nombre,
                    INSERTED.Descripcion,
                    INSERTED.Precio,
                    INSERTED.Imagen,
                    INSERTED.Disponible
                WHERE IdProducto = @IdProducto
            `);

        if (resultado.recordset.length === 0) {
            return res.status(404).json({
                mensaje: "Producto no encontrado."
            });
        }

        res.json({
            mensaje: "Producto actualizado correctamente.",
            producto: resultado.recordset[0]
        });

    } catch (error) {
        console.error("Error al editar producto:", error.message);

        res.status(500).json({
            mensaje: "No se pudo actualizar el producto."
        });
    }
});

// ========================================
// ACTIVAR / DESACTIVAR PRODUCTO
// ========================================

app.patch("/api/admin/productos/:id/disponibilidad", async (req, res) => {
    try {
        const { id } = req.params;
        const { Disponible } = req.body;

        if (!validarId(id) || typeof Disponible !== "boolean") {
            return res.status(400).json({
                mensaje: "ID o disponibilidad inválida."
            });
        }

        const resultado = await db.request()
            .input("IdProducto", sql.Int, Number(id))
            .input("Disponible", sql.Bit, Disponible)
            .query(`
                UPDATE Productos
                SET Disponible = @Disponible
                OUTPUT
                    INSERTED.IdProducto,
                    INSERTED.Nombre,
                    INSERTED.Disponible
                WHERE IdProducto = @IdProducto
            `);

        if (resultado.recordset.length === 0) {
            return res.status(404).json({
                mensaje: "Producto no encontrado."
            });
        }

        res.json({
            mensaje: "Disponibilidad actualizada correctamente.",
            producto: resultado.recordset[0]
        });

    } catch (error) {
        console.error("Error al cambiar disponibilidad:", error.message);

        res.status(500).json({
            mensaje: "No se pudo cambiar la disponibilidad."
        });
    }
});

// ========================================
// SUBIR / REEMPLAZAR FOTO DE PRODUCTO
// ========================================

app.post("/api/admin/productos/:id/imagen", (req, res) => {

    subirImagen.single("imagen")(req, res, async (error) => {

        if (error) {
            const mensaje = error.code === "LIMIT_FILE_SIZE"
                ? "La imagen supera el límite de 5 MB."
                : error.message;

            return res.status(400).json({ mensaje });
        }

        if (!validarId(req.params.id)) {
            if (req.file) fs.unlink(req.file.path, () => {});

            return res.status(400).json({
                mensaje: "ID de producto inválido."
            });
        }

        if (!req.file) {
            return res.status(400).json({
                mensaje: "Selecciona una imagen."
            });
        }

        // Verificar el contenido real de la imagen
        await verificarImagenReal(req, res, async () => {

            try {
                const rutaImagen = `/uploads/productos/${req.file.filename}`;

                const resultado = await db.request()
                    .input("IdProducto", sql.Int, Number(req.params.id))
                    .input("Imagen", sql.NVarChar(255), rutaImagen)
                    .query(`
                        UPDATE Productos
                        SET Imagen = @Imagen
                        OUTPUT
                            INSERTED.IdProducto,
                            INSERTED.Imagen
                        WHERE IdProducto = @IdProducto
                    `);

                if (resultado.recordset.length === 0) {
                    fs.unlink(req.file.path, () => {});

                    return res.status(404).json({
                        mensaje: "Producto no encontrado."
                    });
                }

                res.json({
                    mensaje: "Fotografía actualizada correctamente.",
                    imagen: rutaImagen,
                    producto: resultado.recordset[0]
                });

            } catch (errorDB) {
                console.error("Error al guardar imagen:", errorDB.message);

                fs.unlink(req.file.path, () => {});

                res.status(500).json({
                    mensaje: "No se pudo guardar la fotografía."
                });
            }
        });
    });
});
/* ==========================================
   AYLLU RESTAURANT - MÓDULO DE PEDIDOS
========================================== */

// REGISTRAR PEDIDO DESDE LA WEB
app.post("/api/pedidos", async (req, res) => {
    const transaction = new sql.Transaction(db);

    try {
        const {
            nombre,
            celular,
            tipoPedido,
            direccion,
            referencia,
            metodoPago,
            observaciones,
            productos
        } = req.body;

        // VALIDACIONES
        if (!validarTexto(nombre, 240)) {
            return res.status(400).json({
                mensaje: "Ingresa tu nombre completo."
            });
        }

        if (!/^[0-9]{9}$/.test(String(celular || ""))) {
            return res.status(400).json({
                mensaje: "El celular debe tener 9 dígitos."
            });
        }

        if (!["delivery", "recojo"].includes(tipoPedido)) {
            return res.status(400).json({
                mensaje: "Tipo de pedido inválido."
            });
        }

        if (tipoPedido === "delivery" &&
            !validarTexto(direccion, 250)) {
            return res.status(400).json({
                mensaje: "La dirección es obligatoria para delivery."
            });
        }

        if (!["Efectivo", "Yape", "Transferencia"].includes(metodoPago)) {
            return res.status(400).json({
                mensaje: "Selecciona un método de pago válido."
            });
        }

        if (!Array.isArray(productos) ||
            productos.length === 0 ||
            productos.length > 50) {
            return res.status(400).json({
                mensaje: "El carrito no contiene productos válidos."
            });
        }

        if (observaciones != null &&
            (typeof observaciones !== "string" ||
             observaciones.length > 500)) {
            return res.status(400).json({
                mensaje: "Las observaciones superan los 500 caracteres."
            });
        }

        // VALIDAR Y AGRUPAR PRODUCTOS
        const cantidades = new Map();

        for (const item of productos) {
            if (!validarId(item.id) ||
                !Number.isInteger(Number(item.cantidad)) ||
                Number(item.cantidad) < 1 ||
                Number(item.cantidad) > 99) {
                return res.status(400).json({
                    mensaje: "Hay productos o cantidades inválidas."
                });
            }

            const id = Number(item.id);
            cantidades.set(
                id,
                (cantidades.get(id) || 0) + Number(item.cantidad)
            );
        }

        await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);

        // BUSCAR CLIENTE POR CELULAR
        const partesNombre = nombre.trim().split(/\s+/);
        const nombres = partesNombre.shift();
        const apellidos = partesNombre.join(" ") || null;

        const clienteResult = await new sql.Request(transaction)
            .input("Telefono", sql.NVarChar(40), celular)
            .input("Nombres", sql.NVarChar(120), nombres)
            .input("Apellidos", sql.NVarChar(120), apellidos)
            .query(`
                SELECT IdCliente
                FROM Clientes WITH (UPDLOCK, HOLDLOCK)
                WHERE Telefono = @Telefono;

                IF @@ROWCOUNT = 0
                BEGIN
                    INSERT INTO Clientes (
                        Nombres,
                        Apellidos,
                        Telefono
                    )
                    VALUES (
                        @Nombres,
                        @Apellidos,
                        @Telefono
                    );
                END;

                SELECT TOP 1 IdCliente
                FROM Clientes
                WHERE Telefono = @Telefono;
            `);

        const idCliente = clienteResult.recordsets[
            clienteResult.recordsets.length - 1
        ][0].IdCliente;

        // CONSULTAR PRECIOS REALES Y DISPONIBILIDAD
        const ids = [...cantidades.keys()];
        const parametros = ids.map((id, index) => `@id${index}`);

        const productosRequest = new sql.Request(transaction);

        ids.forEach((id, index) => {
            productosRequest.input(`id${index}`, sql.Int, id);
        });

        const productosResult = await productosRequest.query(`
            SELECT
                IdProducto,
                Nombre,
                Precio,
                Disponible
            FROM Productos
            WHERE IdProducto IN (${parametros.join(",")});
        `);

        if (productosResult.recordset.length !== ids.length) {
            throw new Error("Uno o más productos ya no existen.");
        }

        const productosBD = new Map(
            productosResult.recordset.map(p => [
                Number(p.IdProducto), p
            ])
        );

        let total = 0;

        const detalle = ids.map(id => {
            const producto = productosBD.get(id);
            const cantidad = cantidades.get(id);

            if (!producto.Disponible) {
                throw new Error(
                    `El producto ${producto.Nombre} no está disponible.`
                );
            }

            const precio = Number(producto.Precio);
            const subtotal = Math.round(
                precio * cantidad * 100
            ) / 100;

            total += subtotal;

            return {
                id,
                cantidad,
                precio,
                subtotal
            };
        });

        total = Math.round(total * 100) / 100;

        // REGISTRAR PEDIDO
        const pedidoResult = await new sql.Request(transaction)
            .input("IdCliente", sql.Int, idCliente)
            .input("TipoPedido", sql.NVarChar(20), tipoPedido)
            .input(
                "Direccion",
                sql.NVarChar(250),
                tipoPedido === "delivery" ? direccion.trim() : null
            )
            .input(
                "Referencia",
                sql.NVarChar(250),
                tipoPedido === "delivery"
                    ? (referencia || "").trim() || null
                    : null
            )
            .input("MetodoPago", sql.NVarChar(30), metodoPago)
            .input(
                "Observaciones",
                sql.NVarChar(500),
                observaciones?.trim() || null
            )
            .input("Total", sql.Decimal(10, 2), total)
            .query(`
                INSERT INTO Pedidos (
                    IdCliente,
                    TipoPedido,
                    Direccion,
                    Referencia,
                    MetodoPago,
                    Observaciones,
                    Total
                )
                OUTPUT INSERTED.IdPedido
                VALUES (
                    @IdCliente,
                    @TipoPedido,
                    @Direccion,
                    @Referencia,
                    @MetodoPago,
                    @Observaciones,
                    @Total
                );
            `);

        const idPedido = pedidoResult.recordset[0].IdPedido;

        // REGISTRAR DETALLES
        for (const item of detalle) {
            await new sql.Request(transaction)
                .input("IdPedido", sql.Int, idPedido)
                .input("IdProducto", sql.Int, item.id)
                .input("Cantidad", sql.Int, item.cantidad)
                .input("PrecioUnitario", sql.Decimal(10, 2), item.precio)
                .input("Subtotal", sql.Decimal(10, 2), item.subtotal)
                .query(`
                    INSERT INTO DetallePedido (
                        IdPedido,
                        IdProducto,
                        Cantidad,
                        PrecioUnitario,
                        Subtotal
                    )
                    VALUES (
                        @IdPedido,
                        @IdProducto,
                        @Cantidad,
                        @PrecioUnitario,
                        @Subtotal
                    );
                `);
        }

        await transaction.commit();

        res.status(201).json({
            mensaje: "Pedido registrado correctamente.",
            IdPedido: idPedido,
            Total: total
        });

    } catch (error) {
        try {
            if (transaction._aborted !== true) {
                await transaction.rollback();
            }
        } catch (rollbackError) {
            console.error("Error al revertir pedido:", rollbackError.message);
        }

        console.error("Error al registrar pedido:", error.message);

        res.status(400).json({
            mensaje: error.message || "No se pudo registrar el pedido."
        });
    }
});


// LISTAR PEDIDOS PARA ADMINISTRACIÓN
app.get("/api/admin/pedidos", async (req, res) => {
    try {
        const resultado = await db.request().query(`
            SELECT
                P.IdPedido,
                P.IdCliente,
                P.TipoPedido,
                P.Direccion,
                P.Referencia,
                P.MetodoPago,
                P.Observaciones,
                P.Total,
                P.Estado,
                P.FechaPedido,
                C.Nombres,
                C.Apellidos,
                C.Telefono
            FROM Pedidos P
            INNER JOIN Clientes C
                ON P.IdCliente = C.IdCliente
            ORDER BY P.FechaPedido DESC, P.IdPedido DESC;
        `);

        res.json(resultado.recordset);

    } catch (error) {
        console.error("Error al listar pedidos:", error.message);

        res.status(500).json({
            mensaje: "No se pudieron obtener los pedidos."
        });
    }
});


// VER DETALLE DE UN PEDIDO
app.get("/api/admin/pedidos/:id", async (req, res) => {
    try {
        if (!validarId(req.params.id)) {
            return res.status(400).json({
                mensaje: "ID de pedido inválido."
            });
        }

        const resultado = await db.request()
            .input("IdPedido", sql.Int, Number(req.params.id))
            .query(`
                SELECT
                    P.IdPedido,
                    P.TipoPedido,
                    P.Direccion,
                    P.Referencia,
                    P.MetodoPago,
                    P.Observaciones,
                    P.Total,
                    P.Estado,
                    P.FechaPedido,
                    C.Nombres,
                    C.Apellidos,
                    C.Telefono,
                    D.IdProducto,
                    D.Cantidad,
                    D.PrecioUnitario,
                    D.Subtotal,
                    PR.Nombre AS NombreProducto
                FROM Pedidos P
                INNER JOIN Clientes C
                    ON P.IdCliente = C.IdCliente
                INNER JOIN DetallePedido D
                    ON P.IdPedido = D.IdPedido
                INNER JOIN Productos PR
                    ON D.IdProducto = PR.IdProducto
                WHERE P.IdPedido = @IdPedido
                ORDER BY D.IdDetalle;
            `);

        if (resultado.recordset.length === 0) {
            return res.status(404).json({
                mensaje: "Pedido no encontrado."
            });
        }

        res.json(resultado.recordset);

    } catch (error) {
        console.error("Error al consultar pedido:", error.message);

        res.status(500).json({
            mensaje: "No se pudo consultar el pedido."
        });
    }
});


// ACTUALIZAR ESTADO DEL PEDIDO
app.patch("/api/admin/pedidos/:id/estado", async (req, res) => {
    try {
        const { id } = req.params;
        const { Estado } = req.body;

        const estadosPermitidos = [
            "Pendiente",
            "Preparando",
            "Listo",
            "Entregado",
            "Cancelado"
        ];

        if (!validarId(id) ||
            !estadosPermitidos.includes(Estado)) {
            return res.status(400).json({
                mensaje: "ID o estado de pedido inválido."
            });
        }

        const resultado = await db.request()
            .input("IdPedido", sql.Int, Number(id))
            .input("Estado", sql.NVarChar(30), Estado)
            .query(`
                UPDATE Pedidos
                SET Estado = @Estado
                OUTPUT
                    INSERTED.IdPedido,
                    INSERTED.Estado
                WHERE IdPedido = @IdPedido;
            `);

        if (resultado.recordset.length === 0) {
            return res.status(404).json({
                mensaje: "Pedido no encontrado."
            });
        }

        res.json({
            mensaje: "Estado del pedido actualizado.",
            pedido: resultado.recordset[0]
        });

    } catch (error) {
        console.error("Error al actualizar pedido:", error.message);

        res.status(500).json({
            mensaje: "No se pudo actualizar el estado."
        });
    }
});

// ========================================
// PROMOCIONES PÚBLICAS Y ADMINISTRACIÓN
// ========================================

// VALIDAR FECHAS
function validarFecha(valor) {
    if (valor === null || valor === undefined || valor === "") {
        return true;
    }

    if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
        return false;
    }

    const [anio, mes, dia] = valor.split("-").map(Number);
    const fecha = new Date(Date.UTC(anio, mes - 1, dia));

    return fecha.getUTCFullYear() === anio &&
        fecha.getUTCMonth() === mes - 1 &&
        fecha.getUTCDate() === dia;
}

function normalizarFecha(valor) {
    return valor === "" || valor === undefined ? null : valor;
}

// LISTAR PROMOCIONES ACTIVAS PARA LA PÁGINA WEB
app.get("/api/promociones", async (req, res) => {
    try {
        const resultado = await db.request().query(`
            SELECT
                IdPromocion,
                Nombre,
                Descripcion,
                Etiqueta,
                Precio,
                Imagen,
                FechaInicio,
                FechaFin,
                Estado
            FROM Promociones
            WHERE Estado = 1
              AND (FechaInicio IS NULL OR FechaInicio <= CAST(GETDATE() AS DATE))
              AND (FechaFin IS NULL OR FechaFin >= CAST(GETDATE() AS DATE))
            ORDER BY FechaRegistro DESC, IdPromocion DESC;
        `);

        res.json(resultado.recordset);
    } catch (error) {
        console.error("Error al obtener promociones:", error.message);
        res.status(500).json({
            mensaje: "No se pudieron obtener las promociones."
        });
    }
});

// LISTAR TODAS LAS PROMOCIONES PARA ADMINISTRACIÓN
app.get("/api/admin/promociones", async (req, res) => {
    try {
        const resultado = await db.request().query(`
            SELECT
                IdPromocion,
                Nombre,
                Descripcion,
                Etiqueta,
                Precio,
                Imagen,
                FechaInicio,
                FechaFin,
                Estado,
                FechaRegistro
            FROM Promociones
            ORDER BY IdPromocion DESC;
        `);

        res.json(resultado.recordset);
    } catch (error) {
        console.error("Error al listar promociones:", error.message);
        res.status(500).json({
            mensaje: "No se pudieron listar las promociones."
        });
    }
});

// REGISTRAR PROMOCIÓN
app.post("/api/admin/promociones", async (req, res) => {
    try {
        const {
            Nombre,
            Descripcion,
            Etiqueta,
            Precio,
            Imagen,
            FechaInicio,
            FechaFin,
            Estado
        } = req.body;

        if (!validarTexto(Nombre, 120) || !validarPrecio(Precio)) {
            return res.status(400).json({
                mensaje: "El nombre es obligatorio y el precio debe ser válido."
            });
        }

        if (Descripcion != null &&
            (typeof Descripcion !== "string" || Descripcion.length > 500)) {
            return res.status(400).json({
                mensaje: "La descripción debe tener máximo 500 caracteres."
            });
        }

        if (Etiqueta != null &&
            (typeof Etiqueta !== "string" || Etiqueta.length > 60)) {
            return res.status(400).json({
                mensaje: "La etiqueta debe tener máximo 60 caracteres."
            });
        }

        if (Imagen != null &&
            (typeof Imagen !== "string" || Imagen.length > 500)) {
            return res.status(400).json({
                mensaje: "La ruta de imagen no es válida."
            });
        }

        if (!validarFecha(FechaInicio) || !validarFecha(FechaFin)) {
            return res.status(400).json({
                mensaje: "Las fechas deben tener el formato AAAA-MM-DD."
            });
        }

        if (FechaInicio && FechaFin && FechaFin < FechaInicio) {
            return res.status(400).json({
                mensaje: "La fecha de vencimiento no puede ser anterior al inicio."
            });
        }

        if (Estado !== undefined && typeof Estado !== "boolean") {
            return res.status(400).json({
                mensaje: "El estado de la promoción no es válido."
            });
        }

        const resultado = await db.request()
            .input("Nombre", sql.NVarChar(120), Nombre.trim())
            .input("Descripcion", sql.NVarChar(500), Descripcion?.trim() || null)
            .input("Etiqueta", sql.NVarChar(60), Etiqueta?.trim() || null)
            .input("Precio", sql.Decimal(10, 2), Number(Precio))
            .input("Imagen", sql.NVarChar(500), Imagen || null)
            .input("FechaInicio", sql.Date, normalizarFecha(FechaInicio))
            .input("FechaFin", sql.Date, normalizarFecha(FechaFin))
            .input("Estado", sql.Bit, Estado === undefined ? true : Estado)
            .query(`
                INSERT INTO Promociones (
                    Nombre, Descripcion, Etiqueta, Precio,
                    Imagen, FechaInicio, FechaFin, Estado
                )
                OUTPUT
                    INSERTED.IdPromocion,
                    INSERTED.Nombre,
                    INSERTED.Descripcion,
                    INSERTED.Etiqueta,
                    INSERTED.Precio,
                    INSERTED.Imagen,
                    INSERTED.FechaInicio,
                    INSERTED.FechaFin,
                    INSERTED.Estado
                VALUES (
                    @Nombre, @Descripcion, @Etiqueta, @Precio,
                    @Imagen, @FechaInicio, @FechaFin, @Estado
                );
            `);

        res.status(201).json({
            mensaje: "Promoción registrada correctamente.",
            promocion: resultado.recordset[0]
        });
    } catch (error) {
        console.error("Error al registrar promoción:", error.message);
        res.status(500).json({
            mensaje: "No se pudo registrar la promoción."
        });
    }
});

// EDITAR PROMOCIÓN
app.put("/api/admin/promociones/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const {
            Nombre,
            Descripcion,
            Etiqueta,
            Precio,
            Imagen,
            FechaInicio,
            FechaFin,
            Estado
        } = req.body;

        if (!validarId(id) ||
            !validarTexto(Nombre, 120) ||
            !validarPrecio(Precio)) {
            return res.status(400).json({
                mensaje: "Verifica el ID, el nombre y el precio de la promoción."
            });
        }

        if (Descripcion != null &&
            (typeof Descripcion !== "string" || Descripcion.length > 500)) {
            return res.status(400).json({
                mensaje: "La descripción debe tener máximo 500 caracteres."
            });
        }

        if (Etiqueta != null &&
            (typeof Etiqueta !== "string" || Etiqueta.length > 60)) {
            return res.status(400).json({
                mensaje: "La etiqueta debe tener máximo 60 caracteres."
            });
        }

        if (Imagen != null &&
            (typeof Imagen !== "string" || Imagen.length > 500)) {
            return res.status(400).json({
                mensaje: "La ruta de imagen no es válida."
            });
        }

        if (!validarFecha(FechaInicio) || !validarFecha(FechaFin)) {
            return res.status(400).json({
                mensaje: "Las fechas deben tener el formato AAAA-MM-DD."
            });
        }

        if (FechaInicio && FechaFin && FechaFin < FechaInicio) {
            return res.status(400).json({
                mensaje: "La fecha de vencimiento no puede ser anterior al inicio."
            });
        }

        if (Estado !== undefined && typeof Estado !== "boolean") {
            return res.status(400).json({
                mensaje: "El estado de la promoción no es válido."
            });
        }

        const resultado = await db.request()
            .input("IdPromocion", sql.Int, Number(id))
            .input("Nombre", sql.NVarChar(120), Nombre.trim())
            .input("Descripcion", sql.NVarChar(500), Descripcion?.trim() || null)
            .input("Etiqueta", sql.NVarChar(60), Etiqueta?.trim() || null)
            .input("Precio", sql.Decimal(10, 2), Number(Precio))
            .input("Imagen", sql.NVarChar(500), Imagen || null)
            .input("FechaInicio", sql.Date, normalizarFecha(FechaInicio))
            .input("FechaFin", sql.Date, normalizarFecha(FechaFin))
            .input("Estado", sql.Bit, Estado === undefined ? true : Estado)
            .query(`
                UPDATE Promociones
                SET
                    Nombre = @Nombre,
                    Descripcion = @Descripcion,
                    Etiqueta = @Etiqueta,
                    Precio = @Precio,
                    Imagen = @Imagen,
                    FechaInicio = @FechaInicio,
                    FechaFin = @FechaFin,
                    Estado = @Estado
                OUTPUT
                    INSERTED.IdPromocion,
                    INSERTED.Nombre,
                    INSERTED.Descripcion,
                    INSERTED.Etiqueta,
                    INSERTED.Precio,
                    INSERTED.Imagen,
                    INSERTED.FechaInicio,
                    INSERTED.FechaFin,
                    INSERTED.Estado
                WHERE IdPromocion = @IdPromocion;
            `);

        if (resultado.recordset.length === 0) {
            return res.status(404).json({
                mensaje: "Promoción no encontrada."
            });
        }

        res.json({
            mensaje: "Promoción actualizada correctamente.",
            promocion: resultado.recordset[0]
        });
    } catch (error) {
        console.error("Error al editar promoción:", error.message);
        res.status(500).json({
            mensaje: "No se pudo actualizar la promoción."
        });
    }
});

// ACTIVAR / DESACTIVAR PROMOCIÓN
app.patch("/api/admin/promociones/:id/estado", async (req, res) => {
    try {
        const { id } = req.params;
        const { Estado } = req.body;

        if (!validarId(id) || typeof Estado !== "boolean") {
            return res.status(400).json({
                mensaje: "ID o estado de promoción inválido."
            });
        }

        const resultado = await db.request()
            .input("IdPromocion", sql.Int, Number(id))
            .input("Estado", sql.Bit, Estado)
            .query(`
                UPDATE Promociones
                SET Estado = @Estado
                OUTPUT
                    INSERTED.IdPromocion,
                    INSERTED.Nombre,
                    INSERTED.Estado
                WHERE IdPromocion = @IdPromocion;
            `);

        if (resultado.recordset.length === 0) {
            return res.status(404).json({
                mensaje: "Promoción no encontrada."
            });
        }

        res.json({
            mensaje: "Estado de promoción actualizado.",
            promocion: resultado.recordset[0]
        });
    } catch (error) {
        console.error("Error al cambiar promoción:", error.message);
        res.status(500).json({
            mensaje: "No se pudo cambiar el estado de la promoción."
        });
    }
});

// ========================================
// SUBIR / REEMPLAZAR IMAGEN DE PROMOCIÓN
// ========================================

app.post("/api/admin/promociones/:id/imagen", (req, res) => {

    subirImagenPromocion.single("imagen")(req, res, async (error) => {

        if (error) {
            const mensaje = error.code === "LIMIT_FILE_SIZE"
                ? "La imagen supera el límite de 5 MB."
                : error.message;

            return res.status(400).json({ mensaje });
        }

        if (!validarId(req.params.id)) {
            if (req.file) fs.unlink(req.file.path, () => {});

            return res.status(400).json({
                mensaje: "ID de promoción inválido."
            });
        }

        if (!req.file) {
            return res.status(400).json({
                mensaje: "Selecciona una imagen."
            });
        }

        // Verificar el contenido real de la imagen
        await verificarImagenReal(req, res, async () => {

            try {
                const rutaImagen = `/uploads/promociones/${req.file.filename}`;

                const resultado = await db.request()
                    .input("IdPromocion", sql.Int, Number(req.params.id))
                    .input("Imagen", sql.NVarChar(500), rutaImagen)
                    .query(`
                        UPDATE Promociones
                        SET Imagen = @Imagen
                        OUTPUT
                            INSERTED.IdPromocion,
                            INSERTED.Imagen
                        WHERE IdPromocion = @IdPromocion;
                    `);

                if (resultado.recordset.length === 0) {
                    fs.unlink(req.file.path, () => {});

                    return res.status(404).json({
                        mensaje: "Promoción no encontrada."
                    });
                }

                res.json({
                    mensaje: "Imagen de promoción actualizada correctamente.",
                    imagen: rutaImagen,
                    promocion: resultado.recordset[0]
                });

            } catch (errorDB) {
                console.error(
                    "Error al guardar imagen de promoción:",
                    errorDB.message
                );

                fs.unlink(req.file.path, () => {});

                res.status(500).json({
                    mensaje: "No se pudo guardar la imagen de promoción."
                });
            }
        });
    });
});
// ELIMINAR PROMOCIÓN
app.delete("/api/admin/promociones/:id", async (req, res) => {
    try {
        if (!validarId(req.params.id)) {
            return res.status(400).json({
                mensaje: "ID de promoción inválido."
            });
        }

        const resultado = await db.request()
            .input("IdPromocion", sql.Int, Number(req.params.id))
            .query(`
                DELETE FROM Promociones
                OUTPUT
                    DELETED.IdPromocion,
                    DELETED.Nombre
                WHERE IdPromocion = @IdPromocion;
            `);

        if (resultado.recordset.length === 0) {
            return res.status(404).json({
                mensaje: "Promoción no encontrada."
            });
        }

        res.json({
            mensaje: "Promoción eliminada correctamente.",
            promocion: resultado.recordset[0]
        });
    } catch (error) {
        console.error("Error al eliminar promoción:", error.message);
        res.status(500).json({
            mensaje: "No se pudo eliminar la promoción."
        });
    }
});

 // ========================================
 // CONFIGURACIÓN DEL RESTAURANTE AYLLU
 // ========================================

// CONSULTAR CONFIGURACIÓN PÚBLICA
app.get("/api/restaurante", async (req, res) => {
    try {
        const resultado = await db.request().query(`
            SELECT TOP 1
                IdConfiguracion,
                NombreComercial,
                Descripcion,
                Logo,
                Telefono,
                WhatsApp,
                Direccion,
                Referencia,
                Horario,
                Efectivo,
                Yape,
                Transferencia
            FROM ConfiguracionRestaurante
            ORDER BY IdConfiguracion ASC
        `);

        res.json(resultado.recordset[0] || null);

    } catch (error) {
        console.error("Error al consultar restaurante:", error.message);

        res.status(500).json({
            mensaje: "No se pudo obtener la configuración del restaurante."
        });
    }
});


// ACTUALIZAR CONFIGURACIÓN DESDE ADMINISTRACIÓN
app.put("/api/admin/restaurante", async (req, res) => {
    try {
        const {
            NombreComercial,
            Descripcion,
            Logo,
            Telefono,
            WhatsApp,
            Direccion,
            Referencia,
            Horario,
            Efectivo,
            Yape,
            Transferencia
        } = req.body;

        // VALIDAR CAMPOS OBLIGATORIOS
        if (
            typeof NombreComercial !== "string" ||
            !NombreComercial.trim() ||
            NombreComercial.trim().length > 150
        ) {
            return res.status(400).json({
                mensaje: "El nombre comercial es obligatorio y admite hasta 150 caracteres."
            });
        }

        // VALIDAR LONGITUDES
        const camposTexto = [
            [Descripcion, 500, "Descripción"],
            [Logo, 500, "Logo"],
            [Telefono, 30, "Teléfono"],
            [WhatsApp, 30, "WhatsApp"],
            [Direccion, 300, "Dirección"],
            [Referencia, 300, "Referencia"],
            [Horario, 200, "Horario"]
        ];

        for (const [valor, maximo, nombre] of camposTexto) {
            if (
                valor !== undefined &&
                valor !== null &&
                (typeof valor !== "string" || valor.length > maximo)
            ) {
                return res.status(400).json({
                    mensaje: `${nombre} no puede superar ${maximo} caracteres.`
                });
            }
        }

        // VALIDAR MÉTODOS DE PAGO
        const pagos = [Efectivo, Yape, Transferencia];

        if (!pagos.every(valor => typeof valor === "boolean")) {
            return res.status(400).json({
                mensaje: "Los métodos de pago deben tener valores verdadero o falso."
            });
        }

        const resultado = await db.request()
            .input("NombreComercial", sql.NVarChar(150), NombreComercial.trim())
            .input("Descripcion", sql.NVarChar(500), Descripcion || null)
            .input("Logo", sql.NVarChar(500), Logo || null)
            .input("Telefono", sql.NVarChar(30), Telefono || null)
            .input("WhatsApp", sql.NVarChar(30), WhatsApp || null)
            .input("Direccion", sql.NVarChar(300), Direccion || null)
            .input("Referencia", sql.NVarChar(300), Referencia || null)
            .input("Horario", sql.NVarChar(200), Horario || null)
            .input("Efectivo", sql.Bit, Efectivo)
            .input("Yape", sql.Bit, Yape)
            .input("Transferencia", sql.Bit, Transferencia)
            .query(`
                UPDATE ConfiguracionRestaurante
                SET
                    NombreComercial = @NombreComercial,
                    Descripcion = @Descripcion,
                    Logo = @Logo,
                    Telefono = @Telefono,
                    WhatsApp = @WhatsApp,
                    Direccion = @Direccion,
                    Referencia = @Referencia,
                    Horario = @Horario,
                    Efectivo = @Efectivo,
                    Yape = @Yape,
                    Transferencia = @Transferencia,
                    FechaActualizacion = GETDATE()
                OUTPUT
                    INSERTED.*
                WHERE IdConfiguracion = (
                    SELECT MIN(IdConfiguracion)
                    FROM ConfiguracionRestaurante
                );
            `);

        if (resultado.recordset.length === 0) {
            return res.status(404).json({
                mensaje: "No existe una configuración para actualizar."
            });
        }

        res.json({
            mensaje: "Configuración del restaurante actualizada correctamente.",
            restaurante: resultado.recordset[0]
        });

    } catch (error) {
        console.error("Error al actualizar restaurante:", error.message);

        res.status(500).json({
            mensaje: "No se pudo actualizar la configuración del restaurante."
        });
    }
});

// ========================================
// CHATBOT AYLLU
// ========================================

app.post("/api/chat", async (req, res) => {
    try {
        const { mensaje } = req.body;

        if (!mensaje || typeof mensaje !== "string" || !mensaje.trim()) {
            return res.status(400).json({
                respuesta: "Escribe tu consulta, por favor."
            });
        }

        if (!openai) {
            return res.json({
                respuesta: "¡Hola! 👋 Gracias por comunicarte con AYLLU SABOR. Puedes consultar nuestra carta y promociones en nuestra página web o escribirnos al WhatsApp 938 411 599."
            });
        }

        const respuestaIA = await openai.responses.create({
            model: "gpt-5-mini",

            instructions: `
                Eres el asistente virtual de AYLLU RESTAURANT,
                ubicado en La Esperanza, Trujillo, Perú.

                Responde siempre en español, de manera amable,
                breve y clara.

                Horario: todos los días de 6:00 p. m. a 12:00 a. m.
                WhatsApp: 938 411 599.
                Delivery: se coordina directamente con el restaurante.
                También hay recojo en el local.
                Pagos: efectivo, Yape y transferencia.

                Si no conoces un precio o dato, no lo inventes.
                Invita al cliente a consultar por WhatsApp.
            `,

            input: mensaje
        });

        res.json({
            respuesta: respuestaIA.output_text
        });

    } catch (error) {
        console.error("Error del chatbot:", error.message);

        res.json({
            respuesta: "¡Hola! 👋 En este momento nuestro asistente tiene inconvenientes. Puedes comunicarte directamente con AYLLU por WhatsApp: 938 411 599."
        });
    }
});

// ========================================
// MANEJO DE ERRORES DE MULTER
// ========================================

app.use((error, req, res, next) => {
    console.error("Error del servidor:", error.message);

    if (res.headersSent) {
        return next(error);
    }

    res.status(400).json({
        mensaje: error.message || "Ocurrió un error al procesar la solicitud."
    });
});

// ========================================
// INICIAR SERVIDOR
// ========================================

const PORT = process.env.PORT || 3000;

async function iniciarServidor() {
    try {
        db = await conectarDB();

        app.listen(PORT, () => {
            console.log("-----------------------------------");
            console.log("AYLLU RESTAURANT");
            console.log("Servidor: http://localhost:" + PORT);
            console.log("Base de datos: Conectada");
            console.log("API pública: /api/productos");
            console.log("API categorías: /api/categorias");
            console.log("Admin productos: /api/admin/productos");
            console.log("Admin categorías: /api/admin/categorias");
            console.log("Subida de imágenes: habilitada");
            console.log("-----------------------------------");
            console.log("API promociones: /api/promociones");
            console.log("Admin promociones: /api/admin/promociones");
        });

    } catch (error) {
        console.error("No se pudo iniciar AYLLU:", error.message);
        process.exit(1);
    }
}

iniciarServidor();