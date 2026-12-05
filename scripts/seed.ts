import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Seed awal (PRD bagian 13). Aman dijalankan berulang: hanya mengisi bila kosong. */

const DB_HOST = process.env.DB_HOST || '127.0.0.1';
const DB_PORT = Number(process.env.DB_PORT || 3306);
const DB_USER = process.env.DB_USER || 'root';
const DB_PASSWORD = process.env.DB_PASSWORD || '';
const DB_NAME = process.env.DB_NAME || 'hostlive';

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const HOST_PASSWORD = process.env.DEMO_HOST_PASSWORD || 'host12345';

const initials = (name: string) =>
  name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || 'HL';

async function main() {
  // Step 1: Connect tanpa database dulu, bikin database kalau belum ada
  console.log('Mengecek database...');
  const connNoDb = await mysql.createConnection({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASSWORD,
    multipleStatements: true,
  });

  await connNoDb.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
  console.log(`Database "${DB_NAME}" siap.`);
  await connNoDb.end();

  // Step 2: Connect ke database dan jalankan schema + seed
  const conn = await mysql.createConnection({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME,
    multipleStatements: true,
  });

  try {
    // Skema (idempoten)
    const schema = readFileSync(resolve('db/schema.sql'), 'utf8');
    await conn.query(schema);
    console.log('Schema diterapkan.');

    const [studioRows] = await conn.query<mysql.RowDataPacket[]>('SELECT COUNT(*) AS c FROM studios');
    const now = Date.now();

    if (Number(studioRows[0].c) === 0) {
      const studios: [string, string, number, number, number][] = [
        ['studio_1', 'Elektronik', 6, 22, 1],
        ['studio_2', 'Furniture', 6, 22, 2],
        ['studio_3', 'Cellular', 8, 24, 3],
      ];
      for (const [id, name, open, close, order] of studios) {
        await conn.execute(
          'INSERT INTO studios (id, name, sort_order, open_hour, close_hour, dates_24h_json, allowed_hosts_json, active) VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), NULL, 1)',
          [id, name, order, open, close, JSON.stringify([])],
        );
      }

      const demoHosts = ['raka', 'dina', 'bima', 'sari', 'nadia', 'fajar'];
      const fullNames = ['Raka Pratama', 'Dina Lestari', 'Bima Santoso', 'Sari Wulandari', 'Nadia Putri', 'Fajar Nugroho'];
      const hash = bcrypt.hashSync(HOST_PASSWORD, 10);
      for (let i = 0; i < demoHosts.length; i++) {
        await conn.execute(
          `INSERT INTO hosts (id, username, password_hash, email, name, initials, role, active, archived, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'host', ?, 0, ?, ?)`,
          [`seed_host_${i + 1}`, demoHosts[i], hash, `${demoHosts[i]}@hostlive.id`, fullNames[i], initials(fullNames[i]), i === 5 ? 0 : 1, now, now],
        );
      }
      console.log('Seed: studio + host demo dibuat.');
    }

    const [adminRows] = await conn.query<mysql.RowDataPacket[]>("SELECT COUNT(*) AS c FROM hosts WHERE role IN ('admin','owner')");
    if (Number(adminRows[0].c) === 0) {
      if (!ADMIN_PASSWORD) {
        console.error('ADMIN_PASSWORD wajib diisi untuk membuat admin awal. Seed admin dilewati.');
      } else {
        await conn.execute(
          `INSERT INTO hosts (id, username, password_hash, email, name, initials, role, active, archived, created_at, updated_at)
           VALUES ('admin_1', ?, ?, 'admin@hostlive.id', 'Pengelola', 'PG', 'admin', 1, 0, ?, ?)`,
          [ADMIN_USERNAME, bcrypt.hashSync(ADMIN_PASSWORD, 10), now, now],
        );
        console.log('Seed: admin dibuat.');
      }
    }

    console.log('Seed selesai.');
  } finally {
    await conn.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
