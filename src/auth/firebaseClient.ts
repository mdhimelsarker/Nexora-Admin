import { getApp, getApps, initializeApp, type FirebaseOptions } from 'firebase/app'
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check'
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions'

const EXPECTED_FIREBASE_PROJECT_ID = 'attendflow-himel'

export interface FirebaseServices {
  auth: Auth
  firestore: Firestore
  functions: Functions
}

let services: FirebaseServices | undefined
let authEmulatorConnected = false
let firestoreEmulatorConnected = false
let functionsEmulatorConnected = false
let appCheckInitialized = false

function requiredConfig(): FirebaseOptions {
  const storageBucket = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim()
  const messagingSenderId = import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim()
  const config: FirebaseOptions = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim(),
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim(),
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim(),
    appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim(),
    ...(storageBucket ? { storageBucket } : {}),
    ...(messagingSenderId ? { messagingSenderId } : {}),
  }
  const missing = Object.entries(config)
    .filter(([, value]) => typeof value !== 'string' || value.length === 0)
    .map(([key]) => key)

  if (missing.length > 0) {
    throw new Error(`Firebase configuration is incomplete. Set: ${missing.join(', ')}.`)
  }
  if (config.projectId !== EXPECTED_FIREBASE_PROJECT_ID) {
    throw new Error(`Firebase project mismatch. Expected ${EXPECTED_FIREBASE_PROJECT_ID}.`)
  }

  return config
}

function emulatorUrl(value: string): string {
  return value.startsWith('http://') || value.startsWith('https://') ? value : `http://${value}`
}

export function getFirebaseServices(): FirebaseServices {
  if (services) return services

  const app = getApps().some((candidate) => candidate.name === 'nexora-admin')
    ? getApp('nexora-admin')
    : initializeApp(requiredConfig(), 'nexora-admin')
  const auth = getAuth(app)
  const firestore = getFirestore(app)
  const functions = getFunctions(app)

  const appCheckSiteKey = import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY?.trim()
  if (appCheckSiteKey && !appCheckInitialized) {
    if (import.meta.env.DEV) {
      const debugToken = import.meta.env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN?.trim()
      if (debugToken) {
        (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean | string }).FIREBASE_APPCHECK_DEBUG_TOKEN =
          debugToken === 'true' ? true : debugToken
      }
    }
    initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    })
    appCheckInitialized = true
  }

  const authEmulator = import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST?.trim()
  if (import.meta.env.DEV && authEmulator && !authEmulatorConnected) {
    connectAuthEmulator(auth, emulatorUrl(authEmulator), { disableWarnings: true })
    authEmulatorConnected = true
  }

  const firestoreEmulator = import.meta.env.VITE_FIREBASE_FIRESTORE_EMULATOR_HOST?.trim()
  if (import.meta.env.DEV && firestoreEmulator && !firestoreEmulatorConnected) {
    const [host, portText] = firestoreEmulator.split(':')
    const port = Number(portText)
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('VITE_FIREBASE_FIRESTORE_EMULATOR_HOST must use host:port format.')
    }
    connectFirestoreEmulator(firestore, host, port)
    firestoreEmulatorConnected = true
  }

  const functionsEmulator = import.meta.env.VITE_FIREBASE_FUNCTIONS_EMULATOR_HOST?.trim()
  if (import.meta.env.DEV && functionsEmulator && !functionsEmulatorConnected) {
    const [host, portText] = functionsEmulator.split(':')
    const port = Number(portText)
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('VITE_FIREBASE_FUNCTIONS_EMULATOR_HOST must use host:port format.')
    }
    connectFunctionsEmulator(functions, host, port)
    functionsEmulatorConnected = true
  }

  services = { auth, firestore, functions }
  return services
}
