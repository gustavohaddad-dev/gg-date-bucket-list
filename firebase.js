import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js'
import { getFirestore, collection, doc, setDoc, getDoc, getDocs, deleteDoc, onSnapshot, query, where, writeBatch } from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js'
import { getAuth, GoogleAuthProvider, signInWithPopup, reauthenticateWithPopup, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js'

const firebaseConfig = {
    apiKey: "AIzaSyBGCBvX9-LIPvW4d6L1sy5USXKV-1qfWLo",
    authDomain: "gg-date-bucket-list.firebaseapp.com",
    projectId: "gg-date-bucket-list",
    storageBucket: "gg-date-bucket-list.firebasestorage.app",
    messagingSenderId: "746825407011",
    appId: "1:746825407011:web:c6829d87c353828d1eaf96"
}

const app = initializeApp(firebaseConfig)
export const db = getFirestore(app)
export const auth = getAuth(app)
export const provider = new GoogleAuthProvider()
export const driveProvider = new GoogleAuthProvider()
driveProvider.addScope('https://www.googleapis.com/auth/drive.file')

export { collection, doc, setDoc, getDoc, getDocs, deleteDoc, onSnapshot, query, where, writeBatch, signInWithPopup, onAuthStateChanged, GoogleAuthProvider, reauthenticateWithPopup, signOut }
