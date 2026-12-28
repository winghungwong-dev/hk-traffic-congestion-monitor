import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type {
  CongestionStatus,
  DataSourceOrigin,
  HistoryPoint,
} from '../types/traffic.js';

export interface SnapshotInsertRow {
  corridorId: string;
  speedKmh: number;
  congestionIndex: number;
  status: CongestionStatus;
  journeyTimeMin: number;
  source: DataSourceOrigin;
  capturedAt: string;
}

export interface StoredSnapshotRow extends SnapshotInsertRow {
  id: number;
}

export interface PollRunInsert {
  source: DataSourceOrigin;
  recordsParsed: number;
  latencyMs: number;
  status: 'ok' | 'fallback' | 'error';
  errorMessage?: string;
  createdAt: string;
}

export class TrafficDatabase {
  private readonly db: Database.Database;

  constructor(dbPath: string) {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });

    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.pragma('temp_store = MEMORY');

    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS corridor_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        corridor_id TEXT NOT NULL,
        speed_kmh REAL NOT NULL,
        congestion_index INTEGER NOT NULL,
        status TEXT NOT NULL,
        journey_time_min REAL NOT NULL,
        source TEXT NOT NULL,
        captured_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_snapshots_corridor_time
        ON corridor_snapshots (corridor_id, captured_at DESC);

      CREATE INDEX IF NOT EXISTS idx_snapshots_captured_at
        ON corridor_snapshots (captured_at DESC);

      CREATE TABLE IF NOT EXISTS poll_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source TEXT NOT NULL,
        records_parsed INTEGER NOT NULL,
        latency_ms INTEGER NOT NULL,
        status TEXT NOT NULL,
        error_message TEXT,
        created_at TEXT NOT NULL
      );
    `);
  }

  insertSnapshots(rows: SnapshotInsertRow[]): void {
    const stmt = this.db.prepare(`
      INSERT INTO corridor_snapshots (
        corridor_id,
        speed_kmh,
        congestion_index,
        status,
        journey_time_min,
        source,
        captured_at
      ) VALUES (
        @corridorId,
        @speedKmh,
        @congestionIndex,
        @status,
        @journeyTimeMin,
        @source,
        @capturedAt
      )
    `);

    const insertMany = this.db.transaction((batch: SnapshotInsertRow[]) => {
      for (const row of batch) {
        stmt.run(row);
      }
    });

    insertMany(rows);
  }

  recordPollRun(run: PollRunInsert): void {
    this.db
      .prepare(
        `INSERT INTO poll_runs (source, records_parsed, latency_ms, status, error_message, created_at)
         VALUES (@source, @recordsParsed, @latencyMs, @status, @errorMessage, @createdAt)`
      )
      .run({
        source: run.source,
        recordsParsed: run.recordsParsed,
        latencyMs: run.latencyMs,
        status: run.status,
        errorMessage: run.errorMessage ?? null,
        createdAt: run.createdAt,
      });
  }

  getLatestSpeedMap(): Map<string, number> {
    const rows = this.db
      .prepare(
        `SELECT s.corridor_id, s.speed_kmh
         FROM corridor_snapshots s
         INNER JOIN (
           SELECT corridor_id, MAX(id) AS max_id
           FROM corridor_snapshots
           GROUP BY corridor_id
         ) latest ON latest.max_id = s.id`
      )
      .all() as Array<{ corridor_id: string; speed_kmh: number }>;

    const map = new Map<string, number>();
    for (const row of rows) {
      map.set(row.corridor_id, row.speed_kmh);
    }
    return map;
  }

  getCorridorHistory(corridorId: string, hours: number): HistoryPoint[] {
    const cutoffIso = new Date(Date.now() - hours * 3_600_000).toISOString();
    const rows = this.db
      .prepare(
        `SELECT captured_at, speed_kmh, congestion_index, status, journey_time_min
         FROM corridor_snapshots
         WHERE corridor_id = ? AND captured_at >= ?
         ORDER BY captured_at ASC
         LIMIT 720`
      )
      .all(corridorId, cutoffIso) as Array<{
      captured_at: string;
      speed_kmh: number;
      congestion_index: number;
      status: CongestionStatus;
      journey_time_min: number;
    }>;

    return rows.map((row) => ({
      capturedAt: row.captured_at,
      speedKmh: row.speed_kmh,
      congestionIndex: row.congestion_index,
      status: row.status,
      journeyTimeMin: row.journey_time_min,
    }));
  }

  getLastPollRun(): {
    source: string;
    recordsParsed: number;
    latencyMs: number;
    status: string;
    createdAt: string;
  } | null {
    const row = this.db
      .prepare(
        `SELECT source, records_parsed, latency_ms, status, created_at
         FROM poll_runs
         ORDER BY id DESC
         LIMIT 1`
      )
      .get() as
      | {
          source: string;
          records_parsed: number;
          latency_ms: number;
          status: string;
          created_at: string;
        }
      | undefined;

    if (!row) return null;
    return {
      source: row.source,
      recordsParsed: row.records_parsed,
      latencyMs: row.latency_ms,
      status: row.status,
      createdAt: row.created_at,
    };
  }

  pruneOldSnapshots(retentionHours: number): number {
    const cutoffIso = new Date(Date.now() - retentionHours * 3_600_000).toISOString();
    const result = this.db
      .prepare(`DELETE FROM corridor_snapshots WHERE captured_at < ?`)
      .run(cutoffIso);
    this.db
      .prepare(`DELETE FROM poll_runs WHERE created_at < ?`)
      .run(cutoffIso);
    return result.changes;
  }

  ping(): boolean {
    const row = this.db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
    return row?.ok === 1;
  }

  close(): void {
    this.db.close();
  }
}
