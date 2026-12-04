/**
 * The schema stamp and DDL of a v3 store.
 * This binary creates a store from this DDL alone and reads only this stamp.
 * Any other stamp is an older Remit store.
 */

/** The only schema stamp this binary writes and accepts. */
export const SCHEMA_VERSION = 9;

/** The one refusal for a state directory this binary will not open. */
export const STORE_REMOVAL_MESSAGE =
  'This state directory is from an older Remit. Remove it and start again.';

/**
 * The DDL of a fresh store.
 * `writer_epoch`, the writer and history triggers, `streams`, and the correlation indexes are part of this text.
 * The writer epoch is 7. A fresh insert that omits it fails the trigger.
 * Each row stores `row_hash`, the hash chain over the payload records of its stream.
 * A trigger refuses an update, and the chain shows an update made with the trigger dropped.
 *
 * The five design unit tables are a fold of the ledger. Each open runs this text, so a v9 store gets them with no new stamp.
 * The full-text table `design_unit_text` indexes the title and the text of each unit row. It is a copy of `design_units`.
 */
export const SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS events (
  streamId       TEXT NOT NULL,
  sequence       INTEGER NOT NULL,
  type           TEXT NOT NULL,
  timestamp      TEXT NOT NULL,
  data           TEXT,
  payload        TEXT,
  operation_id   TEXT,
  correlation_id TEXT,
  causation_id   TEXT,
  writer_epoch   INTEGER,
  row_hash       TEXT NOT NULL CHECK (length(row_hash) = 64),
  PRIMARY KEY (streamId, sequence)
);
CREATE INDEX IF NOT EXISTS idx_events_type ON events(streamId, type);
CREATE INDEX IF NOT EXISTS idx_events_time ON events(streamId, timestamp);
CREATE INDEX IF NOT EXISTS idx_events_correlation ON events(correlation_id, sequence);
CREATE INDEX IF NOT EXISTS idx_events_causation ON events(causation_id);
CREATE INDEX IF NOT EXISTS idx_events_operation ON events(operation_id);

CREATE TRIGGER IF NOT EXISTS require_event_writer_epoch
  BEFORE INSERT ON events
  WHEN NEW.writer_epoch IS NOT 7
  BEGIN
    SELECT RAISE(ABORT, 'The event store requires a Remit v3 writer. Upgrade the older client.');
  END;
CREATE TRIGGER IF NOT EXISTS preserve_event_history
  BEFORE DELETE ON events
  BEGIN
    SELECT RAISE(ABORT, 'Remit v3 preserves event history. Close older clients.');
  END;
CREATE TRIGGER IF NOT EXISTS refuse_event_update
  BEFORE UPDATE ON events
  BEGIN
    SELECT RAISE(ABORT, 'Remit v3 event rows are immutable.');
  END;

CREATE TABLE IF NOT EXISTS workflow_state (
  featureId TEXT PRIMARY KEY,
  state     TEXT NOT NULL,
  version   INTEGER NOT NULL DEFAULT 1,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS view_cache (
  streamId    TEXT NOT NULL,
  viewName    TEXT NOT NULL,
  state       TEXT NOT NULL,
  highWaterMark INTEGER NOT NULL,
  savedAt     TEXT NOT NULL,
  PRIMARY KEY (streamId, viewName)
);

CREATE TABLE IF NOT EXISTS sequences (
  streamId TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS schema_version (
  version INTEGER PRIMARY KEY,
  appliedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projection_snapshots (
  stream_id          TEXT NOT NULL,
  projection_id      TEXT NOT NULL,
  projection_version TEXT NOT NULL,
  sequence           INTEGER NOT NULL,
  payload            TEXT NOT NULL,
  created_at         TEXT NOT NULL,
  PRIMARY KEY (stream_id, projection_id, projection_version, sequence)
);
CREATE INDEX IF NOT EXISTS idx_projection_snapshots_latest
  ON projection_snapshots(stream_id, projection_id, projection_version, sequence DESC);

CREATE TABLE IF NOT EXISTS idempotency_claims (
  streamId       TEXT NOT NULL,
  idempotencyKey TEXT NOT NULL,
  eventIds       TEXT NOT NULL,
  sequences      TEXT NOT NULL,
  timestamps     TEXT NOT NULL,
  events_json    TEXT NOT NULL,
  claimedAt      TEXT NOT NULL,
  PRIMARY KEY (streamId, idempotencyKey)
);

CREATE TABLE IF NOT EXISTS streams (
  streamId      TEXT PRIMARY KEY,
  workflow_type TEXT NOT NULL,
  status        TEXT,
  createdAt     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_streams_workflow_type
  ON streams(workflow_type);
CREATE INDEX IF NOT EXISTS idx_streams_workflow_type_status
  ON streams(workflow_type, status);

CREATE TABLE IF NOT EXISTS design_units (
  streamId       TEXT NOT NULL,
  position       INTEGER NOT NULL,
  reference      TEXT NOT NULL,
  kind           TEXT NOT NULL,
  unit_id        TEXT NOT NULL,
  design_version INTEGER NOT NULL,
  title          TEXT NOT NULL,
  digest         TEXT NOT NULL,
  unit           TEXT NOT NULL,
  PRIMARY KEY (streamId, reference)
);
CREATE INDEX IF NOT EXISTS idx_design_units_position ON design_units(streamId, position);

CREATE TABLE IF NOT EXISTS design_unit_links (
  streamId  TEXT NOT NULL,
  position  INTEGER NOT NULL,
  kind      TEXT NOT NULL,
  from_ref  TEXT NOT NULL,
  to_ref    TEXT NOT NULL,
  PRIMARY KEY (streamId, position)
);
CREATE INDEX IF NOT EXISTS idx_design_unit_links_to ON design_unit_links(kind, to_ref);

CREATE TABLE IF NOT EXISTS design_unit_states (
  streamId   TEXT NOT NULL,
  position   INTEGER NOT NULL,
  reference  TEXT NOT NULL,
  state      TEXT NOT NULL,
  sequence   INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  timestamp  TEXT NOT NULL,
  PRIMARY KEY (streamId, position)
);
CREATE INDEX IF NOT EXISTS idx_design_unit_states_reference ON design_unit_states(streamId, reference);
CREATE INDEX IF NOT EXISTS idx_design_unit_states_by_reference ON design_unit_states(reference);

CREATE TABLE IF NOT EXISTS design_unit_folds (
  streamId        TEXT PRIMARY KEY,
  sequence        INTEGER NOT NULL,
  complete        INTEGER NOT NULL,
  reason          TEXT,
  capsule_version INTEGER
);

CREATE TABLE IF NOT EXISTS design_unit_results (
  streamId   TEXT NOT NULL,
  position   INTEGER NOT NULL,
  reference  TEXT NOT NULL,
  sequence   INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  timestamp  TEXT NOT NULL,
  result     TEXT NOT NULL,
  PRIMARY KEY (streamId, position)
);
CREATE INDEX IF NOT EXISTS idx_design_unit_results_reference ON design_unit_results(streamId, reference);

CREATE TABLE IF NOT EXISTS design_unit_related (
  streamId   TEXT NOT NULL,
  position   INTEGER NOT NULL,
  reference  TEXT NOT NULL,
  sequence   INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  timestamp  TEXT NOT NULL,
  PRIMARY KEY (streamId, position)
);
CREATE INDEX IF NOT EXISTS idx_design_unit_related_reference ON design_unit_related(streamId, reference);

CREATE VIRTUAL TABLE IF NOT EXISTS design_unit_text USING fts5(
  streamId UNINDEXED,
  reference UNINDEXED,
  title,
  text
);
`;
