/**
 * Food Rescue — Shared Firebase Session Guard & Firestore Helpers
 * Uses Firebase Modular SDK v12.6.0.
 */

import { auth, db } from "./firebase-config.js";
import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import {
  doc,
  getDoc,
  addDoc,
  collection,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

export const ROLE_DASHBOARDS = {
  Donor: "donor-dashboard.html",
  Receiver: "receiver-dashboard.html",
  Volunteer: "volunteer-dashboard.html",
  Admin: "admin-dashboard.html"
};

/**
 * Protect a dashboard page:
 * - Redirects unauthenticated users to login.html
 * - Loads users/{uid} from Firestore
 * - Redirects users with a different role to their own dashboard
 */
export function requireAuth(expectedRole) {
  return new Promise((resolve, reject) => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      unsubscribe();

      if (!user) {
        window.location.replace("login.html");
        reject(new Error("Unauthenticated"));
        return;
      }

      try {
        const userSnap = await getDoc(doc(db, "users", user.uid));
        if (!userSnap.exists()) {
          await signOut(auth);
          window.location.replace("login.html");
          reject(new Error("Missing user profile"));
          return;
        }

        const profile = { uid: user.uid, ...userSnap.data() };

        if (profile.status === "Inactive") {
          await signOut(auth);
          window.location.replace("login.html");
          reject(new Error("Inactive account"));
          return;
        }

        if (expectedRole && profile.role !== expectedRole) {
          const target = ROLE_DASHBOARDS[profile.role] || "login.html";
          window.location.replace(target);
          reject(new Error("Unauthorized role"));
          return;
        }

        resolve({ user, profile });
      } catch (error) {
        reject(error);
      }
    });
  });
}

/**
 * Wire up Firebase signOut on logout links/buttons.
 */
export function setupLogoutButton(selector = ".sidebar-logout") {
  const logoutLinks = document.querySelectorAll(selector);
  logoutLinks.forEach((el) => {
    el.addEventListener("click", async (event) => {
      event.preventDefault();
      try {
        await signOut(auth);
      } finally {
        window.location.replace("login.html");
      }
    });
  });
}

/**
 * Create a notification document in Firestore `notifications` collection.
 */
export async function createNotification({ userId, title, message, type = "info" }) {
  if (!userId) return;
  await addDoc(collection(db, "notifications"), {
    userId,
    title,
    message,
    type,
    unread: true,
    createdAt: serverTimestamp()
  });
}

export function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value == null ? "" : String(value);
  return div.innerHTML;
}

export function formatTimestamp(ts) {
  if (!ts) return "Just now";
  const date = typeof ts.toDate === "function" ? ts.toDate() : new Date(ts);
  if (Number.isNaN(date.getTime())) return "Just now";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric"
  });
}

export function getInitials(name) {
  if (!name) return "FR";
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
