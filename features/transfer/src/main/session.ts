import type { FileHandle } from 'node:fs/promises'
import type { TransferDevice, TransferQueueItem, TransferText } from '@fangcun/contracts'

/** 一次快传会话的内存模型；服务停止即丢弃，不落盘。 */

export interface UploadRecord {
  readonly id: string
  readonly deviceId: string
  readonly name: string
  readonly size: number
  received: number
  readonly tempPath: string
  readonly dir: string
  readonly createdAt: number
  updatedAt: number
  status: 'receiving' | 'done' | 'cancelled' | 'failed'
  handle: FileHandle | null
  finalName?: string
}

export interface DownloadRecord {
  readonly id: string
  readonly path: string
  readonly name: string
  readonly size: number
  readonly mtime: number
  readonly addedAt: number
}

export interface TicketRecord {
  readonly ticket: string
  readonly fileId: string
  readonly expiresAt: number
}

function cloneQueueItem(item: TransferQueueItem): TransferQueueItem {
  return { ...item }
}

function cloneText(item: TransferText): TransferText {
  return { ...item }
}

function cloneDevice(item: TransferDevice): TransferDevice {
  return { ...item }
}

/** 会话内设备、队列、文本与下载票据的内存表；所有对外快照都会克隆。 */
export class TransferSession {
  private revisionValue = 0
  private readonly devices = new Map<string, TransferDevice>()
  private readonly deviceConnections = new Map<string, number>()
  private readonly queue = new Map<string, TransferQueueItem>()
  private readonly texts: TransferText[] = []
  private readonly textLimit = 50

  readonly uploads = new Map<string, UploadRecord>()
  readonly files = new Map<string, DownloadRecord>()
  readonly tickets = new Map<string, TicketRecord>()

  get revision(): number {
    return this.revisionValue
  }

  bump(): number {
    this.revisionValue += 1
    return this.revisionValue
  }

  connectDevice(device: TransferDevice): void {
    const existing = this.devices.get(device.id)
    this.devices.set(
      device.id,
      existing === undefined
        ? cloneDevice(device)
        : {
            ...existing,
            label: device.label,
            address: device.address,
            lastSeenAt: device.lastSeenAt,
          },
    )
    this.deviceConnections.set(device.id, (this.deviceConnections.get(device.id) ?? 0) + 1)
  }

  touchDevice(deviceId: string, at: number): void {
    const existing = this.devices.get(deviceId)
    if (existing === undefined) return
    this.devices.set(deviceId, { ...existing, lastSeenAt: at })
  }

  disconnectDevice(deviceId: string): void {
    const count = (this.deviceConnections.get(deviceId) ?? 1) - 1
    if (count > 0) {
      this.deviceConnections.set(deviceId, count)
      return
    }
    this.deviceConnections.delete(deviceId)
    this.devices.delete(deviceId)
  }

  snapshotDevices(): TransferDevice[] {
    return [...this.devices.values()].map(cloneDevice)
  }

  deviceCount(): number {
    return this.devices.size
  }

  setQueueItem(item: TransferQueueItem): void {
    this.queue.set(item.id, cloneQueueItem(item))
  }

  patchQueueItem(id: string, patch: Partial<TransferQueueItem>): TransferQueueItem | null {
    const existing = this.queue.get(id)
    if (existing === undefined) return null
    const merged: TransferQueueItem = { ...existing }
    for (const [key, value] of Object.entries(patch) as [keyof TransferQueueItem, unknown][]) {
      if (value === undefined) continue
      ;(merged as Record<string, unknown>)[key] = value
    }
    this.queue.set(id, merged)
    return cloneQueueItem(merged)
  }

  getQueueItem(id: string): TransferQueueItem | undefined {
    const item = this.queue.get(id)
    return item === undefined ? undefined : cloneQueueItem(item)
  }

  removeQueueItem(id: string): void {
    this.queue.delete(id)
  }

  clearCompleted(): void {
    for (const [id, item] of this.queue) {
      if (item.status === 'done' || item.status === 'cancelled' || item.status === 'failed') {
        this.queue.delete(id)
      }
    }
  }

  snapshotQueue(): TransferQueueItem[] {
    return [...this.queue.values()].map(cloneQueueItem)
  }

  activeTransferCount(): number {
    let count = 0
    for (const upload of this.uploads.values()) {
      if (upload.status === 'receiving') count += 1
    }
    for (const item of this.queue.values()) {
      if (item.direction === 'download' && item.status === 'transferring') count += 1
    }
    return count
  }

  addText(item: TransferText): void {
    this.texts.push(cloneText(item))
    while (this.texts.length > this.textLimit) this.texts.shift()
  }

  snapshotTexts(): TransferText[] {
    return this.texts.map(cloneText)
  }

  resolveTicket(ticket: string, now: number): TicketRecord | null {
    const record = this.tickets.get(ticket)
    if (record === undefined) return null
    if (record.expiresAt <= now) {
      this.tickets.delete(ticket)
      return null
    }
    return record
  }

  removeTicketsForFile(fileId: string): void {
    for (const [ticket, record] of this.tickets) {
      if (record.fileId === fileId) this.tickets.delete(ticket)
    }
  }

  cleanupExpiredTickets(now: number): void {
    for (const [ticket, record] of this.tickets) {
      if (record.expiresAt <= now) this.tickets.delete(ticket)
    }
  }
}
