import { existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applicationDefault, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore, Timestamp, type DocumentData } from 'firebase-admin/firestore'
import { validateMembership } from './authorization.js'
import type { AuditAction } from './operations.js'
import { isAdminRole, type AdminRole } from './types.js'

const PROJECT_ID = 'attendflow-himel'
const WORKSPACE_ID = 'nexora_main'
const WORKSPACE_NAME = 'NEXORA TECHNOLOGIES'
const TARGET_UID = 'hOsG1Be1lphUmhjKAarwExUkHDs2'
const SUPER_ADMIN_ROLE: AdminRole = 'super_admin'
const REASON = 'Initial trusted Super Admin provisioning for viva demonstration'

function argumentValue(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index < 0 ? undefined : process.argv[index + 1]
}

function credentialFileOutsideProject(): string {
  const credentialPath = process.env.GOOGLE_APPLICATION_CREDENTIALS
  if (!credentialPath || !isAbsolute(credentialPath) || !existsSync(credentialPath)) {
    throw new Error('Set GOOGLE_APPLICATION_CREDENTIALS to an existing absolute credential-file path outside the project.')
  }

  const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
  const relativePath = relative(projectRoot, resolve(credentialPath))
  if (relativePath === '' || (!relativePath.startsWith('..') && !isAbsolute(relativePath))) {
    throw new Error('Admin SDK credentials must be stored outside the project.')
  }
  return credentialPath
}

function hasValidTimestamps(data: DocumentData): boolean {
  return data.createdAt instanceof Timestamp
    && data.updatedAt instanceof Timestamp
    && Number.isFinite(data.createdAt.toMillis())
    && Number.isFinite(data.updatedAt.toMillis())
}

function validateWorkspace(data: DocumentData): void {
  if (
    data.workspaceId !== WORKSPACE_ID
    || typeof data.name !== 'string'
    || !data.name.trim()
    || data.status !== 'active'
    || !hasValidTimestamps(data)
  ) {
    throw new Error('Existing workspace is not a valid active nexora_main registry record; no changes made.')
  }
}

async function main(): Promise<void> {
  const actorUid = argumentValue('--actor-uid')
  const apply = process.argv.includes('--apply')
  if (!actorUid || actorUid.includes('/')) {
    throw new Error('Supply the trusted operator Firebase UID with --actor-uid.')
  }
  if (process.argv.includes('--dry-run') && apply) {
    throw new Error('Choose either --dry-run or --apply, not both.')
  }
  credentialFileOutsideProject()
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error('Emulator environment detected; refusing to run this production provisioning script.')
  }

  const app = initializeApp({
    credential: applicationDefault(),
    projectId: PROJECT_ID,
  })
  if (app.options.projectId !== PROJECT_ID) {
    throw new Error('Firebase project mismatch; no changes made.')
  }

  const auth = getAuth(app)
  const db = getFirestore(app)
  const [targetUser, actorUser] = await Promise.all([
    auth.getUser(TARGET_UID),
    auth.getUser(actorUid),
  ])
  if (targetUser.disabled) throw new Error('Target Firebase Auth user is disabled.')
  if (!targetUser.email) throw new Error('Target Firebase Auth user has no email address.')
  if (!targetUser.emailVerified) throw new Error('Target Firebase Auth email is not verified.')
  if (actorUser.disabled) {
    throw new Error('Trusted operator Firebase Auth account is disabled.')
  }

  const workspaceRef = db.doc(`workspaces/${WORKSPACE_ID}`)
  const membershipRef = db.doc(`admin_memberships/${TARGET_UID}`)
  const auditRef = db.collection('audit_logs').doc(randomUUID())
  const expectedMembership = {
    uid: TARGET_UID,
    email: targetUser.email,
    displayName: targetUser.displayName?.trim() ?? '',
    photoURL: targetUser.photoURL ?? null,
    workspaceId: WORKSPACE_ID,
    role: SUPER_ADMIN_ROLE,
    status: 'active',
  }
  if (!isAdminRole(expectedMembership.role)) {
    throw new Error('Configured Super Admin role is unsupported.')
  }

  const result = await db.runTransaction(async (transaction) => {
    const [workspaceSnapshot, membershipSnapshot] = await Promise.all([
      transaction.get(workspaceRef),
      transaction.get(membershipRef),
    ])

    if (workspaceSnapshot.exists) validateWorkspace(workspaceSnapshot.data()!)
    if (membershipSnapshot.exists) {
      if (!workspaceSnapshot.exists) {
        throw new Error('Membership exists but workspace is missing; manual review is required. No changes made.')
      }
      const currentMembership = membershipSnapshot.data()!
      if (
        !validateMembership(TARGET_UID, membershipSnapshot.id, currentMembership, workspaceSnapshot.data())
        || currentMembership.role !== SUPER_ADMIN_ROLE
        || !hasValidTimestamps(currentMembership)
      ) {
        throw new Error('Existing membership is not a valid active Super Admin record; no changes made.')
      }
      return 'already-provisioned'
    }

    const workspaceForValidation = workspaceSnapshot.exists
      ? workspaceSnapshot.data()
      : {
          workspaceId: WORKSPACE_ID,
          name: WORKSPACE_NAME,
          status: 'active',
        }
    if (!validateMembership(TARGET_UID, TARGET_UID, expectedMembership, workspaceForValidation)) {
      throw new Error('Prepared membership failed backend authorization validation.')
    }
    if (!apply) return workspaceSnapshot.exists ? 'would-create-membership' : 'would-create-workspace-and-membership'

    if (!workspaceSnapshot.exists) {
      transaction.create(workspaceRef, {
        workspaceId: WORKSPACE_ID,
        name: WORKSPACE_NAME,
        status: 'active',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      })
    }
    transaction.create(membershipRef, {
      ...expectedMembership,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })
    const action: AuditAction = 'admin_membership.provisioned'
    transaction.create(auditRef, {
      actorUid,
      action,
      entityType: 'admin_membership',
      entityId: TARGET_UID,
      previousState: null,
      newState: {
        uid: TARGET_UID,
        workspaceId: WORKSPACE_ID,
        role: SUPER_ADMIN_ROLE,
        status: 'active',
      },
      reason: REASON,
      timestamp: FieldValue.serverTimestamp(),
    })
    return 'created'
  })

  if (result === 'created') {
    const [workspace, membership] = await Promise.all([workspaceRef.get(), membershipRef.get()])
    const workspaceData = workspace.data()
    const membershipData = membership.data()
    if (
      !workspaceData
      || !membershipData
      || !validateMembership(TARGET_UID, membership.id, membershipData, workspaceData)
      || membershipData.role !== SUPER_ADMIN_ROLE
      || !hasValidTimestamps(workspaceData)
      || !hasValidTimestamps(membershipData)
    ) {
      throw new Error('Provisioning committed, but post-write verification failed; inspect the two target documents.')
    }
  }

  console.log(result === 'already-provisioned'
    ? 'Workspace and Super Admin membership are already valid; no writes made.'
    : result === 'created'
      ? 'Workspace and Super Admin membership created and verified.'
      : `Dry run: ${result}. No writes made.`)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Trusted provisioning failed.')
  process.exitCode = 1
})
