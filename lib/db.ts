import mysql, { type Pool, type PoolConnection, type RowDataPacket, type ResultSetHeader } from 'mysql2/promise';

/**
 * Pool MySQL tunggal (pola singleton globalThis, PRD 3.2) supaya hot-reload dev
tidak membuka koneksi baru terus-menerus.
 */
declare global {
  // eslint-disable-next-line no-var
  var __hostlivePool: Pool | undefined;
}

function createPool(): Pool {
  return mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'hostlive',
    waitForConnections: true,
    connectionLimit: 10,
    timezone: 'Z',
    charset: 'utf8mb4',
  });
}

export function getPool(): Pool {
  if (!globalThis.__hostlivePool) globalThis.__hostlivePool = createPool();
  return globalThis.__hostlivePool;
}

export async function query<T extends RowDataPacket>(sql: string, params: any[] = []): Promise<T[]> {
  const [rows] = await getPool().query<T[]>(sql, params);
  return rows;
}

export async function execute(sql: string, params: any[] = []): Promise<ResultSetHeader> {
  const [res] = await getPool().execute<ResultSetHeader>(sql, params);
  return res;
}

export async function inTransaction<T>(task: (connection: PoolConnection) => Promise<T>): Promise<T> {
  const connection = await getPool().getConnection();
  try {
    await connection.beginTransaction();
    const result = await task(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      connection.destroy();
    }
    throw error;
  } finally {
    connection.release();
  }
}

/** True bila error MySQL berupa pelanggaran UNIQUE/PRIMARY KEY (ER_DUP_ENTRY). */
export function isDuplicateKey(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: string }).code === 'ER_DUP_ENTRY';
}

export type { RowDataPacket, ResultSetHeader };
