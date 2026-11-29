#!/usr/bin/env node
import { rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const target = fileURLToPath(new URL('../dist/desktop', import.meta.url))
await rm(target, { recursive: true, force: true })
console.log('[clean] dist/desktop')
