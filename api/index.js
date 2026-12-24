// server/app.ts
import express from "express";
import crypto5 from "crypto";
import { isIP } from "node:net";
import { waitUntil } from "@vercel/functions";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import cors from "cors";
import { z as z2 } from "zod";

// server/auth.ts
import bcrypt from "bcryptjs";

// server/firebaseRtdb.ts
import fs from "fs";
import path from "path";
function getRtdbBaseUrl() {
  const url = process.env.FIREBASE_DATABASE_URL;
  if (!url) {
    throw new Error("FIREBASE_DATABASE_URL environment variable is required.");
  }
  return url.replace(/\/$/, "");
}
function getRtdbAuth() {
  return process.env.FIREBASE_DATABASE_AUTH || process.env.FIREBASE_DATABASE_SECRET || "";
}
function requiresRemoteAuthority(_path) {
  return process.env.NODE_ENV === "production";
}
var isDev = process.env.NODE_ENV !== "production";
var DATA_DIR = path.join(process.cwd(), ".data");
var STORE_FILE = path.join(DATA_DIR, "local_rtdb_store.json");
var localStore = {};
function loadLocalStore() {
  if (!isDev) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, "utf-8");
      localStore = JSON.parse(raw);
    }
  } catch (err) {
    localStore = {};
  }
}
function saveLocalStore() {
  if (!isDev) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE, JSON.stringify(localStore, null, 2), "utf-8");
  } catch (err) {
  }
}
if (isDev) {
  loadLocalStore();
}
function encodeKey(str) {
  return encodeURIComponent(str.toLowerCase().trim()).replace(/\./g, "_dot_").replace(/[$#[\]/]/g, "_");
}
function getPathValue(obj, pathStr) {
  if (!obj || !pathStr) return null;
  const parts = pathStr.replace(/^\/+|\/+$/g, "").split("/");
  let current = obj;
  for (const part of parts) {
    if (current === null || current === void 0 || typeof current !== "object") {
      return null;
    }
    current = current[part];
  }
  return current !== void 0 ? current : null;
}
function setPathValue(obj, pathStr, value) {
  const parts = pathStr.replace(/^\/+|\/+$/g, "").split("/");
  let current = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (!current[part] || typeof current[part] !== "object") {
      current[part] = {};
    }
    current = current[part];
  }
  const lastPart = parts[parts.length - 1];
  current[lastPart] = value;
}
function updatePathValue(obj, pathStr, value) {
  const existing = getPathValue(obj, pathStr) || {};
  const merged = typeof value === "object" && value !== null ? { ...existing, ...value } : value;
  setPathValue(obj, pathStr, merged);
  return merged;
}
function deletePathValue(obj, pathStr) {
  const parts = pathStr.replace(/^\/+|\/+$/g, "").split("/");
  let current = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (!current[part] || typeof current[part] !== "object") return;
    current = current[part];
  }
  const lastPart = parts[parts.length - 1];
  delete current[lastPart];
}
var FirebaseRtdb = class {
  static get baseUrl() {
    return getRtdbBaseUrl();
  }
  static getUrl(path2) {
    const cleanPath = path2.replace(/^\/+|\/+$/g, "");
    const auth = getRtdbAuth();
    const queryParams = auth ? `?auth=${encodeURIComponent(auth)}` : "";
    return `${this.baseUrl}/${cleanPath}.json${queryParams}`;
  }
  /**
   * Check connection to Firebase Realtime Database
   */
  static async testConnection() {
    const configuredUrl = process.env.FIREBASE_DATABASE_URL || "(not configured)";
    const fallbackMode = isDev ? "LOCAL_DEVELOPMENT_FALLBACK" : "REMOTE_REQUIRED";
    try {
      const url = this.getUrl("health_check");
      const response = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timestamp: (/* @__PURE__ */ new Date()).toISOString(), status: "active" }),
        signal: AbortSignal.timeout(4e3)
      });
      if (response.ok) {
        return { connected: true, url: configuredUrl, mode: "DIRECT_REMOTE_SYNC" };
      } else {
        return {
          connected: false,
          url: configuredUrl,
          error: `Firebase connection failed (HTTP ${response.status}).`,
          mode: fallbackMode
        };
      }
    } catch (err) {
      return {
        connected: false,
        url: configuredUrl,
        error: err.message || "Firebase connection failed.",
        mode: fallbackMode
      };
    }
  }
  /**
   * Generic GET from RTDB with local store fallback
   */
  static async get(path2) {
    try {
      const url = this.getUrl(path2);
      const res = await fetch(url, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(5e3)
      });
      if (res.ok) {
        const data = await res.json();
        if (data !== null) {
          setPathValue(localStore, path2, data);
          saveLocalStore();
        }
        return data;
      }
      if (requiresRemoteAuthority(path2)) throw new Error(`Firebase read failed (HTTP ${res.status}).`);
    } catch (err) {
      if (requiresRemoteAuthority(path2)) throw err;
    }
    const cached = getPathValue(localStore, path2);
    return cached;
  }
  /**
   * Generic PUT to RTDB with local store backup
   */
  static async set(path2, data) {
    try {
      const url = this.getUrl(path2);
      const res = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(5e3)
      });
      if (!res.ok) {
        if (requiresRemoteAuthority(path2)) throw new Error(`Firebase write failed (HTTP ${res.status}).`);
        const errorText = await res.text();
        console.warn(`[Firebase RTDB Remote Warning] ${path2} returned HTTP ${res.status}: ${errorText}. Local fallback used in development.`);
      }
    } catch (err) {
      if (requiresRemoteAuthority(path2)) throw err;
      console.warn(`[Firebase RTDB Remote Offline] ${path2}: ${err?.message}. Local fallback used in development.`);
    }
    setPathValue(localStore, path2, data);
    saveLocalStore();
    return data;
  }
  /**
   * Sync all local persistent data to Firebase Realtime Database
   */
  static async syncLocalToRemote() {
    try {
      const url = this.getUrl("");
      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(localStore),
        signal: AbortSignal.timeout(8e3)
      });
      if (res.ok) {
        return { success: true, message: "Local store successfully synced to Firebase Realtime Database." };
      } else {
        const errText = await res.text();
        return { success: false, message: `Firebase returned HTTP ${res.status}: ${errText}` };
      }
    } catch (err) {
      return { success: false, message: `Sync failed: ${err?.message || "Network error"}` };
    }
  }
  /**
   * Generic PATCH to RTDB
   */
  static async update(path2, data) {
    try {
      const url = this.getUrl(path2);
      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(5e3)
      });
      if (!res.ok && requiresRemoteAuthority(path2)) throw new Error(`Firebase update failed (HTTP ${res.status}).`);
    } catch (err) {
      if (requiresRemoteAuthority(path2)) throw err;
    }
    const updated = updatePathValue(localStore, path2, data);
    saveLocalStore();
    return updated;
  }
  /**
   * Generic DELETE from RTDB
   */
  static async delete(path2) {
    try {
      const url = this.getUrl(path2);
      const res = await fetch(url, {
        method: "DELETE",
        signal: AbortSignal.timeout(5e3)
      });
      if (requiresRemoteAuthority(path2) && !res.ok) throw new Error(`Firebase delete failed (HTTP ${res.status}).`);
      if (res.ok || !requiresRemoteAuthority(path2)) {
        deletePathValue(localStore, path2);
        saveLocalStore();
      }
      return res.ok;
    } catch (err) {
      if (requiresRemoteAuthority(path2)) throw err;
      deletePathValue(localStore, path2);
      saveLocalStore();
      return true;
    }
  }
  // ============================================
  // USER-SPECIFIC DATA ACCESS HELPERS
  // ============================================
  /**
   * Find user ID by email, mobile, or username
   */
  static async findUserIdByIdentifier(identifier) {
    const cleanId = identifier.trim().toLowerCase();
    const encoded = encodeKey(cleanId);
    const emailLookup = await this.get(`indices/emails/${encoded}`);
    if (emailLookup) return emailLookup;
    const mobileLookup = await this.get(`indices/mobiles/${encoded}`);
    if (mobileLookup) return mobileLookup;
    const usernameLookup = await this.get(`indices/usernames/${encoded}`);
    if (usernameLookup) return usernameLookup;
    const allUsers = await this.get("users");
    if (allUsers) {
      for (const [userId, record] of Object.entries(allUsers)) {
        if (record.profile?.email?.toLowerCase() === cleanId || record.profile?.mobile?.toLowerCase() === cleanId || record.profile?.username?.toLowerCase() === cleanId) {
          if (record.profile?.email) {
            await this.set(`indices/emails/${encodeKey(record.profile.email)}`, userId);
          }
          if (record.profile?.mobile) {
            await this.set(`indices/mobiles/${encodeKey(record.profile.mobile)}`, userId);
          }
          if (record.profile?.username) {
            await this.set(`indices/usernames/${encodeKey(record.profile.username)}`, userId);
          }
          return userId;
        }
      }
    }
    return null;
  }
  /**
   * Find user ID by specific mobile number
   */
  static async findUserIdByMobile(mobile) {
    const cleanMobile = mobile.replace(/\D/g, "").slice(0, 10);
    if (!cleanMobile) return null;
    const encoded = encodeKey(cleanMobile);
    const lookup = await this.get(`indices/mobiles/${encoded}`);
    if (lookup) return lookup;
    const allUsers = await this.get("users");
    if (allUsers) {
      for (const [userId, record] of Object.entries(allUsers)) {
        if (record.profile?.mobile === cleanMobile) {
          await this.set(`indices/mobiles/${encodeKey(cleanMobile)}`, userId);
          return userId;
        }
      }
    }
    return null;
  }
  /**
   * Check if email exists
   */
  static async emailExists(email) {
    const userId = await this.findUserIdByIdentifier(email);
    return userId !== null;
  }
  /**
   * Check if mobile number exists
   */
  static async mobileExists(mobile) {
    const userId = await this.findUserIdByMobile(mobile);
    return userId !== null;
  }
  /**
   * Check if username exists
   */
  static async usernameExists(username) {
    const userId = await this.findUserIdByIdentifier(username);
    return userId !== null;
  }
  /**
   * Register new user in RTDB:
   * users/{userId}/profile
   * users/{userId}/credentials
   * users/{userId}/cart
   * users/{userId}/wishlist
   * users/{userId}/orders
   * users/{userId}/downloads
   * users/{userId}/settings
   */
  static async createUserRecord(userId, profile, credentials) {
    const userRoot = `users/${userId}`;
    await this.set(`${userRoot}/profile`, profile);
    await this.set(`${userRoot}/credentials`, credentials);
    await this.set(`${userRoot}/settings`, {
      emailNotifications: true,
      orderAlerts: true,
      newsletter: false
    });
    await this.set(`indices/emails/${encodeKey(profile.email)}`, userId);
    await this.set(`indices/mobiles/${encodeKey(profile.mobile)}`, userId);
    await this.set(`indices/usernames/${encodeKey(profile.username)}`, userId);
    return true;
  }
  /**
   * Create a passwordless browser-backed guest customer record without credentials
   */
  static async createGuestUserRecord(userId, profile) {
    const userRoot = `users/${userId}`;
    await this.set(`${userRoot}/profile`, profile);
    await this.set(`${userRoot}/settings`, {
      emailNotifications: true,
      orderAlerts: true,
      newsletter: false
    });
    return true;
  }
  /**
   * Retrieve credentials strictly for authentication verification
   * NEVER sent to client
   */
  static async getUserCredentials(userId) {
    return await this.get(`users/${userId}/credentials`);
  }
  /**
   * Update password hash (e.g. after security code reset)
   */
  static async updatePasswordHash(userId, newPasswordHash) {
    const res = await this.update(`users/${userId}/credentials`, { passwordHash: newPasswordHash });
    return res !== null;
  }
  /**
   * Get user profile (SAFE, credentials stripped)
   */
  static async getUserProfile(userId) {
    return await this.get(`users/${userId}/profile`);
  }
  /**
   * Update user profile
   */
  static async updateUserProfile(userId, data) {
    return await this.update(`users/${userId}/profile`, data);
  }
  /**
   * User Cart Data
   */
  static async getUserCart(userId) {
    const data = await this.get(`users/${userId}/cart`);
    if (!data) return [];
    return Array.isArray(data) ? data : Object.values(data);
  }
  static async setUserCart(userId, items) {
    await this.set(`users/${userId}/cart`, items);
  }
  /**
   * User Wishlist Data
   */
  static async getUserWishlist(userId) {
    const data = await this.get(`users/${userId}/wishlist`);
    if (!data) return [];
    return Array.isArray(data) ? data : Object.values(data);
  }
  static async setUserWishlist(userId, items) {
    await this.set(`users/${userId}/wishlist`, items);
  }
  /**
   * User Orders Data
   */
  static async getUserOrders(userId) {
    const data = await this.get(`users/${userId}/orders`);
    if (!data) return [];
    const list = Array.isArray(data) ? data : Object.values(data);
    return list.sort((a, b) => new Date(b.date || b.createdAt || 0).getTime() - new Date(a.date || a.createdAt || 0).getTime());
  }
  static async getUserOrderById(userId, orderId) {
    const globalOrder = await this.getGlobalOrder(orderId);
    return globalOrder?.userId === userId ? globalOrder : null;
  }
  static async saveUserOrder(userId, order) {
    await this.setMultiple({ [`users/${userId}/orders/${order.id}`]: order, [`orders/${order.id}`]: order });
  }
  static async getGlobalOrder(orderIdOrTxnId) {
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(orderIdOrTxnId || "")) return null;
    const direct = await this.get(`orders/${orderIdOrTxnId}`);
    if (direct) return direct;
    const indexedOrderId = await this.get(`paymentTxnIndex/${orderIdOrTxnId}`);
    if (indexedOrderId && /^[A-Za-z0-9_-]{1,100}$/.test(indexedOrderId)) {
      const indexedOrder = await this.get(`orders/${indexedOrderId}`);
      if (indexedOrder?.sabpaisaClientTxnId === orderIdOrTxnId) return indexedOrder;
    }
    const allOrdersObj = await this.get("orders");
    if (allOrdersObj && typeof allOrdersObj === "object") {
      const allOrders = Object.values(allOrdersObj);
      const matched = allOrders.find(
        (o) => o && (o.id === orderIdOrTxnId || o.sabpaisaClientTxnId === orderIdOrTxnId || o.sabpaisaTxnId === orderIdOrTxnId || o.transactionId === orderIdOrTxnId || o.orderNumber === orderIdOrTxnId)
      );
      if (matched) return matched;
    }
    return null;
  }
  static async saveGlobalOrder(order) {
    const orderId = order.id || order.orderId;
    await this.setMultiple({
      [`orders/${orderId}`]: order,
      ...order.userId ? { [`users/${order.userId}/orders/${orderId}`]: order } : {},
      ...order.sabpaisaClientTxnId && /^[A-Za-z0-9_-]{1,100}$/.test(order.sabpaisaClientTxnId) ? { [`paymentTxnIndex/${order.sabpaisaClientTxnId}`]: orderId } : {}
    });
  }
  /** Atomically update mirrored records with one Firebase root PATCH. */
  static async setMultiple(records) {
    const entries = Object.entries(records);
    if (!entries.length || entries.some(([key]) => !key || key.startsWith("/") || key.endsWith("/") || key.includes(".."))) {
      throw new Error("Invalid Firebase multi-path update.");
    }
    try {
      const res = await fetch(this.getUrl(""), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(records),
        signal: AbortSignal.timeout(5e3)
      });
      if (!res.ok) throw new Error(`Firebase multi-path write failed (HTTP ${res.status}).`);
    } catch (error) {
      if (process.env.NODE_ENV === "production") throw error;
    }
    for (const [key, value] of entries) setPathValue(localStore, key, value);
    saveLocalStore();
  }
  /**
   * Global Purchase Access Records
   * purchases/{purchaseId} & users/{userId}/purchases/{purchaseId}
   */
  static async getPurchase(purchaseId) {
    return await this.get(`purchases/${purchaseId}`);
  }
  static async getUserPurchases(userId) {
    const data = await this.get(`users/${userId}/purchases`);
    if (!data) return [];
    return Array.isArray(data) ? data : Object.values(data);
  }
  static async savePurchase(userId, purchaseId, purchaseData) {
    await this.setMultiple({
      [`purchases/${purchaseId}`]: purchaseData,
      [`users/${userId}/purchases/${purchaseId}`]: purchaseData
    });
  }
  /**
   * Payment Events (Webhook Idempotency)
   * paymentEvents/{eventId}
   */
  static async getPaymentEvent(eventId) {
    return await this.get(`paymentEvents/${eventId}`);
  }
  static async savePaymentEvent(eventId, eventData) {
    await this.set(`paymentEvents/${eventId}`, eventData);
  }
  /**
   * Download Logs
   * downloadLogs/{downloadLogId}
   */
  static async saveDownloadLog(downloadLogId, logData) {
    await this.set(`downloadLogs/${downloadLogId}`, logData);
  }
  /**
   * User Downloads Data
   */
  static async getUserDownloads(userId) {
    const data = await this.get(`users/${userId}/downloads`);
    if (!data) return [];
    return Array.isArray(data) ? data : Object.values(data);
  }
  static async saveUserDownload(userId, downloadId, downloadItem) {
    await this.set(`users/${userId}/downloads/${downloadId}`, downloadItem);
  }
  /**
   * User Settings Data
   */
  static async getUserSettings(userId) {
    const data = await this.get(`users/${userId}/settings`);
    return data || { emailNotifications: true, orderAlerts: true, newsletter: false };
  }
  static async setUserSettings(userId, settings) {
    await this.set(`users/${userId}/settings`, settings);
  }
  /**
   * Delete test account for cleanup
   */
  static async deleteUserAccount(userId) {
    const profile = await this.getUserProfile(userId);
    if (profile) {
      if (profile.email) await this.delete(`indices/emails/${encodeKey(profile.email)}`);
      if (profile.username) await this.delete(`indices/usernames/${encodeKey(profile.username)}`);
    }
    await this.delete(`users/${userId}`);
  }
  // --- ADMIN & PRODUCTS / COUPONS / SETTINGS HELPERS ---
  static async getAllProducts() {
    const data = await this.get("products");
    if (!data) return [];
    return Array.isArray(data) ? data : Object.values(data);
  }
  static async getProductById(id) {
    return await this.get(`products/${id}`);
  }
  static async saveProduct(product) {
    await this.set(`products/${product.id}`, product);
  }
  static async deleteProduct(id) {
    await this.delete(`products/${id}`);
  }
  static async getAllCoupons() {
    const data = await this.get("coupons");
    if (!data) return [];
    return Array.isArray(data) ? data : Object.values(data);
  }
  static async saveCoupon(coupon) {
    await this.set(`coupons/${coupon.id}`, coupon);
  }
  static async deleteCoupon(id) {
    await this.delete(`coupons/${id}`);
  }
  static async getGlobalSettings() {
    const data = await this.get("settings");
    return data || {};
  }
  static async saveGlobalSettings(settings) {
    await this.set("settings", settings);
  }
  static async getAllGlobalOrders() {
    const data = await this.get("orders");
    if (!data) return [];
    const list = Array.isArray(data) ? data : Object.values(data);
    return list.sort((a, b) => new Date(b.date || b.createdAt || 0).getTime() - new Date(a.date || a.createdAt || 0).getTime());
  }
  static async getAllUsers() {
    const data = await this.get("users");
    if (!data) return [];
    const profiles = [];
    for (const [userId, userData] of Object.entries(data)) {
      if (userData && userData.profile) {
        profiles.push({ ...userData.profile, userId, settings: userData.settings });
      } else if (userData && userData.id) {
        profiles.push({ ...userData, userId });
      }
    }
    return profiles;
  }
  static async setUserProfile(userId, profile) {
    await this.set(`users/${userId}/profile`, profile);
  }
};

// server/auth.ts
import crypto from "crypto";
var AuthServiceServer = class {
  /**
   * Hash password securely with bcrypt (10 rounds)
   */
  static async hashPassword(password) {
    return await bcrypt.hash(password, 10);
  }
  /**
   * Verify password against hash
   */
  static async verifyPassword(password, hash) {
    try {
      return await bcrypt.compare(password, hash);
    } catch {
      return false;
    }
  }
  /**
   * Hash security code securely with bcrypt (10 rounds)
   */
  static async hashSecurityCode(securityCode) {
    return await bcrypt.hash(securityCode.trim(), 10);
  }
  /**
   * Verify security code against hash
   */
  static async verifySecurityCode(securityCode, hash) {
    try {
      return await bcrypt.compare(securityCode.trim(), hash);
    } catch {
      return false;
    }
  }
  /**
   * Create opaque server session
   */
  static async createOpaqueSession(userId, email, username, ip, userAgent, ttlMs = 7 * 24 * 60 * 60 * 1e3) {
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const now = Date.now();
    const sessionRecord = {
      userId,
      email,
      username,
      createdAt: new Date(now).toISOString(),
      expiresAt: now + ttlMs,
      ip: ip || "0.0.0.0",
      userAgent: userAgent || "unknown"
    };
    await FirebaseRtdb.set(`sessions/${tokenHash}`, sessionRecord);
    return rawToken;
  }
  /**
   * Verify opaque server session
   */
  static async verifyOpaqueSession(rawToken) {
    if (!rawToken) return null;
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const session = await FirebaseRtdb.get(`sessions/${tokenHash}`);
    if (!session || !session.expiresAt || Date.now() > session.expiresAt) {
      if (session) {
        await FirebaseRtdb.delete(`sessions/${tokenHash}`);
      }
      return null;
    }
    const profile = await FirebaseRtdb.getUserProfile(session.userId);
    if (!profile || profile.sessionValidAfter && new Date(session.createdAt).getTime() < Number(profile.sessionValidAfter)) return null;
    return {
      userId: session.userId,
      email: session.email,
      username: session.username
    };
  }
  /**
   * Destroy opaque server session
   */
  static async destroyOpaqueSession(rawToken) {
    if (!rawToken) return;
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    await FirebaseRtdb.delete(`sessions/${tokenHash}`);
  }
  /**
   * Register User Flow
   */
  static async register(data) {
    const { mobile, email, password, confirmPassword, name } = data;
    const cleanMobile = (mobile || "").toString().trim().replace(/\D/g, "");
    const mobileRegex = /^[6-9][0-9]{9}$/;
    if (!cleanMobile || cleanMobile.length !== 10 || !mobileRegex.test(cleanMobile)) {
      return {
        success: false,
        message: "Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9."
      };
    }
    if (!email || !email.includes("@") || !email.includes(".")) {
      return { success: false, message: "Please enter a valid email address." };
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!password || password.length < 6) {
      return { success: false, message: "Password must be at least 6 characters long." };
    }
    if (password !== confirmPassword) {
      return { success: false, message: "Passwords do not match." };
    }
    const existingMobileUser = await FirebaseRtdb.findUserIdByMobile(cleanMobile);
    if (existingMobileUser) {
      return {
        success: false,
        message: "This mobile number is already registered. Please log in instead."
      };
    }
    const existingEmailUser = await FirebaseRtdb.findUserIdByIdentifier(cleanEmail);
    if (existingEmailUser) {
      return {
        success: false,
        message: "This email address is already registered. Please log in instead."
      };
    }
    const displayName = name && name.trim().length >= 2 ? name.trim() : cleanEmail.split("@")[0];
    const cleanNameForId = displayName.replace(/[\s\W_]+/g, "").toLowerCase();
    const frontFour = cleanMobile.slice(0, 4);
    const baseUserId = `${cleanNameForId}${frontFour}`;
    let userId = baseUserId;
    const isCollision = await FirebaseRtdb.get(`users/${userId}`);
    if (isCollision) {
      const shortSuffix = crypto.randomBytes(2).toString("hex").toLowerCase();
      userId = `${baseUserId}_${shortSuffix}`;
    }
    const cleanUsername = cleanEmail.split("@")[0].replace(/[^a-zA-Z0-9_]/g, "") || `user${cleanMobile.slice(-4)}`;
    const passwordHash = await this.hashPassword(password);
    const now = /* @__PURE__ */ new Date();
    const profile = {
      id: userId,
      name: displayName,
      email: cleanEmail,
      mobile: cleanMobile,
      username: cleanUsername,
      role: "customer",
      avatar: `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(cleanEmail)}`,
      joinedDate: now.toISOString().split("T")[0],
      createdAt: now.toISOString(),
      country: "India"
    };
    const credentials = {
      passwordHash
    };
    await FirebaseRtdb.createUserRecord(userId, profile, credentials);
    return {
      success: true,
      message: "Account created successfully.",
      user: profile
    };
  }
  /**
   * Login Flow
   */
  static async login(identifier, password) {
    const genericError = "Invalid login credentials.";
    if (!identifier || !password) {
      return { success: false, message: genericError };
    }
    const cleanIdentifier = identifier.trim().toLowerCase();
    const userId = await FirebaseRtdb.findUserIdByIdentifier(cleanIdentifier);
    if (!userId) {
      return { success: false, message: genericError };
    }
    const credentials = await FirebaseRtdb.getUserCredentials(userId);
    if (!credentials || !credentials.passwordHash) {
      return { success: false, message: genericError };
    }
    const isValid = await this.verifyPassword(password, credentials.passwordHash);
    if (!isValid) {
      return { success: false, message: genericError };
    }
    const profile = await FirebaseRtdb.getUserProfile(userId);
    if (!profile) {
      return { success: false, message: genericError };
    }
    return {
      success: true,
      message: "Login successful.",
      user: profile
    };
  }
  static async resetPasswordWithEmailAndMobile(data) {
    const genericError = "The email and mobile number could not be verified.";
    const { email, mobile, newPassword, confirmNewPassword } = data;
    if (!email || !mobile || !newPassword) {
      return { success: false, message: genericError };
    }
    const cleanMobile = String(mobile).trim().replace(/\D/g, "");
    const cleanEmail = String(email).trim().toLowerCase();
    if (!/^[6-9][0-9]{9}$/.test(cleanMobile) || !cleanEmail.includes("@")) {
      return { success: false, message: genericError };
    }
    if (newPassword.length < 6) {
      return { success: false, message: "New password must be at least 6 characters long." };
    }
    if (newPassword !== confirmNewPassword) {
      return { success: false, message: "New passwords do not match." };
    }
    const userId = await FirebaseRtdb.findUserIdByIdentifier(cleanEmail);
    if (!userId) {
      return { success: false, message: genericError };
    }
    const profile = await FirebaseRtdb.getUserProfile(userId);
    if (!profile || !profile.mobile || String(profile.email || "").trim().toLowerCase() !== cleanEmail) {
      return { success: false, message: genericError };
    }
    if (profile.mobile.replace(/\D/g, "") !== cleanMobile) {
      return { success: false, message: genericError };
    }
    const newPasswordHash = await this.hashPassword(newPassword);
    await FirebaseRtdb.updatePasswordHash(userId, newPasswordHash);
    await FirebaseRtdb.updateUserProfile(userId, { sessionValidAfter: Date.now() });
    return {
      success: true,
      message: "Password reset successfully. You can now log in with your new password."
    };
  }
  /**
   * Create or update a passwordless guest customer profile for direct checkout
   */
  static async createOrUpdateGuestCustomer(data) {
    const cleanMobile = (data.mobile || "").toString().trim().replace(/\D/g, "").slice(-10);
    if (!/^[6-9][0-9]{9}$/.test(cleanMobile)) {
      return {
        success: false,
        message: "Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9."
      };
    }
    const cleanEmail = (data.email || "").trim().toLowerCase();
    if (!cleanEmail || cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { success: false, message: "Please enter a valid email address." };
    }
    const cleanName = (data.name || "").trim().slice(0, 100);
    if (cleanName.length < 2) {
      return { success: false, message: "Please enter your full name (at least 2 characters)." };
    }
    const indexedUserId = await FirebaseRtdb.findUserIdByIdentifier(cleanEmail);
    if (indexedUserId) {
      const existingProfile = await FirebaseRtdb.getUserProfile(indexedUserId);
      if (existingProfile?.role === "admin") {
        return {
          success: false,
          message: "This email address is reserved for store administration. Please use your customer email."
        };
      }
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    if (data.existingUserId) {
      const currentProfile = await FirebaseRtdb.getUserProfile(data.existingUserId);
      if (currentProfile && currentProfile.role !== "admin" && currentProfile.isGuest) {
        const updatedFields = {
          name: cleanName,
          email: cleanEmail,
          mobile: cleanMobile,
          updatedAt: nowIso
        };
        await FirebaseRtdb.updateUserProfile(data.existingUserId, updatedFields);
        return {
          success: true,
          message: "Customer details updated for checkout.",
          user: { ...currentProfile, ...updatedFields }
        };
      }
    }
    const cleanNameForId = cleanName.replace(/[\s\W_]+/g, "").toLowerCase().slice(0, 16) || "buyer";
    const frontFour = cleanMobile.slice(0, 4);
    const suffix = crypto.randomBytes(6).toString("hex");
    const userId = `guest_${cleanNameForId}_${frontFour}_${suffix}`;
    const cleanUsername = cleanEmail.split("@")[0].replace(/[^a-zA-Z0-9_]/g, "") || `guest${cleanMobile.slice(-4)}`;
    const profile = {
      id: userId,
      name: cleanName,
      email: cleanEmail,
      mobile: cleanMobile,
      username: cleanUsername,
      role: "customer",
      isGuest: true,
      avatar: `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(cleanEmail)}`,
      joinedDate: nowIso.split("T")[0],
      createdAt: nowIso,
      country: "India"
    };
    await FirebaseRtdb.createGuestUserRecord(userId, profile);
    return {
      success: true,
      message: "Guest checkout profile created.",
      user: profile
    };
  }
};

// server/audit.ts
var SENSITIVE_KEY_PATTERNS = [
  "password",
  "passwordhash",
  "confirmpassword",
  "cardnumber",
  "cardcvc",
  "cvv",
  "secret",
  "token",
  "authorization",
  "jwt",
  "signature",
  "apikey",
  "privatekey",
  "bearer",
  "cookie",
  "authheader",
  "adminkey"
];
function sanitizeMetadata(data) {
  if (data === null || data === void 0) return data;
  if (typeof data !== "object") return data;
  if (Array.isArray(data)) {
    return data.map((item) => sanitizeMetadata(item));
  }
  const sanitized = {};
  for (const [key, val] of Object.entries(data)) {
    const lowerKey = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    const isSensitive = SENSITIVE_KEY_PATTERNS.some((pattern) => lowerKey.includes(pattern));
    if (isSensitive) {
      sanitized[key] = "[REDACTED_SENSITIVE_DATA]";
    } else if (typeof val === "object" && val !== null) {
      sanitized[key] = sanitizeMetadata(val);
    } else {
      sanitized[key] = val;
    }
  }
  return sanitized;
}
function generateRequestId() {
  const randHex = Math.random().toString(16).substring(2, 8).toUpperCase();
  const timeHex = Date.now().toString(36).toUpperCase();
  return `REQ-${timeHex}-${randHex}`;
}
var AuditLogger = class {
  static async log(entry) {
    const logId = `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const timestamp = (/* @__PURE__ */ new Date()).toISOString();
    const fullEntry = {
      logId,
      timestamp,
      userId: entry.userId || "anonymous",
      sessionId: entry.sessionId || "session_default",
      eventType: entry.eventType,
      eventStatus: entry.eventStatus,
      orderId: entry.orderId || null,
      productId: entry.productId || null,
      paymentId: entry.paymentId || null,
      requestId: entry.requestId || generateRequestId(),
      source: entry.source || "SERVER",
      errorCode: entry.errorCode || null,
      errorMessageSafe: entry.errorMessageSafe || null,
      metadata: sanitizeMetadata(entry.metadata || {}),
      ip: entry.ip || "0.0.0.0",
      userAgent: entry.userAgent || "system"
    };
    await FirebaseRtdb.set(`auditLogs/${logId}`, fullEntry);
    if (fullEntry.orderId) {
      await FirebaseRtdb.set(`orderAuditIndex/${fullEntry.orderId}/${logId}`, fullEntry);
    }
    if (fullEntry.userId && fullEntry.userId !== "anonymous") {
      const activityId = `act_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const userActivity = {
        activityId,
        eventType: fullEntry.eventType,
        eventStatus: fullEntry.eventStatus,
        orderId: fullEntry.orderId,
        productId: fullEntry.productId,
        requestId: fullEntry.requestId,
        timestamp: fullEntry.timestamp,
        description: `${fullEntry.eventType.replace(/_/g, " ")} (${fullEntry.eventStatus})`
      };
      await FirebaseRtdb.set(`users/${fullEntry.userId}/activity/${activityId}`, userActivity);
    }
    return fullEntry;
  }
  static async getLogsForOrder(orderId) {
    const data = await FirebaseRtdb.get(`orderAuditIndex/${orderId}`);
    if (!data) {
      const all = await FirebaseRtdb.get("auditLogs");
      if (!all) return [];
      return Object.values(all).filter((l) => l.orderId === orderId).sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    }
    return Object.values(data).sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }
  static async getAllLogs(limit = 100) {
    const data = await FirebaseRtdb.get("auditLogs");
    if (!data) return [];
    const list = Object.values(data);
    return list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, limit);
  }
};

// server/secureFiles.ts
import crypto2 from "crypto";
import { Readable } from "node:stream";
import { File as MegaFile } from "megajs";
var downloadTokens = /* @__PURE__ */ new Map();
var SecureFileManager = class {
  /**
   * Generates a short-lived (15 minute) single-use download token
   */
  static async generateToken(params) {
    const tokenId = `DL-TOK-${crypto2.randomBytes(24).toString("base64url")}`;
    const expiresAt = Date.now() + 15 * 60 * 1e3;
    const reqId = params.requestId || generateRequestId();
    const data = {
      tokenId,
      userId: params.userId,
      productId: params.productId,
      productTitle: params.productTitle,
      orderId: params.orderId,
      purchaseId: params.purchaseId,
      expiresAt,
      used: false,
      requestId: reqId,
      ip: params.ip,
      userAgent: params.userAgent
    };
    downloadTokens.set(tokenId, data);
    await FirebaseRtdb.set(`downloadTokens/${tokenId}`, data);
    return {
      token: tokenId,
      expiresAt,
      downloadUrl: `/api/downloads/stream?token=${tokenId}`
    };
  }
  /**
   * Validates and consumes token, returning token data or error message
   */
  static async validateAndConsumeToken(tokenId) {
    let data = downloadTokens.get(tokenId);
    if (!data) {
      const remoteData = await FirebaseRtdb.get(`downloadTokens/${tokenId}`);
      if (remoteData) {
        data = remoteData;
        downloadTokens.set(tokenId, data);
      }
    }
    if (!data) {
      return { valid: false, error: "Invalid or expired download token." };
    }
    if (Date.now() > data.expiresAt) {
      return { valid: false, error: "Download link has expired. Please request a new download link." };
    }
    if (data.used) {
      return { valid: false, error: "This download link has already been used. Please request a fresh download link." };
    }
    data.used = true;
    downloadTokens.set(tokenId, data);
    await FirebaseRtdb.set(`downloadTokens/${tokenId}`, data);
    return { valid: true, tokenData: data };
  }
  static getProductDownloadEnvironmentKey(productId) {
    const normalizedId = productId.replace(/[^a-zA-Z0-9]/g, "_").toUpperCase();
    return `PRODUCT_DOWNLOAD_URL_${normalizedId}`;
  }
  static isMegaFileUrl(sourceUrl) {
    return (sourceUrl.hostname === "mega.nz" || sourceUrl.hostname === "mega.co.nz") && sourceUrl.pathname.startsWith("/file/");
  }
  static async verifyZipStream(source) {
    const iterator = source[Symbol.asyncIterator]();
    const chunks = [];
    let bytesRead = 0;
    while (bytesRead < 4) {
      const result = await iterator.next();
      if (result.done) break;
      const chunk = Buffer.isBuffer(result.value) ? result.value : Buffer.from(result.value);
      chunks.push(chunk);
      bytesRead += chunk.length;
    }
    const initialBytes = Buffer.concat(chunks);
    const validSignature = initialBytes.length >= 4 && initialBytes[0] === 80 && initialBytes[1] === 75 && (initialBytes[2] === 3 && initialBytes[3] === 4 || initialBytes[2] === 5 && initialBytes[3] === 6 || initialBytes[2] === 7 && initialBytes[3] === 8);
    if (!validSignature) {
      source.destroy();
      throw new Error("Configured download source is not a valid ZIP file.");
    }
    async function* replay() {
      try {
        yield initialBytes;
        while (true) {
          const result = await iterator.next();
          if (result.done) return;
          yield Buffer.isBuffer(result.value) ? result.value : Buffer.from(result.value);
        }
      } finally {
        await iterator.return?.();
      }
    }
    return Readable.from(replay());
  }
  /**
   * Opens and verifies a server-only HTTPS ZIP source. MEGA shared-file URLs
   * are decrypted on the server; no source URL is returned to the browser.
   */
  static async openProductFile(productId) {
    const environmentKey = this.getProductDownloadEnvironmentKey(productId);
    const configuredUrl = process.env[environmentKey] || process.env.PRODUCT_DOWNLOAD_URL;
    if (!configuredUrl) {
      throw new Error(`Download source is not configured. Set ${environmentKey} in Vercel.`);
    }
    let sourceUrl;
    try {
      sourceUrl = new URL(configuredUrl);
    } catch {
      throw new Error(`${environmentKey} must contain a valid HTTPS URL.`);
    }
    if (sourceUrl.protocol !== "https:") {
      throw new Error(`${environmentKey} must use HTTPS.`);
    }
    if (sourceUrl.hostname === "mega.nz" || sourceUrl.hostname === "mega.co.nz") {
      if (!this.isMegaFileUrl(sourceUrl) || !sourceUrl.hash) {
        throw new Error(`${environmentKey} must contain a complete MEGA file link, including its key.`);
      }
      const megaFile = MegaFile.fromURL(configuredUrl);
      if (megaFile.directory) {
        throw new Error(`${environmentKey} must point to a MEGA file, not a folder.`);
      }
      await megaFile.loadAttributes();
      const contentLength2 = megaFile.size;
      if (!Number.isSafeInteger(contentLength2) || contentLength2 <= 0) {
        throw new Error("Configured MEGA file has an invalid size.");
      }
      return {
        stream: await this.verifyZipStream(megaFile.download({})),
        contentLength: contentLength2
      };
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3e4);
    let upstream;
    try {
      upstream = await fetch(sourceUrl, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }
    if (!upstream.ok || !upstream.body) {
      throw new Error(`Configured download source returned HTTP ${upstream.status}.`);
    }
    const contentLengthHeader = upstream.headers.get("content-length");
    const contentLength = !upstream.headers.has("content-encoding") && contentLengthHeader && /^\d+$/.test(contentLengthHeader) ? Number(contentLengthHeader) : void 0;
    return {
      stream: await this.verifyZipStream(Readable.fromWeb(upstream.body)),
      contentLength
    };
  }
  /**
   * Proxies the configured ZIP through the authenticated API response.
   */
  static streamProductFileToResponse(source, filename, res) {
    const safeFilename = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const headers = {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${safeFilename}"`,
      "Cache-Control": "private, no-store, no-cache, must-revalidate",
      "Pragma": "no-cache",
      "Expires": "0",
      "X-Content-Type-Options": "nosniff"
    };
    if (Number.isSafeInteger(source.contentLength) && source.contentLength > 0) {
      headers["Content-Length"] = String(source.contentLength);
    }
    res.writeHead(200, headers);
    source.stream.on("error", (error) => res.destroy(error));
    source.stream.pipe(res);
  }
};

// src/data/products.ts
var CATEGORIES = [
  {
    id: "templates",
    slug: "templates",
    name: "Website Templates",
    shortName: "Templates",
    description: "Modern, responsive website & landing page templates for creators, freelancers, and digital stores.",
    iconName: "Layout",
    productCount: 6,
    featuredTags: ["Bio Link", "Digital Store", "HTML/CSS/JS", "Responsive"],
    color: "from-blue-500 to-indigo-600",
    bgLight: "bg-blue-50 text-blue-700"
  },
  {
    id: "commerce-templates",
    slug: "commerce-templates",
    parentSlug: "templates",
    name: "Commerce Templates",
    shortName: "Commerce",
    description: "Storefronts and digital shops for creators and retailers.",
    iconName: "Code2",
    productCount: 2,
    featuredTags: [],
    color: "from-blue-500 to-indigo-600",
    bgLight: "bg-blue-50 text-blue-700"
  },
  {
    id: "saas-finance-templates",
    slug: "saas-finance-templates",
    parentSlug: "templates",
    name: "SaaS & Finance Templates",
    shortName: "SaaS & Finance",
    description: "Interfaces for software-as-a-service and financial products.",
    iconName: "Code2",
    productCount: 2,
    featuredTags: [],
    color: "from-blue-500 to-indigo-600",
    bgLight: "bg-blue-50 text-blue-700"
  },
  {
    id: "education-templates",
    slug: "education-templates",
    parentSlug: "templates",
    name: "Education Templates",
    shortName: "Education",
    description: "Online course and learning-management interfaces.",
    iconName: "Code2",
    productCount: 1,
    featuredTags: [],
    color: "from-blue-500 to-indigo-600",
    bgLight: "bg-blue-50 text-blue-700"
  },
  {
    id: "marketplace-templates",
    slug: "marketplace-templates",
    parentSlug: "templates",
    name: "Marketplace Templates",
    shortName: "Marketplace",
    description: "Service listings and buyer and seller interfaces.",
    iconName: "Code2",
    productCount: 1,
    featuredTags: [],
    color: "from-blue-500 to-indigo-600",
    bgLight: "bg-blue-50 text-blue-700"
  },
  {
    id: "scripts",
    slug: "scripts",
    name: "Scripts & Tools",
    shortName: "Scripts",
    description: "Automation scripts, web utilities, and developer tools.",
    iconName: "Code",
    productCount: 0,
    featuredTags: ["Automation", "Tools", "NodeJS", "Python"],
    color: "from-emerald-500 to-teal-600",
    bgLight: "bg-emerald-50 text-emerald-700"
  }
];
var linknestCover = "/product-images/linknest-pro.jpg";
var neuraAiCover = "/product-images/neura-ai.png";
var finoraCover = "/product-images/finora.png";
var learnifyCover = "/product-images/learnify.png";
var veloraCover = "/product-images/velora.png";
var workhubCover = "/product-images/workhub.png";
var PRODUCTS = [
  {
    id: "linknest-pro",
    slug: "linknest-pro",
    title: "LinkNest Pro \u2014 Bio Link & Digital Store",
    shortDescription: "Create your own professional bio link page and showcase your digital products, social links, WhatsApp, email and payment links \u2014 all in one place.",
    description: "LinkNest Pro is a modern, responsive personal bio and digital-store website template designed for creators, freelancers, developers, influencers and small businesses.\n\nTurn one simple link into your own professional online profile where visitors can:\n\n\u{1F464} View your profile & bio\n\u{1F517} Access all your important links\n\u{1F4F1} Connect through WhatsApp\n\u{1F4E7} Contact you by email\n\u{1F310} Visit your website and social profiles\n\u{1F6CD}\uFE0F Browse your digital products\n\u{1F4B0} See product prices\n\u{1F525} Click Buy Now and continue to your payment/checkout page\n\nNo monthly subscription. No framework required. Just customize, deploy and use.",
    category: "commerce-templates",
    categoryLabel: "Commerce Templates",
    productType: "DOWNLOAD",
    price: 550,
    originalPrice: 999,
    rating: 4.9,
    reviewCount: 42,
    image: linknestCover,
    gallery: [
      linknestCover
    ],
    technologyStack: "HTML, CSS and JavaScript",
    packageNote: "The displayed 6.7 KB refers to the compressed ZIP. The download contains the complete editable HTML, CSS and JavaScript for the creator page, an SVG favicon, and setup and deployment guides. The \u20B9550 price covers the responsive profile and store layout, product cards, checkout-link setup, social and contact buttons, and light and dark themes. Edit the files and deploy them to Vercel, Netlify or GitHub Pages without a build step. Connect your own domain or use the hosted page as your Instagram bio link.",
    fileFormat: "HTML, CSS, JS (ZIP Archive)",
    fileSize: "6.7 KB",
    downloadUrl: "/downloads/linknest-pro-template.zip",
    previewUrl: "/demos/linknest-pro/",
    version: "",
    features: [
      "Responsive Mobile & Desktop Layout",
      "Personal Profile & Bio Showcase",
      "Digital Product Cards with Pricing",
      "Direct Buy Now / Payment Link Support",
      "WhatsApp & Email Direct Action Buttons",
      "Social Media Links Integration",
      "Dark & Light Mode Theme Switcher",
      "SEO-Optimized Meta & OpenGraph Tags",
      "Zero Frameworks / Pure Vanilla JS & CSS"
    ],
    whatsIncluded: [
      "Complete HTML/CSS/JS source code",
      "Responsive mobile & desktop design",
      "Digital product showcase",
      "Product pricing section",
      "Buy Now / payment-link support",
      "Social media links",
      "WhatsApp & Email buttons",
      "Dark/Light mode",
      "SEO-ready metadata",
      "Favicon",
      "Free deployment guide",
      "Product & payment setup guide",
      "Customization guide",
      "Setup and customization guide"
    ],
    requirements: [
      "Any modern web browser (Chrome, Safari, Firefox, Edge)",
      "Basic text editor (VS Code, Notepad++, or Sublime Text) for editing links and text",
      "Free web hosting (Vercel, Netlify, GitHub Pages, or Cloudflare Pages)"
    ],
    faqs: [
      {
        question: "Do I need a monthly subscription to use LinkNest Pro?",
        answer: "No! There are zero monthly fees or hidden charges. You purchase once and get full lifetime usage rights and source code."
      },
      {
        question: "How do customers buy my products?",
        answer: "You can link each product item to your preferred SabPaisa payment link, UPI payment link, or checkout URL directly via simple link URLs."
      },
      {
        question: "Can I host it on my own custom domain?",
        answer: "Yes! You can host LinkNest Pro on any custom domain or sub-domain with free hosting platforms like Vercel, Netlify, or GitHub Pages."
      },
      {
        question: "What happens if I lose my download link?",
        answer: "No worries! You can access all your purchased products anytime from your browser-stored customer dashboard on FFDigital as well as via your delivery email."
      },
      {
        question: "Do I need to know coding to use this template?",
        answer: "Basic knowledge of HTML/CSS is helpful if you want to make deep customizations, but for simply changing links, text, and images, you just need a basic text editor. We provide a step-by-step guide to help you."
      },
      {
        question: "Is the template SEO friendly?",
        answer: "Yes, LinkNest Pro is built with clean HTML5 semantic structure and includes pre-configured meta tags for SEO and social media (OpenGraph) sharing."
      },
      {
        question: "Is there a refund policy?",
        answer: "As this is a digital downloadable product, we generally do not offer refunds once the file has been accessed. However, if you face any technical issues with the source code, our support team is here to help."
      }
    ],
    status: "active",
    tags: ["Bio Link", "Digital Store", "Landing Page", "Website Template", "HTML/CSS/JS", "Creator Portfolio", "Link in Bio"],
    isFeatured: true,
    isNew: true,
    releasedAt: "2026-09-20",
    updatedAt: "2026-09-21"
  },
  {
    id: "neura-ai",
    slug: "neura-ai",
    title: "NeuraAI \u2014 Premium AI SaaS Template",
    shortDescription: "A premium, modern AI SaaS website template designed for AI startups, automation platforms, productivity tools, and next-generation software products.",
    description: "NeuraAI \u2014 Premium AI SaaS Website is a professionally designed, modern website template built for AI startups, SaaS companies, automation platforms, AI tools, and technology products.\n\nIt combines a sophisticated visual system with clear product storytelling, feature sections, pricing layouts, integrations, testimonials, FAQs, and conversion-focused call-to-action sections.\n\nThe template is designed to help you launch a professional AI/SaaS website quickly while keeping the codebase clean, responsive, customizable, and deployment-ready.\n\nWhether you're launching an AI writing tool, automation platform, productivity application, analytics product, or another SaaS product, NeuraAI provides a strong foundation that can be customized to your brand.",
    category: "saas-finance-templates",
    categoryLabel: "SaaS & Finance Templates",
    productType: "DOWNLOAD",
    price: 750,
    originalPrice: 1500,
    rating: 5,
    reviewCount: 18,
    image: neuraAiCover,
    gallery: [
      neuraAiCover
    ],
    technologyStack: "TypeScript, React, Vite and Tailwind CSS",
    fileFormat: "React/Vite-ready (ZIP Archive)",
    fileSize: "1.2 MB",
    downloadUrl: "/downloads/neura-ai-template.zip",
    previewUrl: "/demos/neura-ai/",
    version: "1.0.0",
    features: [
      "\u{1F916} AI SaaS Design: Modern interface specifically designed for AI and SaaS products.",
      "\u{1F319} Dark Modern UI: Premium dark-first visual system with subtle gradients, borders, and modern typography.",
      "\u26A1 SaaS Product Sections: Professionally structured sections for AI features, use cases, pricing, and integrations.",
      "\u{1F4CA} Dashboard Preview: Realistic dashboard-style interface with analytics, AI workspace, and metrics.",
      "\u{1F4B3} Pricing Section: Ready-made monthly/yearly pricing structure for Free, Pro, Business, and Enterprise.",
      "\u{1F4F1} Fully Responsive: Optimized layout for desktop, laptop, tablet, and mobile browsers."
    ],
    whatsIncluded: [
      "React & Vite-ready source structure",
      "CSS/Tailwind styling layout config",
      "Reusable premium UI components",
      "Responsive dashboard preview mockups",
      "Feature icons & SVG assets",
      "Demo content and configuration",
      "Full deployment & customization guides"
    ],
    requirements: [
      "Modern desktop or laptop",
      "Node.js 18+ and npm 9+",
      "VS Code or another code editor",
      "Modern web browser (Chrome, Edge, Firefox, Safari)"
    ],
    faqs: [
      {
        question: "What is NeuraAI?",
        answer: "NeuraAI is a premium AI SaaS website template designed for AI startups, SaaS businesses, automation tools, productivity platforms, and technology products."
      },
      {
        question: "Is this a complete website template?",
        answer: "Yes. The package contains the editable website source files and required frontend assets."
      },
      {
        question: "Can I change the brand name?",
        answer: "Yes. You can replace the NeuraAI branding with your own company, product, or startup name."
      },
      {
        question: "Can I change the colors and design?",
        answer: "Yes. The styling is customizable, allowing you to modify colors, typography, spacing, content, and other visual elements."
      },
      {
        question: "Is it mobile responsive?",
        answer: "Yes. The website is designed to adapt to desktop, tablet, and mobile screen sizes."
      },
      {
        question: "Can I deploy it on Vercel?",
        answer: "Yes. The project is designed to be compatible with Vercel deployment."
      },
      {
        question: "Can I use it for my SaaS business?",
        answer: "Yes. You can customize the template for your own SaaS, AI, software, automation, or technology project. The original package may not be redistributed or resold as a competing product."
      },
      {
        question: "Does it include a real AI backend?",
        answer: "No. NeuraAI is a frontend website template. AI APIs, authentication, databases, subscriptions, and other backend services need to be connected separately if required."
      },
      {
        question: "Does it include a real payment gateway?",
        answer: "No. The template provides the frontend pricing/checkout presentation. A real payment provider must be integrated separately."
      },
      {
        question: "Can I connect my own API?",
        answer: "Yes. The frontend structure can be connected to your own API, backend, database, AI provider, authentication system, or other services."
      },
      {
        question: "Do I need coding knowledge?",
        answer: "Basic web-development knowledge is recommended for advanced customization. The included documentation can help with setup and deployment."
      },
      {
        question: "Are the included images and content real?",
        answer: "Demo content is fictional and intended for showcasing the template. Replace it with your own content and assets you have permission to use before publishing."
      },
      {
        question: "Can I sell this template again?",
        answer: "No. You may customize the purchased template for your own project, but you should not redistribute, resell, or repackage the original source files as another competing template."
      },
      {
        question: "Is technical support included?",
        answer: "Product-specific support can be provided according to the support terms listed on the product page."
      },
      {
        question: "Is a refund available?",
        answer: "Digital-product refund eligibility is subject to the store's published Refund & Cancellation Policy and applicable payment-provider/legal requirements."
      }
    ],
    status: "active",
    tags: ["AI SaaS", "Website Template", "React", "Tailwind CSS", "Dark Mode", "Product Dashboard", "SaaS Landing Page"],
    isFeatured: true,
    isNew: true,
    releasedAt: "2026-09-22",
    updatedAt: "2026-09-22"
  },
  {
    id: "finora",
    slug: "finora",
    title: "Finora \u2014 Premium Fintech Template",
    shortDescription: "Build a professional fintech presence with Finora \u2014 a modern responsive website template for digital banking, payments, investment platforms, financial SaaS, wallets and finance applications.",
    description: "Finora is a professional fintech website template created for modern financial technology businesses that need a trustworthy, premium, and conversion-focused online presence.\n\nThe design combines a clean financial interface with modern dashboards, analytics, payment-focused sections, investment visuals, pricing layouts, feature showcases, and responsive components.\n\nWhether you are launching a fintech startup, digital banking platform, digital wallet, or a financial SaaS, Finora provides a high-quality frontend starting point that saves dozens of hours of design and development time.",
    category: "saas-finance-templates",
    categoryLabel: "SaaS & Finance Templates",
    productType: "DOWNLOAD",
    price: 1100,
    originalPrice: 1999,
    rating: 4.9,
    reviewCount: 34,
    image: finoraCover,
    gallery: [
      finoraCover
    ],
    technologyStack: "JavaScript (JSX), React, Vite and Tailwind CSS",
    fileFormat: "React/Vite-ready (ZIP Archive)",
    fileSize: "1.4 MB",
    downloadUrl: "/downloads/finora-template.zip",
    previewUrl: "/demos/finora/",
    version: "1.0.0",
    features: [
      "\u{1F4B3} Fintech-Focused Design: Designed specifically around modern financial technology products and services.",
      "\u{1F4CA} Financial Dashboard: Professional dashboard layouts for displaying balances, transactions, and account activity.",
      "\u{1F4C8} Analytics & Charts: Visual sections suitable for financial analytics, trends, and business metrics.",
      "\u{1F4B0} Payment UI: Modern interfaces for presenting transfers, payments, balances, and payment-related workflows.",
      "\u{1F510} Authentication Pages: Ready-made professional screens for Login and Sign Up screens.",
      "\u{1F4F1} Fully Responsive: Mobile-first optimized layouts for desktop, tablet, and mobile browsers.",
      "\u{1F319} Dark & Light Mode: Premium visual modes to match different user preferences."
    ],
    whatsIncluded: [
      "Complete React & Vite website structure",
      "JavaScript responsive source files",
      "Sleek Tailwind & CSS theme config",
      "Reusable premium UI components",
      "Pricing layout sections for subscription SaaS",
      "FAQ, Testimonials, and Contact form layouts",
      "Custom Fintech SVG icons and illustration elements",
      "Detailed customization & deployment guidance"
    ],
    requirements: [
      "Modern Windows, macOS, or Linux computer",
      "Node.js 18+ and npm 9+",
      "Git installed (recommended)",
      "VS Code or another modern text editor",
      "Modern web browser (Chrome, Edge, Firefox, Safari)"
    ],
    faqs: [
      {
        question: "What is Finora?",
        answer: "Finora is a premium fintech website template designed for financial technology startups, digital banking products, payment platforms, investment applications, and financial SaaS businesses."
      },
      {
        question: "Is Finora a complete banking application?",
        answer: "No. Finora is a frontend website/template. Banking APIs, payment processing, authentication infrastructure, KYC, financial data providers, and backend services must be integrated separately."
      },
      {
        question: "Can I customize the brand name?",
        answer: "Yes. You can replace the Finora branding, logo, colors, text, images, pricing and other content with your own brand."
      },
      {
        question: "Can I connect my own API?",
        answer: "Yes. The frontend structure can be connected to your own backend APIs, payment services, financial-data providers, authentication system, or database."
      },
      {
        question: "Is payment processing included?",
        answer: "No. The template provides payment/transaction-related UI. A real payment gateway or financial API must be integrated separately."
      },
      {
        question: "Is it responsive?",
        answer: "Yes. The design is intended to work across desktop, tablet and mobile screen sizes."
      },
      {
        question: "Can I deploy it on Vercel?",
        answer: "Yes. The project can be configured and deployed through a standard GitHub + Vercel workflow."
      },
      {
        question: "Can I use Finora for a fintech SaaS?",
        answer: "Yes. The UI can be customized for fintech SaaS, payment platforms, finance management tools, investment products and similar applications."
      },
      {
        question: "Does Finora include a real financial backend?",
        answer: "No. It is a website template. Real financial operations require your own secure backend and appropriate third-party services."
      },
      {
        question: "Can I change the colors and layout?",
        answer: "Yes. The components, styling and visual system can be customized according to your brand."
      },
      {
        question: "Is the financial data real?",
        answer: "No. Any financial figures or transaction information included in the template are demonstration content only."
      },
      {
        question: "Can I resell the template?",
        answer: "The source package may be customized for your own project, but it should not be redistributed or resold as a competing template."
      }
    ],
    status: "active",
    tags: ["Fintech", "Fintech SaaS", "Digital Banking", "Payment Gateway", "Landing Page", "React Template", "Tailwind CSS"],
    isFeatured: true,
    isNew: true,
    releasedAt: "2026-09-22",
    updatedAt: "2026-09-22"
  },
  {
    id: "learnify",
    slug: "learnify",
    title: "Learnify \u2014 Premium LMS Template",
    shortDescription: "Build a professional e-learning experience with Learnify \u2014 a modern responsive website template for online courses, instructors, academies, coaching businesses and digital education platforms.",
    description: "Learnify is a premium online education and Learning Management System (LMS) website template designed to create a professional learning experience for students, instructors, and education businesses.\n\nThe template provides a complete visual foundation for showcasing courses, instructors, learning paths, student progress, lessons, quizzes, certificates, pricing plans, and educational content.\n\nWhether you are launching an online academy, code camp, corporate training portal, or a coaching website, Learnify gives you a clean modern starting point with modular, reusable layouts.",
    category: "education-templates",
    categoryLabel: "Education Templates",
    productType: "DOWNLOAD",
    price: 1400,
    originalPrice: 2499,
    rating: 4.9,
    reviewCount: 26,
    image: learnifyCover,
    gallery: [
      learnifyCover
    ],
    technologyStack: "TypeScript, React, Vite and Tailwind CSS",
    fileFormat: "React/Vite-ready (ZIP Archive)",
    fileSize: "1.6 MB",
    downloadUrl: "/downloads/learnify-template.zip",
    previewUrl: "/demos/learnify/",
    version: "1.0.0",
    features: [
      "\u{1F393} Complete E-Learning Design: A professional education-focused interface designed around online courses.",
      "\u{1F4DA} Course Catalog: Showcase courses with categories, instructors, ratings, pricing, and difficulty levels.",
      "\u{1F50E} Course Search & Filters: Allow students to discover courses using real-time search and category filtering.",
      "\u{1F468}\u200D\u{1F3EB} Instructor Profiles: Dedicated instructor layouts for displaying biography, expertise, courses, and rating metrics.",
      "\u{1F4CA} Student Dashboard: A clean dashboard concept for displaying enrolled courses, recently accessed lessons, and progress indicators.",
      "\u{1F4DD} Lessons & Curriculum Layouts: Dedicated templates for video lessons, curriculum modules, and interactive learning materials.",
      "\u{1F3C6} Quiz & Certificate UI: Built-in layout blocks for rendering course assessments and completion certificates."
    ],
    whatsIncluded: [
      "Complete React & Vite educational structure",
      "JavaScript responsive source components",
      "Sleek Tailwind & CSS course interface configurations",
      "Modular student and instructor dashboards",
      "Quiz/assessment and certificate interfaces",
      "Interactive course categorization templates",
      "Course wishlist and bookmark layouts",
      "Detailed customization & Vercel deployment guides"
    ],
    requirements: [
      "Windows, macOS, or Linux computer",
      "Node.js 18+ and npm 9+",
      "Git installed (recommended)",
      "VS Code or another modern code editor",
      "Modern web browser (Chrome, Edge, Firefox, Safari)"
    ],
    faqs: [
      {
        question: "What is Learnify?",
        answer: "Learnify is a premium online course and e-learning website template designed for educators, instructors, academies, training companies and LMS businesses."
      },
      {
        question: "Is Learnify a complete LMS?",
        answer: "No. Learnify is primarily a frontend website/template. A production LMS backend, database, authentication, video hosting and course-management system need to be integrated separately."
      },
      {
        question: "Can I sell courses using Learnify?",
        answer: "Yes. The UI can be customized for paid courses, subscriptions, memberships or other education business models. Real payment functionality requires integration with your preferred payment gateway."
      },
      {
        question: "Does it include real course videos?",
        answer: "No. Demo course content is placeholder content. You can connect your own video hosting or learning-content system."
      },
      {
        question: "Can I connect my own backend?",
        answer: "Yes. The frontend can be connected to your own API, database, authentication system and LMS backend."
      },
      {
        question: "Can I customize the branding?",
        answer: "Yes. You can change the logo, brand name, colors, typography, images, course information and other content."
      },
      {
        question: "Is Learnify mobile responsive?",
        answer: "Yes. The interface is designed for desktop, tablet and mobile screen sizes."
      },
      {
        question: "Can I deploy Learnify on Vercel?",
        answer: "Yes. The project can be configured for deployment through GitHub and Vercel."
      },
      {
        question: "Does Learnify include authentication?",
        answer: "It includes authentication UI screens such as Login and Registration. Real authentication functionality requires backend/API integration."
      },
      {
        question: "Does it include a payment gateway?",
        answer: "No. Payment-related UI can be included, but real payment processing must be connected separately."
      },
      {
        question: "Can I use it for a coaching website?",
        answer: "Yes. Learnify can be adapted for coaching programs, training businesses, workshops, academies and instructor-led education platforms."
      },
      {
        question: "Can I use it for a school or university?",
        answer: "Yes. The UI can be customized for schools, universities, training centers and educational institutions."
      },
      {
        question: "Can I change the courses and instructors?",
        answer: "Yes. All demo course and instructor information should be replaced with your own content."
      },
      {
        question: "Can I resell the source code?",
        answer: "The source may be customized for your own project, but it should not be redistributed or resold as a competing template."
      }
    ],
    status: "active",
    tags: ["LMS", "E-learning", "Online Course", "Website Template", "React", "Tailwind CSS", "Education Portal", "Course Dashboard"],
    isFeatured: true,
    isNew: true,
    releasedAt: "2026-09-22",
    updatedAt: "2026-09-22"
  },
  {
    id: "velora",
    slug: "velora",
    title: "Velora \u2014 Complete E-Commerce Template",
    shortDescription: "Build a premium online shopping experience with Velora \u2014 a complete responsive e-commerce frontend for fashion, electronics, beauty, lifestyle, accessories and modern retail brands.",
    description: "Velora is a premium complete e-commerce frontend template designed to provide a polished, high-end online shopping experience.\n\nInstead of being just a simple e-commerce landing page, Velora includes the complete customer-facing shopping journey \u2014 from discovering products and browsing categories to product details, wishlist, cart, checkout, account management and order tracking.\n\nIts modern visual system combines premium typography, spacious layouts, product-focused imagery, smooth interactions, responsive components and a conversion-focused shopping experience.",
    category: "commerce-templates",
    categoryLabel: "Commerce Templates",
    productType: "DOWNLOAD",
    price: 5500,
    originalPrice: 9999,
    rating: 5,
    reviewCount: 42,
    image: veloraCover,
    gallery: [
      veloraCover
    ],
    technologyStack: "TypeScript, React, Vite and Tailwind CSS",
    fileFormat: "React/Vite-ready (ZIP Archive)",
    fileSize: "2.1 MB",
    downloadUrl: "/downloads/velora-template.zip",
    previewUrl: "/demos/velora/",
    version: "1.0.0",
    features: [
      "\u{1F6CD}\uFE0F Complete Shopping Experience: A complete frontend shopping flow from product discovery to checkout and order confirmation.",
      "\u{1F6D2} Product Catalog: Professional product grid with image sliders, discount pricing, wishlist toggles, and Quick View triggers.",
      "\u{1F50E} Search, Filtering & Sorting: Advanced sidebar search, sorting metrics, and filter options by price, rating, brand, and size.",
      "\u{1F455} Product Variants: Full UI options for colors, sizes, variant styles, and custom product quantities.",
      "\u{1F6D2} Drawer Mini Cart & Checkout: Fully designed mini cart drawer with complete order summary and responsive checkout fields.",
      "\u{1F464} Customer Account Pages: Account dashboard detailing customer profile, order history, addresses, and order tracking timeline.",
      "\u{1F4F1} Fully Responsive: Optimized design for desktop, laptop, tablet, and mobile shopping devices."
    ],
    whatsIncluded: [
      "Complete React & Vite storefront structure",
      "JavaScript responsive source components",
      "Premium CSS & Tailwind styling settings",
      "Curated mockup product datasets & assets",
      "Fully designed cart, checkout, and wishlist states",
      "Customer order tracking visual components",
      "Authentication UI (Login, Signup, Forgot password)",
      "Detailed installation, Vercel setup, and customization guides"
    ],
    requirements: [
      "Windows, macOS, or Linux computer",
      "Node.js 18+ and npm 9+",
      "Git installed (recommended)",
      "VS Code or another modern text editor",
      "Modern web browser (Chrome, Edge, Firefox, Safari)"
    ],
    faqs: [
      {
        question: "What is Velora?",
        answer: "Velora is a premium complete e-commerce frontend template designed for modern online stores and retail brands."
      },
      {
        question: "Is Velora a complete e-commerce backend?",
        answer: "No. Velora provides the frontend shopping experience. Backend services such as databases, authentication, inventory, order processing and payment processing need to be integrated separately."
      },
      {
        question: "Can I use Velora for my clothing store?",
        answer: "Yes. Velora is suitable for clothing, fashion, footwear, accessories and other retail businesses."
      },
      {
        question: "Can I use it for electronics?",
        answer: "Yes. The product catalog and product-detail structure can be customized for electronics and technology products."
      },
      {
        question: "Does it include a payment gateway?",
        answer: "No. The checkout contains payment-related UI. A real payment gateway must be connected separately."
      },
      {
        question: "Does it include real authentication?",
        answer: "The package includes authentication UI screens. Real user authentication requires a backend or authentication service."
      },
      {
        question: "Can I connect Firebase or my own API?",
        answer: "Yes. The frontend structure can be connected to Firebase, REST APIs, GraphQL APIs or another backend system."
      },
      {
        question: "Does it include an admin panel?",
        answer: "The standard Velora package focuses on the customer-facing e-commerce store. An admin dashboard can be developed separately or added as an extended version."
      },
      {
        question: "Can I change the products?",
        answer: "Yes. Demo products, images, prices, categories, descriptions and other content can be replaced with your own products."
      },
      {
        question: "Can I change the branding?",
        answer: "Yes. You can customize the logo, colors, typography, content, images and overall visual identity."
      },
      {
        question: "Is Velora mobile responsive?",
        answer: "Yes. The design is optimized for mobile, tablet and desktop shopping experiences."
      },
      {
        question: "Can I deploy it on Vercel?",
        answer: "Yes. Velora is structured for a standard GitHub + Vercel deployment workflow."
      },
      {
        question: "Can I connect a real payment system?",
        answer: "Yes. The checkout frontend can be connected to a compatible payment gateway through a secure backend integration."
      },
      {
        question: "Can I connect a real inventory system?",
        answer: "Yes. Product and inventory data can be connected through your own backend/API."
      },
      {
        question: "Are the products and prices real?",
        answer: "No. Demo products, prices, customer information and order data are placeholder content intended to demonstrate the template."
      },
      {
        question: "Can I resell the template?",
        answer: "The source code may be customized for your own project, but it should not be redistributed or sold as a competing template."
      }
    ],
    status: "active",
    tags: ["E-Commerce", "Shopping Cart", "Store Template", "React Template", "Tailwind CSS", "Checkout UI", "Product Catalog", "D2C Store"],
    isFeatured: true,
    isNew: true,
    releasedAt: "2026-09-22",
    updatedAt: "2026-09-22"
  },
  {
    id: "workhub",
    slug: "workhub",
    title: "WorkHub \u2014 Freelancer Marketplace Template",
    shortDescription: "Build a complete Fiverr-style freelance marketplace with WorkHub \u2014 a premium React frontend template featuring buyer accounts, seller profiles, service listings, packages, orders, messaging, reviews, analytics, earnings and admin dashboard.",
    description: "WorkHub is a premium freelancer marketplace website template designed for businesses that want to build their own online freelance platform.\n\nThe template provides a complete marketplace experience where users can register as buyers, sellers, or both. Buyers can discover freelancers and services, compare packages, place orders, communicate with sellers and manage their projects. Sellers can create professional profiles, publish services, manage orders, communicate with clients and monitor their earnings and performance.\n\nWorkHub includes the complete frontend experience for a modern freelance marketplace, from user registration and service discovery to checkout, order management, messaging, reviews, seller analytics and platform administration.",
    category: "marketplace-templates",
    categoryLabel: "Marketplace Templates",
    productType: "DOWNLOAD",
    price: 7500,
    originalPrice: 19999,
    rating: 4.9,
    reviewCount: 15,
    image: workhubCover,
    gallery: [
      workhubCover
    ],
    technologyStack: "TypeScript, React, Vite and Tailwind CSS",
    fileFormat: "React/Vite-ready (ZIP Archive)",
    fileSize: "3.4 MB",
    downloadUrl: "/downloads/workhub-template.zip",
    previewUrl: "/demos/workhub/",
    version: "1.0.0",
    features: [
      "\u{1F464} Dual Buyer & Seller accounts: Smooth seller onboarding with profile bio, custom skills, languages, education and certs.",
      "\u{1F6CD}\uFE0F Professional Gig & Service Market: Categorized service explorer with basic, standard, and premium package comparison tables.",
      "\u{1F4AC} Multi-mode Instant Chat UI: Elegant messaging layout for buyer-seller discussion with chat list, status cues and order linkages.",
      "\u{1F4E6} Complete Order Workflow: Order lifecycle showing order timelines, active milestones, revision requests, and completion cues.",
      "\u{1F4C8} Advanced Seller Analytics: Insight dashboards demonstrating clicks, conversions, gig impressions, and earnings charts.",
      "\u{1F6E0}\uFE0F Full Platform Admin Panel: Complete backend-ready frontend management console for platform metrics, users, services, orders, and reports."
    ],
    whatsIncluded: [
      "Complete React & Vite marketplace structure",
      "JavaScript fully responsive source pages",
      "Highly flexible Tailwind CSS UI styles",
      "Interactive buyer dashboard pages",
      "Comprehensive seller dashboard and stats consoles",
      "Advanced platform admin management UI console",
      "Mock marketplace service datasets & assets",
      "Comprehensive step-by-step launch & deployment guides"
    ],
    requirements: [
      "Windows, macOS, or Linux computer",
      "Node.js 18+ and npm 9+",
      "Git installed (recommended)",
      "VS Code or another modern text editor",
      "Modern web browser (Chrome, Edge, Firefox, Safari)"
    ],
    faqs: [
      {
        question: "Is this a complete Fiverr clone?",
        answer: "No. WorkHub is an original freelancer marketplace frontend template inspired by common marketplace workflows."
      },
      {
        question: "Does it include real authentication?",
        answer: "No. Authentication UI and demo account flows are included. A real authentication backend must be connected."
      },
      {
        question: "Does it include real payment gateway integration?",
        answer: "No. Checkout and payment screens are frontend/demo UI only."
      },
      {
        question: "Can users become sellers?",
        answer: "Yes. The template includes seller onboarding and seller profile creation flows."
      },
      {
        question: "Can sellers create services?",
        answer: "Yes. Sellers can create Basic, Standard and Premium service packages through the frontend UI."
      },
      {
        question: "Is real-time chat included?",
        answer: "No. The complete chat interface is included, but a real-time messaging backend is required."
      },
      {
        question: "Is an admin panel included?",
        answer: "Yes. WorkHub includes a complete admin dashboard frontend."
      },
      {
        question: "Can I connect Firebase or another backend?",
        answer: "Yes. The frontend is structured so you can connect your own API, database and authentication system."
      },
      {
        question: "Is it mobile responsive?",
        answer: "Yes. The marketplace, dashboards, service pages, checkout and messaging interfaces are designed for desktop, tablet and mobile."
      },
      {
        question: "Can I deploy it on Vercel?",
        answer: "Yes. WorkHub is designed to be GitHub and Vercel compatible."
      },
      {
        question: "Are the users and services real?",
        answer: "No. Demo users, sellers, services and orders are fictional sample data."
      },
      {
        question: "Are seller payouts real?",
        answer: "No. Earnings and withdrawal pages are frontend UI demonstrations."
      },
      {
        question: "Can I customize the branding?",
        answer: "Yes. You can change the logo, colors, typography, categories, services, content and branding."
      },
      {
        question: "Is technical support included?",
        answer: "Basic setup/customization documentation is included. Backend development and custom integrations are not included unless separately provided."
      }
    ],
    status: "active",
    tags: ["Freelancer", "Marketplace", "Fiverr Clone", "SaaS platform", "React Template", "Tailwind CSS", "Seller Dashboard", "Buyer Dashboard"],
    isFeatured: true,
    isNew: true,
    releasedAt: "2026-09-22",
    updatedAt: "2026-09-22"
  }
];
var COUPONS = [
  {
    code: "SAVE20",
    discountPercent: 20,
    description: "20% off any digital product on FFDigital"
  },
  {
    code: "LAUNCH50",
    discountPercent: 50,
    description: "50% off launch discount",
    minSpend: 50
  },
  {
    code: "DEV30",
    discountPercent: 30,
    description: "30% developer discount",
    minSpend: 40
  }
];

// server/adminRoutes.ts
import { Router } from "express";
import { z } from "zod";
import multer from "multer";

// server/productPreview.ts
var BLOCKED_PREVIEW_HOSTS = /* @__PURE__ */ new Set(["vercel.app"]);
var LOCAL_PREVIEW_PATH = /^\/demos\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/;
function normalizeProductPreviewUrl(value, productId) {
  if (typeof value !== "string" || value.trim() === "") return void 0;
  const previewUrl = value.trim();
  if (LOCAL_PREVIEW_PATH.test(previewUrl)) {
    if (typeof productId === "string" && previewUrl !== `/demos/${productId}/`) return void 0;
    return previewUrl;
  }
  if (previewUrl.startsWith("/")) return void 0;
  try {
    const url = new URL(previewUrl);
    const hostname = url.hostname.toLowerCase();
    if (url.protocol !== "https:") return void 0;
    if (hostname === "localhost" || hostname.endsWith(".localhost")) return void 0;
    if (BLOCKED_PREVIEW_HOSTS.has(hostname) || hostname.endsWith(".vercel.app")) return void 0;
    url.hash = "";
    return url.toString();
  } catch {
    return void 0;
  }
}
function isAllowedProductPreviewUrl(value) {
  return normalizeProductPreviewUrl(value) !== void 0;
}

// server/adminRoutes.ts
var adminRouter = Router();
function safeCsvCell(value) {
  const text = String(value ?? "").replace(/\r\n|\r/g, "\n");
  const safe = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}
var upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024
    // 5MB limit
  }
});
var previewUrlSchema = z.union([z.literal(""), z.string().trim().max(2048)]).optional().refine(
  (value) => !value || isAllowedProductPreviewUrl(value),
  "Live preview must use an HTTPS custom domain. Direct *.vercel.app URLs are not allowed."
).transform((value) => value?.trim() || void 0);
var productSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(2),
  slug: z.string().min(2),
  shortDescription: z.string().optional(),
  description: z.string().optional(),
  price: z.number().nonnegative(),
  compareAtPrice: z.number().nonnegative().optional(),
  category: z.string().min(1),
  categoryLabel: z.string().optional(),
  productType: z.string().default("DOWNLOAD"),
  version: z.string().optional(),
  fileSize: z.string().optional(),
  fileFormat: z.string().optional(),
  image: z.string().url().or(z.string().min(1)),
  gallery: z.array(z.string()).optional(),
  status: z.enum(["draft", "published", "archived"]).default("published"),
  isFeatured: z.boolean().optional(),
  stock: z.number().int().nonnegative().optional(),
  unlimitedStock: z.boolean().optional(),
  features: z.array(z.string()).optional(),
  requirements: z.array(z.string()).optional(),
  faqs: z.array(z.any()).optional(),
  previewUrl: previewUrlSchema
}).superRefine((product, context) => {
  if (product.previewUrl?.startsWith("/") && product.previewUrl !== `/demos/${product.id}/`) {
    context.addIssue({
      code: "custom",
      path: ["previewUrl"],
      message: `Built-in preview path must match this product ID: /demos/${product.id}/`
    });
  }
});
var couponSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(2),
  discountPercent: z.number().min(0).max(100).optional(),
  flatAmount: z.number().nonnegative().optional(),
  description: z.string().optional(),
  minSpend: z.number().nonnegative().optional(),
  active: z.boolean().default(true),
  usageCount: z.number().int().nonnegative().optional(),
  usageLimit: z.number().int().nonnegative().optional(),
  expiresAt: z.string().optional()
});
adminRouter.get("/me", async (req, res) => {
  try {
    const profile = await FirebaseRtdb.getUserProfile(req.userId);
    const firebaseStatus = await FirebaseRtdb.testConnection();
    res.json({
      success: true,
      admin: profile,
      health: {
        firebase: firebaseStatus,
        sabpaisa: {
          status: process.env.SABPAISA_CLIENT_CODE && process.env.SABPAISA_API_KEY && process.env.SABPAISA_SECRET_KEY ? "configured" : "not_configured",
          environment: process.env.SABPAISA_ENV || "unset"
        }
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to fetch admin profile." });
  }
});
adminRouter.get("/dashboard/stats", async (req, res) => {
  try {
    const orders = await FirebaseRtdb.getAllGlobalOrders();
    const products = await FirebaseRtdb.getAllProducts();
    const users = await FirebaseRtdb.getAllUsers();
    const auditLogs = await AuditLogger.getAllLogs(50);
    const now = Date.now();
    const oneDay = 24 * 60 * 60 * 1e3;
    const sevenDays = 7 * oneDay;
    const thirtyDays = 30 * oneDay;
    let revenueToday = 0;
    let revenue7d = 0;
    let revenue30d = 0;
    let totalRevenue = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let failedCount = 0;
    const dailyRevenue = Array.from({ length: 30 }, (_, index) => {
      const day = new Date(now - (29 - index) * oneDay).toISOString().slice(0, 10);
      return { name: day, revenue: 0 };
    });
    const revenueByDay = new Map(dailyRevenue.map((day) => [day.name, day]));
    orders.forEach((o) => {
      const amount = Number(o.total) || 0;
      const paidDate = o.paymentVerifiedAt || o.paidAt || o.createdAt || o.date;
      const orderTime = new Date(paidDate || 0).getTime();
      const isPaid = String(o.paymentStatus).toUpperCase() === "PAID";
      if (isPaid) {
        totalRevenue += amount;
        if (Number.isFinite(orderTime)) {
          const dayKey = new Date(orderTime).toISOString().slice(0, 10);
          if (dayKey === new Date(now).toISOString().slice(0, 10)) revenueToday += amount;
          if (now - orderTime <= sevenDays) revenue7d += amount;
          if (now - orderTime <= thirtyDays) revenue30d += amount;
          const day = revenueByDay.get(dayKey);
          if (day) day.revenue += amount;
        }
        paidCount++;
      } else if (String(o.paymentStatus).toUpperCase() === "FAILED") {
        failedCount++;
      } else {
        pendingCount++;
      }
    });
    res.json({
      success: true,
      stats: {
        revenue: { today: revenueToday, last7d: revenue7d, last30d: revenue30d, total: totalRevenue, daily: dailyRevenue },
        orders: { total: orders.length, paid: paidCount, pending: pendingCount, failed: failedCount },
        productsCount: products.length,
        customersCount: users.length,
        conversionRate: 3.4
      },
      recentOrders: orders.slice(0, 10),
      recentAuditLogs: auditLogs.slice(0, 15)
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to fetch dashboard stats." });
  }
});
adminRouter.get("/products", async (req, res) => {
  try {
    const products = await FirebaseRtdb.getAllProducts();
    res.json({ success: true, products });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to fetch products." });
  }
});
adminRouter.post("/products", async (req, res) => {
  try {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: "Validation error", errors: parsed.error.format() });
    }
    const productData = {
      ...parsed.data,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const existing = await FirebaseRtdb.getAllProducts();
    if (existing.some((p) => p.slug === productData.slug && p.id !== productData.id)) {
      return res.status(400).json({ success: false, message: "Product slug must be unique." });
    }
    await FirebaseRtdb.saveProduct(productData);
    await AuditLogger.log({
      requestId: generateRequestId(),
      userId: req.userId,
      eventType: "PRODUCT_VIEWED",
      // or general admin write
      eventStatus: "SUCCESS",
      productId: productData.id,
      source: "ADMIN_PANEL",
      metadata: { action: "CREATE_PRODUCT", productTitle: productData.title },
      ip: req.ip,
      userAgent: req.get("user-agent")
    });
    res.json({ success: true, product: productData, message: "Product created successfully." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to create product." });
  }
});
adminRouter.put("/products/:id", async (req, res) => {
  try {
    const productId = req.params.id;
    const existing = await FirebaseRtdb.getProductById(productId);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Product not found." });
    }
    const parsed = productSchema.safeParse({ ...existing, ...req.body, id: productId });
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: "Validation error", errors: parsed.error.format() });
    }
    const updated = {
      ...parsed.data,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    await FirebaseRtdb.saveProduct(updated);
    await AuditLogger.log({
      requestId: generateRequestId(),
      userId: req.userId,
      eventType: "PRODUCT_VIEWED",
      eventStatus: "SUCCESS",
      productId,
      source: "ADMIN_PANEL",
      metadata: { action: "UPDATE_PRODUCT", before: existing, after: updated },
      ip: req.ip,
      userAgent: req.get("user-agent")
    });
    res.json({ success: true, product: updated, message: "Product updated successfully." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to update product." });
  }
});
adminRouter.delete("/products/:id", async (req, res) => {
  try {
    const productId = req.params.id;
    const existing = await FirebaseRtdb.getProductById(productId);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Product not found." });
    }
    existing.status = "archived";
    existing.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    await FirebaseRtdb.saveProduct(existing);
    await AuditLogger.log({
      requestId: generateRequestId(),
      userId: req.userId,
      eventType: "PRODUCT_VIEWED",
      eventStatus: "SUCCESS",
      productId,
      source: "ADMIN_PANEL",
      metadata: { action: "ARCHIVE_PRODUCT", productId },
      ip: req.ip,
      userAgent: req.get("user-agent")
    });
    res.json({ success: true, message: "Product archived successfully." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to archive product." });
  }
});
adminRouter.post("/products/:id/clone", async (req, res) => {
  try {
    const productId = req.params.id;
    const existing = await FirebaseRtdb.getProductById(productId);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Product not found." });
    }
    const newId = `${existing.id}-copy-${Math.random().toString(36).substring(2, 6)}`;
    const cloned = {
      ...existing,
      id: newId,
      title: `${existing.title} (Copy)`,
      slug: `${existing.slug}-copy-${Math.random().toString(36).substring(2, 6)}`,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    await FirebaseRtdb.saveProduct(cloned);
    res.json({ success: true, product: cloned, message: "Product cloned successfully." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to clone product." });
  }
});
adminRouter.post("/uploads/direct", upload.single("image"), async (req, res) => {
  const requestId = generateRequestId();
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ success: false, message: "No image file provided.", requestId });
    }
    const bucket = process.env.FIREBASE_STORAGE_BUCKET || "ffdigital-shop.appspot.com";
    const filename = `products/${Date.now()}_${file.originalname.replace(/[^a-zA-Z0-9.]/g, "_")}`;
    const uploadUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o?name=${encodeURIComponent(filename)}`;
    const response = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        "Content-Type": file.mimetype
      },
      body: file.buffer
    });
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Firebase Storage Error: ${errorText}`);
    }
    const data = await response.json();
    const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(filename)}?alt=media&token=${data.downloadTokens || ""}`;
    await AuditLogger.log({
      requestId,
      userId: req.userId,
      eventType: "PRODUCT_VIEWED",
      eventStatus: "SUCCESS",
      source: "ADMIN_UPLOAD",
      metadata: { filename, size: file.size, mimetype: file.mimetype },
      ip: req.ip,
      userAgent: req.get("user-agent")
    });
    res.json({
      success: true,
      url: publicUrl,
      message: "Image uploaded successfully to Firebase Storage."
    });
  } catch (err) {
    console.error("[Admin Upload Error]", err);
    res.status(500).json({
      success: false,
      message: "Failed to upload image to storage. Ensure FIREBASE_STORAGE_BUCKET is configured.",
      requestId
    });
  }
});
adminRouter.post("/uploads/sign", async (req, res) => {
  res.json({
    success: true,
    uploadUrl: `/api/admin/uploads/direct`,
    message: "Use direct upload endpoint with multipart/form-data."
  });
});
adminRouter.get("/orders", async (req, res) => {
  try {
    const orders = await FirebaseRtdb.getAllGlobalOrders();
    res.json({ success: true, orders });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to fetch orders." });
  }
});
adminRouter.get("/orders/:id/timeline", async (req, res) => {
  try {
    const orderId = req.params.id;
    const auditLogs = await FirebaseRtdb.get(`orderAuditIndex/${orderId}`) || {};
    const timeline = Object.values(auditLogs).sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    res.json({ success: true, timeline });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to fetch order timeline." });
  }
});
adminRouter.put("/orders/:id/status", async (req, res) => {
  try {
    const orderId = req.params.id;
    const { status, paymentStatus, deliveryStatus } = req.body;
    const order = await FirebaseRtdb.getGlobalOrder(orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found." });
    }
    if (status !== void 0 || paymentStatus !== void 0 || deliveryStatus !== "REVOKED" || String(order.paymentStatus).toUpperCase() !== "PAID") {
      return res.status(400).json({ success: false, message: "Only paid-order download access can be revoked here. Payment status must be verified by SabPaisa." });
    }
    order.deliveryStatus = "REVOKED";
    order.downloadStatus = "REVOKED";
    order.items = (order.items || []).map((item) => ({ ...item, downloadStatus: "REVOKED" }));
    order.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    await FirebaseRtdb.saveGlobalOrder(order);
    await AuditLogger.log({
      requestId: generateRequestId(),
      userId: req.userId,
      eventType: "ORDER_UPDATED",
      eventStatus: "SUCCESS",
      orderId,
      source: "ADMIN_PANEL",
      metadata: { action: "REVOKE_DOWNLOAD_ACCESS" },
      ip: req.ip,
      userAgent: req.get("user-agent")
    });
    res.json({ success: true, order, message: "Download access revoked. No refund was initiated." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to update order status." });
  }
});
adminRouter.get("/customers", async (req, res) => {
  try {
    const users = await FirebaseRtdb.getAllUsers();
    const orders = await FirebaseRtdb.getAllGlobalOrders();
    const customersWithMetrics = users.map((u) => {
      const userOrders = orders.filter((o) => o.customerEmail?.toLowerCase() === u.email?.toLowerCase());
      const totalSpent = userOrders.reduce(
        (sum, o) => sum + (String(o.paymentStatus).toUpperCase() === "PAID" ? o.total : 0),
        0
      );
      return {
        ...u,
        ordersCount: userOrders.length,
        totalSpent
      };
    });
    res.json({ success: true, customers: customersWithMetrics });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to fetch customers." });
  }
});
adminRouter.put("/customers/:userId/status", async (req, res) => {
  try {
    const targetUserId = req.params.userId;
    const { role, blocked } = req.body;
    const profile = await FirebaseRtdb.getUserProfile(targetUserId);
    if (!profile) {
      return res.status(404).json({ success: false, message: "Customer not found." });
    }
    if (role) profile.role = role;
    if (blocked !== void 0) profile.blocked = blocked;
    await FirebaseRtdb.setUserProfile(targetUserId, profile);
    res.json({ success: true, profile, message: "Customer status updated successfully." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to update customer status." });
  }
});
adminRouter.get("/coupons", async (req, res) => {
  try {
    const coupons = await FirebaseRtdb.getAllCoupons();
    res.json({ success: true, coupons });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to fetch coupons." });
  }
});
adminRouter.post("/coupons", async (req, res) => {
  try {
    const parsed = couponSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: "Validation error", errors: parsed.error.format() });
    }
    await FirebaseRtdb.saveCoupon(parsed.data);
    res.json({ success: true, coupon: parsed.data, message: "Coupon created successfully." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to create coupon." });
  }
});
adminRouter.delete("/coupons/:id", async (req, res) => {
  try {
    await FirebaseRtdb.deleteCoupon(req.params.id);
    res.json({ success: true, message: "Coupon deleted successfully." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to delete coupon." });
  }
});
adminRouter.get("/settings", async (req, res) => {
  try {
    const settings = await FirebaseRtdb.getGlobalSettings();
    res.json({ success: true, settings });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to fetch settings." });
  }
});
adminRouter.put("/settings", async (req, res) => {
  try {
    await FirebaseRtdb.saveGlobalSettings(req.body);
    res.json({ success: true, message: "Settings saved successfully." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to save settings." });
  }
});
adminRouter.get("/export/orders", async (req, res) => {
  try {
    const orders = await FirebaseRtdb.getAllGlobalOrders();
    const csvRows = ["Order Number,Invoice Number,Date,Customer Name,Customer Email,Status,Payment Status,Total,Payment Verified At,Delivered At,Email Status"];
    orders.forEach((o) => {
      csvRows.push([
        o.orderNumber,
        o.invoiceNumber,
        o.date,
        o.customerName || o.customer?.fullName,
        o.customerEmail || o.customer?.email,
        o.status,
        o.paymentStatus,
        o.total,
        o.paymentVerifiedAt,
        o.deliveredAt,
        o.emailDelivery?.status
      ].map(safeCsvCell).join(","));
    });
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", "attachment; filename=orders_export.csv");
    res.send(csvRows.join("\n"));
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Export failed." });
  }
});
adminRouter.get("/export/customers", async (req, res) => {
  try {
    const users = await FirebaseRtdb.getAllUsers();
    const csvRows = ["Name,Email,Mobile,Role,Joined Date"];
    users.forEach((u) => {
      csvRows.push([u.name, u.email, u.mobile, u.role || "customer", u.joinedDate].map(safeCsvCell).join(","));
    });
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", "attachment; filename=customers_export.csv");
    res.send(csvRows.join("\n"));
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Export failed." });
  }
});

// server/productCatalog.ts
var HIDDEN_PRODUCT_STATUSES = /* @__PURE__ */ new Set(["archived", "draft", "inactive"]);
function isBrowserSafeAssetUrl(value) {
  if (typeof value !== "string" || value.trim() === "") return false;
  const url = value.trim();
  return url.startsWith("/") && !url.startsWith("//") || /^https:\/\//i.test(url);
}
function normalizeGallery(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(isBrowserSafeAssetUrl);
}
function normalizeStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => typeof item === "string" && item.trim() !== "");
}
function normalizeProductAssets(product, fallback) {
  const safeImage = isBrowserSafeAssetUrl(product?.image) ? product.image.trim() : isBrowserSafeAssetUrl(fallback?.image) ? fallback.image.trim() : "";
  const productGallery = normalizeGallery(product?.gallery);
  const fallbackGallery = normalizeGallery(fallback?.gallery);
  const category = typeof product?.category === "string" && product.category ? product.category : "other";
  const customCategoryLabel = typeof product?.categoryLabel === "string" ? product.categoryLabel : "";
  const normalized = {
    ...product,
    title: typeof product?.title === "string" && product.title.trim() ? product.title.trim() : String(product?.id || "Untitled Product"),
    slug: typeof product?.slug === "string" && product.slug ? product.slug : product?.id,
    shortDescription: typeof product?.shortDescription === "string" ? product.shortDescription : "",
    description: typeof product?.description === "string" ? product.description : "",
    category,
    categoryLabel: CATEGORIES.find((entry) => entry.slug === category)?.name || customCategoryLabel || (category === "other" ? "Digital Product" : category),
    productType: typeof product?.productType === "string" && product.productType ? product.productType : "DOWNLOAD",
    price: Number.isFinite(Number(product?.price)) ? Number(product.price) : Number(fallback?.price || 0),
    image: safeImage,
    gallery: productGallery.length > 0 ? productGallery : fallbackGallery,
    tags: normalizeStringArray(product?.tags),
    features: normalizeStringArray(product?.features),
    requirements: normalizeStringArray(product?.requirements),
    whatsIncluded: normalizeStringArray(product?.whatsIncluded),
    faqs: Array.isArray(product?.faqs) ? product.faqs : [],
    previewUrl: normalizeProductPreviewUrl(product?.previewUrl, product?.id) || normalizeProductPreviewUrl(fallback?.previewUrl, fallback?.id)
  };
  delete normalized.licenseTypes;
  delete normalized.licenseTerms;
  delete normalized.extendedPrice;
  return normalized;
}
function mergeProductCatalog(staticProducts, databaseProducts) {
  const catalog = /* @__PURE__ */ new Map();
  for (const product of staticProducts || []) {
    if (!product?.id || typeof product.id !== "string") continue;
    catalog.set(product.id, normalizeProductAssets(product));
  }
  for (const databaseProduct of databaseProducts || []) {
    if (!databaseProduct?.id || typeof databaseProduct.id !== "string") continue;
    const staticProduct = catalog.get(databaseProduct.id);
    const merged = staticProduct ? { ...staticProduct, ...databaseProduct } : { ...databaseProduct };
    if (staticProduct && databaseProduct.category === "templates" && CATEGORIES.find((entry) => entry.slug === staticProduct.category)?.parentSlug === "templates") {
      merged.category = staticProduct.category;
    }
    catalog.set(databaseProduct.id, normalizeProductAssets(merged, staticProduct));
  }
  return Array.from(catalog.values()).filter((product) => {
    const status = String(product.status || "active").toLowerCase();
    return !HIDDEN_PRODUCT_STATUSES.has(status);
  });
}

// server/seed.ts
async function runServerSeed() {
  try {
    const existingProducts = await FirebaseRtdb.get("products");
    const existingProductList = existingProducts ? Array.isArray(existingProducts) ? existingProducts : Object.values(existingProducts) : [];
    const existingById = new Map(
      existingProductList.filter((product) => product?.id).map((product) => [product.id, product])
    );
    for (const p of PRODUCTS) {
      const prod = normalizeProductAssets(p);
      const existing = existingById.get(prod.id);
      if (!existing) {
        const productRecord = {
          ...prod,
          createdAt: prod.createdAt || (/* @__PURE__ */ new Date()).toISOString(),
          updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
          status: "published",
          stock: prod.stock !== void 0 ? prod.stock : 999,
          unlimitedStock: true
        };
        await FirebaseRtdb.set(`products/${prod.id}`, productRecord);
        continue;
      }
      const hasUnsafeImage = !isBrowserSafeAssetUrl(existing.image);
      const hasUnsafeGallery = !Array.isArray(existing.gallery) || existing.gallery.length === 0 || existing.gallery.some((item) => !isBrowserSafeAssetUrl(item));
      const hasLegacyLicenseFields = "licenseTypes" in existing || "licenseTerms" in existing || "extendedPrice" in existing;
      if (hasUnsafeImage || hasUnsafeGallery || hasLegacyLicenseFields) {
        const repaired = normalizeProductAssets(existing, prod);
        await FirebaseRtdb.set(`products/${prod.id}`, repaired);
      }
    }
    const existingCoupons = await FirebaseRtdb.get("coupons");
    if (!existingCoupons || Object.keys(existingCoupons).length === 0) {
      console.log("Seeding initial coupons into Firebase RTDB...");
      const defaultCoupons = [
        { id: "coup_1", code: "SAVE10", discountPercent: 10, description: "10% off your entire order", minSpend: 0, active: true, usageCount: 0, usageLimit: 1e3 },
        { id: "coup_2", code: "DIGITAL20", discountPercent: 20, description: "20% off for developer community", minSpend: 500, active: true, usageCount: 0, usageLimit: 500 },
        { id: "coup_3", code: "WELCOME100", discountPercent: 0, flatAmount: 100, description: "\u20B9100 flat discount", minSpend: 400, active: true, usageCount: 0, usageLimit: 200 }
      ];
      for (const coup of defaultCoupons) {
        await FirebaseRtdb.set(`coupons/${coup.id}`, coup);
      }
    }
    const existingSettings = await FirebaseRtdb.get("settings");
    if (!existingSettings) {
      console.log("Seeding initial store settings...");
      await FirebaseRtdb.set("settings", {
        storeName: "FFDigital",
        supportEmail: "ffdigital.support@gmail.com",
        supportPhone: "+91 9793970031",
        appUrl: "https://www.ffdigital.shop/",
        paymentEnvironment: "test",
        maintenanceMode: false,
        featuredProductIds: ["linknest-pro"],
        termsContent: "Standard terms and conditions for digital downloads and licensing...",
        privacyContent: "Your privacy is important to us. We protect your data securely...",
        refundContent: "Digital products are non-refundable once downloaded unless defective..."
      });
    }
    console.log("Server seed completed successfully.");
  } catch (err) {
    console.warn("Server seed warning:", err);
  }
}

// server/sabpaisa.ts
import crypto3 from "crypto";
var getSabpaisaConfigFromEnv = () => {
  const clientCode = (process.env.SABPAISA_CLIENT_CODE || "").trim();
  const apiKey = (process.env.SABPAISA_API_KEY || "").trim();
  const secretKey = (process.env.SABPAISA_SECRET_KEY || "").trim();
  const webhookSecret = (process.env.SABPAISA_WEBHOOK_SECRET || secretKey).trim();
  const rawEnv = (process.env.SABPAISA_ENV || "test").trim().toLowerCase();
  const env = rawEnv.startsWith("prod") || rawEnv === "live" ? "prod" : "test";
  return {
    clientCode,
    apiKey,
    secretKey,
    webhookSecret,
    env
  };
};
var isSabpaisaConfigured = (cfg = getSabpaisaConfigFromEnv()) => {
  return Boolean(cfg.clientCode && cfg.apiKey && cfg.secretKey);
};
var getSabpaisaBaseApiUrl = (env) => {
  return env === "prod" ? "https://merchant-api.sabpaisa.in" : "https://staging-sb-merchant-api.sabpaisa.in";
};
var getSabpaisaCreatePaymentUrl = (env) => `${getSabpaisaBaseApiUrl(env)}/api/v2/payments`;
var getSabpaisaEnquiryUrl = (env) => `${getSabpaisaBaseApiUrl(env)}/api/v2/payments/enquiry`;
var sanitizePhoneNumber = (rawPhone) => {
  const digits = String(rawPhone || "").replace(/\D/g, "");
  if (digits.length === 10) return digits;
  if (digits.length > 10) return digits.slice(-10);
  return "";
};
var sanitizeFieldText = (text, maxLen = 50, fallback = "Customer") => {
  const cleaned = String(text || "").replace(/[<>{}\[\]'"\\|&$=;]/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
};
var toSabpaisaAmountPaise = (rawAmount) => {
  const numeric = Number(rawAmount);
  if (!Number.isFinite(numeric)) {
    return { valid: false, paise: 0 };
  }
  const paise = Math.round(numeric * 100);
  if (paise < 100 || paise > 1e8) {
    return { valid: false, paise: 0 };
  }
  return { valid: true, paise };
};
var computeSabpaisaHmacHex = (message, secretKey) => {
  return crypto3.createHmac("sha256", secretKey).update(message, "utf8").digest("hex").toLowerCase();
};
var computeSabpaisaWebhookHmacBase64 = (message, secret) => {
  return crypto3.createHmac("sha256", secret).update(message, "utf8").digest("base64");
};
var buildSabpaisaCreatePaymentRequest = (params) => {
  const timestamp = params.timestampSeconds ?? Math.floor(Date.now() / 1e3);
  const merchantTxnId = String(params.merchantTxnId || "").trim();
  const checksumInput = `${params.config.clientCode}|${merchantTxnId}|${params.amountPaise}|INR|${timestamp}`;
  const checksum = computeSabpaisaHmacHex(checksumInput, params.config.secretKey);
  return {
    url: getSabpaisaCreatePaymentUrl(params.config.env),
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json",
      "X-Api-Key": params.config.apiKey,
      "X-Merchant-Id": params.config.clientCode
    },
    body: {
      merchantId: params.config.clientCode,
      merchantTxnId,
      amount: params.amountPaise,
      currency: "INR",
      customerName: sanitizeFieldText(params.payerName, 60, "Customer"),
      customerEmail: String(params.payerEmail || "").trim().toLowerCase(),
      customerPhone: sanitizePhoneNumber(params.payerMobile),
      returnUrl: params.returnUrl,
      timestamp,
      checksum
    }
  };
};
var buildSabpaisaEnquiryRequest = (params) => ({
  url: getSabpaisaEnquiryUrl(params.config.env),
  headers: {
    "Content-Type": "application/json",
    "Accept": "application/json",
    "X-Api-Key": params.config.apiKey,
    "X-Merchant-Id": params.config.clientCode
  },
  body: { clientCode: params.config.clientCode, merchantTxnId: String(params.merchantTxnId || "").trim() }
});
var timingSafeStringEqual = (a, b) => {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto3.timingSafeEqual(bufA, bufB);
};
var verifySabpaisaReturnSignature = (queryParams, secretKey) => {
  const receivedSig = String(queryParams.signature || "").trim().toLowerCase();
  if (!receivedSig || !secretKey) return false;
  const keys = ['amount', 'merchant_txn_id', 'paid_amount', 'payment_mode', 'status', 'timestamp', 'transaction_id'];
  if (!/^[a-f0-9]{64}$/.test(receivedSig) ||
      keys.some(key => typeof queryParams[key] !== 'string' && typeof queryParams[key] !== 'number')) return false;
  const message = keys.map(key => `${key}=${queryParams[key]}`).join('|');
  const expectedSig = computeSabpaisaHmacHex(message, secretKey);
  return timingSafeStringEqual(expectedSig, receivedSig);
};
var verifySabpaisaWebhookSignature = (params) => {
  const header = String(params.signatureHeader || "").trim();
  if (!header || !params.webhookSecret) {
    return { valid: false, reason: "Missing signature header or secret." };
  }
  const dotIdx = header.indexOf(".");
  if (dotIdx <= 0 || dotIdx === header.length - 1) {
    return { valid: false, reason: "Malformed signature header." };
  }
  const timestampStr = header.slice(0, dotIdx).trim();
  const receivedSig = header.slice(dotIdx + 1).trim();
  const parsedTs = Number(timestampStr);
  if (!Number.isFinite(parsedTs) || parsedTs <= 0) {
    return { valid: false, reason: "Invalid signature timestamp." };
  }
  const tsMs = parsedTs < 1e12 ? parsedTs * 1e3 : parsedTs;
  const nowMs = params.nowMs ?? Date.now();
  const maxSkewMs = params.maxSkewMs ?? 5 * 60 * 1e3;
  if (Math.abs(nowMs - tsMs) > maxSkewMs) {
    return { valid: false, reason: "Webhook signature timestamp expired." };
  }
  const toSign = `${timestampStr}.${params.rawBody}`;
  const expectedBase64 = computeSabpaisaWebhookHmacBase64(toSign, params.webhookSecret);
  if (timingSafeStringEqual(expectedBase64, receivedSig)) {
    return { valid: true };
  }
  const expectedHex = computeSabpaisaHmacHex(toSign, params.webhookSecret);
  if (timingSafeStringEqual(expectedHex, receivedSig.toLowerCase())) {
    return { valid: true };
  }
  return { valid: false, reason: "Signature mismatch." };
};
var isSabpaisaSuccess = (record) => {
  if (!record) return false;
  const statusText = String(record.status || "").trim().toUpperCase();
  const eventText = String(record.event || "").trim().toLowerCase();
  const code = String(record.statusCode || "").trim();
  return statusText === "SUCCESS" || eventText === "payment.success" || code === "0000";
};
var isSabpaisaFailure = (record) => {
  if (!record) return false;
  const statusText = String(record.status || "").trim().toUpperCase();
  const eventText = String(record.event || "").trim().toLowerCase();
  const code = String(record.statusCode || "").trim();
  return ["FAILED", "FAILURE", "EXPIRED", "TIMEOUT", "ABORTED", "CANCELLED", "USER_CANCELLED"].includes(statusText) || ["payment.failed", "payment.expired", "payment.timeout", "payment.cancelled"].includes(eventText) || code === "0300" || code === "0200";
};

// server/paymentAccess.ts
function isPaidOrderForProduct(order, userId, productId) {
  return Boolean(
    order && order.userId === userId && String(order.paymentStatus).toUpperCase() === "PAID" && order.paymentProvider === "SabPaisa" && Boolean(order.transactionId) && !["REFUNDED", "PARTIALLY_REFUNDED", "REVOKED", "CANCELLED", "FAILED"].includes(String(order.status).toUpperCase()) && order.deliveryStatus === "DELIVERED" && order.downloadStatus === "AVAILABLE" && Array.isArray(order.items) && order.items.some((item) => item.productId === productId)
  );
}
async function findPaidPurchase(userId, productId, purchaseId, orderId) {
  const purchases = await FirebaseRtdb.getUserPurchases(userId);
  for (const purchase of purchases) {
    if (!purchase || purchase.userId !== userId || purchase.productId !== productId || purchase.accessStatus !== "active" || !purchase.orderId || !purchase.purchaseId || purchaseId && purchase.purchaseId !== purchaseId || orderId && purchase.orderId !== orderId) continue;
    const order = await FirebaseRtdb.getGlobalOrder(purchase.orderId);
    if (isPaidOrderForProduct(order, userId, productId)) return purchase;
  }
  return null;
}
function matchesSabpaisaPaymentIdentity(record, order) {
  const expectedAmountRupees = Number(order?.total);
  if (!record || !order || !Number.isFinite(expectedAmountRupees) || expectedAmountRupees <= 0) {
    return false;
  }
  const expectedPaise = Math.round(expectedAmountRupees * 100);
  const expectedTxnId = order?.sabpaisaClientTxnId || order?.transactionId || order?.orderNumber || order?.id;
  if (!expectedTxnId || !record.merchantTxnId || record.merchantTxnId !== expectedTxnId) {
    return false;
  }
  const rawAmount = Number(record.amountValue);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
    return false;
  }
  const receivedPaise = record.amountUnit === "paise" ? Math.round(rawAmount) : Math.round(rawAmount * 100);
  return receivedPaise === expectedPaise;
}
function matchesVerifiedSabpaisaPayment(record, order) {
  return matchesSabpaisaPaymentIdentity(record, order) && isSabpaisaSuccess(record);
}

// server/purchaseEmail.ts
import crypto4 from "crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { Resend } from "resend";
var getAppUrl = () => {
  try {
    const configured = new URL(process.env.APP_URL || "https://www.ffdigital.shop");
    if (configured.protocol === "https:" || process.env.NODE_ENV !== "production" && configured.protocol === "http:") {
      return configured.origin;
    }
  } catch {
  }
  return "https://www.ffdigital.shop";
};
var escapeHtml = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
var toPdfText = (value) => String(value ?? "").normalize("NFKD").replace(/[^\x20-\x7E]/g, "?");
var money = (value) => `INR ${Number(value || 0).toFixed(2)}`;
var createEmailDownloadToken = () => crypto4.randomBytes(32).toString("base64url");
var hashEmailDownloadToken = (token) => crypto4.createHash("sha256").update(token).digest("hex");
var getPurchaseEmailLinkTtlMs = () => {
  const configuredHours = Number(process.env.PURCHASE_EMAIL_LINK_TTL_HOURS || 168);
  const safeHours = Number.isFinite(configuredHours) ? Math.min(720, Math.max(1, configuredHours)) : 168;
  return safeHours * 60 * 60 * 1e3;
};
var buildEmailDownloadUrl = (token) => `${getAppUrl()}/api/downloads/email/confirm?token=${encodeURIComponent(token)}`;
var buildInvoiceDownloadUrl = (token) => `${getAppUrl()}/api/invoices/email?token=${encodeURIComponent(token)}`;
async function buildInvoicePdf(order) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const width = page.getWidth();
  const height = page.getHeight();
  const margin = 42;
  const ink = rgb(0.09, 0.11, 0.17);
  const muted = rgb(0.39, 0.42, 0.5);
  const line = rgb(0.88, 0.89, 0.93);
  const purple = rgb(0.31, 0.25, 0.74);
  const purpleLight = rgb(0.96, 0.95, 1);
  const green = rgb(0.02, 0.55, 0.34);
  const drawText = (value, x, y2, size = 9, font = regular, color = ink) => page.drawText(toPdfText(value), { x, y: y2, size, font, color });
  const drawRight = (value, right, y2, size = 9, font = regular, color = ink) => {
    const text = toPdfText(value);
    drawText(text, right - font.widthOfTextAtSize(text, size), y2, size, font, color);
  };
  const businessName = process.env.INVOICE_BUSINESS_NAME || "FFDigital";
  const supportEmail = process.env.INVOICE_SUPPORT_EMAIL || "ffdigital.support@gmail.com";
  const businessAddress = process.env.INVOICE_BUSINESS_ADDRESS || "Digital Products Store, India";
  const gstin = process.env.INVOICE_GSTIN?.trim();
  const receiptTitle = gstin ? "TAX INVOICE" : "PAYMENT RECEIPT";
  page.drawRectangle({ x: 0, y: height - 116, width, height: 116, color: purple });
  page.drawRectangle({ x: margin, y: height - 82, width: 34, height: 34, color: rgb(1, 1, 1), opacity: 0.16 });
  drawText("FF", margin + 9, height - 71, 12, bold, rgb(1, 1, 1));
  drawText(businessName, margin + 46, height - 62, 18, bold, rgb(1, 1, 1));
  drawText("DIGITAL PRODUCTS & SERVICES", margin + 46, height - 78, 7.5, bold, rgb(0.85, 0.83, 1));
  drawRight(receiptTitle, width - margin, height - 62, 15, bold, rgb(1, 1, 1));
  drawRight("PAID", width - margin, height - 84, 9, bold, rgb(0.77, 1, 0.88));
  let y = height - 148;
  const orderNumber = order.orderNumber || order.id || "N/A";
  const invoiceNumber = order.invoiceNumber || `INV-${orderNumber}`;
  const orderDate = order.paymentVerifiedAt || order.updatedAt || order.createdAt || (/* @__PURE__ */ new Date()).toISOString();
  const formattedDate = new Date(orderDate).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  page.drawRectangle({ x: margin, y: y - 84, width: 244, height: 92, color: rgb(0.98, 0.98, 0.99), borderColor: line, borderWidth: 1 });
  drawText("BILLED TO", margin + 14, y - 12, 8, bold, purple);
  drawText(order.customer?.fullName || order.customerName || "Customer", margin + 14, y - 31, 11, bold);
  drawText(order.customer?.email || order.customerEmail || "", margin + 14, y - 48, 8.5, regular, muted);
  drawText(order.customer?.phone || order.customer?.country || "India", margin + 14, y - 64, 8.5, regular, muted);
  const orderCardX = width - margin - 244;
  page.drawRectangle({ x: orderCardX, y: y - 84, width: 244, height: 92, color: purpleLight, borderColor: rgb(0.86, 0.84, 0.98), borderWidth: 1 });
  drawText(`INVOICE ${invoiceNumber}`, orderCardX + 14, y - 12, 8, bold, purple);
  drawText("Order ID", orderCardX + 14, y - 31, 8, regular, muted);
  drawRight(orderNumber, orderCardX + 230, y - 31, 8.5, bold);
  drawText("Date", orderCardX + 14, y - 48, 8, regular, muted);
  drawRight(formattedDate.slice(0, 22), orderCardX + 230, y - 48, 8, regular);
  drawText("Transaction", orderCardX + 14, y - 65, 8, regular, muted);
  drawRight(String(order.transactionId || order.paymentId || "N/A").slice(0, 24), orderCardX + 230, y - 65, 8, regular);
  y -= 120;
  page.drawRectangle({ x: margin, y: y - 8, width: width - margin * 2, height: 29, color: ink });
  drawText("ITEM DESCRIPTION", margin + 12, y + 2, 8, bold, rgb(1, 1, 1));
  drawText("QTY", 348, y + 2, 8, bold, rgb(1, 1, 1));
  drawText("UNIT PRICE", 392, y + 2, 8, bold, rgb(1, 1, 1));
  drawText("AMOUNT", 493, y + 2, 8, bold, rgb(1, 1, 1));
  y -= 31;
  for (const item of order.items || []) {
    const title = toPdfText(item.productTitle || item.title || item.productId || "Digital Product").slice(0, 45);
    const quantity = Number(item.quantity || 1);
    const unitPrice = Number(item.price || 0);
    const amount = unitPrice * quantity;
    drawText(title, margin + 12, y, 9.5, bold);
    drawText(`ID: ${String(item.productId || "digital-product").slice(0, 36)}`, margin + 12, y - 14, 7.5, regular, muted);
    drawText(String(quantity), 353, y - 2, 9, regular);
    drawRight(money(unitPrice), 468, y - 2, 8.5, regular);
    drawRight(money(amount), width - margin - 10, y - 2, 8.5, bold);
    y -= 36;
    page.drawLine({ start: { x: margin, y: y + 10 }, end: { x: width - margin, y: y + 10 }, thickness: 0.7, color: line });
  }
  y -= 3;
  const totals = [
    ["Subtotal", money(order.subtotal)],
    ["Discount", Number(order.discount || 0) > 0 ? `- ${money(order.discount)}` : money(0)],
    ["Tax", money(order.tax)]
  ];
  for (const [label, value] of totals) {
    drawText(label, 375, y, 8.5, regular, muted);
    drawRight(value, width - margin - 10, y, 8.5, regular);
    y -= 17;
  }
  page.drawRectangle({ x: 363, y: y - 9, width: width - margin - 363, height: 31, color: purple });
  drawText("TOTAL PAID", 375, y + 2, 9, bold, rgb(1, 1, 1));
  drawRight(money(order.total ?? order.amount), width - margin - 10, y + 2, 10, bold, rgb(1, 1, 1));
  const termsY = Math.min(y - 72, 286);
  page.drawRectangle({ x: margin, y: termsY - 105, width: width - margin * 2, height: 116, color: rgb(0.98, 0.98, 0.99), borderColor: line, borderWidth: 1 });
  drawText("TERMS & CONDITIONS", margin + 14, termsY - 8, 8.5, bold, purple);
  const terms = [
    "1. Digital goods are delivered electronically; no physical item will be shipped.",
    "2. Download links are confidential and must not be shared, resold, or redistributed.",
    "3. Email item links are time-limited and single-use; account download limits still apply.",
    "4. Refunds and support are governed by the Terms & Conditions and Refund Policy on the website."
  ];
  terms.forEach((term, index) => drawText(term, margin + 14, termsY - 29 - index * 17, 7.7, regular, muted));
  drawText(`Payment method: ${order.paymentProvider || order.paymentMethod || "Online payment"}`, margin, 106, 8, regular, muted);
  drawText(`Business: ${businessAddress}`, margin, 91, 8, regular, muted);
  if (gstin) drawText(`GSTIN: ${gstin}`, margin, 76, 8, regular, muted);
  drawText(`Support: ${supportEmail}`, margin, 61, 8, regular, muted);
  page.drawLine({ start: { x: margin, y: 44 }, end: { x: width - margin, y: 44 }, thickness: 0.8, color: line });
  drawText("Computer-generated receipt - no signature required.", margin, 27, 7.5, regular, muted);
  drawRight(`Invoice ${invoiceNumber}`, width - margin, 27, 7.5, regular, muted);
  const bytes = await pdf.save();
  return Buffer.from(bytes);
}
function buildPurchaseEmailHtml(order, links, options = {}) {
  const customerName = escapeHtml(order.customer?.fullName || order.customerName || "Customer");
  const orderNumber = escapeHtml(order.orderNumber || order.id || "");
  const invoiceNumber = escapeHtml(order.invoiceNumber || `INV-${order.orderNumber || order.id || ""}`);
  const total = escapeHtml(money(order.total ?? order.amount));
  const orderDate = escapeHtml(new Date(order.paymentVerifiedAt || order.updatedAt || order.createdAt || Date.now()).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }));
  const supportEmail = escapeHtml(process.env.INVOICE_SUPPORT_EMAIL || "ffdigital.support@gmail.com");
  const accountUrl = `${getAppUrl()}/account`;
  const linkRows = links.map((link) => {
    const expiry = new Date(link.expiresAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;border:1px solid #e6e7ec;border-radius:12px;background:#ffffff"><tr>
      <td style="padding:17px 18px"><div style="font-size:15px;font-weight:700;color:#171923">${escapeHtml(link.productTitle)}</div><div style="font-size:12px;color:#747887;margin-top:5px">Secure ZIP package \xB7 One-time download</div></td>
      <td align="right" style="padding:17px 18px"><a href="${escapeHtml(link.downloadUrl)}" style="display:inline-block;background:#5b45d6;color:#ffffff;text-decoration:none;padding:11px 16px;border-radius:8px;font-size:13px;font-weight:700">Download Item</a></td>
    </tr><tr><td colspan="2" style="padding:0 18px 14px;font-size:11px;color:#8a8e9d">Link expires ${escapeHtml(expiry)} IST and works once.</td></tr></table>`;
  }).join("");
  const invoiceButton = options.invoiceUrl ? `<a href="${escapeHtml(options.invoiceUrl)}" style="display:inline-block;background:#ffffff;color:#4f3fc0;text-decoration:none;padding:12px 18px;border:1px solid #cfc9f7;border-radius:8px;font-size:13px;font-weight:700;margin:0 8px 8px 0">Download Invoice</a>` : "";
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head><body style="margin:0;background:#f3f4f8;font-family:Arial,Helvetica,sans-serif;color:#171923">
    <div style="display:none;max-height:0;overflow:hidden;color:transparent">Payment confirmed. Your order and invoice are ready.</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f8"><tr><td align="center" style="padding:30px 12px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 8px 28px rgba(23,25,35,.08)">
        <tr><td style="background:#5546c9;padding:30px 34px;color:#ffffff"><table role="presentation" width="100%"><tr><td><div style="font-size:21px;font-weight:800">FFDigital</div><div style="font-size:11px;color:#dcd8ff;margin-top:4px;letter-spacing:1px">DIGITAL PRODUCTS & SERVICES</div></td><td align="right"><span style="display:inline-block;background:#d9fae8;color:#087647;padding:7px 11px;border-radius:99px;font-size:11px;font-weight:800">PAYMENT CONFIRMED</span></td></tr></table></td></tr>
        <tr><td style="padding:34px">
          <h1 style="font-size:25px;line-height:1.25;margin:0 0 12px;color:#171923">Your order is ready</h1>
          <p style="font-size:15px;line-height:1.65;color:#5f6372;margin:0 0 24px">Hi ${customerName}, thank you for your purchase. Your payment was successful and your digital products are ready to download.</p>

          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f6ff;border:1px solid #e3e0fb;border-radius:12px;margin-bottom:26px"><tr>
            <td style="padding:17px"><div style="font-size:10px;color:#77738f;letter-spacing:.7px;font-weight:700">ORDER NUMBER</div><div style="font-size:14px;font-weight:800;margin-top:5px">${orderNumber}</div></td>
            <td style="padding:17px"><div style="font-size:10px;color:#77738f;letter-spacing:.7px;font-weight:700">ORDER DATE</div><div style="font-size:13px;font-weight:700;margin-top:5px">${orderDate} IST</div></td>
            <td align="right" style="padding:17px"><div style="font-size:10px;color:#77738f;letter-spacing:.7px;font-weight:700">TOTAL PAID</div><div style="font-size:15px;font-weight:800;margin-top:5px;color:#4f3fc0">${total}</div></td>
          </tr></table>

          <h2 style="font-size:17px;margin:0 0 6px">Download your order items</h2>
          <p style="font-size:12px;line-height:1.55;color:#747887;margin:0 0 14px">For security, each email link is private, time-limited and can be used once.</p>
          ${linkRows}

          <div style="margin:24px 0;padding:20px;background:#f7f6ff;border-radius:12px">
            <div style="font-size:15px;font-weight:800;margin-bottom:6px">Invoice ${invoiceNumber} & account</div>
            <div style="font-size:12px;line-height:1.55;color:#747887;margin-bottom:15px">A PDF invoice is attached to this email. You can also download it securely below.</div>
            ${invoiceButton}<a href="${escapeHtml(accountUrl)}" style="display:inline-block;color:#4f3fc0;text-decoration:none;padding:12px 8px;font-size:13px;font-weight:700">View My Account \u2192</a>
          </div>

          <div style="border-top:1px solid #ececf1;padding-top:22px;margin-top:26px"><div style="font-size:13px;font-weight:800;margin-bottom:10px">Important terms</div>
            <ul style="padding-left:18px;margin:0;color:#686c7b;font-size:11px;line-height:1.7"><li>Digital products are delivered electronically; no physical item will be shipped.</li><li>Links and purchased files are for the purchaser only and must not be shared, resold or redistributed.</li><li>Account download limits continue to apply after an email link is used or expires.</li><li>Refunds and support follow the Terms & Conditions and Refund Policy published on our website.</li></ul>
          </div>
        </td></tr>
        <tr><td style="background:#171923;padding:24px 34px;color:#b9bdc9;font-size:11px;line-height:1.6"><strong style="color:#ffffff">Need help?</strong> Contact <a href="mailto:${supportEmail}" style="color:#c8c1ff">${supportEmail}</a>.<br>Please keep this email private because it contains secure access links.</td></tr>
      </table>
    </td></tr></table>
  </body></html>`;
}
function buildPurchaseEmailText(order, links, options = {}) {
  const rows = links.map((link) => `${link.productTitle}: ${link.downloadUrl}
Expires: ${new Date(link.expiresAt).toISOString()}`).join("\n\n");
  const invoice = options.invoiceUrl ? `

Download invoice: ${options.invoiceUrl}` : "";
  return `Payment successful

Order: ${order.orderNumber || order.id}
Invoice: ${order.invoiceNumber || `INV-${order.orderNumber || order.id}`}
Amount paid: ${money(order.total ?? order.amount)}

Download your order items:
${rows}${invoice}

A PDF invoice is attached. Keep these private links secure. Terms and refund rules are available on our website.`;
}
async function sendPurchaseConfirmationEmail(order, links, options = {}) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  const to = String(order.customer?.email || order.customerEmail || "").trim();
  if (!apiKey || !from) {
    return { status: "not_configured", reason: "Resend environment variables are not configured." };
  }
  if (!to) {
    return { status: "failed", reason: "The order does not contain a customer email address." };
  }
  const invoice = await buildInvoicePdf(order);
  const orderNumber = String(order.orderNumber || order.id || "order");
  const safeOrderNumber = orderNumber.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80);
  const resend = new Resend(apiKey);
  const response = await resend.emails.send({
    from,
    to,
    subject: `Your order ${orderNumber} is ready`,
    html: buildPurchaseEmailHtml(order, links, options),
    text: buildPurchaseEmailText(order, links, options),
    attachments: [{
      filename: `invoice-${safeOrderNumber}.pdf`,
      content: invoice,
      contentType: "application/pdf"
    }],
    tags: [{ name: "order_id", value: safeOrderNumber || "order" }]
  }, {
    idempotencyKey: `purchase-confirmation/${safeOrderNumber || "order"}`
  });
  if (response.error || !response.data?.id) {
    return { status: "failed", reason: response.error?.message || "Resend did not accept the email." };
  }
  return { status: "sent", emailId: response.data.id };
}

// server/app.ts
runServerSeed().catch((err) => console.warn("Startup seed error:", err));
var CRON_SECRET = process.env.CRON_SECRET || "";
var getConfiguredAppUrl = () => {
  if (process.env.APP_URL) {
    try {
      const configured = new URL(process.env.APP_URL);
      if (configured.protocol === "https:" || process.env.NODE_ENV !== "production" && configured.protocol === "http:") {
        return configured.origin;
      }
    } catch {
    }
  }
  return "https://www.ffdigital.shop";
};
var getHostUrl = (req) => {
  if (process.env.APP_URL || process.env.NODE_ENV === "production") return getConfiguredAppUrl();
  const forwardedHost = req.headers["x-forwarded-host"];
  const host = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost || req.headers.host;
  const proto = req.headers["x-forwarded-proto"] || (req.secure ? "https" : "http");
  if (host) {
    const cleanHost = String(host).split(",")[0].trim();
    return `${proto}://${cleanHost}`.replace(/\/+$/, "");
  }
  return getConfiguredAppUrl();
};
var getPaymentRequestIp = (req) => {
  const forwarded = process.env.VERCEL ? req.headers["x-vercel-forwarded-for"] || req.headers["x-forwarded-for"] : void 0;
  const candidate = String(Array.isArray(forwarded) ? forwarded[0] : forwarded || req.ip || "").split(",")[0].trim();
  return isIP(candidate) ? candidate : "";
};
var getProductCatalog = async () => {
  const databaseProducts = await FirebaseRtdb.getAllProducts();
  return mergeProductCatalog(PRODUCTS, databaseProducts);
};
var app = express();
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false
}));
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || origin.replace(/\/+$/, "") === getConfiguredAppUrl()) {
      return callback(null, true);
    }
    if (process.env.NODE_ENV !== "production") {
      try {
        const url = new URL(origin);
        if (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)) {
          return callback(null, true);
        }
      } catch {
      }
    }
    return callback(null, false);
  },
  credentials: true
}));
app.use(cookieParser());
app.use(express.json({
  limit: "100kb",
  verify: (req, _res, buf) => {
    req.rawBody = buf.toString("utf8");
  }
}));
app.use(express.urlencoded({ extended: true }));
var authRateLimiter = async (req, res, next) => {
  try {
    const ip = (req.ip || req.headers["x-forwarded-for"] || "unknown").replace(/[\.\/]/g, "_");
    const now = Date.now();
    const windowMs = 15 * 60 * 1e3;
    const maxAttempts = 20;
    const key = `rateLimits/${ip}`;
    const record = await FirebaseRtdb.get(key);
    if (!record || now > record.resetTime) {
      await FirebaseRtdb.set(key, { count: 1, resetTime: now + windowMs });
      return next();
    }
    if (record.count >= maxAttempts) {
      return res.status(429).json({
        success: false,
        message: "Too many authentication attempts. Please try again after 15 minutes."
      });
    }
    record.count += 1;
    await FirebaseRtdb.set(key, record);
    next();
  } catch {
    res.status(503).json({ success: false, message: "Authentication is temporarily unavailable." });
  }
};
var requireAuth = async (req, res, next) => {
  const sid = req.cookies?.sid;
  if (!sid) {
    return res.status(401).json({ success: false, message: "Authentication session required." });
  }
  const payload = await AuthServiceServer.verifyOpaqueSession(sid);
  if (!payload || !payload.userId) {
    res.clearCookie("sid", { path: "/" });
    return res.status(401).json({ success: false, message: "Invalid or expired session. Please log in again." });
  }
  req.userId = payload.userId;
  req.userEmail = payload.email;
  req.username = payload.username;
  next();
};
var requireAdmin = async (req, res, next) => {
  await requireAuth(req, res, async () => {
    try {
      const profile = await FirebaseRtdb.getUserProfile(req.userId);
      if (!profile || profile.role !== "admin") {
        return res.status(403).json({ success: false, message: "Administrative privileges required for this action." });
      }
      next();
    } catch {
      return res.status(403).json({ success: false, message: "Administrative privileges required for this action." });
    }
  });
};
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: (/* @__PURE__ */ new Date()).toISOString() });
});
app.get("/api/firebase-status", async (req, res) => {
  const status = await FirebaseRtdb.testConnection();
  res.json({
    status: "ok",
    firebase: {
      connected: status.connected,
      mode: status.mode,
      ...process.env.NODE_ENV !== "production" ? { databaseUrl: status.url, error: status.error } : {}
    }
  });
});
app.get("/api/products", async (req, res) => {
  try {
    res.json({ success: true, products: await getProductCatalog() });
  } catch {
    if (process.env.NODE_ENV === "production") {
      return res.status(503).json({ success: false, message: "Product catalog is temporarily unavailable." });
    }
    res.json({ success: true, products: mergeProductCatalog(PRODUCTS, []) });
  }
});
app.get("/api/products/:slugOrId", async (req, res) => {
  try {
    const identifier = req.params.slugOrId.toLowerCase();
    const list = await getProductCatalog();
    const found = list.find((p) => p.id.toLowerCase() === identifier || p.slug.toLowerCase() === identifier);
    if (!found) {
      return res.status(404).json({ success: false, message: "Product not found." });
    }
    res.json({ success: true, product: found });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Failed to fetch product." });
  }
});
app.post("/api/newsletter/subscribe", authRateLimiter, async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ success: false, message: "Enter a valid email address." });
  }
  try {
    const key = crypto5.createHash("sha256").update(email).digest("hex");
    const path2 = `newsletterSubscribers/${key}`;
    const existing = await FirebaseRtdb.get(path2);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await FirebaseRtdb.set(path2, {
      email,
      subscribedAt: existing?.subscribedAt || now,
      lastConsentAt: now,
      status: "subscribed"
    });
    res.json({ success: true, message: "Your subscription was saved." });
  } catch {
    res.status(503).json({ success: false, message: "Could not save your subscription. Please retry." });
  }
});
app.use("/api/admin", requireAdmin, adminRouter);
var getSessionCookieOptions = (req, maxAge = 7 * 24 * 60 * 60 * 1e3) => {
  const isHttps = process.env.NODE_ENV === "production" || req.secure || req.headers["x-forwarded-proto"] === "https";
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? "none" : "lax",
    ...isHttps ? { partitioned: true } : {},
    path: "/",
    maxAge
  };
};
app.post("/api/auth/guest-checkout", authRateLimiter, async (req, res) => {
  try {
    const parsed = z2.object({
      name: z2.string().trim().min(2, "Please enter your full name (at least 2 characters).").max(100),
      email: z2.string().trim().email("Please enter a valid email address.").max(254),
      mobile: z2.string().trim().min(10, "Please enter a valid 10-digit Indian mobile number.").max(20)
    }).safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || "Please enter a valid name, email, and 10-digit mobile number.";
      return res.status(400).json({ success: false, message: firstIssue });
    }
    let existingUserId;
    const existingSid = req.cookies?.sid;
    if (existingSid) {
      const existingSession = await AuthServiceServer.verifyOpaqueSession(existingSid);
      if (existingSession?.userId) {
        existingUserId = existingSession.userId;
      }
    }
    const result = await AuthServiceServer.createOrUpdateGuestCustomer({
      name: parsed.data.name,
      email: parsed.data.email,
      mobile: parsed.data.mobile,
      existingUserId
    });
    if (!result.success || !result.user) {
      return res.status(400).json(result);
    }
    const guestTtlMs = 90 * 24 * 60 * 60 * 1e3;
    const rawToken = await AuthServiceServer.createOpaqueSession(
      result.user.id,
      result.user.email,
      result.user.username,
      req.ip,
      req.headers["user-agent"],
      guestTtlMs
    );
    res.cookie("sid", rawToken, getSessionCookieOptions(req, guestTtlMs));
    res.json({ success: true, message: result.message, user: result.user });
  } catch {
    res.status(500).json({ success: false, message: "Could not prepare checkout session. Please try again." });
  }
});
app.post("/api/auth/register", authRateLimiter, async (req, res) => {
  try {
    const { mobile, email, password, confirmPassword, name } = req.body;
    const result = await AuthServiceServer.register({ mobile, email, password, confirmPassword, name });
    if (!result.success) {
      return res.status(400).json(result);
    }
    const rawToken = await AuthServiceServer.createOpaqueSession(
      result.user.id,
      result.user.email,
      result.user.username,
      req.ip,
      req.headers["user-agent"]
    );
    res.cookie("sid", rawToken, getSessionCookieOptions(req));
    res.status(201).json({ success: true, message: result.message, user: result.user });
  } catch (err) {
    res.status(500).json({ success: false, message: "Registration failed." });
  }
});
app.post("/api/auth/login", authRateLimiter, async (req, res) => {
  try {
    const { identifier, password } = req.body;
    const result = await AuthServiceServer.login(identifier, password);
    if (!result.success) {
      return res.status(401).json(result);
    }
    const rawToken = await AuthServiceServer.createOpaqueSession(
      result.user.id,
      result.user.email,
      result.user.username,
      req.ip,
      req.headers["user-agent"]
    );
    res.cookie("sid", rawToken, getSessionCookieOptions(req));
    res.json({ success: true, message: "Login successful.", user: result.user });
  } catch (err) {
    res.status(500).json({ success: false, message: "Invalid login credentials." });
  }
});
app.post("/api/auth/forgot-password", authRateLimiter, async (req, res) => {
  try {
    const { email, mobile, newPassword, confirmNewPassword } = req.body;
    const result = await AuthServiceServer.resetPasswordWithEmailAndMobile({ email, mobile, newPassword, confirmNewPassword });
    res.status(result.success ? 200 : 400).json(result);
  } catch {
    res.status(503).json({ success: false, message: "Password reset is temporarily unavailable." });
  }
});
app.get("/api/auth/me", requireAuth, async (req, res) => {
  try {
    const profile = await FirebaseRtdb.getUserProfile(req.userId);
    if (!profile) {
      return res.status(404).json({ success: false, message: "User profile not found." });
    }
    res.json({ success: true, user: profile });
  } catch {
    res.status(500).json({ success: false, message: "Failed to fetch profile." });
  }
});
app.post("/api/auth/logout", async (req, res) => {
  try {
    const sid = req.cookies?.sid;
    if (sid) {
      await AuthServiceServer.destroyOpaqueSession(sid);
    }
    res.clearCookie("sid", getSessionCookieOptions(req, 0));
    res.json({ success: true, message: "Logged out successfully." });
  } catch {
    res.clearCookie("sid", getSessionCookieOptions(req, 0));
    res.json({ success: true, message: "Logged out successfully." });
  }
});
app.get("/api/user/sync-all", requireAuth, async (req, res) => {
  try {
    const userId = req.userId;
    const [profile, cart, wishlist, orders, downloads, settings] = await Promise.all([
      FirebaseRtdb.getUserProfile(userId),
      FirebaseRtdb.getUserCart(userId),
      FirebaseRtdb.getUserWishlist(userId),
      FirebaseRtdb.getUserOrders(userId),
      FirebaseRtdb.getUserDownloads(userId),
      FirebaseRtdb.getUserSettings(userId)
    ]);
    res.json({ success: true, data: { profile, cart, wishlist, orders, downloads, settings } });
  } catch {
    res.status(500).json({ success: false, message: "Failed to sync user data." });
  }
});
app.put("/api/user/profile", requireAuth, async (req, res) => {
  const parsed = z2.object({
    name: z2.string().trim().min(2).max(100).optional(),
    company: z2.string().trim().max(150).optional(),
    country: z2.string().trim().min(2).max(100).optional()
  }).strict().safeParse(req.body);
  if (!parsed.success || Object.keys(parsed.data || {}).length === 0) {
    return res.status(400).json({ success: false, message: "Only name, company and country can be updated." });
  }
  try {
    const profile = await FirebaseRtdb.getUserProfile(req.userId);
    if (!profile) return res.status(404).json({ success: false, message: "Account not found." });
    const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    await FirebaseRtdb.updateUserProfile(req.userId, { ...parsed.data, updatedAt });
    res.json({ success: true, user: { ...profile, ...parsed.data, updatedAt } });
  } catch {
    res.status(503).json({ success: false, message: "Could not save profile changes." });
  }
});
function normalizeSavedCart(items) {
  if (!Array.isArray(items)) return [];
  const byProduct = /* @__PURE__ */ new Map();
  for (const item of items) {
    const id = item?.product?.id || item?.productId;
    if (typeof id !== "string" || !id || byProduct.has(id)) continue;
    byProduct.set(id, { ...item, quantity: 1 });
  }
  return [...byProduct.values()];
}
app.get("/api/user/cart", requireAuth, async (req, res) => {
  try {
    const items = normalizeSavedCart(await FirebaseRtdb.getUserCart(req.userId));
    res.json({ success: true, items });
  } catch {
    res.status(500).json({ success: false, message: "Failed to fetch cart." });
  }
});
app.post("/api/user/cart", requireAuth, async (req, res) => {
  try {
    const items = normalizeSavedCart(req.body.items);
    await FirebaseRtdb.setUserCart(req.userId, items);
    res.json({ success: true, items });
  } catch {
    res.status(500).json({ success: false, message: "Failed to save cart." });
  }
});
app.get("/api/user/wishlist", requireAuth, async (req, res) => {
  try {
    const items = await FirebaseRtdb.getUserWishlist(req.userId);
    res.json({ success: true, items });
  } catch {
    res.status(500).json({ success: false, message: "Failed to fetch wishlist." });
  }
});
app.post("/api/user/wishlist", requireAuth, async (req, res) => {
  try {
    const { items } = req.body;
    await FirebaseRtdb.setUserWishlist(req.userId, items || []);
    res.json({ success: true, items });
  } catch {
    res.status(500).json({ success: false, message: "Failed to save wishlist." });
  }
});
app.get("/api/user/orders", requireAuth, async (req, res) => {
  try {
    const orders = await FirebaseRtdb.getUserOrders(req.userId);
    res.json({ success: true, orders });
  } catch {
    res.status(500).json({ success: false, message: "Failed to fetch orders." });
  }
});
app.get("/api/user/downloads", requireAuth, async (req, res) => {
  try {
    const downloads = await FirebaseRtdb.getUserDownloads(req.userId);
    const checked = await Promise.all(downloads.map(async (download) => {
      if (!download?.orderId || !download?.productId) return null;
      const order = await FirebaseRtdb.getGlobalOrder(download.orderId);
      return isPaidOrderForProduct(order, req.userId, download.productId) ? download : null;
    }));
    res.set("Cache-Control", "private, no-store, max-age=0");
    res.json({ success: true, downloads: checked.filter(Boolean) });
  } catch {
    res.status(503).json({ success: false, message: "Could not fetch downloads." });
  }
});
app.get("/api/orders/:orderId", requireAuth, async (req, res) => {
  try {
    const order = await FirebaseRtdb.getUserOrderById(req.userId, req.params.orderId);
    if (!order) return res.status(404).json({ success: false, message: "Order not found." });
    res.set("Cache-Control", "private, no-store, max-age=0");
    res.json({ success: true, order });
  } catch {
    res.status(500).json({ success: false, message: "Failed to fetch order." });
  }
});
app.get("/api/orders/:orderId/invoice", requireAuth, async (req, res) => {
  try {
    const order = await FirebaseRtdb.getUserOrderById(req.userId, req.params.orderId);
    if (!order) return res.status(404).send("Order not found.");
    if (String(order.paymentStatus).toUpperCase() !== "PAID" || order.paymentProvider !== "SabPaisa" || !order.transactionId) {
      return res.status(403).send("A verified paid order is required for an invoice.");
    }
    const invoice = await buildInvoicePdf(order);
    const invoiceNumber = String(order.invoiceNumber || `INV-${order.id}`).replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="invoice-${invoiceNumber}.pdf"`);
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    return res.status(200).send(invoice);
  } catch {
    return res.status(503).send("Invoice is temporarily unavailable.");
  }
});
var handleOrderCreation = async (req, res) => {
  const requestId = generateRequestId();
  try {
    const userId = req.userId;
    const { items, customer, discountCode, paymentMethod } = req.body;
    const buyerProfile = await FirebaseRtdb.getUserProfile(userId);
    const buyerEmail = String(buyerProfile?.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail)) {
      return res.status(400).json({ success: false, message: "Add a valid email to your account before checkout.", requestId });
    }
    if (customer?.email && String(customer.email).trim().toLowerCase() !== buyerEmail) {
      return res.status(400).json({ success: false, message: "Checkout email must match your account email.", requestId });
    }
    if (customer?.country && String(customer.country).trim().toLowerCase() !== "india") {
      return res.status(400).json({ success: false, message: "Only India is supported for this checkout.", requestId });
    }
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: "Cart items are required.", requestId });
    }
    let calculatedSubtotal = 0;
    const validatedItems = [];
    const orderedProductIds = /* @__PURE__ */ new Set();
    let primaryProductId = "";
    let primaryProductName = "";
    const productList = await getProductCatalog();
    for (const ci of items) {
      const rawId = ci?.productId || ci?.product?.id || ci?.id;
      const matchedProduct = productList.find((p) => p.id === rawId || p.slug === rawId);
      if (!matchedProduct) {
        return res.status(400).json({ success: false, message: `Unknown product ID: ${rawId}`, requestId });
      }
      const quantity = ci.quantity ?? 1;
      if (quantity !== 1 && quantity !== "1" || orderedProductIds.has(matchedProduct.id)) {
        return res.status(400).json({ success: false, message: "Each product can be ordered only once per order.", requestId });
      }
      orderedProductIds.add(matchedProduct.id);
      if (!primaryProductId) {
        primaryProductId = matchedProduct.id;
        primaryProductName = matchedProduct.title;
      }
      const serverPrice = matchedProduct.price;
      calculatedSubtotal += serverPrice;
      validatedItems.push({
        productId: matchedProduct.id,
        productTitle: matchedProduct.title,
        productSlug: matchedProduct.slug,
        productImage: matchedProduct.image,
        category: matchedProduct.categoryLabel || matchedProduct.category,
        productType: matchedProduct.productType || "DOWNLOAD",
        price: serverPrice,
        quantity: 1,
        downloadUrl: `/api/downloads/${matchedProduct.id}`,
        fileSize: matchedProduct.fileSize || "12.4 MB",
        version: matchedProduct.version || "v1.2.0",
        fileFormat: matchedProduct.fileFormat || "ZIP",
        downloadStatus: "UNAVAILABLE",
        downloadLimit: 10,
        downloadCount: 0,
        product: matchedProduct
      });
    }
    let calculatedDiscount = 0;
    if (discountCode) {
      const coupon = COUPONS.find((c) => c.code.toUpperCase() === String(discountCode).toUpperCase());
      if (coupon) {
        const nowMs = Date.now();
        const isActive = coupon.active !== false;
        const isNotExpired = !coupon.expiresAt || new Date(coupon.expiresAt).getTime() > nowMs;
        const meetsMinSpend = !coupon.minSpend || calculatedSubtotal >= coupon.minSpend;
        if (isActive && isNotExpired && meetsMinSpend) {
          calculatedDiscount = Math.round(calculatedSubtotal * coupon.discountPercent / 100);
        }
      }
    }
    const calculatedTotal = Math.max(0, calculatedSubtotal - calculatedDiscount);
    if (!Number.isFinite(calculatedTotal) || calculatedTotal <= 0) {
      return res.status(400).json({ success: false, message: "Order total must be a positive amount.", requestId });
    }
    const todayStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
    const randomHex = crypto5.randomBytes(9).toString("hex").toUpperCase();
    const orderId = `LN-${todayStr}-${randomHex}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const newOrder = {
      id: orderId,
      orderId,
      orderNumber: orderId,
      userId,
      date: now.split("T")[0],
      createdAt: now,
      updatedAt: now,
      customerEmail: buyerEmail,
      customerName: customer?.fullName || "Customer",
      productId: primaryProductId,
      productNameSnapshot: primaryProductName,
      status: "PENDING",
      paymentStatus: "PENDING",
      orderStatus: "PENDING",
      deliveryStatus: "PENDING",
      downloadStatus: "UNAVAILABLE",
      amount: calculatedTotal,
      currency: "INR",
      customer: {
        fullName: customer?.fullName || "Customer",
        email: buyerEmail,
        phone: customer?.phone || "",
        company: customer?.company || "",
        country: "India"
      },
      items: validatedItems,
      subtotal: calculatedSubtotal,
      discount: calculatedDiscount,
      discountCode: discountCode || "",
      tax: 0,
      total: calculatedTotal,
      paymentMethod: paymentMethod || "Card / UPI Gateway",
      checkoutStartedAt: now,
      requestId
    };
    await FirebaseRtdb.saveGlobalOrder(newOrder);
    await AuditLogger.log({
      requestId,
      userId,
      orderId,
      productId: primaryProductId,
      eventType: "ORDER_CREATED",
      eventStatus: "SUCCESS",
      source: "API",
      metadata: { amount: calculatedTotal, currency: "INR", itemsCount: validatedItems.length },
      ip: req.ip,
      userAgent: req.headers["user-agent"]
    });
    res.status(201).json({ success: true, order: newOrder, requestId });
  } catch (err) {
    res.status(500).json({ success: false, message: "Failed to create order.", requestId });
  }
};
app.post("/api/orders/create", requireAuth, handleOrderCreation);
app.post("/api/user/orders", requireAuth, handleOrderCreation);
app.post("/api/payments/sabpaisa/initiate", requireAuth, async (req, res) => {
  try {
    const { orderId, agreeTerms } = req.body;
    const userId = req.userId;
    const spConfig = getSabpaisaConfigFromEnv();
    if (!isSabpaisaConfigured(spConfig)) {
      return res.status(503).json({ success: false, message: "SabPaisa payment gateway is not configured yet." });
    }
    if (!orderId) {
      return res.status(400).json({ success: false, message: "Order ID is required." });
    }
    if (agreeTerms !== true) {
      return res.status(400).json({ success: false, message: "You must accept the terms before starting payment." });
    }
    const order = await FirebaseRtdb.getUserOrderById(userId, orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found." });
    }
    if (String(order.customer?.country || "").trim().toLowerCase() !== "india") {
      return res.status(400).json({ success: false, message: "Only India is supported for this checkout." });
    }
    if (String(order.paymentStatus).toUpperCase() === "PAID" || ["REFUNDED", "REVOKED", "CANCELLED"].includes(String(order.status).toUpperCase()) || order.deliveryStatus === "REVOKED") {
      return res.status(400).json({ success: false, message: "This order cannot be paid again." });
    }
    if (order.sabpaisaClientTxnId || order.transactionId) {
      return res.status(409).json({
        success: false,
        message: "Payment was already started for this order. Verify its status before starting a new checkout."
      });
    }
    const rawPhone = order.customer?.phone || order.customerPhone || "";
    const phone = sanitizePhoneNumber(rawPhone);
    if (!phone || phone.length !== 10) {
      return res.status(400).json({ success: false, message: "Valid 10-digit mobile number is required for payment." });
    }
    const amountObj = toSabpaisaAmountPaise(order.total ?? order.amount ?? 0);
    if (!amountObj.valid) {
      return res.status(400).json({ success: false, message: "Invalid order amount. Amount must be a positive number." });
    }
    const amountPaise = amountObj.paise;
    const clientTxnId = `${order.orderNumber || "ORD"}_${Date.now()}`.replace(/[^a-zA-Z0-9_-]/g, "").substring(0, 35);
    const rawName = order.customer?.fullName || order.customerName || "Customer";
    const payerName = sanitizeFieldText(String(rawName), 60, "Customer");
    const email = String(order.customer?.email || order.customerEmail || req.userEmail || "").trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      return res.status(400).json({ success: false, message: "A valid customer email is required for payment." });
    }
    const initiatedAt = (/* @__PURE__ */ new Date()).toISOString();
    const buyerIp = getPaymentRequestIp(req);
    const baseAppUrl = getHostUrl(req);
    const returnUrl = `${baseAppUrl}/api/payments/sabpaisa/callback`;
    const spReq = buildSabpaisaCreatePaymentRequest({
      payerName,
      payerEmail: email,
      payerMobile: phone,
      merchantTxnId: clientTxnId,
      amountPaise,
      returnUrl,
      config: spConfig
    });
    let spRes;
    try {
      spRes = await fetch(spReq.url, {
        method: "POST",
        headers: spReq.headers,
        body: JSON.stringify(spReq.body),
        signal: AbortSignal.timeout(12e3)
      });
    } catch {
      return res.status(502).json({
        success: false,
        message: "Could not reach SabPaisa payment gateway. Please try again."
      });
    }
    let spJson = null;
    try {
      spJson = await spRes.json();
    } catch {
      spJson = null;
    }
    const rawCheckoutUrl = String(
      spJson?.checkoutUrl || spJson?.data?.checkoutUrl || spJson?.paymentUrl || spJson?.data?.paymentUrl || ""
    ).trim();
    const paymentId = String(
      spJson?.paymentId || spJson?.data?.paymentId || spJson?.transaction_id || spJson?.data?.transaction_id || ""
    ).trim();
    const sessionSecret = typeof spJson?.clientSecret === "string" ? spJson.clientSecret.trim() :
      typeof spJson?.data?.clientSecret === "string" ? spJson.data.clientSecret.trim() : "";
    let validatedCheckoutUrl = "";
    if (rawCheckoutUrl) {
      try {
        const parsed = new URL(rawCheckoutUrl);
        const checkoutHost = parsed.hostname.toLowerCase();
        if (parsed.protocol === "https:" && !parsed.username && !parsed.password &&
            (checkoutHost === "sabpaisa.in" || checkoutHost.endsWith(".sabpaisa.in"))) {
          if (sessionSecret) parsed.searchParams.set("clientSecret", sessionSecret);
          if (parsed.searchParams.get("clientSecret")?.trim()) {
            validatedCheckoutUrl = parsed.toString();
          }
        }
      } catch {
        validatedCheckoutUrl = "";
      }
    }

    if (!spRes.ok || !validatedCheckoutUrl) {
      return res.status(502).json({
        success: false,
        message: 'SabPaisa did not return a valid checkout session. Please try again.',
      });
    }

    order.customer = { ...order.customer, country: "India" };
    order.paymentInitiatedAt = initiatedAt;
    order.paymentInitiationIp = buyerIp || null;
    order.termsAccepted = true;
    order.termsAcceptedAt = initiatedAt;
    order.termsAcceptedPolicies = ["terms", "refund", "privacy"];
    order.termsDocumentUrl = `${baseAppUrl}/terms`;
    order.transactionId = clientTxnId;
    order.sabpaisaClientTxnId = clientTxnId;
    if (paymentId) order.sabpaisaPaymentId = paymentId;
    order.paymentProvider = "SabPaisa";
    order.status = "PENDING_PAYMENT";
    order.paymentStatus = "PENDING";
    await FirebaseRtdb.saveGlobalOrder(order);
    await AuditLogger.log({
      requestId: generateRequestId(),
      userId,
      orderId: order.id,
      eventType: "SABPAISA_INITIATED",
      eventStatus: "PENDING",
      source: "API",
      metadata: {
        clientTxnId,
        paymentId: paymentId || void 0,
        amountPaise,
        environment: spConfig.env
      },
      ip: buyerIp || req.ip,
      userAgent: req.headers["user-agent"]
    }).catch(() => void 0);
    res.set('Cache-Control', 'private, no-store');
    return res.json({
      success: true,
      checkoutUrl: validatedCheckoutUrl,
      paymentId: paymentId || void 0,
      environment: spConfig.env,
      orderId: order.id,
      clientTxnId
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: "SabPaisa payment initiation failed." });
  }
});
var fulfillPaidOrder = async (order) => {
  if (String(order.paymentStatus).toUpperCase() !== "PAID" || !order.userId || !Array.isArray(order.items) || !order.items.length || ["REFUNDED", "REVOKED", "CANCELLED"].includes(String(order.status).toUpperCase()) || order.deliveryStatus === "REVOKED") return;
  const purchases = await FirebaseRtdb.getUserPurchases(order.userId);
  const downloads = await FirebaseRtdb.getUserDownloads(order.userId);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  for (const item of order.items) {
    const purchaseId = `pur_${order.id}_${item.productId}`;
    const downloadId = `dl_${order.id}_${item.productId}`;
    if (!purchases.some((purchase) => purchase.purchaseId === purchaseId && purchase.accessStatus === "active")) {
      await FirebaseRtdb.savePurchase(order.userId, purchaseId, {
        purchaseId,
        userId: order.userId,
        orderId: order.id,
        productId: item.productId,
        productTitle: item.productTitle,
        purchasedAt: order.paymentVerifiedAt || now,
        deliveredAt: now,
        invoiceNumber: order.invoiceNumber,
        accessStatus: "active",
        downloadLimit: 10,
        downloadCount: 0
      });
    }
    if (!downloads.some((download) => download.downloadId === downloadId)) {
      await FirebaseRtdb.saveUserDownload(order.userId, downloadId, {
        id: downloadId,
        downloadId,
        orderId: order.id,
        productId: item.productId,
        productTitle: item.productTitle,
        status: "AVAILABLE",
        createdAt: now,
        deliveredAt: now,
        downloadUrl: item.downloadUrl,
        fileSize: item.fileSize,
        fileFormat: item.fileFormat
      });
    }
  }
  order.fulfillmentStatus = "READY";
  order.fulfilledAt = order.fulfilledAt || now;
  order.deliveredAt = order.deliveredAt || now;
  order.deliveryStatus = "DELIVERED";
  order.downloadStatus = "AVAILABLE";
  order.items = order.items.map((item) => ({ ...item, downloadStatus: "AVAILABLE" }));
  await FirebaseRtdb.saveGlobalOrder(order);
};
var createPurchaseEmailLinks = async (order) => {
  const createdAt = Date.now();
  const expiresAt = createdAt + getPurchaseEmailLinkTtlMs();
  const links = [];
  const linkedProductIds = /* @__PURE__ */ new Set();
  for (const item of order.items || []) {
    if (!item.productId || linkedProductIds.has(item.productId)) continue;
    linkedProductIds.add(item.productId);
    const rawToken = createEmailDownloadToken();
    const tokenHash = hashEmailDownloadToken(rawToken);
    const purchaseId = `pur_${order.id}_${item.productId}`;
    await FirebaseRtdb.set(`emailDownloadTokens/${tokenHash}`, {
      tokenHash,
      userId: order.userId,
      orderId: order.id,
      purchaseId,
      productId: item.productId,
      productTitle: item.productTitle || item.productId || "Digital Product",
      createdAt,
      expiresAt,
      used: false
    });
    links.push({
      productId: item.productId,
      productTitle: item.productTitle || item.productId || "Digital Product",
      downloadUrl: buildEmailDownloadUrl(rawToken),
      expiresAt
    });
  }
  return links;
};
var createPurchaseInvoiceLink = async (order) => {
  const rawToken = createEmailDownloadToken();
  const tokenHash = hashEmailDownloadToken(rawToken);
  const createdAt = Date.now();
  await FirebaseRtdb.set(`invoiceDownloadTokens/${tokenHash}`, {
    tokenHash,
    userId: order.userId,
    orderId: order.id,
    createdAt,
    expiresAt: createdAt + getPurchaseEmailLinkTtlMs(),
    downloadCount: 0,
    downloadLimit: 10
  });
  return buildInvoiceDownloadUrl(rawToken);
};
var sendPurchaseEmailSafely = async (order) => {
  if (order.emailDelivery?.status === "sent") return;
  if (order.deliveryStatus !== "DELIVERED" || !order.fulfilledAt) return;
  const attemptedAt = (/* @__PURE__ */ new Date()).toISOString();
  const previousAttempts = Number(order.emailDelivery?.attempts || 0);
  try {
    if (!process.env.RESEND_API_KEY?.trim() || !process.env.RESEND_FROM_EMAIL?.trim()) {
      order.emailDelivery = {
        status: "not_configured",
        attempts: previousAttempts,
        lastAttemptAt: attemptedAt,
        message: "Resend is not configured."
      };
      await FirebaseRtdb.saveGlobalOrder(order);
      return;
    }
    if (!String(order.customer?.email || order.customerEmail || "").trim()) {
      order.emailDelivery = {
        status: "failed",
        attempts: previousAttempts,
        lastAttemptAt: attemptedAt,
        message: "The order does not contain a customer email address."
      };
      await FirebaseRtdb.saveGlobalOrder(order);
      return;
    }
    const links = await createPurchaseEmailLinks(order);
    const invoiceUrl = await createPurchaseInvoiceLink(order);
    const result = await sendPurchaseConfirmationEmail(order, links, { invoiceUrl });
    order.emailDelivery = {
      status: result.status,
      attempts: previousAttempts + 1,
      lastAttemptAt: attemptedAt,
      ...result.status === "sent" ? { sentAt: attemptedAt, emailId: result.emailId } : {},
      ...result.reason ? { message: result.reason.slice(0, 240) } : {}
    };
    await FirebaseRtdb.saveGlobalOrder(order);
  } catch (error) {
    order.emailDelivery = {
      status: "failed",
      attempts: previousAttempts + 1,
      lastAttemptAt: attemptedAt,
      message: String(error?.message || "Purchase email delivery failed.").slice(0, 240)
    };
    try {
      await FirebaseRtdb.saveGlobalOrder(order);
    } catch {
    }
  }
};
async function completeVerifiedSabpaisaOrder(orderId, sabpaisaTxnId, source, bankTxnId) {
  const order = await FirebaseRtdb.getGlobalOrder(orderId);
  if (!order) return { success: false, message: "Order not found." };
  if (["REFUNDED", "REVOKED", "CANCELLED"].includes(String(order.status).toUpperCase()) || order.deliveryStatus === "REVOKED") {
    return { success: false, status: "REVOKED", orderId, message: "Order access has been revoked." };
  }
  if (String(order.paymentStatus).toUpperCase() === "PAID") {
    if (order.paymentProvider !== "SabPaisa" || !order.transactionId) {
      return { success: false, status: "PENDING", orderId, message: "Payment must be verified with SabPaisa." };
    }
    const needsInvoiceMetadata = !order.invoiceNumber || !order.paymentVerifiedAt;
    order.invoiceNumber ||= `INV-${order.id}`;
    order.paymentVerifiedAt ||= order.updatedAt || (/* @__PURE__ */ new Date()).toISOString();
    if (needsInvoiceMetadata) await FirebaseRtdb.saveGlobalOrder(order);
  } else {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    order.status = "PAID";
    order.paymentStatus = "PAID";
    order.orderStatus = "PAID";
    order.deliveryStatus = "PENDING";
    order.downloadStatus = "UNAVAILABLE";
    order.paymentVerifiedAt = now;
    order.invoiceNumber ||= `INV-${order.id}`;
    order.transactionId = sabpaisaTxnId;
    order.sabpaisaTxnId = sabpaisaTxnId;
    if (bankTxnId && bankTxnId !== "null") order.sabpaisaBankTxnId = bankTxnId;
    order.paymentId = sabpaisaTxnId;
    order.paymentProvider = "SabPaisa";
    order.updatedAt = now;
    await FirebaseRtdb.saveGlobalOrder(order);
    try {
      await AuditLogger.log({
        requestId: generateRequestId(),
        userId: order.userId,
        orderId: order.id,
        eventType: "SABPAISA_VERIFICATION_SUCCESS",
        eventStatus: "SUCCESS",
        source,
        metadata: { sabpaisaTxnId, amount: Number(order.total).toFixed(2) }
      });
    } catch (error) {
      console.error("Payment audit log needs repair:", order.id, error);
    }
  }
  try {
    await fulfillPaidOrder(order);
    await sendPurchaseEmailSafely(order);
  } catch (error) {
    console.error("Paid order fulfillment needs retry:", order.id, error);
  }
  return {
    success: true,
    status: "PAID",
    orderId: order.id,
    message: order.deliveryStatus === "DELIVERED" ? "Payment confirmed." : "Payment confirmed. Delivery is still being prepared."
  };
}
async function verifyAndSyncSabpaisaOrder(orderIdOrTxnId, source = "SABPAISA_RECONCILE") {
  const spConfig = getSabpaisaConfigFromEnv();
  if (!isSabpaisaConfigured(spConfig)) {
    return { success: false, message: "SabPaisa payment gateway is not configured yet." };
  }
  const globalOrder = await FirebaseRtdb.getGlobalOrder(orderIdOrTxnId);
  if (!globalOrder) {
    return { success: false, message: "Order not found" };
  }
  if (["REFUNDED", "REVOKED", "CANCELLED"].includes(String(globalOrder.status).toUpperCase()) || globalOrder.deliveryStatus === "REVOKED") {
    return { success: false, status: "REVOKED", orderId: globalOrder.id, message: "Order access has been revoked." };
  }
  if (String(globalOrder.paymentStatus).toUpperCase() === "PAID") {
    return completeVerifiedSabpaisaOrder(globalOrder.id, globalOrder.transactionId, source);
  }
  const merchantTxnId = globalOrder.sabpaisaClientTxnId || globalOrder.transactionId || globalOrder.orderNumber || globalOrder.id;
  const expectedAmount = toSabpaisaAmountPaise(globalOrder.total ?? globalOrder.amount ?? 0);
  const enqReq = buildSabpaisaEnquiryRequest({
    merchantTxnId,
    amountPaise: expectedAmount.valid ? expectedAmount.paise : void 0,
    config: spConfig
  });
  let verifyRes;
  try {
    verifyRes = await fetch(enqReq.url, {
      method: "POST",
      headers: enqReq.headers,
      body: JSON.stringify(enqReq.body),
      signal: AbortSignal.timeout(1e4)
    });
  } catch {
    return { success: false, status: "PENDING", orderId: globalOrder.id, retryable: true, message: "Payment gateway verification is unavailable. Please retry." };
  }
  if (!verifyRes.ok) {
    return { success: false, status: "PENDING", orderId: globalOrder.id, retryable: true, message: "Payment gateway verification is unavailable. Please retry." };
  }
  let verifyData;
  try {
    verifyData = await verifyRes.json();
  } catch {
    return { success: false, status: "PENDING", orderId: globalOrder.id, retryable: true, message: "Payment gateway response could not be verified. Please retry." };
  }
  const data = verifyData?.data && typeof verifyData.data === "object" ? verifyData.data : verifyData;
  if (!data || typeof data !== "object") {
    return { success: false, status: "PENDING", orderId: globalOrder.id, message: "Payment has not been verified for this order." };
  }
  // Enquiry returns paidAmount/requestAmount in rupees and amountPaise in paise.
  const gatewayStatus = String(data.status || '').trim().toUpperCase();
  const terminalFailure = ['FAILED','FAILURE','EXPIRED','TIMEOUT','ABORTED','CANCELLED','USER_CANCELLED'].includes(gatewayStatus);
  const requestedPaise = data.amountPaise ?? data.amount;
  const requestedRupees = data.requestAmount ?? data.request_amount;
  const paidRupees = data.paidAmount ?? data.paid_amount;
  const amountValue = terminalFailure
    ? (requestedPaise ?? requestedRupees)
    : paidRupees;
  const amountUnit = terminalFailure && requestedPaise !== undefined ? 'paise' : 'rupees';
  if (data.currency && String(data.currency).toUpperCase() !== 'INR') {
    return { success: false, status: 'PENDING', orderId: globalOrder.id, message: 'Payment currency could not be verified.' };
  }
  const payment = {
    merchantTxnId: String(data.merchantTxnId || data.merchant_txn_id || "").trim(),
    paymentId: String(data.paymentId || data.txn_id || data.transaction_id || "").trim() || void 0,
    txnId: String(data.txnId || data.txn_id || data.transaction_id || data.paymentId || "").trim() || void 0,
    bankTxnId: String(data.bankTxnId || data.bank_txn_id || "").trim() || void 0,
    status: String(data.status || verifyData?.status || "").trim(),
    statusCode: String(data.statusCode || verifyData?.statusCode || "").trim() || void 0,
    amountValue,
    amountUnit: amountUnit,
    paymentMode: String(data.paymentMode || data.payment_mode || "").trim() || void 0
  };
  if (!matchesSabpaisaPaymentIdentity(payment, globalOrder)) {
    return { success: false, status: "PENDING", orderId: globalOrder.id, message: "Payment has not been verified for this order." };
  }
  if (isSabpaisaFailure(payment)) {
    const latestOrder = await FirebaseRtdb.getGlobalOrder(globalOrder.id);
    if (latestOrder?.paymentStatus === "PAID" && latestOrder.paymentProvider === "SabPaisa" && latestOrder.transactionId) {
      return verifyAndSyncSabpaisaOrder(globalOrder.id, source);
    }
    const status = gatewayStatus === 'EXPIRED' || gatewayStatus === 'TIMEOUT' ? 'EXPIRED' : 'FAILED';
    return { success: false, status, orderId: globalOrder.id, message: status === 'EXPIRED' ? 'The payment session has expired.' : 'SabPaisa reported an unsuccessful payment.' };
  }
  if (!matchesVerifiedSabpaisaPayment(payment, globalOrder)) {
    return { success: false, status: "PENDING", orderId: globalOrder.id, message: "Payment is still pending at SabPaisa." };
  }
  return completeVerifiedSabpaisaOrder(
    globalOrder.id,
    payment.txnId || payment.paymentId || merchantTxnId,
    source,
    payment.bankTxnId
  );
}
var recordPaymentNotification = async (req, order, record, source) => {
  try {
    await AuditLogger.log({
      requestId: generateRequestId(),
      userId: order.userId,
      orderId: order.id,
      eventType: source === "SABPAISA_WEBHOOK" ? "WEBHOOK_RECEIVED" : "SABPAISA_CALLBACK_RECEIVED",
      eventStatus: "PENDING",
      source,
      metadata: {
        clientTxnId: record.merchantTxnId,
        sabpaisaTxnId: record.txnId || record.paymentId,
        statusCode: record.statusCode,
        gatewayStatus: String(record.status || record.event || "").slice(0, 40)
      },
      ip: getPaymentRequestIp(req),
      userAgent: req.headers["user-agent"]
    });
  } catch (error) {
    console.error("Payment notification audit could not be saved:", order.id, error);
  }
};
var handleSabpaisaCallback = async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  res.set('Referrer-Policy', 'no-referrer');
  let verifiedOrderId;
  const redirect = (status, orderId) => res.redirect(303,
    `${getConfiguredAppUrl()}/checkout?status=${status}${orderId ? '&orderId=' + encodeURIComponent(orderId) : ''}`);
  try {
    const spConfig = getSabpaisaConfigFromEnv();
    if (!isSabpaisaConfigured(spConfig)) return redirect('unknown');
    const rawParams = { ...(req.query || {}), ...(req.body && typeof req.body === 'object' ? req.body : {}) };
    const merchantTxnId = typeof rawParams.merchant_txn_id === 'string' ? rawParams.merchant_txn_id.trim() : '';
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(merchantTxnId)) return redirect('unknown');
    const signatureValid = verifySabpaisaReturnSignature(rawParams, spConfig.secretKey);
    const globalOrder = await FirebaseRtdb.getGlobalOrder(merchantTxnId);
    if (!globalOrder || globalOrder.sabpaisaClientTxnId !== merchantTxnId) return redirect('unknown');
    // A mismatched or missing signature never authorizes callback data. An existing
    // owning browser session may independently reconcile its saved order instead.
    if (!signatureValid) {
      const sid = req.cookies?.sid;
      const session = sid ? await AuthServiceServer.verifyOpaqueSession(sid) : null;
      if (!session || session.userId !== globalOrder.userId) return redirect('unknown');
    }
    verifiedOrderId = globalOrder.id;
    if (signatureValid) {
      const status = String(rawParams.status || '').toUpperCase();
      const returnRecord = {
        merchantTxnId,
        txnId: String(rawParams.transaction_id || ''),
        status,
        amountValue: status === 'SUCCESS' ? rawParams.paid_amount : rawParams.amount,
        amountUnit: 'rupees',
      };
      if (matchesSabpaisaPaymentIdentity(returnRecord, globalOrder)) {
        await recordPaymentNotification(req, globalOrder, returnRecord, 'SABPAISA_CALLBACK');
      }
    }
    // Never mark paid or failed solely from browser parameters, even if signed.
    // Enquiry or independently authenticated webhooks supply the final state.
    const result = await verifyAndSyncSabpaisaOrder(globalOrder.id, 'SABPAISA_CALLBACK');
    const status = result.success && result.status === 'PAID' ? 'success'
      : result.status === 'EXPIRED' ? 'expired'
      : result.status === 'FAILED' || result.status === 'REVOKED' ? 'failed' : 'pending';
    return redirect(status, globalOrder.id);
  } catch {
    console.warn('SabPaisa browser return could not be reconciled.');
    return verifiedOrderId ? redirect('pending', verifiedOrderId) : redirect('unknown');
  }
};

app.post("/api/payments/sabpaisa/callback", handleSabpaisaCallback);
app.get("/api/payments/sabpaisa/callback", handleSabpaisaCallback);
app.post("/api/payments/sabpaisa/webhook", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const spConfig = getSabpaisaConfigFromEnv();
    if (!isSabpaisaConfigured(spConfig)) {
      return res.status(503).json({ success: false, message: "Payment gateway is not configured." });
    }
    const sigCheck = verifySabpaisaWebhookSignature({
      signatureHeader: req.header("x-sabpaisa-signature"),
      rawBody: typeof req.rawBody === "string" ? req.rawBody : JSON.stringify(req.body ?? {}),
      webhookSecret: spConfig.webhookSecret
    });
    if (!sigCheck.valid) {
      return res.status(401).json({ success: false, message: "Invalid webhook signature." });
    }
    const payload = req.body && typeof req.body === "object" ? req.body : {};
    const merchantTxnId = String(payload.merchant_txn_id || payload.merchantTxnId || "").trim();
    if (!merchantTxnId) {
      return res.status(400).json({ success: false, message: "Invalid payment notification." });
    }
    const order = await FirebaseRtdb.getGlobalOrder(merchantTxnId);
    const record = {
      merchantTxnId,
      paymentId: String(payload.txn_id || payload.transaction_id || payload.paymentId || "").trim() || void 0,
      txnId: String(payload.txn_id || payload.transaction_id || payload.paymentId || "").trim() || void 0,
      bankTxnId: String(payload.bank_txn_id || payload.bankTxnId || "").trim() || void 0,
      event: String(payload.event || "").trim() || void 0,
      status: String(payload.status || "").trim() || void 0,
      statusCode: String(payload.statusCode || payload.status_code || "").trim() || void 0,
      amountValue: isSabpaisaFailure({ status: String(payload.status || ''), event: String(payload.event || '') })
        ? (payload.request_amount ?? payload.requestAmount ?? payload.amount)
        : (payload.paid_amount ?? payload.paidAmount),
      amountUnit: (payload.paid_amount !== undefined || payload.request_amount !== undefined || payload.paidAmount !== undefined || payload.requestAmount !== undefined) ? 'rupees' : 'paise',
      paymentMode: String(payload.payment_mode || payload.paymentMode || "").trim() || void 0
    };
    if (!matchesSabpaisaPaymentIdentity(record, order)) {
      return res.status(400).json({ success: false, message: "Payment notification does not match an order." });
    }
    await recordPaymentNotification(req, order, record, "SABPAISA_WEBHOOK");
    let result;
    if (isSabpaisaSuccess(record)) {
      result = await completeVerifiedSabpaisaOrder(
        order.id,
        record.txnId || record.paymentId || merchantTxnId,
        "SABPAISA_WEBHOOK",
        record.bankTxnId
      );
    } else if (isSabpaisaFailure(record)) {
      const latest = await FirebaseRtdb.getGlobalOrder(order.id);
      if (latest?.paymentStatus === "PAID" && latest.paymentProvider === "SabPaisa" && latest.transactionId) {
        result = await completeVerifiedSabpaisaOrder(order.id, latest.transactionId, "SABPAISA_WEBHOOK");
      } else {
        result = { success: false, status: "FAILED", orderId: order.id, message: "SabPaisa reported that this payment failed." };
      }
    } else {
      result = await verifyAndSyncSabpaisaOrder(order.id, "SABPAISA_WEBHOOK");
    }
    if (result.retryable) {
      return res.status(503).json({ success: false, status: "PENDING" });
    }
    return res.json({ success: true, status: result.status || "PENDING" });
  } catch (error) {
    console.error("SabPaisa webhook processing failed:", error);
    return res.status(503).json({ success: false, message: "Payment notification could not be processed." });
  }
});
app.post("/api/payments/sabpaisa/reconcile/:orderId", async (req, res) => {
  try {
    const orderId = req.params.orderId;
    const cronHeader = req.headers["x-cron-secret"] || req.headers["authorization"]?.replace("Bearer ", "");
    const isCron = cronHeader && CRON_SECRET && cronHeader === CRON_SECRET;
    if (!isCron) {
      const sid = req.cookies?.sid;
      if (!sid) {
        return res.status(401).json({ success: false, message: "Authentication required." });
      }
      const payload = await AuthServiceServer.verifyOpaqueSession(sid);
      if (!payload || !payload.userId) {
        return res.status(401).json({ success: false, message: "Invalid session." });
      }
      const order = await FirebaseRtdb.getGlobalOrder(orderId);
      if (!order) {
        return res.status(404).json({ success: false, message: "Order not found." });
      }
      const profile = await FirebaseRtdb.getUserProfile(payload.userId);
      const isAdmin = profile && profile.role === "admin";
      if (!isAdmin && order.userId !== payload.userId) {
        return res.status(403).json({ success: false, message: "Access denied." });
      }
    }
    const result = await verifyAndSyncSabpaisaOrder(orderId);
    res.set("Cache-Control", "private, no-store, max-age=0");
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Reconciliation failed." });
  }
});
var reconcileCron = async (req, res) => {
  try {
    const cronHeader = req.headers["x-cron-secret"] || req.headers["authorization"]?.replace("Bearer ", "");
    if (!CRON_SECRET || cronHeader !== CRON_SECRET) {
      return res.status(403).json({ success: false, message: "Unauthorized cron request." });
    }
    const allOrders = await FirebaseRtdb.getAllGlobalOrders();
    const tenMinsAgo = Date.now() - 10 * 60 * 1e3;
    const reconciliationOrders = allOrders.filter((order) => {
      const paymentStatus = String(order.paymentStatus).toUpperCase();
      const isStuckPayment = Boolean(order.sabpaisaClientTxnId) && (order.status === "PENDING_PAYMENT" || paymentStatus === "PENDING") && new Date(order.updatedAt || order.createdAt || order.date || 0).getTime() < tenMinsAgo;
      const lastEmailAttempt = new Date(order.emailDelivery?.lastAttemptAt || 0).getTime();
      const needsEmailRetry = paymentStatus === "PAID" && (order.emailDelivery?.status !== "sent" || !order.fulfilledAt || !order.deliveredAt) && lastEmailAttempt < tenMinsAgo;
      return isStuckPayment || needsEmailRetry;
    }).slice(0, 20);
    const results = [];
    for (const ord of reconciliationOrders) {
      const resSync = await verifyAndSyncSabpaisaOrder(ord.id);
      results.push({ orderId: ord.id, ...resSync });
    }
    res.json({ success: true, reconciledCount: results.length, results });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Cron reconciliation failed." });
  }
};
app.get("/api/payments/sabpaisa/reconcile-cron", reconcileCron);
app.post("/api/payments/sabpaisa/reconcile-cron", reconcileCron);
app.post("/api/downloads/:productId/token", requireAuth, async (req, res) => {
  try {
    const userId = req.userId;
    const productId = req.params.productId;
    const requestedOrderId = typeof req.body?.orderId === "string" ? req.body.orderId : void 0;
    const purchase = await findPaidPurchase(userId, productId, void 0, requestedOrderId);
    if (!purchase) {
      return res.status(403).json({ success: false, message: "Active purchase access not found for this product." });
    }
    if (purchase.downloadCount >= (purchase.downloadLimit || 10)) {
      return res.status(403).json({ success: false, message: "Download limit has been reached for this purchase." });
    }
    const tokenId = `DL-TOK-${crypto5.randomBytes(24).toString("base64url")}`;
    const expiresAt = Date.now() + 15 * 60 * 1e3;
    const tokenData = {
      tokenId,
      userId,
      productId,
      productTitle: purchase.productName || "Digital Product",
      orderId: purchase.orderId,
      purchaseId: purchase.purchaseId,
      expiresAt,
      used: false
    };
    await FirebaseRtdb.set(`downloadTokens/${tokenId}`, tokenData);
    res.json({
      success: true,
      token: tokenId,
      expiresAt,
      downloadUrl: `/api/downloads/stream?token=${tokenId}`
    });
  } catch {
    res.status(500).json({ success: false, message: "Failed to generate download token." });
  }
});
function downloadAudit(req, token, source) {
  const requestId = generateRequestId();
  return (eventType) => AuditLogger.log({
    eventType,
    eventStatus: eventType === "DOWNLOAD_FAILED" ? "FAILED" : "SUCCESS",
    requestId,
    userId: token.userId,
    orderId: token.orderId,
    productId: token.productId,
    source,
    ip: getPaymentRequestIp(req)
  }).catch(() => console.warn("Could not save download audit event:", requestId, eventType));
}
function recordDownloadTransfer(res, audit) {
  waitUntil(new Promise((resolve) => {
    res.once("close", () => {
      void audit(res.writableFinished ? "DOWNLOAD_COMPLETED" : "DOWNLOAD_FAILED").then(() => resolve());
    });
  }));
}
app.get("/api/downloads/stream", async (req, res) => {
  try {
    const token = req.query.token;
    if (typeof token !== "string" || !/^DL-TOK-[A-Za-z0-9_-]{32}$/.test(token)) {
      return res.status(400).send("A valid download token is required.");
    }
    const tokenData = await FirebaseRtdb.get(`downloadTokens/${token}`);
    if (!tokenData) {
      return res.status(403).send("Invalid download token.");
    }
    if (Date.now() > tokenData.expiresAt) {
      await FirebaseRtdb.delete(`downloadTokens/${token}`);
      return res.status(403).send("Download link has expired.");
    }
    if (tokenData.used) {
      return res.status(403).send("Download link has already been used.");
    }
    const purchase = await findPaidPurchase(tokenData.userId, tokenData.productId, tokenData.purchaseId, tokenData.orderId);
    if (!purchase) {
      return res.status(403).send("Active purchase access not found for this download.");
    }
    const currentCount = purchase.downloadCount || 0;
    const limit = purchase.downloadLimit || 10;
    if (currentCount >= limit) {
      return res.status(403).send("Download limit has been reached for this purchase.");
    }
    const source = await SecureFileManager.openProductFile(tokenData.productId);
    tokenData.used = true;
    await FirebaseRtdb.set(`downloadTokens/${token}`, tokenData);
    purchase.downloadCount = currentCount + 1;
    await FirebaseRtdb.savePurchase(tokenData.userId, purchase.purchaseId, purchase);
    const filename = `${tokenData.productId}-package.zip`;
    recordDownloadTransfer(res, downloadAudit(req, tokenData, "ACCOUNT_DOWNLOAD"));
    SecureFileManager.streamProductFileToResponse(source, filename, res);
  } catch (err) {
    if (!res.headersSent) {
      const isConfigurationError = String(err?.message || "").includes("PRODUCT_DOWNLOAD_URL");
      return res.status(isConfigurationError ? 503 : 502).send(isConfigurationError ? "Product download is not configured yet." : "Product download is temporarily unavailable.");
    }
    res.destroy(err);
  }
});
var handleEmailDownload = async (req, res) => {
  try {
    const rawToken = req.method === "POST" ? req.body?.token : req.query.token;
    const confirmationPage = req.path.endsWith("/confirm");
    if (typeof rawToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(rawToken)) {
      return res.status(400).send("A valid email download token is required.");
    }
    const tokenHash = hashEmailDownloadToken(rawToken);
    const tokenPath = `emailDownloadTokens/${tokenHash}`;
    const tokenData = await FirebaseRtdb.get(tokenPath);
    if (!tokenData) {
      return res.status(403).send("Invalid download link.");
    }
    if (Date.now() > tokenData.expiresAt) {
      await FirebaseRtdb.delete(tokenPath);
      return res.status(403).send("Download link has expired. Open your Purchase Dashboard on our website to create a new link.");
    }
    if (tokenData.used) {
      return res.status(403).send("Download link has already been used. Open your Purchase Dashboard on our website to create a new link.");
    }
    const purchase = await findPaidPurchase(tokenData.userId, tokenData.productId, tokenData.purchaseId, tokenData.orderId);
    if (!purchase) {
      return res.status(403).send("Active purchase access not found for this download.");
    }
    const audit = downloadAudit(req, tokenData, "EMAIL_DOWNLOAD");
    if (req.method === "GET") waitUntil(audit("EMAIL_DOWNLOAD_LINK_REQUESTED"));
    if (confirmationPage) {
      res.set("Cache-Control", "private, no-store");
      res.set("Referrer-Policy", "no-referrer");
      return res.type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Download your FFDigital purchase</title></head>
<body><main><h1>Download your FFDigital purchase</h1>
<p>Select Download ZIP to save the purchased files to your device.</p>
<form method="post" action="/api/downloads/email">
<input type="hidden" name="token" value="${rawToken}">
<button type="submit">Download ZIP</button>
</form></main></body></html>`);
    }
    const currentCount = Number(purchase.downloadCount || 0);
    const limit = Number(purchase.downloadLimit || 10);
    if (currentCount >= limit) {
      return res.status(403).send("Download limit has been reached for this purchase.");
    }
    const source = await SecureFileManager.openProductFile(tokenData.productId);
    tokenData.used = true;
    tokenData.usedAt = (/* @__PURE__ */ new Date()).toISOString();
    await FirebaseRtdb.set(tokenPath, tokenData);
    purchase.downloadCount = currentCount + 1;
    await FirebaseRtdb.savePurchase(tokenData.userId, purchase.purchaseId, purchase);
    recordDownloadTransfer(res, audit);
    SecureFileManager.streamProductFileToResponse(source, `${tokenData.productId}-package.zip`, res);
  } catch (err) {
    if (!res.headersSent) {
      const isConfigurationError = String(err?.message || "").includes("PRODUCT_DOWNLOAD_URL");
      return res.status(isConfigurationError ? 503 : 502).send(isConfigurationError ? "Product download is not configured yet." : "Product download is temporarily unavailable.");
    }
    res.destroy(err);
  }
};
app.get("/api/downloads/email/confirm", handleEmailDownload);
app.get("/api/downloads/email", handleEmailDownload);
app.post("/api/downloads/email", handleEmailDownload);
app.get("/api/invoices/email", async (req, res) => {
  try {
    const rawToken = typeof req.query.token === "string" ? req.query.token : "";
    if (!/^[A-Za-z0-9_-]{43}$/.test(rawToken)) {
      return res.status(400).send("A valid invoice token is required.");
    }
    const tokenHash = hashEmailDownloadToken(rawToken);
    const tokenPath = `invoiceDownloadTokens/${tokenHash}`;
    const tokenData = await FirebaseRtdb.get(tokenPath);
    if (!tokenData) {
      return res.status(403).send("Invalid invoice link.");
    }
    if (Date.now() > tokenData.expiresAt) {
      await FirebaseRtdb.delete(tokenPath);
      return res.status(403).send("Invoice link has expired. Open your Purchase Dashboard on our website to view the order.");
    }
    const currentCount = Number(tokenData.downloadCount || 0);
    const limit = Number(tokenData.downloadLimit || 10);
    if (currentCount >= limit) {
      return res.status(403).send("Invoice download limit has been reached.");
    }
    const order = await FirebaseRtdb.getGlobalOrder(tokenData.orderId);
    if (!order || !Array.isArray(order.items) || !order.items.some((item) => isPaidOrderForProduct(order, tokenData.userId, item.productId))) {
      return res.status(403).send("Paid order not found for this invoice.");
    }
    const invoice = await buildInvoicePdf(order);
    tokenData.downloadCount = currentCount + 1;
    tokenData.lastDownloadedAt = (/* @__PURE__ */ new Date()).toISOString();
    await FirebaseRtdb.set(tokenPath, tokenData);
    const orderNumber = String(order.orderNumber || order.id || "order").replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="invoice-${orderNumber}.pdf"`);
    res.setHeader("Content-Length", invoice.length);
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    return res.status(200).send(invoice);
  } catch {
    return res.status(500).send("Invoice is temporarily unavailable.");
  }
});
app.get("/api/admin/audit-logs", requireAdmin, async (req, res) => {
  try {
    const logs = await AuditLogger.getAllLogs(100);
    res.json({ success: true, logs });
  } catch {
    res.status(500).json({ success: false, message: "Failed to fetch audit logs." });
  }
});
var app_default = app;

// server/vercel.ts
var vercel_default = app_default;
export {
  vercel_default as default
};
