
const { conectarDB } = require("./config/database");

async function probarConexion() {
    try {
        const pool = await conectarDB();

        const resultado = await pool.request().query(`
            SELECT
                DB_NAME() AS BaseDeDatos,
                GETDATE() AS FechaServidor
        `);

        console.log("Resultado de la prueba:");
        console.table(resultado.recordset);

        await pool.close();

    } catch (error) {
        console.error("No se pudo conectar:", error.message);
    }
}

probarConexion();
