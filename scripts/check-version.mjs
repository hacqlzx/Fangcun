#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const rootPackage = JSON.parse(
  await readFile(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'),
)
const appPackage = JSON.parse(
  await readFile(fileURLToPath(new URL('../apps/desktop/package.json', import.meta.url)), 'utf8'),
)

if (rootPackage.version !== appPackage.version) {
  console.error(
    `[version] 根 package.json 是 ${rootPackage.version}，apps/desktop 是 ${appPackage.version}；` +
      '请把两处改成同一个版本。',
  )
  process.exit(1)
}

console.log(`[version] ${rootPackage.version}`)
