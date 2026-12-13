import { useCallback, useEffect, useState } from 'react'
import type { RepositoryResult } from '../../data/repositories/contracts'

export function useFirebaseQuery<T>(fetcher: () => Promise<RepositoryResult<T>>) {
  const [state, setState] = useState<{
    data: T | null
    error: string | null
    settledFetcher: (() => Promise<RepositoryResult<T>>) | null
    settledSeq: number
  }>({
    data: null,
    error: null,
    settledFetcher: null,
    settledSeq: -1,
  })
  const [seq, setSeq] = useState(0)

  useEffect(() => {
    let active = true
    const currentSeq = seq
    void fetcher().then((result) => {
      if (!active) return
      if (result.ok) {
        setState({
          data: result.value,
          error: null,
          settledFetcher: fetcher,
          settledSeq: currentSeq,
        })
      } else {
        setState({
          data: null,
          error: result.error.message,
          settledFetcher: fetcher,
          settledSeq: currentSeq,
        })
      }
    })
    return () => { active = false }
  }, [fetcher, seq])

  const loading = state.settledFetcher !== fetcher || state.settledSeq !== seq
  const reload = useCallback(() => {
    setSeq((n) => n + 1)
  }, [])

  return {
    data: state.data,
    error: loading ? null : state.error,
    loading,
    reload,
  }
}
