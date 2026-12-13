export const WORKSPACE_ID = 'nexora_main' as const

export type WorkspaceStatus = 'active' | 'disabled'

export interface AdminWorkspace {
  workspaceId: typeof WORKSPACE_ID
  name: string
  status: WorkspaceStatus
  createdAt: string
  updatedAt: string
}
