const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const fs = require("fs/promises");
const pool = require("./db");

const MIGRATIONS_DIR = path.join(__dirname, "..", "migrations");

async function getMigrationFiles() {
  try {
    const files = await fs.readdir(MIGRATIONS_DIR);
    return files.filter((file) => file.endsWith(".sql")).sort();
  } catch (err) {
    if (err.code === "ENOENT") {
      return [];
    }
    throw err;
  }
}

async function runMigrations() {
  const client = await pool.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const { rows: appliedRows } = await client.query(
      "SELECT filename FROM schema_migrations"
    );
    const applied = new Set(appliedRows.map((row) => row.filename));

    const files = await getMigrationFiles();

    if (files.length === 0) {
      console.log("No migration files found.");
      return;
    }

    for (const filename of files) {
      if (applied.has(filename)) {
        console.log(`Skipping migration (already applied): ${filename}`);
        continue;
      }

      const filePath = path.join(MIGRATIONS_DIR, filename);
      const sql = await fs.readFile(filePath, "utf8");

      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (filename) VALUES ($1)",
          [filename]
        );
        await client.query("COMMIT");
        console.log(`Applied migration: ${filename}`);
      } catch (err) {
        await client.query("ROLLBACK");
        console.error(`Failed to apply migration: ${filename}`);
        throw err;
      }
    }
  } finally {
    client.release();
  }
}

async function main() {
  try {
    await runMigrations();
  } catch (err) {
    console.error("Migration failed:", err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main();
}

module.exports = { runMigrations };
