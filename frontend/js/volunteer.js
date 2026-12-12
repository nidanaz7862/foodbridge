/**
 * Food Rescue — Volunteer Dashboard (Firebase Auth & Firestore Integration)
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
  query,
  where,
  getDocs,
  updateDoc,
  doc,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const state = {
  user: null,
  profile: null,
  isLoading: true,
  isAvailable: true,
  selectedCategory: "All",
  availableTasks: [],
  activeTasks: [],
  completedTasks: []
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

function populateProfileUI(profile) {
  const name = profile.fullName || "Volunteer";
  const initials = getInitials(name);
  state.isAvailable = profile.availability !== "Offline";

  const sidebarName = document.querySelector(".sidebar-user-name");
  const sidebarRole = document.querySelector(".sidebar-user-role");
  const sidebarAvatar = document.querySelector(".user-avatar-sm");
  const demoPill = document.querySelector(".demo-pill");

  if (sidebarName) sidebarName.textContent = name;
  if (sidebarRole) sidebarRole.textContent = "Volunteer Courier";
  if (sidebarAvatar) sidebarAvatar.textContent = initials;
  if (demoPill) demoPill.textContent = "Connected to Firebase";

  const profileAvatar = document.querySelector(".profile-avatar");
  const profileName = document.querySelector(".profile-name");
  const profileDetails = document.querySelector(".profile-details-grid");
  const profileNote = document.querySelector(".profile-note");

  if (profileAvatar) profileAvatar.textContent = initials;
  if (profileName) profileName.textContent = name;
  if (profileNote) {
    profileNote.textContent = "Your profile, assignments, and delivery statuses are synced with Cloud Firestore.";
  }

  if (profileDetails) {
    profileDetails.innerHTML = `
      <div class="profile-field">
        <span class="profile-field-label">Full Name</span>
        <span class="profile-field-value">${escapeHtml(name)}</span>
      </div>
      <div class="profile-field">
        <span class="profile-field-label">Email Address</span>
        <span class="profile-field-value">${escapeHtml(profile.email || "")}</span>
      </div>
      <div class="profile-field">
        <span class="profile-field-label">Phone Number</span>
        <span class="profile-field-value">${escapeHtml(profile.phone || "Not provided")}</span>
      </div>
      <div class="profile-field">
        <span class="profile-field-label">Role</span>
        <span class="profile-field-value">${escapeHtml(profile.role || "Volunteer")}</span>
      </div>
      <div class="profile-field">
        <span class="profile-field-label">Current Availability</span>
        <span id="profile-availability-text" class="profile-field-value">${state.isAvailable ? "Available for Pickups" : "Offline (Paused)"}</span>
      </div>
      <div class="profile-field">
        <span class="profile-field-label">Member Since</span>
        <span class="profile-field-value">${escapeHtml(formatTimestamp(profile.createdAt))}</span>
      </div>
    `;
  }

  const statusDot = document.getElementById("availability-dot");
  const statusLabel = document.getElementById("availability-label");
  const toggleBtn = document.getElementById("toggle-availability-btn");
  if (statusDot) statusDot.classList.toggle("is-offline", !state.isAvailable);
  if (statusLabel) statusLabel.textContent = state.isAvailable ? "Available for Pickups" : "Currently Offline";
  if (toggleBtn) toggleBtn.textContent = state.isAvailable ? "Switch to Offline" : "Go Available";
}

async function loadVolunteerData() {
  state.isLoading = true;
  renderAvailableTasks();
  renderActiveTasks();

  try {
    const availableQ = query(
      collection(db, "volunteerAssignments"),
      where("status", "==", "Available")
    );
    const myQ = query(
      collection(db, "volunteerAssignments"),
      where("volunteerUid", "==", state.user.uid)
    );

    const [availSnap, mySnap] = await Promise.all([getDocs(availableQ), getDocs(myQ)]);

    state.availableTasks = availSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const mine = mySnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    state.activeTasks = mine.filter((t) => t.status === "Assigned" || t.status === "Picked Up");
    state.completedTasks = mine.filter((t) => t.status === "Delivered");
  } finally {
    state.isLoading = false;
    renderAll();
  }
}

function updateStats() {
  const availableCount = state.availableTasks.length;
  const activeCount = state.activeTasks.length;
  const completedCount = state.completedTasks.length;
  const totalMeals = state.completedTasks.reduce((sum, item) => sum + (Number(item.mealsCount) || 0), 0);

  document.getElementById("stat-available").textContent = String(availableCount);
  document.getElementById("stat-active").textContent = String(activeCount);
  document.getElementById("stat-completed").textContent = String(completedCount);
  document.getElementById("stat-meals").textContent = totalMeals.toLocaleString();

  document.getElementById("nav-available-count").textContent = String(availableCount);
  document.getElementById("nav-active-count").textContent = String(activeCount);
}

function renderAvailableTasks() {
  const container = document.getElementById("available-tasks-grid");
  if (!container) return;

  if (state.isLoading) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Loading available pickup tasks...</h3>
        <p>Fetching open rescue assignments from Cloud Firestore.</p>
      </div>
    `;
    return;
  }

  const filtered = state.selectedCategory === "All"
    ? state.availableTasks
    : state.availableTasks.filter((t) => t.category === state.selectedCategory);

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>No available pickup tasks right now</h3>
        <p>Check back soon for new rescue assignments.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered
    .map((task) => `
      <article class="task-card">
        <div class="task-card-top">
          <span class="task-category">${escapeHtml(task.category || "Food Rescue")}</span>
          <span class="task-urgency">${escapeHtml(task.urgency || "Open")}</span>
        </div>

        <div>
          <h3 class="task-title">${escapeHtml(task.foodName)}</h3>
          <p class="task-donor">Donor: ${escapeHtml(task.donorName || "Community Donor")}</p>
        </div>

        <dl class="task-meta">
          <div class="task-meta-row"><dt>Quantity</dt><dd>${escapeHtml(task.quantity)}</dd></div>
          <div class="task-meta-row"><dt>Pickup Location</dt><dd>${escapeHtml(task.pickupLocation)}</dd></div>
          <div class="task-meta-row"><dt>Delivery Location</dt><dd>${escapeHtml(task.deliveryLocation)}</dd></div>
          <div class="task-meta-row"><dt>Pickup Date &amp; Time</dt><dd>${escapeHtml(task.pickupDateTime || "Flexible")}</dd></div>
        </dl>

        <div class="task-actions">
          <button type="button" class="btn btn-primary btn-block" data-accept-id="${escapeHtml(task.id)}">
            Accept Task
          </button>
        </div>
      </article>
    `)
    .join("");
}

function renderActiveTasks() {
  const container = document.getElementById("active-tasks-grid");
  if (!container) return;

  if (state.isLoading) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Loading your active tasks...</h3>
        <p>Syncing your assigned deliveries with Cloud Firestore.</p>
      </div>
    `;
    return;
  }

  if (state.activeTasks.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>No active deliveries in progress</h3>
        <p>Accept an available pickup task above to start your next food rescue delivery.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = state.activeTasks
    .map((task) => {
      const isPickedUp = task.status === "Picked Up" || task.status === "In Transit";
      const pickupStatus = isPickedUp ? "Picked Up" : "Pending Pickup";
      const pickupClass = isPickedUp ? "done" : "pending";
      const deliveryStatus = isPickedUp ? "In Transit" : "Awaiting Pickup";
      const deliveryClass = isPickedUp ? "transit" : "pending";
      const buttonLabel = isPickedUp ? "Update Status: Mark Delivered" : "Update Status: Mark Picked Up";

      return `
        <article class="task-card">
          <div class="task-card-top">
            <span class="task-category">${escapeHtml(task.category || "Food Rescue")}</span>
            <div class="status-badges">
              <span class="status-pill ${pickupClass}">Pickup: ${pickupStatus}</span>
              <span class="status-pill ${deliveryClass}">Delivery: ${deliveryStatus}</span>
            </div>
          </div>

          <div>
            <h3 class="task-title">${escapeHtml(task.foodName)}</h3>
            <p class="task-donor">Donor: ${escapeHtml(task.donorName || "Community Donor")}</p>
          </div>

          <div class="progress-track" aria-label="Task progress">
            <div class="progress-step is-complete">
              <div class="progress-bar"></div>
              <span>Accepted</span>
            </div>
            <div class="progress-step ${isPickedUp ? "is-complete" : "is-current"}">
              <div class="progress-bar"></div>
              <span>Picked Up</span>
            </div>
            <div class="progress-step ${isPickedUp ? "is-current" : ""}">
              <div class="progress-bar"></div>
              <span>Delivered</span>
            </div>
          </div>

          <dl class="task-meta">
            <div class="task-meta-row"><dt>Quantity</dt><dd>${escapeHtml(task.quantity)}</dd></div>
            <div class="task-meta-row"><dt>Pickup From</dt><dd>${escapeHtml(task.pickupLocation)}</dd></div>
            <div class="task-meta-row"><dt>Deliver To</dt><dd>${escapeHtml(task.deliveryLocation)}</dd></div>
            <div class="task-meta-row"><dt>Pickup Window</dt><dd>${escapeHtml(task.pickupDateTime || "Flexible")}</dd></div>
          </dl>

          <div class="task-actions">
            <button type="button" class="btn btn-primary btn-block" data-update-id="${escapeHtml(task.id)}">
              ${buttonLabel}
            </button>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderCompletedTasks() {
  const tbody = document.getElementById("completed-tasks-body");
  if (!tbody) return;

  if (state.completedTasks.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4">No completed deliveries recorded yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = state.completedTasks
    .map((item) => `
      <tr>
        <td><strong>${escapeHtml(item.foodName)}</strong></td>
        <td>${escapeHtml(formatTimestamp(item.deliveredAt || item.updatedAt))}</td>
        <td>${escapeHtml(item.quantity)}</td>
        <td><span class="status-pill done">Delivered</span></td>
      </tr>
    `)
    .join("");
}

function renderAll() {
  updateStats();
  renderAvailableTasks();
  renderActiveTasks();
  renderCompletedTasks();
}

async function handleAcceptTask(taskId, buttonEl) {
  const task = state.availableTasks.find((t) => t.id === taskId);
  if (!task) return;

  const originalText = buttonEl ? buttonEl.textContent : "Accept Task";
  if (buttonEl) {
    buttonEl.disabled = true;
    buttonEl.textContent = "Accepting...";
  }

  try {
    const taskRef = doc(db, "volunteerAssignments", taskId);

    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(taskRef);
      if (!snap.exists()) {
        throw new Error("This pickup task no longer exists.");
      }

      const data = snap.data();
      if (data.status !== "Available" || data.volunteerUid) {
        throw new Error("This task has already been accepted by another volunteer.");
      }

      transaction.update(taskRef, {
        volunteerUid: state.user.uid,
        volunteerName: state.profile.fullName || "Volunteer",
        status: "Assigned",
        acceptedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    });

    if (task.donorUid) {
      await createNotification({
        userId: task.donorUid,
        title: "Volunteer Assigned",
        message: `${state.profile.fullName || "A volunteer"} accepted pickup for ${task.foodName}.`,
        type: "pickup"
      });
    }

    await loadVolunteerData();
    showToast(`Accepted "${task.foodName}". Added to My Active Tasks.`);
  } catch (error) {
    showToast(`Failed to accept task: ${error.message}`);
    await loadVolunteerData();
  } finally {
    if (buttonEl) {
      buttonEl.disabled = false;
      buttonEl.textContent = originalText;
    }
  }
}

async function handleUpdateTaskStatus(taskId, buttonEl) {
  const task = state.activeTasks.find((t) => t.id === taskId);
  if (!task) return;

  if (task.volunteerUid !== state.user.uid) {
    showToast("You can only update tasks assigned to your account.");
    return;
  }

  const originalText = buttonEl ? buttonEl.textContent : "Update Status";
  if (buttonEl) {
    buttonEl.disabled = true;
    buttonEl.textContent = "Updating...";
  }

  let updatedStatus = "";

  try {
    const taskRef = doc(db, "volunteerAssignments", taskId);

    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(taskRef);
      if (!snap.exists()) {
        throw new Error("Assignment not found.");
      }

      const data = snap.data();
      if (data.volunteerUid !== state.user.uid) {
        throw new Error("Unauthorized: this task is assigned to another volunteer.");
      }

      if (data.status === "Assigned") {
        updatedStatus = "Picked Up";
      } else if (data.status === "Picked Up") {
        updatedStatus = "Delivered";
      } else {
        throw new Error(`Cannot advance task from "${data.status}".`);
      }

      const updatePayload = {
        status: updatedStatus,
        updatedAt: serverTimestamp()
      };
      if (updatedStatus === "Delivered") {
        updatePayload.deliveredAt = serverTimestamp();
      }

      transaction.update(taskRef, updatePayload);
    });

    if (task.receiverUid) {
      await createNotification({
        userId: task.receiverUid,
        title: updatedStatus === "Delivered" ? "Food Received Successfully" : "Food Picked Up",
        message: updatedStatus === "Delivered"
          ? `${task.foodName} (${task.quantity}) has been delivered.`
          : `${task.foodName} has been picked up and is on the way.`,
        type: updatedStatus === "Delivered" ? "received" : "pickup"
      });
    }

    await loadVolunteerData();
    showToast(`"${task.foodName}" updated to ${updatedStatus}.`);
  } catch (error) {
    showToast(`Failed to update status: ${error.message}`);
  } finally {
    if (buttonEl) {
      buttonEl.disabled = false;
      buttonEl.textContent = originalText;
    }
  }
}

function initTaskInteractions() {
  const availableGrid = document.getElementById("available-tasks-grid");
  if (availableGrid) {
    availableGrid.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-accept-id]");
      if (btn) handleAcceptTask(btn.getAttribute("data-accept-id"), btn);
    });
  }

  const activeGrid = document.getElementById("active-tasks-grid");
  if (activeGrid) {
    activeGrid.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-update-id]");
      if (btn) handleUpdateTaskStatus(btn.getAttribute("data-update-id"), btn);
    });
  }

  document.querySelectorAll("[data-category]").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll("[data-category]").forEach((btn) => btn.classList.remove("active"));
      button.classList.add("active");
      state.selectedCategory = button.getAttribute("data-category") || "All";
      renderAvailableTasks();
    });
  });
}

function initAvailabilityToggle() {
  const toggleBtn = document.getElementById("toggle-availability-btn");
  if (!toggleBtn) return;

  toggleBtn.addEventListener("click", async () => {
    const nextAvailable = !state.isAvailable;
    const nextText = nextAvailable ? "Available" : "Offline";

    try {
      await updateDoc(doc(db, "users", state.user.uid), {
        availability: nextText,
        updatedAt: serverTimestamp()
      });

      state.isAvailable = nextAvailable;
      document.getElementById("availability-dot").classList.toggle("is-offline", !nextAvailable);
      document.getElementById("availability-label").textContent = nextAvailable ? "Available for Pickups" : "Currently Offline";
      document.getElementById("profile-availability-text").textContent = nextAvailable ? "Available for Pickups" : "Offline (Paused)";
      toggleBtn.textContent = nextAvailable ? "Switch to Offline" : "Go Available";
      showToast(`Availability updated to ${nextText}.`);
    } catch (error) {
      showToast(`Failed to update availability: ${error.message}`);
    }
  });
}

function initSidebarNavigation() {
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");
  const openBtn = document.getElementById("menu-toggle-btn");
  const closeBtn = document.getElementById("sidebar-close-btn");
  const navLinks = document.querySelectorAll("[data-nav-link]");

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
      closeSidebar();
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeSidebar();
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  setupLogoutButton();
  initSidebarNavigation();
  initTaskInteractions();
  initAvailabilityToggle();

  try {
    const { user, profile } = await requireAuth("Volunteer");
    state.user = user;
    state.profile = profile;
    populateProfileUI(profile);
    await loadVolunteerData();
  } catch (error) {
    if (error && error.message !== "Unauthenticated" && error.message !== "Unauthorized role") {
      showToast(`Unable to load volunteer dashboard: ${error.message}`);
    }
  }
});
