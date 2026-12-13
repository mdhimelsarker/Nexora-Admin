import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { seedData } from './mockData'
import type { DemoData } from '../types'
import { createDemoRepositories, type DemoCommit } from './repositories/demo'
import type { RepositoryResult } from './repositories/contracts'
import { DataProvider } from './storeContext'

const STORAGE_KEY = 'nexora-workforce-demo-v1'
const DEMO_SOURCE = 'demo' as const

function loadInitialData(): DemoData {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (!stored) return seedData
  try {
    return { ...seedData, ...JSON.parse(stored) as Partial<DemoData> }
  } catch {
    return seedData
  }
}

export function DemoStoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<DemoData>(loadInitialData)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    } catch (error) {
      console.error('Unable to persist demo data to localStorage.', error)
    }
  }, [data])

  const read = useCallback(() => data, [data])
  const commit = useCallback<DemoCommit>(async (next, result) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      setData(next)
      return { ok: true, value: result, source: DEMO_SOURCE }
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'write-failed',
          message: error instanceof Error ? error.message : 'Unable to save demo data.',
        },
        source: DEMO_SOURCE,
      } satisfies RepositoryResult<never>
    }
  }, [])
  const repositories = useMemo(() => createDemoRepositories(read, commit), [read, commit])
  const value = useMemo(() => ({ data, mode: DEMO_SOURCE, repositories }), [data, repositories])

  return <DataProvider value={value}>{children}</DataProvider>
}
