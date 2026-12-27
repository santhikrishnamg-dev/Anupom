import express from "express";
import crypto from "crypto";
import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import { mergePettyCashStatements } from "./src/utils/pettyCashUtils";
import nodemailer from "nodemailer";
import {
  checkActiveEmployeeLimit,
  checkActiveEmployeeLimitMiddleware,
  getTenantLicense,
  updateTenantLicense,
  loadLicenses,
  saveLicenses,
  countActiveEmployees,
  isEmployeeActive,
  EXCEEDED_EMPLOYEES_ERROR_MESSAGE,
  DEFAULT_TENANT_ID
} from "./src/server/licensingService";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import {
  initFirebaseAdmin,
  requireAuth,
  requireRole,
  requireHR,
  requireAdmin,
} from "./src/server/authMiddleware";
import {
  extractBearerToken,
  readFirestoreDocRest,
  writeFirestoreDocRest,
} from "./src/server/firestoreRestStore";
import {
  validateRequisitionForSubmission,
  computeJdTextLength,
} from "./src/utils/manpowerRequisitionService";
// Legacy masterEmployees seed import removed for Anupom Trading & Contracting Company
import {
  generateEmployeePassword,
  DEFAULT_EMPLOYEE_PASSWORD,
  isLegacyPass123,
  buildFirstName2026Password,
} from "./src/utils/passwordUtils";
import {
  computeManpowerVarianceReport,
  getMonthKeyNow,
  isValidMonthKey,
} from "./src/services/reports/manpowerVarianceService";

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Behind reverse proxy (Cloud Run / AI Studio)
  app.set("trust proxy", 1);

  // ---- Security baseline ----
  initFirebaseAdmin();
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );
  app.use(express.json({ limit: "25mb" }));

  // Global rate limit on API routes (avoids throttling Vite module downloads)
  const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 1000,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests, please try again later." },
  });
  app.use("/api/", globalLimiter);

  // Stricter limit for expensive / sensitive endpoints
  const strictLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    message: { error: "Rate limit exceeded for this endpoint." },
  });

  // =========================================================================
  // BIOMETRIC / ADMS  (secured)
  // =========================================================================
  const DEVICES_FILE = path.join(process.cwd(), "data-backup", "biometric-devices.json");
  const PUNCHES_FILE = path.join(process.cwd(), "data-backup", "biometric-punches-buffer.json");
  const loadBio = (file: string, fallback: any) => {
    try {
      if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf-8"));
    } catch (e) {
      console.warn("biometric load error", file, e);
    }
    return fallback;
  };
  const saveBio = (file: string, data: unknown) => {
    try {
      const dir = path.dirname(file);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf-8");
    } catch (e) {
      console.warn("biometric save error", file, e);
    }
  };
  let biometricDevices: any[] = loadBio(DEVICES_FILE, []);
  let punchBuffer: any[] = loadBio(PUNCHES_FILE, []);
  let devicesCloudHydrated = false;
  let punchesCloudHydrated = false;

  const hydrateBiometricDevicesFromCloud = async (idToken: string | null) => {
    if (devicesCloudHydrated || !idToken) return;
    const remote = await readFirestoreDocRest<{ devices?: any[] }>(
      "hrm_central_store",
      "biometric_device_registry",
      idToken
    );
    devicesCloudHydrated = true;
    if (remote && Array.isArray(remote.devices)) {
      const byId = new Map<string, any>();
      for (const d of remote.devices) {
        if (d?.deviceId) byId.set(String(d.deviceId), d);
      }
      let localHadMore = false;
      for (const d of biometricDevices) {
        if (!d?.deviceId) continue;
        const id = String(d.deviceId);
        const existing = byId.get(id);
        if (!existing || String(d.lastSeenAt || "") > String(existing.lastSeenAt || "")) {
          byId.set(id, existing ? { ...existing, ...d } : d);
          localHadMore = true;
        }
      }
      biometricDevices = Array.from(byId.values());
      saveBio(DEVICES_FILE, biometricDevices);
      if (localHadMore) {
        writeFirestoreDocRest(
          "hrm_central_store",
          "biometric_device_registry",
          { devices: biometricDevices, _updatedAt: Date.now() },
          idToken
        ).catch(() => {});
      }
    } else if (biometricDevices.length > 0) {
      writeFirestoreDocRest(
        "hrm_central_store",
        "biometric_device_registry",
        { devices: biometricDevices, _updatedAt: Date.now() },
        idToken
      ).catch(() => {});
    }
  };

  const hydrateBiometricPunchesFromCloud = async (idToken: string | null) => {
    if (punchesCloudHydrated || !idToken) return;
    const remote = await readFirestoreDocRest<{ punches?: any[] }>(
      "hrm_central_store",
      "biometric_punches_buffer",
      idToken
    );
    punchesCloudHydrated = true;
    if (remote && Array.isArray(remote.punches)) {
      const byId = new Map<string, any>();
      for (const p of remote.punches) {
        if (p?.id) byId.set(String(p.id), p);
      }
      let localHadMore = false;
      for (const p of punchBuffer) {
        if (p?.id && !byId.has(String(p.id))) {
          byId.set(String(p.id), p);
          localHadMore = true;
        }
      }
      punchBuffer = Array.from(byId.values()).slice(-3000);
      saveBio(PUNCHES_FILE, punchBuffer);
      if (localHadMore) {
        writeFirestoreDocRest(
          "hrm_central_store",
          "biometric_punches_buffer",
          { punches: punchBuffer, _updatedAt: Date.now() },
          idToken
        ).catch(() => {});
      }
    } else if (punchBuffer.length > 0) {
      writeFirestoreDocRest(
        "hrm_central_store",
        "biometric_punches_buffer",
        { punches: punchBuffer, _updatedAt: Date.now() },
        idToken
      ).catch(() => {});
    }
  };

  // Devices list – authenticated only
  app.get("/api/biometric/devices", requireAuth, requireHR, async (req, res) => {
    await hydrateBiometricDevicesFromCloud(extractBearerToken(req));
    res.json({ devices: biometricDevices });
  });

  app.post("/api/biometric/devices", requireAuth, requireHR, async (req, res) => {
    const token = extractBearerToken(req);
    await hydrateBiometricDevicesFromCloud(token);
    const body = req.body || {};
    const deviceId = String(body.deviceId || body.sn || "").trim();
    if (!deviceId) return res.status(400).json({ error: "deviceId is required" });

    const now = new Date().toISOString();
    const existing = biometricDevices.find((d) => d.deviceId === deviceId);
    if (existing) {
      Object.assign(existing, body, { lastSeenAt: now });
    } else {
      biometricDevices.push({
        deviceId,
        brand: body.brand || "Other",
        enabled: body.enabled !== false,
        lastSeenAt: now,
        registeredAt: now,
        ...body,
      });
    }
    saveBio(DEVICES_FILE, biometricDevices);
    if (token) {
      await writeFirestoreDocRest(
        "hrm_central_store",
        "biometric_device_registry",
        { devices: biometricDevices, _updatedAt: Date.now() },
        token
      );
    }
    res.json({ ok: true, devices: biometricDevices });
  });

  // Internal JSON push (from admin tools) – requires auth. Unknown devices rejected.
  app.post("/api/biometric/push", requireAuth, requireHR, async (req, res) => {
    const token = extractBearerToken(req);
    await hydrateBiometricDevicesFromCloud(token);
    await hydrateBiometricPunchesFromCloud(token);

    const body = req.body || {};
    const deviceId = String(body.deviceId || body.sn || "unknown").trim();
    const now = new Date().toISOString();

    const dev = biometricDevices.find((d) => d.deviceId === deviceId);
    if (!dev) {
      return res.status(403).json({
        error: "Unknown device. Register it first via POST /api/biometric/devices",
      });
    }
    dev.lastSeenAt = now;
    saveBio(DEVICES_FILE, biometricDevices);

    const incoming = Array.isArray(body.punches)
      ? body.punches
      : body.empNo || body.punchTime
        ? [body]
        : [];
    if (incoming.length === 0) return res.status(400).json({ error: "No punch records in payload" });

    const accepted: any[] = [];
    for (const p of incoming) {
      const punchTime = p.punchTime || p.time || p.timestamp || now;
      const typeRaw = String(p.type || p.punchType || "UNKNOWN").toUpperCase();
      const type =
        typeRaw === "IN" || typeRaw === "CHECKIN" || typeRaw === "0"
          ? "IN"
          : typeRaw === "OUT" || typeRaw === "CHECKOUT" || typeRaw === "1"
            ? "OUT"
            : typeRaw === "BREAK_START" || typeRaw === "BREAK_END"
              ? typeRaw
              : "UNKNOWN";
      const record = {
        id: `bp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        deviceId,
        empNo: p.empNo || p.employeeCode || p.pin || undefined,
        employeeId: p.employeeId || undefined,
        punchTime: typeof punchTime === "string" ? punchTime : new Date(punchTime).toISOString(),
        type,
        raw: p,
        receivedAt: now,
      };
      punchBuffer.push(record);
      accepted.push(record);
    }
    if (punchBuffer.length > 5000) punchBuffer = punchBuffer.slice(-3000);
    saveBio(PUNCHES_FILE, punchBuffer);
    if (token) {
      await Promise.all([
        writeFirestoreDocRest(
          "hrm_central_store",
          "biometric_device_registry",
          { devices: biometricDevices, _updatedAt: Date.now() },
          token
        ),
        writeFirestoreDocRest(
          "hrm_central_store",
          "biometric_punches_buffer",
          { punches: punchBuffer, _updatedAt: Date.now() },
          token
        ),
      ]);
    }
    res.json({
      ok: true,
      accepted: accepted.length,
      punches: accepted.map((p) => ({ id: p.id, empNo: p.empNo, punchTime: p.punchTime, type: p.type })),
    });
  });

  // Read punches – authenticated
  app.get("/api/biometric/punches", requireAuth, requireHR, async (req, res) => {
    await hydrateBiometricPunchesFromCloud(extractBearerToken(req));
    const since = req.query.since ? String(req.query.since) : null;
    const list = since
      ? punchBuffer.filter((p) => p.receivedAt >= since || p.punchTime >= since)
      : punchBuffer;
    res.json({ count: list.length, punches: list });
  });

  app.post("/api/biometric/punches/clear", requireAuth, requireHR, async (req, res) => {
    const token = extractBearerToken(req);
    await hydrateBiometricPunchesFromCloud(token);
    const ids: string[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    if (ids.length > 0) {
      const idSet = new Set(ids);
      punchBuffer = punchBuffer.filter((p) => !idSet.has(p.id));
    } else {
      punchBuffer = [];
    }
    saveBio(PUNCHES_FILE, punchBuffer);
    if (token) {
      await writeFirestoreDocRest(
        "hrm_central_store",
        "biometric_punches_buffer",
        { punches: punchBuffer, _updatedAt: Date.now() },
        token
      );
    }
    res.json({ ok: true, remaining: punchBuffer.length });
  });

  // --------------------------------------------------------------------------
  // ZKTeco ADMS / iclock compatibility (text/plain)
  // Real devices POST to /iclock/cdata with Content-Type: text/plain
  // --------------------------------------------------------------------------
  app.use("/iclock", express.text({ type: "*/*", limit: "2mb" }));

  app.get("/iclock/cdata", (req, res) => {
    // Device handshake / getrequest – reply OK so the terminal continues
    res.type("text/plain").send("OK");
  });

  app.post("/iclock/cdata", (req, res) => {
    try {
      const raw = typeof req.body === "string" ? req.body : "";
      const sn = String(req.query.SN || req.query.sn || "unknown").trim();
      const now = new Date().toISOString();

      // Only accept punches from already-registered devices
      let dev = biometricDevices.find((d) => d.deviceId === sn);
      if (!dev) {
        console.warn("[ADMS] Rejected punch from unregistered device SN=", sn);
        return res.type("text/plain").send("OK");
      }
      dev.lastSeenAt = now;
      saveBio(DEVICES_FILE, biometricDevices);

      // Simplified ATTLOG parser (common ZKTeco format)
      // Lines: PIN\tTIME\tSTATUS\tVERIFY\tWORKCODE\t...
      const lines = raw.split(/\r?\n/).filter(Boolean);
      let accepted = 0;
      for (const line of lines) {
        if (line.startsWith("ATTLOG") || line.includes("\t")) {
          const parts = line.replace(/^ATTLOG\s*/i, "").split(/\t/);
          if (parts.length >= 2) {
            const pin = parts[0]?.trim();
            const timeStr = parts[1]?.trim();
            const status = parts[2]?.trim() || "0";
            if (pin && timeStr) {
              const type =
                status === "0" || status === "4"
                  ? "IN"
                  : status === "1" || status === "5"
                    ? "OUT"
                    : "UNKNOWN";
              punchBuffer.push({
                id: `adms-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                deviceId: sn,
                empNo: pin,
                punchTime: timeStr.includes("T")
                  ? timeStr
                  : new Date(timeStr.replace(" ", "T") + "Z").toISOString(),
                type,
                raw: { line },
                receivedAt: now,
                source: "ADMS",
              });
              accepted++;
            }
          }
        }
      }
      if (punchBuffer.length > 5000) punchBuffer = punchBuffer.slice(-3000);
      if (accepted > 0) saveBio(PUNCHES_FILE, punchBuffer);

      res.type("text/plain").send("OK");
    } catch (e) {
      console.error("[ADMS] parse error", e);
      res.type("text/plain").send("OK"); // devices expect OK even on parse failure
    }
  });



  // Health check endpoint
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Cross-System Cloud & Local Backup Directory
  const BACKUP_DIR = path.join(process.cwd(), "data-backup");
  const BACKUP_FILE = path.join(BACKUP_DIR, "central-ledger-backup.json");

  try {
    if (!fs.existsSync(BACKUP_DIR)) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
    }
  } catch (e) {
    console.warn("Failed ensuring backup directory:", e);
  }

  let inMemoryLedgerBackup: any = {};
  try {
    const CORE_FILE = path.join(BACKUP_DIR, "master-core.json");
    const EMP_FILE = path.join(BACKUP_DIR, "part-employees.json");
    if (fs.existsSync(CORE_FILE)) {
      const core = JSON.parse(fs.readFileSync(CORE_FILE, "utf-8"));
      inMemoryLedgerBackup = { ...inMemoryLedgerBackup, ...core };
    }
    if (fs.existsSync(EMP_FILE)) {
      const empsRaw = JSON.parse(fs.readFileSync(EMP_FILE, "utf-8"));
      const emps = Array.isArray(empsRaw) ? empsRaw : Object.values(empsRaw);
      if (emps.length > 0) {
        inMemoryLedgerBackup.employees = emps;
      }
    }
    if (fs.existsSync(BACKUP_FILE)) {
      const fileData = JSON.parse(fs.readFileSync(BACKUP_FILE, "utf-8"));
      inMemoryLedgerBackup = { ...inMemoryLedgerBackup, ...fileData };
    }
  } catch (e) {
    console.warn("Could not read backup file:", e);
  }

  // Firestore Quota Status State: track daily write quota limits across all clients
  const QUOTA_STATUS_FILE = path.join(BACKUP_DIR, "firestore-quota-status.json");
  let serverQuotaExhausted = false;
  let serverQuotaTimestamp = Date.now();

  try {
    if (fs.existsSync(QUOTA_STATUS_FILE)) {
      const qData = JSON.parse(fs.readFileSync(QUOTA_STATUS_FILE, "utf-8"));
      if (qData && typeof qData.quotaExhausted === 'boolean') {
        const age = Date.now() - (qData.timestamp || 0);
        if (age < 24 * 60 * 60 * 1000) {
          serverQuotaExhausted = qData.quotaExhausted;
          serverQuotaTimestamp = qData.timestamp;
        } else {
          serverQuotaExhausted = false;
        }
      }
    } else {
      fs.writeFileSync(QUOTA_STATUS_FILE, JSON.stringify({ quotaExhausted: false, timestamp: Date.now() }, null, 2), "utf-8");
    }
  } catch (e) {
    console.warn("Could not read quota status file:", e);
  }

  // Quota status query endpoint
  app.get("/api/sync/quota-status", (_req, res) => {
    return res.json({
      quotaExhausted: serverQuotaExhausted,
      timestamp: serverQuotaTimestamp
    });
  });

  // Quota status update endpoint
  app.post("/api/sync/quota-status", requireAuth, requireAdmin, (req, res) => {
    try {
      const { quotaExhausted, timestamp } = req.body || {};
      serverQuotaExhausted = !!quotaExhausted;
      serverQuotaTimestamp = typeof timestamp === 'number' ? timestamp : Date.now();
      fs.writeFileSync(QUOTA_STATUS_FILE, JSON.stringify({
        quotaExhausted: serverQuotaExhausted,
        timestamp: serverQuotaTimestamp
      }, null, 2), "utf-8");
      return res.json({ status: "ok", quotaExhausted: serverQuotaExhausted });
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || "Failed saving quota status" });
    }
  });

  // Get current synchronized server snapshot
  // Sanitize ledger before export – never return plaintext passwords
  function sanitizeLedgerForExport(ledger: any) {
    if (!ledger || typeof ledger !== "object") return ledger;
    const clone = JSON.parse(JSON.stringify(ledger));
    if (Array.isArray(clone.employees)) {
      clone.employees = clone.employees.map((e: any) => {
        if (!e || typeof e !== "object") return e;
        const { loginPassword, ...rest } = e;
        return rest;
      });
    }
    return clone;
  }

  app.get("/api/sync/cloud-backup", requireAuth, requireAdmin, (req, res) => {
    if (inMemoryLedgerBackup && Object.keys(inMemoryLedgerBackup).length > 0) {
      return res.json({
        status: "ok",
        data: sanitizeLedgerForExport(inMemoryLedgerBackup),
        quotaExhausted: serverQuotaExhausted,
      });
    }
    return res.status(404).json({
      status: "not_found",
      message: "No server backup available yet",
      quotaExhausted: serverQuotaExhausted,
    });
  });

  // Post synchronized server snapshot
  app.post("/api/sync/cloud-backup", requireAuth, requireAdmin, (req, res) => {
    try {
      const payload = req.body;
      if (!payload || typeof payload !== "object") {
        return res.status(400).json({ error: "Invalid payload" });
      }

      // Merge deeply without dropping existing database collections
      const existing = inMemoryLedgerBackup || {};
      inMemoryLedgerBackup = {
        ...existing,
        ...payload,
        serverSavedAt: new Date().toISOString()
      };

      // Specifically ensure pettyCashStatements are merged if provided
      if (Array.isArray(payload.pettyCashStatements) && payload.pettyCashStatements.length > 0) {
        // Last-write-wins merge per statement so a stale client can't clobber newer edits
        inMemoryLedgerBackup.pettyCashStatements = mergePettyCashStatements(
          payload.pettyCashStatements,
          Array.isArray(existing.pettyCashStatements) ? existing.pettyCashStatements : []
        );
      }

      fs.writeFileSync(BACKUP_FILE, JSON.stringify(inMemoryLedgerBackup, null, 2), "utf-8");
      return res.json({ 
        status: "ok", 
        message: "Central ledger backup stored on server", 
        timestamp: inMemoryLedgerBackup.serverSavedAt,
        employeesCount: inMemoryLedgerBackup.employees?.length || 0,
        pettyCashStatementsCount: inMemoryLedgerBackup.pettyCashStatements?.length || 0,
        quotaExhausted: serverQuotaExhausted
      });
    } catch (e: any) {
      console.error("Failed saving cloud backup:", e);
      return res.status(500).json({ error: e?.message || "Failed saving cloud backup" });
    }
  });

  // =========================================================================
  // SUPER ADMIN LICENSING & TIER CONTROL (ACTIVE EMPLOYEE LIMIT VALIDATION)
  // =========================================================================

  let licenseCloudHydrated = false;
  const hydrateTenantLicenseFromCloud = async (idToken: string | null) => {
    if (licenseCloudHydrated || !idToken) return;
    const remote = await readFirestoreDocRest<{ licenses?: Record<string, any> }>(
      "app_settings",
      "tenant_license",
      idToken
    );
    licenseCloudHydrated = true;
    if (remote && remote.licenses && typeof remote.licenses === "object") {
      const merged = { ...loadLicenses(), ...remote.licenses };
      saveLicenses(merged);
    }
  };

  // 1. Get Tenant License configuration and current active employee usage
  app.get("/api/tenant/license", requireAuth, requireAdmin, async (req, res) => {
    try {
      await hydrateTenantLicenseFromCloud(extractBearerToken(req));
      const tenantId = (req.query.tenantId as string) || DEFAULT_TENANT_ID;
      const license = getTenantLicense(tenantId);
      const activeCount = countActiveEmployees(tenantId, inMemoryLedgerBackup.employees);
      const isUnlimited = license.is_unlimited === true || license.max_employee_limit === null || license.max_employee_limit === -1;
      const maxLimit = isUnlimited ? null : license.max_employee_limit;
      const availableSlots = isUnlimited ? null : Math.max(0, (maxLimit || 0) - activeCount);

      return res.json({
        success: true,
        tenantId,
        license: {
          ...license,
          active_employee_count: activeCount,
          available_slots: availableSlots
        },
        usage: {
          active_count: activeCount,
          max_employee_limit: maxLimit,
          is_unlimited: isUnlimited,
          available_slots: availableSlots,
          total_registered_count: inMemoryLedgerBackup.employees?.length || 0
        }
      });
    } catch (e: any) {
      return res.status(500).json({ error: e.message || "Failed retrieving tenant license" });
    }
  });

  // 2. Super Admin endpoint to update Tenant License Tier & Limit
  const handleUpdateTenantLicense = async (req: express.Request, res: express.Response) => {
    try {
      const token = extractBearerToken(req);
      await hydrateTenantLicenseFromCloud(token);
      const {
        tenantId = DEFAULT_TENANT_ID,
        max_employee_limit,
        is_unlimited,
        tierName
      } = req.body || {};

      const updated = updateTenantLicense(tenantId, {
        max_employee_limit: max_employee_limit !== undefined ? max_employee_limit : undefined,
        is_unlimited: is_unlimited !== undefined ? Boolean(is_unlimited) : undefined,
        tierName: tierName || undefined,
        updatedBy: req.body?.updatedBy || "Super Admin"
      });

      const activeCount = countActiveEmployees(tenantId, inMemoryLedgerBackup.employees);
      const availableSlots = updated.is_unlimited ? null : Math.max(0, (updated.max_employee_limit || 0) - activeCount);

      // Also persist to central ledger backup & Cloud Firestore (app_settings/tenant_license)
      if (!inMemoryLedgerBackup.tenantLicenses) {
        inMemoryLedgerBackup.tenantLicenses = {};
      }
      inMemoryLedgerBackup.tenantLicenses[tenantId] = updated;
      try {
        fs.writeFileSync(BACKUP_FILE, JSON.stringify(inMemoryLedgerBackup, null, 2), "utf-8");
      } catch (_) {}
      if (token) {
        await writeFirestoreDocRest(
          "app_settings",
          "tenant_license",
          { licenses: loadLicenses(), _updatedAt: Date.now() },
          token
        );
      }

      return res.json({
        success: true,
        message: `Tenant license tier updated successfully (${updated.is_unlimited ? 'Unlimited Tier' : `Max Limit: ${updated.max_employee_limit}`})`,
        license: {
          ...updated,
          active_employee_count: activeCount,
          available_slots: availableSlots
        }
      });
    } catch (e: any) {
      return res.status(500).json({ error: e.message || "Failed updating tenant license" });
    }
  };

  app.put("/api/tenant/license", requireAuth, requireAdmin, handleUpdateTenantLicense);
  app.post("/api/tenant/license", requireAuth, requireAdmin, handleUpdateTenantLicense);

  // 3. Query active employee count and slot utilization
  app.get("/api/tenant/employees/active-count", requireAuth, requireHR, async (req, res) => {
    await hydrateTenantLicenseFromCloud(extractBearerToken(req));
    const tenantId = (req.query.tenantId as string) || DEFAULT_TENANT_ID;
    const license = getTenantLicense(tenantId);
    const activeCount = countActiveEmployees(tenantId, inMemoryLedgerBackup.employees);
    const isUnlimited = license.is_unlimited === true || license.max_employee_limit === null || license.max_employee_limit === -1;
    const maxLimit = isUnlimited ? null : license.max_employee_limit;

    return res.json({
      tenantId,
      active_count: activeCount,
      total_count: inMemoryLedgerBackup.employees?.length || 0,
      max_employee_limit: maxLimit,
      is_unlimited: isUnlimited,
      available_slots: isUnlimited ? null : Math.max(0, (maxLimit || 0) - activeCount)
    });
  });

  // 4. Centralized Pre-Validation Endpoint: Check if a new active employee can be added
  app.post("/api/employees/validate-limit", requireAuth, requireHR, async (req, res) => {
    try {
      await hydrateTenantLicenseFromCloud(extractBearerToken(req));
      const tenantId = req.body?.tenantId || DEFAULT_TENANT_ID;
      const candidateData = req.body || {};
      const validation = checkActiveEmployeeLimit(tenantId, candidateData, inMemoryLedgerBackup.employees);

      if (!validation.allowed) {
        return res.status(403).json({
          allowed: false,
          error: EXCEEDED_EMPLOYEES_ERROR_MESSAGE,
          message: EXCEEDED_EMPLOYEES_ERROR_MESSAGE,
          statusCode: 403,
          active_count: validation.activeCount,
          max_employee_limit: validation.maxLimit,
          is_unlimited: false
        });
      }

      return res.json({
        allowed: true,
        is_unlimited: validation.isUnlimited,
        active_count: validation.activeCount,
        max_employee_limit: validation.maxLimit,
        available_slots: validation.availableSlots
      });
    } catch (e: any) {
      return res.status(500).json({ error: e.message || "Validation failed" });
    }
  });

  // 5. Protected Endpoint for Enrolling New Employee (Protected by checkActiveEmployeeLimitMiddleware)
  const handleCreateEmployee = (req: express.Request, res: express.Response) => {
    try {
      const tenantId = req.body?.tenantId || DEFAULT_TENANT_ID;
      const newEmpData = req.body;

      if (!newEmpData.name || !newEmpData.empNo) {
        return res.status(400).json({ error: "Employee name and employee number are required" });
      }

      const id = newEmpData.id || `emp-${newEmpData.empNo || Date.now()}`;
      const newEmp = {
        ...newEmpData,
        id,
        tenantId,
        status: newEmpData.status || 'Active',
        createdAt: new Date().toISOString()
      };

      if (!Array.isArray(inMemoryLedgerBackup.employees)) {
        inMemoryLedgerBackup.employees = [];
      }

      // Check if employee number already exists
      const existingIdx = inMemoryLedgerBackup.employees.findIndex(
        (e: any) => e.id === id || e.empNo === newEmp.empNo
      );

      if (existingIdx !== -1) {
        inMemoryLedgerBackup.employees[existingIdx] = {
          ...inMemoryLedgerBackup.employees[existingIdx],
          ...newEmp
        };
      } else {
        inMemoryLedgerBackup.employees.unshift(newEmp);
      }

      // Save to disk
      try {
        fs.writeFileSync(BACKUP_FILE, JSON.stringify(inMemoryLedgerBackup, null, 2), "utf-8");
      } catch (_) {}

      const activeCount = countActiveEmployees(tenantId, inMemoryLedgerBackup.employees);
      const license = getTenantLicense(tenantId);

      return res.status(201).json({
        success: true,
        message: `Employee ${newEmp.name} (#${newEmp.empNo}) registered successfully`,
        employee: newEmp,
        active_count: activeCount,
        max_employee_limit: license.is_unlimited ? null : license.max_employee_limit
      });
    } catch (e: any) {
      return res.status(500).json({ error: e.message || "Failed creating employee" });
    }
  };

  app.post("/api/employees", requireAuth, requireHR, checkActiveEmployeeLimitMiddleware, handleCreateEmployee);
  app.post("/api/employees/enroll", requireAuth, requireHR, checkActiveEmployeeLimitMiddleware, handleCreateEmployee);

  // 6. Slot Reusability: Update Employee Status (Active <-> Inactive)
  // Changing to 'inactive' frees up a slot immediately!
  // Reactivating an employee checks if an active slot is available.
  app.patch("/api/employees/:id/status", requireAuth, requireHR, (req, res) => {
    try {
      const { id } = req.params;
      const { status, is_active, tenantId = DEFAULT_TENANT_ID } = req.body || {};

      if (!Array.isArray(inMemoryLedgerBackup.employees)) {
        inMemoryLedgerBackup.employees = [];
      }

      const empIndex = inMemoryLedgerBackup.employees.findIndex(
        (e: any) => e.id === id || e.empNo === id
      );

      if (empIndex === -1) {
        return res.status(404).json({ error: "Employee record not found" });
      }

      const existingEmp = inMemoryLedgerBackup.employees[empIndex];
      const currentlyActive = isEmployeeActive(existingEmp);
      const targetActive = typeof is_active === 'boolean' 
        ? is_active 
        : isEmployeeActive({ status: status || existingEmp.status });

      // If transitioning from INACTIVE -> ACTIVE, check if an active slot is available!
      if (!currentlyActive && targetActive) {
        const validation = checkActiveEmployeeLimit(tenantId, { status: 'Active' }, inMemoryLedgerBackup.employees);
        if (!validation.allowed) {
          return res.status(403).json({
            error: EXCEEDED_EMPLOYEES_ERROR_MESSAGE,
            message: EXCEEDED_EMPLOYEES_ERROR_MESSAGE,
            statusCode: 403,
            active_count: validation.activeCount,
            max_employee_limit: validation.maxLimit
          });
        }
      }

      // Apply status change
      const updatedStatus = status || (targetActive ? 'Active' : 'Inactive');
      inMemoryLedgerBackup.employees[empIndex] = {
        ...existingEmp,
        status: updatedStatus,
        is_active: targetActive,
        updatedAt: new Date().toISOString()
      };

      try {
        fs.writeFileSync(BACKUP_FILE, JSON.stringify(inMemoryLedgerBackup, null, 2), "utf-8");
      } catch (_) {}

      const newActiveCount = countActiveEmployees(tenantId, inMemoryLedgerBackup.employees);
      const license = getTenantLicense(tenantId);
      const isUnlimited = license.is_unlimited === true || license.max_employee_limit === -1 || license.max_employee_limit === null;

      return res.json({
        success: true,
        message: targetActive 
          ? `Employee reactivated (slot utilized). Active employees: ${newActiveCount}` 
          : `Employee marked inactive (slot freed up!). Active employees: ${newActiveCount}`,
        employee: inMemoryLedgerBackup.employees[empIndex],
        active_count: newActiveCount,
        max_employee_limit: isUnlimited ? null : license.max_employee_limit,
        available_slots: isUnlimited ? null : Math.max(0, (license.max_employee_limit || 0) - newActiveCount)
      });
    } catch (e: any) {
      return res.status(500).json({ error: e.message || "Failed updating employee status" });
    }
  });

  // Lazy Gemini AI client initialization
  let aiClient: GoogleGenAI | null = null;
  function getAI(): GoogleGenAI {
    if (!aiClient) {
      aiClient = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY || "",
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });
    }
    return aiClient;
  }

  // API Endpoint for Document Data Extraction / OCR
  app.post("/api/extract-document", requireAuth, strictLimiter, async (req, res) => {
    try {
      const { fileDataUrl, fileName, docCategory } = req.body;

      if (!fileDataUrl && !fileName) {
        return res.status(400).json({ error: "No document data provided" });
      }

      let base64Data = "";
      let mimeType = "image/jpeg";

      if (fileDataUrl && fileDataUrl.includes("base64,")) {
        const parts = fileDataUrl.split("base64,");
        base64Data = parts[1];
        const match = parts[0].match(/data:(.*?);/);
        if (match) {
          mimeType = match[1];
        }
      }

      const apiKey = process.env.GEMINI_API_KEY;

      if (apiKey && base64Data) {
        if (docCategory === "purchase_order") {
          const prompt = `Analyze this Purchase Order / Invoice / Quotation document image or scan. Extract the exact details into structured JSON format:
- vendorName: Supplier or vendor company name
- vendorCR: Commercial Registration or CR number
- vendorPhone: Contact telephone number
- vendorAddress: Office/warehouse address
- poNumber: PO or Quotation reference number
- date: Order date in YYYY-MM-DD
- paymentTerms: Payment terms (e.g., '90 Days')
- deliveryLocation: Project or delivery site location
- items: Array of objects with description, unit (UOM), quantity, and unitPrice in QAR.
`;

          const response = await getAI().models.generateContent({
            model: "gemini-4-hydrogen",
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: mimeType,
                    data: base64Data,
                  },
                },
                { text: prompt },
              ],
            },
            config: {
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  vendorName: { type: Type.STRING },
                  vendorCR: { type: Type.STRING },
                  vendorPhone: { type: Type.STRING },
                  vendorAddress: { type: Type.STRING },
                  poNumber: { type: Type.STRING },
                  date: { type: Type.STRING },
                  paymentTerms: { type: Type.STRING },
                  deliveryLocation: { type: Type.STRING },
                  items: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        description: { type: Type.STRING },
                        unit: { type: Type.STRING },
                        quantity: { type: Type.NUMBER },
                        unitPrice: { type: Type.NUMBER },
                      },
                    },
                  },
                },
              },
            },
          });

          const extracted = JSON.parse(response.text || "{}");
          return res.json({ success: true, data: extracted, source: "ai" });
        } else {
          // Employee document extraction (QID, Passport, Visa, Contract, License, etc.)
          const prompt = `Analyze this official employee document (Qatar QID, Passport, Visa, Work Permit, Contract, Driving License).
Extract the following details accurately into structured JSON:
- docType: One of ['QID', 'Gate Pass', 'Passport', 'Visa', 'Work Permit', 'Employment Contract', 'Medical Certificate', 'Driving License', 'Other']
- docNumber: Unique document or ID number
- employeeName: Employee's full name as printed on document
- issueDate: Issue date in YYYY-MM-DD format
- expiryDate: Expiry date in YYYY-MM-DD format
- notes: Issuing authority or department notes
`;

          const response = await getAI().models.generateContent({
            model: "gemini-4-hydrogen",
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: mimeType,
                    data: base64Data,
                  },
                },
                { text: prompt },
              ],
            },
            config: {
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  docType: { type: Type.STRING },
                  docNumber: { type: Type.STRING },
                  employeeName: { type: Type.STRING },
                  issueDate: { type: Type.STRING },
                  expiryDate: { type: Type.STRING },
                  notes: { type: Type.STRING },
                },
              },
            },
          });

          const extracted = JSON.parse(response.text || "{}");
          return res.json({ success: true, data: extracted, source: "ai" });
        }
      } else if (!apiKey) {
        return res.status(503).json({
          success: false,
          code: "AI_UNCONFIGURED",
          error: "Document AI extraction requires GEMINI_API_KEY to be configured on the server. Please enter the document fields manually.",
        });
      } else {
        return res.status(400).json({
          success: false,
          code: "MISSING_DOCUMENT_PAYLOAD",
          error: "Please attach a valid image or PDF document before running AI extraction.",
        });
      }
    } catch (err: any) {
      console.error("Extraction error:", err);
      return res.status(502).json({
        success: false,
        code: "EXTRACTION_FAILED",
        error: err?.message || "Document extraction failed. Please enter the fields manually.",
      });
    }
  });

  // API Endpoint for Automated Admin & Incident Letter Preparation / Translation
  app.post("/api/generate-letter", requireAuth, strictLimiter, async (req, res) => {
    try {
      const {
        letterType = "warning_1",
        subject = "",
        incidentDetails = "",
        employeeDetails = {},
        targetLanguage = "en",
        signatoryName = "Authorized Signatory",
        signatoryTitle = "Human Resources & Administration",
        letterDate = new Date().toISOString().split("T")[0]
      } = req.body;

      const apiKey = process.env.GEMINI_API_KEY;

      const langNames: Record<string, string> = {
        en: "English",
        ar: "Arabic (اللغة العربية الفصحى)",
        hi: "Hindi (शुद्ध मानक हिंदी)",
        ml: "Malayalam (ശുദ്ധ മലയാളം)",
        bn: "Bengali (প্রমিত বাংলা)"
      };

      const langLabel = langNames[targetLanguage] || "English";

      const trimmedIncident = String(incidentDetails || "").trim();

      if (apiKey && trimmedIncident && targetLanguage !== "en") {
        const prompt = `You are formatting an official HR letter in ${langLabel} for Anupom Trading & Contracting Company.

RECIPIENT & LETTER METADATA:
- Issuance Date: ${letterDate}
- Subject Line: ${subject}
- Employee Full Name: ${employeeDetails.name || "Staff Member"}
- Employee ID: ${employeeDetails.empNo || "N/A"}
- Position / Job Title: ${employeeDetails.designation || "Staff Member"}
- Department / Project: ${employeeDetails.department || "Operations"}

INSERTED INCIDENT / REASON DETAILS:
"""
${trimmedIncident}
"""

STRICT CONTENT RULES (MANDATORY):
1. USE ONLY INSERTED DETAILS: Base the letter body STRICTLY and EXCLUSIVELY on the text inside "INSERTED INCIDENT / REASON DETAILS" above (translated faithfully into ${langLabel} if ${langLabel} is not English, preserving exact facts, dates, amounts, and names as given).
2. DO NOT ADD ANY ADDITIONAL DETAILS: Do NOT invent, expand, embellish, or append ANY extra paragraphs, introductory filler, legal citations (do not add Qatar Labour Law articles unless explicitly written in the inserted text), numbered sections (no "Operational Impact", "Corrective Action Plan", "Disciplinary Consequences", "Handover", or salary breakdowns), or closing warnings.
3. NO LETTERHEAD REPETITION: Do NOT output any company name header, logo, telephone, email, CR number, or address.
4. NO CLOSING SIGN-OFFS: Do NOT output "Sincerely", "Regards", signatory name/title, or employee acknowledgment/signature lines.
5. REQUIRED OUTPUT STRUCTURE:
   - Recipient metadata lines (${targetLanguage === "ar" ? "التاريخ، إلى، الرقم الوظيفي، المسمى الوظيفي، القسم / المشروع، الموضوع" : "DATE, TO, EMPLOYEE ID, POSITION, DEPARTMENT, SUBJECT"})
   - One brief salutation line (e.g., "Dear ${employeeDetails.name || "Employee"},")
   - Blank line followed ONLY by the formatted/translated content from INSERTED INCIDENT / REASON DETAILS.`;

        const response = await getAI().models.generateContent({
          model: "gemini-4-hydrogen",
          contents: prompt,
        });

        const letterText = response.text || "";
        return res.json({ success: true, letterText, language: targetLanguage, source: "ai" });
      } else {
        // Strict template rendering ONLY metadata, salutation, and inserted details
        const fallbackText = generateFallbackLetterTemplate(
          letterType,
          subject,
          trimmedIncident,
          employeeDetails,
          targetLanguage,
          signatoryName,
          signatoryTitle,
          letterDate
        );
        return res.json({ success: true, letterText: fallbackText, language: targetLanguage, source: "template" });
      }
    } catch (err: any) {
      console.error("Letter generation error:", err);
      const fallbackText = generateFallbackLetterTemplate(
        req.body.letterType || "warning_1",
        req.body.subject || "",
        String(req.body.incidentDetails || "").trim(),
        req.body.employeeDetails || {},
        req.body.targetLanguage || "en",
        req.body.signatoryName || "Authorized Signatory",
        req.body.signatoryTitle || "HR Manager",
        req.body.letterDate || new Date().toISOString().split("T")[0]
      );
      return res.json({ success: true, letterText: fallbackText, language: req.body.targetLanguage || "en", source: "fallback_template", warning: err.message });
    }
  });

  // Helper: Create Nodemailer Transporter from Company Settings or environment secrets (starts blank)
  const DEFAULT_SMTP_HOST = "";
  const DEFAULT_SMTP_EMAIL = "";

  function getEffectiveSmtpEnv() {
    const host = (process.env.SMTP_HOST || DEFAULT_SMTP_HOST).trim();
    const port = Number(process.env.SMTP_PORT || 587);
    const security = (process.env.SMTP_SECURITY || (port === 465 ? "SSL" : "TLS / STARTTLS")).trim();
    const user = (process.env.SMTP_USER || DEFAULT_SMTP_EMAIL).trim();
    const fromEmail = (process.env.SMTP_FROM_EMAIL || user || DEFAULT_SMTP_EMAIL).trim();
    const fromName = (process.env.SMTP_FROM_NAME || "").trim();
    const pass = (process.env.SMTP_PASS || "").trim();
    return { host, port, security, user, fromEmail, fromName, pass };
  }

  function getSmtpTransporter(customConfig?: any) {
    const env = getEffectiveSmtpEnv();
    const hasCustomPassword = Boolean(customConfig?.passwordOrApiKey && String(customConfig.passwordOrApiKey).trim());
    // When no password is supplied from the browser UI and server env SMTP_PASS is set,
    // prefer the server environment config so stale browser defaults never override published secrets.
    const useEnv = !hasCustomPassword && Boolean(env.pass);

    const host = (useEnv ? env.host : (customConfig?.host || env.host || DEFAULT_SMTP_HOST)).trim();
    const port = Number(useEnv ? env.port : (customConfig?.port || env.port || 587));
    const user = (
      useEnv
        ? env.user
        : (customConfig?.username || customConfig?.senderEmail || env.user || DEFAULT_SMTP_EMAIL)
    ).trim();
    const rawPass = (useEnv ? env.pass : (customConfig?.passwordOrApiKey || env.pass || "")).trim();
    const isGmail = host.toLowerCase().includes("gmail.com") || host.toLowerCase().includes("googlemail.com");
    const isOffice365 = host.toLowerCase().includes("office365.com") || host.toLowerCase().includes("outlook.com");
    // Google displays 16-character App Passwords with spaces; strip whitespace for Gmail SMTP auth.
    const pass = isGmail ? rawPass.replace(/\s+/g, "") : rawPass;
    const security = (
      useEnv
        ? env.security
        : (customConfig?.security || (port === 465 ? "SSL" : "TLS / STARTTLS"))
    ).trim();
    const secure = port === 465 || security === "SSL";
    const requireTLS = security === "TLS / STARTTLS" || (security !== "None" && (isOffice365 || isGmail || port === 587));

    if (!host || !user || !pass) {
      throw new Error(
        `SMTP credentials not configured. Enter SMTP Host, Username, and Password in Email & SMTP Settings or set SMTP_HOST, SMTP_USER, and SMTP_PASS in server secrets.`
      );
    }

    const fromEmail = (
      useEnv ? env.fromEmail : (customConfig?.senderEmail || user || env.fromEmail)
    ).trim();
    const fromName = (
      useEnv ? env.fromName : (customConfig?.senderName || env.fromName)
    ).trim();

    return {
      transporter: nodemailer.createTransport({
        host,
        port,
        secure,
        requireTLS,
        auth: {
          user,
          pass,
        },
        tls: {
          minVersion: "TLSv1.2",
          rejectUnauthorized: process.env.SMTP_ALLOW_SELF_SIGNED === "true" ? false : true,
        },
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 20000,
      }),
      fromEmail,
      fromName,
      host,
      port,
      user,
      security,
      isGmail,
      isOffice365,
      source: useEnv ? "server_env" : "ui_config",
    };
  }

  // Read-only SMTP server configuration status (never exposes passwords or secrets)
  app.get("/api/payroll/smtp-status", requireAuth, requireHR, (_req, res) => {
    const env = getEffectiveSmtpEnv();
    return res.json({
      envConfigured: Boolean(env.pass && env.user),
      host: env.host,
      port: env.port,
      security: env.security,
      user: env.user,
      fromEmail: env.fromEmail,
      fromName: env.fromName,
      hasServerPassword: Boolean(env.pass),
    });
  });

  // API Endpoint to Test SMTP Connection & Send Verification Mail
  app.post("/api/payroll/test-smtp", requireAuth, requireHR, async (req, res) => {
    try {
      const { smtp, recipientEmail } = req.body || {};
      const { transporter, fromEmail, fromName, host, port, user, isGmail, isOffice365, source } =
        getSmtpTransporter(smtp);
      const providerLabel = isGmail ? "Gmail SMTP" : isOffice365 ? "Microsoft 365 SMTP" : "SMTP";

      // Verify connection and authentication with SMTP server
      await transporter.verify();

      const testTarget = recipientEmail || fromEmail;

      // Send a live verification test email
      const info = await transporter.sendMail({
        from: `"${fromName}" <${fromEmail}>`,
        to: testTarget,
        subject: `[VERIFIED] ${providerLabel} Dispatcher Test - Anupom Trading & Contracting Company`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
            <h2 style="color: #0f172a; border-bottom: 2px solid #8B1D24; padding-bottom: 10px;">${providerLabel} Connection Verified</h2>
            <p style="color: #334155; font-size: 14px;">Your <strong>${providerLabel}</strong> mail server has been successfully authenticated and connected to <strong>Anupom Trading & Contracting Company HRMIS</strong>.</p>
            <table style="width: 100%; font-size: 12px; margin-top: 15px; border-collapse: collapse;">
              <tr><td style="padding: 6px; color: #64748b; font-weight: bold;">SMTP Host:</td><td style="padding: 6px; font-family: monospace;">${host}:${port}</td></tr>
              <tr><td style="padding: 6px; color: #64748b; font-weight: bold;">Authenticated Account:</td><td style="padding: 6px; font-family: monospace;">${user}</td></tr>
              <tr><td style="padding: 6px; color: #64748b; font-weight: bold;">Credential Source:</td><td style="padding: 6px; font-family: monospace;">${source === "server_env" ? "Published Server Environment" : "Admin SMTP Settings"}</td></tr>
              <tr><td style="padding: 6px; color: #64748b; font-weight: bold;">Verified Timestamp:</td><td style="padding: 6px;">${new Date().toLocaleString()}</td></tr>
            </table>
            <p style="margin-top: 20px; font-size: 12px; color: #10b981; font-weight: bold;">✓ You are now ready to dispatch real employee monthly payslips with PDF statements directly to employee inboxes.</p>
          </div>
        `,
      });

      return res.json({
        success: true,
        message: `${providerLabel} connection to ${host}:${port} authenticated successfully (${user})! Test verification email delivered to ${testTarget}.`,
        messageId: info.messageId,
        credentialSource: source,
      });
    } catch (err: any) {
      console.error("SMTP Test Error:", err);
      const errMsg = err.message || "";
      const isSecurityDefaults = errMsg.includes("security defaults policy") || errMsg.includes("5.7.139") || (errMsg.includes("535") && errMsg.includes("Authentication unsuccessful"));
      const isGmailAuthErr =
        errMsg.includes("534") ||
        errMsg.includes("535-5.7.8") ||
        errMsg.includes("Application-specific password") ||
        (String(req.body?.smtp?.host || process.env.SMTP_HOST || DEFAULT_SMTP_HOST).toLowerCase().includes("gmail") &&
          (errMsg.includes("535") || err.code === "EAUTH"));

      let userAdvice = "";
      if (isGmailAuthErr) {
        userAdvice = " [Gmail Authentication Failed: Google requires 2-Step Verification and a 16-character App Password (not your regular Gmail password). Create one at https://myaccount.google.com/apppasswords and enter it in Email & SMTP Setup or set SMTP_PASS in server secrets.]";
      } else if (isSecurityDefaults) {
        userAdvice = " [Microsoft 365 Security Defaults Block: Your Microsoft 365 organization has Security Defaults enabled which blocks basic SMTP login. Solution: 1) Use Gmail SMTP with a 16-character App Password, 2) Use an SMTP relay provider, or 3) Ask your M365 Admin to enable SMTP AUTH for this mailbox.]";
      } else if (errMsg.includes("535") || errMsg.includes("Authentication") || err.code === "EAUTH") {
        userAdvice = " [Authentication Failed: Please check your password or use a 16-character App Password if 2FA/MFA is enabled.]";
      } else if (err.code === "ETIMEDOUT" || err.code === "ESOCKET") {
        userAdvice = " [Connection timed out. Please verify that port 587 (or 465 SSL) is not blocked by firewall.]";
      }

      return res.status(400).json({
        success: false,
        error: `${err.message}${userAdvice}`,
        code: isGmailAuthErr ? "GMAIL_AUTH_FAILED" : isSecurityDefaults ? "M365_SECURITY_DEFAULTS" : (err.code || "SMTP_ERROR"),
        isSecurityDefaults,
      });
    }
  });

  // API Endpoint for Dispatching Monthly Payslip Email
  app.post("/api/payroll/send-payslip-email", requireAuth, requireHR, async (req, res) => {
    try {
      const {
        employeeId,
        empNo,
        employeeName,
        employeeEmail,
        month,
        year,
        netPay,
        subject,
        cc,
        customNote,
        htmlBody,
        attachment,
        smtp,
      } = req.body;

      if (!employeeEmail || !employeeName) {
        return res.status(400).json({ error: "Employee email and name are required" });
      }

      const compName = req.body.companyName || "Anupom Trading & Contracting Company";
      const fallbackYear = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Qatar", year: "numeric" }).format(new Date())) || new Date().getUTCFullYear();
      const wpsRef = `QCB-WPS-${year || fallbackYear}-${empNo || "0000"}`;
      const emailSubject = subject || `Your Payslip for ${month}, ${year} - ${compName}`;

      let deliveryStatus = "Delivered";
      let deliveryDetails = "";
      let messageId = "";

      // Check if SMTP credentials are provided
      try {
        const { transporter, fromEmail, fromName, isGmail, isOffice365 } = getSmtpTransporter(smtp);
        const providerLabel = isGmail ? "Gmail SMTP" : isOffice365 ? "Microsoft 365 SMTP" : "SMTP";

        const mailAttachments: any[] = [];
        if (attachment && attachment.content && attachment.filename) {
          let attachmentContent: any = attachment.content;

          if (typeof attachmentContent === "string" && attachmentContent.startsWith("data:")) {
            const commaIdx = attachmentContent.indexOf(",");
            if (commaIdx !== -1) {
              attachmentContent = Buffer.from(attachmentContent.slice(commaIdx + 1), "base64");
            }
          } else if (
            attachment.encoding === "base64" || 
            attachment.contentType === "application/pdf" || 
            (typeof attachmentContent === "string" && attachmentContent.startsWith("JVBERi"))
          ) {
            try {
              attachmentContent = Buffer.from(attachmentContent, "base64");
            } catch (_) {}
          }

          // Strictly enforce .pdf extension and application/pdf contentType
          const safeFilename = attachment.filename.toLowerCase().endsWith(".pdf")
            ? attachment.filename
            : `${attachment.filename.replace(/\.[^/.]+$/, "")}.pdf`;

          mailAttachments.push({
            filename: safeFilename,
            content: attachmentContent,
            contentType: "application/pdf",
          });
        }

        const defaultBody = `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
            <h2 style="color: #0f172a; border-bottom: 2px solid #8B1D24; padding-bottom: 10px;">${compName} - Monthly Salary Statement</h2>
            <p>Dear <strong>${employeeName}</strong>,</p>
            <p>Your official monthly salary statement for <strong>${month} ${year}</strong> has been disbursed via Qatar WPS.</p>
            <div style="background-color: #f1f5f9; padding: 12px; border-radius: 6px; margin: 15px 0;">
              <div><strong>Employee ID:</strong> ${empNo}</div>
              <div><strong>Net Transferred Wage:</strong> QAR ${Number(netPay || 0).toFixed(2)}</div>
              <div><strong>Payment Date:</strong> ${req.body.paymentDate || new Date().toISOString().split("T")[0]}</div>
              <div><strong>WPS Reference:</strong> ${wpsRef}</div>
            </div>
            ${customNote ? `<p style="font-style: italic; color: #475569;">${customNote}</p>` : ""}
            <p style="font-size: 12px; color: #64748b;">Please find attached your official salary statement PDF document.</p>
          </div>
        `;

        const mailOptions: any = {
          from: `"${fromName}" <${fromEmail}>`,
          to: employeeEmail,
          subject: emailSubject,
          html: htmlBody || defaultBody,
          attachments: mailAttachments.length > 0 ? mailAttachments : undefined,
        };

        if (cc) {
          mailOptions.cc = cc;
        }

        const info = await transporter.sendMail(mailOptions);
        messageId = info.messageId;
        deliveryDetails = `Sent via ${providerLabel} (${fromEmail}) • MsgId: ${info.messageId}`;
      } catch (smtpErr: any) {
        console.error("SMTP sending error:", smtpErr);
        // If credentials were provided but sending failed, return error to client
        if (smtp?.passwordOrApiKey || process.env.SMTP_PASS) {
          let advice = "";
          if (smtpErr.message?.includes("535") || smtpErr.code === "EAUTH") {
            advice = " Authentication failed. For Gmail, use a 16-character Google App Password (with 2-Step Verification enabled). For Microsoft 365, verify Authenticated SMTP is enabled.";
          }
          return res.status(400).json({
            success: false,
            error: `Failed to deliver email to ${employeeEmail}: ${smtpErr.message}${advice}`,
            code: smtpErr.code || "SEND_FAILED",
          });
        } else {
          // If no password configured yet, inform the client
          return res.status(400).json({
            success: false,
            error: "SMTP credentials not configured. Please configure SMTP settings in Email & SMTP Setup or set SMTP_HOST, SMTP_USER, and SMTP_PASS in server secrets.",
            code: "NO_CREDENTIALS",
          });
        }
      }

      return res.json({
        success: true,
        message: `Payslip email for ${month} ${year} successfully delivered to ${employeeEmail}`,
        messageId,
        log: {
          id: `LOG-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          employeeId,
          employeeName,
          employeeEmail,
          empNo,
          month,
          year,
          netPay,
          subject: emailSubject,
          paymentDate: req.body.paymentDate || new Date().toISOString().split("T")[0],
          status: deliveryStatus,
          sentAt: new Date().toLocaleString(),
          wpsReference: wpsRef,
          deliveredBy: deliveryDetails || "Anupom HR Mail",
        },
      });
    } catch (err: any) {
      console.error("Payslip email error:", err);
      return res.status(500).json({ error: err.message || "Failed to dispatch email" });
    }
  });

  // =========================================================================
  // WORKFLOW APPROVAL NOTIFICATIONS (EMAIL DISPATCH & AUDIT LOGGING)
  // =========================================================================
  app.post("/api/workflow/notify-approver", requireAuth, requireHR, async (req, res) => {
    try {
      const {
        tenantId = DEFAULT_TENANT_ID,
        moduleKey,
        recordId,
        recordRef = '',
        stageLabel,
        toEmail,
        toName,
        subject,
        htmlContent,
        smtp
      } = req.body;

      if (!toEmail || !toEmail.trim()) {
        const skippedLog = {
          id: `NOTIF-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          tenantId,
          moduleKey,
          recordId: String(recordId || ''),
          recordRef,
          stageLabel: stageLabel || 'Approval Stage',
          toEmail: '',
          toName: toName || 'Unassigned Approver',
          subject: subject || 'Workflow Approval Notification',
          status: 'Skipped (no email)',
          sentAt: new Date().toISOString(),
          error: 'No valid recipient email address configured on approver record'
        };
        return res.json({
          success: false,
          status: 'Skipped (no email)',
          message: 'Notification skipped: approver has no email configured.',
          log: skippedLog
        });
      }

      let emailStatus: 'Sent' | 'Failed' | 'Skipped (no email)' = 'Sent';
      let errorMsg: string | undefined = undefined;
      let messageId: string | undefined = undefined;

      try {
        const { transporter, fromEmail, fromName } = getSmtpTransporter(smtp);
        const info = await transporter.sendMail({
          from: `"${fromName}" <${fromEmail}>`,
          to: toEmail.trim(),
          subject: subject || `[Action Required] Approval Pending for ${recordRef || moduleKey}`,
          html: htmlContent || `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
              <h2 style="color: #0f172a; border-bottom: 2px solid #0284c7; padding-bottom: 10px;">Approval Action Required</h2>
              <p style="color: #334155; font-size: 14px;">Dear ${toName || 'Approver'},</p>
              <p style="color: #334155; font-size: 14px;">A new request in <strong>${stageLabel || moduleKey}</strong> (${recordRef || recordId}) requires your review and approval in the HRMS ERP.</p>
              <div style="margin: 20px 0; padding: 15px; background-color: #f8fafc; border-left: 4px solid #0284c7; font-size: 13px;">
                <p style="margin: 0; color: #1e293b;"><strong>Module:</strong> ${moduleKey}</p>
                <p style="margin: 5px 0 0; color: #1e293b;"><strong>Reference:</strong> ${recordRef || recordId}</p>
                <p style="margin: 5px 0 0; color: #1e293b;"><strong>Stage:</strong> ${stageLabel}</p>
              </div>
              <p style="color: #64748b; font-size: 12px;">Please log in to the ERP portal to review the full details and approve or reject this request.</p>
            </div>
          `
        });
        messageId = info.messageId;
      } catch (err: any) {
        console.warn("Workflow email dispatch failed:", err.message);
        emailStatus = 'Failed';
        errorMsg = err.message || 'SMTP dispatch error';
      }

      const log = {
        id: `NOTIF-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        tenantId,
        moduleKey,
        recordId: String(recordId || ''),
        recordRef,
        stageLabel: stageLabel || 'Approval Stage',
        toEmail: toEmail.trim(),
        toName: toName || 'Approver',
        subject: subject || 'Workflow Approval Notification',
        status: emailStatus,
        sentAt: new Date().toISOString(),
        error: errorMsg
      };

      try {
        if (!inMemoryLedgerBackup.approvalNotificationLogs) {
          inMemoryLedgerBackup.approvalNotificationLogs = [];
        }
        inMemoryLedgerBackup.approvalNotificationLogs.unshift(log);
        if (inMemoryLedgerBackup.approvalNotificationLogs.length > 500) {
          inMemoryLedgerBackup.approvalNotificationLogs = inMemoryLedgerBackup.approvalNotificationLogs.slice(0, 500);
        }
      } catch (_) {}

      return res.json({
        success: emailStatus === 'Sent',
        status: emailStatus,
        messageId,
        log
      });
    } catch (err: any) {
      console.error("Workflow notification route error:", err);
      return res.status(500).json({ error: err.message || "Failed processing workflow notification" });
    }
  });

  // =========================================================================
  // EMPLOYEE LOGIN CREDENTIAL ISSUANCE, VERIFICATION & EMAIL DELIVERY
  // =========================================================================
  interface StoredEmployeeCredential {
    employeeId: string;
    empNo: string;
    name: string;
    email: string;
    qid: string;
    department: string;
    designation: string;
    username: string;
    authEmail: string;
    role: string;
    loginEnabled: boolean;
    mustChangePassword: boolean;
    passwordHash: string;
    issuedAt: string;
    issuedBy: string;
    updatedAt: string;
  }

  const CREDENTIALS_FILE = path.join(process.cwd(), "data-backup", "employee-credentials.json");

  const escapeHtmlServer = (value: unknown): string =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const hashScryptPassword = (plain: string): string => {
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
    return `scrypt$${salt}$${derived}`;
  };

  const verifyScryptPassword = (plain: string, storedHash: string): boolean => {
    try {
      const parts = String(storedHash || "").split("$");
      if (parts.length !== 3 || parts[0] !== "scrypt") return false;
      const [, salt, hexHash] = parts;
      const actualBuf = Buffer.from(hexHash, "hex");
      const derivedBuf = crypto.scryptSync(plain, salt, 64);
      if (actualBuf.length !== derivedBuf.length) return false;
      return crypto.timingSafeEqual(actualBuf, derivedBuf);
    } catch {
      return false;
    }
  };

  const loadCredentialRegistry = (): StoredEmployeeCredential[] => {
    try {
      if (fs.existsSync(CREDENTIALS_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(CREDENTIALS_FILE, "utf-8"));
        return Array.isArray(parsed?.records) ? parsed.records : [];
      }
    } catch (e) {
      console.warn("Credential registry read warning:", e);
    }
    return [];
  };

  const saveCredentialRegistry = (records: StoredEmployeeCredential[]): void => {
    try {
      const dir = path.dirname(CREDENTIALS_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        CREDENTIALS_FILE,
        JSON.stringify({ updatedAt: new Date().toISOString(), records }, null, 2),
        "utf-8"
      );
    } catch (e) {
      console.warn("Credential registry write warning:", e);
    }
  };

  let employeeCredentialRegistry: StoredEmployeeCredential[] = loadCredentialRegistry();

  const buildCorporateAuthEmail = (username: string, empNo: string, email?: string): string => {
    const mail = (email || "").trim().toLowerCase();
    if (mail && mail.includes("@")) return mail;
    const safeUser = (username || empNo || "user").toLowerCase().trim().replace(/^@/, "").replace(/[^a-z0-9._-]/g, "");
    return `${safeUser || "user"}@anupomtrading.local`;
  };

  const sanitizeCredResponse = (rec: StoredEmployeeCredential) => ({
    employeeId: rec.employeeId,
    empNo: rec.empNo,
    name: rec.name,
    email: rec.email,
    qid: rec.qid,
    department: rec.department,
    designation: rec.designation,
    username: rec.username,
    authEmail: rec.authEmail,
    role: rec.role,
    loginEnabled: rec.loginEnabled,
    mustChangePassword: rec.mustChangePassword,
    issuedAt: rec.issuedAt,
    issuedBy: rec.issuedBy,
    updatedAt: rec.updatedAt,
  });

  app.post("/api/employees/issue-credentials", requireAuth, requireHR, (req: any, res) => {
    try {
      const {
        employeeId,
        empNo,
        name = "",
        email = "",
        qid = "",
        department = "",
        designation = "",
        username,
        password,
        role = "Employee",
        loginEnabled = true,
        mustChangePassword = false,
        issuedBy,
      } = req.body || {};

      const cleanEmpId = String(employeeId || empNo || "").trim();
      const cleanEmpNo = String(empNo || employeeId || "").trim();
      const cleanUsername = String(username || cleanEmpNo).trim().toLowerCase().replace(/^@/, "").replace(/\s+/g, "");
      const cleanPassword = typeof password === "string" ? password.trim() : "";

      if (!cleanEmpId || !cleanUsername) {
        return res.status(400).json({ error: "employeeId and username are required" });
      }

      // Enforce username uniqueness inside credential registry
      const conflict = employeeCredentialRegistry.find(
        (r) => r.employeeId !== cleanEmpId && r.username.toLowerCase() === cleanUsername
      );
      if (conflict) {
        return res.status(409).json({
          error: `Username "@${cleanUsername}" is already assigned to ${conflict.name || conflict.empNo}`,
        });
      }

      const existingIdx = employeeCredentialRegistry.findIndex(
        (r) => r.employeeId === cleanEmpId || (cleanEmpNo && r.empNo === cleanEmpNo)
      );
      const existing = existingIdx !== -1 ? employeeCredentialRegistry[existingIdx] : undefined;

      if (!existing && cleanPassword.length < 6) {
        return res.status(400).json({ error: "Password must be at least 6 characters when issuing new credentials" });
      }
      if (cleanPassword && cleanPassword.length < 6) {
        return res.status(400).json({ error: "Password must be at least 6 characters" });
      }

      const nowIso = new Date().toISOString();
      const actor = String(issuedBy || req.user?.email || "HR Administration");
      const nextRecord: StoredEmployeeCredential = {
        employeeId: cleanEmpId,
        empNo: cleanEmpNo,
        name: String(name || existing?.name || ""),
        email: String(email || existing?.email || "").trim().toLowerCase(),
        qid: String(qid || existing?.qid || "").trim(),
        department: String(department || existing?.department || ""),
        designation: String(designation || existing?.designation || ""),
        username: cleanUsername,
        authEmail: buildCorporateAuthEmail(cleanUsername, cleanEmpNo, email || existing?.email),
        role: String(role || existing?.role || "Employee"),
        loginEnabled: loginEnabled !== false,
        mustChangePassword: Boolean(mustChangePassword),
        passwordHash: cleanPassword ? hashScryptPassword(cleanPassword) : existing!.passwordHash,
        issuedAt: existing?.issuedAt || nowIso,
        issuedBy: actor,
        updatedAt: nowIso,
      };

      if (existingIdx !== -1) {
        employeeCredentialRegistry[existingIdx] = nextRecord;
      } else {
        employeeCredentialRegistry.unshift(nextRecord);
      }
      saveCredentialRegistry(employeeCredentialRegistry);

      // Keep server backup employee metadata aligned (without storing raw plaintext passwords)
      if (Array.isArray(inMemoryLedgerBackup.employees)) {
        const idx = inMemoryLedgerBackup.employees.findIndex(
          (e: any) => e.id === cleanEmpId || (cleanEmpNo && e.empNo === cleanEmpNo)
        );
        if (idx !== -1) {
          inMemoryLedgerBackup.employees[idx] = {
            ...inMemoryLedgerBackup.employees[idx],
            username: nextRecord.username,
            loginEnabled: nextRecord.loginEnabled,
            mustChangePassword: nextRecord.mustChangePassword,
            credentialIssuedAt: nextRecord.issuedAt,
            credentialIssuedBy: nextRecord.issuedBy,
            updatedAt: nowIso,
          };
          try {
            fs.writeFileSync(BACKUP_FILE, JSON.stringify(inMemoryLedgerBackup, null, 2), "utf-8");
          } catch (_) {}
        }
      }

      return res.json({
        success: true,
        credential: sanitizeCredResponse(nextRecord),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed to issue employee credentials" });
    }
  });

  app.post("/api/employees/batch-issue-credentials", requireAuth, requireHR, (req: any, res) => {
    try {
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      if (items.length === 0) {
        return res.status(400).json({ error: "No credential items provided" });
      }

      const nowIso = new Date().toISOString();
      const actor = String(req.body?.issuedBy || req.user?.email || "HR Administration");
      const issued: any[] = [];
      const failed: { employeeId: string; error: string }[] = [];

      for (const item of items) {
        const cleanEmpId = String(item.employeeId || item.empNo || "").trim();
        const cleanEmpNo = String(item.empNo || item.employeeId || "").trim();
        const cleanUsername = String(item.username || cleanEmpNo).trim().toLowerCase().replace(/^@/, "").replace(/\s+/g, "");
        const cleanPassword = typeof item.password === "string" ? item.password.trim() : "";

        if (!cleanEmpId || !cleanUsername || cleanPassword.length < 6) {
          failed.push({ employeeId: cleanEmpId || "(unknown)", error: "Missing username or password < 6 chars" });
          continue;
        }

        const conflict = employeeCredentialRegistry.find(
          (r) => r.employeeId !== cleanEmpId && r.username.toLowerCase() === cleanUsername
        );
        if (conflict) {
          failed.push({ employeeId: cleanEmpId, error: `Username @${cleanUsername} already taken` });
          continue;
        }

        const existingIdx = employeeCredentialRegistry.findIndex(
          (r) => r.employeeId === cleanEmpId || (cleanEmpNo && r.empNo === cleanEmpNo)
        );
        const existing = existingIdx !== -1 ? employeeCredentialRegistry[existingIdx] : undefined;

        const nextRecord: StoredEmployeeCredential = {
          employeeId: cleanEmpId,
          empNo: cleanEmpNo,
          name: String(item.name || existing?.name || ""),
          email: String(item.email || existing?.email || "").trim().toLowerCase(),
          qid: String(item.qid || existing?.qid || "").trim(),
          department: String(item.department || existing?.department || ""),
          designation: String(item.designation || existing?.designation || ""),
          username: cleanUsername,
          authEmail: buildCorporateAuthEmail(cleanUsername, cleanEmpNo, item.email || existing?.email),
          role: String(item.role || existing?.role || "Employee"),
          loginEnabled: item.loginEnabled !== false,
          mustChangePassword: item.mustChangePassword !== undefined ? Boolean(item.mustChangePassword) : true,
          passwordHash: hashScryptPassword(cleanPassword),
          issuedAt: nowIso,
          issuedBy: actor,
          updatedAt: nowIso,
        };

        if (existingIdx !== -1) {
          employeeCredentialRegistry[existingIdx] = nextRecord;
        } else {
          employeeCredentialRegistry.unshift(nextRecord);
        }
        issued.push(sanitizeCredResponse(nextRecord));
      }

      saveCredentialRegistry(employeeCredentialRegistry);
      return res.json({
        success: true,
        count: issued.length,
        issued,
        failed,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "Failed batch credential issuance" });
    }
  });

  // =========================================================================
  // SERVER SESSION TOKENS, PERSONAL DETAILS LOCK & LIVE ACTIVITY STREAM (SSE)
  // =========================================================================
  const getOrCreateSessionSecret = (): string => {
    const configured = (process.env.SESSION_SECRET || "").trim();
    if (configured.length >= 32) return configured;

    const fallbackFile = path.join(os.tmpdir(), "anupom-hrm-session-secret.key");
    try {
      if (fs.existsSync(fallbackFile)) {
        const stored = fs.readFileSync(fallbackFile, "utf-8").trim();
        if (stored.length >= 32) return stored;
      }
      const generated = crypto.randomBytes(32).toString("hex");
      fs.writeFileSync(fallbackFile, generated, { mode: 0o600 });
      return generated;
    } catch {
      return crypto.randomBytes(32).toString("hex");
    }
  };
  const SERVER_SESSION_SECRET = getOrCreateSessionSecret();
  const SERVER_SESSION_COOKIE = "atc_session";

  interface ServerSessionPayload {
    sessionId: string;
    employeeId: string;
    empNo: string;
    username: string;
    name: string;
    email: string;
    department: string;
    designation: string;
    role: string; // 'admin' | 'hr' | 'manager' | 'employee'
    uiRole: string;
    iat: number;
    exp: number;
  }

  const mapUiRoleToServerRoleLocal = (role: string | undefined): string => {
    switch (role) {
      case "Super Admin":
      case "General Manager":
        return "admin";
      case "Admin":
      case "HR Admin":
      case "Finance/Payroll Officer":
      case "Accounts":
        return "hr";
      case "Department Manager":
      case "HOD":
      case "Project Manager":
      case "Project Engineer":
      case "Site In-Charge":
      case "Site Coordinator / Site Engineer":
        return "manager";
      case "Department User":
      case "Employee":
      default:
        return "employee";
    }
  };

  const signServerSessionToken = (
    payload: Omit<ServerSessionPayload, "iat" | "exp">,
    ttlMs = 24 * 60 * 60 * 1000
  ): string => {
    const now = Date.now();
    const full: ServerSessionPayload = {
      ...payload,
      iat: now,
      exp: now + ttlMs,
    };
    const bodyB64 = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
    const sig = crypto
      .createHmac("sha256", SERVER_SESSION_SECRET)
      .update(bodyB64)
      .digest("base64url");
    return `tcm.${bodyB64}.${sig}`;
  };

  const verifyServerSessionToken = (token: string | undefined | null): ServerSessionPayload | null => {
    if (!token || typeof token !== "string" || !token.startsWith("tcm.")) return null;
    try {
      const parts = token.split(".");
      if (parts.length !== 3 || parts[0] !== "tcm") return null;
      const [, bodyB64, sigB64] = parts;
      if (!bodyB64 || !sigB64) return null;
      const expectedSig = crypto
        .createHmac("sha256", SERVER_SESSION_SECRET)
        .update(bodyB64)
        .digest("base64url");
      const actualBuf = Buffer.from(sigB64);
      const expectedBuf = Buffer.from(expectedSig);
      if (actualBuf.length !== expectedBuf.length) return null;
      if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;
      const parsed = JSON.parse(Buffer.from(bodyB64, "base64url").toString("utf8")) as ServerSessionPayload;
      if (!parsed || typeof parsed.exp !== "number" || parsed.exp < Date.now()) return null;
      return parsed;
    } catch {
      return null;
    }
  };

  const parseCookiesHeader = (headerVal: string | undefined): Record<string, string> => {
    const out: Record<string, string> = {};
    if (!headerVal) return out;
    for (const pair of headerVal.split(";")) {
      const idx = pair.indexOf("=");
      if (idx === -1) continue;
      const key = pair.slice(0, idx).trim();
      const val = pair.slice(idx + 1).trim();
      if (key) {
        try {
          out[key] = decodeURIComponent(val);
        } catch {
          out[key] = val;
        }
      }
    }
    return out;
  };

  const isSecureRequest = (req?: express.Request): boolean => {
    if (!req) return process.env.NODE_ENV === "production";
    const forwardedProto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
    return Boolean(req.secure || forwardedProto.includes("https") || process.env.NODE_ENV === "production");
  };

  const setServerSessionCookie = (req: express.Request, res: express.Response, token: string) => {
    const isHttps = isSecureRequest(req);
    res.cookie(SERVER_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: isHttps ? "none" : "lax",
      secure: isHttps,
      path: "/",
      maxAge: 24 * 60 * 60 * 1000,
    });
  };

  const clearServerSessionCookie = (req: express.Request, res: express.Response) => {
    const isHttps = isSecureRequest(req);
    res.clearCookie(SERVER_SESSION_COOKIE, {
      path: "/",
      sameSite: isHttps ? "none" : "lax",
      secure: isHttps,
    });
  };

  const requireAnyAuth = async (req: any, res: express.Response, next: express.NextFunction) => {
    const header = req.headers.authorization;
    if (header && header.startsWith("Bearer ")) {
      const token = header.slice(7).trim();
      if (token.startsWith("tcm.")) {
        const verified = verifyServerSessionToken(token);
        if (verified) {
          req.user = verified;
          next();
          return;
        }
        res.status(401).json({ error: "Invalid or expired session token" });
        return;
      }
      // Otherwise delegate to Firebase ID token verification
      await requireAuth(req, res, next);
      return;
    }

    const cookies = parseCookiesHeader(req.headers.cookie);
    const cookieToken = cookies[SERVER_SESSION_COOKIE];
    if (cookieToken) {
      const verified = verifyServerSessionToken(cookieToken);
      if (verified) {
        req.user = verified;
        next();
        return;
      }
    }

    res.status(401).json({ error: "Authentication required" });
  };

  const isCallerAdminOrHR = (user: any): boolean => {
    if (!user) return false;
    const srvRole = String(user.role || "").toLowerCase();
    const uiRole = String(user.uiRole || "").trim();
    if (uiRole) {
      return ["Super Admin", "Admin", "HR Admin", "General Manager"].includes(uiRole);
    }
    return srvRole === "admin" || srvRole === "hr";
  };

  const isCallerMonitorAuthorized = (user: any): boolean => {
    if (!user) return false;
    const srvRole = String(user.role || "").toLowerCase();
    return srvRole === "admin" || srvRole === "hr" || srvRole === "manager";
  };

  const resolveDirectoryIdentityForFirebaseUser = (fbUser: any) => {
    const email = String(fbUser?.email || "").trim().toLowerCase();
    const uid = String(fbUser?.uid || "").trim();
    const pool: any[] = [
      ...(Array.isArray(inMemoryLedgerBackup.employees) ? inMemoryLedgerBackup.employees : []),
    ];
    return pool.find((e) => {
      if (!e) return false;
      const eMail = String(e.email || "").trim().toLowerCase();
      const eUid = String(e.firebaseUid || "").trim();
      const uSafe = String(e.username || e.empNo || "").trim().toLowerCase().replace(/^@/, "").replace(/[^a-z0-9._-]/g, "");
      const eSafe = String(e.empNo || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
      return (
        (uid && eUid && uid === eUid) ||
        (email && eMail && email === eMail) ||
        (email && uSafe && `${uSafe}@anupomtrading.local` === email) ||
        (email && eSafe && `${eSafe}@anupomtrading.local` === email)
      );
    });
  };

  // --- Personal Details Locks Store ---
  const PERSONAL_LOCKS_FILE = path.join(BACKUP_DIR, "personal-details-locks.json");

  interface ServerPersonalDetailsLockRecord {
    employeeId: string;
    empNo: string;
    locked: boolean;
    submitted: boolean;
    submittedAt?: string;
    submittedBy?: string;
    unlockedAt?: string;
    unlockedBy?: string;
    updatedAt?: string;
    updatedBy?: string;
    personalData?: {
      email?: string;
      phone?: string;
      dob?: string;
      gender?: string;
      nationality?: string;
      maritalStatus?: "Single" | "Married";
      dependents?: number;
      passportNo?: string;
      passportExpiry?: string;
      emergencyContact?: { name: string; relation: string; phone: string };
      familyDetails?: Record<string, any>;
      homeCountryContact?: Record<string, any>;
    };
  }

  const loadPersonalLocks = (): Record<string, ServerPersonalDetailsLockRecord> => {
    try {
      if (fs.existsSync(PERSONAL_LOCKS_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(PERSONAL_LOCKS_FILE, "utf-8"));
        if (parsed && typeof parsed.locks === "object" && parsed.locks !== null) {
          return parsed.locks;
        }
      }
    } catch (e) {
      console.warn("Personal locks read warning:", e);
    }
    return {};
  };

  const savePersonalLocks = (locks: Record<string, ServerPersonalDetailsLockRecord>) => {
    try {
      fs.writeFileSync(
        PERSONAL_LOCKS_FILE,
        JSON.stringify({ updatedAt: new Date().toISOString(), locks }, null, 2),
        "utf-8"
      );
    } catch (e) {
      console.warn("Personal locks write warning:", e);
    }
  };

  const personalDetailsLocks: Record<string, ServerPersonalDetailsLockRecord> = loadPersonalLocks();

  const findLockRecord = (employeeId?: string, empNo?: string): { key: string | null; record: ServerPersonalDetailsLockRecord | null } => {
    const cleanId = String(employeeId || "").trim();
    const cleanNo = String(empNo || "").trim();
    if (cleanId && personalDetailsLocks[cleanId]) {
      return { key: cleanId, record: personalDetailsLocks[cleanId] };
    }
    for (const [k, rec] of Object.entries(personalDetailsLocks)) {
      if (
        (cleanId && rec.employeeId && rec.employeeId.toLowerCase() === cleanId.toLowerCase()) ||
        (cleanNo && rec.empNo && rec.empNo.toLowerCase() === cleanNo.toLowerCase())
      ) {
        return { key: k, record: rec };
      }
    }
    return { key: null, record: null };
  };

  // --- Live Employee Activities & Online Presence Store + SSE ---
  const ACTIVITIES_FILE = path.join(BACKUP_DIR, "employee-activities.json");

  interface ServerEmployeeActivityRecord {
    id: string;
    employeeId: string;
    empNo: string;
    employeeName: string;
    username?: string;
    department?: string;
    designation?: string;
    role?: string;
    category: "LOGIN" | "LOGOUT" | "PERSONAL_DETAILS" | "ATTENDANCE" | "LEAVE" | "FINANCE" | "SECURITY" | "PORTAL" | "ADMIN";
    action: string;
    summary: string;
    details?: string;
    timestamp: string;
    deviceLabel?: string;
    ipAddress?: string;
    status?: "success" | "warning" | "error" | "info";
    sessionId?: string;
  }

  interface ServerOnlineSession {
    sessionId: string;
    employeeId: string;
    empNo: string;
    name: string;
    username?: string;
    department?: string;
    designation?: string;
    role?: string;
    deviceLabel?: string;
    loginAt: string;
    lastSeenAt: string;
  }

  const loadActivities = (): ServerEmployeeActivityRecord[] => {
    try {
      if (fs.existsSync(ACTIVITIES_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(ACTIVITIES_FILE, "utf-8"));
        if (Array.isArray(parsed?.records)) return parsed.records.slice(0, 1500);
      }
    } catch (e) {
      console.warn("Activities read warning:", e);
    }
    return [];
  };

  const saveActivities = (records: ServerEmployeeActivityRecord[]) => {
    try {
      fs.writeFileSync(
        ACTIVITIES_FILE,
        JSON.stringify({ updatedAt: new Date().toISOString(), records: records.slice(0, 1500) }, null, 2),
        "utf-8"
      );
    } catch (e) {
      console.warn("Activities write warning:", e);
    }
  };

  let employeeActivityLog: ServerEmployeeActivityRecord[] = loadActivities();
  const activeOnlineSessions = new Map<string, ServerOnlineSession>();
  const sseMonitorClients = new Map<string, express.Response>();

  const getActiveOnlineSessionsList = (): ServerOnlineSession[] => {
    const now = Date.now();
    const TTL_MS = 3 * 60 * 1000;
    const active: ServerOnlineSession[] = [];
    for (const [sid, sess] of activeOnlineSessions.entries()) {
      const seenMs = Date.parse(sess.lastSeenAt || "");
      if (!Number.isFinite(seenMs) || now - seenMs > TTL_MS) {
        activeOnlineSessions.delete(sid);
      } else {
        active.push(sess);
      }
    }
    return active.sort((a, b) => String(b.lastSeenAt).localeCompare(String(a.lastSeenAt)));
  };

  const broadcastSseEvent = (eventName: string, data: unknown) => {
    if (sseMonitorClients.size === 0) return;
    const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const [cid, client] of Array.from(sseMonitorClients.entries())) {
      try {
        client.write(payload);
      } catch {
        sseMonitorClients.delete(cid);
      }
    }
  };

  const parseDeviceLabelFromReq = (req: express.Request, explicitDevice?: unknown): string => {
    const exp = String(explicitDevice || "").trim();
    if (exp) return exp.slice(0, 80);
    const ua = String(req.headers["user-agent"] || "");
    if (!ua) return "Web Browser";
    const os = /iPhone|iPad|iOS/i.test(ua)
      ? "iOS"
      : /Android/i.test(ua)
        ? "Android"
        : /Windows/i.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/i.test(ua)
            ? "macOS"
            : /Linux/i.test(ua)
              ? "Linux"
              : "Device";
    const browser = /Edg\//i.test(ua)
      ? "Edge"
      : /Chrome\//i.test(ua)
        ? "Chrome"
        : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
          ? "Safari"
          : /Firefox\//i.test(ua)
            ? "Firefox"
            : "Browser";
    const form = /Mobile|iPhone|Android/i.test(ua) ? "Mobile" : "Desktop";
    return `${form} • ${browser} (${os})`;
  };

  const appendEmployeeActivity = (
    entry: Omit<ServerEmployeeActivityRecord, "id" | "timestamp"> & { id?: string; timestamp?: string }
  ): ServerEmployeeActivityRecord => {
    const rec: ServerEmployeeActivityRecord = {
      id: entry.id || `act-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      employeeId: String(entry.employeeId || "unknown").slice(0, 80),
      empNo: String(entry.empNo || "—").slice(0, 40),
      employeeName: String(entry.employeeName || "System User").slice(0, 120),
      username: entry.username ? String(entry.username).slice(0, 80) : undefined,
      department: entry.department ? String(entry.department).slice(0, 100) : undefined,
      designation: entry.designation ? String(entry.designation).slice(0, 100) : undefined,
      role: entry.role ? String(entry.role).slice(0, 60) : undefined,
      category: entry.category,
      action: String(entry.action || "ACTIVITY").slice(0, 80),
      summary: String(entry.summary || "").slice(0, 260),
      details: entry.details ? String(entry.details).slice(0, 600) : undefined,
      timestamp: entry.timestamp || new Date().toISOString(),
      deviceLabel: entry.deviceLabel ? String(entry.deviceLabel).slice(0, 90) : undefined,
      ipAddress: entry.ipAddress ? String(entry.ipAddress).slice(0, 60) : undefined,
      status: entry.status || "info",
      sessionId: entry.sessionId ? String(entry.sessionId).slice(0, 80) : undefined,
    };
    employeeActivityLog.unshift(rec);
    if (employeeActivityLog.length > 1500) {
      employeeActivityLog = employeeActivityLog.slice(0, 1500);
    }
    saveActivities(employeeActivityLog);
    broadcastSseEvent("activity", rec);
    return rec;
  };

  // Prune idle sessions every 45s & broadcast updated online list if changed
  setInterval(() => {
    const beforeCount = activeOnlineSessions.size;
    const list = getActiveOnlineSessionsList();
    if (list.length !== beforeCount) {
      broadcastSseEvent("presence", { onlineSessions: list });
    }
  }, 45000);

  app.post("/api/auth/verify-employee-login", strictLimiter, (req, res) => {
    try {
      const rawIdentifier = String(req.body?.identifier || "").trim().toLowerCase().replace(/^@/, "");
      const rawPassword = String(req.body?.password || "").trim();
      const skipActivityLog = Boolean(req.body?.skipActivityLog);
      const deviceLabel = parseDeviceLabelFromReq(req, req.body?.deviceLabel);

      if (!rawIdentifier || !rawPassword) {
        return res.status(400).json({ success: false, message: "Identifier and password are required." });
      }

      const match = employeeCredentialRegistry.find((r) => {
        const u = r.username.toLowerCase();
        const empNo = r.empNo.toLowerCase();
        const mail = r.email.toLowerCase();
        const aMail = r.authEmail.toLowerCase();
        const qid = r.qid.toLowerCase();
        const id = r.employeeId.toLowerCase();
        return (
          u === rawIdentifier ||
          empNo === rawIdentifier ||
          id === rawIdentifier ||
          (mail && mail === rawIdentifier) ||
          (aMail && aMail === rawIdentifier) ||
          (qid && qid === rawIdentifier)
        );
      });

      let verifiedMeta: any = null;

      if (match) {
        if (match.loginEnabled === false) {
          return res.status(403).json({
            success: false,
            message: "Your account login access has been suspended. Please contact HR Administration.",
          });
        }

        if (!verifyScryptPassword(rawPassword, match.passwordHash)) {
          return res.status(401).json({
            success: false,
            message: "Incorrect password. Please verify your HR-issued login password.",
          });
        }
        verifiedMeta = sanitizeCredResponse(match);
      } else {
        // Check server-backed employee directory ONLY for employee-only accounts
        const pool: any[] = [
          ...(Array.isArray(inMemoryLedgerBackup.employees) ? inMemoryLedgerBackup.employees : []),
        ];
        const dirEmp = pool.find((e) => {
          if (!e) return false;
          const u = String(e.username || "").trim().toLowerCase().replace(/^@/, "");
          const empNo = String(e.empNo || "").trim().toLowerCase();
          const mail = String(e.email || "").trim().toLowerCase();
          const qid = String(e.qid || "").trim().toLowerCase();
          const id = String(e.id || "").trim().toLowerCase();
          return (
            (u && u === rawIdentifier) ||
            (empNo && empNo === rawIdentifier) ||
            (id && id === rawIdentifier) ||
            (mail && mail === rawIdentifier) ||
            (qid && qid === rawIdentifier)
          );
        });

        if (!dirEmp) {
          return res.status(404).json({ success: false, notFound: true, message: "No server-issued credential record found." });
        }

        const dirRole = String(dirEmp.role || "Employee").trim();
        if (dirRole.toLowerCase() !== "employee") {
          return res.status(404).json({ success: false, notFound: true, message: "Management accounts verify via Cloud Auth." });
        }

        if (dirEmp.loginEnabled === false) {
          return res.status(403).json({
            success: false,
            message: "Your account login access has been suspended. Please contact HR Administration.",
          });
        }

        const validPassCandidates = [
          typeof dirEmp.loginPassword === "string" ? dirEmp.loginPassword.trim() : "",
          dirEmp.name ? generateEmployeePassword(String(dirEmp.name), String(dirEmp.empNo || "")) : "",
          DEFAULT_EMPLOYEE_PASSWORD,
        ].filter(Boolean);

        const matchedPass = validPassCandidates.some((cand) => {
          const a = Buffer.from(rawPassword.toLowerCase());
          const b = Buffer.from(cand.toLowerCase());
          return a.length === b.length && crypto.timingSafeEqual(a, b);
        });

        if (!matchedPass) {
          return res.status(401).json({
            success: false,
            message: "Incorrect password. Please verify your app-issued login password.",
          });
        }

        const cleanU = String(dirEmp.username || dirEmp.empNo || rawIdentifier)
          .trim()
          .toLowerCase()
          .replace(/^@/, "")
          .replace(/\s+/g, "");
        verifiedMeta = {
          employeeId: String(dirEmp.id || `emp-${dirEmp.empNo}`),
          empNo: String(dirEmp.empNo || ""),
          name: String(dirEmp.name || ""),
          email: String(dirEmp.email || "").trim().toLowerCase(),
          qid: String(dirEmp.qid || ""),
          department: String(dirEmp.department || ""),
          designation: String(dirEmp.designation || ""),
          username: cleanU,
          authEmail: buildCorporateAuthEmail(cleanU, String(dirEmp.empNo || ""), dirEmp.email),
          role: "Employee",
          loginEnabled: true,
          mustChangePassword: Boolean(dirEmp.mustChangePassword),
          issuedAt: dirEmp.credentialIssuedAt,
          issuedBy: dirEmp.credentialIssuedBy,
          updatedAt: dirEmp.updatedAt,
        };
      }

      const nowIso = new Date().toISOString();
      const sessionId = `sess-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`;
      const serverRole = mapUiRoleToServerRoleLocal(verifiedMeta.role || "Employee");
      const sessionToken = signServerSessionToken({
        sessionId,
        employeeId: verifiedMeta.employeeId,
        empNo: verifiedMeta.empNo,
        username: verifiedMeta.username,
        name: verifiedMeta.name,
        email: verifiedMeta.email || "",
        department: verifiedMeta.department || "",
        designation: verifiedMeta.designation || "",
        role: serverRole,
        uiRole: verifiedMeta.role || "Employee",
      });
      setServerSessionCookie(req, res, sessionToken);

      activeOnlineSessions.set(sessionId, {
        sessionId,
        employeeId: verifiedMeta.employeeId,
        empNo: verifiedMeta.empNo,
        name: verifiedMeta.name,
        username: verifiedMeta.username,
        department: verifiedMeta.department,
        designation: verifiedMeta.designation,
        role: verifiedMeta.role || "Employee",
        deviceLabel,
        loginAt: nowIso,
        lastSeenAt: nowIso,
      });
      broadcastSseEvent("presence", { onlineSessions: getActiveOnlineSessionsList() });

      if (!skipActivityLog) {
        appendEmployeeActivity({
          employeeId: verifiedMeta.employeeId,
          empNo: verifiedMeta.empNo,
          employeeName: verifiedMeta.name,
          username: verifiedMeta.username,
          department: verifiedMeta.department,
          designation: verifiedMeta.designation,
          role: verifiedMeta.role || "Employee",
          category: "LOGIN",
          action: "LOGIN_SUCCESS",
          summary: `${verifiedMeta.name} logged in successfully (${verifiedMeta.role || "Employee"}).`,
          details: `User ID: @${verifiedMeta.username}`,
          deviceLabel,
          ipAddress: req.ip,
          status: "success",
          sessionId,
          timestamp: nowIso,
        });
      }

      const lockMatch = findLockRecord(verifiedMeta.employeeId, verifiedMeta.empNo);

      return res.json({
        success: true,
        employee: verifiedMeta,
        personalLock: lockMatch.record || null,
        sessionToken,
        sessionId,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || "Credential verification error." });
    }
  });

  const buildSanitizedPersonalData = (raw: any) => {
    const src = raw && typeof raw === "object" ? raw : {};
    const ec = src.emergencyContact && typeof src.emergencyContact === "object" ? src.emergencyContact : {};
    const fam = src.familyDetails && typeof src.familyDetails === "object" ? src.familyDetails : {};
    const home = src.homeCountryContact && typeof src.homeCountryContact === "object" ? src.homeCountryContact : {};
    const numDeps = Number(src.dependents);
    const numChildren = fam.childrenCount !== undefined && fam.childrenCount !== "" ? Number(fam.childrenCount) : undefined;
    return {
      email: src.email !== undefined ? String(src.email).trim().toLowerCase().slice(0, 140) : undefined,
      phone: src.phone !== undefined ? String(src.phone).trim().slice(0, 40) : undefined,
      dob: src.dob !== undefined ? String(src.dob).trim().slice(0, 30) : undefined,
      gender: src.gender !== undefined ? String(src.gender).trim().slice(0, 30) : undefined,
      nationality: src.nationality !== undefined ? String(src.nationality).trim().slice(0, 80) : undefined,
      maritalStatus: src.maritalStatus === "Married" ? ("Married" as const) : src.maritalStatus === "Single" ? ("Single" as const) : undefined,
      dependents: Number.isFinite(numDeps) && numDeps >= 0 && numDeps <= 30 ? numDeps : undefined,
      passportNo: src.passportNo !== undefined ? String(src.passportNo).trim().slice(0, 50) : undefined,
      passportExpiry: src.passportExpiry !== undefined ? String(src.passportExpiry).trim().slice(0, 30) : undefined,
      emergencyContact:
        src.emergencyContact !== undefined
          ? {
              name: String(ec.name || "").trim().slice(0, 100),
              relation: String(ec.relation || "").trim().slice(0, 60),
              phone: String(ec.phone || "").trim().slice(0, 40),
            }
          : undefined,
      familyDetails:
        src.familyDetails !== undefined
          ? {
              spouseName: String(fam.spouseName || "").trim().slice(0, 100),
              spousePhone: String(fam.spousePhone || "").trim().slice(0, 40),
              childrenCount: Number.isFinite(numChildren as number) ? Number(numChildren) : 0,
              childrenDetails: String(fam.childrenDetails || "").trim().slice(0, 400),
              fatherName: String(fam.fatherName || "").trim().slice(0, 100),
              motherName: String(fam.motherName || "").trim().slice(0, 100),
              emergencyContactName: String(fam.emergencyContactName || ec.name || "").trim().slice(0, 100),
              emergencyContactRelation: String(fam.emergencyContactRelation || ec.relation || "").trim().slice(0, 60),
              emergencyContactPhone: String(fam.emergencyContactPhone || ec.phone || "").trim().slice(0, 40),
              familyNotes: String(fam.familyNotes || "").trim().slice(0, 500),
            }
          : undefined,
      homeCountryContact:
        src.homeCountryContact !== undefined
          ? {
              country: String(home.country || "").trim().slice(0, 80),
              stateProvince: String(home.stateProvince || "").trim().slice(0, 80),
              cityVillage: String(home.cityVillage || "").trim().slice(0, 80),
              postalCode: String(home.postalCode || "").trim().slice(0, 30),
              permanentAddress: String(home.permanentAddress || "").trim().slice(0, 350),
              homePhone: String(home.homePhone || "").trim().slice(0, 40),
              homeMobileWhatsApp: String(home.homeMobileWhatsApp || "").trim().slice(0, 40),
              primaryContactPerson: String(home.primaryContactPerson || "").trim().slice(0, 100),
              relationToEmployee: String(home.relationToEmployee || "").trim().slice(0, 60),
              nearestAirportOrStation: String(home.nearestAirportOrStation || "").trim().slice(0, 100),
              homeCountryIdOrAadhaar: String(home.homeCountryIdOrAadhaar || "").trim().slice(0, 60),
              contactNotes: String(home.contactNotes || "").trim().slice(0, 500),
            }
          : undefined,
    };
  };

  const syncPersonalLockToLedgerAndRegistry = (
    employeeId: string,
    empNo: string,
    lockRec: ServerPersonalDetailsLockRecord
  ) => {
    const cleanId = String(employeeId || "").trim().toLowerCase();
    const cleanNo = String(empNo || "").trim().toLowerCase();
    const pData = lockRec.personalData || {};

    if (Array.isArray(inMemoryLedgerBackup.employees)) {
      let modified = false;
      inMemoryLedgerBackup.employees = inMemoryLedgerBackup.employees.map((e: any) => {
        const eId = String(e?.id || "").trim().toLowerCase();
        const eNo = String(e?.empNo || "").trim().toLowerCase();
        if ((cleanId && eId === cleanId) || (cleanNo && eNo === cleanNo)) {
          modified = true;
          return {
            ...e,
            ...(pData.email !== undefined ? { email: pData.email } : {}),
            ...(pData.phone !== undefined ? { phone: pData.phone } : {}),
            ...(pData.dob !== undefined ? { dob: pData.dob } : {}),
            ...(pData.gender !== undefined ? { gender: pData.gender } : {}),
            ...(pData.nationality !== undefined ? { nationality: pData.nationality } : {}),
            ...(pData.maritalStatus !== undefined ? { maritalStatus: pData.maritalStatus } : {}),
            ...(pData.dependents !== undefined ? { dependents: pData.dependents } : {}),
            ...(pData.passportNo !== undefined ? { passportNo: pData.passportNo } : {}),
            ...(pData.passportExpiry !== undefined ? { passportExpiry: pData.passportExpiry } : {}),
            ...(pData.emergencyContact !== undefined ? { emergencyContact: pData.emergencyContact } : {}),
            ...(pData.familyDetails !== undefined ? { familyDetails: pData.familyDetails } : {}),
            ...(pData.homeCountryContact !== undefined ? { homeCountryContact: pData.homeCountryContact } : {}),
            personalDetailsSubmitted: lockRec.submitted,
            personalDetailsLocked: lockRec.locked,
            personalDetailsSubmittedAt: lockRec.submittedAt,
            personalDetailsSubmittedBy: lockRec.submittedBy,
            personalDetailsUnlockedAt: lockRec.unlockedAt,
            personalDetailsUnlockedBy: lockRec.unlockedBy,
          };
        }
        return e;
      });
      if (modified) {
        try {
          fs.writeFileSync(BACKUP_FILE, JSON.stringify(inMemoryLedgerBackup, null, 2), "utf-8");
        } catch (err) {
          console.warn("Could not persist personal lock update to ledger backup:", err);
        }
      }
    }

    if (pData.email) {
      let credModified = false;
      employeeCredentialRegistry.forEach((cred, i) => {
        if (
          (cleanId && cred.employeeId.toLowerCase() === cleanId) ||
          (cleanNo && cred.empNo.toLowerCase() === cleanNo)
        ) {
          employeeCredentialRegistry[i] = {
            ...cred,
            email: pData.email || cred.email,
            updatedAt: new Date().toISOString(),
          };
          credModified = true;
        }
      });
      if (credModified) {
        saveCredentialRegistry(employeeCredentialRegistry);
      }
    }
  };

  app.post("/api/auth/session-bridge", requireAnyAuth, (req: any, res) => {
    try {
      const caller = req.user || {};
      const logLogin = Boolean(req.body?.logLogin);
      const deviceLabel = parseDeviceLabelFromReq(req, req.body?.deviceLabel);
      const existingCookieToken = parseCookiesHeader(req.headers.cookie)[SERVER_SESSION_COOKIE];
      const verifiedCookie = existingCookieToken ? verifyServerSessionToken(existingCookieToken) : null;

      let identity: {
        sessionId: string;
        employeeId: string;
        empNo: string;
        username: string;
        name: string;
        email: string;
        department: string;
        designation: string;
        role: "admin" | "hr" | "manager" | "employee";
        uiRole: string;
      };

      if (caller.sessionId) {
        identity = {
          sessionId: caller.sessionId,
          employeeId: String(caller.employeeId || ""),
          empNo: String(caller.empNo || ""),
          username: String(caller.username || ""),
          name: String(caller.name || req.body?.name || "Employee"),
          email: String(caller.email || ""),
          department: String(caller.department || req.body?.department || ""),
          designation: String(caller.designation || req.body?.designation || ""),
          role: (caller.role as any) || "employee",
          uiRole: String(caller.uiRole || "Employee"),
        };
      } else {
        const dirMatch = resolveDirectoryIdentityForFirebaseUser(caller);
        const rawSrvRole = String(caller.role || "employee").toLowerCase();
        const srvRole: "admin" | "hr" | "manager" | "employee" =
          rawSrvRole === "admin" || rawSrvRole === "hr" || rawSrvRole === "manager" ? (rawSrvRole as any) : "employee";
        const uiRole = String(
          caller.appRole ||
            dirMatch?.role ||
            (srvRole === "admin"
              ? "Super Admin"
              : srvRole === "hr"
              ? "HR Admin"
              : srvRole === "manager"
              ? "Department Manager"
              : "Employee")
        );
        const sessionId =
          (verifiedCookie && verifiedCookie.employeeId === (dirMatch?.id || caller.uid)
            ? verifiedCookie.sessionId
            : "") ||
          String(req.body?.sessionId || "").trim() ||
          `sess-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`;

        identity = {
          sessionId,
          employeeId: String(dirMatch?.id || caller.employeeId || caller.uid || ""),
          empNo: String(dirMatch?.empNo || caller.empNo || req.body?.empNo || ""),
          username: String(
            dirMatch?.username ||
              caller.username ||
              (caller.email ? String(caller.email).split("@")[0] : "") ||
              "user"
          )
            .toLowerCase()
            .replace(/^@/, ""),
          name: String(dirMatch?.name || caller.name || req.body?.name || caller.email || "User"),
          email: String(dirMatch?.email || caller.email || ""),
          department: String(dirMatch?.department || caller.departmentId || req.body?.department || ""),
          designation: String(dirMatch?.designation || req.body?.designation || ""),
          role: srvRole,
          uiRole,
        };
      }

      const token = signServerSessionToken({
        sessionId: identity.sessionId,
        employeeId: identity.employeeId,
        empNo: identity.empNo,
        username: identity.username,
        name: identity.name,
        email: identity.email,
        department: identity.department,
        designation: identity.designation,
        role: identity.role,
        uiRole: identity.uiRole,
      });
      setServerSessionCookie(req, res, token);

      const nowIso = new Date().toISOString();
      const prevSession = activeOnlineSessions.get(identity.sessionId);
      activeOnlineSessions.set(identity.sessionId, {
        sessionId: identity.sessionId,
        employeeId: identity.employeeId,
        empNo: identity.empNo,
        name: identity.name,
        username: identity.username,
        department: identity.department,
        designation: identity.designation,
        role: identity.uiRole,
        deviceLabel,
        loginAt: prevSession?.loginAt || nowIso,
        lastSeenAt: nowIso,
      });
      broadcastSseEvent("presence", { onlineSessions: getActiveOnlineSessionsList() });

      if (logLogin) {
        appendEmployeeActivity({
          employeeId: identity.employeeId,
          empNo: identity.empNo,
          employeeName: identity.name,
          username: identity.username,
          department: identity.department,
          designation: identity.designation,
          role: identity.uiRole,
          category: "LOGIN",
          action: "LOGIN_SUCCESS",
          summary: `${identity.name} logged in successfully (${identity.uiRole}).`,
          details: `User ID: @${identity.username}`,
          deviceLabel,
          ipAddress: req.ip,
          status: "success",
          sessionId: identity.sessionId,
          timestamp: nowIso,
        });
      }

      const lockMatch = findLockRecord(identity.employeeId, identity.empNo);
      return res.json({
        success: true,
        sessionId: identity.sessionId,
        personalLock: lockMatch.record || null,
        onlineSessionsCount: getActiveOnlineSessionsList().length,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || "Failed to establish session bridge." });
    }
  });

  app.post("/api/auth/logout", (req: any, res) => {
    try {
      const header = req.headers.authorization;
      const bearerToken = header && header.startsWith("Bearer ") ? header.slice(7).trim() : "";
      const cookieToken = parseCookiesHeader(req.headers.cookie)[SERVER_SESSION_COOKIE];
      const verified =
        (bearerToken.startsWith("tcm.") ? verifyServerSessionToken(bearerToken) : null) ||
        verifyServerSessionToken(cookieToken);

      const sessionId = String(req.body?.sessionId || verified?.sessionId || "").trim();
      const existingSess = sessionId ? activeOnlineSessions.get(sessionId) : undefined;
      if (sessionId && activeOnlineSessions.has(sessionId)) {
        activeOnlineSessions.delete(sessionId);
        broadcastSseEvent("presence", { onlineSessions: getActiveOnlineSessionsList() });
      }
      clearServerSessionCookie(req, res);

      const empName = verified?.name || existingSess?.name || String(req.body?.employeeName || "").trim();
      if (verified || existingSess || empName) {
        appendEmployeeActivity({
          employeeId: String(verified?.employeeId || existingSess?.employeeId || req.body?.employeeId || ""),
          empNo: String(verified?.empNo || existingSess?.empNo || req.body?.empNo || ""),
          employeeName: empName || "Employee",
          username: String(verified?.username || existingSess?.username || req.body?.username || ""),
          department: String(verified?.department || existingSess?.department || ""),
          designation: String(verified?.designation || existingSess?.designation || ""),
          role: String(verified?.uiRole || existingSess?.role || "Employee"),
          category: "LOGOUT",
          action: "LOGOUT",
          summary: `${empName || "User"} signed out.`,
          deviceLabel: parseDeviceLabelFromReq(req, req.body?.deviceLabel),
          ipAddress: req.ip,
          status: "info",
          sessionId: sessionId || undefined,
        });
      }

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || "Logout error." });
    }
  });

  app.post("/api/activities/login-attempt", strictLimiter, (req, res) => {
    try {
      const rawIdentifier = String(req.body?.identifier || "").trim().slice(0, 80);
      const reason = String(req.body?.reason || "Invalid credentials").trim().slice(0, 160);
      const deviceLabel = parseDeviceLabelFromReq(req, req.body?.deviceLabel);

      if (!rawIdentifier) {
        return res.status(400).json({ success: false, message: "Identifier required." });
      }

      const cleanId = rawIdentifier.toLowerCase().replace(/^@/, "");
      const pool: any[] = [
        ...(Array.isArray(inMemoryLedgerBackup.employees) ? inMemoryLedgerBackup.employees : []),
      ];
      const matched = pool.find((e) => {
        if (!e) return false;
        return (
          String(e.username || "").trim().toLowerCase().replace(/^@/, "") === cleanId ||
          String(e.empNo || "").trim().toLowerCase() === cleanId ||
          String(e.email || "").trim().toLowerCase() === cleanId ||
          String(e.qid || "").trim().toLowerCase() === cleanId
        );
      });

      appendEmployeeActivity({
        employeeId: matched?.id ? String(matched.id) : undefined,
        empNo: matched?.empNo ? String(matched.empNo) : undefined,
        employeeName: matched?.name ? String(matched.name) : `Login ID: ${rawIdentifier}`,
        username: matched?.username ? String(matched.username) : cleanId,
        department: matched?.department ? String(matched.department) : undefined,
        designation: matched?.designation ? String(matched.designation) : undefined,
        role: matched?.role ? String(matched.role) : "Unknown",
        category: "LOGIN",
        action: "LOGIN_FAILED",
        summary: `Failed login attempt for "${rawIdentifier}"`,
        details: reason,
        deviceLabel,
        ipAddress: req.ip,
        status: "warning",
      });

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || "Failed to log login attempt." });
    }
  });

  app.get("/api/employees/personal-locks", requireAnyAuth, (req: any, res) => {
    try {
      const caller = req.user || {};
      if (isCallerMonitorAuthorized(caller)) {
        return res.json({ success: true, locks: personalDetailsLocks });
      }

      const dirMatch = !caller.sessionId ? resolveDirectoryIdentityForFirebaseUser(caller) : null;
      const callerId = String(caller.employeeId || dirMatch?.id || caller.uid || "").trim();
      const callerEmpNo = String(caller.empNo || dirMatch?.empNo || "").trim();
      const found = findLockRecord(callerId, callerEmpNo);
      const scoped: Record<string, ServerPersonalDetailsLockRecord> = {};
      if (found.key && found.record) {
        scoped[found.key] = found.record;
      }
      return res.json({ success: true, locks: scoped });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || "Failed to load personal locks." });
    }
  });

  app.post("/api/employees/submit-personal-details", requireAnyAuth, (req: any, res) => {
    try {
      const caller = req.user || {};
      const dirMatch = !caller.sessionId ? resolveDirectoryIdentityForFirebaseUser(caller) : null;
      const callerId = String(caller.employeeId || dirMatch?.id || caller.uid || "").trim().toLowerCase();
      const callerEmpNo = String(caller.empNo || dirMatch?.empNo || "").trim().toLowerCase();
      const callerUsername = String(caller.username || dirMatch?.username || "").trim().toLowerCase().replace(/^@/, "");
      const callerIsAdmin = isCallerAdminOrHR(caller);

      const reqEmpId = String(req.body?.employeeId || callerId || "").trim();
      const reqEmpNo = String(req.body?.empNo || callerEmpNo || "").trim();
      const empName = String(req.body?.employeeName || caller.name || dirMatch?.name || "Employee").trim();

      if (!reqEmpId && !reqEmpNo) {
        return res.status(400).json({ success: false, message: "Employee identifier is required." });
      }

      // Ownership check unless caller is Admin/HR
      if (!callerIsAdmin) {
        const idMatches = callerId && reqEmpId.toLowerCase() === callerId;
        const noMatches = callerEmpNo && reqEmpNo.toLowerCase() === callerEmpNo;
        const userMatches = callerUsername && req.body?.username && String(req.body.username).toLowerCase().replace(/^@/, "") === callerUsername;
        if (!idMatches && !noMatches && !userMatches) {
          return res.status(403).json({
            success: false,
            message: "Access denied: you can only submit your own personal details.",
          });
        }
      }

      const existing = findLockRecord(reqEmpId, reqEmpNo);
      if (existing.record?.locked && !callerIsAdmin) {
        return res.status(403).json({
          success: false,
          locked: true,
          message: "Your personal details have already been submitted and locked. Only an Administrator can edit or unlock them.",
        });
      }

      const sanitized = buildSanitizedPersonalData(req.body?.personalData || req.body);
      if (!sanitized.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sanitized.email)) {
        return res.status(400).json({
          success: false,
          message: "A valid personal/work email address is required before submitting.",
        });
      }

      const key = existing.key || reqEmpId || reqEmpNo;
      const nowIso = new Date().toISOString();
      const actorName = String(caller.name || dirMatch?.name || empName);
      const record: ServerPersonalDetailsLockRecord = {
        employeeId: reqEmpId || existing.record?.employeeId || key,
        empNo: reqEmpNo || existing.record?.empNo || "",
        locked: true,
        submitted: true,
        submittedAt: nowIso,
        submittedBy: actorName,
        updatedAt: nowIso,
        updatedBy: actorName,
        personalData: sanitized,
      };

      personalDetailsLocks[key] = record;
      savePersonalLocks(personalDetailsLocks);
      syncPersonalLockToLedgerAndRegistry(record.employeeId, record.empNo, record);

      appendEmployeeActivity({
        employeeId: record.employeeId,
        empNo: record.empNo,
        employeeName: empName,
        username: callerUsername || String(req.body?.username || ""),
        department: String(caller.department || dirMatch?.department || req.body?.department || ""),
        designation: String(caller.designation || dirMatch?.designation || req.body?.designation || ""),
        role: String(caller.uiRole || dirMatch?.role || "Employee"),
        category: "PERSONAL_DETAILS",
        action: "PERSONAL_DETAILS_SUBMITTED",
        summary: `${empName} submitted & locked personal details (Email: ${sanitized.email}).`,
        details: `One-time submission completed. Phone: ${sanitized.phone || "—"}, Nationality: ${sanitized.nationality || "—"}`,
        deviceLabel: parseDeviceLabelFromReq(req, req.body?.deviceLabel),
        ipAddress: req.ip,
        status: "success",
        sessionId: caller.sessionId,
        timestamp: nowIso,
      });

      broadcastSseEvent("personalLockUpdated", { key, record });

      return res.json({ success: true, lockRecord: record });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || "Failed to submit personal details." });
    }
  });

  app.post("/api/employees/admin-personal-lock", requireAnyAuth, (req: any, res) => {
    try {
      const caller = req.user || {};
      if (!isCallerAdminOrHR(caller)) {
        return res.status(403).json({
          success: false,
          message: "Administrator or HR Admin privileges are required to modify or unlock submitted personal details.",
        });
      }

      const action = String(req.body?.action || "unlock").trim(); // 'unlock' | 'lock' | 'admin-update'
      const reqEmpId = String(req.body?.employeeId || "").trim();
      const reqEmpNo = String(req.body?.empNo || "").trim();
      const empName = String(req.body?.employeeName || "Employee").trim();

      if (!reqEmpId && !reqEmpNo) {
        return res.status(400).json({ success: false, message: "Employee identifier is required." });
      }

      const existing = findLockRecord(reqEmpId, reqEmpNo);
      const key = existing.key || reqEmpId || reqEmpNo;
      const nowIso = new Date().toISOString();
      const adminActor = String(caller.name || caller.email || "Administrator");

      let nextRec: ServerPersonalDetailsLockRecord;
      if (action === "unlock") {
        nextRec = {
          employeeId: reqEmpId || existing.record?.employeeId || key,
          empNo: reqEmpNo || existing.record?.empNo || "",
          locked: false,
          submitted: false,
          submittedAt: existing.record?.submittedAt,
          submittedBy: existing.record?.submittedBy,
          unlockedAt: nowIso,
          unlockedBy: adminActor,
          updatedAt: nowIso,
          updatedBy: adminActor,
          personalData: existing.record?.personalData,
        };
      } else if (action === "lock") {
        nextRec = {
          employeeId: reqEmpId || existing.record?.employeeId || key,
          empNo: reqEmpNo || existing.record?.empNo || "",
          locked: true,
          submitted: true,
          submittedAt: existing.record?.submittedAt || nowIso,
          submittedBy: existing.record?.submittedBy || adminActor,
          updatedAt: nowIso,
          updatedBy: adminActor,
          personalData: req.body?.personalData
            ? buildSanitizedPersonalData(req.body.personalData)
            : existing.record?.personalData,
        };
      } else {
        const mergedPersonal = buildSanitizedPersonalData({
          ...(existing.record?.personalData || {}),
          ...(req.body?.personalData || {}),
        });
        const lockState =
          req.body?.locked !== undefined
            ? Boolean(req.body.locked)
            : existing.record?.locked !== undefined
            ? existing.record.locked
            : true;
        nextRec = {
          employeeId: reqEmpId || existing.record?.employeeId || key,
          empNo: reqEmpNo || existing.record?.empNo || "",
          locked: lockState,
          submitted: lockState ? true : Boolean(existing.record?.submitted),
          submittedAt: existing.record?.submittedAt || nowIso,
          submittedBy: existing.record?.submittedBy || adminActor,
          unlockedAt: lockState ? existing.record?.unlockedAt : nowIso,
          unlockedBy: lockState ? existing.record?.unlockedBy : adminActor,
          updatedAt: nowIso,
          updatedBy: adminActor,
          personalData: mergedPersonal,
        };
      }

      personalDetailsLocks[key] = nextRec;
      savePersonalLocks(personalDetailsLocks);
      syncPersonalLockToLedgerAndRegistry(nextRec.employeeId, nextRec.empNo, nextRec);

      const actCode =
        action === "unlock"
          ? "PERSONAL_DETAILS_UNLOCKED"
          : action === "lock"
          ? "PERSONAL_DETAILS_LOCKED"
          : "PERSONAL_DETAILS_ADMIN_EDITED";
      const actSummary =
        action === "unlock"
          ? `Admin (${adminActor}) unlocked personal details for ${empName} to allow re-edit.`
          : action === "lock"
          ? `Admin (${adminActor}) locked personal details for ${empName}.`
          : `Admin (${adminActor}) updated personal details for ${empName}.`;

      appendEmployeeActivity({
        employeeId: nextRec.employeeId,
        empNo: nextRec.empNo,
        employeeName: empName,
        username: String(req.body?.username || ""),
        department: String(req.body?.department || ""),
        designation: String(req.body?.designation || ""),
        role: String(caller.uiRole || "Admin"),
        category: "PERSONAL_DETAILS",
        action: actCode,
        summary: actSummary,
        deviceLabel: parseDeviceLabelFromReq(req, req.body?.deviceLabel),
        ipAddress: req.ip,
        status: action === "unlock" ? "warning" : "info",
        sessionId: caller.sessionId,
        timestamp: nowIso,
      });

      broadcastSseEvent("personalLockUpdated", { key, record: nextRec });
      return res.json({ success: true, lockRecord: nextRec });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || "Failed to update personal details lock." });
    }
  });

  app.post("/api/activities/log", requireAnyAuth, (req: any, res) => {
    try {
      const caller = req.user || {};
      const dirMatch = !caller.sessionId ? resolveDirectoryIdentityForFirebaseUser(caller) : null;
      const callerIsPrivilege = isCallerMonitorAuthorized(caller);

      const categoryRaw = String(req.body?.category || "SYSTEM").toUpperCase();
      const allowedCategories = new Set([
        "LOGIN",
        "LOGOUT",
        "ATTENDANCE",
        "LEAVE",
        "PERSONAL_DETAILS",
        "FINANCE",
        "SECURITY",
        "PORTAL",
        "SYSTEM",
      ]);
      const category = (allowedCategories.has(categoryRaw) ? categoryRaw : "ADMIN") as ServerEmployeeActivityRecord["category"];
      const statusRaw = String(req.body?.status || "info").toLowerCase();
      const status = (statusRaw === "success" || statusRaw === "warning" || statusRaw === "error" ? statusRaw : "info") as ServerEmployeeActivityRecord["status"];

      const employeeId = callerIsPrivilege
        ? String(req.body?.employeeId || caller.employeeId || dirMatch?.id || caller.uid || "")
        : String(caller.employeeId || dirMatch?.id || caller.uid || req.body?.employeeId || "");
      const empNo = callerIsPrivilege
        ? String(req.body?.empNo || caller.empNo || dirMatch?.empNo || "")
        : String(caller.empNo || dirMatch?.empNo || req.body?.empNo || "");
      const employeeName = callerIsPrivilege
        ? String(req.body?.employeeName || caller.name || dirMatch?.name || "User")
        : String(caller.name || dirMatch?.name || req.body?.employeeName || "Employee");

      const rec = appendEmployeeActivity({
        employeeId,
        empNo,
        employeeName,
        username: String(caller.username || dirMatch?.username || req.body?.username || ""),
        department: String(req.body?.department || caller.department || dirMatch?.department || ""),
        designation: String(req.body?.designation || caller.designation || dirMatch?.designation || ""),
        role: String(caller.uiRole || req.body?.role || "Employee"),
        category,
        action: String(req.body?.action || "ACTIVITY"),
        summary: String(req.body?.summary || "Activity recorded"),
        details: req.body?.details ? String(req.body.details) : undefined,
        deviceLabel: parseDeviceLabelFromReq(req, req.body?.deviceLabel),
        ipAddress: req.ip,
        status,
        sessionId: String(req.body?.sessionId || caller.sessionId || "").trim() || undefined,
      });

      const sessId = String(req.body?.sessionId || caller.sessionId || "").trim();
      if (sessId && activeOnlineSessions.has(sessId)) {
        const existingSess = activeOnlineSessions.get(sessId)!;
        existingSess.lastSeenAt = new Date().toISOString();
        activeOnlineSessions.set(sessId, existingSess);
      }

      return res.json({ success: true, activity: rec });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || "Failed to log activity." });
    }
  });

  app.post("/api/activities/heartbeat", requireAnyAuth, (req: any, res) => {
    try {
      const caller = req.user || {};
      const dirMatch = !caller.sessionId ? resolveDirectoryIdentityForFirebaseUser(caller) : null;
      const sessionId = String(req.body?.sessionId || caller.sessionId || "").trim();
      if (!sessionId) {
        return res.json({ success: true, onlineSessionsCount: getActiveOnlineSessionsList().length });
      }
      const nowIso = new Date().toISOString();
      const deviceLabel = parseDeviceLabelFromReq(req, req.body?.deviceLabel);
      const existing = activeOnlineSessions.get(sessionId);
      const isNew = !existing;
      activeOnlineSessions.set(sessionId, {
        sessionId,
        employeeId: String(existing?.employeeId || caller.employeeId || dirMatch?.id || caller.uid || ""),
        empNo: String(existing?.empNo || caller.empNo || dirMatch?.empNo || ""),
        name: String(existing?.name || caller.name || dirMatch?.name || req.body?.name || "User"),
        username: String(existing?.username || caller.username || dirMatch?.username || req.body?.username || ""),
        department: String(existing?.department || caller.department || dirMatch?.department || ""),
        designation: String(existing?.designation || caller.designation || dirMatch?.designation || ""),
        role: String(existing?.role || caller.uiRole || dirMatch?.role || "Employee"),
        deviceLabel,
        loginAt: existing?.loginAt || nowIso,
        lastSeenAt: nowIso,
      });
      if (isNew) {
        broadcastSseEvent("presence", { onlineSessions: getActiveOnlineSessionsList() });
      }
      return res.json({ success: true, onlineSessionsCount: getActiveOnlineSessionsList().length });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || "Heartbeat failed." });
    }
  });

  app.get("/api/activities/list", requireAnyAuth, (req: any, res) => {
    try {
      const caller = req.user || {};
      const limitNum = Math.min(Math.max(Number(req.query?.limit) || 250, 1), 600);
      if (isCallerMonitorAuthorized(caller)) {
        return res.json({
          success: true,
          activities: employeeActivityLog.slice(0, limitNum),
          onlineSessions: getActiveOnlineSessionsList(),
        });
      }

      const dirMatch = !caller.sessionId ? resolveDirectoryIdentityForFirebaseUser(caller) : null;
      const callerId = String(caller.employeeId || dirMatch?.id || caller.uid || "").trim().toLowerCase();
      const callerEmpNo = String(caller.empNo || dirMatch?.empNo || "").trim().toLowerCase();
      const callerUser = String(caller.username || dirMatch?.username || "").trim().toLowerCase().replace(/^@/, "");
      const ownActivities = employeeActivityLog
        .filter((a) => {
          const aId = String(a.employeeId || "").trim().toLowerCase();
          const aNo = String(a.empNo || "").trim().toLowerCase();
          const aUser = String(a.username || "").trim().toLowerCase().replace(/^@/, "");
          return (
            (callerId && aId === callerId) ||
            (callerEmpNo && aNo === callerEmpNo) ||
            (callerUser && aUser === callerUser)
          );
        })
        .slice(0, limitNum);
      return res.json({
        success: true,
        activities: ownActivities,
        onlineSessions: [],
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || "Failed to list activities." });
    }
  });

  app.get("/api/activities/stream", requireAnyAuth, (req: any, res) => {
    if (!isCallerMonitorAuthorized(req.user)) {
      return res.status(403).json({ success: false, message: "Dashboard activity stream requires Management or HR privileges." });
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    if (typeof res.flushHeaders === "function") {
      res.flushHeaders();
    }

    const clientId = `sse-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    sseMonitorClients.set(clientId, res);

    try {
      const snapshotPayload = JSON.stringify({
        activities: employeeActivityLog.slice(0, 200),
        onlineSessions: getActiveOnlineSessionsList(),
      });
      res.write(`event: snapshot\ndata: ${snapshotPayload}\n\n`);
    } catch (_) {}

    const keepAliveTimer = setInterval(() => {
      try {
        res.write(`: keepalive ${Date.now()}\n\n`);
      } catch {
        clearInterval(keepAliveTimer);
        sseMonitorClients.delete(clientId);
      }
    }, 25000);

    req.on("close", () => {
      clearInterval(keepAliveTimer);
      sseMonitorClients.delete(clientId);
    });
  });

  app.post("/api/employees/change-own-password", requireAnyAuth, strictLimiter, (req: any, res) => {
    try {
      const { employeeId, empNo, username, email, currentPassword, newPassword } = req.body || {};
      const cleanCurr = String(currentPassword || "").trim();
      const cleanNew = String(newPassword || "").trim();

      if (!cleanNew || cleanNew.length < 6) {
        return res.status(400).json({ success: false, message: "New password must be at least 6 characters." });
      }

      const targetId = String(employeeId || "").trim().toLowerCase();
      const targetEmpNo = String(empNo || "").trim().toLowerCase();
      const targetUser = String(username || "").trim().toLowerCase().replace(/^@/, "");
      const targetEmail = String(email || "").trim().toLowerCase();

      // Verify caller owns the target account (or is HR/Admin)
      const caller = req.user || {};
      const callerEmpId = String(caller.employeeId || "").trim().toLowerCase();
      const callerEmpNo = String(caller.empNo || "").trim().toLowerCase();
      const callerUsername = String(caller.username || "").trim().toLowerCase().replace(/^@/, "");
      const callerEmail = String(caller.email || "").trim().toLowerCase();
      const isSelf =
        (targetId && callerEmpId && targetId === callerEmpId) ||
        (targetEmpNo && callerEmpNo && targetEmpNo === callerEmpNo) ||
        (targetUser && callerUsername && targetUser === callerUsername) ||
        (targetEmail && callerEmail && targetEmail === callerEmail);

      if (!isSelf && !isCallerAdminOrHR(caller)) {
        return res.status(403).json({
          success: false,
          message: "You may only update the password for your own signed-in account.",
        });
      }

      const idx = employeeCredentialRegistry.findIndex((r) =>
        (targetId && r.employeeId.toLowerCase() === targetId) ||
        (targetEmpNo && r.empNo.toLowerCase() === targetEmpNo) ||
        (targetUser && r.username.toLowerCase() === targetUser) ||
        (targetEmail && (r.email.toLowerCase() === targetEmail || r.authEmail.toLowerCase() === targetEmail))
      );

      if (idx !== -1) {
        const existing = employeeCredentialRegistry[idx];
        if (!cleanCurr || !verifyScryptPassword(cleanCurr, existing.passwordHash)) {
          return res.status(401).json({ success: false, message: "Current password is incorrect." });
        }
        const nowIso = new Date().toISOString();
        employeeCredentialRegistry[idx] = {
          ...existing,
          passwordHash: hashScryptPassword(cleanNew),
          mustChangePassword: false,
          updatedAt: nowIso,
        };
        saveCredentialRegistry(employeeCredentialRegistry);
        return res.json({ success: true, message: "Password updated successfully." });
      }

      // First-time self-service password change when employee was on initial generated credential
      if (!cleanCurr) {
        return res.status(400).json({ success: false, message: "Current password is required." });
      }

      const pool: any[] = [
        ...(Array.isArray(inMemoryLedgerBackup.employees) ? inMemoryLedgerBackup.employees : []),
      ];
      const matchedEmp = pool.find((e) => {
        const eId = String(e?.id || "").trim().toLowerCase();
        const eNo = String(e?.empNo || "").trim().toLowerCase();
        const eUser = String(e?.username || "").trim().toLowerCase().replace(/^@/, "");
        const eMail = String(e?.email || "").trim().toLowerCase();
        return (
          (targetId && eId === targetId) ||
          (targetEmpNo && eNo === targetEmpNo) ||
          (targetUser && eUser === targetUser) ||
          (targetEmail && eMail === targetEmail)
        );
      });

      if (!matchedEmp) {
        return res.status(401).json({ success: false, message: "Employee account not found or current password is incorrect." });
      }

      const expectedCandidates = [
        typeof matchedEmp.loginPassword === "string" ? matchedEmp.loginPassword.trim() : "",
        matchedEmp.name ? generateEmployeePassword(String(matchedEmp.name), String(matchedEmp.empNo || "")) : "",
        DEFAULT_EMPLOYEE_PASSWORD,
      ].filter(Boolean);

      const matchedPass = expectedCandidates.some((candidate) => {
        const a = Buffer.from(cleanCurr);
        const b = Buffer.from(candidate);
        return a.length === b.length && crypto.timingSafeEqual(a, b);
      });

      if (!matchedPass) {
        return res.status(401).json({ success: false, message: "Current password is incorrect." });
      }

      const cleanEmpId = String(matchedEmp.id || employeeId || empNo || "").trim();
      const cleanEmpNo = String(matchedEmp.empNo || empNo || employeeId || "").trim();
      const cleanUsername = String(matchedEmp.username || targetUser || cleanEmpNo || "employee")
        .trim()
        .toLowerCase()
        .replace(/^@/, "")
        .replace(/\s+/g, "");

      const nowIso = new Date().toISOString();
      const created: StoredEmployeeCredential = {
        employeeId: cleanEmpId,
        empNo: cleanEmpNo,
        name: String(matchedEmp.name || req.body?.name || ""),
        email: String(matchedEmp.email || targetEmail || "").trim().toLowerCase(),
        qid: String(matchedEmp.qid || req.body?.qid || ""),
        department: String(matchedEmp.department || req.body?.department || ""),
        designation: String(matchedEmp.designation || req.body?.designation || ""),
        username: cleanUsername,
        authEmail: buildCorporateAuthEmail(cleanUsername, cleanEmpNo, matchedEmp.email || targetEmail),
        role: String(matchedEmp.role || req.body?.role || "Employee"),
        loginEnabled: matchedEmp.loginEnabled !== false,
        mustChangePassword: false,
        passwordHash: hashScryptPassword(cleanNew),
        issuedAt: nowIso,
        issuedBy: "Employee Self-Service",
        updatedAt: nowIso,
      };
      employeeCredentialRegistry.unshift(created);
      saveCredentialRegistry(employeeCredentialRegistry);
      return res.json({ success: true, message: "Password updated successfully." });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err?.message || "Failed to update password." });
    }
  });

  // =========================================================================
  // TARGETED LEGACY "pass123" -> "<firstname>@2026" MIGRATION & PRINT REPORT
  // Strictly touches ONLY users whose current password is "pass123".
  // =========================================================================
  interface ServerPass123ResetRecord {
    id: string;
    empNo: string;
    name: string;
    username: string;
    newPassword: string;
    previousPassword?: string;
    role: string;
    department: string;
    designation: string;
    accountType: "Employee" | "External User";
    resetAt: string;
  }

  const PASS123_REPORT_FILE = path.join(BACKUP_DIR, "pass123-reset-report.json");

  const loadPass123ResetReport = (): ServerPass123ResetRecord[] => {
    try {
      if (fs.existsSync(PASS123_REPORT_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(PASS123_REPORT_FILE, "utf-8"));
        if (Array.isArray(parsed?.records)) return parsed.records;
      }
    } catch (e) {
      console.warn("Could not read pass123 reset report:", e);
    }
    return [];
  };

  const savePass123ResetReport = (records: ServerPass123ResetRecord[]): void => {
    try {
      fs.writeFileSync(
        PASS123_REPORT_FILE,
        JSON.stringify({ updatedAt: new Date().toISOString(), records }, null, 2),
        "utf-8"
      );
    } catch (e) {
      console.warn("Could not write pass123 reset report:", e);
    }
  };

  let pass123ResetReport: ServerPass123ResetRecord[] = loadPass123ResetReport();

  const upsertPass123ResetRecord = (entry: ServerPass123ResetRecord) => {
    const cleanId = String(entry.id || "").toLowerCase();
    const cleanEmpNo = String(entry.empNo || "").toLowerCase();
    const idx = pass123ResetReport.findIndex(
      (r) =>
        (cleanId && String(r.id || "").toLowerCase() === cleanId) ||
        (cleanEmpNo && String(r.empNo || "").toLowerCase() === cleanEmpNo && r.accountType === entry.accountType)
    );
    if (idx !== -1) {
      pass123ResetReport[idx] = entry;
    } else {
      pass123ResetReport.push(entry);
    }
  };

  const runServerPass123Reset = (
    actor = "System Migration",
    clientCandidates: Array<{
      id: string;
      empNo?: string;
      name: string;
      username?: string;
      email?: string;
      qid?: string;
      role?: string;
      department?: string;
      designation?: string;
      accountType?: "Employee" | "External User";
      loginEnabled?: boolean;
      newPassword?: string;
    }> = []
  ): { newlyReset: ServerPass123ResetRecord[]; allRecords: ServerPass123ResetRecord[] } => {
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const newlyReset: ServerPass123ResetRecord[] = [];
    let ledgerChanged = false;
    let registryChanged = false;

    const upsertCredHashForReset = (
      emp: {
        id: string;
        empNo: string;
        name: string;
        email?: string;
        qid?: string;
        department?: string;
        designation?: string;
        username?: string;
        role?: string;
        loginEnabled?: boolean;
      },
      newPass: string
    ) => {
      const cleanEmpId = String(emp.id || emp.empNo || "").trim();
      const cleanEmpNo = String(emp.empNo || emp.id || "").trim();
      const cleanUsername = String(emp.username || cleanEmpNo || "user")
        .trim()
        .toLowerCase()
        .replace(/^@/, "")
        .replace(/\s+/g, "");
      const existingIdx = employeeCredentialRegistry.findIndex(
        (r) => r.employeeId === cleanEmpId || (cleanEmpNo && r.empNo === cleanEmpNo)
      );
      const existing = existingIdx !== -1 ? employeeCredentialRegistry[existingIdx] : undefined;
      const nextRec: StoredEmployeeCredential = {
        employeeId: cleanEmpId,
        empNo: cleanEmpNo,
        name: String(emp.name || existing?.name || ""),
        email: String(emp.email || existing?.email || "").trim().toLowerCase(),
        qid: String(emp.qid || existing?.qid || "").trim(),
        department: String(emp.department || existing?.department || ""),
        designation: String(emp.designation || existing?.designation || ""),
        username: cleanUsername,
        authEmail: buildCorporateAuthEmail(cleanUsername, cleanEmpNo, emp.email || existing?.email),
        role: String(emp.role || existing?.role || "Employee"),
        loginEnabled: emp.loginEnabled !== false,
        mustChangePassword: false,
        passwordHash: hashScryptPassword(newPass),
        issuedAt: nowIso,
        issuedBy: actor,
        updatedAt: nowIso,
      };
      if (existingIdx !== -1) {
        employeeCredentialRegistry[existingIdx] = nextRec;
      } else {
        employeeCredentialRegistry.unshift(nextRec);
      }
      registryChanged = true;
    };

    // 1. Scan server central ledger backup employees (ONLY those with loginPassword === "pass123")
    if (Array.isArray(inMemoryLedgerBackup?.employees)) {
      inMemoryLedgerBackup.employees = inMemoryLedgerBackup.employees.map((e: any) => {
        if (!e || !isLegacyPass123(e.loginPassword)) return e;
        const newPass = buildFirstName2026Password(e.name, e.empNo);
        const cleanUser = String(e.username || e.empNo || "").trim().toLowerCase().replace(/^@/, "");
        const updated = {
          ...e,
          username: cleanUser || e.empNo,
          loginPassword: newPass,
          credentialIssuedAt: nowIso,
          credentialIssuedBy: actor,
          updatedAt: nowIso,
          _updatedAt: nowMs,
        };
        upsertCredHashForReset(
          {
            id: String(e.id || `emp-${e.empNo}`),
            empNo: String(e.empNo || e.id || ""),
            name: String(e.name || ""),
            email: e.email,
            qid: e.qid,
            department: e.department,
            designation: e.designation,
            username: cleanUser || String(e.empNo || ""),
            role: e.role,
            loginEnabled: e.loginEnabled !== false,
          },
          newPass
        );
        const reportEntry: ServerPass123ResetRecord = {
          id: String(e.id || `emp-${e.empNo}`),
          empNo: String(e.empNo || ""),
          name: String(e.name || "").replace(/[\r\n]+/g, " ").trim(),
          username: cleanUser || String(e.empNo || "").toLowerCase(),
          newPassword: newPass,
          previousPassword: "pass123",
          role: String(e.role || "Employee"),
          department: String(e.department || ""),
          designation: String(e.designation || ""),
          accountType: "Employee",
          resetAt: nowIso,
        };
        newlyReset.push(reportEntry);
        upsertPass123ResetRecord(reportEntry);
        ledgerChanged = true;
        return updated;
      });
    }

    // 2. Scan server central ledger externalUsers (ONLY those with loginPassword === "pass123")
    if (Array.isArray(inMemoryLedgerBackup?.externalUsers)) {
      inMemoryLedgerBackup.externalUsers = inMemoryLedgerBackup.externalUsers.map((u: any) => {
        if (!u || !isLegacyPass123(u.loginPassword)) return u;
        const newPass = buildFirstName2026Password(u.name, u.userCode);
        const cleanUser = String(u.username || u.userCode || "").trim().toLowerCase().replace(/^@/, "");
        const reportEntry: ServerPass123ResetRecord = {
          id: String(u.id || cleanUser),
          empNo: String(u.userCode || cleanUser),
          name: String(u.name || "").replace(/[\r\n]+/g, " ").trim(),
          username: cleanUser,
          newPassword: newPass,
          previousPassword: "pass123",
          role: String(u.role || "Employee"),
          department: String(u.organization || "External Access"),
          designation: String(u.designation || "External User"),
          accountType: "External User",
          resetAt: nowIso,
        };
        newlyReset.push(reportEntry);
        upsertPass123ResetRecord(reportEntry);
        ledgerChanged = true;
        return {
          ...u,
          loginPassword: newPass,
          updatedAt: nowIso,
          updatedBy: actor,
        };
      });
    }

    // 3. Scan server scrypt credential registry (ONLY hashes that match "pass123")
    for (let i = 0; i < employeeCredentialRegistry.length; i++) {
      const rec = employeeCredentialRegistry[i];
      if (!rec || !verifyScryptPassword("pass123", rec.passwordHash)) continue;
      const newPass = buildFirstName2026Password(rec.name, rec.empNo);
      employeeCredentialRegistry[i] = {
        ...rec,
        passwordHash: hashScryptPassword(newPass),
        updatedAt: nowIso,
        issuedBy: actor,
      };
      registryChanged = true;
      const reportEntry: ServerPass123ResetRecord = {
        id: rec.employeeId,
        empNo: rec.empNo,
        name: String(rec.name || "").replace(/[\r\n]+/g, " ").trim(),
        username: rec.username,
        newPassword: newPass,
        previousPassword: "pass123",
        role: rec.role || "Employee",
        department: rec.department || "",
        designation: rec.designation || "",
        accountType: "Employee",
        resetAt: nowIso,
      };
      if (!newlyReset.some((r) => r.id === reportEntry.id || (r.empNo && r.empNo === reportEntry.empNo))) {
        newlyReset.push(reportEntry);
      }
      upsertPass123ResetRecord(reportEntry);
    }

    // 4. Merge any client-discovered live Firestore / localStorage "pass123" candidates
    for (const cand of clientCandidates) {
      if (!cand || !cand.id) continue;
      const newPass = cand.newPassword && cand.newPassword.endsWith("@2026")
        ? cand.newPassword
        : buildFirstName2026Password(cand.name, cand.empNo);
      const cleanUser = String(cand.username || cand.empNo || "").trim().toLowerCase().replace(/^@/, "");
      const acctType: "Employee" | "External User" = cand.accountType === "External User" ? "External User" : "Employee";

      if (acctType === "Employee") {
        upsertCredHashForReset(
          {
            id: cand.id,
            empNo: cand.empNo || cand.id,
            name: cand.name,
            email: cand.email,
            qid: cand.qid,
            department: cand.department,
            designation: cand.designation,
            username: cleanUser,
            role: cand.role || "Employee",
            loginEnabled: cand.loginEnabled !== false,
          },
          newPass
        );
        if (Array.isArray(inMemoryLedgerBackup?.employees)) {
          const idx = inMemoryLedgerBackup.employees.findIndex(
            (e: any) => e.id === cand.id || (cand.empNo && e.empNo === cand.empNo)
          );
          if (idx !== -1 && isLegacyPass123(inMemoryLedgerBackup.employees[idx].loginPassword)) {
            inMemoryLedgerBackup.employees[idx] = {
              ...inMemoryLedgerBackup.employees[idx],
              username: cleanUser || inMemoryLedgerBackup.employees[idx].empNo,
              loginPassword: newPass,
              credentialIssuedAt: nowIso,
              credentialIssuedBy: actor,
              updatedAt: nowIso,
              _updatedAt: nowMs,
            };
            ledgerChanged = true;
          }
        }
      }

      const reportEntry: ServerPass123ResetRecord = {
        id: cand.id,
        empNo: String(cand.empNo || cleanUser),
        name: String(cand.name || "").replace(/[\r\n]+/g, " ").trim(),
        username: cleanUser || String(cand.empNo || "").toLowerCase(),
        newPassword: newPass,
        previousPassword: "pass123",
        role: String(cand.role || "Employee"),
        department: String(cand.department || ""),
        designation: String(cand.designation || ""),
        accountType: acctType,
        resetAt: nowIso,
      };
      if (!newlyReset.some((r) => r.id === reportEntry.id && r.accountType === acctType)) {
        newlyReset.push(reportEntry);
      }
      upsertPass123ResetRecord(reportEntry);
    }

    if (registryChanged) {
      saveCredentialRegistry(employeeCredentialRegistry);
    }
    if (ledgerChanged) {
      try {
        inMemoryLedgerBackup.serverSavedAt = nowIso;
        fs.writeFileSync(BACKUP_FILE, JSON.stringify(inMemoryLedgerBackup, null, 2), "utf-8");
      } catch (e) {
        console.warn("Could not save central backup after pass123 reset:", e);
      }
    }
    if (newlyReset.length > 0 || !fs.existsSync(PASS123_REPORT_FILE)) {
      savePass123ResetReport(pass123ResetReport);
    }

    return { newlyReset, allRecords: pass123ResetReport };
  };

  // Startup legacy pass123 migration removed so clean installations never recreate legacy backup files.

  app.get("/api/employees/pass123-reset-report", requireAuth, requireHR, async (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      const remote = await readFirestoreDocRest<{ items?: ServerPass123ResetRecord[] }>(
        "finance",
        "pass123_reset_report",
        token
      );
      if (remote && Array.isArray(remote.items)) {
        remote.items.forEach((entry) => {
          if (entry) upsertPass123ResetRecord(entry);
        });
        savePass123ResetReport(pass123ResetReport);
      } else if (pass123ResetReport.length > 0) {
        writeFirestoreDocRest(
          "finance",
          "pass123_reset_report",
          { items: pass123ResetReport, _updatedAt: Date.now() },
          token
        ).catch(() => {});
      }
    }
    return res.json({
      success: true,
      records: pass123ResetReport,
    });
  });

  app.post("/api/employees/reset-pass123", requireAuth, requireHR, async (req: any, res) => {
    try {
      const actor = String(req.body?.actor || req.user?.email || "HR Administration");
      const candidates = Array.isArray(req.body?.candidates) ? req.body.candidates : [];
      const result = runServerPass123Reset(actor, candidates);
      const token = extractBearerToken(req);
      if (token) {
        const remote = await readFirestoreDocRest<{ items?: ServerPass123ResetRecord[] }>(
          "finance",
          "pass123_reset_report",
          token
        );
        if (remote && Array.isArray(remote.items)) {
          remote.items.forEach((entry) => {
            if (entry) upsertPass123ResetRecord(entry);
          });
          savePass123ResetReport(pass123ResetReport);
        }
        await writeFirestoreDocRest(
          "finance",
          "pass123_reset_report",
          { items: pass123ResetReport, _updatedAt: Date.now() },
          token
        );
      }
      return res.json({
        success: true,
        resetCount: result.newlyReset.length,
        newlyReset: result.newlyReset,
        allResetRecords: pass123ResetReport,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Failed resetting pass123 accounts." });
    }
  });

  app.post("/api/employees/send-credentials-email", requireAuth, requireHR, async (req, res) => {
    try {
      const {
        employeeName,
        employeeEmail,
        empNo,
        username,
        password,
        role = "Employee",
        portalUrl,
        companyName = "Anupom Trading & Contracting Company",
        customNote = "",
        mustChangePassword = false,
        smtp,
      } = req.body || {};

      const toEmail = String(employeeEmail || "").trim();
      if (!toEmail || !toEmail.includes("@")) {
        return res.status(400).json({ success: false, error: "Valid employee email address is required." });
      }
      if (!username || !password) {
        return res.status(400).json({ success: false, error: "Login username and password are required." });
      }

      const { transporter, fromEmail, fromName } = getSmtpTransporter(smtp);
      const safeCompany = escapeHtmlServer(companyName);
      const safeName = escapeHtmlServer(employeeName || "Team Member");
      const safeEmpNo = escapeHtmlServer(empNo || "N/A");
      const safeUsername = escapeHtmlServer(String(username).replace(/^@/, ""));
      const safePassword = escapeHtmlServer(password);
      const safeRole = escapeHtmlServer(role);
      const safePortalUrl = escapeHtmlServer(portalUrl || process.env.APP_URL || "");
      const safeNote = escapeHtmlServer(customNote);

      const subject = `Your Portal Login Credentials - ${companyName}`;
      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 620px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 10px; background: #ffffff;">
          <div style="border-bottom: 3px solid #8B1D24; padding-bottom: 12px; margin-bottom: 18px;">
            <h2 style="margin: 0; color: #0f172a; font-size: 18px;">${safeCompany}</h2>
            <p style="margin: 4px 0 0; color: #64748b; font-size: 12px;">Employee Self-Service Portal • Account Access Credentials</p>
          </div>
          <p style="color: #1e293b; font-size: 14px;">Dear <strong>${safeName}</strong>,</p>
          <p style="color: #334155; font-size: 13px; line-height: 1.6;">
            Your official login account for the <strong>${safeCompany}</strong> HR & Employee Self-Service Portal has been issued by Human Resources. Please use the credentials below to sign in:
          </p>
          <table style="width: 100%; border-collapse: collapse; margin: 16px 0; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px;">
            <tr><td style="padding: 10px 14px; color: #64748b; font-weight: bold; width: 38%;">Portal URL</td><td style="padding: 10px 14px; font-family: monospace; color: #0284c7;">${safePortalUrl}</td></tr>
            <tr><td style="padding: 10px 14px; color: #64748b; font-weight: bold;">Employee ID</td><td style="padding: 10px 14px; font-family: monospace; color: #0f172a;">${safeEmpNo}</td></tr>
            <tr><td style="padding: 10px 14px; color: #64748b; font-weight: bold;">Login ID (Username)</td><td style="padding: 10px 14px; font-family: monospace; font-weight: bold; color: #0f172a;">${safeUsername}</td></tr>
            <tr><td style="padding: 10px 14px; color: #64748b; font-weight: bold;">Issued Password</td><td style="padding: 10px 14px; font-family: monospace; font-weight: bold; color: #047857;">${safePassword}</td></tr>
            <tr><td style="padding: 10px 14px; color: #64748b; font-weight: bold;">Assigned Role</td><td style="padding: 10px 14px; color: #0f172a;">${safeRole}</td></tr>
          </table>
          ${mustChangePassword ? `<p style="background: #fffbeb; border: 1px solid #fde68a; color: #92400e; padding: 10px 12px; border-radius: 6px; font-size: 12px;"><strong>Security Notice:</strong> This is a temporary password. Please update your password inside <em>My Portal → Account Security</em> immediately after signing in.</p>` : ""}
          ${safeNote ? `<p style="color: #475569; font-size: 12px; font-style: italic; margin-top: 12px;">Note from HR: ${safeNote}</p>` : ""}
          <p style="color: #64748b; font-size: 11px; margin-top: 20px; border-top: 1px solid #e2e8f0; padding-top: 12px;">
            Keep your Login ID and Password confidential. If you need assistance signing in, contact the HR & Administration department.
          </p>
        </div>
      `;

      const info = await transporter.sendMail({
        from: `"${fromName}" <${fromEmail}>`,
        to: toEmail,
        subject,
        html,
      });

      return res.json({
        success: true,
        message: `Login credentials successfully emailed to ${toEmail}`,
        messageId: info.messageId,
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || "Failed to email employee login credentials. Check Email / SMTP Settings.",
      });
    }
  });

  // =========================================================================
  // MANPOWER REQUISITION (MRF) SERVER-SIDE VALIDATION & SUBMISSION GUARDRAIL
  // =========================================================================
  app.post("/api/manpower-requisitions/validate", requireAuth, async (req: any, res) => {
    try {
      const { requisition, jd, documents } = req.body || {};
      const validation = validateRequisitionForSubmission(
        requisition || {},
        jd || {},
        Array.isArray(documents) ? documents : []
      );
      return res.status(validation.valid ? 200 : 400).json({
        success: validation.valid,
        valid: validation.valid,
        fieldErrors: validation.errors,
        checklist: validation.checklist,
        jdSummaryLength: validation.jdSummaryLength,
        jdTextLength: computeJdTextLength(jd || {}),
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        valid: false,
        error: err.message || "Failed to validate Manpower Requisition",
        fieldErrors: { _server: err.message || "Invalid payload" },
      });
    }
  });

  app.post("/api/manpower-requisitions/submit", requireAuth, async (req: any, res) => {
    try {
      const { requisition, jd, documents } = req.body || {};
      if (!requisition || typeof requisition !== "object") {
        return res.status(400).json({
          success: false,
          error: "Requisition payload is required.",
          fieldErrors: { _server: "Missing requisition object" },
        });
      }

      const validation = validateRequisitionForSubmission(
        requisition,
        jd || {},
        Array.isArray(documents) ? documents : []
      );

      if (!validation.valid) {
        return res.status(400).json({
          success: false,
          error:
            "Submission blocked: Mandatory Job Description (NO JD = NO SUBMISSION) and required requisition fields are incomplete.",
          fieldErrors: validation.errors,
          checklist: validation.checklist,
          jdSummaryLength: validation.jdSummaryLength,
        });
      }

      return res.json({
        success: true,
        valid: true,
        jdSummaryLength: validation.jdSummaryLength,
        validatedBy: req.user?.email || "authenticated-user",
        validatedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      console.error("MRF submit validation error:", err);
      return res.status(500).json({
        success: false,
        error: err.message || "Server validation failed for Manpower Requisition",
      });
    }
  });

  // Optional Web Push subscription endpoints (when hosted with Node server + VAPID keys)
  const PUSH_SUBS_FILE = path.join(process.cwd(), "data-backup", "push-subscriptions.json");
  let pushSubscriptions: Array<{ uid: string; endpoint: string; subscription: any; updatedAt: string }> = loadBio(PUSH_SUBS_FILE, []);

  app.get("/api/push/vapid-public-key", (_req, res) => {
    const publicKey = (process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY || "").trim();
    res.json({ publicKey, enabled: Boolean(publicKey) });
  });

  app.post("/api/push/subscribe", requireAnyAuth, (req: any, res) => {
    const subscription = req.body?.subscription;
    const endpoint = String(subscription?.endpoint || "").trim();
    if (!endpoint) {
      return res.status(400).json({ error: "Valid push subscription endpoint is required" });
    }
    const uid = String(req.user?.uid || req.user?.empNo || "anonymous");
    const now = new Date().toISOString();
    pushSubscriptions = pushSubscriptions.filter((s) => s.endpoint !== endpoint);
    pushSubscriptions.push({ uid, endpoint, subscription, updatedAt: now });
    saveBio(PUSH_SUBS_FILE, pushSubscriptions);
    res.json({ success: true });
  });

  app.post("/api/push/unsubscribe", requireAnyAuth, (req: any, res) => {
    const endpoint = String(req.body?.endpoint || "").trim();
    if (endpoint) {
      pushSubscriptions = pushSubscriptions.filter((s) => s.endpoint !== endpoint);
      saveBio(PUSH_SUBS_FILE, pushSubscriptions);
    }
    res.json({ success: true });
  });

  // =========================================================================
  // MANPOWER PLANNING SYNC & HRMIS VARIANCE REPORT API
  // =========================================================================
  const MANPOWER_MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

  app.post("/api/v1/manpower-planning/sync", requireAnyAuth, (req: any, res) => {
    try {
      if (!isCallerMonitorAuthorized(req.user)) {
        return res.status(403).json({ error: "Insufficient permissions to update manpower planning data" });
      }
      const { projects, manpowerPlans, manpowerPeriodLocks } = req.body || {};
      if (!inMemoryLedgerBackup || typeof inMemoryLedgerBackup !== "object") {
        inMemoryLedgerBackup = {};
      }
      let updated = false;
      if (Array.isArray(projects)) {
        inMemoryLedgerBackup.projects = projects.filter(
          (p: any) => p && typeof p.id === "string" && typeof p.name === "string" && typeof p.code === "string"
        );
        updated = true;
      }
      if (Array.isArray(manpowerPlans)) {
        inMemoryLedgerBackup.manpowerPlans = manpowerPlans.filter(
          (pl: any) =>
            pl &&
            typeof pl.id === "string" &&
            typeof pl.projectId === "string" &&
            MANPOWER_MONTH_KEY_RE.test(String(pl.monthKey || "")) &&
            ["Draft", "Submitted", "Approved"].includes(String(pl.status || ""))
        );
        updated = true;
      }
      if (Array.isArray(manpowerPeriodLocks)) {
        inMemoryLedgerBackup.manpowerPeriodLocks = manpowerPeriodLocks.filter(
          (lk: any) =>
            lk &&
            typeof lk.id === "string" &&
            typeof lk.projectId === "string" &&
            MANPOWER_MONTH_KEY_RE.test(String(lk.monthKey || "")) &&
            typeof lk.locked === "boolean"
        );
        updated = true;
      }
      if (updated) {
        inMemoryLedgerBackup.serverSavedAt = new Date().toISOString();
        try {
          fs.writeFileSync(BACKUP_FILE, JSON.stringify(inMemoryLedgerBackup, null, 2), "utf-8");
        } catch (fsErr) {
          console.warn("[ManpowerSync] Disk backup write skipped:", fsErr);
        }
      }
      return res.json({
        success: true,
        projectsCount: Array.isArray(inMemoryLedgerBackup.projects) ? inMemoryLedgerBackup.projects.length : 0,
        manpowerPlansCount: Array.isArray(inMemoryLedgerBackup.manpowerPlans) ? inMemoryLedgerBackup.manpowerPlans.length : 0,
        manpowerPeriodLocksCount: Array.isArray(inMemoryLedgerBackup.manpowerPeriodLocks) ? inMemoryLedgerBackup.manpowerPeriodLocks.length : 0,
      });
    } catch (err: any) {
      console.error("[ManpowerSync] Failed:", err);
      return res.status(500).json({ error: "Failed to sync manpower planning store" });
    }
  });

  app.get("/api/v1/reports/hrmis/manpower-variance", requireAnyAuth, async (req: any, res) => {
    try {
      if (!isCallerMonitorAuthorized(req.user)) {
        return res.status(403).json({ error: "Access restricted: Manager, HR, Finance, or Admin role required" });
      }

      const defaultMonth = getMonthKeyNow();
      const fromRaw = typeof req.query.from === "string" ? req.query.from.trim() : defaultMonth;
      const toRaw = typeof req.query.to === "string" ? req.query.to.trim() : fromRaw;
      const projectIdRaw = typeof req.query.project_id === "string" ? req.query.project_id.trim() : "";

      if (fromRaw && !isValidMonthKey(fromRaw)) {
        return res.status(400).json({ error: "Invalid 'from' month format. Expected YYYY-MM." });
      }
      if (toRaw && !isValidMonthKey(toRaw)) {
        return res.status(400).json({ error: "Invalid 'to' month format. Expected YYYY-MM." });
      }

      // Optionally hydrate missing collections from central store via caller's Bearer token
      let ledger = inMemoryLedgerBackup && typeof inMemoryLedgerBackup === "object" ? inMemoryLedgerBackup : {};
      const bearer = extractBearerToken(req);
      if (
        bearer &&
        (!Array.isArray(ledger.manpowerPlans) || !Array.isArray(ledger.projects) || !Array.isArray(ledger.employees))
      ) {
        try {
          const [plansDoc, locksDoc, projectsDoc, empsDoc] = await Promise.all([
            !Array.isArray(ledger.manpowerPlans)
              ? readFirestoreDocRest<{ items?: any[] }>("hrm_central_store", "anupom_manpower_plans_v1", bearer)
              : Promise.resolve(null),
            !Array.isArray(ledger.manpowerPeriodLocks)
              ? readFirestoreDocRest<{ items?: any[] }>("hrm_central_store", "anupom_manpower_period_locks_v1", bearer)
              : Promise.resolve(null),
            !Array.isArray(ledger.projects)
              ? readFirestoreDocRest<{ items?: any[] }>("hrm_central_store", "anupom_projects_v1", bearer)
              : Promise.resolve(null),
            !Array.isArray(ledger.employees)
              ? readFirestoreDocRest<{ items?: any[] }>("hrm_central_store", "anupom_employees_v1", bearer)
              : Promise.resolve(null),
          ]);
          ledger = {
            ...ledger,
            ...(Array.isArray(plansDoc?.items) ? { manpowerPlans: plansDoc.items } : {}),
            ...(Array.isArray(locksDoc?.items) ? { manpowerPeriodLocks: locksDoc.items } : {}),
            ...(Array.isArray(projectsDoc?.items) ? { projects: projectsDoc.items } : {}),
            ...(Array.isArray(empsDoc?.items) ? { employees: empsDoc.items } : {}),
          };
        } catch {
          // Proceed cleanly with available in-memory records
        }
      }

      const srvRole = String(req.user?.role || "").toLowerCase();
      const uiRole = String(req.user?.uiRole || "").trim();
      const canSeeFinancials = uiRole
        ? ["Super Admin", "General Manager", "HR Admin", "Finance/Payroll Officer", "Accounts"].includes(uiRole)
        : srvRole === "admin" || srvRole === "hr";

      const employeesPool = Array.isArray(ledger.employees) ? ledger.employees : [];

      const report = computeManpowerVarianceReport({
        from: fromRaw || defaultMonth,
        to: toRaw || fromRaw || defaultMonth,
        project_id: projectIdRaw || undefined,
        projects: Array.isArray(ledger.projects) ? ledger.projects : [],
        manpowerPlans: Array.isArray(ledger.manpowerPlans) ? ledger.manpowerPlans : [],
        manpowerPeriodLocks: Array.isArray(ledger.manpowerPeriodLocks) ? ledger.manpowerPeriodLocks : [],
        employees: employeesPool,
        employeeHistory: Array.isArray(ledger.employeeHistory) ? ledger.employeeHistory : [],
        employeeChangeLogs: Array.isArray(ledger.employeeChangeLogs) ? ledger.employeeChangeLogs : [],
        payrollAdjustments:
          ledger.payrollAdjustments && typeof ledger.payrollAdjustments === "object"
            ? ledger.payrollAdjustments
            : {},
        includeFinancials: canSeeFinancials,
      });

      return res.json({
        success: true,
        ...report,
      });
    } catch (err: any) {
      console.error("[HRMIS Manpower Variance API] Failed:", err);
      return res.status(500).json({ error: "Failed to generate HRMIS manpower variance report" });
    }
  });

  // Explicit JSON 404 for unknown API paths so clients never receive HTML on API misses
  app.all("/api/*", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found" });
  });

  // Global JSON error handler for /api/* so body-parser or middleware errors never return HTML/empty responses
  app.use("/api", (err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(err);
    const status = Number(err?.status || err?.statusCode) || 500;
    console.error("[API Error Handler]", status, err?.message || err);
    return res.status(status).json({
      success: false,
      error: err?.message || "Unexpected server error",
    });
  });

  const server = http.createServer(app);

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { 
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (
            base === "index.html" ||
            base === "sw.js" ||
            base === "registerSW.js" ||
            base === "sw-offline-handler.js" ||
            base === "sw-phase7-handlers.js" ||
            /^workbox-.*\.js$/.test(base)
          ) {
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
            res.setHeader("Pragma", "no-cache");
            res.setHeader("Expires", "0");
          } else if (base === "manifest.webmanifest" || base === "offline.html") {
            res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
            if (base === "manifest.webmanifest") {
              res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
            }
          }
        },
      })
    );
    app.get("*", (_req, res) => {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

function getQatarDateISOServer(offsetYears = 0): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Qatar",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = Number(parts.find(p => p.type === "year")?.value || new Date().getUTCFullYear()) + offsetYears;
  const m = parts.find(p => p.type === "month")?.value || "01";
  const d = parts.find(p => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

function generateFallbackLetterTemplate(
  _letterType: string,
  subject: string,
  incidentDetails: string,
  emp: any,
  lang: string,
  _signatoryName: string,
  _signatoryTitle: string,
  letterDate: string
): string {
  const empName = emp.name || "Employee";
  const empNo = emp.empNo || "—";
  const desig = emp.designation || "—";
  const dept = emp.department || "—";
  const cleanSubject = String(subject || "").trim() || "Official Administrative Communication";
  const bodyDetails = String(incidentDetails || "").trim();

  if (lang === "ar") {
    return `التاريخ: ${letterDate}
إلى: ${empName}
الرقم الوظيفي: ${empNo}
المسمى الوظيفي: ${desig}
القسم / المشروع: ${dept}
الموضوع: ${cleanSubject}

${bodyDetails ? `السيد/ ${empName}،\n\n${bodyDetails}` : `السيد/ ${empName}،`}`.trim();
  }

  if (lang === "hi") {
    return `दिनांक: ${letterDate}
सेवा में: ${empName}
कर्मचारी आईडी: ${empNo}
पदनाम: ${desig}
विभाग / साइट: ${dept}
विषय: ${cleanSubject}

${bodyDetails ? `प्रिय ${empName},\n\n${bodyDetails}` : `प्रिय ${empName},`}`.trim();
  }

  if (lang === "ml") {
    return `തീയതി: ${letterDate}
സ്വീകർത്താവ്: ${empName}
എംപ്ലോയി ഐഡി: ${empNo}
തസ്തിക: ${desig}
ഡിപ്പാർട്ട്മെന്റ് / സൈറ്റ്: ${dept}
വിഷയം: ${cleanSubject}

${bodyDetails ? `പ്രിയ ${empName},\n\n${bodyDetails}` : `പ്രിയ ${empName},`}`.trim();
  }

  if (lang === "bn") {
    return `তারিখ: ${letterDate}
প্রাপক: ${empName}
এমপ্লয়ি আইডি: ${empNo}
পদবী: ${desig}
বিভাগ / সাইট: ${dept}
বিষয়: ${cleanSubject}

${bodyDetails ? `প্রিয় ${empName},\n\n${bodyDetails}` : `প্রিয় ${empName},`}`.trim();
  }

  return `DATE: ${letterDate}
TO: ${empName}
EMPLOYEE ID: ${empNo}
POSITION: ${desig}
DEPARTMENT: ${dept}
SUBJECT: ${cleanSubject}

${bodyDetails ? `Dear ${empName},\n\n${bodyDetails}` : `Dear ${empName},`}`.trim();
}

startServer();
