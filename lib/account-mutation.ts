import { createHash } from 'node:crypto';
import { getPool, type RowDataPacket } from './db';
import { fail } from './http';

// Serialize account mutations so administrators cannot concurrently remove each other.
export async function withAccountMutation<T extends Response>(task: () => Promise<T>): Promise<T | Response> {
  const connection = await getPool().getConnection();
  const key = 'hostlive:' + createHash('sha256').update(process.env.DB_NAME || 'hostlive').digest('hex').slice(0, 40) + ':accounts';
  let acquired = false;
  try {
    const [rows] = await connection.query<RowDataPacket[]>('SELECT GET_LOCK(?, 0) AS acquired', [key]);
    acquired = Number(rows[0]?.acquired) === 1;
    if (!acquired) return fail('Perubahan akun lain sedang diproses. Coba lagi.', 409);
    return await task();
  } finally {
    let reusable = true;
    if (acquired) {
      try { await connection.query('SELECT RELEASE_LOCK(?)', [key]); }
      catch { reusable = false; connection.destroy(); }
    }
    if (reusable) connection.release();
  }
}
