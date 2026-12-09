const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const bcrypt = require("bcrypt");
const pool = require("./db");

const USAGE =
  'Usage: npm run create-admin -- "Name" email@example.com password';

async function main() {
  const args = process.argv.slice(2);

  if (args.length !== 3) {
    console.error(USAGE);
    process.exit(1);
  }

  const [rawName, rawEmail, password] = args;
  const name = rawName.trim();
  const email = rawEmail.trim().toLowerCase();

  if (!name || name.length > 100) {
    console.error("Error: name is required and must be at most 100 characters.");
    console.error(USAGE);
    process.exit(1);
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error("Error: a valid email is required.");
    console.error(USAGE);
    process.exit(1);
  }

  if (typeof password !== "string" || password.length < 8 || password.length > 72) {
    console.error(
      "Error: password must be between 8 and 72 characters long."
    );
    console.error(USAGE);
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const { rows } = await pool.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO UPDATE
       SET name = EXCLUDED.name,
           password_hash = EXCLUDED.password_hash,
           role = 'admin'
     RETURNING id, name, email, role, (xmax = 0) AS inserted`,
    [name, email, passwordHash]
  );

  const user = rows[0];
  if (user.inserted) {
    console.log(
      `Admin user created: id=${user.id} name="${user.name}" email=${user.email} role=${user.role}`
    );
  } else {
    console.log(
      `Existing user promoted to admin: id=${user.id} name="${user.name}" email=${user.email} role=${user.role}`
    );
  }
}

main()
  .catch((err) => {
    console.error("Failed to create admin user:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
