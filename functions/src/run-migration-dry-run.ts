import { readFileSync } from 'node:fs'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import {
  ANDROID_COLLECTIONS,
  analyzeMigrationDryRun,
  type CollectionSnapshots,
  type VerifiedRosterEntry,
} from './migration-dry-run.js'

const EXPECTED_PROJECT_ID = 'attendflow-himel'

function parseRosterFile(path: string | undefined): VerifiedRosterEntry[] {
  if (!path) return []
  const raw = JSON.parse(readFileSync(path, 'utf8')) as unknown
  if (!Array.isArray(raw)) {
    throw new Error('Verified roster file must contain a JSON array.')
  }
  return raw as VerifiedRosterEntry[]
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  if (!args.includes('--dry-run')) {
    throw new Error('This tool is dry-run only. Pass --dry-run explicitly.')
  }
  const rosterArgIndex = args.indexOf('--roster')
  const rosterPath = rosterArgIndex >= 0 ? args[rosterArgIndex + 1] : undefined
  const verifiedRoster = parseRosterFile(rosterPath)

  const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || EXPECTED_PROJECT_ID
  if (projectId !== EXPECTED_PROJECT_ID && !process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error(`Project guard refused unexpected projectId: ${projectId}`)
  }

  const app = initializeApp({ projectId }, `dry-run-audit-${Date.now()}`)
  const db = getFirestore(app)
  const snapshots: CollectionSnapshots = {}

  for (const collection of ANDROID_COLLECTIONS) {
    const querySnapshot = await db.collection(collection).get()
    snapshots[collection] = querySnapshot.docs.map((doc) => ({
      id: doc.id,
      data: doc.data(),
    }))
  }

  const report = analyzeMigrationDryRun(snapshots, { verifiedRoster })
  console.log(JSON.stringify(report, null, 2))
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('run-migration-dry-run.js')) {
  main().catch((error) => {
    console.error('Migration dry-run failed:', error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
