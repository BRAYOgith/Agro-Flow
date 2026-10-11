# AgroFlow Agri-OS Business Continuity & Disaster Recovery (BCDR) Plan

## 1. System Overview & Objectives
AgroFlow Agri-OS is a mission-critical operating system for agricultural dispensaries, managing inventory, point-of-sale cash flows, and farmer credit ledgers.

- **Recovery Point Objective (RPO)**: < 15 minutes of transactional data.
- **Recovery Time Objective (RTO)**: < 30 minutes to resume full counter operations.

---

## 2. PostgreSQL Disaster Recovery Strategy
When running on PostgreSQL (Neon, AWS RDS, Supabase, or Self-Hosted):

### 2.1 Automated Snapshot Backups
- Enable automated daily automated backups with 30-day retention on the cloud provider.
- Point-In-Time Recovery (PITR) must be enabled for 7 days minimum.

### 2.2 Manual Full Backup (CLI)
```bash
pg_dump "$DATABASE_URL" --format=custom --file="agroflow_backup_$(date +%Y%m%d_%H%M%S).dump"
```

### 2.3 Restoration from Dump
```bash
pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" agroflow_backup.dump
```

---

## 3. Application-Level Backup & Verification
The AgroFlow application provides built-in encrypted disaster recovery snapshots:

1. **Export Snapshot**:
   Trigger `GET /api/system?action=backup` with Admin credentials.
   The returned payload contains table records, counts, and a SHA-256 integrity checksum.

2. **Verify & Restore Snapshot**:
   POST the payload to `POST /api/system` with `{ "action": "restore", "backupData": <snapshot> }`.
   The server recalculates the SHA-256 checksum and executes the restore inside an atomic transaction.

---

## 4. Dispensary Edge Offline Mode (Network Outage Resilience)
If an agricultural dispensary in a rural location loses internet connectivity:
1. Counter operators can continue logging cash transactions locally.
2. In-flight transactions are synchronized via `POST /api/sales/checkout` once connectivity resumes.
3. Inventory counts reconcile automatically using atomic database decrements.

---

## 5. Security & User Data Protection Policy
1. **Personally Identifiable Information (PII)**:
   - Farmer National IDs and phone numbers are encrypted at rest using AES-256-GCM.
   - Display fields in the POS interface apply masking (`2547****1802`).
2. **Access Control**:
   - Manager PINs and user passwords are cryptographically salted and hashed using bcrypt.
   - Plaintext credentials and PINs are forbidden across all tables and logs.
3. **Disposable Email Prevention**:
   - All tenant and administrative registrations reject temporary/throwaway email domains.
