import { createContext, createElement, useContext, type ReactNode } from 'react'
import type { DemoData } from '../types'
import type { DataMode } from './repositories/models'
import type { Repositories } from './repositories/contracts'

export interface DataStoreValue {
  data: DemoData
  mode: DataMode
  repositories: Repositories
}

export const DataStore = createContext<DataStoreValue | null>(null)

export function DataProvider({ value, children }: { value: DataStoreValue; children: ReactNode }) {
  return createElement(DataStore.Provider, { value }, children)
}

export function useDemoStore() {
  const context = useContext(DataStore)
  if (!context) throw new Error('useDemoStore must be used inside a data provider')
  return context
}
