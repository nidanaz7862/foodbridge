/**
 * Food Rescue — Admin Dashboard (Firebase Auth & Firestore Integration)
 * Uses Firebase Modular SDK v12.6.0.
 */

import { db } from "./firebase-config.js";
import {
  requireAuth,
  setupLogoutButton,
  createNotification,
  escapeHtml,
  formatTimestamp,
  getInitials
} from "./api.js";
import {
  collection,
  getDocs,
  updateDoc,
  doc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const state = {
  user: null,
  profile: null,
  userSearch: "",
  userRoleFilter: "All",
  donationSearch: "",
  donationStatusFilter: "All",
  requestStatusFilter: "All",
  deliveryStatusFilter: "All",
  users: [],
  donations: [],
  requests: [],
  deliveries: []
};

let toastTimer = null;

function showToast(message) {
  const toastEl = document.getElementById("toast-banner");
  if (!toastEl) return;

  toastEl.textContent = message;
  toastEl.classList.add("is-visible");

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove("is-visible");
  }, 3600);
}

function getStatusClass(status) {
  if (["Active", "Available", "Approved", "Accepted", "Delivered", "On Duty"].includes(status)) return "done";
  if (["Pending", "Reserved", "Assigned", "Paused"].includes(status)) return "pending";
  if (["Picked Up", "In Transit"].includes(status)) return "transit";
  if (["Inactive", "Rejected", "Expired", "Offline"].includes(status)) return "rejected";
  return "pending";
}

function populateAdminProfile(profile) {
  const name = profile.fullName || "Platform Admin";
  const initials = getInitials(name);

  const sidebarName = document.querySelector(".sidebar-user-name");
  const sidebarRole = document.querySelector(".sidebar-user-role");
  const sidebarAvatar = document.querySelector(".user-avatar-sm");
  const demoPill = document.querySelector(".demo-pill");

  if (sidebarName) sidebarName.textContent = name;
  if (sidebarRole) sidebarRole.textContent = "Platform Admin";
  if (sidebarAvatar) sidebarAvatar.textContent = initials;
  if (demoPill) demoPill.textContent = "Connected to Firebase";

  const displayNameInput = document.getElementById("admin-display-name");
  if (displayNameInput) displayNameInput.value = name;
}

async function loadAdminData() {
  const [usersSnap, donSnap, reqSnap, delSnap] = await Promise.all([
    getDocs(collection(db, "users")),
    getDocs(collection(db, "foodDonations")),
    getDocs(collection(db, "foodRequests")),
    getDocs(collection(db, "volunteerAssignments"))
  ]);

  state.users = usersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  state.donations = donSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  state.requests = reqSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  state.deliveries = delSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  renderAll();
}

function updateStats() {
  const totalUsers = state.users.length;
  const totalDonors = state.users.filter((u) => u.role === "Donor").length;
  const totalReceivers = state.users.filter((u) => u.role === "Receiver").length;
  const totalVolunteers = state.users.filter((u) => u.role === "Volunteer").length;
  const totalDonations = state.donations.length;
  const pendingRequests = state.requests.filter((r) => r.status === "Pending").length;
  const deliveredItems = state.deliveries.filter((d) => d.status === "Delivered");
  const completedDeliveries = deliveredItems.length;
  const totalMeals = deliveredItems.reduce((sum, d) => sum + (Number(d.mealsCount) || 0), 0);

  document.getElementById("stat-users").textContent = String(totalUsers);
  document.getElementById("stat-donors").textContent = String(totalDonors);
  document.getElementById("stat-receivers").textContent = String(totalReceivers);
  document.getElementById("stat-volunteers").textContent = String(totalVolunteers);
  document.getElementById("stat-donations").textContent = String(totalDonations);
  document.getElementById("stat-pending-requests").textContent = String(pendingRequests);
  document.getElementById("stat-completed-deliveries").textContent = String(completedDeliveries);
  document.getElementById("stat-meals-rescued").textContent = totalMeals.toLocaleString();

  document.getElementById("nav-pending-requests").textContent = String(pendingRequests);
  document.getElementById("analytics-completed").textContent = String(completedDeliveries);
  document.getElementById("analytics-meals").textContent = totalMeals.toLocaleString();
}

function renderUsersTable() {
  const tbody = document.getElementById("users-table-body");
  if (!tbody) return;

  const queryText = state.userSearch.trim().toLowerCase();
  const filtered = state.users.filter((u) => {
    const matchesRole = state.userRoleFilter === "All" || u.role === state.userRoleFilter;
    const matchesSearch =
      !queryText ||
      (u.fullName || "").toLowerCase().includes(queryText) ||
      (u.email || "").toLowerCase().includes(queryText);
    return matchesRole && matchesSearch;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6">No users match the current search or role filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((u) => {
      const status = u.status || "Active";
      const isActive = status === "Active";
      return `
        <tr>
          <td><strong>${escapeHtml(u.fullName || "User")}</strong></td>
          <td>${escapeHtml(u.email || "")}</td>
          <td>${escapeHtml(u.phone || "N/A")}</td>
          <td><span class="task-category">${escapeHtml(u.role || "User")}</span></td>
          <td><span class="status-pill ${getStatusClass(status)}">${escapeHtml(status)}</span></td>
          <td>
            <div class="table-actions">
              <button type="button" class="btn btn-outline btn-sm" data-view-user="${escapeHtml(u.id)}">View Details</button>
              <button type="button" class="btn ${isActive ? "btn-danger-outline" : "btn-primary"} btn-sm" data-toggle-user="${escapeHtml(u.id)}">
                ${isActive ? "Deactivate" : "Activate"}
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");
}

function renderDonationsTable() {
  const tbody = document.getElementById("donations-table-body");
  if (!tbody) return;

  const queryText = state.donationSearch.trim().toLowerCase();
  const filtered = state.donations.filter((d) => {
    const matchesStatus = state.donationStatusFilter === "All" || d.status === state.donationStatusFilter;
    const matchesSearch =
      !queryText ||
      (d.foodName || "").toLowerCase().includes(queryText) ||
      (d.donorName || "").toLowerCase().includes(queryText) ||
      (d.pickupLocation || "").toLowerCase().includes(queryText);
    return matchesStatus && matchesSearch;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7">No food donations match the current search or status filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((d) => `
      <tr>
        <td><strong>${escapeHtml(d.foodName)}</strong></td>
        <td>${escapeHtml(d.donorName || "Donor")}</td>
        <td>${escapeHtml(d.quantity)}</td>
        <td>${escapeHtml(d.pickupLocation)}</td>
        <td>${escapeHtml(d.expiryTime || "N/A")}</td>
        <td><span class="status-pill ${getStatusClass(d.status)}">${escapeHtml(d.status)}</span></td>
        <td>
          <button type="button" class="btn btn-outline btn-sm" data-view-donation="${escapeHtml(d.id)}">View Details</button>
        </td>
      </tr>
    `)
    .join("");
}

function renderRequestsTable() {
  const tbody = document.getElementById("requests-table-body");
  if (!tbody) return;

  const filtered = state.requestStatusFilter === "All"
    ? state.requests
    : state.requests.filter((r) => r.status === state.requestStatusFilter);

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6">No food requests match "${escapeHtml(state.requestStatusFilter)}".</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((r) => {
      const actionsHtml = r.status === "Pending"
        ? `
          <div class="table-actions">
            <button type="button" class="btn btn-primary btn-sm" data-approve-req="${escapeHtml(r.id)}">Approve</button>
            <button type="button" class="btn btn-danger-outline btn-sm" data-reject-req="${escapeHtml(r.id)}">Reject</button>
          </div>
        `
        : `<span class="profile-note">Reviewed (${escapeHtml(r.status)})</span>`;

      return `
        <tr>
          <td><strong>${escapeHtml(r.receiverName || "Receiver")}</strong></td>
          <td>${escapeHtml(r.foodName)}</td>
          <td>${escapeHtml(r.requestedQuantity)}</td>
          <td>${escapeHtml(formatTimestamp(r.createdAt))}</td>
          <td><span class="status-pill ${getStatusClass(r.status)}">${escapeHtml(r.status)}</span></td>
          <td>${actionsHtml}</td>
        </tr>
      `;
    })
    .join("");
}

function renderVolunteersTable() {
  const tbody = document.getElementById("volunteers-table-body");
  if (!tbody) return;

  const volunteers = state.users.filter((u) => u.role === "Volunteer");
  if (volunteers.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6">No volunteers registered yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = volunteers
    .map((v) => {
      const assigned = state.deliveries.filter((d) => d.volunteerUid === v.id && d.status !== "Delivered").length;
      const completed = state.deliveries.filter((d) => d.volunteerUid === v.id && d.status === "Delivered").length;
      const status = v.availability || v.status || "Active";

      return `
        <tr>
          <td><strong>${escapeHtml(v.fullName || "Volunteer")}</strong></td>
          <td>${escapeHtml(v.phone || "")} • ${escapeHtml(v.email || "")}</td>
          <td>${assigned}</td>
          <td>${completed}</td>
          <td><span class="status-pill ${getStatusClass(status)}">${escapeHtml(status)}</span></td>
          <td>
            <button type="button" class="btn btn-outline btn-sm" data-view-volunteer="${escapeHtml(v.id)}">View Details</button>
          </td>
        </tr>
      `;
    })
    .join("");
}

function renderDeliveriesTable() {
  const tbody = document.getElementById("deliveries-table-body");
  if (!tbody) return;

  const filtered = state.deliveryStatusFilter === "All"
    ? state.deliveries
    : state.deliveries.filter((d) => d.status === state.deliveryStatusFilter);

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6">No deliveries match "${escapeHtml(state.deliveryStatusFilter)}".</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((d) => {
      const actionHtml = d.status === "Delivered"
        ? `<span class="status-pill done">Completed</span>`
        : `<button type="button" class="btn btn-primary btn-sm" data-advance-delivery="${escapeHtml(d.id)}">Update Status</button>`;

      return `
        <tr>
          <td><strong>${escapeHtml(d.volunteerName || "Unassigned")}</strong></td>
          <td>${escapeHtml(d.pickupLocation)}</td>
          <td>${escapeHtml(d.deliveryLocation)}</td>
          <td>${escapeHtml(d.foodName)} (${escapeHtml(d.quantity)})</td>
          <td><span class="status-pill ${getStatusClass(d.status)}">${escapeHtml(d.status)}</span></td>
          <td>${actionHtml}</td>
        </tr>
      `;
    })
    .join("");
}

function renderAll() {
  updateStats();
  renderUsersTable();
  renderDonationsTable();
  renderRequestsTable();
  renderVolunteersTable();
  renderDeliveriesTable();
}

function openModal(title, bodyHtml, footerHtml) {
  const modal = document.getElementById("details-modal");
  document.getElementById("modal-title").textContent = title;
  document.getElementById("modal-body").innerHTML = bodyHtml;
  document.getElementById("modal-footer").innerHTML = footerHtml;
  modal.classList.add("is-open");
}

function closeModal() {
  const modal = document.getElementById("details-modal");
  if (modal) modal.classList.remove("is-open");
}

function openUserModal(userId) {
  const user = state.users.find((u) => u.id === userId);
  if (!user) return;
  const status = user.status || "Active";
  const isActive = status === "Active";

  openModal(
    user.fullName || "User Details",
    `
      <div class="status-badges">
        <span class="task-category">${escapeHtml(user.role)}</span>
        <span class="status-pill ${getStatusClass(status)}">${escapeHtml(status)}</span>
      </div>
      <dl class="task-meta">
        <div class="task-meta-row"><dt>Email</dt><dd>${escapeHtml(user.email)}</dd></div>
        <div class="task-meta-row"><dt>Phone</dt><dd>${escapeHtml(user.phone || "N/A")}</dd></div>
        <div class="task-meta-row"><dt>Joined</dt><dd>${escapeHtml(formatTimestamp(user.createdAt))}</dd></div>
      </dl>
    `,
    `
      <button type="button" class="btn btn-outline" data-close-modal>Close</button>
      <button type="button" class="btn ${isActive ? "btn-danger-outline" : "btn-primary"}" data-confirm-toggle-user="${escapeHtml(user.id)}">
        ${isActive ? "Deactivate Account" : "Activate Account"}
      </button>
    `
  );
}

function openDonationModal(donationId) {
  const d = state.donations.find((item) => item.id === donationId);
  if (!d) return;

  openModal(
    d.foodName,
    `
      <div class="status-badges">
        <span class="status-pill ${getStatusClass(d.status)}">${escapeHtml(d.status)}</span>
      </div>
      <dl class="task-meta">
        <div class="task-meta-row"><dt>Donor</dt><dd>${escapeHtml(d.donorName || "Donor")}</dd></div>
        <div class="task-meta-row"><dt>Quantity</dt><dd>${escapeHtml(d.quantity)}</dd></div>
        <div class="task-meta-row"><dt>Location</dt><dd>${escapeHtml(d.pickupLocation)}</dd></div>
        <div class="task-meta-row"><dt>Expiry</dt><dd>${escapeHtml(d.expiryTime || "N/A")}</dd></div>
      </dl>
    `,
    `
      <button type="button" class="btn btn-outline" data-close-modal>Close</button>
      <button type="button" class="btn btn-outline" data-set-donation="${escapeHtml(d.id)}" data-status="Available">Set Available</button>
      <button type="button" class="btn btn-primary" data-set-donation="${escapeHtml(d.id)}" data-status="Picked Up">Set Picked Up</button>
    `
  );
}

function openVolunteerModal(volunteerId) {
  const v = state.users.find((item) => item.id === volunteerId);
  if (!v) return;
  const status = v.availability || v.status || "Active";

  openModal(
    v.fullName || "Volunteer",
    `
      <div class="status-badges">
        <span class="task-category">Volunteer</span>
        <span class="status-pill ${getStatusClass(status)}">${escapeHtml(status)}</span>
      </div>
      <dl class="task-meta">
        <div class="task-meta-row"><dt>Email</dt><dd>${escapeHtml(v.email)}</dd></div>
        <div class="task-meta-row"><dt>Phone</dt><dd>${escapeHtml(v.phone || "N/A")}</dd></div>
      </dl>
    `,
    `
      <button type="button" class="btn btn-outline" data-close-modal>Close</button>
      <button type="button" class="btn btn-outline" data-set-volunteer="${escapeHtml(v.id)}" data-status="Offline">Set Offline</button>
      <button type="button" class="btn btn-primary" data-set-volunteer="${escapeHtml(v.id)}" data-status="Available">Set Available</button>
    `
  );
}

function initTableAndFilterInteractions() {
  const userSearch = document.getElementById("user-search");
  if (userSearch) {
    userSearch.addEventListener("input", () => {
      state.userSearch = userSearch.value;
      renderUsersTable();
    });
  }

  document.querySelectorAll("[data-user-role]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-user-role]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.userRoleFilter = btn.getAttribute("data-user-role") || "All";
      renderUsersTable();
    });
  });

  const donationSearch = document.getElementById("donation-search");
  if (donationSearch) {
    donationSearch.addEventListener("input", () => {
      state.donationSearch = donationSearch.value;
      renderDonationsTable();
    });
  }

  document.querySelectorAll("[data-donation-status]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-donation-status]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.donationStatusFilter = btn.getAttribute("data-donation-status") || "All";
      renderDonationsTable();
    });
  });

  document.querySelectorAll("[data-request-status]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-request-status]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.requestStatusFilter = btn.getAttribute("data-request-status") || "All";
      renderRequestsTable();
    });
  });

  document.querySelectorAll("[data-delivery-status]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-delivery-status]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.deliveryStatusFilter = btn.getAttribute("data-delivery-status") || "All";
      renderDeliveriesTable();
    });
  });

  document.getElementById("users-table-body").addEventListener("click", async (event) => {
    const viewBtn = event.target.closest("[data-view-user]");
    if (viewBtn) return openUserModal(viewBtn.getAttribute("data-view-user"));

    const toggleBtn = event.target.closest("[data-toggle-user]");
    if (toggleBtn) {
      const user = state.users.find((u) => u.id === toggleBtn.getAttribute("data-toggle-user"));
      if (!user) return;
      const nextStatus = user.status === "Active" ? "Inactive" : "Active";
      try {
        await updateDoc(doc(db, "users", user.id), { status: nextStatus, updatedAt: serverTimestamp() });
        await loadAdminData();
        showToast(`${user.fullName}'s account is now ${nextStatus}.`);
      } catch (error) {
        showToast(`Failed to update user: ${error.message}`);
      }
    }
  });

  document.getElementById("donations-table-body").addEventListener("click", (event) => {
    const viewBtn = event.target.closest("[data-view-donation]");
    if (viewBtn) openDonationModal(viewBtn.getAttribute("data-view-donation"));
  });

  document.getElementById("requests-table-body").addEventListener("click", async (event) => {
    const approveBtn = event.target.closest("[data-approve-req]");
    const rejectBtn = event.target.closest("[data-reject-req]");
    const btn = approveBtn || rejectBtn;
    if (!btn) return;

    const reqId = btn.getAttribute(approveBtn ? "data-approve-req" : "data-reject-req");
    const nextStatus = approveBtn ? "Approved" : "Rejected";
    const req = state.requests.find((r) => r.id === reqId);
    if (!req) return;

    try {
      await updateDoc(doc(db, "foodRequests", reqId), {
        status: nextStatus,
        updatedAt: serverTimestamp()
      });

      if (req.receiverUid) {
        await createNotification({
          userId: req.receiverUid,
          title: `Request ${nextStatus}`,
          message: `Your request for ${req.foodName} was ${nextStatus.toLowerCase()} by an administrator.`,
          type: nextStatus === "Approved" ? "approved" : "rejected"
        });
      }

      await loadAdminData();
      showToast(`Request from ${req.receiverName} ${nextStatus.toLowerCase()}.`);
    } catch (error) {
      showToast(`Failed to update request: ${error.message}`);
    }
  });

  document.getElementById("volunteers-table-body").addEventListener("click", (event) => {
    const viewBtn = event.target.closest("[data-view-volunteer]");
    if (viewBtn) openVolunteerModal(viewBtn.getAttribute("data-view-volunteer"));
  });

  document.getElementById("deliveries-table-body").addEventListener("click", async (event) => {
    const advBtn = event.target.closest("[data-advance-delivery]");
    if (!advBtn) return;
    const del = state.deliveries.find((d) => d.id === advBtn.getAttribute("data-advance-delivery"));
    if (!del) return;

    const order = ["Available", "Assigned", "Picked Up", "In Transit", "Delivered"];
    const nextIdx = order.indexOf(del.status) + 1;
    if (nextIdx >= order.length) return;

    const nextStatus = order[nextIdx];
    try {
      const payload = { status: nextStatus, updatedAt: serverTimestamp() };
      if (nextStatus === "Delivered") payload.deliveredAt = serverTimestamp();

      await updateDoc(doc(db, "volunteerAssignments", del.id), payload);
      await loadAdminData();
      showToast(`Delivery updated to ${nextStatus}.`);
    } catch (error) {
      showToast(`Failed to update delivery: ${error.message}`);
    }
  });

  const modal = document.getElementById("details-modal");
  document.getElementById("modal-close-btn").addEventListener("click", closeModal);
  modal.addEventListener("click", async (event) => {
    if (event.target === modal || event.target.closest("[data-close-modal]")) {
      return closeModal();
    }

    const toggleUserBtn = event.target.closest("[data-confirm-toggle-user]");
    if (toggleUserBtn) {
      const user = state.users.find((u) => u.id === toggleUserBtn.getAttribute("data-confirm-toggle-user"));
      if (!user) return;
      const nextStatus = user.status === "Active" ? "Inactive" : "Active";
      await updateDoc(doc(db, "users", user.id), { status: nextStatus, updatedAt: serverTimestamp() });
      await loadAdminData();
      openUserModal(user.id);
      showToast(`${user.fullName} account updated to ${nextStatus}.`);
      return;
    }

    const setDonBtn = event.target.closest("[data-set-donation]");
    if (setDonBtn) {
      const id = setDonBtn.getAttribute("data-set-donation");
      const status = setDonBtn.getAttribute("data-status");
      await updateDoc(doc(db, "foodDonations", id), { status, updatedAt: serverTimestamp() });
      await loadAdminData();
      openDonationModal(id);
      showToast(`Donation status updated to ${status}.`);
      return;
    }

    const setVolBtn = event.target.closest("[data-set-volunteer]");
    if (setVolBtn) {
      const id = setVolBtn.getAttribute("data-set-volunteer");
      const status = setVolBtn.getAttribute("data-status");
      await updateDoc(doc(db, "users", id), { availability: status, updatedAt: serverTimestamp() });
      await loadAdminData();
      openVolunteerModal(id);
      showToast(`Volunteer availability updated to ${status}.`);
    }
  });

  const settingsForm = document.getElementById("admin-settings-form");
  if (settingsForm) {
    settingsForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const displayName = document.getElementById("admin-display-name").value.trim();
      if (!displayName) return;

      try {
        await updateDoc(doc(db, "users", state.user.uid), {
          fullName: displayName,
          updatedAt: serverTimestamp()
        });
        state.profile.fullName = displayName;
        populateAdminProfile(state.profile);
        showToast("Admin display name saved to Firestore.");
      } catch (error) {
        showToast(`Failed to save settings: ${error.message}`);
      }
    });
  }
}

function initSidebarNavigation() {
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");
  const openBtn = document.getElementById("menu-toggle-btn");
  const closeBtn = document.getElementById("sidebar-close-btn");
  const navLinks = document.querySelectorAll("[data-nav-link]");
  const userRoleBtns = document.querySelectorAll("[data-user-role]");

  function openSidebar() {
    if (!sidebar || !backdrop) return;
    sidebar.classList.add("is-open");
    backdrop.classList.add("is-open");
    if (openBtn) openBtn.setAttribute("aria-expanded", "true");
  }

  function closeSidebar() {
    if (!sidebar || !backdrop) return;
    sidebar.classList.remove("is-open");
    backdrop.classList.remove("is-open");
    if (openBtn) openBtn.setAttribute("aria-expanded", "false");
  }

  if (openBtn) openBtn.addEventListener("click", openSidebar);
  if (closeBtn) closeBtn.addEventListener("click", closeSidebar);
  if (backdrop) backdrop.addEventListener("click", closeSidebar);

  navLinks.forEach((link) => {
    link.addEventListener("click", () => {
      navLinks.forEach((item) => item.classList.remove("active"));
      link.classList.add("active");

      const roleShortcut = link.getAttribute("data-role-shortcut");
      if (roleShortcut) {
        state.userRoleFilter = roleShortcut;
        userRoleBtns.forEach((btn) => {
          btn.classList.toggle("active", btn.getAttribute("data-user-role") === roleShortcut);
        });
        renderUsersTable();
      }

      closeSidebar();
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeSidebar();
      closeModal();
    }
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  setupLogoutButton();
  initSidebarNavigation();
  initTableAndFilterInteractions();

  try {
    const { user, profile } = await requireAuth("Admin");
    state.user = user;
    state.profile = profile;
    populateAdminProfile(profile);
    await loadAdminData();
  } catch (error) {
    if (error && error.message !== "Unauthenticated" && error.message !== "Unauthorized role") {
      showToast(`Unable to load admin dashboard: ${error.message}`);
    }
  }
});
