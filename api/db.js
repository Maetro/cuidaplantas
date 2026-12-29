import mysql from 'mysql2/promise';

export function connect(env = process.env) {
  return mysql.createPool({
    host: env.DB_HOST || 'host.docker.internal', port: +(env.DB_PORT || 3306),
    user: env.DB_USER, password: env.DB_PASS, database: env.DB_NAME || 'cuidaplantas',
    connectionLimit: 5, charset: 'utf8mb4', supportBigNumbers: true, bigNumberStrings: false,
  });
}

// Esquema propio: solo estas dos tablas, dentro de la base `cuidaplantas`.
export async function migrate(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS houses (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    created_at BIGINT NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS plants (
    id INT AUTO_INCREMENT PRIMARY KEY,
    house_id INT NOT NULL,
    name VARCHAR(80) NOT NULL,
    species VARCHAR(120) NOT NULL DEFAULT '',
    interval_days SMALLINT NOT NULL DEFAULT 7,
    created_at BIGINT NOT NULL,
    KEY idx_house (house_id),
    CONSTRAINT fk_plant_house FOREIGN KEY (house_id) REFERENCES houses(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query('ALTER TABLE plants ADD COLUMN IF NOT EXISTS water_ml SMALLINT NULL');
  await pool.query(`CREATE TABLE IF NOT EXISTS entries (
    id INT AUTO_INCREMENT PRIMARY KEY,
    plant_id INT NOT NULL,
    type VARCHAR(10) NOT NULL,
    date BIGINT NOT NULL,
    photo VARCHAR(64) NULL,
    question TEXT NULL,
    answer TEXT NULL,
    person VARCHAR(40) NULL,
    KEY idx_plant_date (plant_id, date),
    CONSTRAINT fk_entry_plant FOREIGN KEY (plant_id) REFERENCES plants(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await pool.query(`CREATE TABLE IF NOT EXISTS usage_daily (
    day DATE PRIMARY KEY,
    analyze_calls INT NOT NULL DEFAULT 0
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

/** Crea las casas que falten (por nombre). No toca las que ya existen. */
export async function seedHouses(pool, names) {
  for (const name of names) {
    const [[h]] = await pool.query('SELECT id FROM houses WHERE name=?', [name]);
    if (!h) await pool.query('INSERT INTO houses (name,created_at) VALUES (?,?)', [name, Date.now()]);
  }
}
