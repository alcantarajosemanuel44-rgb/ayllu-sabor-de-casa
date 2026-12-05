
require("dotenv").config();

const bcrypt = require("bcryptjs");
const { sql, conectarDB } = require("./config/database");

async function crearAdministrador() {
    let pool;

    try {
        const usuario = process.env.ADMIN_USER;
        const password = process.env.ADMIN_PASSWORD;
        const nombre = process.env.ADMIN_NAME || "Administrador AYLLU";

        if (!usuario || !password || password.length < 12) {
            throw new Error(
                "Configura ADMIN_USER y una ADMIN_PASSWORD de al menos 12 caracteres en .env"
            );
        }

        pool = await conectarDB();

        const existente = await pool.request()
            .input("Usuario", sql.NVarChar(50), usuario)
            .query(`
                SELECT IdAdministrador
                FROM Administradores
                WHERE Usuario = @Usuario
            `);

        if (existente.recordset.length > 0) {
            console.log("Ese administrador ya existe.");
            return;
        }

        const hash = await bcrypt.hash(password, 12);

        await pool.request()
            .input("Usuario", sql.NVarChar(50), usuario)
            .input("PasswordHash", sql.NVarChar(255), hash)
            .input("NombreCompleto", sql.NVarChar(150), nombre)
            .query(`
                INSERT INTO Administradores
                    (Usuario, PasswordHash, NombreCompleto)
                VALUES
                    (@Usuario, @PasswordHash, @NombreCompleto)
            `);

        console.log("Administrador AYLLU creado correctamente.");

    } catch (error) {
        console.error("Error:", error.message);
    } finally {
        if (pool) {
            await pool.close();
        }
    }
}

crearAdministrador();
