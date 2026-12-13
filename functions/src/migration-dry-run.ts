export const TARGET_WORKSPACE_ID = 'nexora_main' as const

export const ANDROID_COLLECTIONS = [
  'users',
  'attendance',
  'leaves',
  'leave_balances',
  'field_work',
  'user_locations',
  'geofence_events',
  'face_verification_logs',
] as const

export type AndroidCollectionName = (typeof ANDROID_COLLECTIONS)[number]

export type OwnershipClassification =
  | 'already_workspace_scoped'
  | 'verified_ready_for_backfill'
  | 'unknown_ownership_unresolved'
  | 'foreign_workspace_quarantined'
  | 'quarantined_invalid_reference'

export interface VerifiedRosterEntry {
  uid: string
  employeeId: string
  workspaceId: typeof TARGET_WORKSPACE_ID
  departmentId?: string
}

export interface SnapshotDocument {
  id: string
  data: Record<string, unknown>
}

export type CollectionSnapshots = Partial<Record<AndroidCollectionName, SnapshotDocument[]>>

export interface MigrationAnomaly {
  collection: AndroidCollectionName
  documentId: string
  kind:
    | 'missing_workspace_id'
    | 'foreign_workspace_id'
    | 'legacy_schema_fields'
    | 'uid_mismatch_or_missing'
    | 'orphaned_employee_reference'
    | 'duplicate_employee_id'
    | 'duplicate_logical_id'
    | 'unknown_ownership'
    | 'legacy_admin_role'
  detail: string
}

export interface MigrationPreviewRecord {
  collection: AndroidCollectionName
  documentId: string
  uid: string | null
  classification: OwnershipClassification
  proposedAction: 'NO_OP' | 'BACKFILL_WORKSPACE_PREVIEW' | 'QUARANTINE_FOR_REVIEW'
  missingWorkspaceId: boolean
  legacyFieldWarnings: string[]
}

export interface CollectionDryRunSummary {
  collection: AndroidCollectionName
  totalDocuments: number
  missingWorkspaceIdCount: number
  alreadyWorkspaceScopedCount: number
  foreignWorkspaceCount: number
  legacySchemaCount: number
  invalidReferenceCount: number
  duplicateIdCount: number
  verifiedReadyForBackfillCount: number
  unknownOwnershipCount: number
}

export interface MigrationDryRunReport {
  dryRunOnly: true
  writesPerformed: 0
  targetWorkspaceId: typeof TARGET_WORKSPACE_ID
  generatedAt: string
  totals: {
    documentsScanned: number
    missingWorkspaceId: number
    legacySchemaRecords: number
    invalidReferences: number
    duplicateIds: number
    unknownOwnership: number
    verifiedReadyForBackfill: number
  }
  collections: CollectionDryRunSummary[]
  anomalies: MigrationAnomaly[]
  preview: MigrationPreviewRecord[]
}

const LOGICAL_ID_FIELDS: Partial<Record<AndroidCollectionName, string>> = {
  attendance: 'attendanceId',
  leaves: 'leaveId',
  field_work: 'fieldWorkId',
  geofence_events: 'eventId',
  face_verification_logs: 'logId',
}

const UID_KEYED_COLLECTIONS = new Set<AndroidCollectionName>([
  'users',
  'leave_balances',
  'user_locations',
])

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function detectLegacyFieldWarnings(
  collection: AndroidCollectionName,
  data: Record<string, unknown>,
): string[] {
  const warnings: string[] = []
  if (collection === 'users') {
    if ('active' in data && !('isActive' in data)) warnings.push('uses_active_instead_of_isActive')
    if (!('active' in data) && !('isActive' in data)) warnings.push('missing_active_flag')
    if ('department' in data && !('departmentId' in data)) warnings.push('uses_department_label_without_departmentId')
    if ('faceRegistered' in data && !('isFaceRegistered' in data)) warnings.push('uses_faceRegistered_instead_of_isFaceRegistered')
    if ('faceApproved' in data && !('isFaceApproved' in data)) warnings.push('uses_faceApproved_instead_of_isFaceApproved')
    if ('faceFeatureVector' in data) warnings.push('contains_biometric_faceFeatureVector')
  } else if (collection === 'attendance') {
    if ('late' in data && !('isLate' in data)) warnings.push('uses_late_instead_of_isLate')
    if ('earlyDeparture' in data && !('isEarlyDeparture' in data)) warnings.push('uses_earlyDeparture_instead_of_isEarlyDeparture')
    if (data.status === 'Half-Day') warnings.push('uses_Half-Day_casing')
    if (!('departmentId' in data)) warnings.push('missing_departmentId')
  } else if (collection === 'leaves') {
    if (!('departmentId' in data)) warnings.push('missing_departmentId')
    if (!('createdAt' in data) || !('updatedAt' in data)) warnings.push('missing_server_timestamps')
  } else if (collection === 'field_work') {
    if (!('startTimestamp' in data)) warnings.push('missing_startTimestamp')
    if (!('taskTitle' in data)) warnings.push('missing_taskTitle')
    if ('startLat' in data && !('startLatitude' in data)) warnings.push('uses_startLat_endLat_routeCoordinates')
  } else if (collection === 'user_locations') {
    if ('mock' in data && !('isMock' in data)) warnings.push('uses_mock_instead_of_isMock')
  }
  return warnings
}

export function analyzeMigrationDryRun(
  snapshots: CollectionSnapshots,
  options: {
    verifiedRoster?: readonly VerifiedRosterEntry[]
    generatedAt?: string
  } = {},
): MigrationDryRunReport {
  const rosterByUid = new Map<string, VerifiedRosterEntry>()
  for (const entry of options.verifiedRoster ?? []) {
    if (entry.workspaceId === TARGET_WORKSPACE_ID && entry.uid.trim() && entry.employeeId.trim()) {
      rosterByUid.set(entry.uid.trim(), entry)
    }
  }

  const usersDocs = snapshots.users ?? []
  const knownUsers = new Map<string, Record<string, unknown>>()
  const employeeIdOwners = new Map<string, string[]>()

  for (const doc of usersDocs) {
    knownUsers.set(doc.id, doc.data)
    const empId = nonEmptyString(doc.data.employeeId)
    if (empId) {
      const list = employeeIdOwners.get(empId) ?? []
      list.push(doc.id)
      employeeIdOwners.set(empId, list)
    }
  }

  const duplicateEmployeeIds = new Set<string>(
    [...employeeIdOwners.entries()]
      .filter(([, owners]) => owners.length > 1)
      .map(([empId]) => empId),
  )

  const anomalies: MigrationAnomaly[] = []
  const preview: MigrationPreviewRecord[] = []
  const collections: CollectionDryRunSummary[] = []

  for (const collection of ANDROID_COLLECTIONS) {
    const docs = snapshots[collection] ?? []
    const logicalField = LOGICAL_ID_FIELDS[collection]
    const logicalOwners = new Map<string, string[]>()

    if (logicalField) {
      for (const doc of docs) {
        const logicalId = nonEmptyString(doc.data[logicalField])
        if (logicalId) {
          const owners = logicalOwners.get(logicalId) ?? []
          owners.push(doc.id)
          logicalOwners.set(logicalId, owners)
        }
      }
    }

    const summary: CollectionDryRunSummary = {
      collection,
      totalDocuments: docs.length,
      missingWorkspaceIdCount: 0,
      alreadyWorkspaceScopedCount: 0,
      foreignWorkspaceCount: 0,
      legacySchemaCount: 0,
      invalidReferenceCount: 0,
      duplicateIdCount: 0,
      verifiedReadyForBackfillCount: 0,
      unknownOwnershipCount: 0,
    }

    for (const doc of docs) {
      const data = doc.data
      const uid = nonEmptyString(data.uid)
      const workspaceId = nonEmptyString(data.workspaceId)
      const missingWorkspaceId = !('workspaceId' in data) || workspaceId === null
      const legacyFieldWarnings = detectLegacyFieldWarnings(collection, data)

      if (missingWorkspaceId) {
        summary.missingWorkspaceIdCount += 1
        anomalies.push({
          collection,
          documentId: doc.id,
          kind: 'missing_workspace_id',
          detail: 'Document has no workspaceId field.',
        })
      }

      if (legacyFieldWarnings.length > 0) {
        summary.legacySchemaCount += 1
        anomalies.push({
          collection,
          documentId: doc.id,
          kind: 'legacy_schema_fields',
          detail: legacyFieldWarnings.join(', '),
        })
      }

      let hasInvalidRef = false
      if (!uid) {
        hasInvalidRef = true
        anomalies.push({
          collection,
          documentId: doc.id,
          kind: 'uid_mismatch_or_missing',
          detail: 'Document is missing a valid uid string.',
        })
      } else if (UID_KEYED_COLLECTIONS.has(collection) && uid !== doc.id) {
        hasInvalidRef = true
        anomalies.push({
          collection,
          documentId: doc.id,
          kind: 'uid_mismatch_or_missing',
          detail: `Stored uid (${uid}) does not match document ID (${doc.id}).`,
        })
      } else if (collection !== 'users' && !knownUsers.has(uid)) {
        hasInvalidRef = true
        anomalies.push({
          collection,
          documentId: doc.id,
          kind: 'orphaned_employee_reference',
          detail: `Referenced uid (${uid}) has no matching users document.`,
        })
      }

      let hasDuplicate = false
      if (collection === 'users') {
        const empId = nonEmptyString(data.employeeId)
        if (empId && duplicateEmployeeIds.has(empId)) {
          hasDuplicate = true
          anomalies.push({
            collection,
            documentId: doc.id,
            kind: 'duplicate_employee_id',
            detail: `Duplicate employeeId (${empId}) found across multiple user documents.`,
          })
        }
        if (data.role === 'admin') {
          anomalies.push({
            collection,
            documentId: doc.id,
            kind: 'legacy_admin_role',
            detail: 'User has legacy role="admin"; requires manual admin_memberships review.',
          })
        }
      }

      if (logicalField) {
        const logicalId = nonEmptyString(data[logicalField])
        if (logicalId && (logicalOwners.get(logicalId)?.length ?? 0) > 1) {
          hasDuplicate = true
          anomalies.push({
            collection,
            documentId: doc.id,
            kind: 'duplicate_logical_id',
            detail: `Duplicate ${logicalField} (${logicalId}) across documents.`,
          })
        }
        if (logicalId && logicalId !== doc.id) {
          hasInvalidRef = true
          anomalies.push({
            collection,
            documentId: doc.id,
            kind: 'uid_mismatch_or_missing',
            detail: `${logicalField} (${logicalId}) does not match document ID (${doc.id}).`,
          })
        }
      }

      if (hasInvalidRef) summary.invalidReferenceCount += 1
      if (hasDuplicate) summary.duplicateIdCount += 1

      let classification: OwnershipClassification
      if (workspaceId && workspaceId !== TARGET_WORKSPACE_ID) {
        summary.foreignWorkspaceCount += 1
        classification = 'foreign_workspace_quarantined'
        anomalies.push({
          collection,
          documentId: doc.id,
          kind: 'foreign_workspace_id',
          detail: `Unexpected workspaceId (${workspaceId}) does not match ${TARGET_WORKSPACE_ID}.`,
        })
      } else if (hasInvalidRef || hasDuplicate) {
        classification = 'quarantined_invalid_reference'
      } else if (workspaceId === TARGET_WORKSPACE_ID) {
        summary.alreadyWorkspaceScopedCount += 1
        classification = 'already_workspace_scoped'
      } else {
        const ownerRecord = uid ? knownUsers.get(uid) : undefined
        const rosterEntry = uid ? rosterByUid.get(uid) : undefined
        const ownerEmpId = ownerRecord ? nonEmptyString(ownerRecord.employeeId) : null
        if (rosterEntry && ownerEmpId && rosterEntry.employeeId === ownerEmpId) {
          summary.verifiedReadyForBackfillCount += 1
          classification = 'verified_ready_for_backfill'
        } else {
          summary.unknownOwnershipCount += 1
          classification = 'unknown_ownership_unresolved'
          anomalies.push({
            collection,
            documentId: doc.id,
            kind: 'unknown_ownership',
            detail: 'Legacy record lacks workspaceId and has no verified roster ownership entry.',
          })
        }
      }

      preview.push({
        collection,
        documentId: doc.id,
        uid,
        classification,
        proposedAction:
          classification === 'already_workspace_scoped'
            ? 'NO_OP'
            : classification === 'verified_ready_for_backfill'
              ? 'BACKFILL_WORKSPACE_PREVIEW'
              : 'QUARANTINE_FOR_REVIEW',
        missingWorkspaceId,
        legacyFieldWarnings,
      })
    }

    collections.push(summary)
  }

  return {
    dryRunOnly: true,
    writesPerformed: 0,
    targetWorkspaceId: TARGET_WORKSPACE_ID,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    totals: {
      documentsScanned: collections.reduce((sum, item) => sum + item.totalDocuments, 0),
      missingWorkspaceId: collections.reduce((sum, item) => sum + item.missingWorkspaceIdCount, 0),
      legacySchemaRecords: collections.reduce((sum, item) => sum + item.legacySchemaCount, 0),
      invalidReferences: collections.reduce((sum, item) => sum + item.invalidReferenceCount, 0),
      duplicateIds: collections.reduce((sum, item) => sum + item.duplicateIdCount, 0),
      unknownOwnership: collections.reduce((sum, item) => sum + item.unknownOwnershipCount, 0),
      verifiedReadyForBackfill: collections.reduce((sum, item) => sum + item.verifiedReadyForBackfillCount, 0),
    },
    collections,
    anomalies,
    preview,
  }
}
