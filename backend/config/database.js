
require("dotenv").config();

const sql = require("mssql/msnodesqlv8");

const config = {
    driver: process.env.DB_DRIVER || "msnodesqlv8",
    connectionString:
        `Driver={ODBC Driver 18 for SQL Server};` +
        `Server=${process.env.DB_SERVER};` +
        `Database=${process.env.DB_NAME};` +
        `Trusted_Connection=${process.env.DB_TRUSTED_CONNECTION};` +
        `TrustServerCertificate=${process.env.DB_TRUST_SERVER_CERTIFICATE};`
};

async function conectarDB() {
    try {
        const pool = await sql.connect(config);

        console.log("AYLLU conectado correctamente a SQL Server.");

        return pool;

    } catch (error) {
        console.error("Error de conexión:", error.message);
        throw error;
    }
}

module.exports = { sql, conectarDB };
