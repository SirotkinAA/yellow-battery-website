CREATE TABLE IF NOT EXISTS ru_kit_staff (
    user_id TEXT PRIMARY KEY REFERENCES portal_users(id) ON DELETE CASCADE,
    granted_by TEXT NOT NULL, granted_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ru_kit_parts (
    revision TEXT NOT NULL, part INTEGER NOT NULL, payload TEXT NOT NULL,
    PRIMARY KEY (revision, part)
);
CREATE TABLE IF NOT EXISTS ru_kit_head (
    slot INTEGER PRIMARY KEY CHECK (slot=1),
    revision TEXT NOT NULL, parts INTEGER NOT NULL, as_of TEXT NOT NULL, kit_count INTEGER NOT NULL
);
