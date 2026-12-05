import { execute } from './db';
export const hostCenterDdl=[
`CREATE TABLE IF NOT EXISTS host_avatars (
 host_id VARCHAR(64) PRIMARY KEY, photo MEDIUMBLOB NOT NULL, updated_at BIGINT NOT NULL,
 CONSTRAINT fk_avatar_host FOREIGN KEY(host_id) REFERENCES hosts(id) ON DELETE CASCADE
) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS host_schedules (
 id CHAR(36) PRIMARY KEY, host_id VARCHAR(64) NOT NULL, studio_id VARCHAR(64) NOT NULL,
 date CHAR(10) NOT NULL, slot_start SMALLINT NOT NULL, slot_end SMALLINT NOT NULL,
 note VARCHAR(300) NOT NULL DEFAULT '', created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
 KEY idx_schedule_date(date), KEY idx_schedule_host(host_id,date), KEY idx_schedule_studio(studio_id,date),
 CONSTRAINT fk_schedule_host FOREIGN KEY(host_id) REFERENCES hosts(id) ON DELETE CASCADE,
 CONSTRAINT fk_schedule_studio FOREIGN KEY(studio_id) REFERENCES studios(id) ON DELETE CASCADE
) ENGINE=InnoDB`];
let ready:Promise<void>|undefined;
export function ensureHostCenterTables(){
 if(!ready)ready=(async()=>{for(const sql of hostCenterDdl)await execute(sql)})().catch(e=>{ready=undefined;throw e;});
 return ready;
}
