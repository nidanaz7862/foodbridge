/**
 * Food Rescue — Donor Dashboard (Firebase Auth & Firestore Integration)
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
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const state = {
  user: null,
  profile: null,
  donationFilter: "All",
  requestFilter: "Pending",
  donations: [],
  requests: []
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

function getStatusPillClass(status) {
  if (status === "Available" || status === "Accepted" || status === "Completed") return "done";
  if (status === "Reserved" || status === "Pending") return "pending";
  if (status === "Picked Up") return "transit";
  if (status === "Rejected") return "rejected";
  return "pending";
}

function populateProfileUI(profile) {
  const name = profile.fullName || "Donor Partner";
  const initials = getInitials(name);

  const sidebarName = document.querySelector(".sidebar-user-name");
  const sidebarRole = document.querySelector(".sidebar-user-role");
  const sidebarAvatar = document.querySelector(".user-avatar-sm");
  const demoPill = document.querySelector(".demo-pill");

  if (sidebarName) sidebarName.textContent = name;
  if (sidebarRole) sidebarRole.textContent = "Verified Donor";
  if (sidebarAvatar) sidebarAvatar.textContent = initials;
  if (demoPill) demoPill.textContent = "Connected to Firebase";

  const profileAvatar = document.querySelector(".profile-avatar");
  const profileName = document.querySelector(".profile-name");
  const profileDetails = document.querySelector(".profile-details-grid");
  const profileNote = document.querySelector(".profile-note");

  if (profileAvatar) profileAvatar.textContent = initials;
  if (profileName) profileName.textContent = name;
  if (profileNote) {
    profileNote.textContent = "Your profile and donations are synced with Cloud Firestore.";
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
        <span class="profile-field-value">${escapeHtml(profile.role || "Donor")}</span>
      </div>
      <div class="profile-field">
        <span class="profile-field-label">Account Status</span>
        <span class="profile-field-value">${escapeHtml(profile.status || "Active")}</span>
      </div>
      <div class="profile-field">
        <span class="profile-field-label">Member Since</span>
        <span class="profile-field-value">${escapeHtml(formatTimestamp(profile.createdAt))}</span>
      </div>
    `;
  }
}

async function loadDonorData() {
  const donationsQ = query(
    collection(db, "foodDonations"),
    where("donorUid", "==", state.user.uid)
  );
  const requestsQ = query(
    collection(db, "foodRequests"),
    where("donorUid", "==", state.user.uid)
  );

  const [donSnap, reqSnap] = await Promise.all([
    getDocs(donationsQ),
    getDocs(requestsQ)
  ]);

  state.donations = donSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  state.requests = reqSnap.docs.map((r) => ({ id: r.id, ...r.data() }));

  renderAll();
}

function updateStats() {
  const activeDonations = state.donations.filter((d) => d.status !== "Completed");
  const completedDonations = state.donations.filter((d) => d.status === "Completed");
  const totalDonations = state.donations.length;
  const pendingRequestsCount = state.requests.filter((r) => r.status === "Pending").length;

  const totalMealsDonated = state.donations
    .filter((d) => d.status === "Picked Up" || d.status === "Completed")
    .reduce((sum, d) => sum + (Number(d.mealsCount) || 0), 0);

  document.getElementById("stat-total").textContent = String(totalDonations);
  document.getElementById("stat-active").textContent = String(activeDonations.length);
  document.getElementById("stat-meals").textContent = totalMealsDonated.toLocaleString();
  document.getElementById("stat-completed").textContent = String(completedDonations.length);

  document.getElementById("nav-donations-count").textContent = String(activeDonations.length);
  document.getElementById("nav-requests-count").textContent = String(pendingRequestsCount);
}

function renderDonations() {
  const grid = document.getElementById("my-donations-grid");
  if (!grid) return;

  const activeList = state.donations.filter((d) => d.status !== "Completed");
  const filtered = state.donationFilter === "All"
    ? activeList
    : activeList.filter((d) => d.status === state.donationFilter);

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="empty-state">
        <h3>No donations found</h3>
        <p>Click <strong>+ Donate Food</strong> to post a new surplus food listing to Firestore.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered
    .map((item) => `
      <article class="task-card">
        <div class="task-card-top">
          <span class="task-category">${escapeHtml(item.category || "Food")}</span>
          <span class="status-pill ${getStatusPillClass(item.status)}">${escapeHtml(item.status)}</span>
        </div>

        <div>
          <h3 class="task-title">${escapeHtml(item.foodName)}</h3>
          <p class="task-donor">${escapeHtml(item.description || "Fresh surplus food donation")}</p>
        </div>

        <dl class="task-meta">
          <div class="task-meta-row">
            <dt>Quantity</dt>
            <dd>${escapeHtml(item.quantity)}</dd>
          </div>
          <div class="task-meta-row">
            <dt>Preparation Date</dt>
            <dd>${escapeHtml(item.preparationDate || formatTimestamp(item.createdAt))}</dd>
          </div>
          <div class="task-meta-row">
            <dt>Expiry Time</dt>
            <dd>${escapeHtml(item.expiryTime || "N/A")}</dd>
          </div>
          <div class="task-meta-row">
            <dt>Pickup Location</dt>
            <dd>${escapeHtml(item.pickupLocation)}</dd>
          </div>
        </dl>

        <div class="task-actions">
          <button type="button" class="btn btn-outline btn-block" data-view-donation="${escapeHtml(item.id)}">
            View Details
          </button>
        </div>
      </article>
    `)
    .join("");
}

function renderRequests() {
  const grid = document.getElementById("food-requests-grid");
  if (!grid) return;

  const filtered = state.requestFilter === "All"
    ? state.requests
    : state.requests.filter((r) => r.status === state.requestFilter);

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="empty-state">
        <h3>No ${state.requestFilter === "All" ? "" : escapeHtml(state.requestFilter.toLowerCase()) + " "}food requests</h3>
        <p>Incoming requests from community receivers will appear here.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered
    .map((req) => {
      const isPending = req.status === "Pending";
      const actionHtml = isPending
        ? `
          <div class="action-row">
            <button type="button" class="btn btn-primary" data-accept-request="${escapeHtml(req.id)}">
              Accept
            </button>
            <button type="button" class="btn btn-danger-outline" data-reject-request="${escapeHtml(req.id)}">
              Reject
            </button>
          </div>
        `
        : `
          <span class="status-pill ${getStatusPillClass(req.status)}">
            Request ${escapeHtml(req.status)}
          </span>
        `;

      return `
        <article class="task-card">
          <div class="task-card-top">
            <span class="task-category">Receiver Request</span>
            <span class="status-pill ${getStatusPillClass(req.status)}">${escapeHtml(req.status)}</span>
          </div>

          <div>
            <h3 class="task-title">${escapeHtml(req.receiverName || "Community Receiver")}</h3>
            <p class="task-donor">Requested: ${escapeHtml(req.foodName)}</p>
          </div>

          <dl class="task-meta">
            <div class="task-meta-row">
              <dt>Requested Quantity</dt>
              <dd>${escapeHtml(req.requestedQuantity)}</dd>
            </div>
            <div class="task-meta-row">
              <dt>Request Date</dt>
              <dd>${escapeHtml(formatTimestamp(req.createdAt))}</dd>
            </div>
          </dl>

          <div class="task-actions">
            ${actionHtml}
          </div>
        </article>
      `;
    })
    .join("");
}

function renderHistory() {
  const tbody = document.getElementById("donation-history-body");
  if (!tbody) return;

  const completed = state.donations.filter((d) => d.status === "Completed");
  if (completed.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6">No completed donations recorded yet.</td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = completed
    .map((item) => {
      const acceptedReq = state.requests.find((r) => r.donationId === item.id && r.status === "Accepted");
      const receiverName = acceptedReq ? acceptedReq.receiverName : "Community Partner";
      return `
        <tr>
          <td><strong>${escapeHtml(item.foodName)}</strong></td>
          <td>${escapeHtml(item.category || "Food")}</td>
          <td>${escapeHtml(item.quantity)}</td>
          <td>${escapeHtml(receiverName)}</td>
          <td>${escapeHtml(formatTimestamp(item.updatedAt || item.createdAt))}</td>
          <td><span class="status-pill done">Completed</span></td>
        </tr>
      `;
    })
    .join("");
}

function renderAll() {
  updateStats();
  renderDonations();
  renderRequests();
  renderHistory();
}

function closeModal() {
  const modal = document.getElementById("details-modal");
  if (modal) modal.classList.remove("is-open");
}

function openPostDonationModal() {
  const modal = document.getElementById("details-modal");
  const titleEl = document.getElementById("modal-food-title");
  const bodyEl = document.getElementById("modal-body");
  const footerEl = document.getElementById("modal-footer");

  titleEl.textContent = "Post New Food Donation";
  bodyEl.innerHTML = `
    <form id="post-donation-form" class="dash-form">
      <div class="dash-field">
        <label for="don-food-name" class="dash-label">Food Name</label>
        <input type="text" id="don-food-name" class="dash-input" placeholder="e.g., Fresh Organic Produce Box" required>
      </div>
      <div class="dash-form-grid">
        <div class="dash-field">
          <label for="don-category" class="dash-label">Category</label>
          <select id="don-category" class="dash-select" required>
            <option value="Fresh Produce">Fresh Produce</option>
            <option value="Prepared Meals">Prepared Meals</option>
            <option value="Bakery">Bakery</option>
            <option value="Groceries">Groceries</option>
          </select>
        </div>
        <div class="dash-field">
          <label for="don-quantity" class="dash-label">Quantity</label>
          <input type="text" id="don-quantity" class="dash-input" placeholder="e.g., 20 kg" required>
        </div>
        <div class="dash-field">
          <label for="don-meals" class="dash-label">Estimated Meals</label>
          <input type="number" id="don-meals" class="dash-input" min="1" value="25" required>
        </div>
        <div class="dash-field">
          <label for="don-expiry" class="dash-label">Expiry Date / Time</label>
          <input type="text" id="don-expiry" class="dash-input" placeholder="e.g., Today, 8:00 PM" required>
        </div>
      </div>
      <div class="dash-field">
        <label for="don-location" class="dash-label">Pickup Location</label>
        <input type="text" id="don-location" class="dash-input" placeholder="e.g., 142 Market Street, Downtown" required>
      </div>
      <div class="dash-field">
        <label for="don-description" class="dash-label">Description</label>
        <textarea id="don-description" class="dash-textarea" placeholder="Storage notes, packaging details, or dietary info..."></textarea>
      </div>
    </form>
  `;

  footerEl.innerHTML = `
    <button type="button" class="btn btn-outline" data-close-modal>Cancel</button>
    <button type="submit" form="post-donation-form" class="btn btn-primary" id="submit-donation-btn">Publish Donation</button>
  `;

  const form = document.getElementById("post-donation-form");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitBtn = document.getElementById("submit-donation-btn");
    const foodName = document.getElementById("don-food-name").value.trim();
    const category = document.getElementById("don-category").value;
    const quantity = document.getElementById("don-quantity").value.trim();
    const mealsCount = Number(document.getElementById("don-meals").value) || 1;
    const expiryTime = document.getElementById("don-expiry").value.trim();
    const pickupLocation = document.getElementById("don-location").value.trim();
    const description = document.getElementById("don-description").value.trim();

    if (!foodName || !quantity || !expiryTime || !pickupLocation) {
      showToast("Please fill in all required donation fields.");
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "Publishing...";

    try {
      await addDoc(collection(db, "foodDonations"), {
        donorUid: state.user.uid,
        donorName: state.profile.fullName || "Donor",
        donorContact: state.profile.phone || state.profile.email || "",
        foodName,
        category,
        quantity,
        mealsCount,
        preparationDate: new Date().toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" }),
        expiryTime,
        pickupLocation,
        description,
        status: "Available",
        createdAt: serverTimestamp()
      });

      closeModal();
      await loadDonorData();
      showToast(`Published "${foodName}" to Firestore!`);
    } catch (error) {
      showToast(`Failed to post donation: ${error.message}`);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Publish Donation";
    }
  });

  modal.classList.add("is-open");
}

function openDonationModal(donationId) {
  const donation = state.donations.find((d) => d.id === donationId);
  if (!donation) return;

  const modal = document.getElementById("details-modal");
  const titleEl = document.getElementById("modal-food-title");
  const bodyEl = document.getElementById("modal-body");
  const footerEl = document.getElementById("modal-footer");

  titleEl.textContent = donation.foodName;
  bodyEl.innerHTML = `
    <div class="status-badges">
      <span class="task-category">${escapeHtml(donation.category || "Food")}</span>
      <span class="status-pill ${getStatusPillClass(donation.status)}">${escapeHtml(donation.status)}</span>
    </div>
    <p class="modal-notes">${escapeHtml(donation.description || "No description provided.")}</p>
    <dl class="task-meta">
      <div class="task-meta-row"><dt>Quantity</dt><dd>${escapeHtml(donation.quantity)}</dd></div>
      <div class="task-meta-row"><dt>Preparation Date</dt><dd>${escapeHtml(donation.preparationDate || formatTimestamp(donation.createdAt))}</dd></div>
      <div class="task-meta-row"><dt>Expiry Time</dt><dd>${escapeHtml(donation.expiryTime || "N/A")}</dd></div>
      <div class="task-meta-row"><dt>Pickup Location</dt><dd>${escapeHtml(donation.pickupLocation)}</dd></div>
    </dl>
  `;

  let nextButton = "";
  if (donation.status === "Available") {
    nextButton = `<button type="button" class="btn btn-primary" data-set-donation-status="Reserved" data-donation-id="${escapeHtml(donation.id)}">Mark as Reserved</button>`;
  } else if (donation.status === "Reserved") {
    nextButton = `<button type="button" class="btn btn-primary" data-set-donation-status="Picked Up" data-donation-id="${escapeHtml(donation.id)}">Mark as Picked Up</button>`;
  } else if (donation.status === "Picked Up") {
    nextButton = `<button type="button" class="btn btn-primary" data-set-donation-status="Completed" data-donation-id="${escapeHtml(donation.id)}">Mark Completed</button>`;
  }

  footerEl.innerHTML = `
    <button type="button" class="btn btn-danger-outline" data-delete-donation="${escapeHtml(donation.id)}">Delete</button>
    <button type="button" class="btn btn-outline" data-close-modal>Close</button>
    ${nextButton}
  `;

  modal.classList.add("is-open");
}

async function handleRequestAction(requestId, nextStatus) {
  const req = state.requests.find((r) => r.id === requestId);
  if (!req || req.status !== "Pending") return;

  try {
    await updateDoc(doc(db, "foodRequests", requestId), {
      status: nextStatus,
      updatedAt: serverTimestamp()
    });

    if (nextStatus === "Accepted" && req.donationId) {
      await updateDoc(doc(db, "foodDonations", req.donationId), {
        status: "Reserved",
        updatedAt: serverTimestamp()
      });
    }

    if (nextStatus === "Accepted" && req.fulfillment === "Volunteer Delivery") {
      const assignmentRef = doc(db, "volunteerAssignments", requestId);
      const existingAssignment = await getDoc(assignmentRef);

      if (!existingAssignment.exists()) {
        const linkedDonation = state.donations.find((d) => d.id === req.donationId);
        await setDoc(assignmentRef, {
          donationId: req.donationId || "",
          requestId,
          donorUid: state.user.uid,
          receiverUid: req.receiverUid || "",
          volunteerUid: null,
          status: "Available",
          createdAt: serverTimestamp(),
          foodName: req.foodName || (linkedDonation ? linkedDonation.foodName : "Food Donation"),
          category: linkedDonation ? linkedDonation.category || "Food Rescue" : "Food Rescue",
          quantity: req.requestedQuantity || (linkedDonation ? linkedDonation.quantity : ""),
          mealsCount: Number(req.mealsCount || (linkedDonation ? linkedDonation.mealsCount : 1)) || 1,
          donorName: state.profile.fullName || (linkedDonation ? linkedDonation.donorName : "Donor"),
          pickupLocation: linkedDonation ? linkedDonation.pickupLocation : "Donor Location",
          deliveryLocation: req.receiverName || "Receiver Location",
          pickupDateTime: linkedDonation && linkedDonation.expiryTime ? `Before ${linkedDonation.expiryTime}` : "As scheduled"
        });
      }
    }

    await createNotification({
      userId: req.receiverUid,
      title: nextStatus === "Accepted" ? "Request Approved" : "Request Rejected",
      message: nextStatus === "Accepted"
        ? `Your request for ${req.foodName} was approved by ${state.profile.fullName || "the donor"}.`
        : `Your request for ${req.foodName} was declined.`,
      type: nextStatus === "Accepted" ? "approved" : "rejected"
    });

    await loadDonorData();
    showToast(`Request ${nextStatus.toLowerCase()} successfully.`);
  } catch (error) {
    showToast(`Error updating request: ${error.message}`);
  }
}

function initInteractions() {
  document.querySelectorAll('a[href="donate-food.html"]').forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      openPostDonationModal();
    });
  });

  const donationsGrid = document.getElementById("my-donations-grid");
  if (donationsGrid) {
    donationsGrid.addEventListener("click", (event) => {
      const viewBtn = event.target.closest("[data-view-donation]");
      if (viewBtn) openDonationModal(viewBtn.getAttribute("data-view-donation"));
    });
  }

  const requestsGrid = document.getElementById("food-requests-grid");
  if (requestsGrid) {
    requestsGrid.addEventListener("click", (event) => {
      const acceptBtn = event.target.closest("[data-accept-request]");
      if (acceptBtn) {
        handleRequestAction(acceptBtn.getAttribute("data-accept-request"), "Accepted");
        return;
      }
      const rejectBtn = event.target.closest("[data-reject-request]");
      if (rejectBtn) {
        handleRequestAction(rejectBtn.getAttribute("data-reject-request"), "Rejected");
      }
    });
  }

  document.querySelectorAll("[data-donation-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-donation-filter]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.donationFilter = btn.getAttribute("data-donation-filter") || "All";
      renderDonations();
    });
  });

  document.querySelectorAll("[data-request-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-request-filter]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.requestFilter = btn.getAttribute("data-request-filter") || "Pending";
      renderRequests();
    });
  });

  const modal = document.getElementById("details-modal");
  const closeBtn = document.getElementById("modal-close-btn");
  if (closeBtn) closeBtn.addEventListener("click", closeModal);
  if (modal) {
    modal.addEventListener("click", async (event) => {
      if (event.target === modal || event.target.closest("[data-close-modal]")) {
        closeModal();
        return;
      }

      const statusBtn = event.target.closest("[data-set-donation-status]");
      if (statusBtn) {
        const id = statusBtn.getAttribute("data-donation-id");
        const nextStatus = statusBtn.getAttribute("data-set-donation-status");
        try {
          await updateDoc(doc(db, "foodDonations", id), {
            status: nextStatus,
            updatedAt: serverTimestamp()
          });
          closeModal();
          await loadDonorData();
          showToast(`Donation status updated to ${nextStatus}.`);
        } catch (error) {
          showToast(`Error updating donation: ${error.message}`);
        }
        return;
      }

      const deleteBtn = event.target.closest("[data-delete-donation]");
      if (deleteBtn) {
        const id = deleteBtn.getAttribute("data-delete-donation");
        try {
          await deleteDoc(doc(db, "foodDonations", id));
          closeModal();
          await loadDonorData();
          showToast("Donation deleted.");
        } catch (error) {
          showToast(`Error deleting donation: ${error.message}`);
        }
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
    if (event.key === "Escape") {
      closeSidebar();
      closeModal();
    }
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  setupLogoutButton();
  initSidebarNavigation();
  initInteractions();

  try {
    const { user, profile } = await requireAuth("Donor");
    state.user = user;
    state.profile = profile;
    populateProfileUI(profile);
    await loadDonorData();
  } catch (error) {
    if (error && error.message !== "Unauthenticated" && error.message !== "Unauthorized role") {
      showToast(`Unable to load donor dashboard: ${error.message}`);
    }
  }
});
