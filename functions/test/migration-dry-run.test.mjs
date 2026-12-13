import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeMigrationDryRun } from '../lib/migration-dry-run.js'

test('dry-run migration analyzer never auto-assigns ownership and detects legacy schemas, duplicates, and orphans', () => {
  const report = analyzeMigrationDryRun({
    users: [
      {
        id: 'u-legacy',
        data: {
          uid: 'u-legacy',
          employeeId: 'D123',
          name: 'Legacy User',
          department: 'IT',
          role: 'employee',
          active: true,
          isFaceRegistered: true,
          faceFeatureVector: [0.1, 0.2],
        },
      },
      {
        id: 'u-dup-1',
        data: {
          uid: 'u-dup-1',
          employeeId: 'DUP-1',
          name: 'Dup One',
          role: 'employee',
        },
      },
      {
        id: 'u-dup-2',
        data: {
          uid: 'u-dup-2',
          employeeId: 'DUP-1',
          name: 'Dup Two',
          role: 'admin',
        },
      },
      {
        id: 'u-scoped',
        data: {
          uid: 'u-scoped',
          employeeId: 'NX-100',
          name: 'Scoped User',
          workspaceId: 'nexora_main',
          departmentId: 'dept-it',
          role: 'employee',
          isActive: true,
        },
      },
    ],
    attendance: [
      {
        id: 'att-1',
        data: {
          attendanceId: 'att-1',
          uid: 'u-legacy',
          date: '2026-12-13',
          status: 'Half-Day',
          late: false,
          earlyDeparture: true,
        },
      },
      {
        id: 'att-orphan',
        data: {
          attendanceId: 'att-orphan',
          uid: 'missing-user',
          date: '2026-12-13',
          status: 'Present',
        },
      },
    ],
    leaves: [
      {
        id: 'leave-1',
        data: {
          leaveId: 'leave-1',
          uid: 'u-legacy',
          leaveType: 'Sick',
          status: 'Pending',
        },
      },
    ],
    leave_balances: [
      {
        id: 'u-legacy',
        data: {
          uid: 'wrong-uid',
          annualTotal: 15,
          annualUsed: 0,
        },
      },
    ],
    field_work: [
      {
        id: 'fw-old',
        data: {
          fieldWorkId: 'fw-old',
          uid: 'u-legacy',
          taskDescription: 'work',
          status: 'Active',
          startTime: '2026-12-05 20:22:53',
        },
      },
    ],
    user_locations: [
      {
        id: 'u-legacy',
        data: {
          uid: 'u-legacy',
          mock: false,
        },
      },
    ],
    geofence_events: [
      {
        id: 'geo-1',
        data: {
          eventId: 'geo-1',
          uid: 'u-legacy',
          workspaceId: 'other_tenant',
        },
      },
    ],
    face_verification_logs: [
      {
        id: 'log-1',
        data: {
          logId: 'log-1',
          uid: 'u-legacy',
        },
      },
    ],
  })

  assert.equal(report.dryRunOnly, true)
  assert.equal(report.writesPerformed, 0)
  // Without an explicit verified roster, NO legacy record is approved for backfill
  assert.equal(report.totals.verifiedReadyForBackfill, 0)
  assert.ok(report.totals.missingWorkspaceId >= 10)
  assert.ok(report.totals.unknownOwnership >= 5)
  assert.ok(report.totals.invalidReferences >= 2)
  assert.ok(report.totals.duplicateIds >= 2)

  // Verify biometric data never appears in preview output
  const serialized = JSON.stringify(report)
  assert.equal(serialized.includes('faceFeatureVector'), true) // warning label only
  assert.equal(serialized.includes('0.1'), false)
  assert.equal(serialized.includes('0.2'), false)

  // Now supply a verified roster for u-legacy ONLY
  const rosterReport = analyzeMigrationDryRun(
    {
      users: [
        {
          id: 'u-legacy',
          data: { uid: 'u-legacy', employeeId: 'D123', name: 'Legacy User', role: 'employee', active: true },
        },
        {
          id: 'u-unverified',
          data: { uid: 'u-unverified', employeeId: 'D999', name: 'Unverified', role: 'employee', active: true },
        },
      ],
      attendance: [
        { id: 'att-1', data: { attendanceId: 'att-1', uid: 'u-legacy', status: 'Present' } },
        { id: 'att-2', data: { attendanceId: 'att-2', uid: 'u-unverified', status: 'Present' } },
      ],
    },
    {
      verifiedRoster: [
        { uid: 'u-legacy', employeeId: 'D123', workspaceId: 'nexora_main', departmentId: 'dept-it' },
      ],
    },
  )

  assert.equal(rosterReport.totals.verifiedReadyForBackfill, 2)
  assert.equal(rosterReport.totals.unknownOwnership, 2)
  const att1Preview = rosterReport.preview.find((item) => item.documentId === 'att-1')
  const att2Preview = rosterReport.preview.find((item) => item.documentId === 'att-2')
  assert.equal(att1Preview?.proposedAction, 'BACKFILL_WORKSPACE_PREVIEW')
  assert.equal(att2Preview?.proposedAction, 'QUARANTINE_FOR_REVIEW')
})
