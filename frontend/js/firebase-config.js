/**
 * Food Rescue — Firebase Configuration & Service Initialization
 * Uses Firebase JavaScript Modular SDK v12.6.0.
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyAMf9UoJoBhZp2yT-3ghPBrS3YKF0Huug0",
  authDomain: "food-rescue-8d737.firebaseapp.com",
  projectId: "food-rescue-8d737",
  storageBucket: "food-rescue-8d737.firebasestorage.app",
  messagingSenderId: "774365106724",
  appId: "1:774365106724:web:27658c21eac9eb8e99feb1",
  measurementId: "G-W3DGEBPR70"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

export { app, auth, db, storage };
