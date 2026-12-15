import React, { useEffect, useMemo, useRef, useState } from "react";
import { Select } from "./ui/Select";
import { PhoneInput } from "./ui/PhoneInput";
import { saveFile } from "./lib/saveFile";
import { Share as NativeShare } from "@capacitor/share";
import { Capacitor } from "@capacitor/core";
import { GroupChat } from "./GroupChat";
import { CreditPanel, CreditReportsSection, DeliverFromCreditModal } from "./Credit";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import {
  getCryptoPrices,
  getFxRates,
  getMetalPrice,
  getSupportedCurrencies,
} from "./services/publicApis";
import {
  cloudConfigured,
  cloudConfig,
  getSession,
  onAuthStateChange,
  requestEmailCode,
  verifyEmailCode,
  redeemProAccessCode,
  signOut as cloudSignOut,
  loadAppData,
  overwriteAppData,
  upsertPublicProfile,
  findPublicProfile,
  loadDirectMessages,
  sendDirectMessage,
  uploadProfilePhoto,
  loadEntitlement,
  getAccessToken,
  submitReport,
  passwordSignIn,
  passkeySignIn,
  passkeySupport,
  rememberedEmail,
  joinCommunityByInvite,
  updateCommunitySettings,
  communityInviteLink,
  resetPasswordWithCode,
  changePassword as changeCloudPassword,
  accountHasPassword,
  announceSignIn,
  listRateOffers,
  postRateOffer,
  withdrawRateOffer,
  listCommunities,
  createCommunity,
  joinCommunity,
  decideCommunityRequest,
  leaveCommunity,
} from "./cloud/cloudClient";
import { AccountPanel } from "./AccountPanel";
import * as I from "lucide-react";
import { LOCK_AFTER, lockAvailable, lockSettings, saveLockSettings, verifyOwner } from "./appLock";
import {
  LockedShareSection,
  OPEN_SEAL_EVENT,
  OpenSealDialog,
  PasskeyPanel,
  SealOpenModal,
  extractSealCode,
  requestOpenSeal,
} from "./SealedTransfers";
import {
  generateSecurityKey,
  generateTransactionId,
  isValidSecurityKey,
  buildClaimCode,
  claimCodeMatches,
  recordsToCsv,
  importRecordsFromCsv,
} from "./lib/records";
import { encryptBackup, decryptBackup } from "./lib/backup";
import { createSyncQueue } from "./cloud/syncQueue";
import { clearSnapshot, lastUserId, loadSnapshot, markClean, mergeOfflineChanges, saveSnapshot } from "./cloud/localCache";
import { CONTACT_ADDED_EVENT, OPEN_CHAT_EVENT, useMessaging } from "./useMessaging";
import { dropPushSubscription, lastMessageByContact, messagePreview, syncPushSubscription, totalUnread, unreadByContact } from "./notify";
import { NotificationsPanel } from "./NotificationsPanel";
import { InPersonReceiptSection, ReceiptAskModal, ReceiptChatCard, ReceiptRequestSection, useOfflineReceiptUpload, useReceiptSync } from "./Receipts";
import { QrScanner } from "./ui/QrScanner";
import { contactLink, normalizeContactCode, parseContactScan, scanProblem } from "./contactScan";
import { downscaleImage } from "./lib/images";
import { passwordProblem } from "./lib/passwordKey";
import QRCode from "qrcode";
import { Html5Qrcode } from "html5-qrcode";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";

import { tx, LANGUAGES, language as currentLanguage, setLanguage } from "./i18n/index.js";
const K = "datachat-v1";
const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ??
  // In development, call the local API through the Vite /api proxy.
  (import.meta.env.DEV ? "" : "https://datachat.harmongt.uk")
).replace(/\/$/, "");
const STRIPE_PAYMENT_LINK =
  import.meta.env.VITE_STRIPE_PAYMENT_LINK ||
  "https://buy.stripe.com/test_eVq5kD42Fcqe0ALaoJao801";
const apiUrl = (path) => `${API_BASE}${path}`;
const seed = {
  users: [
    {
      id: "demo",
      name: "Abel Tesfaye",
      email: "demo@datachat.app",
      plan: "Pro",
      role: "user",
      status: "active",
    },
    {
      id: "free-demo",
      name: "Free Test User",
      email: "free@datachat.app",
      plan: "Free",
      role: "user",
      status: "active",
    },
    {
      id: "admin",
      name: "DataChat Administrator",
      email: "admin@datachat.app",
      plan: "Admin",
      role: "admin",
      status: "active",
    },
  ],
  records: [
    {
      id: "TXN-1048",
      owner: "demo",
      sender: "Abel Tesfaye",
      senderPhone: "+971 50 123 4567",
      from: "UAE",
      receiver: "Sara Bekele",
      receiverPhone: "+251 91 234 5678",
      to: "Ethiopia",
      account: "•••• 8842",
      amount: 1250,
      currency: "USD",
      rate: 132.5,
      category: "Remittance",
      date: "2026-07-18",
      status: "Pending",
      tag: "Pending review",
      key: "482193",
      remark: "Family support",
    },
    {
      id: "TXN-1047",
      owner: "demo",
      sender: "Mulugeta A.",
      senderPhone: "+1 202 555 0144",
      from: "USA",
      receiver: "Hana Worku",
      receiverPhone: "+251 92 444 1188",
      to: "Ethiopia",
      account: "•••• 1229",
      amount: 780,
      currency: "USD",
      rate: 132.2,
      category: "Invoice",
      date: "2026-07-15",
      status: "Completed",
      tag: "Verified",
      key: "716204",
      remark: "Design invoice",
    },
    {
      id: "TXN-1046",
      owner: "demo",
      sender: "Abel Tesfaye",
      senderPhone: "+971 50 123 4567",
      from: "UAE",
      receiver: "Meron Kassa",
      receiverPhone: "+44 7700 900123",
      to: "UK",
      account: "•••• 7601",
      amount: 4200,
      currency: "AED",
      rate: 0.21,
      category: "Investment",
      date: "2026-07-11",
      status: "Completed",
      tag: "Approved",
      key: "903517",
      remark: "July transfer",
    },
  ],
  contacts: [
    {
      id: "c1",
      owner: "demo",
      name: "Sara Bekele",
      phone: "+251 91 234 5678",
      country: "Ethiopia",
      color: "#f2a679",
    },
    {
      id: "c2",
      owner: "demo",
      name: "Hana Worku",
      phone: "+251 92 444 1188",
      country: "Ethiopia",
      color: "#4c8ed9",
    },
  ],
  messages: [
    {
      id: "m1",
      owner: "demo",
      contact: "c1",
      sender: "them",
      content: "Hi Abel, is the transfer ready?",
      time: "10:24",
    },
    {
      id: "m2",
      owner: "demo",
      contact: "c1",
      sender: "me",
      content: "It is in review. I’ll send the security key once approved.",
      time: "10:26",
    },
  ],
  notifications: [],
  accessCodes: [
    {
      id: "code-demo",
      code: "WELCOME-PRO-2026",
      plan: "Pro",
      status: "available",
      paymentMethod: "Cash",
      createdAt: "2026-07-18",
    },
  ],
  adminConfig: {
    repositoryUrl: "https://github.com/lamek-star/Data-chat",
    paymentUrl: STRIPE_PAYMENT_LINK,
    supportEmail: "support@datachat.app",
  },
  communities: [
    {
      id: "community-global",
      name: "DataChat Global Community",
      location: "Global",
      purpose: "Trusted communication and financial education across regions.",
      parentId: null,
      level: 0,
      createdBy: "admin",
      permissions: { allowSubgroups: true, allowInvites: true },
      members: ["demo"],
      contactMembers: [],
      admins: ["admin"],
      createdAt: "2026-07-18T00:00:00.000Z",
    },
    {
      id: "community-uae",
      name: "UAE Habesha Network",
      location: "UAE",
      purpose: "Local support, trusted contacts and community coordination.",
      parentId: "community-global",
      level: 1,
      createdBy: "admin",
      permissions: { allowSubgroups: true, allowInvites: true },
      members: ["demo"],
      contactMembers: [],
      admins: ["admin"],
      createdAt: "2026-07-18T00:00:00.000Z",
    },
  ],
};
const load = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(K));
    if (!saved) return seed;
    const users = saved.users || [];
    if (!users.some((x) => x.id === "free-demo")) users.push(seed.users[1]);
    if (!users.some((x) => x.id === "admin")) users.push(seed.users[2]);
    return {
      ...seed,
      ...saved,
      users,
      accessCodes: saved.accessCodes || seed.accessCodes,
      communities: saved.communities || seed.communities,
      adminConfig: { ...seed.adminConfig, ...(saved.adminConfig || {}) },
    };
  } catch {
    return seed;
  }
};

const buildCloudDb = (rows, userId, profile = {}) => {
  const profileRow = rows.find(
    (row) => row.entity_type === "profile" && row.entity_id === userId,
  );
  const profileData = {
    ...profileRow?.payload,
    ...profile,
    email: profileRow?.payload?.email || profile?.email,
  };
  const currentUser = {
    ...profileData,
    id: userId,
    name: profileData.name || "",
    email: profileData.email || "",
    plan: profileData.plan || "Free",
    role: profileData.role || "user",
    status: profileData.status || "active",
    createdAt: profileData.createdAt || new Date().toISOString(),
  };
  const records = rows
    .filter((row) => row.entity_type === "transaction")
    .map((row) => ({ id: row.entity_id, ...row.payload }));
  const contacts = rows
    .filter((row) => row.entity_type === "contact")
    .map((row) => ({ id: row.entity_id, ...row.payload }));
  const messages = rows
    .filter((row) => row.entity_type === "message")
    .map((row) => ({ id: row.entity_id, ...row.payload }));
  const notifications = rows
    .filter((row) => row.entity_type === "notification")
    .map((row) => ({ id: row.entity_id, ...row.payload }));
  const accessCodes = rows
    .filter((row) => row.entity_type === "accessCode")
    .map((row) => ({ id: row.entity_id, ...row.payload }));
  return {
    ...seed,
    users: [currentUser],
    records,
    contacts,
    messages,
    notifications,
    accessCodes,
    communities: seed.communities,
    adminConfig: seed.adminConfig,
  };
};

async function loadCloudDb(authUser) {
  const [rows, publicProfile, remoteMessages, entitlement] = await Promise.all([
    loadAppData(authUser.id),
    upsertPublicProfile(authUser),
    loadDirectMessages(authUser.id),
    loadEntitlement(authUser.id),
  ]);
  if (entitlement.status === "suspended") {
    await cloudSignOut().catch(() => {});
    throw new Error(tx("This account is suspended. Contact support."));
  }
  // Plan and role come only from datachat_entitlements. user_metadata is
  // editable by the user and must never decide access.
  const cloudDb = buildCloudDb(rows, authUser.id, {
    name: authUser.user_metadata?.name || authUser.email?.split("@")[0],
    username: authUser.user_metadata?.username || publicProfile.username,
    email: authUser.email,
    plan: entitlement.plan,
    role: entitlement.role,
    status: entitlement.status,
    trial: entitlement.trial,
    proUntil: entitlement.proUntil,
    createdAt: authUser.user_metadata?.createdAt || authUser.created_at,
  });
  cloudDb.users[0] = {
    ...cloudDb.users[0],
    contactCode: publicProfile.contact_code,
    username: publicProfile.username || cloudDb.users[0].username,
    country: publicProfile.country,
    phone: publicProfile.phone || cloudDb.users[0].phone,
    profilePhoto: publicProfile.avatar_url || cloudDb.users[0].profilePhoto,
  };
  const contactByRemoteId = new Map(
    cloudDb.contacts
      .filter((contact) => contact.remoteUserId)
      .map((contact) => [contact.remoteUserId, contact]),
  );
  const knownMessageIds = new Set(cloudDb.messages.map((message) => message.id));
  // Messages from members who aren't contacts yet (they added you by QR or
  // code): handed to the messaging hook, which adds them as contacts.
  const fromStrangers = [];
  for (const row of remoteMessages) {
    if (knownMessageIds.has(row.id)) continue;
    const peerId = row.sender_id === authUser.id ? row.recipient_id : row.sender_id;
    const contact = contactByRemoteId.get(peerId);
    if (!contact) {
      if (row.sender_id !== authUser.id) fromStrangers.push(row);
      continue;
    }
    const incoming = row.sender_id !== authUser.id;
    cloudDb.messages.push({
      ...row.payload,
      id: row.id,
      owner: authUser.id,
      contact: contact.id,
      sender: incoming ? "them" : "me",
      unread: incoming && !row.read_at && !contact.blocked,
      deliveryStatus: incoming ? undefined : "sent",
      cloudMessage: true,
      time:
        row.payload?.time ||
        new Date(row.created_at).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
    });
  }
  return { cloudDb, fromStrangers };
}

const serializeCloudRows = (dbState, userId) => {
  const currentUser = dbState.users.find((x) => x.id === userId) || {
    id: userId,
    name: "",
    email: "",
    plan: "Free",
    role: "user",
    status: "active",
    createdAt: new Date().toISOString(),
  };
  return [
    {
      entity_type: "profile",
      entity_id: userId,
      payload: {
        name: currentUser.name,
        email: currentUser.email,
        plan: currentUser.plan,
        role: currentUser.role,
        status: currentUser.status,
        phone: currentUser.phone || "",
        profilePhoto: currentUser.profilePhoto || null,
        createdAt: currentUser.createdAt || new Date().toISOString(),
      },
    },
    ...dbState.records.map((record) => ({
      entity_type: "transaction",
      entity_id: record.id,
      payload: record,
    })),
    ...dbState.contacts.map((contact) => ({
      entity_type: "contact",
      entity_id: contact.id,
      payload: contact,
    })),
    ...dbState.messages.filter((message) => !message.cloudMessage).map((message) => ({
      entity_type: "message",
      entity_id: message.id,
      payload: message,
    })),
    ...dbState.notifications.map((notification) => ({
      entity_type: "notification",
      entity_id: notification.id,
      payload: notification,
    })),
    ...dbState.accessCodes.map((code) => ({
      entity_type: "accessCode",
      entity_id: code.id,
      payload: code,
    })),
  ];
};

const money = (n, c = "USD") =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: c,
    maximumFractionDigits: 0,
  }).format(+n || 0);
/** Totals per currency, largest first: [["ERN", 5000], ["AED", 1200]]. */
const totalsByCurrency = (list) =>
  Object.entries(
    list.reduce((a, x) => {
      const c = x.currency || "USD";
      a[c] = (a[c] || 0) + (+x.amount || 0);
      return a;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);
/** "ERN 5,000", "ERN 5,000 · AED 1,200", "ERN 5,000 · AED 1,200 · +2": amounts
 * in different currencies are never added together. */
const moneyTotals = (list) => {
  const totals = totalsByCurrency(list);
  // Nothing to count: a plain 0, not "$0" in a currency nobody used.
  if (!totals.length) return "0";
  const shown = totals.slice(0, 2).map(([c, v]) => money(v, c));
  return totals.length > 2 ? [...shown, `+${totals.length - 2}`].join(" · ") : shown.join(" · ");
};
const today = () => new Date().toISOString().slice(0, 10);
const uid = (p = "id") =>
  p + "-" + Date.now().toString(36) + crypto.randomUUID().slice(0, 6);
const transactionPayload = (record) => ({
  version: 1,
  type: "datachat-transaction-record",
  reference: record.id,
  sender: record.sender,
  senderPhone: record.senderPhone || "",
  receiver: record.receiver,
  receiverPhone: record.receiverPhone || "",
  from: record.from,
  to: record.to,
  amount: Number(record.amount) || 0,
  currency: record.currency || "USD",
  rate: Number(record.rate) || 1,
  account: record.account || "",
  category: record.category || "Remittance",
  date: record.date || today(),
  status: record.status || "Pending",
  securityKey: record.key || "",
  note: record.remark || "",
});
const transactionText = (data) =>
  [
    "DATACHAT TRANSACTION RECORD",
    `Reference: ${data.reference}`,
    `Sender: ${data.sender} (${data.senderPhone || "No phone"})`,
    `Receiver: ${data.receiver} (${data.receiverPhone || "No phone"})`,
    `Route: ${data.from} to ${data.to}`,
    `Amount: ${data.amount} ${data.currency}`,
    `Rate: ${data.rate}`,
    `Date: ${data.date}`,
    `Status: ${data.status}`,
    `Security key: ${data.securityKey || "Not generated"}`,
    `Note: ${data.note || "None"}`,
  ].join("\n");
// Browsers download; the Android app opens the share sheet (src/lib/saveFile.js).
const downloadText = (filename, content) =>
  saveFile(filename, content).catch((error) => alert(error.message));
const countries = [
  "UAE",
  "Ethiopia",
  "Eritrea",
  "USA",
  "UK",
  "Canada",
  "Saudi Arabia",
  "Qatar",
  "Germany",
  "Kenya",
  "South Africa",
  "Other",
];
const priorityCurrencies = [
  "AED",
  "USD",
  "EUR",
  "GBP",
  "SAR",
  "ETB",
  "ERN",
  "CAD",
  "AUD",
  "CHF",
  "TRY",
  "JPY",
  "CNY",
  "INR",
  "KES",
  "ZAR",
  "QAR",
  "KWD",
  "BHD",
  "OMR",
];
function useCurrencyCodes(includeOther = false) {
  const [codes, setCodes] = useState(priorityCurrencies);
  useEffect(() => {
    const controller = new AbortController();
    getSupportedCurrencies({ signal: controller.signal })
      .then((rows) =>
        setCodes([
          ...new Set([...priorityCurrencies, ...rows.map((x) => x.code)]),
        ]),
      )
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return includeOther ? [...codes, "Other"] : codes;
}
/** The message box grows with its text up to about six lines, then scrolls. */
function growComposer(el) {
  if (!el) return;
  el.style.height = "auto";
  const borders = el.offsetHeight - el.clientHeight;
  const full = el.scrollHeight + borders;
  el.style.height = `${Math.min(full, 150)}px`;
  el.style.overflowY = full > 150 ? "auto" : "hidden";
}
const PENDING_INVITE = "datachat.pendingInvite";
function Icon({ name, size = 18 }) {
  const C = I[name] || I.Circle;
  return <C size={size} strokeWidth={1.8} />;
}
function App() {
  const [db, setDb] = useState(load),
    [user, setUser] = useState(() =>
      cloudConfigured
        ? null
        : JSON.parse(localStorage.getItem("dc-user") || "null"),
    ),
    [cloudAuthUser, setCloudAuthUser] = useState(null),
    [page, setPage] = useState("home"),
    [toast, setToast] = useState(""),
    [onboarding, setOnboarding] = useState(false),
    [sealCode, setSealCode] = useState(() => extractSealCode(window.location.href));

  // Locked transfers open from a scanned link (?seal=...), the scanner or chat.
  useEffect(() => {
    const onOpen = (event) => setSealCode(event.detail);
    window.addEventListener(OPEN_SEAL_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SEAL_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!cloudConfigured) localStorage.setItem(K, JSON.stringify(db));
  }, [db]);

  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 2600);
      return () => clearTimeout(t);
    }
  }, [toast]);

  // ---------------------------------------------------------- offline --
  // The member's data is kept on this device (IndexedDB) so DataChat opens
  // with no internet. `offlineFor` = the member whose saved copy is shown
  // while the server can't be reached.
  const [offlineFor, setOfflineFor] = useState(null);
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const [serverUnreachable, setServerUnreachable] = useState(false);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const unsyncedRef = useRef(false); // changes the server hasn't accepted yet
  const userRef = useRef(user);
  userRef.current = user;

  useEffect(() => {
    const up = () => {
      setOnline(true);
      // Back online while showing the saved copy: connect to the server.
      if (!cloudReadyRef.current) setSessionAttempt((n) => n + 1);
    };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  // Open the saved copy straight away (no waiting for a slow network).
  useEffect(() => {
    if (!cloudConfigured) return;
    let active = true;
    const id = lastUserId();
    loadSnapshot(id).then((snapshot) => {
      if (!active || !snapshot || userRef.current) return; // the server answered first
      setDb(snapshot.db);
      setOfflineFor(snapshot.userId);
      unsyncedRef.current = snapshot.dirty;
      setUser(snapshot.db.users[0]);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!cloudConfigured || cloudReadyRef.current) return;
    let active = true;
    let retry;
    getSession()
      .then((session) => {
        if (!active) return;
        setServerUnreachable(false);
        if (session?.user) setCloudAuthUser(session.user);
        else {
          // Signed out on the server: never keep showing the saved copy.
          const id = lastUserId();
          if (id) clearSnapshot(id);
          setOfflineFor(null);
          setUser(null);
        }
      })
      .catch(() => {
        if (!active) return;
        // No connection: stay on the saved copy and try again shortly.
        setServerUnreachable(true);
        retry = setTimeout(() => setSessionAttempt((n) => n + 1), 20000);
      });
    return () => {
      active = false;
      clearTimeout(retry);
    };
  }, [sessionAttempt]);

  useEffect(() => {
    if (!cloudConfigured) return;
    const subscription = onAuthStateChange((_event, session) => {
      setCloudAuthUser(session?.user || null);
      if (!session?.user) setUser(null);
    });
    return () => subscription?.unsubscribe?.();
  }, []);

  // Cloud data counts as loaded only for this account: nothing is uploaded
  // (and no message handling starts) before the member's own data is in.
  const [cloudReadyFor, setCloudReadyFor] = useState(null);
  const syncRef = useRef(null);
  const userIdRef = useRef(null);
  userIdRef.current = user?.id || null;
  if (cloudConfigured && !syncRef.current) {
    let warned = false;
    syncRef.current = createSyncQueue({
      send: (rows) => overwriteAppData(null, rows),
      onSaved: () => {
        warned = false;
        unsyncedRef.current = false;
        if (userIdRef.current) markClean(userIdRef.current);
      },
      onError: (_error, failures) => {
        if (failures >= 2 && !warned) {
          warned = true;
          setToast(tx("Saved on this device. DataChat will sync when the connection improves."));
        }
      },
    });
  }
  const strangersRef = useRef([]);

  useEffect(() => {
    if (!cloudConfigured || !cloudAuthUser) return;
    if (cloudReadyRef.current && cloudReadyFor === cloudAuthUser.id) return; // already loaded
    let active = true;
    Promise.all([loadCloudDb(cloudAuthUser), loadSnapshot(cloudAuthUser.id)])
      .then(([{ cloudDb, fromStrangers }, snapshot]) => {
        if (!active) return;
        const serverRows = serializeCloudRows(cloudDb, cloudAuthUser.id);
        syncRef.current?.markSynced(serverRows);
        strangersRef.current = fromStrangers;
        // Changes made offline win over the older server copy, then upload.
        const next = snapshot?.dirty ? mergeOfflineChanges(snapshot.db, cloudDb) : cloudDb;
        if (snapshot?.dirty) {
          unsyncedRef.current = true;
          syncRef.current?.schedule(serializeCloudRows(next, cloudAuthUser.id));
        }
        setDb(next);
        setUser(next.users[0]);
        setOfflineFor(null);
        setServerUnreachable(false);
        setCloudReadyFor(cloudAuthUser.id);
      })
      .catch((error) => {
        if (!active) return;
        if (error?.status === 0) {
          setServerUnreachable(true); // keep the saved copy on screen
          setTimeout(() => active && setSessionAttempt((n) => n + 1), 20000);
        } else setToast(tx("Cloud data load failed: {0}", error.message));
      });
    return () => {
      active = false;
    };
  }, [cloudAuthUser?.id, sessionAttempt]);

  // Send pending uploads before the app goes to the background, and as soon
  // as the network comes back.
  useEffect(() => {
    if (!cloudConfigured) return;
    const flush = () => syncRef.current?.flush();
    const onHide = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("online", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("online", flush);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);

  const cloudReady = cloudConfigured && cloudAuthUser && cloudReadyFor === cloudAuthUser.id && user?.id === cloudAuthUser.id;
  const cloudReadyRef = useRef(false);
  cloudReadyRef.current = Boolean(cloudReady);
  const offlineView = cloudConfigured && !cloudReady && Boolean(user) && offlineFor === user?.id;
  const dataReady = cloudReady || offlineView;

  // Keep the saved copy up to date (a moment after each change).
  useEffect(() => {
    if (!cloudConfigured || !dataReady || !user?.id) return;
    const timer = setTimeout(() => saveSnapshot(user.id, db, { dirty: unsyncedRef.current }), 500);
    return () => clearTimeout(timer);
  }, [db, dataReady, user?.id]);

  const messaging = useMessaging({
    // Offline, the outbox still keeps new messages and sends them later.
    authUser: cloudReady ? cloudAuthUser : offlineView ? { id: user.id } : null,
    db,
    setDb,
    save: (fn) => save(fn),
    setToast,
  });

  // Once loaded: show messages still waiting in the outbox, and adopt
  // members who wrote before being added as contacts.
  useEffect(() => {
    if (!dataReady) return;
    const waiting = messaging.pendingOutgoing();
    if (waiting.length)
      setDb((d) => {
        const known = new Set(d.messages.map((m) => m.id));
        const add = waiting.filter((m) => !known.has(m.id));
        return add.length ? { ...d, messages: [...d.messages, ...add] } : d;
      });
    if (!cloudReady) return;
    const rows = strangersRef.current;
    strangersRef.current = [];
    rows.forEach((row) => messaging.receive(row, { initial: true }));
  }, [dataReady, cloudReady]);

  // Unread count in the tab title, like other chat apps.
  const unreadCounts = user ? unreadByContact(db.messages, user.id) : {};
  const unreadTotal = totalUnread(unreadCounts);
  useEffect(() => {
    document.title = unreadTotal ? `(${unreadTotal}) DataChat` : "DataChat";
  }, [unreadTotal]);

  // Banner / notification taps open that conversation.
  useEffect(() => {
    const open = () => setPage("home");
    window.addEventListener(OPEN_CHAT_EVENT, open);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, open);
  }, []);

  // A new page starts at its top (on phones the content area scrolls, not the window).
  useEffect(() => {
    document.querySelector(".app > main")?.scrollTo(0, 0);
  }, [page]);

  // Push: register this device once signed in, so notifications arrive with
  // DataChat closed (only when the member already allowed notifications).
  useEffect(() => {
    if (cloudReady) syncPushSubscription().catch(() => {});
  }, [cloudReady]);

  // A tapped push notification opens /?chat=<member id> or /?page=rates|portal,
  // either on launch or (app already open) via the service worker / native app.
  useEffect(() => {
    if (!dataReady) return;
    const openTarget = (raw) => {
      let target;
      try {
        target = new URL(raw, window.location.origin);
      } catch {
        return;
      }
      if (target.origin !== window.location.origin) return;
      const chat = target.searchParams.get("chat");
      const goTo = target.searchParams.get("page");
      if (chat && /^[A-Za-z0-9_-]{1,64}$/.test(chat)) {
        setPage("home");
        setTimeout(() => window.dispatchEvent(new CustomEvent(OPEN_CHAT_EVENT, { detail: `cloud-${chat}` })), 0);
      } else if (goTo === "rates" || goTo === "portal" || goTo === "records") {
        setPage(goTo);
        const groupId = target.searchParams.get("group");
        if (goTo === "portal" && groupId && /^[A-Za-z0-9_-]{6,64}$/.test(groupId))
          setTimeout(() => window.dispatchEvent(new CustomEvent("datachat:open-group", { detail: groupId })), 0);
        const invite = target.searchParams.get("join");
        if (goTo === "portal" && invite && /^[A-Za-z0-9 -]{4,16}$/.test(invite)) {
          // Kept until the Groups tab opens and picks it up.
          sessionStorage.setItem(PENDING_INVITE, invite);
          setTimeout(() => window.dispatchEvent(new CustomEvent("datachat:join-invite", { detail: invite })), 0);
        }
      }
    };
    const params = new URLSearchParams(window.location.search);
    if (params.has("chat") || params.has("page")) {
      openTarget(window.location.href);
      params.delete("chat");
      params.delete("page");
      params.delete("join");
      const rest = params.toString();
      window.history.replaceState({}, "", window.location.pathname + (rest ? `?${rest}` : ""));
    }
    const fromWorker = (event) => event.data?.type === "datachat-open" && openTarget(event.data.url);
    const fromApp = (event) => openTarget(event.detail);
    navigator.serviceWorker?.addEventListener("message", fromWorker);
    window.addEventListener("datachat:open-url", fromApp);
    return () => {
      navigator.serviceWorker?.removeEventListener("message", fromWorker);
      window.removeEventListener("datachat:open-url", fromApp);
    };
  }, [dataReady]);

  // A contact link scanned with the phone camera: /?add=CODE
  const [pendingAdd, setPendingAdd] = useState(() =>
    normalizeContactCode(new URLSearchParams(window.location.search).get("add")),
  );
  const clearPendingAdd = () => {
    setPendingAdd("");
    if (new URLSearchParams(window.location.search).has("add"))
      window.history.replaceState({}, "", window.location.pathname);
  };

  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get("checkout");
    const sessionId = params.get("session_id");
    if (checkout === "cancelled") {
      setToast(tx("Checkout cancelled. No charge was made."));
      window.history.replaceState({}, "", window.location.pathname);
      return;
    }
    if (checkout !== "success" || !sessionId) return;
    fetch(apiUrl(`/api/stripe/session-status?session_id=${encodeURIComponent(sessionId)}`))
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || tx("Could not verify payment."));
        if (result.userId !== user.id || result.paymentStatus !== "paid") throw new Error(tx("Stripe has not confirmed this subscription payment."));
        // The server records Pro in datachat_entitlements; read it back
        // instead of trusting this redirect.
        if (cloudConfigured) {
          const entitlement = await loadEntitlement(user.id);
          if (entitlement.plan !== "Pro")
            throw new Error(tx("Payment received. Pro will appear within a minute; reopen the app if it does not."));
        }
        const upgraded = { ...user, plan: "Pro", stripeCheckoutSession: sessionId };
        setDb((d) => ({ ...d, users: d.users.map((x) => x.id === user.id ? { ...x, plan: "Pro", stripeCheckoutSession: sessionId } : x) }));
        setUser(upgraded);
        if (!cloudConfigured) localStorage.setItem("dc-user", JSON.stringify(upgraded));
        setPage("settings");
        setToast(tx("Payment confirmed. DataChat Pro is now active."));
      })
      .catch((error) => setToast(error.message))
      .finally(() => window.history.replaceState({}, "", window.location.pathname));
  }, [user?.id]);

  const save = (fn) =>
    setDb((d) => {
      const next = typeof fn === "function" ? fn(d) : fn;
      if (cloudConfigured) {
        // Coalesced, ordered, retried upload; never before this account's
        // own data has loaded (it would overwrite it). Offline, the change
        // is kept on the device and uploaded once the server is reachable.
        if (next !== d) unsyncedRef.current = true;
        if (user?.id && cloudReadyFor === user.id)
          syncRef.current?.schedule(serializeCloudRows(next, user.id));
      } else {
        localStorage.setItem(K, JSON.stringify(next));
      }
      return next;
    });

  const login = (u) => {
    if (u.status === "suspended" || u.status === "pending") return;
    setUser(u);
    if (u.role === "admin") return;
    if (!cloudConfigured) localStorage.setItem("dc-user", JSON.stringify(u));
    if (u.role !== "admin" && !localStorage.getItem(`dc-onboarded-${u.id}`))
      setOnboarding(true);
  };
  // Receivers' "I received it" answers update the sender's own records.
  useReceiptSync({ enabled: Boolean(cloudReady), userId: user?.id, save, records: db.records });
  // In-person (offline) answers are checked by the server once back online.
  useOfflineReceiptUpload({ enabled: Boolean(cloudReady), userId: user?.id, save, records: db.records });
  // Receiver: a scanned payment question (works with no internet).
  const [receiptAsk, setReceiptAsk] = useState("");
  const [scanReceipt, setScanReceipt] = useState(false);
  useEffect(() => {
    const ask = (e) => setReceiptAsk(e.detail);
    const scan = () => setScanReceipt(true);
    window.addEventListener("datachat:receipt-ask", ask);
    window.addEventListener("datachat:scan-receipt", scan);
    return () => {
      window.removeEventListener("datachat:receipt-ask", ask);
      window.removeEventListener("datachat:scan-receipt", scan);
    };
  }, []);
  if (!user) return <Auth db={db} save={save} login={login} />;
  const activeUser = db.users.find((x) => x.id === user.id) || user;
  const logout = () => {
    if (cloudConfigured) {
      // Stop this device's push first: it needs the session.
      dropPushSubscription().finally(() => cloudSignOut().catch(() => {}));
      // A shared phone keeps nothing private after sign-out.
      clearSnapshot(activeUser.id);
      try {
        localStorage.removeItem(`dc-outbox-${activeUser.id}`);
      } catch {
        /* nothing stored */
      }
      setOfflineFor(null);
      setCloudReadyFor(null);
    }
    localStorage.removeItem("dc-user");
    setUser(null);
  };
  const props = { db, save, user: activeUser, setToast, messaging, unreadCounts };
  return (
    <div className="app">
      <AppLockGate logout={logout} />
      {(offlineView || (cloudConfigured && !online)) && (
        <div className="offline-bar" role="status">
          <Icon name="WifiOff" size={15} />
          <span>
            {online && serverUnreachable === false && offlineView
              ? tx("Connecting…")
              : tx("Offline. Showing what's saved on this phone; changes and messages send when you're back online.")}
          </span>
        </div>
      )}
      <Sidebar page={page} setPage={setPage} user={activeUser} unread={unreadTotal} />
      <main>
        {/* Pages fade in gently on change (opacity only, so fixed elements inside stay put). */}
        <div className="page-stage" key={page}>
        {page === "home" && (
          <Home {...props} setPage={setPage} pendingAdd={pendingAdd} clearPendingAdd={clearPendingAdd} />
        )}{" "}
        {page === "portal" && <Portal {...props} setPage={setPage} />}{" "}
        {page === "admin" && <AdminDashboardCard />}
        {page === "rates" && activeUser.plan === "Pro" && (
          <RatesMarketplace {...props} setPage={setPage} />
        )}{" "}
        {page === "records" && <Records {...props} />}{" "}
        {page === "reports" && activeUser.plan === "Pro" && <Reports {...props} />}{" "}
        {(page === "rates" || page === "reports") && activeUser.plan !== "Pro" && (
          <PremiumGate
            feature={
              page === "rates"
                ? "Live rates and marketplace"
                : "Financial reports"
            }
            setPage={setPage}
          />
        )}
        {page === "settings" && (
          <Settings
            {...props}
            onPlanChanged={(changes) => {
              const next = { ...activeUser, ...changes };
              setUser(next);
              if (!cloudConfigured)
                localStorage.setItem("dc-user", JSON.stringify(next));
            }}
            logout={logout}
          />
        )}
        </div>
      </main>
      <MobileNav page={page} setPage={setPage} user={activeUser} unread={unreadTotal} />
      {messaging.banner && (
        <button
          type="button"
          className="message-banner"
          key={messaging.banner.at}
          onClick={() => {
            const { contactId } = messaging.banner;
            messaging.dismissBanner();
            window.dispatchEvent(new CustomEvent(OPEN_CHAT_EVENT, { detail: contactId }));
          }}
        >
          <Icon name="MessageCircle" />
          <span>
            <b>{messaging.banner.title}</b>
            <small>{messaging.banner.body}</small>
          </span>
        </button>
      )}
      {toast && (
        <div className="toast">
          <Icon name="CheckCircle2" />
          {toast}
        </div>
      )}
      {onboarding && (
        <Onboarding
          user={user}
          close={() => {
            localStorage.setItem(`dc-onboarded-${user.id}`, "true");
            setOnboarding(false);
          }}
        />
      )}
      {receiptAsk && <ReceiptAskModal code={receiptAsk} user={activeUser} setToast={setToast} close={() => setReceiptAsk("")} />}
      {scanReceipt && (
        <QrScanner
          title={tx("Confirm a payment")}
          hint={tx("Scan the confirmation code on the sender's phone.")}
          close={() => setScanReceipt(false)}
          onResult={(text) => {
            setScanReceipt(false);
            if (/^DCR1:/i.test(text.trim())) setReceiptAsk(text.trim());
            else setToast(/^DCR2:/i.test(text.trim()) ? tx("That's an answer code. The sender scans it from their transaction.") : tx("That isn't a DataChat payment confirmation code."));
          }}
        />
      )}
      {sealCode && cloudConfigured && (
        <SealOpenModal
          code={sealCode}
          setToast={setToast}
          close={() => {
            setSealCode("");
            if (new URLSearchParams(window.location.search).has("seal"))
              window.history.replaceState({}, "", window.location.pathname);
          }}
        />
      )}
    </div>
  );
}
function Auth({ db, save, login }) {
  const [mode, setMode] = useState("login");
  const [err, setErr] = useState("");
  const [otpStep, setOtpStep] = useState(null);
  const [pwOffer, setPwOffer] = useState(null); // signed in with a code, no password yet
  const [resendIn, setResendIn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [slide, setSlide] = useState(0);
  const [agreementOpen, setAgreementOpen] = useState(false);
  const slides = [
    {
      image: "/assets/welcome-community.png",
      eyebrow: tx("CONNECTED COMMUNITY"),
      title: tx("Talk, transfer and stay close."),
      text: tx("Find trusted people, chat privately, and keep every financial conversation connected to a clear record."),
      icon: "MessagesSquare",
    },
    {
      image: "/assets/welcome-verify.png",
      eyebrow: tx("SAFE CASH HANDOFF"),
      title: tx("Verify the right receiver."),
      text: tx("Receiver-bound QR and text codes reduce mistakes before cash is released."),
      icon: "ScanQrCode",
    },
    {
      image: "/assets/datachat-transfer-ad.png",
      eyebrow: tx("CLEAR FINANCIAL RECORDS"),
      title: tx("One place for every transfer."),
      text: tx("Create transactions, approve pending orders, import or export CSV files, and understand your activity."),
      icon: "ChartNoAxesCombined",
    },
  ];
  useEffect(() => {
    const timer = setInterval(
      () => setSlide((s) => (s + 1) % slides.length),
      6500,
    );
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setInterval(() => setResendIn((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearInterval(timer);
  }, [resendIn]);
  // Fingerprint / face sign-in, once it has been set up on a device.
  const [fingerprintReady, setFingerprintReady] = useState(false);
  useEffect(() => {
    if (cloudConfigured) passkeySupport().then((s) => setFingerprintReady(s.supported)).catch(() => {});
  }, []);
  const fingerprintSignIn = async (typedEmail) => {
    try {
      setBusy(true);
      setErr("");
      const result = await passkeySignIn(String(typedEmail || "").trim().toLowerCase());
      announceSignIn();
      const { cloudDb } = await loadCloudDb(result.user);
      login(cloudDb.users[0]);
    } catch (error) {
      setErr(error.message);
    } finally {
      setBusy(false);
    }
  };
  const resendOtp = async () => {
    if (!otpStep || resendIn > 0 || busy) return;
    try {
      setBusy(true);
      setErr("");
      await requestEmailCode(otpStep.email);
      setResendIn(60);
    } catch (error) {
      setErr(error.message);
    } finally {
      setBusy(false);
    }
  };
  const submit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(otpStep?.email || f.get("email") || "").trim().toLowerCase();
    const password = String(f.get("password") || "");
    if (cloudConfigured) {
      const finish = async (result) => {
        announceSignIn();
        const { cloudDb } = await loadCloudDb(result.user);
        login(cloudDb.users[0]);
      };
      const newPassword = () => {
        const value = String(f.get("newPassword") ?? f.get("password") ?? "");
        const confirm = String(f.get("confirmNewPassword") ?? f.get("confirmPassword") ?? "");
        const problem = passwordProblem(value, email);
        if (problem) throw new Error(problem);
        if (value !== confirm) throw new Error(tx("The two passwords don't match."));
        return value;
      };
      try {
        setBusy(true);
        setErr("");
        // Signed in with a code and chose to set a password now.
        if (pwOffer) {
          await changeCloudPassword(newPassword());
          return finish(pwOffer);
        }
        // Step 2: the emailed code.
        if (otpStep) {
          if (otpStep.mode === "forgot") return finish(await resetPasswordWithCode(email, f.get("otp"), newPassword()));
          const result = await verifyEmailCode(email, f.get("otp"), otpStep.profile, otpStep.password);
          // Offer a password once, so next time no code is needed.
          if (!result.hasPassword) return setPwOffer(result);
          return finish(result);
        }
        // Everyday sign-in: email and password, no code.
        if (mode === "login") return finish(await passwordSignIn(email, password));
        // Sign-up, sign-in with a code, and "forgot password" all start with a code.
        let chosenPassword;
        if (mode === "register") {
          if (f.get("agreement") !== "on") throw new Error(tx("You must accept the User Access & Privacy Agreement."));
          chosenPassword = newPassword();
        }
        const profile =
          mode === "register"
            ? {
                name: String(f.get("name") || "").trim(),
                username: String(f.get("username") || "").trim().toLowerCase(),
                phone: String(f.get("phone") || "").trim(),
              }
            : undefined;
        await requestEmailCode(email);
        setOtpStep({ email, mode, profile, password: chosenPassword });
        setResendIn(60);
        setErr("");
      } catch (error) {
        setErr(error.message);
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === "login") {
      const u = db.users.find(
        (x) =>
          (x.username === f.get("username") ||
            x.email === f.get("username")) &&
          x.password === password,
      );
      if (!u) return setErr(tx("Email or password is incorrect."));
      if (u.status === "suspended")
        return setErr(tx("This account is suspended. Contact support."));
      if (u.status === "pending")
        return setErr(tx("This account is waiting for administrator approval."));
      login(u);
    } else {
      if (db.users.some((x) => x.email === email))
        return setErr(tx("An account already exists for this email."));
      if (f.get("agreement") !== "on")
        return setErr(tx("You must accept the User Access & Privacy Agreement."));
      const u = {
        id: uid("user"),
        name: f.get("name"),
        username: f.get("username"),
        email,
        phone: f.get("phone"),
        password,
        plan: "Free",
        role: "user",
        status: "active",
        createdAt: new Date().toISOString(),
      };
      save((d) => ({
        ...d,
        users: [...d.users, u],
      }));
      login(u);
    }
  };
  const item = slides[slide];
  return (
    <div className="welcome">
      <section
        className="welcome-story"
        style={{
          backgroundImage: `linear-gradient(90deg,#06101fe8 0%,#06101f88 48%,#06101f12 100%),url(${item.image})`,
        }}
      >
        <div className="welcome-top">
          <div className="brand">
            <div className="logo">
              <img src="/assets/datachat-logo.png" alt={tx("DataChat")} />
            </div>
            <b>{tx("DataChat")}</b>
          </div>
          <span>
            <Icon name="ShieldCheck" />
           {tx("Private financial community")}
          </span>
        </div>
        <div className="welcome-copy" key={slide}>
          <span className="story-icon">
            <Icon name={item.icon} size={24} />
          </span>
          <p className="eyebrow">{item.eyebrow}</p>
          <h1>{item.title}</h1>
          <p>{item.text}</p>
          <div className="story-dots" aria-label={tx("Welcome slides")}>
            {slides.map((x, i) => (
              <button
                key={x.title}
                aria-label={tx("Show slide {0}", i + 1)}
                className={i === slide ? "on" : ""}
                onClick={() => setSlide(i)}
              />
            ))}
          </div>
        </div>
        <div className="welcome-proof">
          <span>
            <b>{tx("Private")}</b>
            <small>{tx("User-isolated records")}</small>
          </span>
          <span>
            <b>{tx("Safer")}</b>
            <small>{tx("Report and block controls")}</small>
          </span>
          <span>
            <b>{tx("Portable")}</b>
            <small>{tx("CSV import and export")}</small>
          </span>
        </div>
      </section>
      <section className="welcome-access">
        <form className="auth-card" onSubmit={submit}>
          <p className="eyebrow">
            {pwOffer
              ? tx("ONE MORE STEP")
              : mode === "forgot"
                ? tx("ACCOUNT RECOVERY")
                : mode === "login" || mode === "code"
                  ? tx("WELCOME BACK")
                  : mode === "recover"
                    ? tx("ONE-TIME ACCOUNT UPGRADE")
                    : tx("JOIN DATACHAT")}
          </p>
          <h2>
            {pwOffer
              ? tx("Set a password")
              : mode === "forgot"
                ? tx("Reset your password")
                : mode === "login" || mode === "code"
                  ? tx("Sign in to your workspace")
                  : mode === "recover"
                    ? tx("Set your username and password")
                    : tx("Create your private workspace")}
          </h2>
          <p>
            {pwOffer
              ? tx("Next time, sign in with your email and this password. No code needed.")
              : mode === "forgot"
                ? otpStep
                  ? tx("Enter the code we emailed you and choose a new password. Your other devices will be signed out.")
                  : tx("We'll email you a code to prove it's you. Then you choose a new password.")
                : mode === "code"
                  ? tx("We'll email you an 8-digit code instead of using your password.")
                  : mode === "login"
                    ? tx("Continue your conversations and financial records.")
                    : mode === "recover"
                      ? tx("For accounts created with the old OTP-only login. This confirmation is required once.")
                      : tx("Choose a password. We'll email one code to confirm the address is yours.")}
          </p>
          {mode === "register" && !otpStep && (
            <>
              <label>
               {tx("Full name")}
                <input name="name" required placeholder={tx("Your full name")} />
              </label>
              <label>
               {tx("Phone number")}
                <PhoneInput name="phone" required />
              </label>
              <label>
               {tx("Username")}
                <input name="username" required autoComplete="username" pattern="[A-Za-z0-9._\-]{3,24}" placeholder={tx("Choose a username")} />
              </label>
            </>
          )}
          {!cloudConfigured && mode === "login" && !otpStep && <label>
           {tx("Username")}
            <input name="username" required autoComplete="username" pattern="[A-Za-z0-9._\-]{3,24}" placeholder={mode === "recover" ? tx("Choose a username") : tx("Your username")} />
          </label>}
          {(mode === "register" || (cloudConfigured && ["login", "code", "forgot"].includes(mode))) && !otpStep && !pwOffer && <label>
           {tx("Email address")}
            <input name="email" type="email" required autoComplete="email" placeholder="you@example.com" defaultValue={mode === "login" ? rememberedEmail() : undefined} />
          </label>}
          {mode === "register" && !otpStep && (
            <label className="check-row agreement-check">
              <input type="checkbox" name="agreement" required />
              <span>
               {tx("I have read and accept the")}{" "}
                <button type="button" onClick={() => setAgreementOpen(true)}>
                 {tx("User Access & Privacy Agreement")}
                </button>
                .
              </span>
            </label>
          )}
          {(pwOffer || otpStep?.mode === "forgot") && (
            <div className="new-password-fields">
              <label>
               {tx("New password")}
                <span className="password-field"><input name="newPassword" type={showPassword ? "text" : "password"} required minLength="8" maxLength="128" autoComplete="new-password" placeholder={tx("At least 8 characters")} /><button type="button" aria-label={showPassword ? tx("Hide password") : tx("Show password")} onClick={() => setShowPassword((value) => !value)}><Icon name={showPassword ? "EyeOff" : "Eye"} /></button></span>
              </label>
              <label>
               {tx("Repeat new password")}
                <input name="confirmNewPassword" type={showPassword ? "text" : "password"} required minLength="8" maxLength="128" autoComplete="new-password" placeholder={tx("Type it again")} />
              </label>
            </div>
          )}
          {pwOffer ? null : otpStep ? (
            <div className="otp-field-group"><label>
             {tx("Sign-in code")}
              <input name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" minLength="8" maxLength="8" required autoFocus placeholder={tx("Enter 8 digits")} />
              <small>{tx("Enter the eight-digit code sent to")} {otpStep.email}.</small>
            </label><button type="button" className="secondary resend-otp" disabled={resendIn > 0 || busy} onClick={resendOtp}><Icon name="RefreshCw" />{resendIn > 0 ? tx("Resend code in {0}s", resendIn) : tx("Resend code")}</button></div>
          ) : pwOffer || (cloudConfigured && !["login", "register"].includes(mode)) ? null : (
            <>
            <label>
             {tx("Password")}
              <span className="password-field"><input name="password" type={showPassword ? "text" : "password"} required minLength={mode === "login" ? 6 : 8} autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder={mode === "login" ? tx("Your password") : tx("At least 8 characters")} /><button type="button" aria-label={showPassword ? tx("Hide password") : tx("Show password")} onClick={() => setShowPassword((value) => !value)}><Icon name={showPassword ? "EyeOff" : "Eye"} /></button></span>
            </label>
            {mode !== "login" && <label>
             {tx("Confirm password")}
              <input name="confirmPassword" type={showPassword ? "text" : "password"} required minLength="8" autoComplete="new-password" placeholder={tx("Repeat your password")} />
            </label>}
            </>
          )}
          {err && <div className="error">{err}</div>}
          <button className="primary" type="submit" disabled={busy}>
            {busy
              ? tx("Please wait…")
              : pwOffer
                ? tx("Save password")
                : otpStep
                  ? otpStep.mode === "forgot"
                    ? tx("Reset password and sign in")
                    : tx("Confirm and continue")
                  : mode === "login"
                    ? tx("Sign in")
                    : mode === "forgot"
                      ? tx("Email me a reset code")
                      : mode === "code"
                        ? tx("Email me a sign-in code")
                        : cloudConfigured
                          ? tx("Create account")
                          : tx("Create free account")}
            <Icon name="ArrowRight" />
          </button>
          {cloudConfigured && fingerprintReady && mode === "login" && !otpStep && !pwOffer && (
            <button type="button" className="secondary fingerprint-signin" disabled={busy} onClick={(e) => fingerprintSignIn(e.currentTarget.form?.elements?.email?.value)}>
              <Icon name="Fingerprint" />
             {tx("Sign in with fingerprint or face")}
            </button>
          )}
          {pwOffer ? (
            <button type="button" className="link" disabled={busy} onClick={() => (announceSignIn(), loadCloudDb(pwOffer.user).then(({ cloudDb }) => login(cloudDb.users[0])).catch((e) => setErr(e.message)))}>
             {tx("Skip for now")}
            </button>
          ) : (
            <div className="auth-links">
              {cloudConfigured && mode === "login" && !otpStep && (
                <div className="auth-links-row">
                  <button type="button" className="link" onClick={() => (setMode("forgot"), setErr(""))}>
                   {tx("Forgot password?")}
                  </button>
                  <span aria-hidden="true">·</span>
                  <button type="button" className="link" onClick={() => (setMode("code"), setErr(""))}>
                   {tx("Use an email code")}
                  </button>
                </div>
              )}
              <p className="auth-switch">
                {mode === "login" ? tx("New to DataChat?") : tx("Already have an account?")}{" "}
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    setMode(mode === "login" ? "register" : "login");
                    setOtpStep(null);
                    setResendIn(0);
                    setErr("");
                  }}
                >
                  {mode === "login" ? tx("Create an account") : tx("Sign in")}
                </button>
              </p>
            </div>
          )}
          {mode === "register" && db.adminConfig?.paymentUrl && false && (
            <a
              className="payment-link"
              href={db.adminConfig.paymentUrl}
              target="_blank"
              rel="noreferrer"
            >
              <Icon name="CreditCard" />
             {tx("Pay online to request an access code")}
            </a>
          )}
          <small className="auth-legal">
            <Icon name="LockKeyhole" />
           {tx("By continuing, you agree to use DataChat lawfully and protect other members' privacy.")}
          </small>
          <LanguagePicker />
        </form>
      </section>
      {agreementOpen && (
        <AccessAgreement
          close={() => setAgreementOpen(false)}
          config={db.adminConfig}
        />
      )}
    </div>
  );
}
function Onboarding({ user, close }) {
  const [step, setStep] = useState(0);
  const steps = [
    {
      icon: "Sparkles",
      title: tx("Welcome, {0}", user.name.split(" ")[0]),
      text: tx("This is your private DataChat workspace. Your contacts, messages, and records are separated from every other account."),
    },
    {
      icon: "MessagesSquare",
      title: tx("Connect with people"),
      text: tx("Use the Community portal to discover members, add a trusted contact, and begin a conversation."),
    },
    {
      icon: "ShieldCheck",
      title: tx("Verify before cash release"),
      text: tx("Generate a receiver-bound claim code for each transfer. Validate the complete QR or text code—not only the six digits."),
    },
    {
      icon: "Flag",
      title: tx("Keep the community safe"),
      text: tx("Every chat includes report and block controls. Reports save the reason and recent conversation context for review."),
    },
  ];
  const item = steps[step];
  return (
    <div className="scrim onboarding-scrim">
      <section className="onboarding" role="dialog" aria-modal="true">
        <button className="skip" onClick={close}>
         {tx("Skip tour")}
        </button>
        <div className="onboard-visual">
          <div className="onboard-rings">
            <span>
              <Icon name={item.icon} size={42} />
            </span>
          </div>
        </div>
        <div className="onboard-copy">
          <p className="eyebrow">
           {tx("GETTING STARTED ·")} {step + 1} {tx("OF")} {steps.length}
          </p>
          <h2>{item.title}</h2>
          <p>{item.text}</p>
          <div className="onboard-dots">
            {steps.map((x, i) => (
              <i key={x.title} className={i === step ? "on" : ""} />
            ))}
          </div>
          <div className="onboard-actions">
            <button
              className="secondary"
              disabled={step === 0}
              onClick={() => setStep(step - 1)}
            >
              <Icon name="ArrowLeft" />
             {tx("Back")}
            </button>
            <button
              className="primary"
              onClick={() =>
                step === steps.length - 1 ? close() : setStep(step + 1)
              }
            >
              {step === steps.length - 1 ? tx("Open DataChat") : tx("Continue")}
              <Icon name={step === steps.length - 1 ? "Check" : "ArrowRight"} />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
function AccessAgreement({ close, config }) {
  return (
    <Modal title={tx("User Access & Privacy Agreement")} close={close} wide>
      <div className="legal access-agreement">
        <p>{tx("Effective July 18, 2026 · Please read before creating an account.")}</p>
        <h3>{tx("1. Account administration")}</h3>
        <p>
         {tx("DataChat administrators may view account metadata needed to operate access: your name, email address, account status, plan, registration date, access-code history, and support information. Administrators may approve, suspend, or change account access.")}
        </p>
        <h3>{tx("2. Private workspace content")}</h3>
        <p>
         {tx("Administrators are not authorized through the admin dashboard to read your messages, contacts, financial records, transaction security keys, or backup contents. Those remain private to the signed-in user account. Production deployment must enforce this boundary on the server, not only in the interface.")}
        </p>
        <h3>{tx("3. Payments and access codes")}</h3>
        <p>
         {tx("Online payments may use the payment link configured by the administrator. For approved cash payments, an administrator may issue a random one-time code. Codes can be redeemed once, may expire, and must not be purchased from an unauthorized person.")}
        </p>
        <h3>{tx("4. Backups")}</h3>
        <p>
         {tx("You are responsible for keeping a recovery password and backup copy safe. Encrypted backups can be downloaded to your phone or shared through supported device apps such as Drive or Gmail. DataChat cannot recover a forgotten backup password.")}
        </p>
        <h3>{tx("5. Financial and community responsibility")}</h3>
        <p>
         {tx("DataChat is a communication and recordkeeping tool, not a bank or money transmitter. Verify identities, rates, fees, payment instructions, and legal requirements independently. Fraud, harassment, sanctions evasion, and unlawful activity are prohibited.")}
        </p>
        <h3>{tx("6. Links and consent")}</h3>
        <p>
         {tx("Repository:")} {config?.repositoryUrl || tx("Not configured")}{tx(". Payment links and external services have their own terms. By creating an account, you acknowledge this agreement and consent to the limited administrative access described above.")}
        </p>
        <button className="primary full-btn" onClick={close}>
         {tx("I understand")}
        </button>
      </div>
    </Modal>
  );
}
const nav = [
  ["admin", "ShieldCheck", tx("Admin")],
  ["home", "MessagesSquare", tx("Messages")],
  ["portal", "UsersRound", tx("Community")],
  ["rates", "BadgeDollarSign", tx("Rates")],
  ["records", "TableProperties", tx("Transactions")],
  ["reports", "ChartNoAxesCombined", tx("Reports")],
  ["settings", "Settings", tx("Settings")],
];
const ADMIN_DASHBOARD_URL = "https://admin.datachat.harmongt.uk";
/** Administrators manage DataChat in the separate, locked-down dashboard. */
/** Settings: set or change the password used to sign in without a code. */
function PasswordPanel({ user, setToast }) {
  const [has, setHas] = useState(accountHasPassword);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const next = String(f.get("newPassword") || "");
    const problem = passwordProblem(next, user.email);
    if (problem) return setError(problem);
    if (next !== String(f.get("confirmNewPassword") || "")) return setError(tx("The two passwords don't match."));
    setBusy(true);
    setError("");
    try {
      await changeCloudPassword(next, has ? String(f.get("currentPassword") || "") : undefined);
      setHas(true);
      setOpen(false);
      setToast(has ? tx("Password changed. Your other devices were signed out.") : tx("Password saved. Next time, sign in without a code."));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel password-panel">
      <div className="panel-title">
        <div>
          <h3>
            <Icon name="KeyRound" size={18} /> {tx("Password")}
          </h3>
          <p>
            {has
              ? tx("You sign in with your email and password. Forgot it? Use “Forgot password” on the sign-in screen.")
              : tx("Set a password to sign in without waiting for an email code.")}
          </p>
        </div>
      </div>
      {open ? (
        <form className="form password-form" onSubmit={save}>
          {has && (
            <label>
             {tx("Current password")}
              <input name="currentPassword" type={show ? "text" : "password"} required autoComplete="current-password" />
            </label>
          )}
          <label>
           {tx("New password")}
            <input name="newPassword" type={show ? "text" : "password"} required minLength="8" maxLength="128" autoComplete="new-password" placeholder={tx("At least 8 characters")} />
          </label>
          <label>
           {tx("Repeat new password")}
            <input name="confirmNewPassword" type={show ? "text" : "password"} required minLength="8" maxLength="128" autoComplete="new-password" />
          </label>
          <label className="check-row">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
            <span>{tx("Show passwords")}</span>
          </label>
          {error && <div className="error" role="alert">{error}</div>}
          <div className="modal-actions">
            <button type="button" className="secondary" onClick={() => (setOpen(false), setError(""))}>
             {tx("Cancel")}
            </button>
            <button className="primary" disabled={busy}>
              {busy ? tx("Saving…") : tx("Save password")}
            </button>
          </div>
        </form>
      ) : (
        <button className="primary" onClick={() => setOpen(true)}>
          <Icon name="KeyRound" />
          {has ? tx("Change password") : tx("Set a password")}
        </button>
      )}
    </section>
  );
}
function AdminDashboardCard() {
  return (
    <div className="page">
      <Header title={tx("Administration")} sub={tx("Members, Pro codes, rate offers, communities and reports")} />
      <section className="panel admin-dashboard-card">
        <span className="community-icon">
          <Icon name="ShieldCheck" />
        </span>
        <div>
          <h2>{tx("The admin dashboard has its own secure address")}</h2>
          <p>
           {tx("Approve rate offers, create communities, manage members and Pro codes, and review reports at")} <b>{tx("admin.datachat.harmongt.uk")}</b>{tx(". It asks for a Cloudflare sign-in and a separate admin code.")}
          </p>
        </div>
        <a className="primary" href={ADMIN_DASHBOARD_URL} target="_blank" rel="noopener noreferrer">
          <Icon name="ExternalLink" />
         {tx("Open admin dashboard")}
        </a>
      </section>
    </div>
  );
}
function Sidebar({ page, setPage, user, unread = 0 }) {
  const visibleNav =
    user.role === "admin"
      ? nav.filter(([p]) => p === "admin" || p === "settings")
      : nav.filter(([p]) => p !== "admin");
  return (
    <aside>
      <div className="brand">
        <div className="logo">
          <img src="/assets/datachat-logo.png" alt={tx("DataChat")} />
        </div>
        <b>{tx("DataChat")}</b>
      </div>
      <nav>
        {/* Gold pill that slides to the active page (like the admin dashboard). */}
        {visibleNav.some(([p]) => p === page) && (
          <span className="nav-pill" aria-hidden="true" style={{ transform: `translateY(${visibleNav.findIndex(([p]) => p === page) * 55}px)` }} />
        )}
        {visibleNav.map(([p, i, l]) => (
          <button
            key={p}
            className={page === p ? "active" : ""}
            aria-current={page === p ? "page" : undefined}
            onClick={() => setPage(p)}
          >
            <Icon name={i} />
            <span>{l}</span>
            {p === "home" && unread > 0 && <em className="nav-badge" aria-label={`${unread} unread`}>{unread > 99 ? "99+" : unread}</em>}
          </button>
        ))}
      </nav>
      <div className="side-user">
        <UserAvatar person={user} />
        <div>
          <b>{user.name}</b>
          <small>{user.plan} {tx("workspace")}</small>
        </div>
      </div>
    </aside>
  );
}
function UserAvatar({ person, large = false }) {
  const initials =
    person?.name
      ?.split(" ")
      .map((x) => x[0])
      .slice(0, 2)
      .join("") || "U";
  return (
    <div
      className={`avatar ${large ? "large" : ""} ${person?.profilePhoto ? "has-photo" : ""}`}
    >
      {person?.profilePhoto ? (
        <img src={person.profilePhoto} alt={tx("{0} profile", person.name)} />
      ) : (
        initials
      )}
    </div>
  );
}
function MobileNav({ page, setPage, user, unread = 0 }) {
  const mobileNav =
    user?.role === "admin"
      ? nav.filter(([p]) => p === "admin" || p === "settings")
      : nav.filter(([p]) => p !== "reports" && p !== "admin");
  return (
    <div className="mobile-nav" style={{ "--n": mobileNav.length }}>
      {mobileNav.some(([p]) => p === page) && (
        <span className="mobile-pill" aria-hidden="true" style={{ transform: `translateX(${mobileNav.findIndex(([p]) => p === page) * 100}%)` }} />
      )}
      {mobileNav.map(([p, i, l]) => (
        <button
          key={p}
          className={page === p ? "active" : ""}
          aria-current={page === p ? "page" : undefined}
          onClick={() => setPage(p)}
        >
          <Icon name={i} />
          <small>{l}</small>
          {p === "home" && unread > 0 && <em className="nav-badge" aria-label={`${unread} unread`}>{unread > 99 ? "99+" : unread}</em>}
        </button>
      ))}
    </div>
  );
}
function Header({ title, sub, actions }) {
  return (
    <header>
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      <div className="actions">{actions}</div>
    </header>
  );
}
function PremiumGate({ feature, setPage }) {
  return (
    <div className="page">
      <section className="panel premium-gate">
        <span>
          <Icon name="Crown" size={30} />
        </span>
        <p className="eyebrow">{tx("PRO FEATURE")}</p>
        <h1>{feature}</h1>
        <p>
         {tx("This area is reserved for Pro workspaces. Redeem a Pro access code or contact the administrator to upgrade.")}
        </p>
        <button className="primary" onClick={() => setPage("settings")}>
          <Icon name="ArrowRight" />
         {tx("Open account settings")}
        </button>
      </section>
    </div>
  );
}
const sampleOffers = [
  {
    id: "offer-1",
    owner: "market",
    provider: "Dawit Exchange",
    contact: "@dawit.a",
    fromCurrency: "USD",
    toCurrency: "ETB",
    rate: 151.5,
    side: "Sell",
    instrument: "Bank transfer",
    min: 100,
    max: 2500,
    location: "Frankfurt · Asmara",
    verified: true,
    note: "Same-day confirmation during business hours.",
  },
  {
    id: "offer-2",
    owner: "market",
    provider: "Semhar Remit",
    contact: "@semhar.t",
    fromCurrency: "EUR",
    toCurrency: "ETB",
    rate: 174.2,
    side: "Sell",
    instrument: "Cash pickup",
    min: 50,
    max: 1200,
    location: "Asmara",
    verified: true,
    note: "Receiver ID required for collection.",
  },
  {
    id: "offer-3",
    owner: "market",
    provider: "Red Sea Payments",
    contact: "+971 50 555 0194",
    fromCurrency: "AED",
    toCurrency: "USD",
    rate: 0.271,
    side: "Buy",
    instrument: "Mobile money",
    min: 200,
    max: 5000,
    location: "Dubai",
    verified: false,
    note: "Rate confirmed again before order acceptance.",
  },
];
function RatesMarketplace({ db, save, user, setToast, setPage, messaging }) {
  // Signed-in members see offers shared through the server (approved by an
  // administrator, plus their own); demo mode keeps the built-in samples.
  const [remoteOffers, setRemoteOffers] = useState(null);
  const [offersError, setOffersError] = useState("");
  const loadOffers = () => {
    if (!cloudConfigured) return;
    listRateOffers()
      .then((list) => {
        setRemoteOffers(list);
        setOffersError("");
      })
      .catch((e) => setOffersError(e.message));
  };
  useEffect(loadOffers, []);
  const [base, setBase] = useState("USD");
  const [market, setMarket] = useState("UAE");
  const [assets, setAssets] = useState({
    metals: [],
    crypto: [],
    loading: true,
    error: "",
  });
  const [live, setLive] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [add, setAdd] = useState(false);
  const [search, setSearch] = useState("");
  const [refresh, setRefresh] = useState(0);
  const marketOptions = {
    UAE: { currency: "AED", label: tx("Dubai / UAE") },
    Ethiopia: { currency: "ETB", label: tx("Ethiopia") },
    Eritrea: { currency: "ERN", label: tx("Eritrea") },
    USA: { currency: "USD", label: tx("United States") },
    UK: { currency: "GBP", label: tx("United Kingdom") },
    Europe: { currency: "EUR", label: tx("Europe") },
    India: { currency: "INR", label: tx("India") },
  };
  useEffect(() => {
    const currency = marketOptions[market].currency.toLowerCase();
    const controller = new AbortController();
    setAssets((x) => ({ ...x, loading: true, error: "" }));
    Promise.allSettled([
      getMetalPrice("XAU", { signal: controller.signal }),
      getMetalPrice("XAG", { signal: controller.signal }),
      getCryptoPrices(currency, { signal: controller.signal }),
      currency === "usd"
        ? Promise.resolve({ rates: { USD: 1 } })
        : getFxRates("USD", [currency.toUpperCase()], {
            signal: controller.signal,
          }),
    ]).then(([gold, silver, crypto, fx]) => {
      const conversion =
        fx.status === "fulfilled"
          ? fx.value.rates?.[currency.toUpperCase()] || 1
          : 1;
      const metalRows = [
        ["Gold", "XAU", gold],
        ["Silver", "XAG", silver],
      ].flatMap(([name, symbol, result]) =>
        result.status === "fulfilled"
          ? [
              {
                name,
                symbol,
                value: Number(result.value.price) * conversion,
                unit: "troy oz",
              },
            ]
          : [],
      );
      const names = {
        bitcoin: ["Bitcoin", "BTC"],
        ethereum: ["Ethereum", "ETH"],
        solana: ["Solana", "SOL"],
        tether: ["Tether", "USDT"],
      };
      const cryptoRows =
        crypto.status === "fulfilled"
          ? Object.entries(crypto.value).map(([id, quote]) => ({
              name: names[id][0],
              symbol: names[id][1],
              value: quote[currency],
              change: quote[`${currency}_24h_change`],
            }))
          : [];
      setAssets({
        metals: metalRows,
        crypto: cryptoRows,
        loading: false,
        error:
          !metalRows.length || !cryptoRows.length
            ? "One market source is temporarily unavailable; available quotes are shown."
            : "",
      });
    });
    return () => controller.abort();
  }, [market, refresh]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    getFxRates(
      base,
      [
        "USD",
        "ETB",
        "ERN",
        "EUR",
        "GBP",
        "CAD",
        "JPY",
        "CHF",
        "TRY",
        "AUD",
        "CNY",
        "AED",
        "SAR",
        "INR",
      ],
      { signal: controller.signal },
    )
      .then((data) => {
        setLive(data);
        setLoading(false);
      })
      .catch((e) => {
        if (e.name !== "AbortError") {
          setError(
            tx("Live reference rates could not be loaded. Try again shortly."),
          );
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [base, refresh]);
  const offers = cloudConfigured ? remoteOffers || [] : [...sampleOffers, ...(db.rateOffers || [])];
  const visible = offers.filter((x) =>
    (x.provider + x.fromCurrency + x.toCurrency + x.instrument + x.location)
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const withdraw = async (offer) => {
    try {
      await withdrawRateOffer(offer.id);
      setToast(tx("Offer withdrawn"));
    } catch (e) {
      setToast(e.message);
    }
    loadOffers();
  };
  const messageProvider = (offer) => {
    if (offer.ownerId) {
      // A member's offer: message their real DataChat account.
      if (offer.ownerId === user.id) return setToast(tx("This is your own offer"));
      const contactId = `cloud-${offer.ownerId}`;
      const existing = db.contacts.find((x) => x.owner === user.id && x.remoteUserId === offer.ownerId);
      const message = {
        id: crypto.randomUUID(),
        owner: user.id,
        contact: existing?.id || contactId,
        sender: "me",
        content: `Rate order inquiry: ${offer.side} ${offer.fromCurrency}/${offer.toCurrency} at ${offer.rate}. Instrument: ${offer.instrument}. Please confirm availability, fees, and final amount.`,
        cloudMessage: true,
        deliveryStatus: "sending",
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      save((d) => ({
        ...d,
        contacts: existing
          ? d.contacts.map((x) => (x.id === existing.id ? { ...x, deletedAt: null } : x))
          : [
              ...d.contacts,
              {
                id: contactId,
                owner: user.id,
                remoteUserId: offer.ownerId,
                name: offer.provider,
                phone: offer.contact,
                country: offer.location || "Marketplace",
                color: "#35a57a",
                rateProvider: offer.provider,
              },
            ],
        messages: [...d.messages, message],
      }));
      messaging?.queueMessage(offer.ownerId, message);
      setToast(tx("Order inquiry sent to {0}", offer.provider));
      setPage("home");
      return;
    }
    let contact = db.contacts.find(
      (x) =>
        x.owner === user.id &&
        (x.phone === offer.contact || x.rateProvider === offer.provider),
    );
    const contactId = contact?.id || uid("c");
    const newContact = contact || {
      id: contactId,
      owner: user.id,
      name: offer.provider,
      phone: offer.contact,
      country: offer.location || "Marketplace",
      color: "#35a57a",
      rateProvider: offer.provider,
    };
    const orderText = `Rate order inquiry: ${offer.side} ${offer.fromCurrency}/${offer.toCurrency} at ${offer.rate}. Instrument: ${offer.instrument}. Please confirm availability, fees, and final amount.`;
    save((d) => ({
      ...d,
      contacts: contact ? d.contacts.map((x) => (x.id === contact.id ? { ...x, deletedAt: null } : x)) : [...d.contacts, newContact],
      messages: [
        ...d.messages,
        {
          id: uid("m"),
          owner: user.id,
          contact: contactId,
          sender: "me",
          content: orderText,
          time: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
      ],
    }));
    setToast(tx("Order inquiry added to messages"));
    setPage("home");
  };
  const rateEntries = live
    ? Object.entries(live.rates).filter(([code]) => code !== base)
    : [];
  return (
    <div className="page rates-page">
      <Header
        title={tx("Rates marketplace")}
        sub={tx("Compare official reference rates with offers posted by community providers")}
        actions={
          <button
            className="primary"
            onClick={() =>
              user.plan === "Pro"
                ? setAdd(true)
                : setToast(tx("Publishing rates is a Pro feature"))
            }
          >
            <Icon name="Plus" />
           {tx("List your rate")}
          </button>
        }
      />
      <div className="section-heading rates-toolbar">
        <div>
          <h2>{tx("Reference exchange rates")}</h2>
          <p>
            1 {base} {tx("equals the values below · official-provider data")}{live?.date ? `, ${live.date}` : ""}{tx(". Contact a provider to confirm the rate, fees and timing.")}
          </p>
        </div>
        <div className="rates-controls">
          <span className="live-pill">
            <i />
            {loading ? tx("Updating") : tx("Latest")}
          </span>
          <Select value={base} onChange={(e) => setBase(e.target.value)} aria-label={tx("Base currency")}>
            <option value="USD">{tx("USD")}</option>
            <option value="EUR">{tx("EUR")}</option>
            <option value="GBP">{tx("GBP")}</option>
          </Select>
        </div>
      </div>
      <section className="asset-market panel">
        <div className="asset-market-head">
          <div>
            <span className="eyebrow">{tx("METALS & CRYPTO")}</span>
            <h2>{tx("Global spot reference")}</h2>
            <p>
             {tx("Select a market currency. Dubai selection displays global spot converted to AED, not a local jewellery retail quote.")}
            </p>
          </div>
          <label>
           {tx("Market / country")}
            <Select value={market} onChange={(e) => setMarket(e.target.value)}>
              {Object.entries(marketOptions).map(([key, x]) => (
                <option key={key} value={key}>
                  {x.label} · {x.currency}
                </option>
              ))}
            </Select>
          </label>
        </div>
        {assets.error && (
          <div className="market-notice">
            <Icon name="CircleAlert" />
            {assets.error}
          </div>
        )}
        <div className="asset-groups">
          <div>
            <h3>
              <Icon name="Gem" />
             {tx("Precious metals")}
            </h3>
            {assets.loading ? (
              <div className="rate-skeleton" />
            ) : (
              assets.metals.map((x) => (
                <article className="asset-quote" key={x.symbol}>
                  <span>
                    <b>{x.name}</b>
                    <small>
                      {x.symbol} {tx("· per")} {x.unit}
                    </small>
                  </span>
                  <strong>
                    {Number(x.value).toLocaleString(undefined, {
                      style: "currency",
                      currency: marketOptions[market].currency,
                      maximumFractionDigits: 2,
                    })}
                  </strong>
                </article>
              ))
            )}
          </div>
          <div>
            <h3>
              <Icon name="Bitcoin" />
             {tx("Cryptocurrencies")}
            </h3>
            {assets.loading ? (
              <div className="rate-skeleton" />
            ) : (
              assets.crypto.map((x) => (
                <article className="asset-quote" key={x.symbol}>
                  <span>
                    <b>{x.name}</b>
                    <small>{x.symbol}</small>
                  </span>
                  <strong>
                    {Number(x.value).toLocaleString(undefined, {
                      style: "currency",
                      currency: marketOptions[market].currency,
                      maximumFractionDigits: x.value < 10 ? 4 : 2,
                    })}
                    <small
                      className={(x.change || 0) >= 0 ? "positive" : "negative"}
                    >
                      {Number(x.change || 0).toFixed(2)}%
                    </small>
                  </strong>
                </article>
              ))
            )}
          </div>
        </div>
        <footer>
         {tx("Sources: Gold API (XAU/XAG), CoinGecko global averages, and Frankfurter currency conversion. Reference only.")}
        </footer>
      </section>
      {error && (
        <div className="error rate-error" role="alert">
          <Icon name="CircleAlert" />
          {error}
          <button onClick={() => setRefresh((x) => x + 1)}>{tx("Retry")}</button>
        </div>
      )}
      <div className="reference-grid" aria-live="polite">
        {loading
          ? Array.from({ length: 6 }).map((_, i) => (
              <div className="rate-skeleton" key={i} />
            ))
          : rateEntries.map(([code, value]) => (
              <article key={code} className="reference-card">
                <span>{code}</span>
                <b className="mono">
                  {Number(value).toLocaleString(undefined, {
                    maximumFractionDigits: 5,
                  })}
                </b>
                <small>{tx("per 1")} {base}</small>
              </article>
            ))}
      </div>
      <div className="market-head">
        <div>
          <span className="eyebrow">{tx("COMMUNITY MARKETPLACE")}</span>
          <h2>{tx("Provider offers")}</h2>
          <p>
           {tx("Rates and terms posted by members. Verify identity and terms before ordering.")}
          </p>
        </div>
        <div className="search">
          <Icon name="Search" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tx("Search currency, provider or instrument")}
          />
        </div>
      </div>
      {cloudConfigured && offersError && <div className="error">{offersError}</div>}
      {cloudConfigured && remoteOffers && !visible.length && (
        <div className="empty-offers">
          <Icon name="Store" />
          <b>{tx("No approved offers yet")}</b>
          <small>{tx("Post your rate. It appears for everyone once an administrator approves it.")}</small>
        </div>
      )}
      <div className="offer-list">
        {visible.map((offer) => (
          <article className="offer-card" key={offer.id}>
            <div className="offer-provider">
              <div
                className="avatar"
                style={{ background: offer.verified ? "#35a57a" : "#4c5d77" }}
              >
                {offer.provider
                  .split(" ")
                  .map((x) => x[0])
                  .slice(0, 2)}
              </div>
              <div>
                <h3>
                  {offer.provider}
                  {offer.verified && <Icon name="BadgeCheck" size={16} />}
                </h3>
                <span>
                  {offer.location} · {offer.contact}
                </span>
              </div>
              {offer.mine ? (
                <small className={`user-posted offer-status ${offer.status}`}>
                  {offer.status === "pending" ? tx("Waiting for approval") : offer.status === "rejected" ? tx("Not approved") : tx("Your offer · live")}
                </small>
              ) : (
                <small className="user-posted">{offer.verified ? tx("Approved provider") : tx("User posted")}</small>
              )}
            </div>
            <div className="offer-pair">
              <span>{tx(offer.side)}</span>
              <b>
                {offer.fromCurrency} <Icon name="ArrowRight" size={16} />{" "}
                {offer.toCurrency}
              </b>
              <strong className="mono">{offer.rate}</strong>
            </div>
            <div className="offer-terms">
              <span>
                <Icon name="Landmark" />
                {tx(offer.instrument)}
              </span>
              <span>
                <Icon name="MoveHorizontal" />
                {offer.min}–{offer.max} {offer.fromCurrency}
              </span>
              <p>{offer.note}</p>
              {offer.mine && offer.status === "rejected" && offer.adminNote && <p className="offer-admin-note">{tx("Reason:")} {offer.adminNote}</p>}
            </div>
            {offer.mine ? (
              <button className="secondary" onClick={() => withdraw(offer)}>
                <Icon name="Undo2" />
               {tx("Withdraw offer")}
              </button>
            ) : (
              <button className="primary" onClick={() => messageProvider(offer)}>
                <Icon name="MessageCircle" />
               {tx("Message & place order")}
              </button>
            )}
          </article>
        ))}
      </div>
      <div className="rate-disclaimer">
        <Icon name="ShieldAlert" />
        <div>
          <b>{tx("Reference rates are not guaranteed transaction prices")}</b>
          <p>
           {tx("Rates can change and community offers are submitted by users. DataChat does not hold funds or guarantee a provider. Confirm identity, fees, final payout, timing, and local legal requirements before sending money.")}
          </p>
        </div>
      </div>
      {add && (
        <RateOfferModal
          user={user}
          save={save}
          close={() => setAdd(false)}
          setToast={setToast}
          onPosted={loadOffers}
        />
      )}
    </div>
  );
}
function RateOfferModal({ user, save, close, setToast, onPosted }) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    if (cloudConfigured) {
      setSending(true);
      setError("");
      try {
        await postRateOffer({ ...f, rate: +f.rate, min: +f.min, max: +f.max });
        setToast(tx("Sent for approval. Everyone sees it once an administrator approves it."));
        onPosted?.();
        close();
      } catch (err) {
        setError(err.message);
      } finally {
        setSending(false);
      }
      return;
    }
    const offer = {
      ...f,
      id: uid("offer"),
      owner: user.id,
      rate: +f.rate,
      min: +f.min,
      max: +f.max,
      verified: false,
      createdAt: new Date().toISOString(),
    };
    save((d) => ({ ...d, rateOffers: [...(d.rateOffers || []), offer] }));
    setToast(tx("Your market rate was published"));
    close();
  };
  const currencies = useCurrencyCodes(true);
  return (
    <Modal title={tx("Publish a market rate")} close={close} wide>
      <form className="form grid rate-form" onSubmit={submit}>
        <div className="full premium-note">
          <Icon name="Crown" />
          <div>
            <b>{tx("Pro marketplace listing")}</b>
            <small>
              {cloudConfigured
                ? tx("An administrator reviews your offer first. Once approved, signed-in members see your contact details and terms for 30 days.")
                : tx("Your contact information and terms will be visible to signed-in members.")}
            </small>
          </div>
        </div>
        <label>
         {tx("Provider or display name")}
          <input name="provider" required defaultValue={user.name} />
        </label>
        <label>
         {tx("Contact information")}
          <input
            name="contact"
            required
            placeholder={tx("Phone, email or @username")}
          />
        </label>
        <label>
         {tx("Location")}
          <input name="location" required placeholder={tx("City, country")} />
        </label>
        <label>
         {tx("Offer type")}
          <Select name="side">
            <option value="Sell">{tx("Sell")}</option>
            <option value="Buy">{tx("Buy")}</option>
            <option value="Exchange">{tx("Exchange")}</option>
          </Select>
        </label>
        <label>
         {tx("From currency")}
          <Select name="fromCurrency">
            {currencies.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </label>
        <label>
         {tx("To currency")}
          <Select name="toCurrency" defaultValue="ETB">
            {currencies.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </label>
        <label>
         {tx("Rate")}
          <input
            name="rate"
            type="number"
            min=".000001"
            step=".000001"
            required
            placeholder="e.g. 151.50"
          />
        </label>
        <label>
         {tx("Minimum amount")}
          <input name="min" type="number" min="0" required />
        </label>
        <label>
         {tx("Maximum amount")}
          <input name="max" type="number" min="0" required />
        </label>
        <label>
         {tx("Financial instrument")}
          <Select name="instrument">
            <option value="Bank transfer">{tx("Bank transfer")}</option>
            <option value="Cash pickup">{tx("Cash pickup")}</option>
            <option value="Mobile money">{tx("Mobile money")}</option>
            <option value="Debit or credit card">{tx("Debit or credit card")}</option>
            <option value="Digital wallet">{tx("Digital wallet")}</option>
            <option value="Stablecoin settlement">{tx("Stablecoin settlement")}</option>
            <option value="Other">{tx("Other")}</option>
          </Select>
        </label>
        <label className="full">
         {tx("Terms and notes")}
          <textarea
            name="note"
            required
            placeholder={tx("Fees, availability, settlement timing and identification requirements.")}
          />
        </label>
        <div className="full listing-consent">
          <Icon name="Info" />
          <span>
           {tx("I confirm this information is accurate and understand that members will contact me directly to confirm an order.")}
          </span>
        </div>
        <div className="full modal-actions">
          <button type="button" className="secondary" onClick={close}>
           {tx("Cancel")}
          </button>
          {error && <div className="error full" role="alert">{error}</div>}
          <button className="primary" disabled={sending}>
            <Icon name="Send" />
            {cloudConfigured ? (sending ? tx("Sending…") : tx("Send for approval")) : tx("Publish rate")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
/** Community > Credit: loads the groups so owners (and admins) see their members' credit. */
function CreditTab({ user, setToast }) {
  const [groups, setGroups] = useState(null);
  useEffect(() => {
    listCommunities()
      .then((list) => setGroups(list.map((g) => ({ ...g, canManage: g.canManage || (user.role === "admin" && g.adminRun) }))))
      .catch((e) => (setToast(e.message), setGroups([])));
  }, []);
  return <CreditPanel groups={groups} setToast={setToast} currencies={priorityCurrencies} />;
}
function Portal({ db, save, user, setToast, setPage }) {
  const [tab, setTab] = useState("groups");
  const [search, setSearch] = useState("");
  const [country, setCountry] = useState("All");
  const contacts = db.contacts.filter((x) => x.owner === user.id && !x.deletedAt);
  const openPerson = (person) => {
    setPage("home");
    setTimeout(() => window.dispatchEvent(new CustomEvent(OPEN_CHAT_EVENT, { detail: person.id })), 0);
  };
  const countries = ["All", ...new Set(contacts.map((x) => x.country).filter(Boolean))];
  const query = search.trim().toLowerCase();
  const visible = contacts.filter(
    (x) =>
      [x.name, x.phone, x.country, x.username].join(" ").toLowerCase().includes(query) &&
      (country === "All" || x.country === country),
  );
  return (
    <div className="page portal-page">
      <Header title={tx("Community")} sub={tx("Groups you can join, and the people you've added.")} />
      <div className="seg-tabs" role="tablist" aria-label={tx("Community")}>
        <button type="button" role="tab" aria-selected={tab === "groups"} className={tab === "groups" ? "active" : ""} onClick={() => setTab("groups")}>
          <Icon name="Network" size={16} />
         {tx("Groups")}
        </button>
        <button type="button" role="tab" aria-selected={tab === "contacts"} className={tab === "contacts" ? "active" : ""} onClick={() => setTab("contacts")}>
          <Icon name="UsersRound" size={16} />
         {tx("Contacts")}
          {contacts.length > 0 && <em>{contacts.length}</em>}
        </button>
        {cloudConfigured && (
          <button type="button" role="tab" aria-selected={tab === "credit"} className={tab === "credit" ? "active" : ""} onClick={() => setTab("credit")}>
            <Icon name="Wallet" size={16} />
           {tx("Credit")}
          </button>
        )}
      </div>
      {tab === "credit" && <CreditTab user={user} setToast={setToast} />}
      {tab === "groups" &&
        (cloudConfigured ? (
          <CloudCommunityManager user={user} setToast={setToast} />
        ) : (
          <CommunityManager db={db} save={save} user={user} setToast={setToast} />
        ))}
      {tab === "contacts" && (
        <>
          {contacts.length > 0 && (
            <div className="portal-toolbar">
              <div className="search">
                <Icon name="Search" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tx("Search name, phone or city")} aria-label={tx("Search contacts")} />
              </div>
              {countries.length > 2 && (
                <Select value={country} onChange={(e) => setCountry(e.target.value)} aria-label={tx("Filter contacts by country")}>
                  {countries.map((x) => (
                    <option key={x} value={x}>{tx(x)}</option>
                  ))}
                </Select>
              )}
            </div>
          )}
          <div className="member-grid">
            {visible.map((person) => (
              <article className="member-card contact-row" key={person.id}>
                <UserAvatar person={person} />
                <div>
                  <h3>
                    {person.name}
                    {person.remoteUserId && <Icon name="BadgeCheck" size={16} />}
                  </h3>
                  <span>{[person.phone, person.country].filter(Boolean).join(" · ")}</span>
                </div>
                <button className="icon-btn" onClick={() => openPerson(person)} aria-label={tx("Chat with {0}", person.name)}>
                  <Icon name="MessageCircle" />
                </button>
              </article>
            ))}
          </div>
          {!visible.length && (
            <Empty
              icon="Users"
              title={contacts.length ? tx("No one matches") : tx("No contacts yet")}
              text={
                contacts.length
                  ? tx("Try another name, phone or city.")
                  : tx("Scan someone's DataChat QR code, or enter their contact code in Messages. Only people you add appear here.")
              }
            />
          )}
        </>
      )}
    </div>
  );
}
/**
 * Communities shared through the server (signed-in members). Administrators
 * create the top-level communities (open to join); members create groups
 * beneath them, and the group's owner approves who joins.
 */
function CloudCommunityManager({ user, setToast }) {
  const [groups, setGroups] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [chatId, setChatId] = useState(() => new URLSearchParams(window.location.search).get("group") || "");
  // An invite link (?join=CODE) opens the "join with a code" window, filled in.
  const [inviteOpen, setInviteOpen] = useState(() => sessionStorage.getItem(PENDING_INVITE) || "");
  useEffect(() => sessionStorage.removeItem(PENDING_INVITE), []);
  const [created, setCreated] = useState(null); // { name, inviteCode } after starting a private group
  const [settingsId, setSettingsId] = useState("");
  useEffect(() => {
    const open = (e) => (sessionStorage.removeItem(PENDING_INVITE), setInviteOpen(e.detail || " "));
    window.addEventListener("datachat:join-invite", open);
    return () => window.removeEventListener("datachat:join-invite", open);
  }, []);
  // A tapped group notification opens that group's chat.
  useEffect(() => {
    const open = (e) => setChatId(e.detail);
    window.addEventListener("datachat:open-group", open);
    return () => window.removeEventListener("datachat:open-group", open);
  }, []);
  const chatGroup = chatId && groups?.find((g) => g.id === chatId && g.myRole);
  const load = () =>
    listCommunities()
      .then((list) => {
        setGroups(list);
        setError("");
      })
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);
  const act = async (key, fn, done) => {
    setBusy(key);
    try {
      const result = await fn();
      if (done) setToast(typeof done === "function" ? done(result) : done);
      return true;
    } catch (e) {
      setToast(e.message);
      return false;
    } finally {
      setBusy("");
      load();
    }
  };
  // Parents first, each followed by its own groups.
  const list = (() => {
    const all = groups || [];
    const kids = new Map();
    for (const c of all) {
      const key = all.some((p) => p.id === c.parentId) ? c.parentId : null;
      if (!kids.has(key)) kids.set(key, []);
      kids.get(key).push(c);
    }
    const out = [];
    const walk = (key) => (kids.get(key) || []).forEach((c) => (out.push(c), walk(c.id)));
    walk(null);
    return out;
  })();
  // You can start a group only beneath a community you belong to.
  const eligibleParents = list.filter((g) => g.allowSubgroups && g.level < 4 && g.myRole);
  const createGroup = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    let result;
    act(
      "create",
      async () => (result = await createCommunity({ ...f, allowSubgroups: f.allowSubgroups === "on", requireApproval: f.requireApproval === "on" })),
      f.visibility === "private" ? `${f.name} created. Share its invite code with the people you want in.` : `${f.name} created. People can find it in Community.`,
    ).then((ok) => {
      if (!ok) return;
      setCreateOpen(false);
      if (result?.inviteCode) setCreated({ name: f.name, inviteCode: result.inviteCode });
    });
  };
  const joinWithCode = (e) => {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code") || "");
    act("invite", () => joinCommunityByInvite(code), (r) => (r.status === "member" ? tx("You joined {0}", r.name) : tx("Request sent to the owner of {0}", r.name))).then(
      (ok) => ok && setInviteOpen(""),
    );
  };
  const settingsGroup = settingsId && groups?.find((g) => g.id === settingsId && g.canManage);
  const waiting = list.reduce((n, g) => n + (g.pendingRequests?.length || 0), 0);
  return (
    <section className="community-hub">
      <div className="community-title">
        <div>
          <p>
            {waiting > 0 && <b className="waiting-note">{waiting} {tx("waiting for your approval ·")} </b>}
           {tx("Join a community, or start a local group beneath one. You approve who joins the groups you start.")}
          </p>
        </div>
        <div className="community-title-actions">
          <button className="secondary" onClick={() => setInviteOpen(" ")}>
            <Icon name="Ticket" />
           {tx("Join with a code")}
          </button>
          <button className="primary" onClick={() => setCreateOpen(true)} disabled={!eligibleParents.length}>
            <Icon name="UsersRound" />
           {tx("Start a group")}
          </button>
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      {!groups && !error && <p className="muted">{tx("Loading communities…")}</p>}
      <div className="community-tree">
        {list.map((group) => {
          const parent = list.find((x) => x.id === group.parentId);
          const member = Boolean(group.myRole);
          return (
            <article key={group.id} style={{ "--depth": Math.min(group.level || 0, 3) }}>
              <div className="community-path">
                {parent ? (
                  <>
                    <Icon name="CornerDownRight" />
                   {tx("Under")} {parent.name}
                  </>
                ) : (
                  <>
                    <Icon name="Network" />
                   {tx("Run by DataChat")}
                  </>
                )}
              </div>
              <div className="community-main">
                <span className="community-icon">
                  <Icon name="MapPinned" />
                </span>
                <div>
                  <h3>{group.name}</h3>
                  <p>{group.purpose}</p>
                  <div className="community-meta">
                    <span>
                      <Icon name="MapPin" />
                      {group.location}
                    </span>
                    <span>
                      <Icon name="Users" />
                      {group.memberCount} {tx("member")}{group.memberCount === 1 ? "" : "s"}
                    </span>
                    <span>
                      <Icon name={group.adminRun ? "ShieldCheck" : "UserRound"} />
                      {group.adminRun ? tx("Open to everyone") : tx("Started by {0}", group.ownerName || "a member")}
                    </span>
                    {!group.adminRun && (
                      <span className={group.visibility === "private" ? "privacy-chip private" : "privacy-chip"}>
                        <Icon name={group.visibility === "private" ? "Lock" : "Globe"} />
                        {group.visibility === "private" ? tx("Private") : tx("Public")}
                        {group.requireApproval ? tx(" · approval") : tx(" · open")}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="community-actions">
                {member && (
                  <button className="primary" onClick={() => setChatId(group.id)}>
                    <Icon name="MessageCircle" />
                   {tx("Open chat")}
                  </button>
                )}
                {group.canManage && (
                  <button className="secondary" onClick={() => setSettingsId(group.id)}>
                    <Icon name="Settings2" />
                   {tx("Settings")}
                  </button>
                )}
                {group.myRole === "member" && (
                  <button className="secondary" disabled={busy === group.id} onClick={() => act(group.id, () => leaveCommunity(group.id), `You left ${group.name}`)}>
                   {tx("Leave")}
                  </button>
                )}
                {!member && group.myRequest === "pending" && (
                  <button className="secondary" disabled>
                   {tx("Waiting for approval")}
                  </button>
                )}
                {!member && group.myRequest !== "pending" && (
                  <button
                    className="secondary"
                    disabled={busy === group.id}
                    onClick={() =>
                      act(group.id, () => joinCommunity(group.id), (r) => (r.status === "member" ? tx("You joined {0}", group.name) : tx("Request sent to the owner of {0}", group.name)))
                    }
                  >
                    {group.adminRun || !group.requireApproval ? tx("Join") : group.myRequest === "declined" ? tx("Ask again") : tx("Request to join")}
                  </button>
                )}
              </div>
              {group.canManage && group.pendingRequests?.length > 0 && (
                <div className="join-request-list">
                  <b>{tx("Join requests")}</b>
                  {group.pendingRequests.map((request) => (
                    <div key={request.userId}>
                      <span>
                        {request.name}
                        <small>{request.username ? `@${request.username}` : ""}</small>
                      </span>
                      <button
                        className="secondary"
                        disabled={busy === request.userId}
                        onClick={() => act(request.userId, () => decideCommunityRequest(group.id, request.userId, true), `${request.name} joined ${group.name}`)}
                      >
                       {tx("Approve")}
                      </button>
                      <button
                        className="icon-btn danger"
                        aria-label={tx("Decline {0}", request.name)}
                        disabled={busy === request.userId}
                        onClick={() => act(request.userId, () => decideCommunityRequest(group.id, request.userId, false), "Request declined")}
                      >
                        <Icon name="X" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>
      {createOpen && (
        <Modal title={tx("Start a group")} close={() => setCreateOpen(false)}>
          <form className="form" onSubmit={createGroup}>
            <label>
             {tx("Inside which community?")}
              <Select name="parentId" required defaultValue="">
                <option value="" disabled>
                 {tx("Choose a community…")}
                </option>
                {eligibleParents.map((x) => (
                  <option key={x.id} value={x.id}>
                    {"—".repeat(x.level || 0)} {x.name} · {x.location}
                  </option>
                ))}
              </Select>
            </label>
            <label>
             {tx("Group name")}
              <input name="name" required minLength="3" maxLength="60" />
            </label>
            <label>
             {tx("Location")}
              <input name="location" required placeholder={tx("City, area or country")} maxLength="80" />
            </label>
            <label>
             {tx("Purpose")}
              <textarea name="purpose" required minLength="12" maxLength="400" placeholder={tx("What this group is for")} />
            </label>
            <fieldset className="privacy-choice">
              <legend>{tx("Who can find this group?")}</legend>
              <label>
                <input type="radio" name="visibility" value="public" defaultChecked />
                <span>
                  <Icon name="Globe" />
                  <b>{tx("Public")}</b>
                  <small>{tx("Everyone sees it in Community and can ask to join.")}</small>
                </span>
              </label>
              <label>
                <input type="radio" name="visibility" value="private" />
                <span>
                  <Icon name="Lock" />
                  <b>{tx("Private")}</b>
                  <small>{tx("Hidden. Only people you give the invite code can join.")}</small>
                </span>
              </label>
            </fieldset>
            <label className="check-row">
              <input type="checkbox" name="requireApproval" defaultChecked />
              <span>
                <b>{tx("Approve new members")}</b>
                <small>{tx("You accept each person before they join. Turn off to let them in at once.")}</small>
              </span>
            </label>
            <label className="check-row">
              <input type="checkbox" name="allowSubgroups" />
              <span>
                <b>{tx("Allow groups inside this one")}</b>
                <small>{tx("Members can start smaller groups beneath yours.")}</small>
              </span>
            </label>
            <button className="primary" disabled={busy === "create"}>
              <Icon name="Plus" />
              {busy === "create" ? tx("Creating…") : tx("Create group")}
            </button>
          </form>
        </Modal>
      )}
      {inviteOpen && (
        <Modal title={tx("Join with a code")} close={() => setInviteOpen("")}>
          <form className="form" onSubmit={joinWithCode}>
            <p className="muted">{tx("Private groups don't show in the list. Type the 8-character code the group's owner gave you.")}</p>
            <label>
             {tx("Invite code")}
              <input
                name="code"
                required
                autoFocus
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck="false"
                maxLength="12"
                className="invite-input"
                defaultValue={inviteOpen.trim()}
                placeholder={tx("ABCD 2345")}
              />
            </label>
            <button className="primary" disabled={busy === "invite"}>
              <Icon name="LogIn" />
              {busy === "invite" ? tx("Joining…") : tx("Join group")}
            </button>
          </form>
        </Modal>
      )}
      {created && (
        <Modal title={tx("{0} is ready", created.name)} close={() => setCreated(null)}>
          <div className="form">
            <InviteCodeCard name={created.name} code={created.inviteCode} setToast={setToast} />
          </div>
        </Modal>
      )}
      {settingsGroup && (
        <GroupSettingsModal group={settingsGroup} setToast={setToast} close={() => setSettingsId("")} reload={load} />
      )}
      {chatGroup && <GroupChat group={chatGroup} user={user} setToast={setToast} close={() => (setChatId(""), load())} />}
    </section>
  );
}

/** Shows a private group's invite code with Copy and Share. */
function InviteCodeCard({ name, code, setToast, compact = false }) {
  const link = communityInviteLink(code);
  const pretty = `${code.slice(0, 4)} ${code.slice(4)}`;
  const text = `Join my private group "${name}" on DataChat. Invite code: ${pretty}\n${link}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setToast(tx("Invite copied"));
    } catch {
      setToast(tx("Invite code: {0}", pretty));
    }
  };
  const share = async () => {
    try {
      if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Share")) await NativeShare.share({ title: tx("Join {0}", name), text, dialogTitle: "Share invite" });
      else if (navigator.share) await navigator.share({ title: tx("Join {0}", name), text });
      else return copy();
    } catch (e) {
      if (e?.name !== "AbortError" && !/cancel/i.test(String(e?.message || e))) setToast(tx("Sharing failed; use Copy instead"));
    }
  };
  return (
    <div className="invite-card">
      {!compact && <p className="muted">{tx("Only people with this code can find and join the group. Share it with the people you want in.")}</p>}
      <div className="invite-code" aria-label={tx("Invite code")}>{pretty}</div>
      <div className="invite-actions">
        <button className="secondary" onClick={copy}>
          <Icon name="Copy" />
         {tx("Copy")}
        </button>
        <button className="primary" onClick={share}>
          <Icon name="Share2" />
         {tx("Share invite")}
        </button>
      </div>
    </div>
  );
}

/** Owner: public or private, approval on or off, and a new invite code. */
function GroupSettingsModal({ group, setToast, close, reload }) {
  const [busy, setBusy] = useState(false);
  const save = async (changes, done) => {
    setBusy(true);
    try {
      await updateCommunitySettings({ id: group.id, ...changes });
      setToast(done);
      reload();
    } catch (e) {
      setToast(e.message);
    } finally {
      setBusy(false);
    }
  };
  const isPrivate = group.visibility === "private";
  return (
    <Modal title={tx("{0} settings", group.name)} close={close}>
      <div className="form">
        <div className="seg-tabs" role="tablist" aria-label={tx("Who can find this group")}>
          <button role="tab" aria-selected={!isPrivate} className={!isPrivate ? "active" : ""} disabled={busy} onClick={() => isPrivate && save({ visibility: "public" }, `${group.name} is now public`)}>
            <Icon name="Globe" /> {tx("Public")}
          </button>
          <button role="tab" aria-selected={isPrivate} className={isPrivate ? "active" : ""} disabled={busy} onClick={() => !isPrivate && save({ visibility: "private" }, `${group.name} is now private`)}>
            <Icon name="Lock" /> {tx("Private")}
          </button>
        </div>
        <p className="muted">{isPrivate ? tx("Hidden from the list. Only people with the invite code can join.") : tx("Everyone sees this group in Community.")}</p>
        <label className="check-row">
          <input
            type="checkbox"
            checked={group.requireApproval}
            disabled={busy}
            onChange={(e) => save({ requireApproval: e.target.checked }, e.target.checked ? "New members now need your approval" : "People now join at once")}
          />
          <span>
            <b>{tx("Approve new members")}</b>
            <small>{group.requireApproval ? tx("You accept each person before they join.") : tx("People join at once, without waiting for you.")}</small>
          </span>
        </label>
        {isPrivate && group.inviteCode && (
          <>
            <InviteCodeCard name={group.name} code={group.inviteCode} setToast={setToast} compact />
            <button
              className="link danger-link"
              disabled={busy}
              onClick={() => confirm(tx("Make a new invite code? The old code stops working.")) && save({ resetInvite: true }, "New invite code made; the old one no longer works")}
            >
             {tx("Make a new code (the old one stops working)")}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}

function CommunityManager({ db, save, user, setToast }) {
  const [createOpen, setCreateOpen] = useState(false);
  const [manage, setManage] = useState(null);
  const communities = db.communities || [];
  const eligibleParents = communities.filter(
    (x) => x.permissions?.allowSubgroups,
  );
  const createGroup = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    const parent = communities.find((x) => x.id === f.parentId);
    if (!parent)
      return setToast(tx("Choose an administrator-created parent community"));
    const group = {
      id: uid("community"),
      name: f.name,
      location: f.location,
      purpose: f.purpose,
      parentId: parent.id,
      level: (parent.level || 0) + 1,
      createdBy: user.id,
      permissions: {
        allowSubgroups: f.allowSubgroups === "on",
        allowInvites: true,
      },
      members: [user.id],
      contactMembers: [],
      admins: [user.id],
      createdAt: new Date().toISOString(),
    };
    save((d) => ({ ...d, communities: [...(d.communities || []), group] }));
    setToast(tx("{0} created under {1}", group.name, parent.name));
    setCreateOpen(false);
  };
  const join = (group) => {
    save((d) => ({
      ...d,
      communities: d.communities.map((x) =>
        x.id === group.id
          ? { ...x, joinRequests: [...(x.joinRequests || []).filter((request) => request.userId !== user.id), { userId: user.id, name: user.name, email: user.email, status: "pending", requestedAt: new Date().toISOString() }] }
          : x,
      ),
    }));
    setToast(tx("Join request sent to the owner of {0}", group.name));
  };
  const decideJoin = (groupId, requesterId, approved) => {
    save((d) => ({ ...d, communities: d.communities.map((x) => x.id !== groupId ? x : ({
      ...x,
      members: approved ? [...new Set([...(x.members || []), requesterId])] : (x.members || []),
      joinRequests: (x.joinRequests || []).map((request) => request.userId === requesterId ? { ...request, status: approved ? "approved" : "declined", decidedAt: new Date().toISOString() } : request),
    })) }));
    setToast(approved ? tx("Join request approved") : tx("Join request declined"));
  };
  const saveMembers = (e) => {
    e.preventDefault();
    const chosen = new FormData(e.currentTarget).getAll("contacts");
    save((d) => ({
      ...d,
      communities: d.communities.map((x) =>
        x.id === manage.id
          ? {
              ...x,
              contactMembers: [
                ...new Set([...(x.contactMembers || []), ...chosen]),
              ],
            }
          : x,
      ),
    }));
    setToast(tx("Community invitations updated"));
    setManage(null);
  };
  return (
    <section className="community-hub">
      <div className="community-title">
        <div>
          <span className="eyebrow">{tx("COMMUNITY HIERARCHY")}</span>
          <h2>{tx("Your communities")}</h2>
          <p>
           {tx("Create a local group beneath an approved parent community, then invite trusted contacts.")}
          </p>
        </div>
        <button
          className="primary"
          onClick={() => setCreateOpen(true)}
          disabled={!eligibleParents.length}
        >
          <Icon name="UsersRound" />
         {tx("Create community")}
        </button>
      </div>
      <div className="community-tree">
        {communities.map((group) => {
          const parent = communities.find((x) => x.id === group.parentId);
          const isMember = (group.members || []).includes(user.id);
          const pendingRequest = (group.joinRequests || []).some((request) => request.userId === user.id && request.status === "pending");
          const canManage =
            (group.admins || []).includes(user.id) ||
            group.createdBy === user.id;
          return (
            <article
              key={group.id}
              style={{ "--depth": Math.min(group.level || 0, 3) }}
            >
              <div className="community-path">
                {parent ? (
                  <>
                    <Icon name="CornerDownRight" />
                   {tx("Under")} {parent.name}
                  </>
                ) : (
                  <>
                    <Icon name="Network" />
                   {tx("Administrator root")}
                  </>
                )}
              </div>
              <div className="community-main">
                <span className="community-icon">
                  <Icon name="MapPinned" />
                </span>
                <div>
                  <h3>{group.name}</h3>
                  <p>{group.purpose}</p>
                  <div className="community-meta">
                    <span>
                      <Icon name="MapPin" />
                      {group.location}
                    </span>
                    <span>
                      <Icon name="Users" />
                      {(group.members || []).length +
                        (group.contactMembers || []).length}{" "}
                     {tx("members")}
                    </span>
                    <span>
                      <Icon name="ShieldCheck" />
                     {tx("Level")} {group.level || 0}
                    </span>
                  </div>
                </div>
              </div>
              <div className="community-actions">
                {!isMember && (
                  <button className="secondary" disabled={pendingRequest} onClick={() => join(group)}>
                    {pendingRequest ? tx("Approval pending") : tx("Request to join")}
                  </button>
                )}
                {canManage && group.permissions?.allowInvites && (
                  <button
                    className="secondary"
                    onClick={() => setManage(group)}
                  >
                    <Icon name="UserPlus" />
                   {tx("Invite contacts")}
                  </button>
                )}
              </div>
              {canManage && (group.joinRequests || []).some((request) => request.status === "pending") && (
                <div className="join-request-list">
                  <b>{tx("Join requests")}</b>
                  {(group.joinRequests || []).filter((request) => request.status === "pending").map((request) => (
                    <div key={request.userId}><span>{request.name}<small>{request.email}</small></span><button className="secondary" onClick={() => decideJoin(group.id, request.userId, true)}>{tx("Approve")}</button><button className="icon-btn danger" aria-label={tx("Decline {0}", request.name)} onClick={() => decideJoin(group.id, request.userId, false)}><Icon name="X" /></button></div>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>
      {createOpen && (
        <Modal
          title={tx("Create a community group")}
          close={() => setCreateOpen(false)}
        >
          <form className="form" onSubmit={createGroup}>
            <label>
             {tx("Parent community")}
              <Select name="parentId" required defaultValue="">
                <option value="" disabled>
                 {tx("Choose approved community…")}
                </option>
                {eligibleParents.map((x) => (
                  <option key={x.id} value={x.id}>
                    {"—".repeat(x.level || 0)} {x.name} · {x.location}
                  </option>
                ))}
              </Select>
              <small>{tx("Your group inherits its place in this hierarchy.")}</small>
            </label>
            <label>
             {tx("Community name")}
              <input name="name" required maxLength="60" />
            </label>
            <label>
             {tx("Specific location")}
              <input
                name="location"
                required
                placeholder={tx("City, region or country")}
              />
            </label>
            <label>
             {tx("Purpose")}
              <textarea
                name="purpose"
                required
                minLength="12"
                placeholder={tx("What this community exists to do")}
              />
            </label>
            <label className="check-row">
              <input type="checkbox" name="allowSubgroups" />
              <span>
                <b>{tx("Allow subgroups")}</b>
                <small>
                 {tx("Members with authority may create another level below this group.")}
                </small>
              </span>
            </label>
            <button className="primary">
              <Icon name="Plus" />
             {tx("Create community")}
            </button>
          </form>
        </Modal>
      )}
      {manage && (
        <Modal
          title={tx("Invite contacts to {0}", manage.name)}
          close={() => setManage(null)}
        >
          <form className="form" onSubmit={saveMembers}>
            <p className="form-note">
             {tx("Invited contacts are added as community members in this workspace.")}
            </p>
            <div className="invite-list">
              {db.contacts
                .filter((x) => x.owner === user.id)
                .map((x) => (
                  <label className="check-row" key={x.id}>
                    <input
                      type="checkbox"
                      name="contacts"
                      value={x.id}
                      defaultChecked={(manage.contactMembers || []).includes(
                        x.id,
                      )}
                    />
                    <span>
                      <b>{x.name}</b>
                      <small>
                        {x.phone} · {x.country}
                      </small>
                    </span>
                  </label>
                ))}
            </div>
            <button className="primary">
              <Icon name="Send" />
             {tx("Save invitations")}
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}
const DELIVERY_LABEL = { sending: "sending…", waiting: "waiting for network", sent: "sent", failed: "not sent" };
function Home({ db, save, user, setToast, setPage, messaging, unreadCounts = {}, pendingAdd, clearPendingAdd }) {
  const last = lastMessageByContact(db.messages, user.id);
  // Most recent conversation first, like other chat apps.
  const contacts = db.contacts
    .filter((x) => x.owner === user.id && !x.deletedAt)
    .map((x, index) => ({ x, index }))
    .sort((a, b) => (last[b.x.id]?.order ?? -1) - (last[a.x.id]?.order ?? -1) || a.index - b.index)
    .map(({ x }) => x);
  // Phones start on the conversation list (so unread chats are visible);
  // wide screens open the most recent conversation.
  const [selected, setSelected] = useState(() =>
    window.matchMedia?.("(max-width: 780px)").matches ? null : contacts[0]?.id,
  ),
    [search, setSearch] = useState(""),
    [add, setAdd] = useState(() => Boolean(pendingAdd)),
    [alertsOpen, setAlertsOpen] = useState(false),
    [report, setReport] = useState(null),
    [deleting, setDeleting] = useState(null),
    [attachments, setAttachments] = useState(false);
  const messagesRef = useRef(null);
  const recorderRef = useRef(null);
  const recordingChunksRef = useRef([]);
  const [recording, setRecording] = useState(false);
  const c = contacts.find((x) => x.id === selected),
    msgs = db.messages.filter(
      (x) => x.owner === user.id && x.contact === selected,
    );
  const openUnread = selected ? unreadCounts[selected] || 0 : 0;
  // Tell the messaging layer which chat is open, and mark it read.
  useEffect(() => {
    messaging?.setOpenChat(selected || null);
    return () => messaging?.setOpenChat(null);
  }, [selected]);
  useEffect(() => {
    if (!selected || !openUnread) return;
    const markWhenVisible = () => document.visibilityState !== "hidden" && messaging?.markChatRead(selected);
    markWhenVisible();
    document.addEventListener("visibilitychange", markWhenVisible);
    return () => document.removeEventListener("visibilitychange", markWhenVisible);
  }, [selected, openUnread]);
  useEffect(() => {
    const open = (event) => {
      if (db.contacts.some((x) => x.id === event.detail)) setSelected(event.detail);
    };
    window.addEventListener(OPEN_CHAT_EVENT, open);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, open);
  }, [db.contacts]);
  useEffect(() => {
    if (pendingAdd) setAdd(true);
  }, [pendingAdd]);
  /** Shows the message now; the outbox delivers it, retrying on a slow network. */
  const deliver = (contact, message) => {
    if (contact?.remoteUserId && messaging) messaging.queueMessage(contact.remoteUserId, message);
  };
  const send = async (e) => {
    e.preventDefault();
    if (c?.blocked) return setToast(tx("This member is blocked"));
    const inp = e.currentTarget.elements.message;
    if (!inp.value.trim()) return;
    const message = {
      id: c?.remoteUserId ? crypto.randomUUID() : uid("m"),
      owner: user.id,
      contact: selected,
      sender: "me",
      content: inp.value.trim(),
      cloudMessage: Boolean(c?.remoteUserId),
      deliveryStatus: c?.remoteUserId ? "sending" : "sent",
      time: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
    inp.value = "";
    growComposer(inp);
    inp.focus();
    save((d) => ({
      ...d,
      messages: [...d.messages, message],
    }));
    deliver(c, message);
  };
  const sendTransaction = async (record) => {
    if (!c || c.blocked) return;
    const transaction = transactionPayload(record);
    const content = transactionText(transaction);
    const message = {
      id: c.remoteUserId ? crypto.randomUUID() : uid("m"),
      owner: user.id,
      contact: c.id,
      sender: "me",
      content,
      time: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
      recordId: record.id,
      transaction,
      cloudMessage: Boolean(c.remoteUserId),
      deliveryStatus: c.remoteUserId ? "sending" : "sent",
    };
    save((d) => ({
      ...d,
      messages: [...d.messages, message],
    }));
    setAttachments(false);
    deliver(c, message);
    setToast(tx("Transaction {0} {1} to {2}", record.id, c.remoteUserId ? "is on its way" : "sent", c.name));
  };
  const toggleVoiceRecording = async () => {
    if (user.plan !== "Pro") return setToast(tx("Voice messages are available with DataChat Pro"));
    if (!c || c.blocked) return;
    if (recording) return recorderRef.current?.stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : undefined });
      recordingChunksRef.current = [];
      recorder.ondataavailable = (event) => event.data.size && recordingChunksRef.current.push(event.data);
      recorder.onstop = async () => {
        setRecording(false);
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(recordingChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (!blob.size) return;
        if (blob.size > 900000) return setToast(tx("Voice message is too long. Keep recordings under about one minute."));
        const voiceUrl = await new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsDataURL(blob); });
        const message = { id: c.remoteUserId ? crypto.randomUUID() : uid("m"), owner: user.id, contact: c.id, sender: "me", content: "Voice message", voiceUrl, voiceType: blob.type, cloudMessage: Boolean(c.remoteUserId), deliveryStatus: c.remoteUserId ? "sending" : "sent", time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) };
        save((d) => ({ ...d, messages: [...d.messages, message] }));
        deliver(c, message);
      };
      recorder.start(250);
      recorderRef.current = recorder;
      setRecording(true);
    } catch (error) {
      setToast(
        error?.name === "NotAllowedError" || error?.name === "SecurityError"
          ? tx("DataChat isn't allowed to use the microphone. Allow it in your phone's Settings > Apps > DataChat > Permissions.")
          : error?.name === "NotFoundError"
            ? tx("No microphone was found on this device.")
            : tx("Microphone unavailable: {0}", error?.message || error),
      );
    }
  };
  const scrolledChatRef = useRef(null);
  useEffect(() => {
    // Opening a chat jumps straight to the newest message; a new message in
    // the open chat glides. Wait a frame so cards and QR codes have laid out.
    const switched = scrolledChatRef.current !== selected;
    scrolledChatRef.current = selected;
    const frame = requestAnimationFrame(() => {
      const el = messagesRef.current;
      el?.scrollTo({ top: el.scrollHeight, behavior: switched ? "instant" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [msgs.length, selected]);
  return (
    <div className="home">
      <div className={"contact-pane " + (c ? "has-chat" : "")}>
        <Header
          title={tx("Messages")}
          sub={tx("{0} trusted contacts", contacts.length)}
          actions={
            <>
              <button
                className="icon-btn bell-button"
                aria-label={totalUnread(unreadCounts) ? tx("Notifications, {0} unread", totalUnread(unreadCounts)) : tx("Notifications")}
                onClick={() => setAlertsOpen(true)}
              >
                <Icon name="Bell" />
                {totalUnread(unreadCounts) > 0 && <em className="nav-badge">{totalUnread(unreadCounts)}</em>}
              </button>
              <MyContactQr user={user} setToast={setToast} />
              <button className="primary compact" onClick={() => setAdd(true)}>
                <Icon name="UserPlus" />
               {tx("Add contact")}
              </button>
            </>
          }
        />
        <div className="ad">
          <img
            src="/assets/datachat-transfer-ad.png"
            alt={tx("Secure international transfer confirmation")}
          />
          <div>
            <span>{tx("SECURE CASH HANDOFF")}</span>
            <b>{tx("Verify the right receiver.")}</b>
            <p>{tx("Receiver-bound QR and text claim codes.")}</p>
          </div>
          <button onClick={() => setPage("records")}>{tx("Open transfers")}</button>
        </div>
        <div className="search">
          <Icon name="Search" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tx("Search name or phone")}
          />
        </div>
        <div className="contact-list">
          {contacts
            .filter((x) =>
              (x.name + x.phone).toLowerCase().includes(search.toLowerCase()),
            )
            .map((x) => (
              <button
                className={x.id === selected ? "selected" : ""}
                onClick={() => setSelected(x.id)}
                key={x.id}
              >
                <div className="avatar" style={{ background: x.color }}>
                  {x.name
                    .split(" ")
                    .map((y) => y[0])
                    .slice(0, 2)}
                </div>
                <div className="contact-text">
                  <b>{x.name}</b>
                  <small className={unreadCounts[x.id] ? "unread-preview" : ""}>
                    {last[x.id]
                      ? `${last[x.id].message.sender === "me" ? "You: " : ""}${messagePreview(last[x.id].message)}`
                      : `${x.phone} · ${x.country}`}
                  </small>
                </div>
                <span className="contact-meta">
                  {last[x.id] && <small>{last[x.id].message.time}</small>}
                  {unreadCounts[x.id] > 0 && (
                    <em className="unread-badge" aria-label={`${unreadCounts[x.id]} unread`}>
                      {unreadCounts[x.id]}
                    </em>
                  )}
                </span>
              </button>
            ))}
          {!contacts.length && (
            <Empty
              icon="Users"
              title={tx("No contacts yet")}
              text={tx("Add a trusted contact to start messaging.")}
            />
          )}
        </div>
      </div>
      <section className={"chat " + (!c ? "empty-chat" : "")}>
        {c ? (
          <>
            <div className="chat-head">
              <button
                className="icon-btn mobile-back"
                onClick={() => setSelected(null)}
              >
                <Icon name="ArrowLeft" />
              </button>
              <UserAvatar person={c} />
              <div>
                <b>{c.name}</b>
                <small>
                  {c.phone} · {c.country}
                </small>
              </div>
              <ContactQr c={c} setToast={setToast} />
              <button
                className="icon-btn"
                title={tx("Report or block user")}
                aria-label={tx("Report or block user")}
                onClick={() => setReport(c)}
              >
                <Icon name="ShieldAlert" />
              </button>
              <button className="icon-btn" title={tx("Delete contact")} aria-label={tx("Delete {0}", c.name)} onClick={() => setDeleting(c)}>
                <Icon name="Trash2" />
              </button>
            </div>
            <div className="messages" ref={messagesRef}>
              {msgs.map((m) =>
                m.receiptRequest ? (
                  <ReceiptChatCard key={m.id} message={m} contactName={c.name} setToast={setToast} />
                ) : m.transaction ? (
                  <TransactionChatCard
                    key={m.id}
                    message={m}
                    db={db}
                    save={save}
                    user={user}
                    setToast={setToast}
                  />
                ) : (
                  <div key={m.id} className={"bubble " + m.sender}>
                    {m.voiceUrl ? <audio className="voice-message" controls preload="metadata" src={m.voiceUrl}>{tx("Voice message")}</audio> : m.content}
                    {m.sealCode && m.sender === "them" && (
                      <button className="secondary seal-chat-button" onClick={() => requestOpenSeal(m.sealCode)}>
                        <Icon name="Fingerprint" size={16} /> {tx("Open with fingerprint")}
                      </button>
                    )}
                    <small>{m.time}{m.sender === "me" && m.deliveryStatus ? ` · ${DELIVERY_LABEL[m.deliveryStatus] || m.deliveryStatus}` : ""}</small>
                    {m.sender === "me" && m.deliveryStatus === "failed" && messaging && (
                      <button type="button" className="retry-send" onClick={() => messaging.retryMessage(m)}>
                        <Icon name="RotateCw" size={14} /> {tx("Tap to retry")}
                      </button>
                    )}
                  </div>
                ),
              )}
            </div>
            <form className="composer" onSubmit={send}>
              {attachments && (
                <div className="transaction-picker">
                  <div>
                    <b>{tx("Share a transaction")}</b>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setAttachments(false)}
                      aria-label={tx("Close transaction picker")}
                    >
                      <Icon name="X" />
                    </button>
                  </div>
                  {db.records
                    .filter((x) => x.owner === user.id)
                    .map((r) => (
                      <button
                        type="button"
                        key={r.id}
                        onClick={() => sendTransaction(r)}
                      >
                        <span>
                          <b>{r.id}</b>
                          <small>
                            {r.receiver} · {r.amount} {r.currency}
                          </small>
                        </span>
                        <Icon name="Send" />
                      </button>
                    ))}
                </div>
              )}
              <button
                type="button"
                className="icon-btn"
                onClick={() => setAttachments((x) => !x)}
                aria-label={tx("Add transaction to message")}
                title={tx("Share transaction")}
              >
                <Icon name="Paperclip" />
              </button>
              {/* Grows upward with the text, like other chat apps. On phones
                  Enter adds a line (send with the button); on a computer
                  Enter sends and Shift+Enter adds a line. */}
              <textarea
                name="message"
                rows={1}
                aria-label={tx("Message")}
                disabled={c.blocked}
                placeholder={tx("Write a secure message…")}
                onInput={(e) => growComposer(e.currentTarget)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
                    e.preventDefault();
                    e.currentTarget.form.requestSubmit();
                  }
                }}
              />
              <button className="send" aria-label={tx("Send")} disabled={c.blocked}>
                <Icon name="Send" />
              </button>
              <button type="button" className={`icon-btn voice-button ${recording ? "recording" : ""}`} onClick={toggleVoiceRecording} aria-label={recording ? tx("Stop voice recording") : tx("Record voice message")} title={user.plan === "Pro" ? tx("Voice message") : tx("Voice messages require Pro")}>
                <Icon name={recording ? "Square" : "Mic"} />
              </button>
            </form>
          </>
        ) : (
          <Empty
            icon="MessageCircleMore"
            title={tx("Your secure conversation space")}
            text={tx("Choose a contact to start a conversation, share a transaction, or exchange a security key.")}
          />
        )}
      </section>
      {add && (
        <ContactModal
          user={user}
          db={db}
          save={save}
          initialCode={pendingAdd}
          close={() => {
            setAdd(false);
            clearPendingAdd?.();
          }}
          onAdded={(contactId) => setSelected(contactId)}
          setToast={setToast}
        />
      )}
      {alertsOpen && (
        <NotificationsPanel
          contacts={db.contacts.filter((x) => x.owner === user.id && !x.deletedAt)}
          unreadCounts={unreadCounts}
          last={last}
          notifications={(db.notifications || []).filter((n) => n.owner === user.id)}
          openChat={(contactId) => {
            setAlertsOpen(false);
            setSelected(contactId);
          }}
          close={() => setAlertsOpen(false)}
        />
      )}
      {deleting && (
        <Modal title={tx("Delete contact?")} close={() => setDeleting(null)}>
          <div className="delete-contact">
            <UserAvatar person={deleting} large />
            <b>{deleting.name}</b>
            <p>
              {deleting.name} {tx("and your conversation are removed from your DataChat on all your devices. Your transaction records are kept.")}
            </p>
            <p className="muted">
              {deleting.remoteUserId
                ? tx("If they message you again, they'll come back to your list. To stop that, use Report or block instead.")
                : tx("You can add them again any time.")}
            </p>
            <div className="modal-actions">
              <button className="secondary" onClick={() => setDeleting(null)}>
               {tx("Cancel")}
              </button>
              <button
                className="primary danger-fill"
                onClick={() => {
                  const gone = deleting;
                  save((d) => ({
                    ...d,
                    contacts: d.contacts.map((x) => (x.id === gone.id ? { ...x, deletedAt: Date.now() } : x)),
                    messages: d.messages.filter((m) => !(m.owner === user.id && m.contact === gone.id)),
                  }));
                  setSelected(null);
                  setDeleting(null);
                  setToast(`${gone.name} deleted`);
                }}
              >
                <Icon name="Trash2" />
               {tx("Delete")}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {report && (
        <ReportUser
          contact={report}
          messages={msgs}
          user={user}
          save={save}
          setToast={setToast}
          close={() => setReport(null)}
        />
      )}
    </div>
  );
}
function ReportUser({ contact, messages, user, save, setToast, close }) {
  const [submitted, setSubmitted] = useState(false),
    [sending, setSending] = useState(false),
    [sendError, setSendError] = useState(""),
    [reviewed, setReviewed] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSendError("");
    // Members on DataChat are reported to the admins; the server copies the
    // message evidence itself. Contacts kept only on this device can't be.
    let sentToAdmins = false;
    if (cloudConfigured && contact.remoteUserId) {
      setSending(true);
      try {
        await submitReport({
          reportedId: contact.remoteUserId,
          reason: f.get("reason"),
          details: f.get("details"),
          includeMessages: f.get("evidence") === "on",
        });
        sentToAdmins = true;
      } catch (error) {
        setSending(false);
        setSendError(error.message);
        return;
      }
      setSending(false);
    }
    const report = {
      id: uid("report"),
      reporterId: user.id,
      contactId: contact.id,
      contactName: contact.name,
      reason: f.get("reason"),
      details: f.get("details"),
      includeMessages: f.get("evidence") === "on",
      evidence: f.get("evidence") === "on" ? messages.slice(-10) : [],
      createdAt: new Date().toISOString(),
      status: sentToAdmins ? "Sent to DataChat safety team" : "Saved on this device",
    };
    save((d) => ({
      ...d,
      reports: [...(d.reports || []), report],
      contacts:
        f.get("block") === "on"
          ? d.contacts.map((x) =>
              x.id === contact.id ? { ...x, blocked: true } : x,
            )
          : d.contacts,
    }));
    setReviewed(sentToAdmins);
    setSubmitted(true);
    setToast(sentToAdmins ? tx("Report sent to the DataChat safety team") : tx("Report saved on this device"));
  };
  return (
    <Modal title={tx("Report or block member")} close={close}>
      {submitted ? (
        <div className="report-success">
          <span>
            <Icon name="ShieldCheck" size={30} />
          </span>
          <h3>{tx("Report received")}</h3>
          <p>
            {reviewed
              ? tx("Your report about {0} was sent to the DataChat safety team for review.", contact.name)
              : tx("{0} isn't a DataChat member, so your report was saved on this device only.", contact.name)}{" "}
           {tx("If you feel in immediate danger, contact local emergency services.")}
          </p>
          <button className="primary" onClick={close}>
           {tx("Done")}
          </button>
        </div>
      ) : (
        <form className="form report-form" onSubmit={submit}>
          <div className="report-person">
            <div className="avatar" style={{ background: contact.color }}>
              {contact.name[0]}
            </div>
            <div>
              <b>{contact.name}</b>
              <small>
                {contact.phone} · {contact.country}
              </small>
            </div>
          </div>
          <label>
           {tx("Why are you reporting this member?")}
            <Select name="reason" required defaultValue="">
              <option value="" disabled>
               {tx("Select a reason")}
              </option>
              <option value="Scam or fraud attempt">{tx("Scam or fraud attempt")}</option>
              <option value="Harassment or threats">{tx("Harassment or threats")}</option>
              <option value="False identity">{tx("False identity")}</option>
              <option value="Suspicious transaction request">{tx("Suspicious transaction request")}</option>
              <option value="Spam">{tx("Spam")}</option>
              <option value="Other safety concern">{tx("Other safety concern")}</option>
            </Select>
          </label>
          <label>
           {tx("Tell us what happened")}
            <textarea
              name="details"
              required
              minLength="10"
              placeholder={tx("Describe the behavior and when it happened.")}
            />
          </label>
          <label className="check-row">
            <input type="checkbox" name="evidence" defaultChecked />
            <span>
              <b>{tx("Include recent messages")}</b>
              <small>{tx("The safety team will see your last 10 messages with this member.")}</small>
            </span>
          </label>
          <label className="check-row danger-row">
            <input type="checkbox" name="block" />
            <span>
              <b>{tx("Block")} {contact.name}</b>
              <small>{tx("Prevent new messages in this local workspace.")}</small>
            </span>
          </label>
          {sendError && <div className="error">{sendError}</div>}
          <div className="modal-actions">
            <button type="button" className="secondary" onClick={close}>
             {tx("Cancel")}
            </button>
            <button className="primary danger-submit" disabled={sending}>
              <Icon name="Flag" />
              {sending ? tx("Sending…") : tx("Submit report")}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
function MyContactQr({ user, setToast }) {
  const [open, setOpen] = useState(false),
    [url, setUrl] = useState("");
  // The QR holds a link: any phone camera opens it (in the DataChat app or
  // site), and the in-app scanner reads it too.
  const code = user.contactCode || "";
  const payload = code ? contactLink(cloudConfig.apiBase || window.location.origin, code) : "";
  useEffect(() => {
    if (open && payload)
      QRCode.toDataURL(payload, {
        margin: 3,
        width: 320,
        errorCorrectionLevel: "M",
      }).then(setUrl);
  }, [open, payload]);
  const shownCode = code.replace(/(.{4})(?=.)/g, "$1 ");
  const shareLink = async () => {
    try {
      if (navigator.share) await navigator.share({ title: tx("Add me on DataChat"), text: tx("Add {0} on DataChat", user.name), url: payload });
      else {
        await navigator.clipboard?.writeText(payload);
        setToast(tx("Your contact link was copied"));
      }
    } catch {
      /* share sheet closed */
    }
  };
  return (
    <>
      <button
        className="icon-btn"
        aria-label={tx("Show my contact QR code")}
        title={tx("My contact QR")}
        onClick={() => setOpen(true)}
      >
        <Icon name="QrCode" />
      </button>
      {open && (
        <Modal title={tx("My DataChat contact")} close={() => setOpen(false)}>
          <div className="qr share-card">
            {!payload && <p>{tx("Your contact code appears here once you are signed in to your DataChat account.")}</p>}
            {url && payload && <img src={url} alt={tx("Contact QR code for {0}", user.name)} />}
            {payload && (
              <div className="share-summary">
                <b>{user.name}</b>
                <span className="mono">{tx("Code")} {shownCode}</span>
                <small>{tx("Let the other person scan this with DataChat or their phone camera.")}</small>
              </div>
            )}
            {payload && (
              <div className="share-actions">
                <button
                  className="secondary"
                  onClick={async () => {
                    await navigator.clipboard?.writeText(code);
                    setToast(tx("Your contact code was copied"));
                  }}
                >
                  <Icon name="Copy" />
                 {tx("Copy code")}
                </button>
                <button className="secondary" onClick={shareLink}>
                  <Icon name="Share2" />
                 {tx("Share link")}
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
function ContactQr({ c, setToast }) {
  const [open, setOpen] = useState(false),
    [url, setUrl] = useState("");
  const payload = JSON.stringify(
    {
      version: 1,
      type: "datachat-contact",
      contactId: c.id,
      name: c.name,
      phone: c.phone,
      country: c.country,
    },
    null,
    2,
  );
  useEffect(() => {
    if (open)
      QRCode.toDataURL(payload, {
        margin: 4,
        width: 320,
        errorCorrectionLevel: "M",
      }).then(setUrl);
  }, [open, payload]);
  return (
    <>
      <button
        className="icon-btn push"
        title={tx("Contact code")}
        onClick={() => setOpen(true)}
      >
        <Icon name="QrCode" />
      </button>
      {open && (
        <Modal title={tx("Contact security code")} close={() => setOpen(false)}>
          <div className="qr share-card">
            {url && <img src={url} alt={tx("Contact QR code")} />}
            <div className="share-summary">
              <b>{c.name}</b>
              <span>{c.phone}</span>
              <small>{c.country}</small>
            </div>
            <p>{tx("Scan the QR or share the complete text below.")}</p>
            <label className="share-text">
             {tx("Contact text")}
              <textarea readOnly value={payload} />
            </label>
            <div className="share-actions">
              <button
                className="secondary"
                onClick={async () => {
                  await navigator.clipboard?.writeText(payload);
                  setToast(tx("Complete contact copied"));
                }}
              >
                <Icon name="Copy" />
               {tx("Copy text")}
              </button>
              <button
                className="secondary"
                onClick={() =>
                  downloadText(`datachat-contact-${c.name}.txt`, payload)
                }
              >
                <Icon name="Download" />
               {tx("Download .txt")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
function ContactModal({ user, db, save, close, setToast, initialCode = "", onAdded }) {
  const [scanError, setScanError] = useState(""),
    [busy, setBusy] = useState(false),
    [camera, setCamera] = useState(false),
    [found, setFound] = useState(null), // profile waiting for confirmation
    fileRef = useRef(null),
    scannerRef = useRef(null);

  const stopCamera = async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    if (!scanner) return;
    try {
      if (scanner.isScanning) await scanner.stop();
      await scanner.clear();
    } catch {
      /* already stopped */
    }
  };
  useEffect(() => () => void stopCamera(), []);

  // A deleted contact doesn't count: adding them again brings them back.
  const existingContact = (profileId) =>
    (db?.contacts || []).find((x) => x.owner === user.id && x.remoteUserId === profileId && !x.deletedAt);

  /** Look the member up, then ask for confirmation before adding. */
  const lookup = async ({ userId, contactCode }) => {
    setBusy(true);
    setScanError("");
    try {
      const profile = await findPublicProfile(userId ? { userId } : { contactCode });
      if (!profile) throw new Error(tx("No DataChat account matches that code. Check it and try again."));
      if (profile.id === user.id) throw new Error(tx("That is your own QR code. Scan the other person's code."));
      const existing = existingContact(profile.id);
      if (existing) {
        setToast(tx("{0} is already in your contacts", existing.name));
        onAdded?.(existing.id);
        close();
        return;
      }
      setFound(profile);
    } catch (error) {
      setScanError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const handleScanText = (text) => {
    const parsed = parseContactScan(text);
    if (parsed.kind === "receipt-ask") {
      close();
      window.dispatchEvent(new CustomEvent("datachat:receipt-ask", { detail: parsed.value }));
      return;
    }
    if (parsed.kind === "seal") {
      close();
      requestOpenSeal(parsed.value);
      return;
    }
    if (parsed.kind) return setScanError(scanProblem(parsed.kind));
    lookup(parsed);
  };

  useEffect(() => {
    if (initialCode) lookup({ contactCode: initialCode });
  }, [initialCode]);

  const startCamera = async () => {
    setScanError("");
    setCamera(true);
    // Wait for the camera box to render before attaching the scanner.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    try {
      const scanner = new Html5Qrcode("contact-qr-camera");
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        {
          fps: 10,
          qrbox: (w, h) => {
            const side = Math.floor(Math.min(w, h) * 0.75);
            return { width: side, height: side };
          },
        },
        async (text) => {
          await stopCamera();
          setCamera(false);
          handleScanText(text);
        },
        () => {},
      );
    } catch (error) {
      await stopCamera();
      setCamera(false);
      const refused = /NotAllowed|Permission/i.test(`${error?.name} ${error?.message || error}`);
      setScanError(
        refused
          ? "Camera access was refused. Allow the camera for DataChat, or use Choose photo instead."
          : "The camera could not start on this device. Use Choose photo instead.",
      );
    }
  };

  const scanFile = async (file) => {
    if (!file) return;
    setBusy(true);
    setScanError("");
    const scanner = new Html5Qrcode("contact-qr-reader");
    try {
      let text;
      try {
        text = await scanner.scanFile(await downscaleImage(file), false);
      } catch {
        text = await scanner.scanFile(file, false); // try the full-size photo too
      }
      setBusy(false);
      handleScanText(text);
    } catch {
      setBusy(false);
      setScanError(scanProblem("empty"));
    } finally {
      try {
        scanner.clear();
      } catch {
        /* nothing to clear */
      }
    }
  };

  const confirmAdd = () => {
    const profile = found;
    const contactId = `cloud-${profile.id}`;
    save((d) => {
      const previous = d.contacts.find((contact) => contact.owner === user.id && contact.remoteUserId === profile.id);
      // Deleted earlier: restore the same contact (same id) with their current details.
      if (previous?.deletedAt)
        return {
          ...d,
          contacts: d.contacts.map((c) =>
            c.id === previous.id
              ? {
                  ...c,
                  deletedAt: null,
                  name: profile.display_name,
                  contactCode: profile.contact_code,
                  phone: `ID ${profile.contact_code}`,
                  country: profile.country || c.country || "Global",
                  profilePhoto: profile.avatar_url || null,
                }
              : c,
          ),
        };
      if (previous) return d;
      return {
        ...d,
        contacts: [
          ...d.contacts,
          {
            id: contactId,
            remoteUserId: profile.id,
            contactCode: profile.contact_code,
            owner: user.id,
            name: profile.display_name,
            phone: `ID ${profile.contact_code}`,
            country: profile.country || "Global",
            profilePhoto: profile.avatar_url || null,
            color: ["#f2a679", "#4c8ed9", "#8f69d8", "#35a57a"][d.contacts.length % 4],
          },
        ],
      };
    });
    window.dispatchEvent(new Event(CONTACT_ADDED_EVENT));
    setToast(tx("{0} added. Say hello!", profile.display_name));
    onAdded?.(contactId);
    close();
  };

  const submit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (cloudConfigured) {
      const raw = String(f.get("contactCode") || "");
      if (raw.trim()) {
        const contactCode = normalizeContactCode(raw);
        if (!contactCode) return setScanError("A contact code has 12 letters and numbers, like 1A2B3C4D5E6F.");
        return lookup({ contactCode });
      }
      if (!String(f.get("name") || "").trim())
        return setScanError("Scan their QR, enter their contact code, or fill in a name below.");
    }
    save((d) => ({
      ...d,
      contacts: [
        ...d.contacts,
        {
          id: uid("c"),
          owner: user.id,
          name: f.get("name"),
          phone: f.get("phone"),
          country: f.get("country"),
          color: ["#f2a679", "#4c8ed9", "#8f69d8", "#35a57a"][d.contacts.length % 4],
        },
      ],
    }));
    setToast(tx("Contact added"));
    close();
  };

  if (found)
    return (
      <Modal title={tx("Add this contact?")} close={close}>
        <div className="confirm-contact">
          <UserAvatar person={{ name: found.display_name, profilePhoto: found.avatar_url }} large />
          <b>{found.display_name}</b>
          <small>
            {found.username ? `@${found.username} · ` : ""}
            {found.country || tx("Global")} {tx("· ID")} {found.contact_code}
          </small>
          <p>{tx("Only add people you know. You can message each other once added.")}</p>
          <div className="confirm-actions">
            <button type="button" className="secondary" onClick={() => setFound(null)}>
             {tx("Back")}
            </button>
            <button type="button" className="primary" onClick={confirmAdd}>
              <Icon name="UserPlus" /> {tx("Add contact")}
            </button>
          </div>
        </div>
      </Modal>
    );

  const localFields = (
    <>
      <label>
       {tx("Full name")}
        <input name="name" required={!cloudConfigured} />
      </label>
      <label>
       {tx("Phone number")}
        <PhoneInput name="phone" required={!cloudConfigured} countryField="country" />
      </label>
      <label>
       {tx("Country")}
        <Select name="country">
          {countries.map((x) => (
            <option key={x} value={x}>{tx(x)}</option>
          ))}
        </Select>
      </label>
    </>
  );

  return (
    <Modal title={tx("Add trusted contact")} close={close}>
      <form className="form" onSubmit={submit}>
        {cloudConfigured && (
          <>
            <div className="scan-contact-card">
              <span>
                <Icon name="ScanLine" />
              </span>
              <div>
                <b>{tx("Scan their DataChat QR")}</b>
                <small>{tx("Point your camera at the QR on their phone (Messages, QR icon).")}</small>
              </div>
              <div className="scan-buttons">
                <button type="button" className="primary" disabled={busy || camera} onClick={startCamera}>
                  <Icon name="Camera" /> {busy ? tx("Looking up…") : tx("Scan with camera")}
                </button>
                <button type="button" className="secondary" disabled={busy || camera} onClick={() => fileRef.current?.click()}>
                  <Icon name="Image" /> {tx("Choose photo")}
                </button>
              </div>
              <input
                ref={fileRef}
                hidden
                type="file"
                accept="image/*"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = ""; // the same photo can be chosen again
                  scanFile(file);
                }}
              />
              {camera && (
                <div className="camera-box">
                  <div id="contact-qr-camera" />
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      stopCamera();
                      setCamera(false);
                    }}
                  >
                   {tx("Cancel")}
                  </button>
                </div>
              )}
              <div id="contact-qr-reader" hidden />
            </div>
            <div className="billing-divider">
              <span>{tx("or enter their code")}</span>
            </div>
            <label>
             {tx("DataChat contact code")}
              <input name="contactCode" autoCapitalize="characters" autoComplete="off" placeholder={tx("12-character code")} />
              <small>{tx("The code is shown under their personal QR. Spaces and dashes are fine.")}</small>
            </label>
            {scanError && (
              <div className="error" role="alert">
                {scanError}
              </div>
            )}
            <button className="primary" disabled={busy}>
              {busy ? tx("Looking up…") : tx("Find by contact code")}
            </button>
            <details className="local-contact">
              <summary>{tx("Not on DataChat yet? Save their details on this device")}</summary>
              {localFields}
              <button className="secondary" disabled={busy}>
               {tx("Save contact")}
              </button>
            </details>
          </>
        )}
        {!cloudConfigured && (
          <>
            {localFields}
            <button className="primary">{tx("Add contact")}</button>
          </>
        )}
      </form>
    </Modal>
  );
}
function Records({ db, save, user, setToast, messaging }) {
  const all = db.records.filter((x) => x.owner === user.id),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("All"),
    [group, setGroup] = useState(false),
    [edit, setEdit] = useState(null),
    [review, setReview] = useState(false),
    [handoff, setHandoff] = useState(null),
    [sharing, setSharing] = useState(null),
    [delivering, setDelivering] = useState(null),
    [openingSeal, setOpeningSeal] = useState(false);
  const rows = all.filter(
    (r) =>
      (r.id + r.sender + r.receiver + r.account)
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (filter === "All" || r.status === filter || r.tag === filter),
  );
  const update = (id, changes) => {
    save((d) => ({
      ...d,
      records: d.records.map((r) => (r.id === id ? { ...r, ...changes } : r)),
      notifications:
        changes.tag === "Verified"
          ? [
              ...d.notifications,
              {
                id: uid("n"),
                owner: user.id,
                text: tx("{0} was verified", id),
                date: new Date().toISOString(),
              },
            ]
          : d.notifications,
    }));
    setToast(tx("Transaction updated"));
  };
  const del = (id) => {
    if (confirm(tx("Delete this transaction?")))
      save((d) => ({ ...d, records: d.records.filter((r) => r.id !== id) }));
  };
  const exportCsv = async () => {
    if (!all.length) return setToast(tx("No transactions to export yet"));
    try {
      const done = await saveFile(`datachat-${today()}.csv`, recordsToCsv(all), "text/csv;charset=utf-8");
      if (done === "downloaded") setToast(tx("Exported {0} transaction{1}", all.length, all.length === 1 ? "" : "s"));
    } catch (error) {
      setToast(tx("Export failed: {0}", error.message));
    }
  };
  const importCsv = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    file
      .text()
      .then((text) => {
        const { records: imported, skipped } = importRecordsFromCsv(text, {
          ownerId: user.id,
          existingIds: db.records.map((r) => r.id),
          today: today(),
        });
        if (!imported.length) throw new Error(tx("No transactions found in this file."));
        save((d) => ({ ...d, records: [...d.records, ...imported] }));
        setToast(
          tx("{0} records imported{1}", imported.length, skipped ? `, ${skipped} empty rows skipped` : ""),
        );
      })
      .catch((error) => setToast(tx("Import failed: {0}", error.message)));
  };
  const groups = group
    ? Object.entries(
        rows.reduce(
          (a, r) => ((a[r.from || "Unspecified"] ??= []).push(r), a),
          {},
        ),
      ).sort()
    : [["", rows]];
  return (
    <div className="page">
      <Header
        title={tx("Transactions")}
        sub={tx("Review, verify and reconcile international transfers")}
        actions={
          <>
            <label className="secondary file">
              <Icon name="Upload" />
             {tx("Import")}
              <input type="file" accept=".csv" onChange={importCsv} />
            </label>
            <button className="secondary" onClick={exportCsv}>
              <Icon name="Download" />
             {tx("Export")}
            </button>
            <button className="secondary" onClick={() => window.dispatchEvent(new CustomEvent("datachat:scan-receipt"))}>
              <Icon name="ScanLine" />
             {tx("Confirm a payment")}
            </button>
            {cloudConfigured && (
              <button className="secondary" onClick={() => setOpeningSeal(true)}>
                <Icon name="LockKeyholeOpen" />
               {tx("Open locked transfer")}
              </button>
            )}
            <button className="primary" onClick={() => setEdit({})}>
              <Icon name="Plus" />
             {tx("New record")}
            </button>
          </>
        }
      />
      {openingSeal && <OpenSealDialog close={() => setOpeningSeal(false)} setToast={setToast} />}
      <Stats records={all} />
      <div className="toolbar">
        <div className="search">
          <Icon name="Search" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tx("Search ID, people or account")}
          />
        </div>
        <div className="chips">
          {["All", "Pending", "Completed", "Verified", "Flagged"].map((x) => (
            <button
              key={x}
              className={filter === x ? "on" : ""}
              onClick={() => setFilter(x)}
            >
              {tx(x)}
            </button>
          ))}
        </div>
        <button
          className={"secondary " + (group ? "on" : "")}
          onClick={() => setGroup(!group)}
        >
          <Icon name="Layers3" />
         {tx("Group by country")}
        </button>
        <button className="secondary review" onClick={() => setReview(true)}>
          <Icon name="ClipboardCheck" />
         {tx("Review queue")}{" "}
          <span>{all.filter((x) => x.tag === "Pending review").length}</span>
        </button>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{tx("Reference")}</th>
              <th>{tx("Sender → Receiver")}</th>
              <th>{tx("Route")}</th>
              <th>{tx("Amount")}</th>
              <th>{tx("Date")}</th>
              <th>{tx("Status")}</th>
              <th>{tx("Security")}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {groups.map(([name, items]) => (
              <React.Fragment key={name}>
                {name && (
                  <tr className="group">
                    <td colSpan="8">
                      <Icon name="MapPin" />
                      {name}
                      <span>{items.length} {tx("transfers")}</span>
                    </td>
                  </tr>
                )}
                {items.map((r) => (
                  <RecordRow
                    key={r.id}
                    r={r}
                    edit={() => setEdit(r)}
                    del={() => del(r.id)}
                    update={update}
                    handoff={() => setHandoff(r)}
                    share={() => setSharing(r)}
                    deliver={cloudConfigured ? () => setDelivering(r) : null}
                  />
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <Empty
            icon="SearchX"
            title={tx("No matching transactions")}
            text={tx("Try changing your filters or create a new record.")}
          />
        )}
      </div>
      {edit && (
        <RecordModal
          user={user}
          record={edit}
          save={save}
          close={() => setEdit(null)}
          setToast={setToast}
        />
      )}{" "}
      {review && (
        <Review
          records={all.filter((x) => x.tag === "Pending review")}
          close={() => setReview(false)}
          update={update}
        />
      )}
      {handoff && (
        <HandoffModal
          record={handoff}
          close={() => setHandoff(null)}
          confirm={() => {
            update(handoff.id, {
              status: "Completed",
              tag: "Verified",
              handoffStatus: "Cash released",
              handoffAt: new Date().toISOString(),
            });
            setHandoff(null);
          }}
          setToast={setToast}
        />
      )}
      {delivering && (
        <DeliverFromCreditModal
          record={db.records.find((x) => x.id === delivering.id) || delivering}
          save={save}
          setToast={setToast}
          close={() => setDelivering(null)}
        />
      )}
      {sharing && (
        <ShareRecordModal
          record={sharing}
          db={db}
          save={save}
          user={user}
          messaging={messaging}
          close={() => setSharing(null)}
          setToast={setToast}
        />
      )}
    </div>
  );
}
function Stats({ records }) {
  const completed = records.filter((x) => x.status === "Completed"),
    pending = records.filter((x) => x.status === "Pending");
  return (
    <div className="stats">
      <Stat
        icon="WalletCards"
        label={tx("Total volume")}
        value={moneyTotals(records)}
        note={tx("{0} transactions", records.length)}
      />
      <Stat
        icon="BadgeCheck"
        label={tx("Completed")}
        value={moneyTotals(completed)}
        note={tx("{0} cleared", completed.length)}
      />
      <Stat
        icon="Clock3"
        label={tx("Awaiting review")}
        value={pending.length}
        note={tx("Manual approval required")}
      />
      <Stat
        icon="Globe2"
        label={tx("Active routes")}
        value={new Set(records.map((x) => x.from + "-" + x.to)).size}
        note={tx("International corridors")}
      />
    </div>
  );
}
function Stat({ icon, label, value, note }) {
  return (
    <div className="stat">
      <span>
        <Icon name={icon} />
      </span>
      <div>
        <small>{label}</small>
        <b>{value}</b>
        <p>{note}</p>
      </div>
    </div>
  );
}
function RecordRow({ r, edit, del, update, handoff, share, deliver }) {
  return (
    <tr>
      <td>
        <b className="mono">{r.id}</b>
        <small>{tx(r.category)}</small>
      </td>
      <td>
        <b>{r.sender}</b>
        <small>{r.receiver}</small>
      </td>
      <td>
        <b>
          {r.from} <span className="muted">→</span> {r.to}
        </b>
        <small>{r.senderPhone}</small>
      </td>
      <td>
        <b className="mono">{money(r.amount, r.currency)}</b>
        <small>{tx("Rate")} {r.rate}</small>
      </td>
      <td>{r.date}</td>
      <td>
        <span className={"badge " + r.status.toLowerCase()}>{tx(r.status)}</span>
        <small>{r.tag ? tx(r.tag) : ""}</small>
        {r.creditLineId && <small className="credit-chip">{tx("On")} {r.creditSender ? `${r.creditSender}'s` : tx("a sender's")} {tx("credit")}</small>}
      </td>
      <td>
        <button
          className="key"
          title={tx("Copy security key")}
          aria-label={tx("Copy security key")}
          onClick={() => navigator.clipboard?.writeText(r.key)}
        >
          <Icon name="KeyRound" size={14} />
          {/* Masked so the key is not readable over a shoulder; copying still works. */}
          {r.key ? `••••${String(r.key).slice(-2)}` : tx("Generate")}
        </button>
        <button className="handoff-link" onClick={handoff}>
          {r.handoffStatus === "Cash released"
            ? tx("Cash released")
            : tx("Cash handoff")}
        </button>
      </td>
      <td>
        <div className="row-actions">
          <button title={tx("Share record")} onClick={share}>
            <Icon name="Share2" />
          </button>
          {deliver && (
            <button title={r.creditLineId ? tx("Delivered on credit") : tx("Deliver on credit")} aria-label={tx("Deliver on credit")} className={r.creditLineId ? "on" : ""} onClick={deliver}>
              <Icon name="Wallet" />
            </button>
          )}
          {r.tag === "Pending review" && (
            <button
              title={tx("Approve")}
              onClick={() =>
                update(r.id, { status: "Completed", tag: "Verified" })
              }
            >
              <Icon name="Check" />
            </button>
          )}
          <button title={tx("Edit")} onClick={edit}>
            <Icon name="Pencil" />
          </button>
          <button title={tx("Delete")} onClick={del}>
            <Icon name="Trash2" />
          </button>
        </div>
      </td>
    </tr>
  );
}
function TransactionChatCard({ message, db, save, user, setToast }) {
  const [qr, setQr] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [keyVisible, setKeyVisible] = useState(false);
  const cardRef = useRef(null);
  const data = message.transaction;
  useEffect(() => {
    if (!expanded) return;
    // Once the details have opened, bring the whole card into view so a card
    // near the bottom of the chat doesn't open off-screen.
    const card = cardRef.current;
    if (!card) return;
    const reveal = () => card.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const onEnd = (event) => {
      if (event.propertyName === "max-height") reveal();
    };
    card.addEventListener("transitionend", onEnd);
    const fallback = setTimeout(reveal, 400); // reduced motion: no transition
    return () => {
      card.removeEventListener("transitionend", onEnd);
      clearTimeout(fallback);
    };
  }, [expanded]);
  const existingRecord = db.records.find(
    (x) =>
      x.owner === user.id &&
      (x.importedFromMessage === message.id ||
        x.id === data.reference ||
        x.sourceReference === data.reference ||
        (data.securityKey &&
          x.key === data.securityKey &&
          x.receiver?.trim().toLowerCase() ===
            data.receiver?.trim().toLowerCase())),
  );
  useEffect(() => {
    QRCode.toDataURL(JSON.stringify(data), {
      width: 220,
      margin: 3,
      errorCorrectionLevel: "M",
    }).then(setQr);
  }, [message.id]);
  const add = () => {
    if (existingRecord)
      return setToast(
        tx("Transaction {0} already exists. No duplicate was added.", data.reference),
      );
    const record = {
      id: `COPY-${data.reference}-${Date.now().toString(36).slice(-4)}`,
      owner: user.id,
      sender: data.sender,
      senderPhone: data.senderPhone,
      receiver: data.receiver,
      receiverPhone: data.receiverPhone,
      from: data.from,
      to: data.to,
      amount: data.amount,
      currency: data.currency,
      rate: data.rate,
      account: data.account,
      category: data.category,
      date: data.date,
      status: "Pending",
      tag: "Received in chat",
      key: data.securityKey,
      remark: data.note,
      sourceReference: data.reference,
      importedFromMessage: message.id,
    };
    save((d) => ({ ...d, records: [record, ...d.records] }));
    setToast(tx("{0} added to your transactions", data.reference));
  };
  return (
    <motion.article
      ref={cardRef}
      className={`transaction-message ${message.sender} ${expanded ? "expanded" : ""}`}
      tabIndex="0"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
    >
      <div className="transaction-message-head">
        <span>
          <Icon name="ReceiptText" />
          <b>{data.reference}</b>
        </span>
        <small>{message.time}</small>
        <button
          className="transaction-toggle"
          onClick={() => setExpanded((x) => !x)}
          aria-expanded={expanded}
          aria-label={
            expanded
              ? tx("Collapse transaction details")
              : tx("Expand transaction details")
          }
        >
          <Icon name={expanded ? "ChevronUp" : "ChevronDown"} />
        </button>
      </div>
      <div className="transaction-message-body">
        {qr && (
          <img
            src={qr}
            alt={tx("QR code for transaction {0}", data.reference)}
            loading="lazy"
          />
        )}
        <dl>
          <div>
            <dt>{tx("Receiver")}</dt>
            <dd>{data.receiver}</dd>
          </div>
          <div>
            <dt>{tx("Amount")}</dt>
            <dd>
              {data.amount} {data.currency}
            </dd>
          </div>
          <div>
            <dt>{tx("Route")}</dt>
            <dd>
              {data.from} → {data.to}
            </dd>
          </div>
          <div>
            <dt>{tx("Security key")}</dt>
            <dd className="security-private">
              <span className="mono">
                {data.securityKey
                  ? keyVisible
                    ? data.securityKey
                    : "••••••"
                  : tx("Not generated")}
              </span>
              {data.securityKey && (
                <button
                  onClick={() => setKeyVisible((x) => !x)}
                  aria-label={
                    keyVisible ? tx("Hide security key") : tx("Reveal security key")
                  }
                >
                  <Icon name={keyVisible ? "EyeOff" : "Eye"} />
                  {keyVisible ? tx("Hide") : tx("Reveal")}
                </button>
              )}
            </dd>
          </div>
        </dl>
      </div>
      <button
        className={`transaction-add ${existingRecord ? "exists" : ""}`}
        onClick={add}
      >
        <Icon name={existingRecord ? "CircleCheck" : "PlusCircle"} />
        {existingRecord ? tx("Already in transactions") : tx("Add to my transactions")}
      </button>
    </motion.article>
  );
}
function ShareRecordModal({ record, db, save, user, close, setToast, messaging }) {
  const [qr, setQr] = useState("");
  const [contactId, setContactId] = useState("");
  // Safe options first; the full-detail QR and text sit behind "Plain".
  const [tab, setTab] = useState(cloudConfigured ? "confirm" : "plain");
  const data = transactionPayload(record);
  const text = transactionText(data);
  useEffect(() => {
    QRCode.toDataURL(JSON.stringify(data), {
      width: 340,
      margin: 4,
      errorCorrectionLevel: "M",
    }).then(setQr);
  }, [record.id]);
  const share = async () => {
    // The Android app has no navigator.share: use its share sheet instead.
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Share")) {
      try {
        await NativeShare.share({ title: tx("DataChat {0}", record.id), text, dialogTitle: "Share transaction" });
      } catch (e) {
        if (!/cancel/i.test(String(e?.message || e))) setToast(tx("Sharing failed; use Copy or Save instead"));
      }
      return;
    }
    try {
      const qrBlob = qr ? await (await fetch(qr)).blob() : null;
      const qrFile = qrBlob
        ? new File([qrBlob], `${record.id}-qr.png`, { type: "image/png" })
        : null;
      if (
        navigator.share &&
        qrFile &&
        navigator.canShare?.({ files: [qrFile] })
      )
        await navigator.share({
          title: tx("DataChat {0}", record.id),
          text,
          files: [qrFile],
        });
      else if (navigator.share)
        await navigator.share({ title: tx("DataChat {0}", record.id), text });
      else {
        await navigator.clipboard.writeText(text);
        setToast(tx("Record copied because device sharing is unavailable"));
      }
    } catch (e) {
      if (e.name !== "AbortError")
        setToast(tx("Sharing failed; use Copy text or Download instead"));
    }
  };
  // Sends the locked code in chat; only the receiver can open it.
  const sendLocked = async (contact, code) => {
    const message = {
      id: crypto.randomUUID(),
      owner: user.id,
      contact: contact.id,
      sender: "me",
      content: `Locked transfer ${record.id}. Only you can open it, with your fingerprint.`,
      sealCode: code,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    save((d) => ({ ...d, messages: [...d.messages, message] }));
    try {
      await sendDirectMessage(contact.remoteUserId, message);
      setToast(tx("Locked transfer sent to {0}", contact.name));
      close();
    } catch (error) {
      setToast(tx("Sending failed: {0}", error.message));
    }
  };
  const sendToContact = () => {
    const contact = db.contacts.find(
      (x) => x.id === contactId && x.owner === user.id,
    );
    if (!contact) return setToast(tx("Choose a contact first"));
    if (contact.blocked) return setToast(tx("This member is blocked"));
    const remote = Boolean(contact.remoteUserId);
    const message = {
      id: remote ? crypto.randomUUID() : uid("m"),
      owner: user.id,
      contact: contact.id,
      sender: "me",
      content: text,
      recordId: record.id,
      transaction: data,
      cloudMessage: remote,
      deliveryStatus: remote ? "sending" : "sent",
      time: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
    save((d) => ({ ...d, messages: [...d.messages, message] }));
    // Previously this only saved the message on this device: a DataChat
    // member never received it. It now goes through the outbox.
    if (remote) messaging?.queueMessage(contact.remoteUserId, message);
    setToast(tx("{0} sent to {1}", record.id, contact.name));
    close();
  };
  const contacts = db.contacts.filter((x) => x.owner === user.id && !x.blocked && !x.deletedAt);
  const live = db.records.find((r) => r.id === record.id) || record;
  return (
    <Modal title={tx("Share transaction")} close={close} wide>
      <div className="share-v2">
        <div className="share-head">
          <div>
            <b>{record.id}</b>
            <span>
              {money(record.amount, record.currency)} {tx("· to")} {record.receiver || "receiver"}
            </span>
          </div>
          <span className={`badge ${String(live.status || "").toLowerCase()}`}>{live.tag === "Received" ? tx("Received") : live.status}</span>
        </div>
        <div className="seg-tabs share-tabs" role="tablist" aria-label={tx("How to share")}>
          {[
            ["confirm", "CheckCircle2", tx("Confirm")],
            ["lock", "LockKeyhole", tx("Lock")],
            ["plain", "Share2", tx("Plain")],
          ].map(([key, icon, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>
              <Icon name={icon} size={15} />
              {label}
            </button>
          ))}
        </div>

        {tab === "confirm" && (
          <div className="share-pane">
            <p className="share-lead">{tx("Get the receiver's confirmation that the money arrived. They see only the reference and amount.")}</p>
            {cloudConfigured && <ReceiptRequestSection record={record} contacts={contacts} setToast={setToast} />}
            <InPersonReceiptSection record={live} user={user} save={save} setToast={setToast} />
          </div>
        )}

        {tab === "lock" && (
          <div className="share-pane">
            <p className="share-lead">{tx("Send the pickup details so only the receiver can open them, with their own fingerprint.")}</p>
            {cloudConfigured ? (
              <LockedShareSection
                reference={record.id}
                details={{ ...data, claimCode: buildClaimCode(record) }}
                contacts={contacts}
                onSendInChat={sendLocked}
                setToast={setToast}
              />
            ) : (
              <p className="muted">{tx("Locked transfers need a DataChat account.")}</p>
            )}
          </div>
        )}

        {tab === "plain" && (
          <div className="share-pane">
            <div className="premium-note share-warning">
              <Icon name="TriangleAlert" />
              <div>
                <b>{tx("Everything is visible")}</b>
                <small>{tx("Anyone who sees this QR or text can read every detail, including the security key. Use Lock for sensitive transfers.")}</small>
              </div>
            </div>
            <div className="qr share-card">{qr && <img src={qr} alt={tx("QR code for {0}", record.id)} />}</div>
            <label className="share-text">
             {tx("Transaction text")}
              <textarea readOnly value={text} />
            </label>
            <div className="contact-send">
              <Select aria-label={tx("Send to a contact")} value={contactId} onChange={(e) => setContactId(e.target.value)}>
                <option value="">{tx("Choose a contact…")}</option>
                {contacts.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </Select>
              <button className="primary" onClick={sendToContact} disabled={!contactId}>
                <Icon name="MessageCircle" />
               {tx("Send in chat")}
              </button>
            </div>
            <div className="share-actions">
              <button className="secondary" onClick={share}>
                <Icon name="Share2" />
               {tx("Share")}
              </button>
              <button
                className="secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(text);
                    setToast(tx("Transaction text copied"));
                  } catch {
                    setToast(tx("Copy isn't available here. Use Share instead."));
                  }
                }}
              >
                <Icon name="Copy" />
               {tx("Copy")}
              </button>
              <button className="secondary" onClick={() => downloadText(`${record.id}.txt`, text)}>
                <Icon name="Download" />
               {tx("Save .txt")}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
function RecordModal({ record, user, save, close, setToast }) {
  const currencies = useCurrencyCodes();
  const isNew = !record.id,
    submit = (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.currentTarget)),
        obj = {
          ...record,
          ...f,
          amount: +f.amount,
          rate: +f.rate,
          id: record.id || generateTransactionId(),
          owner: user.id,
          tag: f.status === "Pending" ? "Pending review" : f.tag,
          key: isValidSecurityKey(record.key)
            ? record.key
            : isValidSecurityKey(f.key)
              ? f.key
              : generateSecurityKey(),
        };
      save((d) => ({
        ...d,
        records: isNew
          ? [obj, ...d.records]
          : d.records.map((x) => (x.id === obj.id ? obj : x)),
      }));
      setToast(isNew ? tx("Transaction created") : tx("Transaction saved"));
      close();
    };
  return (
    <Modal
      title={isNew ? tx("New transaction") : tx("Edit transaction")}
      close={close}
      wide
    >
      <form className="form grid" onSubmit={submit}>
        <label>
         {tx("Sender name")}
          <input name="sender" required defaultValue={record.sender} />
        </label>
        <label>
         {tx("Sender phone")}
          <PhoneInput name="senderPhone" required defaultValue={record.senderPhone} country={record.from} countryField="from" />
        </label>
        <label>
         {tx("From country")}
          <Select name="from" defaultValue={record.from}>
            {countries.map((x) => (
              <option key={x} value={x}>{tx(x)}</option>
            ))}
          </Select>
        </label>
        <label>
         {tx("Receiver name")}
          <input name="receiver" required defaultValue={record.receiver} />
        </label>
        <label>
         {tx("Receiver phone")}
          <PhoneInput name="receiverPhone" required defaultValue={record.receiverPhone} country={record.to} countryField="to" />
        </label>
        <label>
         {tx("To country")}
          <Select name="to" defaultValue={record.to}>
            {countries.map((x) => (
              <option key={x} value={x}>{tx(x)}</option>
            ))}
          </Select>
        </label>
        <label>
         {tx("Amount")}
          <input
            name="amount"
            type="number"
            min="0"
            step=".01"
            required
            defaultValue={record.amount}
          />
        </label>
        <label>
         {tx("Currency")}
          <Select name="currency" defaultValue={record.currency || "USD"}>
            {currencies.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </label>
        <label>
         {tx("Exchange rate")}
          <input
            name="rate"
            type="number"
            min="0"
            step=".0001"
            defaultValue={record.rate || 1}
          />
        </label>
        <label>
         {tx("Bank account")}
          <input name="account" defaultValue={record.account} />
        </label>
        <label>
         {tx("Category")}
          <Select name="category" defaultValue={record.category}>
            {[
              "Remittance",
              "Invoice",
              "Salary",
              "Loan",
              "Refund",
              "Investment",
              "Donation",
              "Other",
            ].map((x) => (
              <option key={x} value={x}>{tx(x)}</option>
            ))}
          </Select>
        </label>
        <label>
         {tx("Transaction date")}
          <input
            name="date"
            type="date"
            defaultValue={record.date || today()}
          />
        </label>
        <label>
         {tx("Status")}
          <Select name="status" defaultValue={record.status || "Draft"}>
            {["Draft", "Pending", "Completed", "Cancelled"].map((x) => (
              <option key={x} value={x}>{tx(x)}</option>
            ))}
          </Select>
        </label>
        <label>
         {tx("Tag")}
          <Select name="tag" defaultValue={record.tag || ""}>
            {[
              "",
              "Verified",
              "Pending review",
              "Flagged",
              "Urgent",
              "On hold",
              "Approved",
            ].map((x) => (
              <option key={x || "none"} value={x}>{x ? tx(x) : ""}</option>
            ))}
          </Select>
        </label>
        <label>
         {tx("Security key")}
          <div className="input-action">
            <input
              name="key"
              id="security-key"
              readOnly
              defaultValue={record.key || generateSecurityKey()}
            />
            <Icon name="ShieldCheck" />
          </div>
        </label>
        <label className="full">
         {tx("Remark")}
          <textarea name="remark" defaultValue={record.remark} />
        </label>
        <div className="full modal-actions">
          <button type="button" className="secondary" onClick={close}>
           {tx("Cancel")}
          </button>
          <button className="primary">
            {isNew ? tx("Create transaction") : tx("Save changes")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
function HandoffModal({ record, close, confirm, setToast }) {
  const claimCode = buildClaimCode(record);
  const [qr, setQr] = useState("");
  const [presented, setPresented] = useState("");
  const [error, setError] = useState("");
  const fileRef = useRef(null);
  useEffect(() => {
    QRCode.toDataURL(claimCode, {
      margin: 2,
      width: 260,
      errorCorrectionLevel: "H",
    }).then(setQr);
  }, [claimCode]);
  const verify = () => {
    if (!claimCodeMatches(presented, record)) {
      setError(
        tx("Code does not match this transfer and receiver. Do not release cash."),
      );
      return;
    }
    confirm();
  };
  const download = () => {
    const text = [
      "DATACHAT CASH HANDOFF",
      `Transfer: ${record.id}`,
      `Receiver: ${record.receiver}`,
      `Amount: ${money(record.amount, record.currency)}`,
      `Claim code: ${claimCode}`,
      "Only present this code to the authorized sender or cash agent.",
    ].join("\n");
    saveFile(`${record.id}-${receiverId}-handoff.txt`, text).catch((error) => setToast(error.message));
  };
  const scanFile = async (file) => {
    if (!file) return;
    try {
      const scanner = new Html5Qrcode("qr-file-reader");
      const value = await scanner.scanFile(file, false);
      setPresented(value);
      setError("");
      setToast(tx("QR code read. Confirm to validate it."));
      scanner.clear();
    } catch {
      setError(tx("No readable DataChat QR code was found in that image."));
    }
  };
  return (
    <Modal title={tx("Secure cash handoff")} close={close} wide>
      <div className="handoff-grid">
        <section className="claim-card">
          <span className="eyebrow">{tx("RECEIVER CLAIM")}</span>
          <h3>{record.receiver}</h3>
          <p>
            {record.id} · {money(record.amount, record.currency)}
          </p>
          {qr && (
            <img src={qr} alt={tx("Cash handoff QR code for {0}", record.receiver)} />
          )}
          <code>{claimCode}</code>
          <div className="claim-actions">
            <button
              className="secondary"
              onClick={() => {
                navigator.clipboard?.writeText(claimCode);
                setToast(tx("Receiver claim code copied"));
              }}
            >
              <Icon name="Copy" />
             {tx("Copy text")}
            </button>
            <button className="secondary" onClick={download}>
              <Icon name="FileDown" />
             {tx("Download .txt")}
            </button>
          </div>
          <small>
           {tx("Give this QR or text code only to")} {record.receiver}{tx(". The six-digit secret remains bound to their name and this transfer.")}
          </small>
        </section>
        <section className="verify-card">
          <span className="eyebrow">{tx("CASH AGENT CHECK")}</span>
          <h3>{tx("Verify before releasing cash")}</h3>
          <p>
           {tx("Ask the receiver to present their complete DataChat claim code. The receiver name and transfer reference must match.")}
          </p>
          <label>
           {tx("Presented text code")}
            <textarea
              value={presented}
              onChange={(e) => {
                setPresented(e.target.value);
                setError("");
              }}
              placeholder={tx("Paste or type the receiver's full DC1-… code")}
            />
          </label>
          <div id="qr-file-reader" className="qr-reader" />
          <input
            ref={fileRef}
            hidden
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => scanFile(e.target.files?.[0])}
          />
          <button
            className="secondary full-btn"
            onClick={() => fileRef.current?.click()}
          >
            <Icon name="ScanQrCode" />
           {tx("Scan or photograph QR")}
          </button>
          {error && <div className="error">{error}</div>}
          <button className="primary full-btn" onClick={verify}>
            <Icon name="ShieldCheck" />
           {tx("Validate and release cash")}
          </button>
          <small className="warning">
            <Icon name="TriangleAlert" />
           {tx("Never release cash from a screenshot or six-digit number alone; validate the complete receiver-bound code.")}
          </small>
        </section>
      </div>
    </Modal>
  );
}
function Review({ records, close, update }) {
  return (
    <Modal title={tx("Review queue ({0})", records.length)} close={close} wide>
      <div className="review-list">
        {records.map((r) => (
          <article>
            <div>
              <span className="mono">{r.id}</span>
              <h3>
                {r.sender} → {r.receiver}
              </h3>
              <p>
                {r.from} {tx("to")} {r.to} · {money(r.amount, r.currency)} · {r.date}
              </p>
              <small>{r.remark}</small>
            </div>
            <div>
              <button
                className="secondary danger"
                onClick={() => update(r.id, { tag: "Flagged" })}
              >
                <Icon name="X" />
               {tx("Reject")}
              </button>
              <button
                className="primary"
                onClick={() =>
                  update(r.id, { status: "Completed", tag: "Verified" })
                }
              >
                <Icon name="Check" />
               {tx("Approve")}
              </button>
            </div>
          </article>
        ))}
        {!records.length && (
          <Empty
            icon="ClipboardCheck"
            title={tx("Review queue is clear")}
            text={tx("Pending transactions will appear here.")}
          />
        )}
      </div>
    </Modal>
  );
}
function Reports({ db, user, setToast }) {
  const rows = db.records.filter((x) => x.owner === user.id),
    // The charts add amounts up, so they show one currency: the most used one.
    currencies = totalsByCurrency(rows).map(([c]) => c),
    mainCurrency =
      currencies.sort(
        (a, b) => rows.filter((r) => (r.currency || "USD") === b).length - rows.filter((r) => (r.currency || "USD") === a).length,
      )[0] || "USD",
    chartRows = rows.filter((r) => (r.currency || "USD") === mainCurrency),
    months = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ],
    monthly = months.map((m, i) => ({
      name: m,
      value: chartRows
        .filter(
          (r) => new Date(r.date).getMonth() === i && r.status === "Completed",
        )
        .reduce((a, x) => a + x.amount, 0),
    })),
    cats = Object.entries(
      chartRows.reduce(
        (a, r) => ((a[r.category] = (a[r.category] || 0) + r.amount), a),
        {},
      ),
    ).map(([name, value]) => ({ name, value })),
    onlyNote = currencies.length > 1 ? tx("In {0} only; other currencies are not added in.", mainCurrency) : "",
    colors = ["#f2a679", "#5d92d6", "#45b687", "#9a75da", "#e36e6e"];
  return (
    <div className="page">
      <Header
        title={tx("Reports")}
        sub={tx("A clear view of transaction performance and transfer corridors")}
      />
      <Stats records={rows} />
      {cloudConfigured && <CreditReportsSection setToast={setToast} />}
      <div className="charts">
        <section className="panel chart-wide">
          <div className="panel-title">
            <div>
              <h2>{tx("Completed volume")}</h2>
              <p>{tx("Monthly transaction value for 2026")}{onlyNote && <> · {onlyNote}</>}</p>
            </div>
            <span className="badge completed">{tx("Live data")}</span>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={monthly}>
              <XAxis dataKey="name" axisLine={false} tickLine={false} />
              <YAxis axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{
                  background: "#2a221c",
                  border: "1px solid #4a3f36",
                  borderRadius: 10,
                }}
              />
              <Bar dataKey="value" fill="#f2a679" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </section>
        <section className="panel">
          <div className="panel-title">
            <div>
              <h2>{tx("By category")}</h2>
              <p>{tx("Share of transfer volume")}{onlyNote && <> · {onlyNote}</>}</p>
            </div>
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie
                data={cats}
                dataKey="value"
                innerRadius={58}
                outerRadius={86}
                paddingAngle={3}
              >
                {cats.map((x, i) => (
                  <Cell key={x.name} fill={colors[i % colors.length]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  background: "#2a221c",
                  border: "1px solid #4a3f36",
                  borderRadius: 10,
                }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="legend">
            {cats.map((x, i) => (
              <span key={x.name}>
                <i style={{ background: colors[i % colors.length] }} />
                {x.name}
                <b>{money(x.value, mainCurrency)}</b>
              </span>
            ))}
          </div>
        </section>
      </div>
      <section className="panel corridors">
        <div className="panel-title">
          <div>
            <h2>{tx("Transfer corridors")}</h2>
            <p>{tx("Activity grouped by sender country")}</p>
          </div>
        </div>
        {Object.entries(
          rows.reduce((a, r) => {
            const k = r.from + " → " + r.to;
            (a[k] = a[k] || []).push(r);
            return a;
          }, {}),
        )
          .sort((a, b) => b[1].length - a[1].length)
          .map(([k, list], i) => (
            <div key={k}>
              <span>{i + 1}</span>
              <b>{k}</b>
              <em>{moneyTotals(list)}</em>
            </div>
          ))}
      </section>
    </div>
  );
}
function AdminConsole({ db, save, user, setToast }) {
  const [codeModal, setCodeModal] = useState(false);
  const users = db.users.filter((x) => x.role !== "admin");
  const codes = db.accessCodes || [];
  const updateUser = (id, changes) => {
    save((d) => ({
      ...d,
      users: d.users.map((x) => (x.id === id ? { ...x, ...changes } : x)),
    }));
    setToast(tx("Account access updated"));
  };
  const saveConfig = (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    save((d) => ({ ...d, adminConfig: values }));
    setToast(tx("Admin links saved"));
  };
  return (
    <div className="page admin-page">
      <Header
        title={tx("Administration")}
        sub={tx("Control account access, plans, payment links and cash codes")}
        actions={
          <button className="primary" onClick={() => setCodeModal(true)}>
            <Icon name="TicketCheck" />
           {tx("Generate access code")}
          </button>
        }
      />
      <div className="admin-privacy">
        <Icon name="LockKeyhole" />
        <div>
          <b>{tx("Account metadata only")}</b>
          <p>
           {tx("This console intentionally cannot display private messages, contacts, transactions, security keys, or user backups.")}
          </p>
        </div>
      </div>
      <div className="stats">
        <Stat
          icon="Users"
          label={tx("User accounts")}
          value={users.length}
          note={tx("Excludes administrators")}
        />
        <Stat
          icon="UserCheck"
          label={tx("Active access")}
          value={
            users.filter((x) => (x.status || "active") === "active").length
          }
          note={tx("Can sign in")}
        />
        <Stat
          icon="Crown"
          label={tx("Pro accounts")}
          value={users.filter((x) => x.plan === "Pro").length}
          note={tx("Premium access")}
        />
        <Stat
          icon="TicketCheck"
          label={tx("Unused codes")}
          value={codes.filter((x) => x.status === "available").length}
          note={tx("Ready to redeem")}
        />
      </div>
      <section className="panel admin-links">
        <div className="panel-title">
          <div>
            <h2>{tx("Repository, payment and support links")}</h2>
            <p>{tx("These appear in the agreement and account-access experience.")}</p>
          </div>
        </div>
        <form className="admin-link-form" onSubmit={saveConfig}>
          <label>
           {tx("Repository URL")}
            <input
              name="repositoryUrl"
              type="url"
              defaultValue={db.adminConfig?.repositoryUrl}
            />
          </label>
          <label>
           {tx("Online payment URL")}
            <input
              name="paymentUrl"
              type="url"
              defaultValue={db.adminConfig?.paymentUrl}
              placeholder="https://payment-provider.example/..."
            />
          </label>
          <label>
           {tx("Support email")}
            <input
              name="supportEmail"
              type="email"
              defaultValue={db.adminConfig?.supportEmail}
            />
          </label>
          <button className="primary">
            <Icon name="Save" />
           {tx("Save links")}
          </button>
        </form>
      </section>
      <section className="panel admin-section">
        <div className="panel-title">
          <div>
            <h2>{tx("Account access")}</h2>
            <p>
             {tx("Identity metadata and access controls—no private workspace content.")}
            </p>
          </div>
        </div>
        <div className="admin-users">
          {users.map((account) => (
            <article key={account.id}>
              <div className="avatar">
                {account.name
                  .split(" ")
                  .map((x) => x[0])
                  .slice(0, 2)}
              </div>
              <div className="admin-identity">
                <b>{account.name}</b>
                <span>{account.email}</span>
                <small>
                 {tx("Joined")}{" "}
                  {account.createdAt
                    ? new Date(account.createdAt).toLocaleDateString()
                    : tx("before tracking")}{" "}
                 {tx("· ID")} {account.id}
                </small>
              </div>
              <label>
               {tx("Plan")}
                <Select
                  value={account.plan || "Free"}
                  onChange={(e) =>
                    updateUser(account.id, { plan: e.target.value })
                  }
                >
                  <option value="Free">{tx("Free")}</option>
                  <option value="Pro">{tx("Pro")}</option>
                </Select>
              </label>
              <label>
               {tx("Status")}
                <Select
                  value={account.status || "active"}
                  onChange={(e) =>
                    updateUser(account.id, { status: e.target.value })
                  }
                >
                  <option value="active">{tx("Active")}</option>
                  <option value="pending">{tx("Pending")}</option>
                  <option value="suspended">{tx("Suspended")}</option>
                </Select>
              </label>
            </article>
          ))}
        </div>
      </section>
      <section className="panel admin-section">
        <div className="panel-title">
          <div>
            <h2>{tx("Cash and invitation codes")}</h2>
            <p>
             {tx("One-time codes issued after the administrator confirms payment or eligibility.")}
            </p>
          </div>
        </div>
        <div className="code-list">
          {codes.map((item) => (
            <div key={item.id}>
              <code>{item.code}</code>
              <span
                className={
                  "badge " + (item.status === "available" ? "completed" : "")
                }
              >
                {tx(item.status)}
              </span>
              <b>{item.plan}</b>
              <span>
                {item.paymentMethod} {item.amount ? "· " + item.amount : ""}
              </span>
              <small>
                {item.usedBy || new Date(item.createdAt).toLocaleDateString()}
              </small>
              <button
                className="icon-btn"
                onClick={() => navigator.clipboard?.writeText(item.code)}
                aria-label={"Copy " + item.code}
              >
                <Icon name="Copy" />
              </button>
            </div>
          ))}
        </div>
      </section>
      {codeModal && (
        <AccessCodeModal
          save={save}
          close={() => setCodeModal(false)}
          setToast={setToast}
        />
      )}
    </div>
  );
}
function AccessCodeModal({ save, close, setToast }) {
  const submit = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    const raw = Array.from(bytes)
      .map((x) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[x % 32])
      .join("");
    const code = "DC-" + raw.slice(0, 3) + "-" + raw.slice(3);
    save((d) => ({
      ...d,
      accessCodes: [
        {
          id: uid("code"),
          code,
          plan: f.plan,
          paymentMethod: f.paymentMethod,
          amount: f.amount,
          note: f.note,
          status: "available",
          createdAt: new Date().toISOString(),
        },
        ...(d.accessCodes || []),
      ],
    }));
    navigator.clipboard?.writeText(code);
    setToast("Access code " + code + " generated and copied");
    close();
  };
  return (
    <Modal title={tx("Generate one-time access code")} close={close}>
      <form className="form" onSubmit={submit}>
        <div className="premium-note">
          <Icon name="ShieldCheck" />
          <div>
            <b>{tx("Single redemption")}</b>
            <small>
             {tx("The code becomes unusable after one successful registration.")}
            </small>
          </div>
        </div>
        <label>
         {tx("Access plan")}
          <Select name="plan">
            <option value="Free">{tx("Free")}</option>
            <option value="Pro">{tx("Pro")}</option>
          </Select>
        </label>
        <label>
         {tx("Payment method")}
          <Select name="paymentMethod">
            <option value="Cash">{tx("Cash")}</option>
            <option value="Online payment">{tx("Online payment")}</option>
            <option value="Complimentary invitation">{tx("Complimentary invitation")}</option>
          </Select>
        </label>
        <label>
         {tx("Amount or receipt reference")}
          <input name="amount" placeholder={tx("e.g. 25 USD or receipt #1024")} />
        </label>
        <label>
         {tx("Administrator note")}
          <textarea
            name="note"
            placeholder={tx("Optional internal reason for issuing this code.")}
          />
        </label>
        <button className="primary">
          <Icon name="WandSparkles" />
         {tx("Generate and copy code")}
        </button>
      </form>
    </Modal>
  );
}
function BackupPanel({ db, save, user, setToast }) {
  const [password, setPassword] = useState("");
  const [passwordHint, setPasswordHint] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const userBackup = () => ({
    exportedAt: new Date().toISOString(),
    user: { id: user.id, name: user.name, email: user.email, plan: user.plan },
    records: db.records.filter((x) => x.owner === user.id),
    contacts: db.contacts.filter((x) => x.owner === user.id),
    messages: db.messages.filter((x) => x.owner === user.id),
    notifications: (db.notifications || []).filter((x) => x.owner === user.id),
    rateOffers: (db.rateOffers || []).filter((x) => x.owner === user.id),
    reports: (db.reports || []).filter((x) => x.reporterId === user.id),
  });
  const createBackup = async (share) => {
    if (password.length < 8)
      return setToast(tx("Use a backup password of at least 8 characters"));
    setBusy(true);
    try {
      const encrypted = await encryptBackup(userBackup(), password);
      const file = new File(
        [encrypted],
        "datachat-backup-" + today() + ".dcbackup",
        { type: "application/json" },
      );
      if (share && navigator.share && navigator.canShare?.({ files: [file] }))
        await navigator.share({
          title: tx("Encrypted DataChat backup"),
          text: tx("Store this encrypted backup safely."),
          files: [file],
        });
      else await saveFile(file.name, file);
      setToast(share ? tx("Backup ready to share") : tx("Encrypted backup downloaded"));
    } catch {
      setToast(tx("Backup could not be created"));
    } finally {
      setBusy(false);
    }
  };
  const storeRecoveryCopy = async () => {
    if (user.plan !== "Pro")
      return setToast(tx("Administrator recovery storage is a Pro feature"));
    if (password.length < 8)
      return setToast(tx("Use a backup password of at least 8 characters"));
    if (
      !confirm(
        tx("Store an encrypted recovery copy with the administrator? The administrator cannot open it without your password."),
      )
    )
      return;
    setBusy(true);
    try {
      const encrypted = await encryptBackup(userBackup(), password);
      const item = {
        id: uid("recovery"),
        owner: user.id,
        userName: user.name,
        userEmail: user.email,
        filename: `datachat-recovery-${user.id}-${today()}.dcbackup`,
        encrypted,
        passwordHint: passwordHint.trim(),
        createdAt: new Date().toISOString(),
        format: "AES-256-GCM",
        status: "stored",
      };
      save((d) => ({
        ...d,
        recoveryBackups: [
          item,
          ...(d.recoveryBackups || []).filter((x) => x.owner !== user.id),
        ],
      }));
      setToast(tx("Encrypted recovery copy stored in the admin vault"));
    } catch {
      setToast(tx("Recovery copy could not be stored"));
    } finally {
      setBusy(false);
    }
  };
  const restore = async (file) => {
    if (!file || password.length < 8)
      return setToast(tx("Choose a backup and enter its password"));
    if (
      !confirm(
        tx("Restore this backup? Current workspace data for your account will be replaced."),
      )
    )
      return;
    setBusy(true);
    try {
      const data = await decryptBackup(await file.text(), password);
      if (!data.user || !Array.isArray(data.records)) throw new Error();
      const scoped = (items, key = "owner") =>
        (items || []).map((x) => ({ ...x, [key]: user.id }));
      save((d) => ({
        ...d,
        records: [
          ...d.records.filter((x) => x.owner !== user.id),
          ...scoped(data.records),
        ],
        contacts: [
          ...d.contacts.filter((x) => x.owner !== user.id),
          ...scoped(data.contacts),
        ],
        messages: [
          ...d.messages.filter((x) => x.owner !== user.id),
          ...scoped(data.messages),
        ],
        notifications: [
          ...(d.notifications || []).filter((x) => x.owner !== user.id),
          ...scoped(data.notifications),
        ],
        rateOffers: [
          ...(d.rateOffers || []).filter((x) => x.owner !== user.id),
          ...scoped(data.rateOffers),
        ],
        reports: [
          ...(d.reports || []).filter((x) => x.reporterId !== user.id),
          ...scoped(data.reports, "reporterId"),
        ],
      }));
      setToast(tx("Backup restored successfully"));
    } catch {
      setToast(tx("Restore failed. Check the file and backup password."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel backup-card">
      <div className="panel-title">
        <div>
          <h2>{tx("Encrypted backup & recovery")}</h2>
          <p>
           {tx("Export your entire private workspace without giving administrators access.")}
          </p>
        </div>
        <Icon name="CloudCog" />
      </div>
      <label>
       {tx("Backup password")}
        <input
          type="password"
          minLength="8"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={tx("At least 8 characters")}
        />
        <small>
         {tx("This password is never stored. If you forget it, the backup cannot be opened.")}
        </small>
      </label>
      {user.plan === "Pro" && (
        <label>
         {tx("Password hint for recovery (optional)")}
          <input
            value={passwordHint}
            onChange={(e) => setPasswordHint(e.target.value)}
            maxLength="80"
            placeholder={tx("A hint only—not the password")}
          />
          <small>
           {tx("The administrator can see this hint but never receives your password.")}
          </small>
        </label>
      )}
      <div className="backup-actions">
        <button
          className="secondary"
          disabled={busy}
          onClick={() => createBackup(false)}
        >
          <Icon name="Download" />
         {tx("Save to phone")}
        </button>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => createBackup(true)}
        >
          <Icon name="Share2" />
         {tx("Share to Drive or Gmail")}
        </button>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          <Icon name="History" />
         {tx("Restore backup")}
        </button>
        {user.plan === "Pro" && (
          <button
            className="primary"
            disabled={busy}
            onClick={storeRecoveryCopy}
          >
            <Icon name="Vault" />
           {tx("Store with admin")}
          </button>
        )}
        <input
          ref={fileRef}
          hidden
          type="file"
          accept=".dcbackup,application/json"
          onChange={(e) => restore(e.target.files?.[0])}
        />
      </div>
      <div className="backup-scope">
        <Icon name="LockKeyhole" />
        <span>
         {tx("Includes your records, contacts, messages, notifications, market offers, and reports. AES-256-GCM encrypted on this device.")}
        </span>
      </div>
      {user.plan === "Pro" && (
        <div className="vault-status">
          <Icon name="ShieldCheck" />
          <span>
            <b>{tx("Pro recovery vault")}</b>
            <small>
              {(db.recoveryBackups || []).some((x) => x.owner === user.id)
                ? tx("Encrypted copy stored {0}", new Date((db.recoveryBackups || []).find((x) => x.owner === user.id).createdAt).toLocaleDateString())
                : tx("No administrator recovery copy stored yet")}
            </small>
          </span>
        </div>
      )}
    </section>
  );
}
function Settings({ db, save, user, logout, setToast, onPlanChanged }) {
  const [agreement, setAgreement] = useState(false),
    [geez, setGeez] = useState(localStorage.getItem("geez") === "true"),
    [billing, setBilling] = useState({ configured: false, priceLabel: "Set in Stripe" }),
    [billingBusy, setBillingBusy] = useState(false),
    [billingError, setBillingError] = useState("");
  useEffect(() => {
    fetch(apiUrl("/api/stripe/config"))
      .then((response) => response.json())
      .then(setBilling)
      .catch(() => setBilling({ configured: Boolean(STRIPE_PAYMENT_LINK), priceLabel: STRIPE_PAYMENT_LINK ? "Stripe test checkout" : "Server unavailable" }));
  }, []);
  const startCardCheckout = async () => {
    setBillingBusy(true);
    setBillingError("");
    try {
      // The server takes the account from this token, not from the request
      // body, so nobody can start a checkout for another account.
      const token = cloudConfigured ? await getAccessToken() : null;
      const response = await fetch(apiUrl("/api/stripe/create-checkout-session"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: "{}",
      });
      const result = await response.json();
      if (response.status === 401) {
        setBillingError(result.error || "Sign in again before upgrading.");
        setBillingBusy(false);
        return;
      }
      if (!response.ok) throw new Error(result.error || tx("Checkout could not start."));
      window.location.assign(result.url);
    } catch (error) {
      if (STRIPE_PAYMENT_LINK) {
        const checkout = new URL(STRIPE_PAYMENT_LINK);
        checkout.searchParams.set("prefilled_email", user.email);
        checkout.searchParams.set("client_reference_id", user.id);
        window.location.assign(checkout.toString());
        return;
      }
      setBillingError(`${error.message} Contact the administrator or try again later.`);
      setBillingBusy(false);
    }
  };
  const redeemCashCode = async (event) => {
    event.preventDefault();
    setBillingError("");
    const code = new FormData(event.currentTarget).get("cashCode").trim().toUpperCase();
    try {
      const match = cloudConfigured
        ? await redeemProAccessCode(code)
        : (db.accessCodes || []).find(
            (item) =>
              item.code.toUpperCase() === code &&
              item.status === "available",
          );
      if (!match)
        throw new Error(tx("Code not found, expired, or already used."));
      if (cloudConfigured) {
        // The redeem function records Pro server-side; confirm it stuck.
        const entitlement = await loadEntitlement(user.id);
        if (entitlement.plan !== "Pro")
          throw new Error(tx("The code was accepted but Pro could not be confirmed. Contact the administrator."));
      }
      const now = new Date().toISOString();
      save((d) => ({
        ...d,
        users: d.users.map((x) =>
          x.id === user.id
            ? { ...x, plan: "Pro", cashCodeId: match.id }
            : x,
        ),
        accessCodes: (d.accessCodes || []).map((x) =>
          x.id === match.id
            ? {
                ...x,
                status: "used",
                usedBy: user.email,
                usedByName: user.name,
                usedById: user.id,
                usedAt: now,
              }
            : x,
        ),
      }));
      onPlanChanged({ plan: "Pro", cashCodeId: match.id });
      event.currentTarget.reset();
      setToast(tx("Cash code accepted. DataChat Pro is now active."));
    } catch (error) {
      setBillingError(error.message);
    }
  };
  const choosePhoto = async (file) => {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 2 * 1024 * 1024)
      return setToast(tx("Choose a JPG, PNG or WebP image under 2 MB"));
    try {
      const profilePhoto = cloudConfigured ? await uploadProfilePhoto(user.id, file) : await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
      save((d) => ({
        ...d,
        users: d.users.map((x) =>
          x.id === user.id ? { ...x, profilePhoto } : x,
        ),
      }));
      setToast(tx("Profile picture updated"));
    } catch (error) {
      setToast(tx("Profile picture failed: {0}", error.message));
    }
  };
  return (
    <div className="page settings">
      <Header
        title={tx("Settings")}
        sub={tx("Manage your workspace, appearance and privacy")}
      />
      <section className="profile panel">
        <div className="profile-photo-control">
          <UserAvatar person={user} large />
          <label className="photo-button" title={tx("Choose profile picture")}>
            <Icon name="Camera" />
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => choosePhoto(e.target.files?.[0])}
            />
          </label>
        </div>
        <div>
          <h2>{user.name}</h2>
          <p>{user.email}</p>
        </div>
        <span className="pro">
          <Icon name="Crown" />
          {user.plan}
        </span>
      </section>
      <div className="settings-grid">
        <section className="panel">
          <div className="panel-title">
            <div>
              <h2>{tx("Appearance")}</h2>
              <p>{tx("Personalize your input experience")}</p>
            </div>
          </div>
          <Setting
            icon="Languages"
            title={tx("Ge'ez keyboard")}
            text={tx("Show Ethiopic input tools in text fields")}
          >
            <label className="switch">
              <input
                type="checkbox"
                checked={geez}
                onChange={(e) => {
                  setGeez(e.target.checked);
                  localStorage.setItem("geez", e.target.checked);
                }}
              />
              <span />
            </label>
          </Setting>
          <Setting
            icon="Moon"
            title={tx("Dark appearance")}
            text={tx("Optimized for clarity and low light")}
          >
            <span className="badge completed">{tx("Active")}</span>
          </Setting>
        </section>
        {cloudConfigured && <PasswordPanel user={user} setToast={setToast} />}
        {cloudConfigured && <PasskeyPanel setToast={setToast} />}
        <AppLockPanel setToast={setToast} />
        <LanguagePanel />
        {cloudConfigured && <AccountPanel user={user} setToast={setToast} />}
        {user.role !== "admin" && (
          <BackupPanel db={db} save={save} user={user} setToast={setToast} />
        )}
        <section className="panel pro-card">
          <span className="eyebrow">{tx("DATACHAT PRO")}</span>
          <h2>{tx("Professional privileges")}</h2>
          <p>
           {tx("Unlimited records, CSV portability, advanced reports, priority support, and secure external backup readiness.")}
          </p>
          <ul>
            <li>
              <Icon name="Check" />
             {tx("Unlimited transaction records")}
            </li>
            <li>
              <Icon name="Check" />
             {tx("Approval workflows & audit trail")}
            </li>
            <li>
              <Icon name="Check" />
             {tx("Advanced analytics and exports")}
            </li>
          </ul>
          {user.trial && user.proUntil && (
            <div className="billing-active trial-active" role="status">
              <Icon name="Gift" />
              <span>
                <b>{tx("Free Pro trial")}</b>
                <small>
                 {tx("All Pro features are unlocked until")} {new Date(user.proUntil).toLocaleDateString([], { dateStyle: "long" })}
                  {tx(" ({0} days left)", Math.max(0, Math.ceil((new Date(user.proUntil) - Date.now()) / 86400000)))}{tx(". Upgrade below to keep Pro after that.")}
                </small>
              </span>
            </div>
          )}
          {user.plan === "Pro" && !user.trial ? (
            <div className="billing-active" role="status">
              <Icon name="BadgeCheck" />
              <span><b>{tx("Pro is active")}</b><small>{tx("Your premium features are unlocked.")}</small></span>
            </div>
          ) : (
            <div className="billing-options">
              <div className="billing-choice">
                <span className="billing-icon"><Icon name="CreditCard" /></span>
                <div><b>{tx("Card subscription")}</b><small>{billing.priceLabel} {tx("· processed securely by Stripe")}</small></div>
                <button className="primary" disabled={billingBusy} onClick={startCardCheckout}>
                  {billingBusy ? tx("Opening checkout…") : tx("Pay securely by card")}
                </button>
              </div>
              {!billing.configured && <p className="billing-note"><Icon name="Info" /> {tx("Card checkout is temporarily unavailable. You can still use an administrator cash code.")}</p>}
              <div className="billing-divider"><span>{tx("or pay cash")}</span></div>
              <form className="cash-code-form" onSubmit={redeemCashCode}>
                <label htmlFor="cash-code">{tx("Administrator activation code")}</label>
                <div><input id="cash-code" name="cashCode" required autoComplete="one-time-code" placeholder="DC-ABC-123" /><button className="secondary">{tx("Activate Pro")}</button></div>
                <small>{tx("Pay the administrator in cash, then enter the unique unused code you receive.")}</small>
              </form>
              {billingError && <div className="error billing-error" role="alert">{billingError}</div>}
            </div>
          )}
        </section>
        <section className="panel">
          <div className="panel-title">
            <div>
              <h2>{tx("Privacy & legal")}</h2>
              <p>{tx("How DataChat protects your workspace")}</p>
            </div>
          </div>
          <Setting
            icon="ShieldCheck"
            title={tx("Private agreement")}
            text={tx("Data ownership, confidentiality and acceptable use")}
          >
            <button className="icon-btn" onClick={() => setAgreement(true)}>
              <Icon name="ChevronRight" />
            </button>
          </Setting>
          <Setting
            icon="Database"
            title={tx("Data isolation")}
            text={tx("Records are scoped to your authenticated user")}
          >
            <span className="badge completed">{tx("Protected")}</span>
          </Setting>
        </section>
        <section className="panel">
          <div className="panel-title">
            <div>
              <h2>{tx("About")}</h2>
              <p>{tx("Product and account information")}</p>
            </div>
          </div>
          <dl>
            <div>
              <dt>{tx("Application")}</dt>
              <dd>{tx("DataChat")}</dd>
            </div>
            <div>
              <dt>{tx("Version")}</dt>
              <dd>2.0.0</dd>
            </div>
            <div>
              <dt>{tx("Plan")}</dt>
              <dd>{user.plan}</dd>
            </div>
            <div>
              <dt>{tx("Storage")}</dt>
              <dd>{cloudConfigured ? tx("Synced to your account") : tx("Private local workspace")}</dd>
            </div>
          </dl>
          <button className="secondary danger full-btn" onClick={logout}>
            <Icon name="LogOut" />
           {tx("Sign out")}
          </button>
        </section>
      </div>
      {agreement && (
        <Modal title={tx("Private agreement")} close={() => setAgreement(false)} wide>
          <div className="legal">
            <p>{tx("Effective July 18, 2026")}</p>
            <h3>{tx("1. Your data")}</h3>
            <p>
             {tx("You retain ownership of the information you enter. DataChat separates records by authenticated account and does not intentionally expose one user's workspace to another.")}
            </p>
            <h3>{tx("1A. Limited administrator access")}</h3>
            <p>
             {tx("Administrators may view account metadata such as your name, email, plan, account status, registration date, and access-code history to operate the service. The administrator console is not authorized to display your messages, contacts, financial records, transaction security keys, or encrypted backup contents. The one exception: if a member reports you for safety reasons and chooses to include evidence, the safety team sees the last 10 text messages of that conversation.")}
            </p>
            <h3>{tx("2. Financial responsibility")}</h3>
            <p>
             {tx("DataChat is a recordkeeping and communication tool, not a bank or money transmitter. Users remain responsible for verifying identities, payment instructions, exchange rates, and legal compliance.")}
            </p>
            <h3>{tx("3. Security keys")}</h3>
            <p>
             {tx("Transaction security keys are shared secrets. Exchange them only with the intended sender or receiver and never treat them as a replacement for regulated identity verification.")}
            </p>
            <h3>{tx("4. Confidentiality and retention")}</h3>
            <p>
             {tx("Keep credentials private. Your workspace is synced to your DataChat account. You can download a copy of all your data, or delete your account and its data for good, from Settings → Your data.")}
            </p>
            <h3>{tx("5. Acceptable use")}</h3>
            <p>
             {tx("Do not use DataChat for fraud, sanctions evasion, money laundering, harassment, or any unlawful activity.")}
            </p>
            <h3>{tx("6. Consent")}</h3>
            <p>
             {tx("By using the application you acknowledge this agreement and accept responsibility for the accuracy and lawful use of your records.")}
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}
function Setting({ icon, title, text, children }) {
  return (
    <div className="setting">
      <span>
        <Icon name={icon} />
      </span>
      <div>
        <b>{title}</b>
        <small>{text}</small>
      </div>
      {children}
    </div>
  );
}
function Modal({ title, close, children, wide }) {
  return createPortal(
    <motion.div
      className="scrim"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
    >
      <motion.section
        className={"modal " + (wide ? "wide" : "")}
        role="dialog"
        aria-modal="true"
        initial={{ opacity: 0, y: 14, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={close} aria-label={tx("Close")}>
            <Icon name="X" />
          </button>
        </div>
        {children}
      </motion.section>
    </motion.div>,
    document.body,
  );
}
function Empty({ icon, title, text }) {
  return (
    <div className="empty">
      <span>
        <Icon name={icon} size={28} />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
export default App;

/**
 * App lock (like WhatsApp's): covers everything until the phone's fingerprint
 * or face is checked. Locks when the app opens, and when it comes back after
 * the chosen time away. See src/appLock.js.
 */
function AppLockGate({ logout }) {
  const [settings, setSettings] = useState(lockSettings);
  const [locked, setLocked] = useState(() => lockSettings().on);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const away = useRef(0); // when the app was hidden
  const busy = useRef(false); // our own prompt hides the app too: ignore that
  useEffect(() => {
    const changed = () => setSettings(lockSettings());
    window.addEventListener("datachat:app-lock-changed", changed);
    return () => window.removeEventListener("datachat:app-lock-changed", changed);
  }, []);
  useEffect(() => {
    if (!settings.on) return setLocked(false);
    const onVisibility = () => {
      if (busy.current) return;
      if (document.visibilityState === "hidden") {
        away.current = Date.now();
        // "Immediately": cover the screen now, so the recent-apps preview shows the lock.
        if (settings.after === 0) setLocked(true);
      } else if (away.current && Date.now() - away.current >= settings.after) {
        setLocked(true);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [settings]);
  const unlock = async () => {
    if (busy.current) return;
    busy.current = true;
    setChecking(true);
    setError("");
    try {
      await verifyOwner();
      away.current = 0;
      setLocked(false);
    } catch (e) {
      const message = String(e?.message || e || "");
      setError(/cancel|abort|not ?allowed/i.test(message) ? "" : message || tx("That didn't match. Try again."));
    } finally {
      setChecking(false);
      // The prompt's own hide/show settles a moment after it closes.
      setTimeout(() => (busy.current = false), 800);
    }
  };
  // Ask straight away when the lock appears and the app is on screen.
  useEffect(() => {
    if (locked && document.visibilityState === "visible") unlock();
    const onShow = () => locked && document.visibilityState === "visible" && !busy.current && unlock();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [locked]);
  if (!locked || !settings.on) return null;
  return createPortal(
    <div className="app-lock" role="dialog" aria-modal="true" aria-label={tx("DataChat is locked")}>
      <div className="app-lock-body">
        <img src="/assets/datachat-logo.png" alt="" className="app-lock-logo" />
        <h2>{tx("DataChat is locked")}</h2>
        <p>{tx("Use your fingerprint or face to open DataChat.")}</p>
        {error && <div className="error">{error}</div>}
      </div>
      <div className="app-lock-actions">
        <button className="primary" onClick={unlock} disabled={checking}>
          <Icon name="Fingerprint" />
          {checking ? tx("Waiting for your fingerprint…") : tx("Unlock")}
        </button>
        <button
          className="link"
          onClick={() => {
            if (!confirm(tx("Sign out of DataChat on this phone? You'll need your password to sign in again."))) return;
            saveLockSettings({ ...lockSettings(), on: false });
            logout();
          }}
        >
         {tx("Can't unlock? Sign out")}
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** Settings: turn the app lock on or off, and choose when it locks. */
function AppLockPanel({ setToast }) {
  const [settings, setSettings] = useState(lockSettings);
  const [support, setSupport] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    lockAvailable().then(setSupport);
  }, []);
  const update = (next) => {
    saveLockSettings(next);
    setSettings(next);
  };
  const toggle = async () => {
    if (settings.on) {
      update({ ...settings, on: false });
      return setToast(tx("App lock is off"));
    }
    // Prove the fingerprint works before relying on it.
    setBusy(true);
    try {
      await verifyOwner();
      update({ ...settings, on: true });
      setToast(tx("App lock is on"));
    } catch (e) {
      const message = String(e?.message || e || "");
      setToast(/cancel|abort|not ?allowed/i.test(message) ? tx("App lock was not turned on") : message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel app-lock-panel">
      <div className="panel-title">
        <div>
          <h3>
            <Icon name="LockKeyhole" size={18} /> {tx("App lock")}
          </h3>
          <p>{tx("When it's on, your fingerprint or face is needed to open DataChat on this phone. Notifications still arrive while it is locked.")}</p>
        </div>
      </div>
      <label className="check-row">
        <input type="checkbox" checked={settings.on} disabled={busy || (support && !support.available)} onChange={toggle} />
        <span>
          <b>{tx("Unlock with fingerprint or face")}</b>
          <small>{busy ? tx("Waiting for your fingerprint…") : settings.on ? tx("On for this phone") : tx("Off")}</small>
        </span>
      </label>
      {support && !support.available && <p className="billing-note">{tx(support.reason)}</p>}
      {support?.web && !settings.on && (
        <p className="muted">{tx("In a browser, set up fingerprint sign-in above first; the lock uses it.")}</p>
      )}
      {settings.on && (
        <fieldset className="privacy-choice lock-after">
          <legend>{tx("Lock automatically")}</legend>
          {LOCK_AFTER.map((option) => (
            <label key={option.ms}>
              <input type="radio" name="lockAfter" checked={settings.after === option.ms} onChange={() => update({ ...settings, after: option.ms })} />
              <span>
                <Icon name={option.ms === 0 ? "Zap" : "Timer"} />
                <b>{option.label}</b>
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </section>
  );
}

/** Settings: the app's language. Changing it restarts the app in that language. */
function LanguagePanel() {
  return (
    <section className="panel language-panel">
      <div className="panel-title">
        <div>
          <h3>
            <Icon name="Languages" size={18} /> {tx("Language")}
          </h3>
          <p>{tx("Choose the language DataChat shows. Amounts, phone numbers and codes stay the same in every language.")}</p>
        </div>
      </div>
      <fieldset className="privacy-choice language-list">
        <legend className="sr-only">{tx("Language")}</legend>
        {LANGUAGES.map((l) => (
          <label key={l.code} lang={l.code}>
            <input type="radio" name="language" checked={l.code === currentLanguage} onChange={() => setLanguage(l.code)} />
            <span>
              <b>{l.name}</b>
              <small>{l.code === "en" ? "" : l.english}{l.draft ? ` · ${tx("draft")}` : ""}</small>
            </span>
          </label>
        ))}
      </fieldset>
    </section>
  );
}

/** The sign-in screen's small language menu. */
function LanguagePicker() {
  return (
    <div className="language-picker">
      <label>
        <span className="sr-only">{tx("Language")}</span>
        <select value={currentLanguage} onChange={(e) => setLanguage(e.target.value)} aria-label={tx("Language")}>
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code} lang={l.code}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
