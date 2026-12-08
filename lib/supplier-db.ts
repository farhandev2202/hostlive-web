import { execute, query, type RowDataPacket } from './db';

// Additive schema, also included in db/schema.sql.
export const supplierTableSql = `CREATE TABLE IF NOT EXISTS suppliers (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  address VARCHAR(500) NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  KEY idx_supplier_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`;

export const sampleTableSql = `CREATE TABLE IF NOT EXISTS supplier_samples (
  id CHAR(36) PRIMARY KEY,
  supplier_id CHAR(36) NOT NULL,
  product VARCHAR(160) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_price INT UNSIGNED NULL,
  ownership ENUM('unknown','owned','rented') NOT NULL DEFAULT 'unknown',
  due_date CHAR(10) NULL,
  returned_date CHAR(10) NULL,
  rental_fee BIGINT NULL,
  terms VARCHAR(500) NOT NULL DEFAULT '',
  received_date CHAR(10) NOT NULL,
  note VARCHAR(500) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  KEY idx_sample_supplier (supplier_id),
  KEY idx_sample_date (received_date),
  CONSTRAINT fk_sample_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE RESTRICT,
  CONSTRAINT chk_sample_quantity CHECK (quantity BETWEEN 1 AND 1000000),
  CONSTRAINT chk_sample_price CHECK (unit_price IS NULL OR unit_price BETWEEN 0 AND 1000000000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`;

export async function ensureSupplierTables() {
  await execute(supplierTableSql);
  await execute(sampleTableSql);
  const columns = await query<RowDataPacket>("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='supplier_samples' AND COLUMN_NAME='unit_price'");
  if (!columns.length) {
    await execute('ALTER TABLE supplier_samples ADD COLUMN unit_price INT UNSIGNED NULL AFTER quantity, ADD CONSTRAINT chk_sample_price CHECK (unit_price IS NULL OR unit_price BETWEEN 0 AND 1000000000)');
  }
  const additions={ownership:"ENUM('unknown','owned','rented') NOT NULL DEFAULT 'unknown'",due_date:"CHAR(10) NULL",returned_date:"CHAR(10) NULL",rental_fee:"BIGINT NULL",terms:"VARCHAR(500) NOT NULL DEFAULT ''"} as const;
  for(const [column,definition] of Object.entries(additions)){
    const found=await query<RowDataPacket>("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='supplier_samples' AND COLUMN_NAME=?",[column]);
    if(!found.length)await execute('ALTER TABLE supplier_samples ADD COLUMN '+column+' '+definition);
  }
}
